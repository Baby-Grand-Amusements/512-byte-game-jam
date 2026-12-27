// Boots the real core.bin in the v86 PC emulator under Node and exposes the screen, RAM and keys.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { V86 } from "./vendor/libv86.mjs";

const at = p => fileURLToPath(new URL("../" + p, import.meta.url));
const buf = p => { const b = fs.readFileSync(at(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
export const image = () => fs.readFileSync(at("core.bin"));

// Addresses come from the assembler's map file, so tests follow the source.
export const sym = Object.fromEntries(
  [...fs.readFileSync(at("core.map"), "utf8").matchAll(/^\s*([0-9A-F]+)\s+(?:[0-9A-F]+\s+)?([a-z]\w*)\s*$/gm)]
    .map(m => [m[2], parseInt(m[1], 16)]));

export const KEY = { up: 0x48, left: 0x4b, right: 0x4d, down: 0x50 };
export const SIDE = { up: 0, left: 1, right: 2, down: 3 };
export const slot = (side, name = 0) => 0x30 | name << 2 | SIDE[side];
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function boot() {
  // The emulator wants a disk size it knows: pad the one sector to a 1.44 MB floppy.
  const floppy = new Uint8Array(1474560); floppy.set(image());
  const pc = new V86({
    wasm_path: at("web/v86/v86.wasm"),
    bios: { buffer: buf("vendor/seabios.bin") }, vga_bios: { buffer: buf("vendor/vgabios.bin") },
    fda: { buffer: floppy.buffer }, boot_order: 0x321, fastboot: true,
    memory_size: 16 << 20, vga_memory_size: 2 << 20, autostart: true, disable_speaker: true,
  });
  const g = {
    pc,
    byte: a => pc.read_memory(a, 1)[0],
    word: a => { const b = pc.read_memory(a, 2); return b[0] | b[1] << 8; },
    poke: (a, ...v) => pc.write_memory(v, a),
    // The finished frame the game composes at 0x8000, as 25 lines of 40 characters.
    rows: () => { const b = pc.read_memory(sym.frame, 2000);
      return Array.from({ length: 25 }, (_, r) => Array.from({ length: 40 }, (_, c) => String.fromCharCode(b[(r * 40 + c) * 2])).join("")); },
    text: () => g.rows().join("\n"),
    attr: (r, c) => g.byte(sym.frame + (r * 40 + c) * 2 + 1),
    arrow: k => pc.keyboard_send_scancodes([0xe0, KEY[k], 0xe0, KEY[k] | 0x80]),
    key: code => pc.keyboard_send_scancodes([code, code | 0x80]),
    async until(what, ok, ms = 15000) { const end = Date.now() + ms;
      while (Date.now() < end) { try { if (ok()) return; } catch {} await sleep(4); }
      throw new Error("timed out waiting for: " + what + "\n" + g.text()); },
    clear: () => g.poke(sym.queue, ...Array(10).fill(0)),
    // Put one known error in flight and nothing else for a while.
    only: (dist, s) => { const q = Array(10).fill(0); q[dist] = s; g.poke(sym.queue, ...q); g.poke(sym.gap, 60); },
    dead: () => g.text().includes("SEGMENTATION FAULT"),
    async die() { if (!g.dead()) { g.poke(sym.shield, SIDE.up); g.only(1, slot("down")); await g.until("game over", g.dead); } },
    async restart() { for (const end = Date.now() + 12000; g.dead() && Date.now() < end; await sleep(100)) g.key(0x39);
      if (g.dead()) throw new Error("did not restart"); },
    // A game in progress with a clean score and speed and nothing in flight.
    async fresh() { await g.restart(); g.clear(); g.poke(sym.gap, 60); g.poke(sym.score, 0); g.poke(sym.divisor, 0xff, 0xff); },
    quit: () => pc.destroy(),
  };
  await g.until("the game to draw its core", () => g.text().includes("CORE"));
  return g;
}

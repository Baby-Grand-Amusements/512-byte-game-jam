// Boots a 512-byte game in the same PC emulator and browser the final page uses.
//
//   import { open } from "../../kit/jam.mjs";
//   const g = await open("game.bin");          // resolves about a second after the boot sector starts
//   await g.press("left");                     // up down left right space enter: down then up
//   await g.down("left"); await g.up("left");  // hold (a real keyboard also auto-repeats: g.hold("left", ms))
//   await g.shot("a.png");                     // 640x480 picture of the screen: LOOK at these with the Read tool
//   await g.text();                            // text modes: array of screen rows
//   await g.read(0x7e00, 10); await g.word(a); // RAM as numbers (not video memory)
//   await g.poke(0x7e00, 1, 2, 3);             // set up a situation instead of playing your way to it
//   await g.until(async () => (await g.word(SCORE)) > 0, 5000);
//   g.sym.score                                // addresses, if the source has:  [map symbols game.map]
//   await g.loudest()                          // peak speaker level (0..1) since the last call
//   await g.close();                           // always, or the script never exits
import { createRequire } from "node:module"; import { execSync } from "node:child_process";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const need = createRequire(import.meta.url);
let playwright; // from this repository's node_modules, or else a global install
try { playwright = need("playwright"); } catch { playwright = need(path.join(execSync("npm root -g").toString().trim(), "playwright")); }
const { chromium } = playwright;
const KIT = path.dirname(fileURLToPath(import.meta.url));
const TYPE = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm" };
const CODE = { up: [0xe0, 0x48], left: [0xe0, 0x4b], right: [0xe0, 0x4d], down: [0xe0, 0x50], space: [0x39], enter: [0x1c] };
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function open(bin) {
  const disk = fs.readFileSync(bin);
  if (disk.length !== 512 || disk[510] !== 0x55 || disk[511] !== 0xaa) throw new Error(`not a boot sector: ${disk.length} bytes`);
  const srv = http.createServer((q, r) => { const f = path.join(KIT, path.normalize(q.url.split("?")[0]));
    if (!f.startsWith(KIT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": TYPE[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f)); }).listen(0, "127.0.0.1");
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  page.on("pageerror", e => console.error("page error:", e.message));
  const close = async () => { await browser.close(); srv.close(); };
  try {
    await page.goto(`http://127.0.0.1:${srv.address().port}/run.html`);
    await page.evaluate(async disk => {
      const AC = AudioContext; window.peak = 0;
      window.AudioContext = class extends AC { get destination() { if (!this.b) { this.b = this.createGain(); this.b.gain.value = 8; this.b.connect(super.destination);
        const an = this.createAnalyser(), v = new Float32Array(2048); this.b.connect(an); setInterval(() => { an.getFloatTimeDomainData(v); for (const x of v) peak = Math.max(peak, Math.abs(x)); }, 20); } return this.b; } };
      const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer, fw = await (await fetch("pc/firmware.json")).json();
      const floppy = new Uint8Array(1474560); floppy.set(disk);
      window.pc = new V86({ wasm_path: "pc/v86.wasm", bios: { buffer: bytes(fw.seabios) }, vga_bios: { buffer: bytes(fw.vgabios) }, fda: { buffer: floppy.buffer },
        boot_order: 0x321, fastboot: true, memory_size: 16 << 20, vga_memory_size: 2 << 20, autostart: true,
        screen: { container: document.getElementById("s"), use_graphical_text: true }, disable_keyboard: true, disable_mouse: true });
      await new Promise(r => pc.add_listener("emulator-ready", r));
    }, [...disk]);
    // The BIOS copies the sector to 7C00 just before it runs.
    await page.waitForFunction(() => { try { const b = pc.read_memory(0x7dfe, 2); return b[0] === 0x55 && b[1] === 0xaa; } catch { return false; } }, null, { timeout: 20000 });
    await sleep(1000);
  } catch (e) { await close(); throw e; }
  const send = c => page.evaluate(c => pc.keyboard_send_scancodes(c), c);
  const map = bin.replace(/\.bin$/, ".map"), sym = {};
  if (fs.existsSync(map)) for (const m of fs.readFileSync(map, "utf8").matchAll(/^\s*([0-9A-F]+)\s+(?:[0-9A-F]+\s+)?([A-Za-z_.]\w*)\s*$/gm)) sym[m[2]] = parseInt(m[1], 16);
  const g = {
    sym, page, close,
    down: k => send(CODE[k]), up: k => send([...CODE[k].slice(0, -1), CODE[k].at(-1) | 0x80]),
    press: async k => { await g.down(k); await sleep(30); await g.up(k); },
    hold: async (k, ms) => { const end = Date.now() + ms; await g.down(k); await sleep(Math.min(300, ms)); while (Date.now() < end) { await g.down(k); await sleep(40); } await g.up(k); },
    read: (a, n = 1) => page.evaluate(([a, n]) => [...pc.read_memory(a, n)], [a, n]),
    word: async a => { const b = await g.read(a, 2); return b[0] | b[1] << 8; },
    poke: (a, ...v) => page.evaluate(([a, v]) => pc.write_memory(v, a), [a, v]),
    shot: p => page.screenshot({ path: p }),
    text: () => page.evaluate(() => pc.screen_adapter.get_text_screen()),
    loudest: () => page.evaluate(() => { const p = peak; peak = 0; return p; }),
    until: async (ok, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ok()) return; await sleep(15); } throw new Error("timed out: " + ok); },
  };
  return g;
}

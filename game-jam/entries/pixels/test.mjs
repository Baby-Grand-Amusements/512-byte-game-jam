// node test.mjs   - checks game.bin in the real emulator, about 45 seconds
import { open, sleep } from "../../kit/jam.mjs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
execFileSync("nasm", ["-w-user", "-fbin", "game.asm", "-o", "game.bin"]);

let failed = 0;
const check = (name, ok, note = "") => { console.log(ok ? "pass" : "FAIL", name, note); if (!ok) failed++; };

// ---- the game's physics again in JS, used below only after it has matched the real thing exactly ----
const EDGE = 0x1000, WALL = [0xa800, 0x6800], KEYS = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => [x, y]));
const move = (pos, speed, i, push) => {
  let v = speed[i] + push; v -= (v >> 4) + (v >> 3 & 1);
  let p = pos[i] + v; if (p < EDGE || p >= WALL[i]) { v = -v; p += v; }
  pos[i] = p; speed[i] = v;
};
function step(s, keys) {                              // one frame; returns [red hit you, gold is in the ring]
  let red = true, ring = true;
  for (let i = 0; i < 2; i++) {
    move(s.you, s.v, i, keys[i] * 24);
    s.gold[i] = (s.you[i] + s.red[i]) >> 1;
    const half = s.you[i] - s.gold[i], h = half >> 8, g = (s.gold[i] - s.ring[i]) >> 8;
    if (h < -2 || h > 1) red = false;
    if (g < -4 || g > 3) ring = false;
    move(s.red, s.w, i, (half * s.pull) >> 16);
  }
  return [red, ring];
}
const copy = s => ({ ...s, you: [...s.you], red: [...s.red], v: [...s.v], w: [...s.w], gold: [...s.gold], ring: [...s.ring] });
const apart = s => Math.max(Math.abs(s.you[0] - s.red[0]), Math.abs(s.you[1] - s.red[1]));
const offRing = s => Math.max(Math.abs(s.gold[0] - s.ring[0]), Math.abs(s.gold[1] - s.ring[1]));

function escapes(from, frames) {                      // is there any way to survive this long? (beam search)
  let beam = [copy(from)];
  for (let f = 0; f < frames; f += 6) {
    const next = [];
    for (const b of beam) for (const k of KEYS) {
      const s = copy(b); let hit = false; s.near = 1e9;
      for (let t = 0; t < 6 && !hit; t++) { hit = step(s, k)[0]; s.near = Math.min(s.near, apart(s)); }
      if (!hit) next.push(s);
    }
    if (!next.length) return false;
    next.sort((a, b) => b.near - a.near);
    beam = next.filter((_, i) => i < 25 || i % Math.ceil(next.length / 25) === 0);
  }
  return true;
}
function choose(s) {                                  // a decent player: tries each direction in its head
  let best = -1e9, keys;
  for (const k of KEYS) {
    const t = copy(s); let near = 1e9, off = 1e9;
    for (let f = 0; f < 40; f++) { step(t, f < 28 ? k : [0, 0]); near = Math.min(near, apart(t) / 128); off = Math.min(off, offRing(t) / 128 + f * .15); }
    const score = -off - Math.max(0, 18 - near) * 8;
    if (score > best) { best = score; keys = k; }
  }
  return keys;
}

const g = await open("game.bin"), y = g.sym;
const i16 = v => v << 16 >> 16;
async function state() {                              // everything in one read, so it belongs together
  const [t, b] = await g.page.evaluate(([a, n]) => [pc.read_memory(0x46c, 2), pc.read_memory(a, n)].map(x => [...x]), [y.vars, 0x7c00 - y.vars]);
  const w = a => b[a - y.vars] | b[a - y.vars + 1] << 8, two = a => [w(a), w(a + 2)];
  return { tick: t[0] | t[1] << 8, you: two(y.you), red: two(y.red), gold: two(y.gold), ring: two(y.ring), v: two(y.speed).map(i16), w: two(y.speed + 4).map(i16),
    pull: w(y.pull), score: b[y.score - y.vars], row: b[y.row - y.vars] };
}
const put = (a, ...words) => g.poke(a, ...words.flatMap(w => [w & 255, w >> 8 & 255]));
const canvas = () => g.page.evaluate(() => { const c = document.querySelector("canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  const s = new Set(); let lit = 0; for (let i = 0; i < d.length; i += 4) { s.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); if (d[i] + d[i + 1] + d[i + 2]) lit++; } return { w: c.width, h: c.height, colours: s.size, lit }; });
const held = {};
const hold = async want => { for (const k of ["left", "right", "up", "down"]) { const on = want.includes(k); if (!!held[k] !== on) { held[k] = on; await (on ? g.down(k) : g.up(k)); } } };
const names = ([x, z]) => [x < 0 && "left", x > 0 && "right", z < 0 && "up", z > 0 && "down"].filter(Boolean);
const begun = async () => { const s = await state(); return s.row === 0 && s.score !== 255; };   // 255 only before frame one
const restart = async () => { await hold([]); await g.until(async () => (await state()).row === 12, 5000); await g.press("space"); await g.until(begun, 2000); };
const lose = async () => { const s = await state(); await put(y.red, s.you[0] + 300, s.you[1]); await g.until(async () => (await state()).row > 0, 2000); };
const calm = () => put(y.pull, 0);                    // red without a spring just coasts to a stop

try {
  // ---- a stranger opens it ----
  let s = await state();
  check("starts playing, score 0", s.row === 0 && s.score === 0 && s.pull === 32);
  const pic = await canvas();
  check("320x200 graphics in many colours", pic.w === 320 && pic.h === 200 && pic.colours > 40, JSON.stringify(pic));
  const t0 = Date.now(), a0 = s.tick; await sleep(2000); s = await state();
  const fps = (s.tick - a0) / (Date.now() - t0) * 1000;
  check("runs near 59.5 frames a second", fps > 55 && fps < 62, fps.toFixed(1));

  // ---- losing by doing nothing, then mashing ----
  await g.until(async () => (await state()).row > 0, 12000);
  const died = Date.now(); await g.loudest();
  while (Date.now() - died < 700) for (const k of ["left", "space", "up", "enter"]) await g.press(k);
  s = await state();
  check("mashing cannot skip the result for 0.7 s", s.row > 12, `row ${s.row}`);
  check("losing makes a noise", await g.loudest() > .02);
  await g.until(async () => (await state()).row === 12, 3000);
  for (const k of ["left", "right", "up", "down", "enter"]) await g.press(k);
  await sleep(700); s = await state();
  check("then it waits, arrows and enter do not restart", s.row === 12);
  const end = await canvas();
  check("only the score is left on the screen", end.lit > 20 && end.lit < 128, JSON.stringify(end));
  await g.loudest(); await sleep(200);
  check("and it is silent", await g.loudest() < .005);

  // ---- restart cleans up ----
  await put(y.pull, 700); await put(y.speed, 300, 300, 300, 300); await g.poke(y.score, 37);
  await g.press("space"); await g.until(begun, 2000); s = await state();
  check("space starts afresh: score, spring, places, speeds", s.score === 0 && s.pull === 32 && s.you[0] < 0x1a00 && Math.abs(s.you[1] - 0x3c00) < 256 && s.red[0] > 0x5000 && Math.abs(s.v[0]) < 9 && Math.abs(s.w[0]) < 60, JSON.stringify(s));

  // ---- keys ----
  await calm();
  for (const [k, i, sign] of [["right", 0, 1], ["left", 0, -1], ["down", 1, 1], ["up", 1, -1]]) {
    await put(y.red, 0x9000, 0x6000); await put(y.you, 0x5c00, 0x3c00); await put(y.speed, 0, 0, 0, 0); await hold([k]); await sleep(250); s = await state(); await hold([]);
    check(`${k} pushes that way only`, s.v[i] * sign > 100 && Math.abs(s.v[1 - i]) < 16, s.v.join());
  }
  await put(y.speed, 0, 0); await hold(["right", "down"]); await sleep(250); s = await state();
  check("two at once go diagonally", s.v[0] > 100 && s.v[1] > 100, s.v.join());
  await hold([]); await sleep(900); s = await state();
  check("letting go stops you", Math.abs(s.v[0]) < 9 && Math.abs(s.v[1]) < 9, s.v.join());
  let inside = true;
  for (const ks of [["left", "up"], ["right", "down"], ["right", "up"], ["left", "down"]]) { await hold(ks); for (let i = 0; i < 20; i++) { s = await state(); await put(y.red, s.you[0] > 0x5c00 ? 0x2000 : 0x9000, 0x3c00); for (const n of [0, 1]) if (s.you[n] < EDGE || s.you[n] >= WALL[n]) inside = false; await sleep(60); } }
  await hold([]);
  check("walls hold in all four corners", inside && (await state()).row === 0);

  // ---- rings ----
  await put(y.you, 0x2000, 0x3c00); await put(y.red, 0x9000, 0x3c00); await sleep(200); await g.loudest();
  s = await state(); await put(y.ring, ...s.gold); await g.until(async () => (await state()).score === s.score + 1, 1000);
  const p = (await state()).pull; await sleep(150);
  check("gold in the ring scores, stiffens the spring, chirps", p === 16 && await g.loudest() > .02, `pull 0 -> ${p}`);
  const rings = [];
  // Red goes back to its place every time, or it slowly drifts in and ends the game.
  // (>= 1, not === 1: about one new ring in a hundred lands on the gold light and scores again a frame later)
  for (let i = 0; i < 80; i++) { await g.poke(y.score, 0); await calm(); await put(y.speed, 0, 0, 0, 0); await put(y.red, 0x9000, 0x3c00); s = await state(); await put(y.ring, ...s.gold); await g.until(async () => (await state()).score >= 1, 1000); rings.push((await state()).ring); }
  const px = rings.map(r => [(r[0] - 0x5c00) / 128, (r[1] - 0x3c00) / 128]);
  check("80 rings, all within 82 pixels of the middle", px.every(r => Math.abs(r[0]) <= 82 && Math.abs(r[1]) <= 82));
  const q = [0, 0, 0, 0]; for (const r of px) q[(r[0] > 0) + 2 * (r[1] > 0)]++;
  check("spread over all four quarters", Math.min(...q) >= 7, q.join());
  await put(y.pull, 0x2f0); await sleep(40); for (let i = 0; i < 5; i++) { s = await state(); await put(y.red, 0x9000, 0x3c00); await put(y.ring, (s.you[0] + 0x9000) >> 1, (s.you[1] + 0x3c00) >> 1); await sleep(60); }
  s = await state(); check("the spring stops getting stiffer at 768", s.pull === 768, `pull ${s.pull}`);

  // ---- does the JS twin match, bit for bit? ----
  await put(y.pull, 400); await put(y.you, 0x3000, 0x2000); await put(y.red, 0x9000, 0x5000); await put(y.ring, 0x1000, 0x6000); await hold(["right"]); await sleep(120);
  let same = 0, tries = 0;
  for (; tries < 8 && same < 4; tries++) {
    const a = await state(); await sleep(110); const b = await state(); if (a.row || b.row || a.pull !== b.pull) break;
    const n = b.tick - a.tick & 0xffff, t = copy(a);  // a read can fall on either side of the frame's physics
    for (let i = 1; i <= n + 1; i++) { step(t, [1, 0]); if (i >= n - 1 && ["you", "red", "v", "w", "gold"].every(k => t[k].join() === b[k].join())) { same++; break; } }
  }
  check("JS twin of the physics agrees exactly", same >= 3, `${same} of ${tries}`);
  await hold([]);

  // ---- fairness, on the twin: at the stiffest spring, how late can a clumsy player still get away? ----
  let deaths = 0, latest = 0;
  for (let game = 0; game < 60; game++) {
    const t = { you: [0x1800, 0x3c00], red: [0x6000, 0x3c00], gold: [0, 0], v: [0, 0], w: [0, 0], ring: [0x5c00, 0x3c00], pull: 768 }, past = []; let keys = [0, 0], hit, got;
    for (let f = 0; f < 3600 && !hit; f++) {
      if (f % 8 === 0) keys = Math.random() < .3 ? KEYS[Math.random() * 9 | 0] : choose(t);
      past.push(copy(t)); [hit, got] = step(t, keys);
      if (got) t.ring = [0x5c00 + (Math.random() * 2 - 1) * 10240 | 0, 0x3c00 + (Math.random() * 2 - 1) * 10240 | 0];
    }
    if (!hit) continue;
    let n = 0; while (n < past.length && !escapes(past[past.length - 1 - n], 90)) n++;
    deaths++; latest = Math.max(latest, n);
  }
  check("never doomed: in every loss there was a way out until the last quarter second", deaths > 30 && latest <= 15, `${deaths} losses, ${latest} frames at worst`);

  // ---- a whole game, played with key presses only ----
  s = await state(); if (!s.row) await lose(); await restart();
  const from = Date.now(); let top = 0;
  while (Date.now() - from < 15000) { s = await state(); if (s.row) break; top = s.score; await hold(names(choose(s))); await sleep(40); }
  check("a bot pressing keys fills rings", top >= 5, `${top} rings in ${((Date.now() - from) / 1000).toFixed(0)} s`);
  await hold([]);
} catch (e) { check("no surprises", false, e.stack); } finally { await g.close(); }
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);

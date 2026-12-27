// Checks HALFWAY in the kit's emulator. node test.mjs   (about 45 seconds)
import { open, sleep } from "../../kit/jam.mjs";
import path from "node:path"; import { fileURLToPath } from "node:url";
const g = await open(path.join(path.dirname(fileURLToPath(import.meta.url)), "game.bin"));
const { score: SCORE, pos: POS, hearts: HEARTS, m_hops: HOPS, m_gems: GEMS, grid: GRID } = g.sym;
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? "pass" : "FAIL"}  ${what}`); };

// The rule, written the slow and obvious way: the cell that holds the point halfway to the wall.
const KEYS = ["up", "left", "right", "down"];
const half = { up: v => Math.floor((v + .5) / 2), down: v => Math.floor((v + .5 + 16) / 2) };
const hop = (c, k) => { let x = c % 16, y = c >> 4;
  if (k === "up") y = half.up(y); if (k === "down") y = half.down(y);
  if (k === "left") x = half.up(x); if (k === "right") x = half.down(x); return y * 16 + x; };
const mine = v => v === 0 || v === 255;

const state = async () => ({ pos: await g.word(POS), grid: await g.read(GRID, 256), score: (await g.read(SCORE))[0],
  hearts: (await g.read(HEARTS))[0] - 48, hops: (await g.read(HOPS))[0] - 48, gems: String.fromCharCode(...await g.read(GEMS, 2)) });
// The game writes HOPS at the start of every turn, after forgetting any stray keys: blank it, act, and see it come back.
const turn = async key => { await g.poke(HOPS, 0); await g.press(key); await ready(); return state(); };
const ready = async () => { await g.until(async () => (await g.read(HOPS))[0] !== 0); await sleep(100); };
// Type keys in a rush. Only means something if the game was still busy at the end, so say whether it was.
const rush = async keys => { for (const k of keys) { await g.down(k); await g.up(k); } return (await g.read(HOPS))[0] === 0; };
const best = s => KEYS.find(k => s.grid[hop(s.pos, k)] === s.grid[s.pos] - 1);
const wrong = s => KEYS.find(k => s.grid[hop(s.pos, k)] !== s.grid[s.pos] - 1);

// Is a dealt board what the game claims? Work out every distance again, from each cell forwards.
function verdict({ grid, pos, score }) {
  const gems = grid.filter(v => v === 1).length; if (gems !== 1) return `${gems} gems`;
  for (let c = 0; c < 256; c++) { if (mine(grid[c])) continue;
    let front = [c], n = 0; const seen = new Set(front);
    while (!front.some(q => grid[q] === 1)) { front = front.flatMap(q => KEYS.map(k => hop(q, k))).filter(q => !mine(grid[q]) && !seen.has(q) && seen.add(q));
      if (!front.length) return `no way out of cell ${c}`; n++; }
    if (n !== grid[c] - 1) return `cell ${c} says ${grid[c] - 1} hops, really ${n}`; }
  const far = grid[pos] - 1; if (mine(grid[pos]) || far < 1 || far > 1 + (score >> 1)) return `gem ${far} hops away at score ${score}`;
  return ""; }

try {
  await g.until(async () => (await g.read(HOPS))[0] === 49, 20000); await sleep(200);      // "1": the first board is up
  let s = await state();
  check(s.score === 0 && s.hearts === 9 && s.gems === "00" && s.pos === 0x77, "a new game: no gems, 9 hearts, in the middle");
  check(verdict(s) === "" && s.hops === 1, "the first gem is one hop away " + verdict(s));

  // No clock.
  await g.loudest(); await sleep(100); await g.loudest();
  const a = (await g.page.screenshot()).toString("base64"); await sleep(3000);
  const b = (await g.page.screenshot()).toString("base64"), t = await state();
  check(a === b && JSON.stringify(s) === JSON.stringify(t), "3 seconds without a key: same screen, same state");
  check(await g.loudest() < 0.01, "and silence");
  await g.press("space"); await g.press("enter"); await sleep(400);
  check(JSON.stringify(s) === JSON.stringify(await state()), "space and enter do nothing during play");

  // An honest game, playing only to the numbers on the board.
  let steady = true, fair = "";
  while (s.score < 5) { const n = await turn(best(s));
    if (n.score === s.score ? n.hops !== s.hops - 1 : s.hops !== 1) steady = false;
    if (n.score !== s.score) fair ||= verdict(n); s = n; }
  check(steady, "5 gems by the shortest way: HOPS counts down by one each hop, to the gem");
  check(s.hearts === 9 && s.gems === "05" && !fair, "no heart lost on the way " + fair);
  check(await g.loudest() > 0.05, "hops can be heard");

  // Keys typed while the gem is being celebrated must not be spent on the new board.
  let n, busy, k;
  for (let i = 0; i < 5 && !busy; i++) { s = await state(); k = KEYS.find(k => hop(s.pos, k) !== s.pos);
    await g.poke(GRID + s.pos, 2); await g.poke(GRID + hop(s.pos, k), 1); await g.poke(HOPS, 0); await g.press(k);
    await g.until(async () => (await g.read(SCORE))[0] === s.score + 1); busy = await rush(KEYS); await ready(); await sleep(500); n = await state(); }
  check(busy && n.hearts === 9 && n.pos === hop(s.pos, k), "keys mashed right after a gem are dropped");

  // A plan can be typed ahead, but a wasted hop throws the rest of it away.
  await g.poke(GRID, ...Array(256).fill(9)); await g.poke(POS, 0x77, 0); let c = 0x77; const plan = ["left", "down", "right", "up"];
  await g.poke(GRID + c, 8); plan.forEach((k, i) => g.poke(GRID + (c = hop(c, k)), 7 - i));
  await rush(plan);
  await g.until(async () => (await g.word(POS)) === c).catch(() => {}); await sleep(500); n = await state();
  check(n.pos === c && n.hearts === 9, "four planned hops typed in a rush are all made");
  busy = false;
  for (let i = 0; i < 5 && !busy; i++) { await g.poke(GRID, ...Array(256).fill(9)); await g.poke(POS, 0x77, 0); await g.poke(HEARTS, 57);
    await g.poke(HOPS, 0); await g.press("left"); busy = await rush(plan); await ready(); await sleep(500); n = await state(); }
  check(busy && n.hearts === 8 && n.pos === hop(0x77, "left"), "after a wasted hop, keys already typed are dropped");

  // The rule itself, on a floor where every hop is a wasted one.
  let bad = 0, tried = 0;
  for (const c of [0x00, 0x77, 0x88, 0xff, 0x5a, 0xc3]) for (const k of KEYS) { if (tried++ % 2) continue;
    await g.poke(GRID, ...Array(256).fill(5)); await g.poke(POS, c, 0); await g.poke(HEARTS, 57); n = await turn(k);
    if (n.pos !== hop(c, k) || n.hearts !== 8) { bad++; console.log("   ", c.toString(16), k, "->", n.pos.toString(16), n.hearts); } }
  check(!bad, `${tried / 2} hops from corners, middle and elsewhere land halfway, and wasted ones cost a heart`);
  bad = 0;
  for (const v of [0, 255]) { await g.poke(GRID + hop(0x77, "right"), v); await g.poke(POS, 0x77, 0); await g.poke(HEARTS, 57); n = await turn("right");
    if (n.pos !== 0x77 || n.hearts !== 8) bad++; }
  check(!bad, "a mine costs one heart and throws you back");

  // Deal boards at many scores, always one hop from a planted gem, and check each one.
  const SCORES = [0, 1, 2, 3, 5, 7, 9, 11, 13, 15, 18, 21, 24, 27, 29, 30, 30, 30, 31, 32, 40, 50, 62, 98]; let worst = "", seen = new Set(), most = 0;
  for (const sc of SCORES) { s = await state(); k = KEYS.find(k => hop(s.pos, k) !== s.pos);
    await g.poke(GRID + s.pos, 2); await g.poke(GRID + hop(s.pos, k), 1); await g.poke(SCORE, sc); n = await turn(k);
    if (n.score !== sc + 1) worst ||= "gem not counted"; worst ||= verdict(n) && `score ${sc + 1}: ${verdict(n)}`;
    seen.add(n.grid.indexOf(1)); most = Math.max(most, n.grid.filter(mine).length); }
  check(!worst, `${SCORES.length} boards at scores 1 to 99, up to ${most} mines: the gem can be reached from every open cell, HOPS is the true shortest ${worst}`);
  check(seen.size > SCORES.length / 2, `gems turn up all over (${seen.size} places)`);

  // Losing, mashing, and starting again.
  s = await state(); await g.poke(HEARTS, 49); await g.poke(HOPS, 0); await g.press(wrong(s));
  await ready(); for (const end = Date.now() + 600; Date.now() < end;) await rush(KEYS);
  n = await state(); check(n.hearts === 0 && n.gems === "99", "out of hearts: the result stays through 0.7 s of mashing");
  await sleep(1500); n = await state(); check(n.hearts === 0 && n.gems === "99", "and then waits for a fresh key");
  await g.press("space"); await g.until(async () => { n = await state(); return n.hearts === 9 && n.hops === 1 && n.score === 0; }); await sleep(300);
  n = await state(); check(n.pos === 0x77 && n.gems === "00" && !verdict(n) && n.grid.filter(mine).length <= 1, "a key starts a clean game " + verdict(n));
  n = await turn(best(n)); check(n.score === 1 && n.hearts === 9, "which plays");
} catch (e) { check(false, "crashed: " + e.message); } finally { await g.close(); }
console.log(failed ? `${failed} FAILED` : "all passed"); process.exit(failed ? 1 : 0);

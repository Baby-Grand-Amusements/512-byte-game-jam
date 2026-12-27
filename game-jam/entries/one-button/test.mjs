// node test.mjs   Plays MIND THE GAP through the kit and checks the rules. Exit code 1 on failure.
import { open, sleep } from "../../kit/jam.mjs";
import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = process.argv[2];                 // optional folder for screenshots
let bad = 0;
const check = (ok, what, note = "") => { if (!ok) bad++; console.log(`${ok ? "pass" : "FAIL"}  ${what}${note === "" ? "" : `  (${note})`}`); };

const g = await open(path.join(here, "game.bin")), S = g.sym;
const get = async n => { const v = await g.word(S[n]); return v > 0x7fff ? v - 0x10000 : v; };
const set = (n, v) => g.poke(S[n], v & 255, v >> 8 & 255);
const digits = async () => String.fromCharCode(...await g.read(S.title + 13, 2));
// Colour of one game pixel as [r, g, b]
const pixel = (x, y) => g.page.evaluate(([x, y]) => { const c = [...document.querySelectorAll("canvas")].find(c => c.style.display !== "none") || document.querySelector("canvas");
  return [...c.getContext("2d").getImageData(Math.floor((x + .5) * c.width / 320), Math.floor((y + .5) * c.height / 200), 1, 1).data].slice(0, 3); }, [x, y]);
const shot = n => SHOTS && g.shot(path.join(SHOTS, n + ".png"));
const TITLE_ROW = 156, grey = p => p[0] === p[1] && p[1] === p[2];
// The next pair is on its way (and `gap` no longer holds the last result)
const approaching = async () => { await g.until(async () => await get("dark") > 0, 8000); await sleep(40); };
const brakeAt = async n => { await approaching(); await g.until(async () => { const v = await get("gap"); return v <= n && v > 0 && v < 256; }, 8000); await g.press("space"); await g.until(async () => await get("dark") === 0, 500); };
const over = async () => { await g.until(async () => grey(await pixel(160, 60)) && grey(await pixel(20, 100)), 5000); };

try {
  // 1. Pace
  { const t = await g.word(0x46c), p = await get("left"); await sleep(500);
    const t2 = await g.word(0x46c), p2 = await get("left"), frames = (p2 - p) / await get("speed_l");
    check(Math.abs(frames - (t2 - t)) <= 2 && t2 - t > 25, "one step per timer tick, about 72 a second", `${frames} steps in ${t2 - t} ticks`); }

  // 2. A good stop
  { const bar = await get("bar"); await g.loudest();
    check(bar === 140 && await digits() === "00", "fresh game: bar 140, score 00");
    await g.until(async () => { const v = await get("gap"); return v < 60 && v > 30; });
    check((await pixel(160, 122)).every(v => v === 0), "tunnel is dark while the trains are inside"); await shot("dark");
    check(await g.loudest() > 0.01, "the rails clack");
    await brakeAt(24); await sleep(150);
    const gap = await get("gap"), now = await get("bar"); await shot("stop");
    check((await pixel(160, 122)).some(v => v > 0), "brakes turn the lights on");
    check(now === bar + 16 - gap, "bar pays the gap and gets 16 back", `gap ${gap}, bar ${bar} -> ${now}`);
    check(await g.loudest() > 0.01, "the brakes squeal");
    await g.press("space"); await g.press("space");          // impatient presses while the result is showing
    const l = await get("left"); await sleep(200); check(await get("left") === l, "stopped trains stay put");
    await approaching(); await sleep(150);
    check(await get("score") === 1 && await digits() === "01" && await get("wide") === 44, "pair counted, mountain grows");
    check(await get("dark") > 0, "presses during the result do not brake the next pair"); }

  // 3. A very good stop wins track back
  { await approaching(); await set("bar", 60); await set("old", 60);
    await brakeAt(6); await sleep(150); const b = await get("bar"); await shot("win");
    check(b > 60, "a gap under 16 grows the bar", `60 -> ${b}`);
    const p = await pixel(160 + 62, 3), q = await pixel(160 + 50, 3); check(p[2] > 200 && q[2] < 100 && q[1] > 200, "won track is cyan, the rest green"); }

  // 4. Dice: hurry through many rounds by setting the noses 10 pixels apart
  { const L = [], R = []; await set("score", 3);
    for (let i = 0; i < 40; i++) { await approaching(); const w = await get("wide"); L.push(await get("speed_l") - w); R.push(await get("speed_r") - w);
      await set("left", 100 * 64); await set("right", 116 * 64); await sleep(20); await g.press("space");
      await g.until(async () => await get("dark") === 0, 500); await set("bar", 100); await g.poke(0x46c, 96); }
    const mean = a => a.reduce((x, y) => x + y) / a.length, bins = a => new Set(a.map(v => v >> 3)).size;
    check([...L, ...R].every(v => v >= 0 && v <= 31), "speeds stay in range");
    check(bins(L) === 4 && bins(R) === 4 && Math.abs(mean(L) - 15.5) < 6 && Math.abs(mean(R) - 15.5) < 6, "speeds are well spread", `means ${mean(L).toFixed(1)} and ${mean(R).toFixed(1)} of 0..31`);
    const n = L.length, c = L.reduce((s, v, i) => s + (v - mean(L)) * (R[i] - mean(R)), 0) / n / 85; check(Math.abs(c) < 0.5, "the two trains are independent", `correlation ${c.toFixed(2)}`);
    check(await get("score") >= 42, "forty pairs in a row counted", await get("score")); }

  // 5. Hardest level: capped, and still playable at full speed
  { await approaching(); await brakeAt(30); await approaching(); await shot("hard");
    check(await get("wide") === 100, "difficulty is capped", `score ${await get("score")}, tunnel 200 of 320 pixels`);
    const v = await get("speed_l") + await get("speed_r"); check(v <= 262, "closing speed is capped", `${(v / 64 * 72.8).toFixed(0)} pixels a second`);
    await brakeAt(40); const gap = await get("gap"); check(gap > 0 && gap < 41, "a pair saved at full difficulty", `gap ${gap}`); }

  // 6. Crash, with the player mashing through it
  { await approaching(); await g.until(async () => await get("blast") > 0, 8000); const t = Date.now(), s = await digits(); await g.loudest();
    let shown = 0; while (await get("dark") === 0 && Date.now() - t < 1100) { await g.press("space"); shown = Date.now() - t; await sleep(40); }
    await shot("crash"); check(shown > 900, "mashing cannot skip the crash", `still showing after ${shown} ms`);
    check(await g.loudest() > 0.01, "the crash is heard");
    await over(); await sleep(300); await g.loudest(); await sleep(400);
    check(await digits() === s && await get("bar") <= 0, "final score stays on a grey screen", s); await shot("over");
    check(await g.loudest() < 0.005, "silence after the end");
    await sleep(500); check(await get("dark") === 0, "it waits for a key");
    await g.press("space"); await approaching(); await sleep(100);
    check(await get("score") === 0 && await get("bar") === 140 && await get("blast") === 0 && await get("wide") === 40 && await digits() === "00", "restart resets everything");
    check(!grey(await pixel(160, 60)), "colours are back"); }

  // 7. Too eager: presses with 256 or more pixels to go are ignored, later ones are obeyed
  { await g.press("space"); await sleep(60); check(await get("dark") > 0 && await get("gap") > 255, "a press before the start line is ignored", `gap ${await get("gap")}`);
    await brakeAt(200); const b = await get("bar"); check(b <= 0, "braking miles too early eats the whole bar", `bar ${b}`); await sleep(300); await shot("early");
    await over(); check(await digits() === "00", "and ends the game without a point"); await g.press("enter"); await approaching(); check(await get("bar") === 140, "enter works too"); }

  // 8. Nobody at the keyboard
  { await g.until(async () => await get("blast") > 0, 8000); await over(); check(await get("score") === 0, "doing nothing loses"); }
} catch (e) { check(false, e.message); } finally { await g.close(); }
console.log(bad ? `${bad} FAILED` : "all passed"); process.exitCode = bad ? 1 : 0;

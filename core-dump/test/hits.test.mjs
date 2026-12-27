import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, image, sym, slot, sleep, KEY, SIDE } from "./harness.mjs";

let g;
before(async () => { g = await boot(); });
after(() => g?.quit());

const shieldColour = side => g.attr(...{ up: [10, 19], left: [12, 16], right: [12, 23], down: [14, 19] }[side]);
for (const side of ["up", "left", "right", "down"]) test("blocking on the " + side + " scores one and speeds up", async () => {
  await g.fresh();
  const s = g.word(sym.score) & 0xff, d = g.word(sym.divisor);
  g.poke(sym.shield, SIDE[side]); g.only(4, slot(side));
  await g.until("a cyan shield", () => shieldColour(side) === 0x0b, 150);
  await g.until("a point", () => g.byte(sym.score) === s + 1);
  await g.until("a yellow flash", () => shieldColour(side) === 0x0e, 150);
  await g.until("cyan again", () => shieldColour(side) === 0x0b, 400);
  await sleep(50);
  assert.ok(g.word(sym.divisor) < d, "faster");
  assert.ok(!g.dead());
});

test("three-digit scores print whole", async () => {
  await g.fresh(); g.poke(sym.score, 137); await sleep(200);
  assert.match(g.text(), /137/);
});

import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, image, sym, slot, sleep, KEY, SIDE } from "./harness.mjs";

let g;
before(async () => { g = await boot(); });
after(() => g?.quit());

for (const side of ["up", "left", "right", "down"]) test("an unblocked error from the " + side + " ends the game", async () => {
  await g.fresh();
  g.poke(sym.shield, 3 - SIDE[side]); g.only(2, slot(side));
  await g.until("game over", g.dead, 4000);
  const row = g.rows().findIndex(r => r.includes("SEGMENTATION FAULT"));
  assert.ok(row >= 9 && row <= 14, "message is in the middle, got row " + row);
  assert.match(g.text(), /core dumped/);
});

test("mashing arrows while dying does not skip the message", async () => {
  await g.fresh();
  g.poke(sym.shield, SIDE.up); g.only(1, slot("down"));
  const t = Date.now(); let seen = 0;
  while (Date.now() - t < 1000) { if (Date.now() - t < 700) g.arrow("left"); if (g.dead()) seen++; await sleep(25); }
  assert.ok(seen > 0 && g.dead(), "still showing after the mashing");
});

test("a second game starts clean", async () => {
  await g.fresh();
  g.poke(sym.score, 77); g.poke(sym.divisor, 0x00, 0x30);
  await g.die(); assert.match(g.text(), /77/);
  const end = Date.now() + 12000;
  while (g.dead() && Date.now() < end) { g.key(0x39); await sleep(60); }
  assert.equal(g.byte(sym.score), 0);
  assert.equal(g.word(sym.divisor), 0xffff);
  assert.ok(g.pc.read_memory(sym.queue, 5).every(v => v === 0), "nothing next to the core");
});

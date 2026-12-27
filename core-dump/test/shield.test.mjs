import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, image, sym, slot, sleep, KEY, SIDE } from "./harness.mjs";

let g;
before(async () => { g = await boot(); });
after(() => g?.quit());

test("fits one boot sector", () => {
  const b = image();
  assert.equal(b.length, 512);
  assert.deepEqual([...b.subarray(510)], [0x55, 0xaa]);
});

test("each arrow turns the shield to its side", async () => {
  await g.fresh();
  const cell = { up: [10, 19], left: [12, 16], right: [12, 23], down: [14, 19] };
  for (const k of ["left", "up", "down", "right"]) {
    g.arrow(k);
    await g.until("shield " + k, () => g.byte(sym.shield) === SIDE[k]);
    await sleep(120);
    for (const o in cell) assert.equal(g.rows()[cell[o][0]][cell[o][1]] === "\xdb", o === k, `${k}: bar on ${o}`);
  }
});

test("other keys do not move the shield", async () => {
  await g.fresh();
  g.arrow("left"); await g.until("left", () => g.byte(sym.shield) === SIDE.left);
  for (const code of [0x1e, 0x39, 0x1c, 0x01, 0x3b, 0x02]) g.key(code);
  await sleep(400);
  assert.equal(g.byte(sym.shield), SIDE.left);
  assert.ok(!g.dead());
});

test("a held arrow neither lags nor jams", async () => {
  await g.fresh();
  for (let i = 0; i < 60; i++) { g.pc.keyboard_send_scancodes([0xe0, KEY.left]); await sleep(10); }
  g.arrow("down");
  await g.until("shield down", () => g.byte(sym.shield) === SIDE.down, 400);
});

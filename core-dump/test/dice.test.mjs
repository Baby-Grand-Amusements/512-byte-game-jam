import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, image, sym, slot, sleep, KEY, SIDE } from "./harness.mjs";

let g;
before(async () => { g = await boot(); });
after(() => g?.quit());

test("random errors use every side, never overlap, and leave time between arrivals", async () => {
  await g.fresh(); g.poke(sym.gap, 0);
  // Run the clock 8x fast for 60 errors: a fair die misses a side about once in ten million tries.
  const count = [0, 0, 0, 0]; let last = "", n = 0;
  for (const end = Date.now() + 40000; n < 60 && Date.now() < end; await sleep(1)) {
    const q = [...g.pc.read_memory(sym.queue, 10)], key = q.join();
    if (key !== last) { last = key;
      const at = q.flatMap((v, i) => v ? [i] : []);
      for (let j = 1; j < at.length; j++) assert.ok(at[j] - at[j - 1] >= 4, "too close: " + key);
      if (q[9]) { assert.ok(q[9] >= 0x30 && q[9] < 0x40, "slot " + q[9]); count[q[9] & 3]++; n++; }
    }
    const next = q.find(v => v); if (next) g.poke(sym.shield, next & 3);
    g.poke(sym.divisor, 0, 0x20);
  }
  assert.ok(n >= 60, "saw " + n);
  assert.ok(count.every(c => c > 0), "sides " + count);
});

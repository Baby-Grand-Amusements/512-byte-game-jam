// The page reads the score from the PC's memory, at the addresses in web/game.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { boot, sym } from "./harness.mjs";

const page = JSON.parse(fs.readFileSync(new URL("../web/game.json", import.meta.url), "utf8"));

test("the page knows where the game keeps its score and its frame", () => {
  assert.deepEqual([page.score, page.frame], [sym.score, sym.frame]);
});

test("after a crash the score is still there, and the frame says that the game is over", async () => {
  const g = await boot();
  try {
    const frame = () => String.fromCharCode(...g.pc.read_memory(page.frame, 2000).filter((_, i) => i % 2 === 0));
    await g.fresh();
    assert.ok(frame().includes("CORE") && !frame().includes("core dumped"));
    g.poke(sym.score, 37);
    await g.die();
    await g.until("the message to be complete", () => frame().includes("core dumped"));
    assert.equal(g.byte(page.score), 37);
  } finally { g.quit(); }
});

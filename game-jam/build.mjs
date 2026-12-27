// Gathers every entry into web/jam.json: the disk image, the card, the source and the judge's notes.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process";
const judge = JSON.parse(fs.readFileSync("judging.json", "utf8"));
const disks = judge.disks.map(d => {
  const bin = fs.readFileSync(d.dir + "/" + d.bin);
  if (bin.length !== 512 || bin.readUInt16LE(510) !== 0xaa55) throw new Error(d.id + " is not a 512-byte boot sector");
  // What is served must be what the source makes.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jam-"));
  fs.copyFileSync(d.dir + "/" + d.asm, tmp + "/g.asm");
  execFileSync("nasm", ["-w-user", "-fbin", "g.asm", "-o", "g.bin"], { cwd: tmp });
  if (!fs.readFileSync(tmp + "/g.bin").equals(bin)) throw new Error(d.id + ": source does not build this binary");
  const card = d.card ?? JSON.parse(fs.readFileSync(d.dir + "/card.json", "utf8"));
  const { dir, bin: b, asm, card: c, ...notes } = d;
  return { ...card, ...notes, hex: bin.toString("hex"), src: fs.readFileSync(d.dir + "/" + d.asm, "utf8") };
});
fs.writeFileSync("web/jam.json", JSON.stringify({ criteria: judge.criteria, disks }));
console.log(disks.map(d => d.id + ": " + d.title).join("\n"));

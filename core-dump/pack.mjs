// Turns the build into the JSON files the page loads (web pages here can't fetch raw .bin files).
import fs from "node:fs";
const map = fs.readFileSync("core.map", "utf8");
const address = name => parseInt(map.match(new RegExp("([0-9A-F]+)\\s+" + name + "\\s"))[1], 16), at = name => address(name) - 0x7c00;
const b64 = f => fs.readFileSync(f).toString("base64");
fs.writeFileSync("web/game.json", JSON.stringify({ code: at("shields"), free: at("s_end"), score: address("score"), frame: address("frame"), hex: fs.readFileSync("core.bin").toString("hex") }));
fs.writeFileSync("web/v86/firmware.json", JSON.stringify({ seabios: b64("vendor/seabios.bin"), vgabios: b64("vendor/vgabios.bin") }));

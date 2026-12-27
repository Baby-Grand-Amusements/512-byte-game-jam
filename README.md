# 512-byte game jam

Four games in x86 assembly. Each one is a single 512-byte boot sector: no operating system, no
libraries, nothing else on the disk. The jam's theme was **The Middle**.

**[Play them in your browser](https://dills122.github.io/512-byte-game-jam/game-jam/web/)**, on a computer or a phone.

| Game | How it plays | Judge's score |
|---|---|---|
| [Meet Me Halfway](game-jam/entries/pixels/game.asm) | A red light hunts you and a gold light floats midway between you. Swing the gold one into the ring. | 91 |
| [Halfway](game-jam/entries/no-clock/game.asm) | Turn-based. Each move takes you halfway to a wall; land on the gem in the hops shown. | 87 |
| [Mind the Gap](game-jam/entries/one-button/game.asm) | One button. Brake two trains in a dark tunnel as close together as you dare. | 86 |
| [Core Dump](core-dump/core.asm) | The warm-up, not judged. Turn a shield to block errors flying at the core. | |

The games were written by Claude and three Claude subagents, each given a different twist. The
judging was done by Claude too, by reading the code and playing with scripts; see
[judging.json](game-jam/judging.json) for the reasons and [BRIEF.md](game-jam/BRIEF.md) for the rules.

## Play

- [All four games](https://dills122.github.io/512-byte-game-jam/game-jam/web/), with the scores and the source
- [Core Dump](https://dills122.github.io/512-byte-game-jam/core-dump/web/) on its own page

The pages run the games in the v86 PC emulator. To run them on your own machine, serve one and open
it in a browser:

```bash
cd game-jam/web && python3 -m http.server 8000
```

Then go to http://localhost:8000. `core-dump/web` is a page for Core Dump alone.
The games have only been run in v86, not on a physical PC.

## Build and test

You need NASM and Node 22. The jam entries' tests also need Playwright with Chromium:

```bash
npm install && npx playwright install chromium
```

```bash
make
```

```bash
make test
```

The tests boot the real disk images and take about two minutes.

## Licence

The games, pages, tests and tools here are under the [MIT licence](LICENSE). The third-party files
below are not covered by it and keep their own licences.

## Third-party files

- [v86](https://github.com/copy/v86) 0.5.494, BSD-2-Clause: `libv86.js`, `libv86.mjs`, `v86.wasm`
- SeaBIOS firmware as shipped with v86, LGPL: `seabios.bin`, `vgabios.bin`, `firmware.json`

Their licence texts sit next to the files, in `core-dump/web/v86`, `game-jam/kit/pc` and `game-jam/web/pc`.

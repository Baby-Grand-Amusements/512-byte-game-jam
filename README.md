# 512-byte game jam

Four games in x86 assembly. Each one is a single 512-byte boot sector: no operating system, no
libraries, nothing else on the disk. The jam's theme was **The Middle**.

**[Play them in your browser](https://baby-grand-amusements.github.io/512-byte-game-jam/game-jam/web/)**, on a computer or a phone.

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

- [All four games](https://baby-grand-amusements.github.io/512-byte-game-jam/game-jam/web/), with the scores and the source
- [Core Dump](https://baby-grand-amusements.github.io/512-byte-game-jam/core-dump/web/) on its own page

The pages run the games in the v86 PC emulator. To run them on your own machine, serve one and open
it in a browser:

```bash
cd game-jam/web && python3 -m http.server 8000
```

Then go to http://localhost:8000. `core-dump/web` is a page for Core Dump alone.
The games have only been run in v86, not on a physical PC.

## Scoreboard

Core Dump on [its own page](https://baby-grand-amusements.github.io/512-byte-game-jam/core-dump/web/) has a public
scoreboard for today, this week and all time. The 512 bytes know nothing of it: the page reads the
score from the PC's memory when the game crashes.

- **A name is optional.** Choose **Skip** and your score stays on your device.
- **Everyone can see your name and scores**, so don't use your full name. **Change name** beside your
  result also lets you remove all your scores.
- **One name works in every game** on this site that shares these scoreboards.
- **The game plays the same without a connection.** A game that started online and couldn't be posted
  is sent the next time you open the page, if that is within a day.

The page contacts `scores.shwimp.dev` when it shows the scoreboard, starts a game or posts a score. If
you choose a name, the service stores that name, your best scores, and your games from the last 7 days.
It also keeps a scrambled fingerprint of your network and browser type for 30 days, to limit spam and to
recognize you if you clear your browser. It never stores your network address.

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
- [Scorecade](https://github.com/dills122/scorecade) 0.1.0-beta.7, MIT: `core-dump/web/scorecade.js`
- SeaBIOS firmware as shipped with v86, LGPL: `seabios.bin`, `vgabios.bin`, `firmware.json`

The licence texts of v86 and SeaBIOS sit next to the files, in `core-dump/web/v86`, `game-jam/kit/pc` and `game-jam/web/pc`.

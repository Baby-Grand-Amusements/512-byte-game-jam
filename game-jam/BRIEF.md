# 512-byte game jam: brief

**Theme: THE MIDDLE.** Read it however you like. The most literal reading (guard the thing in
the centre while stuff flies in) is taken: that is `kit/example.asm`, the organizer's test game.

You also hold one **wildcard card**, given in your message. It is a hard rule.

## Rules
1. The whole game is one x86 boot sector: exactly 512 bytes, ending 55 AA. NASM, real mode, 386 or lower, no OS.
   All 512 bytes are yours; there is no partition table.
2. Keys: arrows, space and enter only (the page has on-screen buttons for exactly those, for phones).
3. It can be lost or finished, it shows how you did, and a key press starts a fresh game.
4. A stranger must grasp it in about ten seconds, from the screen plus the one-line "how to" you write.
5. Always fair: never a situation the player could not have survived or solved.
6. Original idea, not a straight clone of a classic (Snake, Tetris, Pong, Breakout, Flappy Bird).

## Judging (organizer plays every entry)
Fun 35 · Theme 20 · Works, no bugs 20 · Look and sound 15 · Readable source, clever bytes 10

## Hand in, all inside your own folder
- `game.asm`: commented so an interested reader can follow the design and the size tricks
- `game.bin`: built with `nasm -fbin game.asm -o game.bin`
- `card.json`: `{"title", "tagline" (under 60 chars), "howto" (one or two plain sentences), "keys": [which of "up","down","left","right","space","enter" matter]}`
- `test.mjs`: your checks, using the kit; prints pass/fail, under a minute, exit code 1 on failure

## The kit
`kit/jam.mjs` runs your game in the same emulator and browser as the final page: press keys, take
screenshots, read text and RAM, set up situations, measure sound. The comment at its top is the manual.
Look at your screenshots with the Read tool; do not judge the look from the code.

## What the organizer learned the hard way
- The first draft came out 59 bytes over. Draft the whole game early, measure, then squeeze; cut a feature before you cut the feel.
- Savers that worked: keep variables at `[bp+disp8]`; let one routine fall into the next; pick data layouts whose bits
  are already the answer (a slot's bits doubling as colour and table offset); hide two bytes with `db 0x3d` (cmp ax, imm16).
- `mov si, ax` style register moves and `lodsb`/`stosw`/`loop`/`aam`/`xchg ax, r` are your friends. `aam N` divides AL by N in 2 bytes.
- Don't draw straight to the screen in pieces: it can flicker. Compose a frame in RAM and copy it, or change only what moved.
- `hlt` in the main loop: it sleeps until a timer tick (18.2 a second) or a key, and keeps the emulator quick.
- Speeding up the timer itself (ports 40h) gives smooth difficulty. Port 40h passes bytes in pairs, for reads and writes alike: always do two.
- The emulator does not report speaker state when you read port 61h. Keep your own flag. Timer 2 tones and `out 0x61` do work.
- `int 15h, ah=86h` (wait CX:DX microseconds) works, whatever speed you set the timer to.
- After losing, ignore keys for about a second and then empty the keyboard buffer, or a mashing player never sees the result.
- Reset everything on restart. Bugs hid in leftover speed and leftover objects.
- Mixing the timer's low byte into a small multiply-add generator gives fair dice; use its high bits, not its low ones.
- Testing randomness needs a big sample. 14 rolls miss one of four sides 7% of the time, and my first test failed for just that reason.
- In a test, wait for a state to appear; don't assume the next frame has been drawn.

## House rules
- Write only inside your own folder (temporary files too). Read the kit, don't change it. Don't look at the other entries.
- The machine has 4 cores shared by everyone: run one emulator at a time, two at the very most, and always close it.
- Don't publish anything, install anything, or start other agents. No files or network needed beyond the kit.
- Keep it small. A tight, polished little game beats an ambitious one that wobbles. Stop when it is good.

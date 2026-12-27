# Core Dump: design (approved in chat, 2026-12-26)

**Intent.** Guinea pig for an assembly game jam: prove that a small, fun game can be
written in assembly here and played by the user from a link. If it goes well, a simulated
jam with several agent contestants follows (separate piece of work).

**The game.** You guard the CORE in the middle of the screen. Error messages fly in from
the four sides. Arrow keys (or a tap on a side, on a phone) turn a shield that covers one
side at a time. Each blocked error is a point and errors get steadily faster. One miss ends
it: `SEGMENTATION FAULT / core dumped` and the score fill the middle. Any key restarts.

**Rules that matter**
- Always fair: two errors never arrive at the same moment.
- Keys mashed at the moment of death must not skip the game-over message.
- Keys other than the arrows do nothing during play.

**Constraints.** x86 real mode, NASM, no OS. Target: one 512-byte boot sector. If that
makes the game worse, spill over rather than cut the fun. The page around it may use
JavaScript only to run the emulator and pass on input; no game logic in JavaScript.

**Approaches.** (1) Boot sector in the v86 PC emulator on a page: picked; real assembly,
opens from a link. (2) Linux terminal ELF: simplest, but needs a Linux machine to play.
(3) Hand-written WebAssembly: runs in the browser directly, feels less like assembly.

**Not goals.** High-score table, menus, levels, the jam itself.

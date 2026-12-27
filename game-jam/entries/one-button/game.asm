; MIND THE GAP - a game in one 512-byte boot sector. x86 real mode, no OS, 320x200 graphics.
;
; Two trains, one track, a tunnel in the middle. Space hits the brakes. Brake as late as you
; dare: the gap you leave is cut from the bar at the top. Let them touch and it is over.
;
; THE DESIGN
;   Everything is measured in the same pixels. The red rail between the noses IS the gap, and
;   that many pixels vanish from each end of the bar. Every stop also hands back BONUS pixels,
;   so a gap smaller than that grows the bar. Braking too early bleeds you dry, braking too
;   late kills you: the best moment is always right next to the worst one.
;   Each pair you save makes the mountain wider (more track in the dark) and the trains faster,
;   up to a cap that always leaves 60 pixels of open track on both sides to judge them by.
;   For listeners: the rails clack once every 32 pixels of closing gap.
;
; THE BIG TRICK
;   There are no sprites and no frame buffer. `pixel` is one function that answers "what colour
;   is screen offset di?" from the game's numbers: sky, bar, mountain, fire, trains and rails.
;   A frame is that question asked for every pixel of the 16 rows of track (or, between
;   rounds, of the whole picture). Each pixel is written once, with its final colour, so
;   nothing can flicker, and hiding the trains is a single compare.

        bits 16
        cpu 386
        org 0x7c00
        [map symbols game.map]

TRACK   equ 120                 ; first pixel row of the track
ROWS    equ 16                  ; the track, and so a train, is this tall
TRAIN   equ 96                  ; length: three cars of 32 pixels
COLS   equ 320
FINE    equ 64                  ; train positions count 1/64 pixels
BAR     equ 140                 ; half the length of a new bar
BONUS   equ 16
SHOW    equ 96                  ; ticks to look at the result, 1.3 seconds

ticks   equ 0x46c               ; BIOS timer count
keyhead equ 0x41a               ; BIOS keyboard buffer: empty when head = tail
keytail equ 0x41c

%define V(x) [bp + x - vars]    ; variables hang off bp: a byte shorter each time

; Stack and variables sit on memory pages of their own. Writing to the page that holds the
; code would make the emulator throw away its compiled copy of the game, again and again.
start:  xor ax, ax
        mov ds, ax
        mov ss, ax
        mov bp, vars
        mov sp, bp
        cld
        push 0xa000             ; es = screen, for good
        pop es
        mov al, 0xb6            ; speaker timer: square wave
        out 0x43, al
        mov al, 0x40            ; main timer: 1193182 / 4040h = 72 ticks a second
        out 0x40, al
        out 0x40, al
        out 0x42, al            ; speaker: the same low note
        out 0x42, al

new_game:
        mov ax, 0x13            ; 320x200, 256 colours. Also brings the colours back.
        int 0x10
        xor ax, ax
        mov V(score), ax
        mov al, BAR

; ---- a new pair of trains. ax = bar ----
round:  mov V(bar), ax
        mov V(old), ax
        mov ax, V(score)
        cmp al, 15              ; level 0..15
        jb .capped
        mov al, 15
.capped:
        shl ax, 2
        add ax, 40              ; 40..100: half the mountain's width, its height,
        mov V(wide), ax         ; and the trains' least speed, all in one number
        mov V(dark), ax         ; pixels nearer to the middle than this are unlit tunnel
        in al, 0x40             ; dice: the timer's running count, its low five bits...
        and ax, 31
        add ax, V(wide)
        mov V(speed_l), ax
        in al, 0x40             ; ...and the five on top. (Two reads, as they come in pairs. This
        shr al, 3               ; emulator gives the same byte twice, hence different bits.)
        add ax, V(wide)
        mov V(speed_r), ax
        xor ax, ax
        mov V(blast), ax
        mov V(left), ax         ; noses start at the two edges
        mov word V(right), COLS * FINE
        call picture

; ---- one tick: move, look, listen for the key ----
move:   mov ax, V(speed_l)
        add V(left), ax
        mov ax, V(right)
        sub ax, V(speed_r)
        mov V(right), ax
        sub ax, V(left)
        jnb .apart
        mov ah, 0x7f            ; they met: call it a gap of 32 thousand, no bar survives that
        jmp stop
.apart: shr ax, 6
        mov V(gap), ax
        shr al, 3               ; the speaker is on when bits 0 and 1 of port 61h are, which is
        out 0x61, al            ; now true for 8 pixels in every 32: clack, clack, clack
        mov di, TRACK * COLS
        mov cx, ROWS * COLS
        call draw
        mov ax, [ticks]
.wait:  hlt                     ; sleep until an interrupt, but only a tick will do:
        cmp ax, [ticks]         ; a key must not push the trains along
        je .wait
        mov ax, [keytail]
        cmp ax, [keyhead]
        je move
        mov ax, V(gap)
        test ah, ah             ; still 256 or more apart? That was a leftover key press.
        jnz move

; ---- brakes, or a crash. ax = gap ----
stop:   mov V(gap), ax          ; from here on its high byte means: 0 stopped, 7Fh crashed
        sub ax, BONUS
        sub V(bar), ax
        xor ax, ax
        mov V(dark), ax         ; lights on in the tunnel
        mov [ticks], al
.show:  mov al, [ticks]         ; al = ticks since the stop
        cmp al, SHOW
        jae .shown
        out 0x42, al            ; a falling note
        out 0x42, al
        cmp al, V(gap)          ; brakes squeal for one tick per pixel of gap: short is good
        sbb ah, ah              ; ah = FFh while they do
        and al, V(gap + 1)      ; a blast grows by a pixel a tick, and only after a crash
        mov V(blast), al
        or al, ah               ; its low bits also make the speaker sputter
        out 0x61, al
        call picture
        jmp .show
.shown: mov ax, V(bar)
        test ax, ax
        jle over
        inc byte V(score)
        jmp round

over:   mov ax, 0x101b          ; the end: the BIOS turns all 256 colours to grey
        xor bx, bx
        mov ch, 1               ; (cx was 0 after the drawing loop, so this is 256)
        int 0x10
        xor ax, ax
        out 0x61, al            ; hush
        int 0x16                ; wait for a key; the last `draw` emptied the buffer
        jmp new_game

; ---- the whole picture: title and score below, then every pixel above ----
picture:
        mov ah, 2               ; cursor to row 19, column 12
        mov bx, 15              ; page 0, white
        mov dx, 0x130c
        int 0x10
        mov al, V(score)
        aam                     ; al = ones, ah = tens
        add ax, '00'
        xchg al, ah
        mov [title.end - 2], ax
        mov si, title
        mov cx, title.end - title
.char:  lodsb
        mov ah, 0x0e
        int 0x10
        loop .char
        xor di, di
        mov cx, (TRACK + ROWS) * COLS

draw:   mov ax, [keytail]       ; di = where, cx = pixels
        mov [keyhead], ax       ; Forget old keys here, the one place every state passes through:
.next:  call pixel              ; no press outlives a frame, mashing at the end included.
        stosb
        loop .next
        ret

; ---- what colour is the pixel at di? answer in al ----
pixel:  mov ax, di
        xor dx, dx
        mov bx, COLS
        div bx                  ; ax = y, dx = x
        mov bx, dx
        sub bx, COLS / 2
        jns .right
        neg bx
.right: sub ax, TRACK           ; ax = rows below the top of the track
        js .above               ; bx = distance from the middle

        cmp bx, V(dark)
        mov bh, al              ; bh = row of the track, 0..15
        mov al, 0
        jb .done                ; in the dark
        shl dx, 6               ; x, in train units
        mov bl, 0x28            ; red stripe
        mov si, V(left)
        sub si, dx              ; how far behind the left train's nose?
        jae .train
        mov bl, 0x21            ; blue stripe
        mov si, dx
        sub si, V(right)
        jae .train
        mov al, 0x28            ; between the noses: the gap, as a red rail
        cmp bh, 13
        jb .sky
.done:  ret

.train: shr si, 6               ; si = pixels behind the nose
        cmp si, TRAIN
        jae .sky
        mov al, 12              ; the nose is a parabola: starts (12 - row)^2 / 8 pixels back
        sub al, bh
        imul al
        shr ax, 3
        cmp si, ax
        jb .sky
        xchg ax, si
        sub bh, 3               ; rows 3..6 have windows, 6 pixels out of 8
        cmp bh, 3
        ja .body
        test al, 6
        jz .body
        mov al, 0x2c            ; lit yellow
        ret
.body:  and al, 31              ; a slit between cars
        jz .sky
        mov al, bl
        cmp bh, 6
        je .done
        mov al, 28              ; the rest is shaded down through the palette's greys
        sub al, bh
        ret

.above: mov si, bx
        sub si, ax              ; si = |x| + height: a diamond around the tunnel
        cmp si, V(blast)
        jl .fire
        cmp ax, 8 - TRACK       ; top 8 rows: the bar
        jge .hill
        cmp bx, V(old)
        salc                    ; al = FFh if the bar had this pixel, else 0
                                ; (one byte, D6h: undocumented, but every x86 has it)
        cmp bx, V(bar)
        jl .have
        and al, 0x28            ; had it, lost it: red
        jnz .done
.sky:   mov ax, di              ; dusk: a new colour every 4096 pixels, walking the
        shr ax, 12              ; palette's circle of hues from blue to orange
        add al, 104
        ret
.have:  add al, 0x0b            ; 0Ah green, or 0Bh cyan if it was just won
        ret
.hill:  cmp si, V(wide)
        jge .sky
        add al, V(wide)         ; rows below the summit
        cmp al, 14
        mov al, 0x1e            ; snow
        jb .done
        cmp dx, COLS / 2
        salc                    ; the sunny side is the bitwise opposite of the shady one:
        xor al, 0x7f            ; 80h and 7Fh, two blues that happen to go together
        ret
.fire:  xchg ax, si             ; yellow at the rim, then orange, red, violet, blue
        sub al, V(blast)
        sar al, 3
        add al, 0x2c
        ret

title:  db "MIND THE GAP 00"    ; the score is written over the zeros
.end:

%assign FREE 510 - ($ - $$)
%warning FREE bytes left
        times FREE db 0
        dw 0xaa55

        absolute 0x9000
vars:
score   resw 1                  ; pairs saved
bar     resw 1
old     resw 1                  ; the bar before this stop
wide    resw 1
dark    resw 1                  ; = wide, or 0 when the lights are on
speed_l resw 1                  ; 1/64 pixels a tick
speed_r resw 1
left    resw 1                  ; the noses
right   resw 1
gap     resw 1                  ; whole pixels between them
blast   resw 1                  ; radius of the explosion

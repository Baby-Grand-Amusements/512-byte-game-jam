; MEET ME HALFWAY - a game in one 512-byte boot sector. x86 real mode, no OS, VGA mode 13h.
;
; You steer the blue light. The red light hunts you, on an invisible spring. The gold light is
; always exactly in the middle of you two, and that is what has to get into the gold ring.
; So the thing that wants to kill you is half of your steering. If red touches you, it is over.
;
; The picture: nothing is ever erased. Every frame each pixel on the screen fades one step, and
; the lights are drawn again on top. All trails and glow come from that, and so does the absence
; of flicker. A colour byte is made for it: rgbLLLLL = which of red, green, blue are on, and how
; bright (0..31), so "one step darker" is just "minus one".
;
; The lightning is the theme once more: to draw a bolt, find the middle of its two ends, nudge
; it at random, and draw a bolt to it from either end. The middle of the middle of the middle...
;
; Positions are 16-bit, 128 units to a pixel. The walls sit at EDGE, not 0, so that a bolt which
; bulges past the top or left wall does not wrap around.

        bits 16
        cpu 386
        org 0x7c00
        [map symbols game.map]

EDGE    equ 0x10                ; walls, as the high byte of a position (one is 2 pixels)
XWALL   equ EDGE + 304/2
YWALL   equ EDGE + 176/2
MIDX    equ (EDGE + XWALL) / 2
MIDY    equ (EDGE + YWALL) / 2
SCREEN  equ (12 - EDGE*2) * 320 + (8 - EDGE*2)  ; screen address of position 0,0
R       equ 5                   ; a light reaches this far from its centre
THRUST  equ 24                  ; your thrust. Top speed is 15 times that: 2.8 pixels a frame
SPACE   equ 0x39                ; scan codes
UP      equ 0x48
LEFT    equ 0x4b
RIGHT   equ 0x4d
DOWN    equ 0x50

%define V(x)   [bp + x - vars]          ; variables hang off bp: short, and always in segment 0
%define KEY(c) [bp + (c) * 2 - 256]     ; 1 while the key with this scan code is held

start:  cld
        mov ax, 0x13            ; 320x200, 256 colours
        int 0x10
        mov al, 0xa6            ; speaker timer: square wave, set by its high byte alone
        out 0x43, al
        mov al, 0x4e            ; one number, two jobs. Interrupt mask: the timer stays, the
        out 0x21, al            ; keyboard goes, so hlt means "next frame" and nothing else.
        out 0x40, al            ; Timer: 4E4Eh is 59.5 frames a second.
        out 0x40, al
        push 0xa000             ; ds is the screen, for good
        pop ds

        mov dx, 0x3c9           ; palette, 256 times r, g, b (the mode switch left it at entry 0)
        xor bx, bx
        mov si, bx              ; (new_game wants these two at 0)
        mov di, bx
.entry: mov bh, bl
        mov cl, 3               ; the BIOS starts us with cx = 0
.rgb:   mov al, bl
        and al, 31
        add al, al
        add bh, bh              ; is this one on?
        jc .on                  ; yes: it rises evenly
        mul al                  ; no: it rises late, as the square. So bright means white-hot,
        shr ax, 6               ; and the pure colour shows as it cools.
.on:    out dx, al
        loop .rgb
        inc bl
        jnz .entry

; ---- a fresh game is a freshly pushed stack. Here si = di = 0 ----
new_game:
        mov sp, 0x7c00
        mov ax, MIDY << 8
        push ax                 ; The ring starts where the gold light does, so frame one scores:
        push ax                 ; that takes the score from -1 to 0 and puts out the first ring.
        mov dx, ax
        mov cx, (MIDY*2 - 0x18) << 8
        mov bh, 0x18
        pusha                   ; red cx,ax  you bx,dx  gold sp,bp (not used)  red's speed di,si
        push si                 ; your speed
        push si
        push si                 ; row, tock
        push -1                 ; score
        push 16                 ; pull
        enter 0x90, 0           ; bp = vars, and 144 bytes below it for the keys

; ---- once a frame ----
tick:   shr byte V(snd), 1      ; FFh runs 7F 3F 1F 0F 07 03 01 00: as a pitch, a quick chirp
        mov al, V(snd)          ; upwards. Port 61h wants its low two bits set for sound, and
        out 0x42, al            ; that same number has them until it is nearly 0.
        out 0x61, al

        mov ah, 2               ; the score, two digits
        mov bx, 0x00ff
        mov dh, V(row)
        mov dl, 19
        int 0x10
        mov al, V(score)
        aam
        add ax, '00'
        push ax
        mov al, ah
        mov ah, 14
        int 0x10
        pop ax
        mov ah, 14
        int 0x10

        mov cx, 8               ; Keyboard: take up to 8 bytes. With none waiting, the port
.key:   in al, 0x60             ; repeats its last one, which does no harm.
        add al, al              ; carry = key released
        mov ah, -1
        xchg ax, si
        setnc [bp + si]
        loop .key

        hlt                     ; wait for the timer
        xor si, si
        mov di, si              ; (di = 0: the bolt goes from you to red)
.fade:  lodsb                   ; all 65536 bytes one step darker
        test al, 31
        jz .dark
        dec byte [si - 1]
.dark:  loop .fade              ; leaves si = cx = 0

        mov al, V(row)          ; row 0: playing. 24 to 13: dying. 12: dead
        sub al, 12
        js alive
        je dead
        sub word V(tock), 48    ; the score climbs from the bottom to the middle in a second,
        mov ax, V(seed)         ; while red and its lightning jump all over the place
        mov V(red), ax
        mov V(snd), ah
        xchg al, ah
        mov V(red + 2), ax
        jmp draw
dead:   cmp byte KEY(SPACE), 0
        je tick
        jmp new_game

alive:  mov bx, XWALL << 8 | EDGE
        mov al, KEY(RIGHT)
        sub al, KEY(LEFT)
        call axis
        dec si                  ; axis added 4, y is at 2
        dec si
        mov bh, YWALL
        mov al, KEY(DOWN)
        sub al, KEY(UP)
        call axis
        test cl, 0xfc           ; red within 8 pixels of you, both ways?
        jnz .safe
        mov byte V(row), 24
.safe:  test ch, 0xf8           ; gold within 8 pixels of the ring?
        jnz draw

        inc byte V(score)
        cmp byte V(pull + 1), 2 ; the spring gets stiffer, up to a point where you can still
        ja .stiff               ; always get away (tested, see test.mjs)
        add word V(pull), 16
.stiff: dec byte V(snd)         ; 0 -> FFh, chirp
        mov dl, 80              ; the next ring, up to 80 pixels from the middle
        call rnd
        add ah, MIDX
        mov V(ring), ax
        call rnd
        add ah, MIDY
        mov V(ring + 2), ax
        mov di, ring - red      ; for one frame the bolt goes to the new ring: look, there!

draw:   mov bx, V(di + red)
        mov cx, V(di + red + 2)
        mov si, V(you)
        mov di, V(you + 2)
        mov dx, 0x32eb          ; dh = blue, half bright. dl = 128 or more, so 128 points
        call bolt
        mov si, ring - gold
.light: imul dx, dx, 0xd9db     ; The colour table, in 4 bytes. A search over many starts and
        mov bx, V(si + gold)    ; factors turned up 32EBh and D9DBh: dh goes 32h (the bolt), C2h,
        mov cx, V(si + gold + 2) ; 9Eh, 7Eh, DFh: hollow gold, red, blue, gold.
        call light
        sub si, 4
        jns .light
        jmp tick

; ---- move you, red and gold along one axis ----
; si = 0 for x or 2 for y, al = -1, 0 or 1 for your keys, bh and bl = the walls.
; Collects in cl and ch how far red is from you, and gold from the ring.
axis:   cbw
        imul ax, ax, THRUST
        call move
        mov ax, V(si + red)     ; dx = you
        add ax, dx
        rcr ax, 1
        mov V(si + gold), ax    ; the middle
        sub dx, ax              ; dx = half the way from red to you
        sub ax, V(si + ring)
        mov al, dh              ; ah = gold to ring, al = red to gold, in steps of 2 pixels.
        add ax, 0x0402          ; -4..3 and -2..1 become 0..7 and 0..3: no high bits.
        or cx, ax               ; Any high bit on either axis is a miss.
        mov ax, dx
        imul word V(pull)       ; the spring: the further, the harder
        xchg ax, dx
        add si, 4               ; and on into move, for red

move:   add ax, V(si + speed)   ; ax = push
        mov dx, ax
        sar dx, 4               ; 1/16 is lost to drag. The last bit shifted out is in the
        sbb ax, dx              ; carry, so this rounds, and you drift no way in particular
        mov dx, V(si + you)
        add dx, ax
        cmp dh, bl
        jb .wall
        cmp dh, bh
        jb .free
.wall:  neg ax                  ; bounce
        add dx, ax
.free:  mov V(si + you), dx
        mov V(si + speed), ax
        ret

rnd:    imul ax, V(seed), 25173 ; ax = random, from -dl to dl pixels
        inc ax
        mov V(seed), ax
        mov al, ah
        imul dl
        ret

; ---- lightning from si,di to bx,cx. dl = how wild, dh = colour ----
bolt:   pusha
.half:  shr dl, 1
        jz .dot
        push bx
        push cx
        add bx, si              ; bx,cx = the middle, give or take
        rcr bx, 1
        call rnd
        sar ax, 3
        add bx, ax
        add cx, di
        rcr cx, 1
        call rnd
        sar ax, 3
        add cx, ax
        call bolt               ; one half by calling ourselves,
        mov si, bx
        mov di, cx
        pop cx
        pop bx
        jmp .half               ; the other by going round again
.dot:   call locate
        mov [di + SCREEN], dh
        popa
        ret

locate: shr cx, 7               ; position bx,cx -> di
        imul di, cx, 320
        shr bx, 7
        add di, bx
        ret

; ---- a round light at bx,cx. dh = colour ----
; Brightness is 31 minus the distance squared. Subtracting from 31 is xor 31, and those five
; bits come with the colour. A colour without them gives a light inside out: the ring.
light:  call locate
        mov cl, -R
.row:   mov bx, -R*2 - 1        ; counts up to 0; add R+1 and it is -R..R
.pixel: lea ax, [bx + R + 1]
        imul al
        mov ch, al
        mov al, cl
        imul al
        add al, ch
        cmp al, 31
        ja .out
        xor al, dh
        mov [di + bx + SCREEN - R*320 + R + 1], al
.out:   inc bx
        jnz .pixel
        add di, 320
        inc cx
        cmp cl, R + 1
        jne .row
        ret

%assign FREE 510 - ($ - $$)
%warning FREE bytes left
        times FREE db 0
        dw 0xaa55

; ---- memory, from the bottom up. x,y pairs. The order of the pushes above, and of drawing ----
        absolute 0x7c00 - 32 - 4
snd     resw 1
seed    resw 1                  ; survives a restart
vars:   resw 1                  ; bp points here
pull    resw 1
score   resw 1
tock    resb 1
row     resb 1                  ; where the score is, and so whether you are dead
speed   resw 4                  ; you, red
gold    resw 2
you     resw 2
red     resw 2
ring    resw 2

; CORE DUMP - a game in one 512-byte boot sector. x86 real mode, no OS, 40x25 text.
; Turn the shield with the arrow keys. Block the errors. Miss one and it all ends.
;
; Sides are numbered 0 up, 1 left, 2 right, 3 down.
;
; Errors in flight live in `queue`, one slot per step of distance from the core. Each step
; shifts the whole queue one slot inward, so only one error can ever arrive at a time and
; every hit is blockable. A slot is 0 when empty, else 0011nnss: nn = name, ss = side.
; That layout is picked so slot>>2 is already a bright text colour (0Ch..0Fh) and slot&0Ch
; is already the offset of a 4-letter name.

        bits 16
        cpu 386
        org 0x7c00
        [map symbols core.map]

STEPS   equ 10                  ; slots between the screen edge and the shield
PACE    equ 3                   ; timer ticks per step
ticks   equ 0x46c               ; BIOS tick counter; we reset its low byte every step
frame   equ 0x8000              ; each frame is composed here, then copied to the screen

%define AT(row, col) (frame + ((row) * 40 + (col)) * 2)
%define BOX(h, w)    ((h) << 8 | (w))
%define V(x)         [bp + x - queue]   ; variables hang off bp: a byte shorter each time

start:  xor ax, ax
        mov ds, ax
        mov es, ax
        mov ss, ax
        mov sp, start
        mov bp, queue
        cld
        inc ax                  ; mode 1: 40x25 colour text
        int 0x10
        mov ah, 1               ; hide the cursor
        mov ch, 0x20
        int 0x10
        mov al, 0xb6            ; speaker timer: square wave
        out 0x43, al

new_game:
        mov di, bp              ; empty queue, no gap, shield up, score 0
        mov cx, zero_end - queue
        xor ax, ax
        rep stosb
        dec ax
        call set_speed

main:   call read_keys
        cmp byte [ticks], PACE
        jb draw
        mov byte [ticks], 0

; ---- one step: everything moves one slot closer ----
        call hush               ; end the last blip
        mov si, bp
        mov di, bp
        lodsb
        xchg ax, bx             ; bl = whatever just arrived
        mov cx, STEPS - 1
        rep movsb
        xor ax, ax              ; what enters at the far end: usually nothing
        dec byte V(gap)
        jns .enter
        in al, 0x40             ; stir the dice with the timer's low byte
        add V(seed), al
        in al, 0x40             ; (it hands out bytes in pairs, so take the other too)
        imul ax, V(seed), 25173
        inc ax
        mov V(seed), ax
        mov al, ah
        aam 4                   ; al = 0..3, ah = the bits above
        add al, 3               ; next one follows 4 to 7 steps behind
        mov V(gap), al
        mov al, ah
        and al, 0x0f            ; random name and side
        or al, 0x30
.enter: stosb

        and bx, 0x33            ; 0 if nothing arrived, else 30h + side
        jz draw
        and bl, 3
        cmp bl, V(shield)
        jne game_over
        inc byte V(score)
        mov al, 5               ; blip, about 900 Hz
        call sound
        mov ax, V(divisor)      ; the timer itself runs 1/64 faster per point
        mov cx, ax
        shr cx, 6
        sub ax, cx
        call set_speed

; ---- compose a frame ----
draw:   mov di, frame           ; memory: a field of dim dots
        mov cx, 40 * 25
        mov ax, 0x08fa
        rep stosw

        imul bx, V(shield), 4   ; the shield
        mov di, [bx + shields]
        mov dx, [bx + shields + 2]
        mov ah, V(blip)         ; cyan, or yellow while the blip is sounding
        add ah, 0x0b
        mov al, 0xdb
        call rect

        mov di, AT(11, 17)      ; the core
        mov dx, BOX(3, 6)
        mov ax, 0x2f20
        call rect
        mov di, AT(11, 18)
        mov si, s_core
        call put4

        mov si, bp              ; the errors
        mov dh, 0               ; dh = distance
.slot:  lodsb
        push si
        mov bl, al
        and bx, 0x0c
        lea si, [bx + names]
        mov bl, al
        and bl, 3
        shr al, 2
        jz .next                ; empty slot
        mov dl, al              ; colour
        mov al, [bx + deltas]
        imul dh                 ; how far along its lane
        add bx, bx
        add ax, [bx + lanes]
        xchg ax, di
        mov ah, dl
        call put4
.next:  pop si
        inc dh
        cmp dh, STEPS
        jb .slot

        mov di, AT(13, 20)
        call finish
        hlt                     ; sleep until a tick or a key
        jmp main

; ---- the error reaches the middle ----
game_over:
        mov di, AT(9, 9)
        mov dx, BOX(7, 22)
        mov ax, 0x4f20
        call rect
        mov di, AT(10, 11)
        mov si, s_dead
        mov cl, s_dumped - s_dead
        call puts
        mov di, AT(12, 14)
        mov cl, s_end - s_dumped
        call puts
        mov di, AT(14, 20)
        call finish
        mov al, 0x20            ; a low groan
        call sound
        mov ah, 0x86            ; wait a second, ignoring the keys you were still mashing
        mov cx, 16
        int 0x15
        call hush
        call read_keys
        xor ax, ax
        int 0x16
        jmp new_game

; ---- helpers ----
read_keys:                      ; handle every waiting key; arrows turn the shield
        mov ah, 1
        int 0x16
        jz .done
        xor ax, ax
        int 0x16
        mov al, ah
        sub al, 0x47            ; up 48h, left 4Bh, right 4Dh, down 50h -> 1, 4, 6, 9
        aam 3                   ; divided by 3 -> 0, 1, 2, 3
        cmp ah, 3
        ja read_keys
        mov V(shield), ah
        jmp read_keys
.done:  ret

rect:   movzx cx, dl            ; di = where, dh x dl = size, ax = cell
        push di
        rep stosw
        pop di
        add di, 80
        dec dh
        jnz rect
        ret

put4:   mov cl, 4
puts:   lodsb                   ; si = text, cx = length, ah = colour, di = where
        stosw
        loop puts
        ret

finish: mov al, V(score)        ; di = where the score's last digit goes
.digit: aam
        add al, '0'
        mov [di], al
        dec di
        dec di
        mov al, ah
        test al, al
        jnz .digit
        push 0xb800             ; then the finished frame to the screen in one go: no flicker
        pop es
        mov si, frame
        xor di, di
        mov cx, 40 * 25
        rep movsw
        push ds
        pop es
        ret

set_speed:                      ; ax = timer divisor
        mov V(divisor), ax
        out 0x40, al
        mov al, ah
        out 0x40, al
        ret

sound:  out 0x42, al            ; al = pitch, higher is lower
        out 0x42, al
        mov al, 3               ; speaker on
        db 0x3d                 ; "cmp ax, imm16": swallows the next instruction
hush:   mov al, 0               ; speaker off
        out 0x61, al
        mov V(blip), al
        ret

; ---- data, by side: up, left, right, down ----
shields dw AT(10, 16), BOX(1, 8)
        dw AT(10, 16), BOX(5, 1)
        dw AT(10, 23), BOX(5, 1)
        dw AT(14, 16), BOX(1, 8)
lanes   dw AT(9, 18), AT(12, 12), AT(12, 24), AT(15, 18)
deltas  db -80, -2, 2, 80
names   db "SEGVNULLOOPSLEAK"
s_core  db "CORE"
s_dead  db "SEGMENTATION FAULT"
s_dumped db "core dumped"
s_end:

%assign FREE 510 - ($ - $$)
%warning FREE bytes left
        times FREE db 0
        dw 0xaa55

        absolute 0x7e00
queue   resb STEPS
gap     resb 1
shield  resw 1
score   resb 1
blip    resb 1                  ; 3 while the speaker is on, else 0
zero_end:
divisor resw 1
seed    resw 1

; HALFWAY - a turn-based game in one 512-byte boot sector. x86 real mode, no OS, 320x200.
;
; An arrow key hops you to the middle: halfway between where you are and that wall.
; Reach the green gem in the number of hops shown. A hop that brings you no nearer (counted in
; hops, not in distance) costs a heart. So does landing on a mine, which also throws you back.
;
; THE RULE. The board is 16 x 16 and a cell is one byte, row in the high digit, column in the
; low one. Halving is a shift: hop left is x >> 1, hop right is x >> 1 with the top bit set,
; and up and down do the same to the other digit. So a position is the last four hops you made
; each way, and the way to plan is backwards, from the gem.
;
; THE BOARD. `grid` holds one byte per cell, and that byte is everything there is to know:
;     1       the gem
;     n       open floor, and the gem is n - 1 hops away (n = 2..10)
;     0, FFh  a mine
; The numbers are filled in backwards from the gem, so any cell that has one can reach the gem.
; Cells that got none (walled in, or over 9 hops out) are still 0 and simply become mines:
; there is no such thing as standing somewhere hopeless. After "dec", the flags alone tell
; gem (zero) from mine (negative) from floor.
;
; NO CLOCK. The game waits inside the BIOS for a key. Nothing moves until there is one.

        bits 16
        cpu 386
        org 0x7c00
        [map symbols game.map]

MINE    equ 0xff
REACH   equ 10                  ; largest number on the grid: 9 hops, so one digit will do
NOTHING equ 0x90                ; high byte of an unused stretch of memory, all zeros

%define V(x)  [bp + x - base]   ; variables hang off bp: a byte shorter each time

start:  xor ax, ax
        mov ds, ax
        mov ss, ax
        mov sp, start
        mov bp, base
        mov bx, grid            ; bx stays here for good, so [bx + si] is a cell
        push 0xa0a0             ; the screen, less the top line of text
        pop es
        cld
        mov al, 0x13            ; mode 13h: 320x200, a byte per pixel
        int 0x10
        mov al, 0xb6            ; speaker timer: square wave
        out 0x43, al

; ---- a gem! (the start falls in here too: the score begins at -1) ----
gem:    inc byte V(score)
        mov si, 255
.burst: mov byte [bx + si], 1   ; gems everywhere
        dec si
        jns .burst
        call draw
        mov di, 9
.tune:  mov ax, di              ; divisors 9, 8, .. 1: up the harmonic series
        call tone
        dec di
        jnz .tune

; ---- deal a board, and deal again until it suits ----
level:  mov si, 255
.clear: mov byte [bx + si], 0
        dec si
        jns .clear
        mov cl, V(score)        ; 4 more mines per gem, and from 32 gems on it starts over
        shl cx, 2               ; (cx was 0: both ways here end a count at 0)
        and cl, 0x7f
        inc cx
.mine:  imul ax, V(seed), 25173 ; dice: multiply, and add the BIOS clock
        add ax, [0x46c]
        mov V(seed), ax
        movzx si, ah            ; the high bits are the good ones
        mov byte [bx + si], MINE
        loop .mine
        mov dl, 1               ; the last mine becomes the gem
        mov [bx + si], dl

.pass:  mov si, 255             ; every empty cell one hop from a dl gets dl + 1
.cell:  cmp byte [bx + si], 0
        jne .next
        mov di, 3
.dir:   mov ax, si
        call hop
        xlatb
        cmp al, dl
        jne .other
        inc ax
        mov [bx + si], al
.other: dec di
        jns .dir
.next:  dec si
        jns .cell
        inc dx
        cmp dl, REACH
        jne .pass

        mov al, V(pos)          ; suits = not on a mine or the gem, and the gem is at most
        xlatb                   ; 1 + score/2 hops away. Unsigned, one compare does it all
        dec ax
        dec ax
        add al, al
        cmp al, V(score)
        ja level
        call forget

; ---- the player's turn ----
turn:   mov al, V(pos)          ; write the numbers into the text, then the text on the screen
        xlatb
        add al, '0' - 1
        mov V(m_hops), al
        mov al, V(score)
        aam
        add ax, '00'
        xchg al, ah
        mov V(m_gems), ax
        mov si, text
        mov cl, text_end - text
.char:  lodsb
        mov ah, 0x0e            ; colour bl = 0Fh, white: that is why grid ends in 0Fh
        int 0x10
        loop .char
        cmp al, '0'             ; the last character was the number of hearts
        je over
        call draw

.key:   xor ax, ax              ; wait for a key. A plan may be typed ahead: keys are only
        int 0x16                ; forgotten when the board or the plan has changed
        mov al, ah              ; scan code
        sub al, 0x47            ; up 48h, left 4Bh, right 4Dh, down 50h -> 1, 4, 6, 9
        aam 3                   ; divided by 3 -> 0, 1, 2, 3
        cmp ah, 3
        ja .key
        movzx di, ah            ; di = direction
        mov ax, V(pos)
        push ax
        call hop
        xchg ax, si             ; si = where we will land
.slide: mov ax, V(pos)
        cmp ax, si
        je .there
        add al, V(di + step)
        mov V(pos), al
        call draw
        mov al, 6
        call tone
        jmp .slide

.there: pop di                  ; di = where we came from
        mov al, [bx + si]
        inc ax
        cmp al, [bx + di]       ; exactly one hop nearer?
        jne .waste
        cmp al, 2
        je gem
        jmp .ring               ; the note is the distance: it climbs as you close in

.waste: dec ax                  ; undo the inc, then the usual test
        dec al
        jns .stay
        mov V(pos), di          ; a mine: back you go
.stay:  dec byte V(hearts)
        mov bh, NOTHING         ; look at empty memory for a moment: 0 is a mine, so the
        call draw               ; board turns to mines. With no hearts left it stays that way
        mov bh, grid >> 8
        mov al, 0x30
.ring:  call tone
        jmp turn

over:   mov ax, 0x00ff          ; a second of rumble, deaf to keys you were still mashing
        call tone
        xor ax, ax
        int 0x16
        int 0x19                ; new game = boot again. The disk has the clean copy of
                                ; every variable, so there is no reset code to get wrong

; ---- helpers ----
hop:    mov ah, al              ; al = cell, di = direction -> ax = cell hopped to
        shr al, 1               ; halve both digits
        and al, 0x77            ; (what fell out of the row must not enter the column)
        or al, V(di + wall)     ; and for right and down add 8
        xor al, ah
        and al, V(di + axis)    ; keep only the digit that this direction moves
        xor al, ah
        mov ah, 0
        ret

tone:   out 0x42, al            ; ax = pitch, higher is lower, and very low is also long
        out 0x42, al
        xchg ax, cx
        shr cx, 4               ; 1/15 s per 16
        mov al, 3               ; speaker on
        out 0x61, al
        mov ah, 0x86            ; wait cx:dx microseconds
        mov dx, 20000
        int 0x15
        mov al, 0               ; speaker off
        out 0x61, al
        jcxz forgot             ; a long one means a hop went wrong, so
forget: mov ax, [0x41c]         ; drop the keys typed before now: buffer head = tail
        mov [0x41a], ax
forgot: ret

; The whole board, in the order the pixels lie in memory, so nothing is drawn twice and
; nothing flickers. A cell is 20 x 12 pixels and 16 x 20 = 320: a strip of 20 pixels at a
; time, the strips just follow each other and di never needs adjusting.
draw:   pusha
        xor di, di
        cwd                     ; dx = pixel line * 16 + column (ax is never negative here)
.strip: mov ax, dx
        mov cl, 12 * 16
        div cl                  ; al = row, ah = line within the row * 16 + column
        mov ch, al
        mov al, ah
        aam 16
        xchg ah, ch             ; ch = line within the row
        aad 16
        xchg ax, si             ; si = row * 16 + column = the cell
        push dx
        push bx
        mov dl, [bx + si]       ; dl = what is there

        mov al, V(pos)          ; al = cell ^ us         a digit is 0: same row / column
        mov ah, al              ; ah = cell ^ (us >> 1)  low 3 bits of a digit are 0:
        shr ah, 1               ;                        halfway to one of the two walls
        mov bx, si
        mov bh, bl
        xor ax, bx
        mov bl, 0x37            ; bright floor: a place you can hop to
        test ax, 0x07f0
        jz .floor
        test ax, 0x700f
        jz .floor
        mov bl, 0x7f            ; blue floor: the way from you to the walls
        test al, 0xf0
        jz .floor
        test al, 0x0f
        jz .floor
        mov bl, 0xc8            ; dark floor

.floor: mov bh, 0x1c            ; an orb is four rings, each the next palette colour
        cmp si, V(pos)          ; us: light grey to white
        je .orb
        mov bh, 0x30            ; the gem: green to cyan
        dec dl
        jz .orb
        mov bh, 0x28            ; a mine: red to orange
        js .orb
        mov bh, bl              ; nothing: rings a shade off the floor

.orb:   mov cl, -10             ; ring = (x*x + y*y*1.5) / 10, 1.5 as pixels are not square
        mov al, ch
        sub al, 6
        imul al
        imul dx, ax, 3
        shr dx, 1
.pixel: mov al, cl
        imul al
        add ax, dx
        aam 10
        cmp ah, 4
        mov al, bl
        jae .put
        mov al, bh
        add al, ah
.put:   stosb
        inc cl
        cmp cl, 10
        jne .pixel
        pop bx
        pop dx
        inc dx
        cmp dh, 16 * 12 * 16 >> 8
        jne .strip
        popa
        ret

; ---- data. By direction: up, left, right, down ----
base:
score   db -1
pos     dw 0x77                 ; start in the middle
text    db 13, " HOPS "         ; 13 = back to the start of the line
m_hops  db "0  GEMS "
m_gems  db "00  ", 3
hearts  db "9"                  ; the count lives here, as a digit, ready to print
text_end:
wall    db 0, 0, 0x88, 0x88
axis    db 0xf0, 0x0f, 0x0f     ; and 0F0h, shared with the next table
step    db -16, -1, 1, 16

%assign FREE 510 - ($ - $$)
%warning FREE bytes left
        times FREE db 0
        dw 0xaa55

seed    equ start + 0x200       ; just past the sector, so that it survives a new game
grid    equ 0x7f0f

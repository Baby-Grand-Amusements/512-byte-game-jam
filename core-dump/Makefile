# One run of nasm makes both files. The map holds the addresses the tests and pages use.
core.bin core.map &: core.asm
	nasm -fbin core.asm -o core.bin -l core.lst

# Everything the page serves that comes from the build.
web: core.bin core.map
	cp core.asm web/core.asm.txt
	node pack.mjs

test: core.bin core.map
	node --test --test-concurrency=4 test/*.test.mjs

clean:
	rm -f core.bin core.lst core.map
.PHONY: web test clean

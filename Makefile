ENTRIES = game-jam/entries/pixels game-jam/entries/no-clock game-jam/entries/one-button

# Assemble every game and refresh both web pages.
all:
	$(MAKE) -C core-dump web
	for d in $(ENTRIES); do (cd $$d && nasm -w-user -fbin game.asm -o game.bin) || exit 1; done
	cd game-jam && node build.mjs

test: all
	$(MAKE) -C core-dump test
	for d in $(ENTRIES); do echo "== $$d"; (cd $$d && node test.mjs) || exit 1; done
.PHONY: all test

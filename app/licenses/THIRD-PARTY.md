# Third-party components and licenses

MaxDoom001 bundles the following components.  The application is fully
offline; these URLs are provenance/source-availability references only.

## PrBoom 2.5.0 (DOOM engine)

- Project: https://github.com/UstymUkhman/webDOOM (PrBoom port)
- Commit used: `d859ca74907f8306c4f17a22e1d38980ea864ecc`
- Upstream PrBoom: http://prboom.sourceforge.net/
- License: GNU General Public License, version 2 (see `GPL-2.0.txt`)
- Bundled source: `source/webDOOM-prboom-src.tar.gz`
- The Emscripten wrapper files from webDOOM are MIT-licensed
  (see `webDOOM-MIT.txt`); the engine remains GPL-2.0.

## Freedoom Phase 1 0.13.0 (game data)

- Project: https://freedoom.github.io/
- Release: https://github.com/freedoom/freedoom/releases/tag/v0.13.0
- File used: `freedoom1.wad`
- SHA-256: see `build-info.json`
- License: modified BSD 3-clause (see `Freedoom-COPYING.txt`)
- Credits: `Freedoom-CREDITS.txt`, `Freedoom-CREDITS-MUSIC.txt`

No id Software shareware or commercial WAD is included.

## Emscripten runtime

The generated JavaScript/wasm interface embeds the Emscripten runtime.  The
corresponding engine source and build files are included in the source
tarball; the toolchain itself is available from https://emscripten.org/.

## GPL written offer

The complete corresponding source for the GPL-covered engine used in this
widget is included in `source/webDOOM-prboom-src.tar.gz` inside this package.
It is also available from the upstream repository at the commit above.

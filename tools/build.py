#!/usr/bin/env python3
"""
Build the MaxDoom001 Tizen 6.0 WGT.

Inputs (all local, downloaded once during development):
  third_party/webDOOM/public/doom1.js     PrBoom/WebDOOM Emscripten JS
  third_party/webDOOM/public/doom1.wasm   PrBoom WebAssembly binary
  third_party/webDOOM/data/prboom.wad     PrBoom required data WAD
  third_party/freedoom/.../freedoom1.wad  Freedoom Phase 1 IWAD (BSD-3-Clause)

Outputs:
  app/engine/doom.js + doom.wasm
  app/data/manifest.js + chunk-NNN.js + wasm.js (base64, no XHR)
  app/licenses/*
  app/source/webDOOM-prboom-src.tar.gz
  app/assets/icon.png
  dist/MaxDoom001.wgt
  dist/SHA256SUMS

The build is offline after the inputs exist. It never installs packages,
updates the OS, changes VPN settings or touches a TV.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import os
import re
import shutil
import struct
import sys
import tarfile
import uuid
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
BUILD = ROOT / "build"
DIST = ROOT / "dist"

ENGINE_DIR = ROOT / "third_party" / "webDOOM"
ENGINE_PUBLIC = ENGINE_DIR / "public"
FREEDOOM_DIR = ROOT / "third_party" / "freedoom" / "freedoom-0.13.0"
FREEDOOM_ZIP = ROOT / "third_party" / "freedoom" / "freedoom-0.13.0.zip"
FREEDOOM_SHA256 = "3f9b264f3e3ce503b4fb7f6bdcb1f419d93c7b546f4df3e874dd878db9688f59"
ENGINE_COMMIT = "d859ca74907f8306c4f17a22e1d38980ea864ecc"

PACKAGE_ID = "MaxDoom001"
APP_ID = "MaxDoom001.MaxDoom001"
APP_VERSION = "1.0.3"
CHUNK_BYTES = 4 * 1024 * 1024
ZIP_DATE = (2024, 1, 1, 0, 0, 0)


def log(message: str) -> None:
    print(f"[build] {message}", flush=True)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def require_file(path: Path) -> None:
    if not path.is_file():
        raise SystemExit(f"Missing required input: {path}")


def parse_wad(data: bytes) -> list[tuple[str, int, int]]:
    if len(data) < 12:
        raise ValueError("WAD is too short")
    signature, count, table_offset = struct.unpack_from("<4sII", data, 0)
    if signature not in (b"IWAD", b"PWAD"):
        raise ValueError(f"Not a WAD: {signature!r}")
    if table_offset + count * 16 > len(data):
        raise ValueError("WAD lump table is out of range")
    lumps = []
    for index in range(count):
        file_pos, size, raw_name = struct.unpack_from("<II8s", data, table_offset + index * 16)
        name = raw_name.split(b"\0", 1)[0].decode("ascii", "replace")
        if file_pos + size > len(data):
            raise ValueError(f"Lump {name} is out of range")
        lumps.append((name, file_pos, size))
    return lumps


def pcm_to_wav(pcm: bytes, sample_rate: int) -> bytes:
    data_size = len(pcm)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,  # PCM
        1,  # mono
        sample_rate,
        sample_rate,  # byte rate for 8-bit mono
        1,  # block align
        8,  # bits per sample
        b"data",
        data_size,
    )
    return header + pcm


def silent_wav(sample_rate: int = 11025, milliseconds: int = 35) -> bytes:
    samples = max(1, sample_rate * milliseconds // 1000)
    return pcm_to_wav(b"\x80" * samples, sample_rate)


def dmx_lump_to_wav(lump: bytes) -> bytes | None:
    """Convert a Doom DMX sound lump to a mono 8-bit RIFF WAV.

    A few Freedoom lumps are a DMX header followed by a WAVE file without the
    leading RIFF magic.  Handle that case explicitly so the result is valid.
    """
    if len(lump) < 8:
        return None
    if lump[8:12] == b"WAVE" and b"fmt " in lump[8:32]:
        rest = lump[8:]
        return b"RIFF" + struct.pack("<I", len(rest)) + rest

    fmt, rate, length = struct.unpack_from("<HHI", lump, 0)
    if fmt != 3 or not (4000 <= rate <= 48000):
        return None
    if length > len(lump) - 8 or length == 0:
        return None
    return pcm_to_wav(lump[8:8 + length], rate)


def sfx_names_from_engine() -> list[str]:
    source = (ENGINE_DIR / "src" / "sounds.c").read_text(encoding="utf-8", errors="replace")
    start = source.index("sfxinfo_t S_sfx[]")
    block = source[start:]
    end = block.index("};")
    block = block[:end]
    names = re.findall(r'\{\s*"([^"]+)"\s*,', block)
    return [name for name in names if name != "none"]


def build_sfx(freedoom_wad: bytes) -> tuple[dict[str, bytes], dict[str, str]]:
    lumps = {}
    for name, file_pos, size in parse_wad(freedoom_wad):
        if name.startswith("DS"):
            lumps[name.upper()] = freedoom_wad[file_pos:file_pos + size]

    names = sfx_names_from_engine()
    sounds: dict[str, bytes] = {}
    origin: dict[str, str] = {}
    converted = 0
    silent = 0

    for name in names:
        candidates = ["DS" + name.upper()]
        if name.lower().startswith("ds"):
            candidates.append("DS" + name[2:].upper())
        data = None
        source_lump = None
        for candidate in candidates:
            if candidate in lumps:
                data = dmx_lump_to_wav(lumps[candidate])
                if data:
                    source_lump = candidate
                    break
        if data is None:
            data = silent_wav()
            source_lump = "SILENT"
            silent += 1
        else:
            converted += 1
        filename = f"/sfx/ds{name.lower()}.wav"
        sounds[filename] = data
        origin[filename] = source_lump

    log(f"SFX: {len(sounds)} files ({converted} from Freedoom WAD, {silent} silent fallbacks)")
    return sounds, origin


def build_package_data(prboom_wad: bytes, freedoom_wad: bytes,
                       sounds: dict[str, bytes]) -> tuple[bytes, dict, dict[str, str]]:
    entries: list[tuple[str, bytes]] = [
        ("/prboom.wad", prboom_wad),
        ("/doom1.wad", freedoom_wad),
    ]
    for filename in sorted(sounds):
        entries.append((filename, sounds[filename]))

    blob = bytearray()
    files = []
    for filename, data in entries:
        start = len(blob)
        blob.extend(data)
        end = len(blob)
        files.append({
            "start": start,
            "audio": 0,
            "end": end,
            "filename": filename,
        })

    blob_bytes = bytes(blob)
    meta = {
        "files": files,
        "remote_package_size": len(blob_bytes),
        "package_uuid": str(uuid.uuid5(uuid.NAMESPACE_URL, "maxdoom001:" + sha256_bytes(blob_bytes))),
    }
    return blob_bytes, meta, dict((f["filename"], f["filename"]) for f in files)


def patch_engine(js: str, meta: dict[str, str]) -> str:
    pattern = re.compile(r'loadPackage\(\{"files":.*?"package_uuid":"[^"]+"\}\)', re.S)
    matches = pattern.findall(js)
    if len(matches) != 1:
        raise SystemExit(f"Expected exactly one loadPackage metadata block, found {len(matches)}")

    metadata_json = json.dumps(meta, separators=(",", ":"), ensure_ascii=True)
    js = pattern.sub(lambda _match: "loadPackage(" + metadata_json + ")", js, count=1)

    # The wasm is embedded too, but keep the fallback filename consistent.
    js = js.replace("doom1.wasm", "doom.wasm")
    js = js.replace("doom1.wast", "doom.wast")
    js = js.replace("doom1.temp.asm.js", "doom.temp.asm.js")

    notice = (
        "/*\n"
        " * MaxDoom 001 engine bundle\n"
        " * PrBoom 2.5.0 (GPL-2.0-or-later) via UstymUkhman/webDOOM.\n"
        " * Corresponding source: app/source/webDOOM-prboom-src.tar.gz\n"
        " * and https://github.com/UstymUkhman/webDOOM commit " + ENGINE_COMMIT + "\n"
        " */\n"
    )
    return notice + js


def write_chunks(data: bytes, wasm: bytes) -> tuple[int, str]:
    data_dir = APP / "data"
    if data_dir.exists():
        shutil.rmtree(data_dir)
    data_dir.mkdir(parents=True)

    chunks = []
    for index, offset in enumerate(range(0, len(data), CHUNK_BYTES)):
        chunk = data[offset:offset + CHUNK_BYTES]
        encoded = base64.b64encode(chunk).decode("ascii")
        filename = f"chunk-{index:03d}.js"
        (data_dir / filename).write_text(
            f"MaxDoomData.add({index},\"{encoded}\");\n", encoding="ascii"
        )
        chunks.append(filename)

    manifest = {
        "total": len(data),
        "chunkSize": CHUNK_BYTES,
        "chunks": chunks,
    }
    (data_dir / "manifest.js").write_text(
        "window.MaxDoomManifest=" + json.dumps(manifest, separators=(",", ":")) + ";\n",
        encoding="ascii",
    )

    encoded_wasm = base64.b64encode(wasm).decode("ascii")
    (data_dir / "wasm.js").write_text(
        "MaxDoomData.setWasm(\"" + encoded_wasm + "\");\n", encoding="ascii"
    )

    total_size = sum((data_dir / name).stat().st_size for name in chunks)
    total_size += (data_dir / "wasm.js").stat().st_size
    total_size += (data_dir / "manifest.js").stat().st_size
    log(f"Embedded data: {len(data)} bytes in {len(chunks)} chunks; wasm {len(wasm)} bytes")
    log(f"Generated JS payload: {total_size} bytes")
    return len(chunks), sha256_bytes(data)


def make_icon() -> None:
    from PIL import Image, ImageDraw, ImageFont

    assets = APP / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    size = 512
    image = Image.new("RGB", (size, size), (8, 4, 1))
    draw = ImageDraw.Draw(image)

    # subtle vertical bands
    for y in range(size):
        shade = int(10 + 18 * (y / size))
        draw.line([(0, y), (size, y)], fill=(shade, max(3, shade // 3), 1))

    draw.rectangle([12, 12, size - 12, size - 12], outline=(243, 178, 43), width=8)
    draw.rectangle([28, 28, size - 28, size - 28], outline=(150, 52, 10), width=3)

    font_paths = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]
    font_big = None
    font_small = None
    for path in font_paths:
        if os.path.exists(path):
            font_big = ImageFont.truetype(path, 126)
            font_small = ImageFont.truetype(path, 64)
            break
    if font_big is None:
        font_big = ImageFont.load_default()
        font_small = ImageFont.load_default()

    def centered(text: str, y: int, font, fill, shadow=(70, 16, 0)) -> None:
        width = draw.textlength(text, font=font)
        x = (size - width) / 2
        draw.text((x + 5, y + 5), text, font=font, fill=shadow)
        draw.text((x, y), text, font=font, fill=fill)

    centered("MAX", 66, font_big, (243, 178, 43))
    centered("DOOM", 188, font_big, (212, 58, 24))
    centered("001", 330, font_small, (243, 178, 43))

    # small "TIZEN 6.0" footer
    footer_font = None
    for path in font_paths:
        if os.path.exists(path):
            footer_font = ImageFont.truetype(path, 28)
            break
    if footer_font is None:
        footer_font = ImageFont.load_default()
    width = draw.textlength("TIZEN 6.0", font=footer_font)
    draw.text(((size - width) / 2, 430), "TIZEN 6.0", font=footer_font, fill=(160, 145, 120))

    image.save(assets / "icon.png", "PNG", optimize=True)
    log("Icon: app/assets/icon.png (512x512 PNG)")


def copy_licenses() -> None:
    licenses = APP / "licenses"
    if licenses.exists():
        shutil.rmtree(licenses)
    licenses.mkdir(parents=True)

    copies = [
        (ENGINE_DIR / "COPYING", "GPL-2.0.txt"),
        (ENGINE_DIR / "LICENSE", "webDOOM-MIT.txt"),
        (ENGINE_DIR / "README", "PrBoom-README.txt"),
        (ENGINE_DIR / "AUTHORS", "PrBoom-AUTHORS.txt"),
        (FREEDOOM_DIR / "COPYING.txt", "Freedoom-COPYING.txt"),
        (FREEDOOM_DIR / "CREDITS.txt", "Freedoom-CREDITS.txt"),
        (FREEDOOM_DIR / "CREDITS-MUSIC.txt", "Freedoom-CREDITS-MUSIC.txt"),
        (FREEDOOM_DIR / "README.html", "Freedoom-README.html"),
    ]
    for source, name in copies:
        if source.is_file():
            shutil.copyfile(source, licenses / name)
        else:
            log(f"WARNING: missing license source {source}")

    third_party = f"""# Third-party components and licenses

MaxDoom001 bundles the following components.  The application is fully
offline; these URLs are provenance/source-availability references only.

## PrBoom 2.5.0 (DOOM engine)

- Project: https://github.com/UstymUkhman/webDOOM (PrBoom port)
- Commit used: `{ENGINE_COMMIT}`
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
"""
    (licenses / "THIRD-PARTY.md").write_text(third_party, encoding="utf-8")
    log("Licenses copied")


def make_source_tarball() -> None:
    source_dir = APP / "source"
    if source_dir.exists():
        shutil.rmtree(source_dir)
    source_dir.mkdir(parents=True)

    archive_path = source_dir / "webDOOM-prboom-src.tar.gz"

    def include(path: Path) -> bool:
        relative = path.relative_to(ENGINE_DIR)
        parts = relative.parts
        if not parts:
            return False
        if parts[0] in {".git", "public", "build", "VisualC6", "VisualC8", "ICONS"}:
            return False
        if path.name in {"doom2.wad", "doom1.wad", "preview.gif"}:
            return False
        if path.suffix in {".o", ".bc", ".wasm", ".data"}:
            return False
        return path.is_file()

    with tarfile.open(archive_path, "w:gz", format=tarfile.GNU_FORMAT) as archive:
        for path in sorted(ENGINE_DIR.rglob("*")):
            if not include(path):
                continue
            info = archive.gettarinfo(str(path), arcname=str(Path("webDOOM") / path.relative_to(ENGINE_DIR)))
            info.mtime = 1704067200
            info.uid = 0
            info.gid = 0
            info.uname = "root"
            info.gname = "root"
            with path.open("rb") as handle:
                archive.addfile(info, handle)

    readme = f"""# Engine source for MaxDoom001

`webDOOM-prboom-src.tar.gz` contains the PrBoom 2.5.0 source tree and the
WebDOOM Emscripten build files at commit `{ENGINE_COMMIT}`.

- Engine license: GPL-2.0 (see ../licenses/GPL-2.0.txt)
- Wrapper license: MIT (see ../licenses/webDOOM-MIT.txt)
- Upstream: https://github.com/UstymUkhman/webDOOM
- PrBoom: http://prboom.sourceforge.net/

The wasm binary in this app was built from this source by the WebDOOM
project.  The Freedoom IWAD is data, not part of the engine source:

- https://github.com/freedoom/freedoom/releases/tag/v0.13.0
- SHA-256 of the release zip: `{FREEDOOM_SHA256}`
"""
    (source_dir / "README.md").write_text(readme, encoding="utf-8")
    log(f"Source tarball: {archive_path.relative_to(ROOT)} ({archive_path.stat().st_size} bytes)")


def write_build_info(data_sha: str, wasm_sha: str, data_size: int, chunk_count: int) -> None:
    freedoom_wad = FREEDOOM_DIR / "freedoom1.wad"
    info = {
        "package": PACKAGE_ID,
        "applicationId": APP_ID,
        "version": APP_VERSION,
        "profile": "tv-samsung",
        "requiredVersion": "6.0",
        "unsigned": True,
        "offline": True,
        "engine": {
            "name": "PrBoom",
            "version": "2.5.0",
            "wrapper": "UstymUkhman/webDOOM",
            "commit": ENGINE_COMMIT,
            "license": "GPL-2.0",
            "wasmSha256": wasm_sha,
        },
        "iwad": {
            "name": "Freedoom: Phase 1",
            "version": "0.13.0",
            "file": "freedoom1.wad",
            "sha256": sha256_file(freedoom_wad),
            "license": "BSD-3-Clause",
        },
        "data": {
            "bytes": data_size,
            "sha256": data_sha,
            "chunks": chunk_count,
            "chunkBytes": CHUNK_BYTES,
        },
        "notes": [
            "No id Software shareware or commercial WAD is bundled.",
            "The WGT is unsigned and cannot be installed on a TV until signed.",
            "Music is not decoded by the bundled Emscripten SDL_mixer; Freedoom SFX are bundled.",
        ],
    }
    (APP / "build-info.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")


def zip_tree(source: Path, destination: Path) -> None:
    files = []
    for path in sorted(source.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(source)
        if any(part in {".git", "node_modules", "__pycache__"} for part in relative.parts):
            continue
        if path.name in {".DS_Store", "Thumbs.db"}:
            continue
        files.append((relative, path))

    files.sort(key=lambda item: (item[0].as_posix() != "config.xml", item[0].as_posix()))

    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for relative, path in files:
            info = zipfile.ZipInfo(relative.as_posix(), date_time=ZIP_DATE)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            with path.open("rb") as handle:
                archive.writestr(info, handle.read())


def package_wgt() -> Path:
    DIST.mkdir(parents=True, exist_ok=True)
    wgt = DIST / f"{PACKAGE_ID}.wgt"
    if wgt.exists():
        wgt.unlink()
    zip_tree(APP, wgt)
    log(f"WGT: {wgt.relative_to(ROOT)} ({wgt.stat().st_size} bytes, unsigned)")
    checksum = f"{sha256_file(wgt)}  {wgt.name}\n"
    (DIST / "SHA256SUMS").write_text(checksum, encoding="utf-8")
    return wgt


def main() -> int:
    for path in [
        ENGINE_PUBLIC / "doom1.js",
        ENGINE_PUBLIC / "doom1.wasm",
        ENGINE_DIR / "data" / "prboom.wad",
        FREEDOOM_DIR / "freedoom1.wad",
    ]:
        require_file(path)

    if FREEDOOM_ZIP.is_file():
        actual = sha256_file(FREEDOOM_ZIP)
        if actual != FREEDOOM_SHA256:
            raise SystemExit(f"Freedoom zip checksum mismatch: {actual}")

    freedoom_wad = (FREEDOOM_DIR / "freedoom1.wad").read_bytes()
    if freedoom_wad[:4] != b"IWAD":
        raise SystemExit("freedoom1.wad is not an IWAD")
    prboom_wad = (ENGINE_DIR / "data" / "prboom.wad").read_bytes()
    wasm = (ENGINE_PUBLIC / "doom1.wasm").read_bytes()
    engine_js = (ENGINE_PUBLIC / "doom1.js").read_text(encoding="utf-8", errors="replace")

    log(f"Freedoom IWAD: {len(freedoom_wad)} bytes, sha256 {sha256_file(FREEDOOM_DIR / 'freedoom1.wad')}")
    log(f"PrBoom wasm: {len(wasm)} bytes, sha256 {sha256_bytes(wasm)}")

    sounds, sfx_origin = build_sfx(freedoom_wad)
    data, meta, _ = build_package_data(prboom_wad, freedoom_wad, sounds)
    patched_js = patch_engine(engine_js, meta)

    engine_dir = APP / "engine"
    if engine_dir.exists():
        shutil.rmtree(engine_dir)
    engine_dir.mkdir(parents=True)
    (engine_dir / "doom.js").write_text(patched_js, encoding="utf-8")
    (engine_dir / "doom.wasm").write_bytes(wasm)

    chunk_count, data_sha = write_chunks(data, wasm)

    BUILD.mkdir(exist_ok=True)
    (BUILD / "maxdoom.data").write_bytes(data)
    (BUILD / "data-meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    (BUILD / "sfx-origin.json").write_text(json.dumps(sfx_origin, indent=2) + "\n", encoding="utf-8")

    make_icon()
    copy_licenses()
    make_source_tarball()

    readme = ROOT / "README.md"
    if readme.is_file():
        shutil.copyfile(readme, APP / "README.md")

    write_build_info(data_sha, sha256_bytes(wasm), len(data), chunk_count)
    wgt = package_wgt()

    print()
    log(f"Data sha256: {data_sha}")
    log(f"WGT sha256:  {sha256_file(wgt)}")
    log("Done. This WGT is UNSIGNED and was not installed on a TV.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

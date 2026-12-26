"""Check the packaged resources against the checkout without installing dependencies."""
import argparse
import base64
import gzip
import hashlib
import html
import json
from pathlib import Path
import re
import zipfile


ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source"
MODEL = ROOT / "vendor" / "mediapipe"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def check_web(directory):
    page = (directory / "index.html").read_text(encoding="utf-8")
    cards = re.findall(r'<script type="application/octet-stream" id="([^"]+)">cards/([^<]+)</script>', page)
    check(len(cards) == 289 and len(set(cards)) == 289, "Incorrect web card count")
    for label, name in cards:
        check(name == label + ".webp", f"Incorrect web card path for {label}")
        if label.startswith("picture-"):
            source = ROOT / "assets" / "sheets" / name.removeprefix("picture-")
        else:
            source = ROOT / "portraits" / name.replace("studio-source-", "face-")
        check(source.read_bytes() == (directory / "cards" / name).read_bytes(),
              f"Incorrect web image for {label}")
    detector = "landmarks-v17.js"
    check(detector in page and (directory / detector).read_text(encoding="utf-8") ==
          (MODEL / "face-model.js").read_text(encoding="utf-8"), "Incorrect lazy-loaded detector")
    print("PASS: 289 linked web images and lazy-loaded detector")


def check_model(page):
    notice = (MODEL / "NOTICE.txt").read_text(encoding="utf-8")
    license_text = (MODEL / "LICENSE.txt").read_text(encoding="utf-8")
    check(html.escape(notice + "\n\n" + license_text) in page, "Missing MediaPipe notices")
    # Verify the actual four payloads embedded in the game, including the
    # decompressed WASM. The fifth hash in NOTICE is the upstream npm archive.
    expected = re.findall(r"^[a-f0-9]{64}$", notice, re.M)
    expected += re.findall(r"^SHA-256 ([a-f0-9]{64})$", notice, re.M)[-1:]
    payloads = re.findall(r"unpack\('([A-Za-z0-9+/=]+)'\)", page)
    check(len(payloads) == len(expected) == 4, "Unexpected MediaPipe dependency count")
    hashes = []
    for s in payloads:
        raw = base64.b64decode(s, validate=True)
        if raw.startswith(b"\x1f\x8b"):
            raw = gzip.decompress(raw)
        hashes.append(hashlib.sha256(raw).hexdigest())
    check(sorted(hashes) == sorted(expected), "MediaPipe payloads differ from NOTICE.txt")


def check_webp(raw, name):
    # A portrait should have no camera/location, author, or arbitrary attachment metadata.
    pos = 12
    while pos + 8 <= len(raw):
        chunk = raw[pos:pos + 4]
        check(chunk in (b"VP8 ", b"VP8X", b"ICCP", b"VP8L", b"ALPH"),
              f"Unexpected WebP chunk {chunk!r} in {name}")
        size = int.from_bytes(raw[pos + 4:pos + 8], "little")
        pos += 8 + size + (size % 2)
    check(pos == len(raw), f"Incorrect WebP chunk size in {name}")


def check_cast(page):
    records = {}
    for name, filename in (("cast", "roster"), ("archive", "archive"), ("rivals", "matchups")):
        anchor = f"const {name}="
        obj, _ = json.JSONDecoder().raw_decode(page, page.index(anchor) + len(anchor))
        check(obj == json.loads((SRC / (filename + ".json")).read_text(encoding="utf-8-sig")),
              f"Embedded {name} does not match the checkout")
        records[name] = obj

    main = {f["id"] for f in records["cast"]}
    archive = {f["id"] for f in records["archive"]}
    check(len(main) == 280 and len(archive) == 28 and not main & archive, "Roster mismatch")
    check(set(records["rivals"]) == main, "Incomplete blind challenge")
    for person, choices in records["rivals"].items():
        check(set(choices) == {"eyes", "lips", "eye", "side", "nose"}, f"Missing clue for {person}")
        for clue, ids in choices.items():
            check(len(ids) == len(set(ids)) == 20 and set(ids) <= main - {person},
                  f"Invalid opponents for {person} / {clue}")

    sheets = {f["sheet"] for f in records["cast"] + records["archive"]}
    check(len(sheets) == 109, "Sheet count changed")
    images = {f"picture-{n}": ROOT / "assets" / "sheets" / f"{n}.webp" for n in sheets}
    for group in range(6):
        for slot in range(30):
            key = f"{group}-{slot}"
            images[f"studio-source-{key}"] = ROOT / "portraits" / f"face-{key}.webp"
    pattern = r'<script type="application/octet-stream" id="([^"]+)">data:image/webp;base64,([^<]+)</script>'
    for match in re.finditer(pattern, page):
        name, payload = match.groups()
        check(name in images, f"Unknown or duplicate image {name}")
        image = base64.b64decode(payload, validate=True)
        check(image == images.pop(name).read_bytes(), f"Wrong image in slot {name}")
        check_webp(image, name)
    check(not images, f"Missing image slots {list(images)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", type=Path, nargs="?", default=Path("dist"))
    parser.add_argument("--web", action="store_true", help="Also check dist/web from build_web.py")
    args = parser.parse_args()
    files = list(args.dist.glob("*.html"))
    check(len(files) == 1, f"Expected one offline HTML file in {args.dist}")
    output = files[0]
    with zipfile.ZipFile(output.with_suffix(".zip")) as z:
        check(z.namelist() == [output.name] and z.read(output.name) == output.read_bytes(),
              "Release ZIP must contain exactly the offline game")
    page = output.read_text(encoding="utf-8")
    check(not re.search(r'<(?:script|img|link)\s[^>]*(?:src|href)=["\'](?:https?:|//)', page, re.I),
          "Remote dependency in offline game")
    check_cast(page)
    check_model(page)
    print("PASS: ZIP, 308 characters, 1,400 opponent lists, 289 WebPs and MediaPipe")
    if args.web:
        check_web(args.dist / "web")


if __name__ == "__main__":
    main()

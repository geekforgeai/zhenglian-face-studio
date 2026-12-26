"""Build the offline game from this checkout using only the Python standard library."""
import argparse
import base64
import html
import json
from pathlib import Path
import zipfile

import engine


SRC = Path(__file__).resolve().parent
ROOT = SRC.parent
VENDOR = ROOT / "vendor"
TITLE = "正脸挺好的-V3.27-无感精塑版"
STYLES = (
    "style studio spot copy reverse works blind insights photo editor-nav "
    "photo-beauty photo-rating photo-search photo-remake home pair stages reversal "
    "flip mystery-day calm calm-create calm-photo calm-studio edit-zoom edit-protect"
).split()
APP = (
    "app editor edit-protect edit-layout edit-zoom studio blind album "
    "pair stages reversal spot copy insights mystery-day calm router"
).split()
PHOTO = (
    "photo-bridge photo-render photo-model photo-warp photo-retouch photo-beauty "
    "photo-rating photo-search photo-casting photo-portrait photo-remake photo"
).split()


def get(name):
    return (SRC / name).read_text(encoding="utf-8-sig")


def data(name):
    return json.loads(get(name))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def inject(text, marker, value):
    require(text.count(marker) == 1, f"Expected one template slot {marker}")
    return text.replace(marker, value)


def scripts(names):
    return "\n;\n".join(get(f"{name}.js") for name in names)


def styles():
    for name in STYLES:
        css = get(f"{name}.css")
        if name in {"stages", "pair", "reversal", "flip"}:
            css = css.replace("#homeSpot", ":is(#homeSpot,.day-board)")
        yield css


def photo_module():
    vendor = VENDOR / "mediapipe"
    factory = (vendor / "face-model.js").read_text(encoding="utf-8")
    assignment = "document.currentScript.createDetector="
    require(factory.startswith(assignment), "Unexpected MediaPipe wrapper")
    photo = "const offlineDetector=" + factory[len(assignment):] + "\n" + scripts(PHOTO)
    notices = "\n\n".join(
        (vendor / name).read_text(encoding="utf-8") for name in ("NOTICE.txt", "LICENSE.txt")
    )
    profiles = data("portrait-profiles.json")
    require(len(profiles) == 6 and all(
        len(rows) == 30 and all(len(row) == 18 for row in rows) for rows in profiles
    ), "Expected 6 sets of 30 portrait profiles")
    locked = data("locked-lips.json")
    require(len(locked) == 6 and all(0 <= i < 30 for group in locked for i in group),
            "Invalid portrait index in locked-lips.json")
    photo = inject(photo, "/*CAST_PROFILES*/[]", get("portrait-profiles.json"))
    photo = inject(photo, "/*LOCKED_LIPS*/[]", get("locked-lips.json"))
    require("</script" not in photo.lower(), "Unexpected script terminator in photo module")
    return inject(get("photo.html"), "<!--NOTICES-->", html.escape(notices)), photo


def template(labels):
    photo_html, photo_js = photo_module()
    parts = {
        "STYLE": "\n".join(styles()),
        "RIVALS": get("matchups.json"),
        "ENGINE": engine.make(VENDOR / "renderer"),
        "FACES": get("roster.json"),
        "ARCHIVE": get("archive.json"),
        "SHEETS": json.dumps(labels),
        "APP": scripts(APP),
        "PHOTO_HTML": photo_html,
        "PHOTO_JS": photo_js,
    }
    terms = (ROOT / "LICENSE").read_text(encoding="utf-8")
    attribution = ("Copyright 2026 zhouyiyi0220 · Original code only. "
                   "Portrait assets excluded. Third-party components retain their own terms.")
    notice = '<template id="project-license">' + html.escape(attribution + "\n" + terms) + '</template>'
    page = inject(get("shell.html"), "</body>", notice + "\n</body>")
    for key, value in parts.items():
        page = inject(page, f"/*{key}*/", value)
    require("portraits/" not in page and "script.src" not in page, "External runtime dependency")
    before, after = page.split("<!-- EMBEDDED PORTRAITS -->")
    return before, after


def embedded_webp(label, path, seen):
    raw = path.read_bytes()
    require(raw[:4] == b"RIFF" and raw[8:12] == b"WEBP" and
            int.from_bytes(raw[4:8], "little") + 8 == len(raw), f"Invalid WebP in {path}")
    require(raw not in seen, f"Duplicate portrait image in {path}")
    seen.add(raw)
    encoded = base64.b64encode(raw).decode("ascii")
    return (f'<script type="application/octet-stream" id="{label}">'
            f'data:image/webp;base64,{encoded}</script>')


def build(output_dir, dev=False):
    cast, archive, packs = data("roster.json"), data("archive.json"), data("packs.json")
    require(len(cast) == 280 and len(archive) == 28 and len(packs) == 109, "Incorrect roster size")
    require(len({f["id"] for f in cast + archive}) == 308, "Duplicate character id")
    # Historical sheet IDs have gaps. Renumbering would invalidate saved references.
    require(set(packs) == {str(f["sheet"]) for f in cast + archive} and
            all(n.isascii() and n.isdigit() for n in packs), "Inconsistent roster sheet references")
    labels = {n: f"picture-{n}" for n in packs}
    before, after = template(labels)
    seen = set()
    images = [embedded_webp(label, ROOT / "assets" / "sheets" / f"{n}.webp", seen)
              for n, label in labels.items()]
    for group in range(6):
        for slot in range(30):
            key = f"{group}-{slot}"
            images.append(embedded_webp(f"studio-source-{key}",
                                        ROOT / "portraits" / f"face-{key}.webp", seen))

    output_dir.mkdir(parents=True, exist_ok=True)
    output = output_dir / ("dev.html" if dev else TITLE + ".html")
    with output.open("w", encoding="utf-8", newline="\n") as stream:
        stream.write(before)
        stream.writelines(images)
        stream.write(after)
    print(output, output.stat().st_size, "bytes, 308 characters and 180 studio portraits")
    if dev:
        return

    # Fixed ZIP metadata keeps a clean build independent of checkout timestamps.
    compressed = output.with_suffix(".zip")
    entry = zipfile.ZipInfo(output.name, date_time=(1980, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    with zipfile.ZipFile(compressed, "w") as z:
        z.writestr(entry, output.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(compressed) as z:
        require(z.namelist() == [output.name] and z.read(output.name) == output.read_bytes(),
                "ZIP does not match the offline HTML")
    print(compressed, compressed.stat().st_size, "bytes, verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, help="Destination relative to the current directory")
    parser.add_argument("--dev", action="store_true", help="Write only dev.html for a local preview")
    args = parser.parse_args()
    build(args.output_dir or (ROOT if args.dev else ROOT.parent), args.dev)

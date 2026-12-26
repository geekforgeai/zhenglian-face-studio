"""Match a tested version tag to the changelog and prepare GitHub assets."""
from hashlib import sha256
from pathlib import Path
import re
import shutil
import sys


def prepare(tag, root):
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise ValueError("Expected a vMAJOR.MINOR.PATCH tag")
    version = tag[1:]
    dist = root / "dist"
    change = (root / "CHANGELOG.md").read_text(encoding="utf-8").split("\n## ", 2)[1]
    heading, notes = change.split("\n", 1)
    if not heading.startswith(f"[{version}](") or f"/tag/{tag}) · " not in heading:
        raise ValueError("Tag does not match the newest changelog entry")
    edition = heading.split(" · ", 1)[1].strip()
    short = version.removesuffix(".0")
    title = f"正脸挺好的 V{short} · {edition}"
    (dist / "title.txt").write_text(title, encoding="utf-8")
    (dist / "notes.md").write_text(notes.strip() + "\n", encoding="utf-8")
    output = dist / "release"
    output.mkdir(exist_ok=True)
    entries = []
    for ext in ("html", "zip"):
        source = dist / f"正脸挺好的-V{short}-{edition}.{ext}"
        entries.append((source, f"zhenglian-{version}.{ext}"))
    entries.append((root / "docs/play.png", f"play-{version}.png"))
    with (output / "SHA256SUMS.txt").open("w", encoding="utf-8", newline="\n") as checksums:
        for source, name in entries:
            shutil.copyfile(source, output / name)
            print(sha256(source.read_bytes()).hexdigest(), name, sep="  ", file=checksums)


if __name__ == "__main__":
    prepare(sys.argv[1], Path(__file__).resolve().parents[1])

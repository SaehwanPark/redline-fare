"""Audit tracked sources, generated inputs and every path and payload in a game ZIP."""
from collections import Counter
import gzip
import json
from pathlib import Path
import re
from subprocess import check_output
import sys
import unicodedata
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
NAME = re.compile(
  r"red[\s._-]*line(?:[\s._-]*fare)?|philly[\s._-]*fare"
  r"|레드[\s._-]*라인(?:[\s._-]*페어)?|필리[\s._-]*페어",
)
RPM = re.compile(r"\b(?:redlineRpm|redlineTaper|is-redline)\b|near redline\b")
# Number of literal references required to read or replay a historic format.
COMPAT = {
  "src/shared/storage-keys.ts": 2,
  "tests/progression-store.test.ts": 1, "tests/save-backup.test.ts": 2,
  "tests/settings.test.ts": 2, "tests/trophies.test.ts": 1,
  "dev/browser/backups.ts": 1, "dev/drive/trophy-restore.ts": 1,
  "dev/circuit/versions.ts": 2, "dev/competition/upgrade.ts": 1,
  "dev/competition/upgrade-roster.ts": 1, "dev/duel/prior-lap.ts": 2,
  "dev/legends/restore-v3.ts": 1, "dev/mountain/restore.ts": 1,
  "scripts/archive-path.mjs": 2, "scripts/art-release-runs.mjs": 2,
  "scripts/legends-browser-laps.mjs": 1, "scripts/legends-headless.mjs": 1,
}
# Filenames, metadata or credits of the original recordings, not new exports.
MEDIA = {
  "dev/duel/night.ts": 1, "scripts/art-reel-pair.mjs": 4,
  "scripts/art-reel-slate.mjs": 1, "scripts/duel-cut.mjs": 2, "scripts/render-radio.mjs": 2,
}
# Limit historical names to reviewed works, archived releases and migration notes.
LEGACY = ("redline-fare", "philly-fare")
RECORDS = {
  "CHANGELOG.md": 3, "docs/drive.md": 9, "docs/drive-rename.md": 2,
  "docs/quality.md": 1, "docs/art-reference.md": 6, "docs/art-motion-replay.md": 1,
  "docs/art-release.md": 2, "docs/human-playtest.md": 3,
  "docs/validation-0.4.1.md": 7, "docs/validation-1.0.0.md": 5,
  "docs/validation-1.9.1.md": 2, "docs/track-duel-results.md": 3,
}
ARCHIVE = re.compile(r"-(?:1\.\d+\.\d+|\$\w+|\*|버전)\.zip")
counts = Counter()
errors = []


def scan(path, data, bundled=False):
  counts["zip" if bundled else "tracked"] += 1
  if not bundled and path.startswith("."):
    counts["hidden"] += 1
  if data.startswith(b"\x1f\x8b"):
    data = gzip.decompress(data)
  try:
    source = data.decode()
  except UnicodeDecodeError:
    source = ""
  text = unicodedata.normalize("NFKC", path + "\n" + source)
  if len(text) > 500000 and text.isascii():
    lower = text.lower()
    if "red" not in lower and "philly" not in lower:
      return
    del lower
  hits = []
  for m in NAME.finditer(text.lower()):
    if RPM.search(text[max(0, m.start()-5):m.end()+5]) or text[m.start()-3:m.end()] == "엔진 레드라인":
      counts["rpm"] += 1
    else:
      hits.append(m)
  if not hits:
    return
  if not bundled and (path.startswith(("docs/data/", "docs/metrics/"))):
    counts["history"] += len(hits)
    return
  if not bundled and path == "scripts/check-names.py" and len(hits) == 3:
    counts["checker"] += 3
    return
  if path == "LICENSE" and len(hits) == 1 and "Saehwan Park and Redline Fare contributors" in source:
    counts["copyright"] += 1
    return
  if bundled and (path.endswith(".js") or path == "index.html"):
    # Only a quoted storage prefix, never an application symbol or title.
    key = "zip/" + path
    bound = [m for m in hits if m.group() in LEGACY
             and text[m.start()-1] in "'\"`" and text[m.end():m.end()+1] in ("'", '"', "`", ":")]
    if path == "index.html":
      prefix = json.dumps(["drive-lets-drive", *LEGACY], separators=(",", ":"))
      if "for (const id of " + prefix + ")" not in text or len(bound) != 2:
        errors.append(("unexpected language lookup", path))
    counts["wire"] += len(bound)
    hits = [m for m in hits if m not in bound]
  else:
    key = ("zip/" if bundled else "") + path
  if not bundled and path in COMPAT:
    valid = [m for m in hits if m.group() in LEGACY]
    if len(valid) == COMPAT[path]:
      counts["compat"] += len(valid)
      hits = [m for m in hits if m not in valid]
  if not bundled and len(hits) == MEDIA.get(path):
    counts["media"] += len(hits)
    return
  if not hits:
    return
  if not bundled and path.startswith("docs/") and path.endswith(".md") and not path.startswith("docs/validation-"):
    # Historical ZIP names are part of the reproduction command.
    archives = [m for m in hits if m.group() in LEGACY and ARCHIVE.match(text, m.end())]
    counts["archives"] += len(archives)
    hits = [m for m in hits if m not in archives]
  if not hits:
    return
  if not bundled and len(hits) == RECORDS.get(path):
    counts["records"] += len(hits)
    return
  errors.append((key, len(hits), hits[0].group(), text.count('\n', 0, hits[0].start())))


files = check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().rstrip('\0').split('\0')
for path in files:
  scan(path, (ROOT / path).read_bytes())
if len(sys.argv) > 1:
  archive = Path(sys.argv[-1])
  if NAME.search(unicodedata.normalize("NFKC", archive.name)):
    errors.append(("archive", archive.name))
  with ZipFile(archive) as bundle:
    for item in bundle.infolist():
      scan(item.filename, bundle.read(item), True)
  if counts["wire"] != 5:
    errors.append(("storage literals in ZIP", counts["wire"]))
print(json.dumps({**counts, "unlisted": len(errors)}, sort_keys=True))
if errors:
  print(json.dumps(errors, ensure_ascii=False, indent=2))
  sys.exit(1)

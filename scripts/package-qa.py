"""Create a reproducible QA or release archive from a verified production build."""

from argparse import ArgumentParser
import hashlib
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
OUT = ROOT / "artifacts"
MAX_BYTES = 50 * 1024 * 1024


def registered_files():
  source = ROOT / "assets-manifest.json"
  manifest = json.loads(source.read_text(encoding="utf-8"))
  files = {source.name: source}
  for entry in manifest["assets"]:
    name = entry["path"]
    if name.startswith("public/"):
      files[name.removeprefix("public/")] = ROOT / name
    if "notice" in entry:
      files[entry["notice"]] = ROOT / "public" / entry["notice"]
    if "download" in entry:
      files[entry["download"]] = ROOT / name
  for entry in manifest["software"]:
    name = entry["notice"]
    files[name] = ROOT / name.replace("licenses/", "node_modules/", 1)
  return files


def build_files(graph, refs):
  """Trace all Vite imports from the page, including split style sheets."""
  entry = graph["index.html"]
  if not entry.get("isEntry") or "./" + entry["file"] not in refs:
    raise ValueError("The Vite entry does not match index.html")
  pending = ["index.html"]
  visited = set()
  names = set()
  while pending:
    key = pending.pop()
    if key in visited:
      continue
    if key not in graph:
      raise ValueError(f"Missing Vite dependency {key}")
    visited.add(key)
    node = graph[key]
    names.add(node["file"])
    names.update(node.get("css", []))
    names.update(node.get("assets", []))
    pending.extend(node.get("imports", []))
    pending.extend(node.get("dynamicImports", []))
  return names


def package(release=False):
  version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
  if not re.fullmatch(r"\d+\.\d+\.\d+", version):
    raise ValueError("Expected an a.b.c version in package.json")

  assets = registered_files()
  required = {"index.html", "ASSETS_LICENSE.md"}.union(assets)
  files = {}
  for path in sorted(DIST.rglob("*")):
    name = path.relative_to(DIST).as_posix()
    if path.is_symlink():
      raise ValueError(f"Unexpected symbolic link in dist/{name}")
    if not path.is_file():
      continue
    if name not in required and not (
      name.startswith("assets/") and path.suffix in {".js", ".css", ".wasm"}
    ):
      raise ValueError(f"Review unexpected production file dist/{name}")
    files[name] = path

  missing = required.difference(files)
  if missing:
    raise ValueError(f"Missing production files {sorted(missing)}")
  for name, original in assets.items():
    if files[name].read_bytes() != original.read_bytes():
      raise ValueError(f"Packaged asset differs from its registered file {name}")

  html = files["index.html"].read_text(encoding="utf-8")
  refs = re.findall(r'(?:src|href)="([^"]+)"', html)
  if not refs or any(not ref.startswith("./") or ref[2:] not in files for ref in refs):
    raise ValueError("index.html must load packaged assets through relative paths")

  graph = json.loads((OUT / "vite-manifest.json").read_text(encoding="utf-8"))
  reachable = build_files(graph, refs)
  missing = reachable.difference(files)
  if missing:
    raise ValueError(f"Missing Vite assets {sorted(missing)}")
  extra = files.keys() - required - reachable
  if extra:
    raise ValueError(f"Unreferenced production files {sorted(extra)}")
  OUT.mkdir(exist_ok=True)
  suffix = "" if release else "-qa"
  output = OUT / f"drive-lets-drive-{version}{suffix}.zip"
  with TemporaryDirectory(dir=OUT) as temp:
    archive = Path(temp) / output.name
    with ZipFile(archive, "w") as bundle:
      for name, path in files.items():
        # A fixed timestamp and permissions avoid host-dependent file metadata.
        item = ZipInfo(name)
        item.create_system = 3
        item.external_attr = 0o100644 << 16
        bundle.writestr(item, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    size = archive.stat().st_size
    if size > MAX_BYTES:
      raise ValueError(f"Game ZIP exceeds 50 MiB ({size} bytes)")
    with ZipFile(archive) as bundle:
      if bundle.namelist() != list(files):
        raise ValueError("Unexpected ZIP contents")
      for name, path in files.items():
        if bundle.read(name) != path.read_bytes():
          raise ValueError(f"ZIP round trip failed for {name}")
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.replace(output)
    output.with_suffix(".zip.sha256").write_text(f"{digest}  {output.name}\n", encoding="utf-8")
  print(f"{output.relative_to(ROOT)} · {len(files)} files · {size:,} bytes")
  print(f"SHA-256 {digest}")


if __name__ == "__main__":
  parser = ArgumentParser(description=__doc__)
  parser.add_argument("--release", action="store_true", help="write the public filename")
  package(parser.parse_args().release)

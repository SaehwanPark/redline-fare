"""Freeze the verified release and check the exact site used in driving tests."""

from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from subprocess import check_output, run
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parent.parent


def files_at(folder):
  if folder.is_symlink():
    raise ValueError(f"Unexpected symlink {folder}")
  entries = {}
  for path in sorted(folder.rglob("*")):
    if path.is_symlink():
      raise ValueError(f"Unexpected symlink {path}")
    if path.is_file():
      entries[path.relative_to(folder).as_posix()] = path.read_bytes()
  return entries


def compare(reference, actual):
  for name in sorted(set(reference) | set(actual)):
    if actual.get(name) != reference.get(name):
      raise ValueError(f"Missing, extra or changed file {name}")


def check_sample(source, digest):
  if source.is_symlink() or not source.is_file() or sha256(source.read_bytes()).hexdigest() != digest:
    raise ValueError(f"Unexpected archive {source}")


def check_site(folder):
  """Verify the actual files served from every checkout in a same-tab migration."""
  source = folder / "sample.zip"
  build = json.loads((folder / "broad-webgpu.trace.json").read_text())["build"]
  check_sample(source, build["zip"])
  files = files_at(folder / "site")
  with ZipFile(source) as bundle:
    if not files or bundle.namelist() != list(files):
      raise ValueError(f"Unexpected file list in {folder}")
    compare(files, {name: bundle.read(name) for name in files})
  print(json.dumps({"build": build, "files": len(files), "static": sum(map(len, files.values()))}))


def check_candidate(folder, root):
  project = json.loads((root / "package.json").read_text())
  version = project["version"]
  archive = root / "artifacts" / f"{project['name']}-{version}.zip"
  data = archive.read_bytes()
  digest = sha256(data).hexdigest()
  if archive.with_suffix(".zip.sha256").read_text().split() != [digest, archive.name]:
    raise ValueError("Release digest mismatch")
  dist = files_at(root / "dist")
  with ZipFile(BytesIO(data)) as bundle:
    if not dist or bundle.namelist() != list(dist):
      raise ValueError("Release file list mismatch")
    compare(dist, {name: bundle.read(name) for name in dist})
    contents = {k: {"bytes": len(v), "sha256": sha256(v).hexdigest()} for k, v in dist.items()}
    total = sum(map(len, dist.values()))
    size = len(data)
    if size > 50_000_000 or total > 20 * 1024 * 1024:
      raise ValueError("Candidate exceeds the ZIP or static file budget")
    manifest = folder / "candidate.json"
    sample = folder / "sample.zip"
    site = folder / "site"
    candidate = {
      "version": version,
      "zip": digest,
      "bytes": size,
      "static": total,
      "files": contents,
    }
    first = not manifest.exists()
    if not first:
      saved = json.loads(manifest.read_text())
      revision = saved.pop("revision")
      if candidate != saved:
        raise ValueError("Use a new evidence directory for a different candidate")
    else:
      revision = check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
    sources = [
      "src", "public", "pnpm-lock.yaml", "pnpm-workspace.yaml", "package.json", "index.html", "vite.config.ts",
      "assets-manifest.json", "LICENSE", "scripts/shipping.ts", "scripts/generate-licenses.mjs",
      "scripts/pack-assets.mjs", "tsconfig.json",
    ]
    if check_output(["git", "ls-files", "--others", "--exclude-standard", "--", *sources], cwd=root):
      raise ValueError("Untracked production input")
    run(["git", "diff", "--quiet", revision, "--", *sources], cwd=root, check=True)
    if first:
      if sample.exists() or sample.is_symlink():
        raise ValueError(f"Refusing to replace an existing archive {sample}")
      site.mkdir(parents=True, exist_ok=False)
      bundle.extractall(site)
      with sample.open("xb") as target:
        target.write(data)
  check_sample(sample, digest)
  compare(dist, files_at(site))
  if first:
    manifest.write_text(json.dumps({"revision": revision, **candidate}, indent=2) + "\n")
  print(f"{version} {revision} · {len(dist)} files · {total:,} bytes · ZIP {size:,} bytes")
  print(f"{digest}  {site}")


if __name__ == "__main__":
  parser = ArgumentParser(description=__doc__)
  parser.add_argument("directory", type=Path, help="candidate evidence directory")
  parser.add_argument("--source", type=Path, default=ROOT, help="matching checkout of a past release")
  parser.add_argument("--check-site", action="store_true", help="match site to sample.zip and its trace")
  args = parser.parse_args()
  if args.check_site:
    check_site(args.directory)
  else:
    check_candidate(args.directory, args.source.resolve())

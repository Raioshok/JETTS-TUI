"""Gather what the APK carries: proot, the built web app and the JettsTUI source.

Run by Gradle before each build. Standard library only. Downloads are pinned by
hash and kept in ``parts/``.
"""

import hashlib
import io
import shutil
import subprocess
import sys
import tarfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
MAIN = HERE / "app" / "src" / "main"
LIBS = MAIN / "jniLibs" / "arm64-v8a"
ASSETS = MAIN / "assets"
POOL = "https://packages.termux.dev/apt/termux-main/pool/main"
PREFIX = "./data/data/com.termux/files/usr/"

# Android only unpacks files named lib*.so, and only that folder may hold programs.
PARTS = [
    (
        "p/proot/proot_5.1.107.106_aarch64.deb",
        "0ac16044ed235e085e9f18ad834ae96220ef46d60a81449b60a65aa18de7c5fa",
        {"bin/proot": "libproot.so", "libexec/proot/loader": "libproot-loader.so"},
    ),
    (
        "libt/libtalloc/libtalloc_2.6.0_aarch64.deb",
        "9e1a28ccd53d96cf3f45ee51275f006f642cada4ee551dc38a1a96d4978d753d",
        {"lib/libtalloc.so.2.6.0": "libtalloc.so"},
    ),
    (
        "liba/libandroid-shmem/libandroid-shmem_0.7_aarch64.deb",
        "0da3a24d558b93c92bcf8d611e0826a99ff96e396b148e6cdf33b47c47c57ff6",
        {"lib/libandroid-shmem.so": "libandroid-shmem.so"},
    ),
]

# Everything the agent runs from; tests, docs and the other apps stay out.
LEFT_OUT = ["tests", "tests-js", "website", "docs", "docker", "nix", "web", ".github", "datagen-config-examples"]


def download(path: str, sha256: str) -> bytes:
    cached = HERE / "parts" / Path(path).name
    if not cached.exists():
        cached.parent.mkdir(exist_ok=True)
        with urllib.request.urlopen(f"{POOL}/{path}", timeout=60) as response:
            cached.write_bytes(response.read())
    data = cached.read_bytes()
    if hashlib.sha256(data).hexdigest() != sha256:
        cached.unlink()
        sys.exit(f"{path} does not match its pinned hash")
    return data


def deb_files(deb: bytes) -> tarfile.TarFile:
    """The data archive inside a .deb, which is a Unix ``ar`` file."""
    at = 8
    while at < len(deb):
        name = deb[at : at + 16].decode().strip().rstrip("/")
        size = int(deb[at + 48 : at + 58])
        if name.startswith("data.tar"):
            return tarfile.open(fileobj=io.BytesIO(deb[at + 60 : at + 60 + size]))
        at += 60 + size + size % 2
    sys.exit("No data in the package")


def write(path: Path, data: bytes) -> None:
    if not path.exists() or path.read_bytes() != data:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def main() -> None:
    for path, sha256, wanted in PARTS:
        with deb_files(download(path, sha256)) as files:
            for source, target in wanted.items():
                data = files.extractfile(PREFIX + source).read()
                # The library must end in .so here, so its users ask for that name.
                write(LIBS / target, data.replace(b"libtalloc.so.2\0", b"libtalloc.so\0\0\0"))

    dist = REPO / "jettstui" / "app_dist"
    if not (dist / "index.html").exists():
        sys.exit("Build the web app first: npm run build:web in apps/desktop")
    shutil.rmtree(ASSETS / "app", ignore_errors=True)
    shutil.copytree(dist, ASSETS / "app", ignore=shutil.ignore_patterns("*.map", ".source-hash"))

    # The committed tree, with the line endings Linux needs even on Windows.
    archive = subprocess.run(
        ["git", "-c", "core.autocrlf=false", "-c", "core.eol=lf", "archive", "--format=tar.gz", "HEAD", "--", "."]
        + [f":(exclude){name}" for name in LEFT_OUT]
        + [":(exclude)apps", "apps/shared"],
        cwd=REPO,
        check=True,
        capture_output=True,
    ).stdout
    write(ASSETS / "source.bin", archive)
    write(ASSETS / "source.id", hashlib.sha256(archive).hexdigest()[:16].encode())


if __name__ == "__main__":
    main()

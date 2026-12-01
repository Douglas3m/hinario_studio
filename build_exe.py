import hashlib
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
VERSION = "2.3.7"
EXE_NAME = f"HinarioStudio-{VERSION}-win64"
DIST_DIR = os.path.join(ROOT, "dist")
BUILD_DIR = os.path.join(ROOT, "build")
EXE_PATH = os.path.join(DIST_DIR, f"{EXE_NAME}.exe")


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    os.chdir(ROOT)
    for d in (DIST_DIR, BUILD_DIR):
        if os.path.exists(d):
            shutil.rmtree(d)

    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--windowed",
        f"--name={EXE_NAME}",
        f"--icon={os.path.join(ROOT, 'assets', 'icon.ico')}",
        f"--version-file={os.path.join(ROOT, 'version_info.txt')}",
        f"--add-data={os.path.join(ROOT, 'public')};public",
        f"--add-data={os.path.join(ROOT, 'schema.sql')};.",
        f"--add-data={os.path.join(ROOT, 'assets', 'icon.ico')};assets",
        f"--add-data={os.path.join(ROOT, 'assets', 'logo.png')};assets",
        "--hidden-import=webview.platforms.edgechromium",
        "--hidden-import=webview.platforms.winforms",
        "--collect-submodules=webview",
        os.path.join(ROOT, "desktop_app.py"),
    ]
    print("Running PyInstaller:", " ".join(cmd))
    subprocess.run(cmd, check=True)

    if not os.path.isfile(EXE_PATH):
        raise FileNotFoundError(f"Expected output EXE not found: {EXE_PATH}")

    size_mb = os.path.getsize(EXE_PATH) / (1024 * 1024)
    digest = sha256_file(EXE_PATH)
    sums_path = os.path.join(DIST_DIR, "SHA256SUMS.txt")
    with open(sums_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"{digest}  {EXE_NAME}.exe\n")

    print(f"BUILD OK: {EXE_PATH} ({size_mb:.2f} MB)")
    print(f"SHA-256:  {digest}")

    print("Running --smoke-test against compiled .exe...")
    res = subprocess.run([EXE_PATH, "--smoke-test"], capture_output=True, text=True, timeout=45)
    print(res.stdout)
    if res.stderr:
        print("STDERR:", res.stderr)
    if res.returncode != 0:
        raise RuntimeError(f"Smoke test failed with exit code {res.returncode}")
    print("SMOKE TEST PASSED 100%!")


if __name__ == "__main__":
    main()

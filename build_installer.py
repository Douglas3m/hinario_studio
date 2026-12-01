import hashlib
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
VERSION = "2.3.7"
APP_NAME_EXE = "HinarioStudio.exe"
SETUP_NAME = f"HinarioStudio-Setup-{VERSION}"
DIST_DIR = os.path.join(ROOT, "dist")
BUILD_DIR = os.path.join(ROOT, "build")
PAYLOAD_STAGE = os.path.join(BUILD_DIR, "installer_payload")
SETUP_EXE_PATH = os.path.join(DIST_DIR, f"{SETUP_NAME}.exe")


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
    os.makedirs(PAYLOAD_STAGE, exist_ok=True)

    # 1. Build inner application executable (HinarioStudio.exe) with --uninstall support
    print("=== [1/3] Building HinarioStudio.exe (app payload) ===")
    app_cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--windowed",
        "--name=HinarioStudio",
        f"--icon={os.path.join(ROOT, 'assets', 'icon.ico')}",
        f"--version-file={os.path.join(ROOT, 'version_info.txt')}",
        f"--distpath={PAYLOAD_STAGE}",
        f"--workpath={os.path.join(BUILD_DIR, 'app_work')}",
        f"--add-data={os.path.join(ROOT, 'public')};public",
        f"--add-data={os.path.join(ROOT, 'schema.sql')};.",
        f"--add-data={os.path.join(ROOT, 'assets', 'icon.ico')};assets",
        f"--add-data={os.path.join(ROOT, 'assets', 'logo.png')};assets",
        "--hidden-import=webview.platforms.edgechromium",
        "--hidden-import=webview.platforms.winforms",
        "--collect-submodules=webview",
        os.path.join(ROOT, "desktop_app.py"),
    ]
    subprocess.run(app_cmd, check=True)

    inner_exe = os.path.join(PAYLOAD_STAGE, APP_NAME_EXE)
    if not os.path.isfile(inner_exe):
        raise FileNotFoundError(f"Inner app exe missing: {inner_exe}")

    inner_sha = sha256_file(inner_exe)
    with open(os.path.join(PAYLOAD_STAGE, "payload.sha256"), "w", encoding="utf-8", newline="\n") as f:
        f.write(inner_sha + "\n")
    print(f"Inner HinarioStudio.exe ready: {os.path.getsize(inner_exe)/(1024*1024):.2f} MB | SHA-256={inner_sha}")

    # 2. Build Graphical Installer (HinarioStudio-Setup-2.3.7.exe)
    print(f"=== [2/3] Building {SETUP_NAME}.exe (Windows Installer) ===")
    setup_cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--windowed",
        f"--name={SETUP_NAME}",
        f"--icon={os.path.join(ROOT, 'assets', 'icon.ico')}",
        f"--version-file={os.path.join(ROOT, 'installer_version_info.txt')}",
        f"--distpath={DIST_DIR}",
        f"--workpath={os.path.join(BUILD_DIR, 'setup_work')}",
        f"--add-data={PAYLOAD_STAGE};payload",
        f"--add-data={os.path.join(ROOT, 'assets', 'icon.ico')};assets",
        f"--add-data={os.path.join(ROOT, 'assets', 'logo.png')};assets",
        os.path.join(ROOT, "installer_app.py"),
    ]
    subprocess.run(setup_cmd, check=True)

    if not os.path.isfile(SETUP_EXE_PATH):
        raise FileNotFoundError(f"Setup exe missing: {SETUP_EXE_PATH}")

    # Also copy standalone portable exe alongside Setup for SHA256SUMS completeness
    portable_path = os.path.join(DIST_DIR, f"HinarioStudio-{VERSION}-win64-portable.exe")
    shutil.copy2(inner_exe, portable_path)

    setup_sha = sha256_file(SETUP_EXE_PATH)
    sums_path = os.path.join(DIST_DIR, "SHA256SUMS.txt")
    with open(sums_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"{setup_sha}  {SETUP_NAME}.exe\n")
        f.write(f"{inner_sha}  HinarioStudio-{VERSION}-win64-portable.exe\n")

    print(f"SETUP BUILT: {SETUP_EXE_PATH} ({os.path.getsize(SETUP_EXE_PATH)/(1024*1024):.2f} MB)")
    print(f"SETUP SHA-256: {setup_sha}")

    # 3. Verify BOTH GUI Smoke Test AND Full Silent Extraction + Installed App Smoke Test!
    print("=== [3/3] Verifying Installer GUI & Installed App Smoke Tests ===")
    r_gui = subprocess.run([SETUP_EXE_PATH, "--gui-smoke-test"], capture_output=True, text=True, timeout=45)
    print("GUI SMOKE:", r_gui.stdout.strip(), r_gui.stderr.strip())
    if r_gui.returncode != 0:
        raise RuntimeError(f"Installer GUI smoke test failed (rc={r_gui.returncode})")

    with tempfile.TemporaryDirectory(prefix="hs_install_verify_") as tmp_dir:
        r_inst = subprocess.run([SETUP_EXE_PATH, "--silent-test", tmp_dir], capture_output=True, text=True, timeout=60)
        print("INSTALL+APP SMOKE:", r_inst.stdout.strip(), r_inst.stderr.strip())
        if r_inst.returncode != 0:
            raise RuntimeError(f"Installer extraction/app smoke test failed (rc={r_inst.returncode})")

    print("ALL INSTALLER BUILDS & VERIFICATIONS PASSED 100%!")


if __name__ == "__main__":
    main()

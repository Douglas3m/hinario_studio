# ==============================================================================
# HINÁRIO STUDIO v2.3.7 — INSTALADOR GRÁFICO WINDOWS x64 (HinarioStudio-Setup)
# Instala HinarioStudio.exe, Atalhos, Associação .hstudio e Desinstalador Nativo
# ==============================================================================

import ctypes
import hashlib
import os
import shutil
import subprocess
import sys
import threading
import time
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
import winreg

from PIL import Image, ImageTk

APP_NAME = "Hinário Studio"
APP_VERSION = "2.3.8"
PUBLISHER = "Douglas Vieira"
APP_EXE_NAME = "HinarioStudio.exe"

if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")


def get_resource_dir() -> str:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))


RES_DIR = get_resource_dir()
PAYLOAD_EXE = os.path.join(RES_DIR, "payload", APP_EXE_NAME)
PAYLOAD_SHA_FILE = os.path.join(RES_DIR, "payload", "payload.sha256")
LOGO_PNG = os.path.join(RES_DIR, "assets", "logo.png")
ICON_ICO = os.path.join(RES_DIR, "assets", "icon.ico")


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def get_expected_payload_sha() -> str:
    if os.path.isfile(PAYLOAD_SHA_FILE):
        with open(PAYLOAD_SHA_FILE, "r", encoding="utf-8") as f:
            return f.read().strip().lower()
    return ""


def get_default_install_dir() -> str:
    local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    return os.path.join(local_app, "Programs", "HinarioStudio")


def create_shortcut(lnk_path: str, target_path: str, arguments: str = "", icon_path: str = "", description: str = ""):
    os.makedirs(os.path.dirname(lnk_path), exist_ok=True)
    work_dir = os.path.dirname(target_path)

    def ps_esc(s: str) -> str:
        return s.replace("'", "''")

    ps_script = (
        "$ws = New-Object -ComObject WScript.Shell; "
        f"$sc = $ws.CreateShortcut('{ps_esc(lnk_path)}'); "
        f"$sc.TargetPath = '{ps_esc(target_path)}'; "
        f"$sc.WorkingDirectory = '{ps_esc(work_dir)}'; "
        f"$sc.Description = '{ps_esc(description)}'; "
    )
    if arguments:
        ps_script += f"$sc.Arguments = '{ps_esc(arguments)}'; "
    if icon_path:
        ps_script += f"$sc.IconLocation = '{ps_esc(icon_path)},0'; "
    ps_script += "$sc.Save();"

    CREATE_NO_WINDOW = 0x08000000
    subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script],
        check=True,
        creationflags=CREATE_NO_WINDOW,
        capture_output=True,
    )


def register_file_association(installed_exe: str, installed_ico: str):
    # HKCU\Software\Classes\.hstudio -> HinarioStudio.Project
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, r"Software\Classes\.hstudio") as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, "HinarioStudio.Project")
        winreg.SetValueEx(k, "Content Type", 0, winreg.REG_SZ, "application/x-hinario-studio")

    base = r"Software\Classes\HinarioStudio.Project"
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base) as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, "Projeto Exclusivo Hinário Studio (.hstudio)")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base + r"\DefaultIcon") as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, f'"{installed_ico}",0')
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base + r"\shell\open\command") as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, f'"{installed_exe}" "%1"')


def register_uninstaller(install_dir: str, installed_exe: str, installed_ico: str, size_kb: int):
    key_path = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\HinarioStudio"
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key_path) as k:
        winreg.SetValueEx(k, "DisplayName", 0, winreg.REG_SZ, f"{APP_NAME} {APP_VERSION}")
        winreg.SetValueEx(k, "DisplayVersion", 0, winreg.REG_SZ, APP_VERSION)
        winreg.SetValueEx(k, "Publisher", 0, winreg.REG_SZ, PUBLISHER)
        winreg.SetValueEx(k, "InstallLocation", 0, winreg.REG_SZ, install_dir)
        winreg.SetValueEx(k, "DisplayIcon", 0, winreg.REG_SZ, installed_ico)
        winreg.SetValueEx(k, "UninstallString", 0, winreg.REG_SZ, f'"{installed_exe}" --uninstall')
        winreg.SetValueEx(k, "EstimatedSize", 0, winreg.REG_DWORD, max(1024, int(size_kb)))
        winreg.SetValueEx(k, "NoModify", 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(k, "NoRepair", 0, winreg.REG_DWORD, 1)


def perform_install(
    install_dir: str,
    make_desktop: bool,
    make_startmenu: bool,
    assoc_hstudio: bool,
    register_sys: bool = True,
    on_progress=None,
) -> str:
    def report(pct: int, msg: str):
        if on_progress:
            on_progress(pct, msg)

    if not os.path.isfile(PAYLOAD_EXE):
        raise FileNotFoundError(f"Payload não encontrado no instalador: {PAYLOAD_EXE}")

    report(10, "Preparando pasta de instalação…")
    os.makedirs(install_dir, exist_ok=True)

    dst_exe = os.path.join(install_dir, APP_EXE_NAME)
    dst_ico = os.path.join(install_dir, "icon.ico")
    dst_png = os.path.join(install_dir, "logo.png")

    # Garante que nenhuma instância antiga de HinarioStudio.exe (e processos filhos) trave a substituição
    if register_sys:
        try:
            CREATE_NO_WINDOW = 0x08000000
            subprocess.run(
                ["taskkill", "/F", "/T", "/IM", APP_EXE_NAME],
                creationflags=CREATE_NO_WINDOW,
                capture_output=True,
                timeout=8,
            )
            time.sleep(0.4)
        except Exception:
            pass

    report(30, f"Copiando {APP_EXE_NAME}…")
    for attempt in range(12):
        try:
            shutil.copy2(PAYLOAD_EXE, dst_exe)
            break
        except PermissionError:
            if attempt >= 11:
                raise
            time.sleep(0.35)
    if os.path.isfile(ICON_ICO):
        shutil.copy2(ICON_ICO, dst_ico)
    if os.path.isfile(LOGO_PNG):
        shutil.copy2(LOGO_PNG, dst_png)

    report(55, "Verificando integridade SHA-256 do executável…")
    expected_sha = get_expected_payload_sha()
    actual_sha = sha256_file(dst_exe)
    if expected_sha and actual_sha.lower() != expected_sha.lower():
        raise RuntimeError(f"Falha na verificação SHA-256!\nEsperado: {expected_sha}\nObtido: {actual_sha}")

    if make_desktop:
        report(70, "Criando atalho na Área de Trabalho…")
        desktop = os.path.join(os.path.expanduser("~"), "Desktop")
        create_shortcut(
            os.path.join(desktop, f"{APP_NAME}.lnk"),
            dst_exe,
            icon_path=dst_ico,
            description=f"{APP_NAME} v{APP_VERSION} — Diagramação Editorial P&B",
        )

    if make_startmenu:
        report(80, "Criando atalhos no Menu Iniciar…")
        appdata = os.environ.get("APPDATA", "")
        sm_dir = os.path.join(appdata, "Microsoft", "Windows", "Start Menu", "Programs", APP_NAME)
        create_shortcut(
            os.path.join(sm_dir, f"{APP_NAME}.lnk"),
            dst_exe,
            icon_path=dst_ico,
            description=f"{APP_NAME} v{APP_VERSION}",
        )
        create_shortcut(
            os.path.join(sm_dir, f"Desinstalar {APP_NAME}.lnk"),
            dst_exe,
            arguments="--uninstall",
            icon_path=dst_ico,
            description=f"Desinstalar {APP_NAME}",
        )

    if register_sys and assoc_hstudio:
        report(90, "Registrando associação de arquivos .hstudio…")
        register_file_association(dst_exe, dst_ico)

    if register_sys:
        report(95, "Registrando em Programas e Recursos do Windows…")
        size_kb = os.path.getsize(dst_exe) // 1024
        register_uninstaller(install_dir, dst_exe, dst_ico, size_kb)
        try:
            ctypes.windll.shell32.SHChangeNotify(0x08000000, 0x0000, None, None)
        except Exception:
            pass

    report(100, f"{APP_NAME} v{APP_VERSION} instalado com sucesso!")
    return dst_exe


class InstallerUI:
    def __init__(self, gui_smoke_test: bool = False):
        self.root = tk.Tk()
        self.root.title(f"Instalação — {APP_NAME} v{APP_VERSION}")
        self.root.geometry("560x475")
        self.root.resizable(False, False)
        self.root.configure(bg="#1c1c1c")

        if os.path.isfile(ICON_ICO):
            try:
                self.root.iconbitmap(ICON_ICO)
            except Exception:
                pass

        # Center window on screen
        self.root.update_idletasks()
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()
        self.root.geometry(f"560x475+{(sw - 560) // 2}+{(sh - 475) // 2}")

        self.install_dir_var = tk.StringVar(value=get_default_install_dir())
        self.desktop_var = tk.BooleanVar(value=True)
        self.startmenu_var = tk.BooleanVar(value=True)
        self.assoc_var = tk.BooleanVar(value=True)
        self.launch_var = tk.BooleanVar(value=True)
        self.status_var = tk.StringVar(value="Pronto para instalar (100% offline • sem permissão de administrador).")
        self.installed_exe = ""
        self.is_installing = False
        self.is_done = False

        self._build_ui()

        if gui_smoke_test:
            self.root.update()
            assert os.path.isfile(PAYLOAD_EXE), "Payload EXE missing!"
            assert os.path.isfile(LOGO_PNG), "Logo PNG missing!"
            self.root.after(200, self.root.destroy)

    def _build_ui(self):
        # Header banner
        hdr = tk.Frame(self.root, bg="#141414", height=104)
        hdr.pack(fill="x", side="top")
        hdr.pack_propagate(False)

        inner_hdr = tk.Frame(hdr, bg="#141414")
        inner_hdr.pack(fill="both", expand=True, padx=22, pady=14)

        if os.path.isfile(LOGO_PNG):
            pil_img = Image.open(LOGO_PNG).resize((72, 72), Image.Resampling.LANCZOS)
            self._logo_tk = ImageTk.PhotoImage(pil_img)
            tk.Label(inner_hdr, image=self._logo_tk, bg="#141414").pack(side="left", padx=(0, 16))

        txt_hdr = tk.Frame(inner_hdr, bg="#141414")
        txt_hdr.pack(side="left", fill="y", pady=4)
        tk.Label(
            txt_hdr, text=f"{APP_NAME}", fg="#ffffff", bg="#141414",
            font=("Segoe UI", 16, "bold"), anchor="w"
        ).pack(anchor="w")
        tk.Label(
            txt_hdr, text=f"Versão {APP_VERSION} • Diagramação Editorial P&B & Projetos .hstudio",
            fg="#93c5fd", bg="#141414", font=("Segoe UI", 9, "bold"), anchor="w"
        ).pack(anchor="w", pady=(2, 0))
        tk.Label(
            txt_hdr, text="Assistente de Instalação Windows 64-bit",
            fg="#9b9b9b", bg="#141414", font=("Segoe UI", 9), anchor="w"
        ).pack(anchor="w", pady=(2, 0))

        # Divider
        tk.Frame(self.root, bg="#333333", height=1).pack(fill="x")

        # Main body
        body = tk.Frame(self.root, bg="#1c1c1c")
        body.pack(fill="both", expand=True, padx=24, pady=16)

        tk.Label(
            body, text="Pasta de Instalação:", fg="#d4d4d4", bg="#1c1c1c",
            font=("Segoe UI", 10, "bold")
        ).pack(anchor="w")

        dir_row = tk.Frame(body, bg="#1c1c1c")
        dir_row.pack(fill="x", pady=(5, 14))

        self.dir_entry = tk.Entry(
            dir_row, textvariable=self.install_dir_var,
            bg="#121212", fg="#f0f0f0", insertbackground="#ffffff",
            relief="flat", highlightthickness=1, highlightbackground="#444444",
            highlightcolor="#3b82f6", font=("Consolas", 9)
        )
        self.dir_entry.pack(side="left", fill="x", expand=True, ipady=6, padx=(0, 8))

        self.browse_btn = tk.Button(
            dir_row, text="Procurar…", command=self._browse_dir,
            bg="#2d2d2d", fg="#e6e6e6", activebackground="#3d3d3d", activeforeground="#ffffff",
            relief="flat", padx=12, pady=5, font=("Segoe UI", 9, "bold"), cursor="hand2"
        )
        self.browse_btn.pack(side="right")

        # Options card
        opt_card = tk.Frame(body, bg="#232323", highlightthickness=1, highlightbackground="#363636")
        opt_card.pack(fill="x", pady=(0, 14))

        opt_inner = tk.Frame(opt_card, bg="#232323")
        opt_inner.pack(fill="x", padx=14, pady=10)

        chk_cfg = dict(
            bg="#232323", fg="#e6e6e6", selectcolor="#121212",
            activebackground="#232323", activeforeground="#ffffff",
            font=("Segoe UI", 10), anchor="w", cursor="hand2"
        )
        self.chk_desktop = tk.Checkbutton(opt_inner, text="Criar atalho na Área de Trabalho", variable=self.desktop_var, **chk_cfg)
        self.chk_desktop.pack(fill="x", pady=2)
        self.chk_startmenu = tk.Checkbutton(opt_inner, text="Criar atalho no Menu Iniciar", variable=self.startmenu_var, **chk_cfg)
        self.chk_startmenu.pack(fill="x", pady=2)
        self.chk_assoc = tk.Checkbutton(opt_inner, text="Associar arquivos .hstudio ao Hinário Studio (duplo clique abre)", variable=self.assoc_var, **chk_cfg)
        self.chk_assoc.pack(fill="x", pady=2)
        self.chk_launch = tk.Checkbutton(opt_inner, text="Abrir o Hinário Studio ao concluir a instalação", variable=self.launch_var, **chk_cfg)
        self.chk_launch.pack(fill="x", pady=2)

        # Progress bar & status
        style = ttk.Style()
        style.theme_use("clam")
        style.configure("HS.Horizontal.TProgressbar", troughcolor="#121212", background="#3b82f6", bordercolor="#333333", lightcolor="#3b82f6", darkcolor="#2563eb")

        self.progress = ttk.Progressbar(body, style="HS.Horizontal.TProgressbar", orient="horizontal", mode="determinate", maximum=100)
        self.progress.pack(fill="x", pady=(4, 6))

        self.status_lbl = tk.Label(
            body, textvariable=self.status_var, fg="#a3a3a3", bg="#1c1c1c",
            font=("Segoe UI", 9), anchor="w"
        )
        self.status_lbl.pack(fill="x")

        # Footer buttons
        tk.Frame(self.root, bg="#333333", height=1).pack(fill="x", side="bottom", pady=(0, 56))
        ftr = tk.Frame(self.root, bg="#141414", height=56)
        ftr.place(relx=0, rely=1.0, anchor="sw", relwidth=1.0)

        self.cancel_btn = tk.Button(
            ftr, text="Cancelar", command=self.root.destroy,
            bg="#2b2b2b", fg="#d4d4d4", activebackground="#3d3d3d", activeforeground="#ffffff",
            relief="flat", padx=16, pady=7, font=("Segoe UI", 10), cursor="hand2"
        )
        self.cancel_btn.pack(side="right", padx=(8, 18), pady=10)

        self.install_btn = tk.Button(
            ftr, text="Instalar Agora ➔", command=self._start_install,
            bg="#3b82f6", fg="#ffffff", activebackground="#2563eb", activeforeground="#ffffff",
            relief="flat", padx=20, pady=7, font=("Segoe UI", 10, "bold"), cursor="hand2"
        )
        self.install_btn.pack(side="right", pady=10)

    def _browse_dir(self):
        chosen = filedialog.askdirectory(initialdir=self.install_dir_var.get(), title="Escolher pasta de instalação")
        if chosen:
            if not chosen.lower().endswith("hinariostudio"):
                chosen = os.path.join(chosen, "HinarioStudio")
            self.install_dir_var.set(chosen)

    def _start_install(self):
        if self.is_done:
            if self.launch_var.get() and os.path.isfile(self.installed_exe):
                subprocess.Popen([self.installed_exe], cwd=os.path.dirname(self.installed_exe))
            self.root.destroy()
            return

        if self.is_installing:
            return
        self.is_installing = True
        for w in (self.dir_entry, self.browse_btn, self.chk_desktop, self.chk_startmenu, self.chk_assoc, self.install_btn, self.cancel_btn):
            w.configure(state="disabled")

        target_dir = self.install_dir_var.get().strip() or get_default_install_dir()
        mk_desk = self.desktop_var.get()
        mk_sm = self.startmenu_var.get()
        mk_assoc = self.assoc_var.get()

        def worker():
            try:
                exe_path = perform_install(
                    target_dir,
                    make_desktop=mk_desk,
                    make_startmenu=mk_sm,
                    assoc_hstudio=mk_assoc,
                    register_sys=True,
                    on_progress=lambda pct, msg: self.root.after(0, self._update_progress, pct, msg),
                )
                self.installed_exe = exe_path
                self.root.after(0, self._on_success)
            except Exception as exc:
                self.root.after(0, self._on_error, str(exc))

        threading.Thread(target=worker, daemon=True).start()

    def _update_progress(self, pct: int, msg: str):
        self.progress["value"] = pct
        self.status_var.set(msg)

    def _on_success(self):
        self.is_installing = False
        self.is_done = True
        self.status_lbl.configure(fg="#4ade80")
        self.install_btn.configure(state="normal", text="Concluir ✓", bg="#16a34a", activebackground="#15803d")
        self.cancel_btn.configure(state="normal", text="Fechar")

    def _on_error(self, err: str):
        self.is_installing = False
        self.status_lbl.configure(fg="#f87171")
        self.status_var.set(f"Erro na instalação: {err}")
        for w in (self.dir_entry, self.browse_btn, self.chk_desktop, self.chk_startmenu, self.chk_assoc, self.install_btn, self.cancel_btn):
            w.configure(state="normal")
        messagebox.showerror("Erro na Instalação", f"Não foi possível concluir a instalação:\n\n{err}")

    def run(self):
        self.root.mainloop()


def main():
    if "--gui-smoke-test" in sys.argv:
        app = InstallerUI(gui_smoke_test=True)
        app.run()
        print("INSTALLER_GUI_SMOKE_TEST_OK")
        sys.exit(0)

    if "--silent-test" in sys.argv:
        idx = sys.argv.index("--silent-test")
        target = sys.argv[idx + 1]
        exe_path = perform_install(target, make_desktop=False, make_startmenu=False, assoc_hstudio=False, register_sys=False)
        res = subprocess.run([exe_path, "--smoke-test"], capture_output=True, text=True, timeout=45)
        if res.returncode != 0:
            raise RuntimeError(f"Installed EXE smoke test failed: {res.stdout} {res.stderr}")
        print(f"SILENT_INSTALL_AND_EXE_TEST_OK: {exe_path}")
        sys.exit(0)

    app = InstallerUI(gui_smoke_test=False)
    app.run()


if __name__ == "__main__":
    main()

# ==============================================================================
# HINÁRIO STUDIO v2.3.7 — APLICATIVO DESKTOP STANDALONE (WINDOWS x64)
# Backend Embutido SQLite (WAL) + Janela Nativa Edge WebView2 + Projetos .hstudio
# ==============================================================================

import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import sys
import tempfile
import threading
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP_NAME = "Hinário Studio"
APP_VERSION = "2.3.8"

# Guard stdout/stderr in PyInstaller --windowed mode
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")


def get_resource_dir() -> str:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))


def get_app_data_dir() -> str:
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    path = os.path.join(base, "HinarioStudio")
    os.makedirs(path, exist_ok=True)
    return path


RESOURCE_DIR = get_resource_dir()
PUBLIC_DIR = os.path.join(RESOURCE_DIR, "public")
SCHEMA_PATH = os.path.join(RESOURCE_DIR, "schema.sql")
ICON_PATH = os.path.join(RESOURCE_DIR, "assets", "icon.ico")

MIME_MAP = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".hstudio": "application/octet-stream",
}


def sanitize_lyric_html(html: str) -> str:
    if not html:
        return ""
    s = str(html).replace("\r\n", "\n").replace("\r", "\n")
    s = re.sub(r"<script\b[^<]*(?:(?!</script>)<[^<]*)*</script>", "", s, flags=re.I)
    s = re.sub(r"<style\b[^<]*(?:(?!</style>)<[^<]*)*</style>", "", s, flags=re.I)
    s = re.sub(r'on\w+="[^"]*"', "", s, flags=re.I)
    s = re.sub(r"on\w+='[^']*'", "", s, flags=re.I)
    s = re.sub(r"<(/?)b>", lambda m: f"<{m.group(1)}strong>", s, flags=re.I)
    s = re.sub(r"<(?!/?(br|strong|u|sup|sub)\b)[^>]*>", "", s, flags=re.I)
    s = re.sub(r"<u\b[^>]*>", "<u>", s, flags=re.I)
    s = re.sub(r"<sup\b[^>]*>", "<sup>", s, flags=re.I)
    s = re.sub(r"<sub\b[^>]*>", "<sub>", s, flags=re.I)
    s = re.sub(r"<strong\b[^>]*>", "<strong>", s, flags=re.I)
    s = re.sub(r"<br\b[^>]*>", "<br>", s, flags=re.I)
    return s.strip()


def sanitize_block_for_storage(b: dict, idx: int) -> dict:
    tipo = b.get("tipo")
    if tipo not in ("estrofe_numerada", "estrofe_livre", "refrao", "ponte"):
        tipo = "estrofe_numerada"
    align = b.get("alinhamento")
    if align not in ("left", "center", "right", "justify"):
        align = "left"

    z_order = b.get("zOrder")
    try:
        z_order = int(z_order) if z_order is not None else (idx + 1)
    except (ValueError, TypeError):
        z_order = idx + 1

    clean = {
        "id": str(b.get("id") or f"b_{int(datetime.now().timestamp()*1000)}_{idx}"),
        "tipo": tipo,
        "rotuloCustom": str(b.get("rotuloCustom") or "").strip()[:60],
        "comentarioEsquerdo": str(b.get("comentarioEsquerdo") or "").strip()[:300],
        "comentarioDireito": str(b.get("comentarioDireito") or "").strip()[:300],
        "italico": bool(b.get("italico")),
        "recuo": bool(b.get("recuo")),
        "barraLateral": bool(b.get("barraLateral")),
        "quebraColuna": bool(b.get("quebraColuna")),
        "alinhamento": align,
        "layerId": str(b.get("layerId") or "layer_1")[:60],
        "zOrder": z_order,
        "oculto": bool(b.get("oculto")),
        "travado": bool(b.get("travado")),
        "nomeCamada": str(b.get("nomeCamada") or "").strip()[:80],
        "html": sanitize_lyric_html(b.get("html") or ""),
    }
    if b.get("tamComentarioEsq"):
        clean["tamComentarioEsq"] = float(b["tamComentarioEsq"])
    if b.get("tamComentarioDir"):
        clean["tamComentarioDir"] = float(b["tamComentarioDir"])
    if b.get("livre"):
        clean["livre"] = True
        for key, default in (("xMm", 12.0), ("yMm", 30.0), ("wMm", 65.0), ("hMm", 0.0), ("fontSizePt", 0.0)):
            try:
                clean[key] = float(b.get(key, default))
            except (ValueError, TypeError):
                clean[key] = default
        borda = b.get("bordaCaixa")
        clean["bordaCaixa"] = borda if borda in ("none", "solid", "thick", "dashed") else "none"
        try:
            clean["zIndex"] = int(b.get("zIndex", 21))
        except (ValueError, TypeError):
            clean["zIndex"] = 21
    return clean


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    if not salt:
        salt = secrets.token_hex(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    return dk.hex(), salt


def verify_password(password: str, salt: str, stored_hash: str) -> bool:
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64).hex()
    return hmac.compare_digest(dk, stored_hash)


class StudioDatabase:
    def __init__(self, db_path: str):
        self.db_path = db_path
        self.lock = threading.Lock()
        self.conn = sqlite3.connect(db_path, timeout=15.0, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        with self.lock:
            self.conn.execute("PRAGMA busy_timeout = 10000;")
            self.conn.execute("PRAGMA journal_mode = WAL;")
            self.conn.execute("PRAGMA synchronous = NORMAL;")
            self.conn.execute("PRAGMA foreign_keys = ON;")
            with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
                self.conn.executescript(f.read())
            try:
                self.conn.execute("ALTER TABLE acervo_lirico ADD COLUMN autor TEXT;")
            except sqlite3.OperationalError:
                pass
            self._ensure_master_user()
            self._seed_if_empty()
            self.conn.commit()

    def _ensure_master_user(self):
        row = self.conn.execute("SELECT id FROM usuarios WHERE username = ? COLLATE NOCASE", ("douglas",)).fetchone()
        if not row:
            ph, salt = hash_password("doug408796*")
            self.conn.execute(
                "INSERT INTO usuarios (username, password_hash, salt, is_admin) VALUES (?, ?, ?, 1)",
                ("douglas", ph, salt),
            )

    def _seed_if_empty(self):
        cnt = self.conn.execute("SELECT COUNT(*) AS total FROM acervo_lirico").fetchone()["total"]
        if cnt > 0:
            return
        h1_estr = [
            {
                "id": "b1", "tipo": "estrofe_numerada", "rotuloCustom": "",
                "comentarioEsquerdo": "", "comentarioDireito": "",
                "italico": False, "recuo": False, "barraLateral": False,
                "html": "Senhor meu Deus, quando eu maravilhado<br>Fico a pensar nas obras de Tuas mãos<br>O céu azul de estrelas pontilhado<br>O Seu poder mostrando a criação",
            },
            {
                "id": "b2", "tipo": "refrao", "rotuloCustom": "",
                "comentarioEsquerdo": "", "comentarioDireito": "2×",
                "italico": False, "recuo": True, "barraLateral": True,
                "html": "<strong>Então canta minh'alma, <u>Senhor, a Ti</u>:</strong><br><strong>Grandioso és Tu, grandioso és Tu!</strong><br><strong>Então canta minh'alma, <u>Senhor, a Ti</u>:</strong><br><strong>Grandioso és Tu, grandioso és Tu!</strong>",
            },
            {
                "id": "b3", "tipo": "estrofe_numerada", "rotuloCustom": "",
                "comentarioEsquerdo": "", "comentarioDireito": "",
                "italico": False, "recuo": False, "barraLateral": False,
                "html": "Quando a vagar nas matas e florestas<br>Ouvir as aves belas a cantar<br>Olhando os montes, vales e campinas<br>E a doce brisa mansa a sussurrar",
            },
        ]
        h1_cfg = {
            "paperMode": "a5-duplo", "columns": 1, "fontSizePt": 11.0,
            "lineHeight": 1.45, "blockGapMm": 5.5, "verticalDist": "top",
            "alinhamentoCorpo": "left", "fontFamily": "'Cinzel', serif",
        }
        self.conn.execute(
            """INSERT INTO acervo_lirico (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estrutura_json, config_editorial_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            ("015", "GRANDIOSO ÉS TU", "Stuart K. Hine", "Hino Tradicional Cristão", "Tom: Bb • 4/4",
             "Adoração, Louvor, Clássico", json.dumps(h1_estr, ensure_ascii=False), json.dumps(h1_cfg, ensure_ascii=False)),
        )

    def close(self):
        with self.lock:
            try:
                self.conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
            except Exception:
                pass
            self.conn.close()


class StudioHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64


def make_handler(db: StudioDatabase, initial_file_holder: dict):
    class StudioHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        timeout = 10

        def setup(self):
            super().setup()
            try:
                self.connection.settimeout(10.0)
            except Exception:
                pass

        def handle(self):
            try:
                super().handle()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError, OSError):
                pass

        def log_message(self, format, *args):
            pass

        def _safe_write(self, data: bytes):
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass

        def _send_json(self, status: int, data, extra_headers: dict | None = None):
            raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.close_connection = True
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Connection", "close")
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Access-Control-Allow-Origin", "*")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            self._safe_write(raw)

        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0:
                return {}
            if length > 25 * 1024 * 1024:
                raise ValueError("Corpo excede 25MB.")
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8"))

        def do_OPTIONS(self):
            self.close_connection = True
            self.send_response(204)
            self.send_header("Connection", "close")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.end_headers()

        def do_GET(self):
            self._handle("GET")

        def do_POST(self):
            self._handle("POST")

        def do_PUT(self):
            self._handle("PUT")

        def do_PATCH(self):
            self._handle("PATCH")

        def do_DELETE(self):
            self._handle("DELETE")

        def _get_local_user(self) -> dict:
            with db.lock:
                row = db.conn.execute("SELECT id, username, is_admin FROM usuarios ORDER BY id ASC LIMIT 1").fetchone()
            if row:
                return {"id": row["id"], "username": row["username"], "isAdmin": bool(row["is_admin"])}
            return {"id": 1, "username": "douglas", "isAdmin": True}

        def _handle(self, method: str):
            parsed = urllib.parse.urlparse(self.path)
            pathname = parsed.path
            query = urllib.parse.parse_qs(parsed.query)

            try:
                if pathname == "/api/health" and method == "GET":
                    return self._send_json(200, {"ok": True, "app": APP_NAME, "version": APP_VERSION, "mode": "desktop"})

                # Arquivo inicial .hstudio passado via linha de comando (consumido uma vez)
                if pathname == "/api/desktop/initial-file" and method == "GET":
                    item = initial_file_holder.pop("file", None)
                    return self._send_json(200, item or {})

                # Autenticação local Desktop (auto-autenticado para fluidez instantânea)
                if pathname == "/api/auth/me" and method == "GET":
                    return self._send_json(200, {"authenticated": True, "user": self._get_local_user()})

                if pathname == "/api/auth/login" and method == "POST":
                    body = self._read_json()
                    username = str(body.get("username") or "").strip()
                    password = str(body.get("password") or "")
                    with db.lock:
                        row = db.conn.execute("SELECT * FROM usuarios WHERE username = ? COLLATE NOCASE", (username,)).fetchone()
                    if not row or not verify_password(password, row["salt"], row["password_hash"]):
                        return self._send_json(401, {"error": "Usuário ou senha incorretos."})
                    token = secrets.token_hex(32)
                    expira = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
                    with db.lock:
                        db.conn.execute("INSERT INTO sessoes (token, user_id, expira_em) VALUES (?, ?, ?)", (token, row["id"], expira))
                        db.conn.commit()
                    return self._send_json(200, {
                        "success": True,
                        "token": token,
                        "user": {"id": row["id"], "username": row["username"], "isAdmin": bool(row["is_admin"])},
                    })

                if pathname == "/api/auth/logout" and method == "POST":
                    return self._send_json(200, {"success": True, "message": "Sessão encerrada."})

                if pathname == "/api/auth/alterar-senha" and method == "POST":
                    body = self._read_json()
                    user = self._get_local_user()
                    senha_atual = str(body.get("senhaAtual") or "")
                    nova_senha = str(body.get("novaSenha") or "")
                    if len(nova_senha) < 4:
                        return self._send_json(400, {"error": "A nova senha deve ter no mínimo 4 caracteres."})
                    with db.lock:
                        row = db.conn.execute("SELECT * FROM usuarios WHERE id = ?", (user["id"],)).fetchone()
                        if not row or not verify_password(senha_atual, row["salt"], row["password_hash"]):
                            return self._send_json(400, {"error": "A senha atual informada está incorreta."})
                        nh, ns = hash_password(nova_senha)
                        db.conn.execute("UPDATE usuarios SET password_hash = ?, salt = ? WHERE id = ?", (nh, ns, user["id"]))
                        db.conn.commit()
                    return self._send_json(200, {"success": True, "message": "Senha alterada com sucesso!"})

                if pathname == "/api/auth/usuarios" and method == "GET":
                    with db.lock:
                        rows = db.conn.execute("SELECT id, username, is_admin, criado_em FROM usuarios ORDER BY id ASC").fetchall()
                    return self._send_json(200, [dict(r) for r in rows])

                if pathname == "/api/auth/usuarios" and method == "POST":
                    body = self._read_json()
                    uname = str(body.get("username") or "").strip()
                    pwd = str(body.get("password") or "")
                    if len(uname) < 2 or len(pwd) < 4:
                        return self._send_json(400, {"error": "Usuário (mín. 2) e senha (mín. 4) são obrigatórios."})
                    ph, salt = hash_password(pwd)
                    try:
                        with db.lock:
                            db.conn.execute("INSERT INTO usuarios (username, password_hash, salt, is_admin) VALUES (?, ?, ?, 1)", (uname, ph, salt))
                            db.conn.commit()
                    except sqlite3.IntegrityError:
                        return self._send_json(409, {"error": f'O usuário "{uname}" já existe.'})
                    return self._send_json(201, {"success": True, "message": f'Usuário "{uname}" criado!'})

                m_user = re.match(r"^/api/auth/usuarios/(\d+)$", pathname)
                if m_user and method == "DELETE":
                    uid = int(m_user.group(1))
                    with db.lock:
                        db.conn.execute("DELETE FROM usuarios WHERE id = ?", (uid,))
                        db.conn.commit()
                    return self._send_json(200, {"success": True, "message": "Usuário removido."})

                # --- HINOS CRUD ---
                if pathname == "/api/hinos" and method == "GET":
                    q = (query.get("q", [""])[0] or "").strip()
                    with db.lock:
                        if q:
                            like = f"%{q}%"
                            rows = db.conn.execute(
                                """SELECT id, numero_ordem, titulo, autor, interprete, tom_compasso, tags, atualizado_em
                                   FROM acervo_lirico
                                   WHERE titulo LIKE ? OR numero_ordem LIKE ? OR autor LIKE ? OR interprete LIKE ? OR tags LIKE ? OR estrutura_json LIKE ?
                                   ORDER BY atualizado_em DESC, id DESC""",
                                (like, like, like, like, like, like),
                            ).fetchall()
                        else:
                            rows = db.conn.execute(
                                """SELECT id, numero_ordem, titulo, autor, interprete, tom_compasso, tags, atualizado_em
                                   FROM acervo_lirico ORDER BY atualizado_em DESC, id DESC"""
                            ).fetchall()
                    return self._send_json(200, [dict(r) for r in rows])

                m_hino = re.match(r"^/api/hinos/(\d+)$", pathname)
                if m_hino and method == "GET":
                    hid = int(m_hino.group(1))
                    with db.lock:
                        row = db.conn.execute("SELECT * FROM acervo_lirico WHERE id = ?", (hid,)).fetchone()
                    if not row:
                        return self._send_json(404, {"error": "Hino não encontrado."})
                    d = dict(row)
                    d["estrutura"] = json.loads(d.get("estrutura_json") or "[]")
                    d["config"] = json.loads(d.get("config_editorial_json") or "{}")
                    return self._send_json(200, d)

                if pathname == "/api/hinos" and method == "POST":
                    body = self._read_json()
                    titulo = str(body.get("titulo") or "").strip()
                    if not titulo:
                        return self._send_json(400, {"error": "O título da música é obrigatório."})
                    numero_ordem = str(body.get("numero_ordem") or "").strip()
                    autor = str(body.get("autor") or "").strip()
                    interprete = str(body.get("interprete") or "").strip()
                    tom_compasso = str(body.get("tom_compasso") or "").strip()
                    tags = str(body.get("tags") or "").strip()
                    raw_estr = body.get("estrutura") if isinstance(body.get("estrutura"), list) else []
                    clean_estr = [sanitize_block_for_storage(b, i) for i, b in enumerate(raw_estr)]
                    cfg_obj = body.get("config") if isinstance(body.get("config"), dict) else {}
                    estr_json = json.dumps(clean_estr, ensure_ascii=False)
                    cfg_json = json.dumps(cfg_obj, ensure_ascii=False)

                    with db.lock:
                        if body.get("id"):
                            hid = int(body["id"])
                            db.conn.execute(
                                """UPDATE acervo_lirico
                                   SET numero_ordem=?, titulo=?, autor=?, interprete=?, tom_compasso=?, tags=?,
                                       estrutura_json=?, config_editorial_json=?, atualizado_em=CURRENT_TIMESTAMP
                                   WHERE id=?""",
                                (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estr_json, cfg_json, hid),
                            )
                            db.conn.commit()
                            return self._send_json(200, {"id": hid, "message": "Matriz lírica atualizada no SQLite local!"})
                        cur = db.conn.execute(
                            """INSERT INTO acervo_lirico
                               (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estrutura_json, config_editorial_json)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                            (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estr_json, cfg_json),
                        )
                        db.conn.commit()
                        return self._send_json(201, {"id": cur.lastrowid, "message": "Nova matriz lírica salva no SQLite local!"})

                m_dup = re.match(r"^/api/hinos/(\d+)/duplicar$", pathname)
                if m_dup and method == "POST":
                    orig_id = int(m_dup.group(1))
                    with db.lock:
                        orig = db.conn.execute("SELECT * FROM acervo_lirico WHERE id = ?", (orig_id,)).fetchone()
                        if not orig:
                            return self._send_json(404, {"error": "Hino de origem não encontrado."})
                        novo_tit = f"{orig['titulo']} (Cópia)"
                        cur = db.conn.execute(
                            """INSERT INTO acervo_lirico
                               (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estrutura_json, config_editorial_json)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                            (orig["numero_ordem"], novo_tit, orig["autor"] or "", orig["interprete"],
                             orig["tom_compasso"], orig["tags"], orig["estrutura_json"], orig["config_editorial_json"]),
                        )
                        db.conn.commit()
                    return self._send_json(201, {"id": cur.lastrowid, "titulo": novo_tit, "message": "Hino duplicado!"})

                if m_hino and method == "DELETE":
                    hid = int(m_hino.group(1))
                    with db.lock:
                        db.conn.execute("DELETE FROM acervo_lirico WHERE id = ?", (hid,))
                        db.conn.commit()
                    return self._send_json(200, {"message": "Hino excluído."})

                # --- PROJETOS (.hstudio) CRUD ---
                if pathname == "/api/projetos" and method == "GET":
                    with db.lock:
                        rows = db.conn.execute(
                            """SELECT id, nome, tipo, autor, descricao, total_paginas, atualizado_em
                               FROM projetos ORDER BY atualizado_em DESC, id DESC"""
                        ).fetchall()
                    return self._send_json(200, [dict(r) for r in rows])

                m_proj = re.match(r"^/api/projetos/(\d+)$", pathname)
                if m_proj and method == "GET":
                    pid = int(m_proj.group(1))
                    with db.lock:
                        row = db.conn.execute("SELECT * FROM projetos WHERE id = ?", (pid,)).fetchone()
                    if not row:
                        return self._send_json(404, {"error": "Projeto não encontrado."})
                    return self._send_json(200, {
                        "id": row["id"], "nome": row["nome"], "tipo": row["tipo"],
                        "autor": row["autor"] or "", "descricao": row["descricao"] or "",
                        "total_paginas": row["total_paginas"], "atualizado_em": row["atualizado_em"],
                        "dados": json.loads(row["dados_json"] or "{}"),
                    })

                if pathname == "/api/projetos" and method == "POST":
                    body = self._read_json()
                    nome = str(body.get("nome") or "").strip()[:120]
                    if not nome:
                        return self._send_json(400, {"error": "Informe o nome do projeto."})
                    tipo = "hino" if body.get("tipo") == "hino" else "livro"
                    autor = str(body.get("autor") or "").strip()[:120]
                    descricao = str(body.get("descricao") or "").strip()[:400]
                    paginas = body.get("paginas") if isinstance(body.get("paginas"), list) else []
                    if not paginas:
                        return self._send_json(400, {"error": "O projeto precisa ter ao menos 1 página."})

                    clean_pags = []
                    for p_idx, pg in enumerate(paginas):
                        estr = pg.get("estrutura") if isinstance(pg.get("estrutura"), list) else []
                        clean_pags.append({
                            "uid": str(pg.get("uid") or f"pg_{p_idx}"),
                            "numero_ordem": str(pg.get("numero_ordem") or "").strip(),
                            "titulo": str(pg.get("titulo") or f"Página {p_idx + 1}").strip(),
                            "autor": str(pg.get("autor") or "").strip(),
                            "interprete": str(pg.get("interprete") or "").strip(),
                            "tom_compasso": str(pg.get("tom_compasso") or "").strip(),
                            "tags": str(pg.get("tags") or "").strip(),
                            "estrutura": [sanitize_block_for_storage(b, i) for i, b in enumerate(estr)],
                            "config": pg.get("config") if isinstance(pg.get("config"), dict) else {},
                        })

                    dados_json = json.dumps({"nome": nome, "tipo": tipo, "autor": autor, "descricao": descricao, "paginas": clean_pags}, ensure_ascii=False)
                    with db.lock:
                        if body.get("id"):
                            pid = int(body["id"])
                            db.conn.execute(
                                """UPDATE projetos SET nome=?, tipo=?, autor=?, descricao=?, total_paginas=?, dados_json=?, atualizado_em=CURRENT_TIMESTAMP WHERE id=?""",
                                (nome, tipo, autor, descricao, len(clean_pags), dados_json, pid),
                            )
                            db.conn.commit()
                            return self._send_json(200, {"id": pid, "nome": nome, "total_paginas": len(clean_pags), "message": f'Projeto "{nome}" salvo!'})
                        cur = db.conn.execute(
                            """INSERT INTO projetos (nome, tipo, autor, descricao, total_paginas, dados_json)
                               VALUES (?, ?, ?, ?, ?, ?)""",
                            (nome, tipo, autor, descricao, len(clean_pags), dados_json),
                        )
                        db.conn.commit()
                        return self._send_json(201, {"id": cur.lastrowid, "nome": nome, "total_paginas": len(clean_pags), "message": f'Projeto "{nome}" criado!'})

                if m_proj and method == "DELETE":
                    pid = int(m_proj.group(1))
                    with db.lock:
                        db.conn.execute("DELETE FROM projetos WHERE id = ?", (pid,))
                        db.conn.commit()
                    return self._send_json(200, {"message": "Projeto excluído."})

                # --- BACKUP EXPORT / IMPORT ---
                if pathname == "/api/backup/exportar" and method == "GET":
                    with db.lock:
                        rows = db.conn.execute("SELECT * FROM acervo_lirico ORDER BY id ASC").fetchall()
                    export_data = {
                        "sistema": "hinario-editorial-suico",
                        "versao": APP_VERSION,
                        "exportadoEm": datetime.now(timezone.utc).isoformat(),
                        "totalRegistros": len(rows),
                        "acervo": [
                            {
                                "numero_ordem": r["numero_ordem"] or "",
                                "titulo": r["titulo"],
                                "autor": r["autor"] or "",
                                "interprete": r["interprete"] or "",
                                "tom_compasso": r["tom_compasso"] or "",
                                "tags": r["tags"] or "",
                                "estrutura": json.loads(r["estrutura_json"] or "[]"),
                                "config": json.loads(r["config_editorial_json"] or "{}"),
                                "atualizado_em": r["atualizado_em"],
                            }
                            for r in rows
                        ],
                    }
                    fname = f"acervo-hinario-backup-{datetime.now().strftime('%Y-%m-%d')}.json"
                    return self._send_json(200, export_data, {"Content-Disposition": f'attachment; filename="{fname}"'})

                if pathname == "/api/backup/importar" and method == "POST":
                    payload = self._read_json()
                    modo = "substituir" if payload.get("modo") == "substituir" else "mesclar"
                    backup_obj = payload.get("backup") or payload.get("dados") or payload
                    acervo_list = backup_obj.get("acervo") if isinstance(backup_obj, dict) else backup_obj
                    if not isinstance(acervo_list, list):
                        return self._send_json(400, {"error": 'Arquivo de backup inválido: lista "acervo" ausente.'})
                    inseridos = atualizados = 0
                    with db.lock:
                        if modo == "substituir":
                            db.conn.execute("DELETE FROM acervo_lirico")
                        for item in acervo_list:
                            tit = str(item.get("titulo") or "").strip()
                            if not tit:
                                continue
                            num = str(item.get("numero_ordem") or "").strip()
                            aut = str(item.get("autor") or "").strip()
                            intp = str(item.get("interprete") or "").strip()
                            tom = str(item.get("tom_compasso") or "").strip()
                            tgs = str(item.get("tags") or "").strip()
                            raw_e = item.get("estrutura") if isinstance(item.get("estrutura"), list) else []
                            estr_j = json.dumps([sanitize_block_for_storage(b, i) for i, b in enumerate(raw_e)], ensure_ascii=False)
                            cfg_j = json.dumps(item.get("config") if isinstance(item.get("config"), dict) else {}, ensure_ascii=False)
                            if modo == "mesclar":
                                ex = db.conn.execute(
                                    "SELECT id FROM acervo_lirico WHERE LOWER(titulo)=LOWER(?) AND COALESCE(numero_ordem,'')=COALESCE(?, '')",
                                    (tit, num),
                                ).fetchone()
                                if ex:
                                    db.conn.execute(
                                        "UPDATE acervo_lirico SET autor=?, interprete=?, tom_compasso=?, tags=?, estrutura_json=?, config_editorial_json=?, atualizado_em=CURRENT_TIMESTAMP WHERE id=?",
                                        (aut, intp, tom, tgs, estr_j, cfg_j, ex["id"]),
                                    )
                                    atualizados += 1
                                    continue
                            db.conn.execute(
                                "INSERT INTO acervo_lirico (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estrutura_json, config_editorial_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                                (num, tit, aut, intp, tom, tgs, estr_j, cfg_j),
                            )
                            inseridos += 1
                        db.conn.commit()
                    return self._send_json(200, {
                        "success": True, "inseridos": inseridos, "atualizados": atualizados,
                        "message": f"Backup importado: {inseridos} inseridos, {atualizados} atualizados.",
                    })

                # --- ARQUIVOS ESTÁTICOS (public/) ---
                rel = pathname.lstrip("/") or "index.html"
                safe_rel = os.path.normpath(rel).lstrip("\\/")
                if safe_rel.startswith(".."):
                    self.close_connection = True
                    self.send_error(403)
                    return
                full_path = os.path.join(PUBLIC_DIR, safe_rel)
                if not os.path.abspath(full_path).startswith(os.path.abspath(PUBLIC_DIR)) or not os.path.isfile(full_path):
                    self.close_connection = True
                    self.send_error(404)
                    return
                ext = os.path.splitext(full_path)[1].lower()
                ctype = MIME_MAP.get(ext) or mimetypes.guess_type(full_path)[0] or "application/octet-stream"
                with open(full_path, "rb") as f:
                    data = f.read()
                self.close_connection = True
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Connection", "close")
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                self._safe_write(data)
            except Exception as exc:
                self._send_json(500, {"error": f"Erro interno: {exc}"})

    return StudioHandler


class DesktopJsApi:
    """Exposed JS bridge. Keep window reference private (_window) so pywebview never serializes WinForms/COM internals."""

    def __init__(self):
        self._window = None

    def save_hstudio_dialog(self, suggested_name: str, content: str) -> dict:
        import webview

        if not self._window:
            return {"cancelled": True}
        try:
            target = None
            # Run WinForms SaveFileDialog on the WinForms STA UI thread to avoid cross-thread deadlocks
            try:
                from System import Func, Object
                import System.Windows.Forms as WinForms
                from webview.platforms.winforms import BrowserView

                form = BrowserView.instances.get(self._window.uid)
                if form is not None:
                    def _show_on_ui():
                        dlg = WinForms.SaveFileDialog()
                        dlg.Filter = "Projeto Hinário Studio (*.hstudio)|*.hstudio|Todos os arquivos (*.*)|*.*"
                        dlg.DefaultExt = "hstudio"
                        dlg.AddExtension = True
                        dlg.RestoreDirectory = True
                        dlg.FileName = suggested_name
                        if dlg.ShowDialog(form) == WinForms.DialogResult.OK:
                            return str(dlg.FileName)
                        return ""

                    selected = form.Invoke(Func[Object](_show_on_ui))
                    target = str(selected) if selected else None
                else:
                    raise RuntimeError("BrowserView form unavailable")
            except Exception:
                dialog_type = getattr(getattr(webview, "FileDialog", None), "SAVE", None) or webview.SAVE_DIALOG
                result = self._window.create_file_dialog(
                    dialog_type,
                    save_filename=suggested_name,
                    file_types=("Projeto Hinário Studio (*.hstudio)",),
                )
                if result:
                    target = result[0] if isinstance(result, (list, tuple)) else str(result)

            if not target:
                return {"cancelled": True}
            if not target.lower().endswith(".hstudio"):
                target += ".hstudio"
            with open(target, "w", encoding="utf-8", newline="") as f:
                f.write(content)
            return {"ok": True, "path": target, "filename": os.path.basename(target)}
        except Exception as exc:
            return {"error": str(exc)}


def run_smoke_test() -> int:
    with tempfile.TemporaryDirectory(prefix="hinario_smoke_") as tmpdir:
        db = StudioDatabase(os.path.join(tmpdir, "test.sqlite"))
        holder = {}
        srv = StudioHTTPServer(("127.0.0.1", 0), make_handler(db, holder))
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            base = f"http://127.0.0.1:{port}"
            for path in ("/", "/styles.css", "/app.js", "/logo.png", "/favicon.ico", "/api/health", "/api/auth/me", "/api/hinos"):
                with urllib.request.urlopen(base + path, timeout=5) as r:
                    body = r.read()
                    assert r.status == 200 and len(body) > 0, f"Failed GET {path}"

            # Test /api/projetos CRUD roundtrip
            req = urllib.request.Request(
                base + "/api/projetos",
                data=json.dumps({
                    "nome": "ARCA", "tipo": "livro", "autor": "Douglas",
                    "paginas": [{"titulo": "Hino 1", "estrutura": [{"id": "b1", "livre": True, "xMm": 10.5, "yMm": 20.5, "wMm": 70, "html": "Santo"}], "config": {"paperMode": "a5-duplo"}}],
                }).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=5) as r:
                created = json.loads(r.read().decode("utf-8"))
                assert created["id"] > 0 and created["nome"] == "ARCA"
            with urllib.request.urlopen(f"{base}/api/projetos/{created['id']}", timeout=5) as r:
                loaded = json.loads(r.read().decode("utf-8"))
                assert loaded["dados"]["paginas"][0]["estrutura"][0]["xMm"] == 10.5
            print(f"SMOKE_TEST_OK: HinarioStudio v{APP_VERSION} port={port} project_id={created['id']}")
            return 0
        finally:
            srv.shutdown()
            srv.server_close()
            db.close()


def run_uninstall() -> int:
    import ctypes
    import subprocess
    import winreg

    MB_YESNO = 0x04
    MB_ICONQUESTION = 0x20
    MB_ICONINFORMATION = 0x40
    IDYES = 6

    ans = ctypes.windll.user32.MessageBoxW(
        0,
        f"Deseja desinstalar o {APP_NAME} v{APP_VERSION}?\n\n"
        "Seus hinos e projetos salvos em %LOCALAPPDATA%\\HinarioStudio serão preservados com segurança.",
        f"Desinstalar {APP_NAME}",
        MB_YESNO | MB_ICONQUESTION,
    )
    if ans != IDYES:
        return 0

    install_dir = os.path.dirname(os.path.abspath(sys.executable)) if getattr(sys, "frozen", False) else ""

    # Remove Desktop & Start Menu shortcuts
    desktop = os.path.join(os.path.expanduser("~"), "Desktop")
    appdata = os.environ.get("APPDATA", "")
    start_menu_dir = os.path.join(appdata, "Microsoft", "Windows", "Start Menu", "Programs", "Hinário Studio")
    for p in (
        os.path.join(desktop, "Hinário Studio.lnk"),
        os.path.join(start_menu_dir, "Hinário Studio.lnk"),
        os.path.join(start_menu_dir, "Desinstalar Hinário Studio.lnk"),
    ):
        try:
            if os.path.isfile(p):
                os.remove(p)
        except OSError:
            pass
    try:
        if os.path.isdir(start_menu_dir):
            os.rmdir(start_menu_dir)
    except OSError:
        pass

    # Remove HKCU registry keys (Uninstall + .hstudio association)
    def del_tree(root, subkey):
        try:
            with winreg.OpenKey(root, subkey, 0, winreg.KEY_ALL_ACCESS) as k:
                while True:
                    try:
                        child = winreg.EnumKey(k, 0)
                        del_tree(root, f"{subkey}\\{child}")
                    except OSError:
                        break
            winreg.DeleteKey(root, subkey)
        except OSError:
            pass

    del_tree(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Uninstall\HinarioStudio")
    del_tree(winreg.HKEY_CURRENT_USER, r"Software\Classes\.hstudio")
    del_tree(winreg.HKEY_CURRENT_USER, r"Software\Classes\HinarioStudio.Project")

    try:
        ctypes.windll.shell32.SHChangeNotify(0x08000000, 0x0000, None, None)
    except Exception:
        pass

    # Schedule delayed removal of install directory after executable exits
    if install_dir and os.path.isdir(install_dir) and "hinariostudio" in install_dir.lower():
        CREATE_NO_WINDOW = 0x08000000
        subprocess.Popen(
            ["cmd.exe", "/c", f'ping 127.0.0.1 -n 3 >nul & rmdir /s /q "{install_dir}"'],
            creationflags=CREATE_NO_WINDOW,
        )

    ctypes.windll.user32.MessageBoxW(
        0,
        f"{APP_NAME} foi desinstalado com sucesso.",
        f"Desinstalar {APP_NAME}",
        MB_ICONINFORMATION,
    )
    return 0


def main():
    if "--smoke-test" in sys.argv:
        sys.exit(run_smoke_test())
    if "--uninstall" in sys.argv:
        sys.exit(run_uninstall())

    initial_holder = {}
    for arg in sys.argv[1:]:
        if arg.lower().endswith(".hstudio") and os.path.isfile(arg):
            try:
                with open(arg, "r", encoding="utf-8") as f:
                    initial_holder["file"] = {"name": os.path.basename(arg), "content": f.read()}
            except Exception:
                pass
            break

    app_data_dir = get_app_data_dir()
    db_path = os.path.join(app_data_dir, "database.sqlite")
    webview_cache_dir = os.path.join(app_data_dir, "webview_cache")
    os.makedirs(webview_cache_dir, exist_ok=True)

    try:
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(f"DouglasVieira.HinarioStudio.{APP_VERSION}")
    except Exception:
        pass

    db = StudioDatabase(db_path)
    srv = StudioHTTPServer(("127.0.0.1", 0), make_handler(db, initial_holder))
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()

    import webview

    api = DesktopJsApi()
    win = webview.create_window(
        f"{APP_NAME} v{APP_VERSION}",
        url=f"http://127.0.0.1:{port}/",
        width=1360,
        height=860,
        min_size=(960, 640),
        background_color="#2b2b2b",
        js_api=api,
    )
    api._window = win

    try:
        start_kwargs = {
            "gui": "edgechromium",
            "private_mode": False,
            "storage_path": webview_cache_dir,
        }
        if os.path.isfile(ICON_PATH):
            start_kwargs["icon"] = ICON_PATH
        try:
            webview.start(**start_kwargs)
        except TypeError:
            # Fallback if installed pywebview version does not accept `icon` kwarg on start()
            start_kwargs.pop("icon", None)
            webview.start(**start_kwargs)
    finally:
        srv.shutdown()
        srv.server_close()
        db.close()


if __name__ == "__main__":
    main()

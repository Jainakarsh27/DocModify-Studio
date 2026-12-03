from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
import uuid
from pathlib import Path
from typing import Any, Optional

import httpx

BASE_DIR = Path(__file__).resolve().parent.parent.parent
STORAGE_DIR = Path(os.getenv("DOCMODIFY_STORAGE_DIR", str(BASE_DIR / "storage")))
STORAGE_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = STORAGE_DIR / "app.db"


def _load_local_env() -> None:
    env_file = BASE_DIR / ".env"
    if not env_file.exists():
        return
    for raw_line in env_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


_load_local_env()
TOKEN_SECRET = os.getenv("DOCMODIFY_AUTH_SECRET", "docmodify-dev-secret-change-in-prod").encode("utf-8")
PRIMARY_ADMIN_EMAIL = "jainakarsh2805@gmail.com"
ADMIN_EMAILS = {
    e.strip().lower()
    for e in os.getenv("DOCMODIFY_ADMIN_EMAILS", PRIMARY_ADMIN_EMAIL).split(",")
    if e.strip()
}


def _get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = _get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT,
                provider TEXT NOT NULL DEFAULT 'local',
                role TEXT NOT NULL DEFAULT 'user',
                avatar_url TEXT,
                login_count INTEGER NOT NULL DEFAULT 1,
                last_login_at REAL,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS documents (
                doc_id TEXT PRIMARY KEY,
                owner_id TEXT,
                file_name TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 0,
                max_version INTEGER NOT NULL DEFAULT 0,
                thumbnail_url TEXT,
                created_at REAL NOT NULL,
                updated_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS templates (
                id TEXT PRIMARY KEY,
                owner_id TEXT,
                name TEXT NOT NULL,
                doc_id TEXT NOT NULL,
                placeholders_json TEXT NOT NULL DEFAULT '[]',
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS activity_logs (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                doc_id TEXT,
                file_name TEXT,
                action TEXT NOT NULL,
                details TEXT NOT NULL DEFAULT '',
                version INTEGER NOT NULL DEFAULT 0,
                created_at REAL NOT NULL
            );
            """
        )
        # Safe column migration for existing DBs created before login_count/last_login_at/role
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "login_count" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN login_count INTEGER NOT NULL DEFAULT 1")
        if "last_login_at" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN last_login_at REAL")
        if "role" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
        conn.commit()
    finally:
        conn.close()


init_db()


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, expected = stored.split("$", 1)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return hmac.compare_digest(dk.hex(), expected)


def create_token(user: dict[str, Any], ttl_seconds: int = 86400 * 7) -> str:
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "name": user["name"],
        "provider": user["provider"],
        "exp": int(time.time()) + ttl_seconds,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii").rstrip("=")
    sig = base64.urlsafe_b64encode(
        hmac.new(TOKEN_SECRET, raw.encode("ascii"), hashlib.sha256).digest()
    ).decode("ascii").rstrip("=")
    return f"{raw}.{sig}"


def decode_token(token: str | None) -> Optional[dict[str, Any]]:
    if not token or "." not in token:
        return None
    try:
        raw, sig = token.split(".", 1)
        expected_sig = base64.urlsafe_b64encode(
            hmac.new(TOKEN_SECRET, raw.encode("ascii"), hashlib.sha256).digest()
        ).decode("ascii").rstrip("=")
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = raw + "=" * (-len(raw) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def _serialize_user(row: sqlite3.Row) -> dict[str, Any]:
    keys = row.keys()
    email_clean = (row["email"] or "").strip().lower()
    stored_role = row["role"] if "role" in keys and row["role"] else "user"
    is_owner = (email_clean in ADMIN_EMAILS) or (stored_role == "owner")
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "provider": row["provider"],
        "role": "owner" if is_owner else "user",
        "is_admin": is_owner,
        "avatar_url": row["avatar_url"],
        "login_count": row["login_count"] if "login_count" in keys else 1,
        "last_login_at": row["last_login_at"] if "last_login_at" in keys else None,
        "created_at": row["created_at"],
    }


def record_activity(
    user_id: str,
    action: str,
    details: str = "",
    doc_id: str | None = None,
    file_name: str | None = None,
    version: int = 0,
) -> None:
    conn = _get_conn()
    try:
        conn.execute(
            """
            INSERT INTO activity_logs (id, user_id, doc_id, file_name, action, details, version, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (uuid.uuid4().hex[:12], user_id, doc_id, file_name, action, details, version, time.time()),
        )
        conn.commit()
    finally:
        conn.close()


def list_user_activity(user_id: str, limit: int = 30) -> list[dict[str, Any]]:
    conn = _get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_user_stats(user_id: str) -> dict[str, Any]:
    conn = _get_conn()
    try:
        doc_count = conn.execute("SELECT COUNT(*) FROM documents WHERE owner_id = ?", (user_id,)).fetchone()[0]
        edit_count = conn.execute(
            "SELECT COUNT(*) FROM activity_logs WHERE user_id = ? AND action IN ('edit', 'stamp', 'organize', 'replace_image')",
            (user_id,),
        ).fetchone()[0]
        tpl_count = conn.execute("SELECT COUNT(*) FROM templates WHERE owner_id = ?", (user_id,)).fetchone()[0]
        return {"documents": doc_count, "edits": edit_count, "templates": tpl_count}
    finally:
        conn.close()


def register_user(name: str, email: str, password: str) -> dict[str, Any]:
    clean_email = email.strip().lower()
    if len(password) < 6:
        raise ValueError("Password must be at least 6 characters.")
    conn = _get_conn()
    try:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (clean_email,)).fetchone()
        if existing:
            raise ValueError("An account with this email already exists.")
        uid = uuid.uuid4().hex[:12]
        now = time.time()
        role = "owner" if clean_email in ADMIN_EMAILS else "user"
        conn.execute(
            "INSERT INTO users (id, name, email, password_hash, provider, role, login_count, last_login_at, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)",
            (uid, name.strip() or clean_email.split("@")[0], clean_email, hash_password(password), "local", role, now, now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        user = _serialize_user(row)
        record_activity(uid, "register", f"Registered account ({clean_email})")
        return {"user": user, "token": create_token(user)}
    finally:
        conn.close()


def login_user(email: str, password: str) -> dict[str, Any]:
    clean_email = email.strip().lower()
    conn = _get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (clean_email,)).fetchone()
        if not row or not verify_password(password, row["password_hash"]):
            raise ValueError("Invalid email or password.")
        conn.execute(
            "UPDATE users SET login_count = COALESCE(login_count, 0) + 1, last_login_at = ? WHERE id = ?",
            (time.time(), row["id"]),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        user = _serialize_user(row)
        record_activity(user["id"], "login", "Signed in with email & password")
        return {"user": user, "token": create_token(user)}
    finally:
        conn.close()


def login_with_google_credential(id_token: str) -> dict[str, Any]:
    """Verify Google OAuth ID token via Google tokeninfo and upsert user in SQLite."""
    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if not id_token.strip():
        raise ValueError("Missing Google credential token.")

    resp = httpx.get(
        "https://oauth2.googleapis.com/tokeninfo",
        params={"id_token": id_token},
        timeout=10.0,
    )
    if resp.status_code != 200:
        raise ValueError("Google token verification failed.")
    info = resp.json()
    if client_id and info.get("aud") != client_id:
        raise ValueError("Google Client ID mismatch.")

    email = (info.get("email") or "").strip().lower()
    if not email:
        raise ValueError("Google account did not return an email address.")
    name = info.get("name") or email.split("@")[0]
    avatar = info.get("picture")
    now = time.time()

    conn = _get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if row:
            conn.execute(
                "UPDATE users SET name = ?, avatar_url = ?, provider = 'google', login_count = COALESCE(login_count, 0) + 1, last_login_at = ? WHERE id = ?",
                (name, avatar, now, row["id"]),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        else:
            uid = uuid.uuid4().hex[:12]
            role = "owner" if email in ADMIN_EMAILS else "user"
            conn.execute(
                "INSERT INTO users (id, name, email, password_hash, provider, role, avatar_url, login_count, last_login_at, created_at) VALUES (?, ?, ?, NULL, 'google', ?, ?, 1, ?, ?)",
                (uid, name, email, role, avatar, now, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        user = _serialize_user(row)
        record_activity(user["id"], "login", "Signed in with Google OAuth")
        return {"user": user, "token": create_token(user)}
    finally:
        conn.close()


def get_user_by_id(user_id: str) -> Optional[dict[str, Any]]:
    conn = _get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _serialize_user(row) if row else None
    finally:
        conn.close()


def upsert_document_record(
    doc_id: str,
    file_name: str,
    doc_type: str,
    version: int,
    max_version: int,
    owner_id: str,
    thumbnail_url: str | None = None,
) -> None:
    conn = _get_conn()
    now = time.time()
    try:
        existing = conn.execute("SELECT doc_id FROM documents WHERE doc_id = ?", (doc_id,)).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE documents
                SET file_name = ?, doc_type = ?, version = ?, max_version = ?,
                    thumbnail_url = COALESCE(?, thumbnail_url),
                    updated_at = ?
                WHERE doc_id = ?
                """,
                (file_name, doc_type, version, max_version, thumbnail_url, now, doc_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO documents (doc_id, owner_id, file_name, doc_type, version, max_version, thumbnail_url, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (doc_id, owner_id, file_name, doc_type, version, max_version, thumbnail_url, now, now),
            )
        conn.commit()
    finally:
        conn.close()


def list_documents_for_user(owner_id: str, limit: int = 50) -> list[dict[str, Any]]:
    conn = _get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM documents WHERE owner_id = ? ORDER BY updated_at DESC LIMIT ?",
            (owner_id, limit),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def delete_document_record(doc_id: str) -> None:
    conn = _get_conn()
    try:
        conn.execute("DELETE FROM documents WHERE doc_id = ?", (doc_id,))
        conn.commit()
    finally:
        conn.close()


def save_template_record(name: str, doc_id: str, placeholders: list[str], owner_id: str) -> dict[str, Any]:
    tid = uuid.uuid4().hex[:10]
    now = time.time()
    conn = _get_conn()
    try:
        conn.execute(
            "INSERT INTO templates (id, owner_id, name, doc_id, placeholders_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (tid, owner_id, name, doc_id, json.dumps(placeholders), now),
        )
        conn.commit()
        record_activity(owner_id, "template", f"Saved template '{name}'", doc_id=doc_id)
        return {
            "id": tid,
            "name": name,
            "doc_id": doc_id,
            "placeholders": placeholders,
            "created_at": now,
        }
    finally:
        conn.close()


def list_template_records(owner_id: str) -> list[dict[str, Any]]:
    conn = _get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM templates WHERE owner_id = ? ORDER BY created_at DESC",
            (owner_id,),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "doc_id": r["doc_id"],
                "placeholders": json.loads(r["placeholders_json"] or "[]"),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def get_template_record(template_id: str) -> Optional[dict[str, Any]]:
    conn = _get_conn()
    try:
        r = conn.execute("SELECT * FROM templates WHERE id = ?", (template_id,)).fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "owner_id": r["owner_id"],
            "name": r["name"],
            "doc_id": r["doc_id"],
            "placeholders": json.loads(r["placeholders_json"] or "[]"),
            "created_at": r["created_at"],
        }
    finally:
        conn.close()


# --- Owner / Admin Telemetry & User Directory ---


def admin_list_users_overview() -> dict[str, Any]:
    """Return complete registered-user directory, login metrics, tools used, and system activity logs."""
    conn = _get_conn()
    try:
        user_rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()

        doc_counts = {
            r["owner_id"]: r["cnt"]
            for r in conn.execute(
                "SELECT owner_id, COUNT(*) AS cnt FROM documents WHERE owner_id IS NOT NULL GROUP BY owner_id"
            ).fetchall()
        }
        tpl_counts = {
            r["owner_id"]: r["cnt"]
            for r in conn.execute(
                "SELECT owner_id, COUNT(*) AS cnt FROM templates WHERE owner_id IS NOT NULL GROUP BY owner_id"
            ).fetchall()
        }
        action_rows = conn.execute(
            """
            SELECT user_id, action, COUNT(*) AS cnt, MAX(created_at) AS last_ts
            FROM activity_logs
            GROUP BY user_id, action
            """
        ).fetchall()

        tools_by_user: dict[str, list[dict[str, Any]]] = {}
        edits_by_user: dict[str, int] = {}
        last_act_by_user: dict[str, tuple[float, str]] = {}

        for ar in action_rows:
            uid = ar["user_id"]
            act = ar["action"]
            cnt = int(ar["cnt"])
            ts = float(ar["last_ts"] or 0)
            tools_by_user.setdefault(uid, []).append({"action": act, "count": cnt})
            if act in ("edit", "stamp", "organize", "replace_image"):
                edits_by_user[uid] = edits_by_user.get(uid, 0) + cnt
            prev = last_act_by_user.get(uid)
            if prev is None or ts > prev[0]:
                last_act_by_user[uid] = (ts, act)

        users_out: list[dict[str, Any]] = []
        total_logins = 0
        google_users = 0
        manual_users = 0
        gmail_users = 0
        owner_users = 0
        total_docs = 0
        total_edits = 0

        for ur in user_rows:
            u = _serialize_user(ur)
            uid = u["id"]
            email_l = u["email"].lower()
            is_gmail = email_l.endswith("@gmail.com") or u["provider"] == "google"
            d_cnt = int(doc_counts.get(uid, 0))
            e_cnt = int(edits_by_user.get(uid, 0))
            t_cnt = int(tpl_counts.get(uid, 0))
            l_cnt = int(u.get("login_count") or 1)
            tools = sorted(tools_by_user.get(uid, []), key=lambda x: -x["count"])
            last_ts, last_act = last_act_by_user.get(uid, (u.get("last_login_at") or u["created_at"], "register"))

            total_logins += l_cnt
            total_docs += d_cnt
            total_edits += e_cnt
            if u["provider"] == "google":
                google_users += 1
            else:
                manual_users += 1
            if is_gmail:
                gmail_users += 1
            if u["is_admin"]:
                owner_users += 1

            users_out.append(
                {
                    **u,
                    "is_gmail": is_gmail,
                    "doc_count": d_cnt,
                    "edit_count": e_cnt,
                    "template_count": t_cnt,
                    "tools_used": tools,
                    "last_action": last_act,
                    "last_activity_at": last_ts,
                }
            )

        recent_rows = conn.execute(
            """
            SELECT a.*, u.name AS user_name, u.email AS user_email, u.provider AS user_provider
            FROM activity_logs a
            LEFT JOIN users u ON u.id = a.user_id
            ORDER BY a.created_at DESC
            LIMIT 100
            """
        ).fetchall()

        return {
            "summary": {
                "total_users": len(users_out),
                "google_users": google_users,
                "manual_users": manual_users,
                "gmail_users": gmail_users,
                "owner_users": owner_users,
                "total_logins": total_logins,
                "total_documents": total_docs,
                "total_edits": total_edits,
            },
            "users": users_out,
            "recent_activity": [dict(r) for r in recent_rows],
        }
    finally:
        conn.close()


def admin_get_user_detail(target_user_id: str) -> dict[str, Any]:
    conn = _get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        if not row:
            raise ValueError("User not found.")
        user = _serialize_user(row)
        docs = conn.execute(
            "SELECT * FROM documents WHERE owner_id = ? ORDER BY updated_at DESC",
            (target_user_id,),
        ).fetchall()
        logs = conn.execute(
            "SELECT * FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 150",
            (target_user_id,),
        ).fetchall()
        return {
            "user": user,
            "stats": get_user_stats(target_user_id),
            "documents": [dict(d) for d in docs],
            "activity": [dict(l) for l in logs],
        }
    finally:
        conn.close()


def admin_create_manual_user(
    name: str,
    email: str,
    password: str = "",
    role: str = "user",
    created_by: str = "",
) -> dict[str, Any]:
    clean_email = email.strip().lower()
    if not clean_email or "@" not in clean_email:
        raise ValueError("Valid email address is required.")
    raw_pwd = password.strip() if password.strip() else secrets.token_urlsafe(10)
    if len(raw_pwd) < 6:
        raise ValueError("Password must be at least 6 characters.")
    final_role = "owner" if (clean_email in ADMIN_EMAILS or role == "owner") else "user"

    conn = _get_conn()
    try:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (clean_email,)).fetchone()
        if existing:
            raise ValueError("A user with this email is already registered.")
        uid = uuid.uuid4().hex[:12]
        now = time.time()
        conn.execute(
            """
            INSERT INTO users (id, name, email, password_hash, provider, role, login_count, last_login_at, created_at)
            VALUES (?, ?, ?, ?, 'local', ?, 0, NULL, ?)
            """,
            (uid, name.strip() or clean_email.split("@")[0], clean_email, hash_password(raw_pwd), final_role, now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        record_activity(uid, "admin_added", f"Manually added to registry by {created_by or 'owner'}")
        return _serialize_user(row)
    finally:
        conn.close()


def admin_set_user_role(target_user_id: str, new_role: str) -> dict[str, Any]:
    if new_role not in ("user", "owner"):
        raise ValueError("Role must be 'user' or 'owner'.")
    conn = _get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        if not row:
            raise ValueError("User not found.")
        if row["email"].strip().lower() in ADMIN_EMAILS and new_role != "owner":
            raise ValueError("Primary owner account cannot be demoted.")
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (new_role, target_user_id))
        conn.commit()
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        record_activity(target_user_id, "role_updated", f"Account role set to {new_role}")
        return _serialize_user(updated)
    finally:
        conn.close()

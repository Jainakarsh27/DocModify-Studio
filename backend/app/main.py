from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import shutil
import threading
import time
import uuid
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import anyio
import pymupdf as fitz
from docx import Document
from docx.shared import Pt, RGBColor
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response

from app.models import (
    AdminCreateUserRequest,
    AdminRoleUpdateRequest,
    AuthLoginRequest,
    AuthRegisterRequest,
    DocType,
    EditRequest,
    EditResponse,
    GoogleAuthRequest,
    OrganizePagesRequest,
    TemplateCreateRequest,
    TemplateGenerateRequest,
)
from app.services.advanced_pdf import (
    detect_placeholders,
    export_pdf_as_images_zip,
    generate_from_template,
    organize_pdf_pages,
    replace_embedded_image_in_pdf,
    stamp_image_on_pdf,
)
from app.services.ai_planner import plan_edits
from app.services.auth_service import (
    USE_POSTGRES,
    admin_create_manual_user,
    admin_get_user_detail,
    admin_list_users_overview,
    admin_set_user_role,
    check_db_ready,
    decode_token,
    delete_document_record,
    get_template_record,
    get_user_by_id,
    get_user_stats,
    init_db,
    list_documents_for_user,
    list_template_records,
    list_user_activity,
    load_document_blob,
    login_user,
    login_with_google_credential,
    record_activity,
    register_user,
    save_document_blob,
    save_template_record,
    upsert_document_record,
)
from app.services.docx_editor import apply_docx_operations, extract_docx_structure
from app.services.font_manager import CUSTOM_FONTS_DIR, scan_local_fonts
from app.services.ocr_editor import apply_image_operations, extract_image_structure
from app.services.pdf_editor import (
    apply_pdf_operations,
    extract_pdf_structure,
    render_embedded_image_thumbnails,
    render_pdf_previews,
)
from app.services.pdf_tools import compare_pdfs, compress_pdf, merge_pdfs, pdf_to_word, split_pdf, word_to_pdf
from app.services.pptx_editor import apply_pptx_operations, extract_pptx_structure
from app.services.xlsx_editor import apply_xlsx_operations, extract_xlsx_structure

BASE_DIR = Path(__file__).resolve().parent.parent
STORAGE_DIR = Path(os.getenv("DOCMODIFY_STORAGE_DIR", str(BASE_DIR / "storage")))
STORAGE_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_MB", "35")) * 1024 * 1024
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").strip().lower() not in ("0", "false", "no")
RATE_LIMIT_AUTH_PER_MIN = int(os.getenv("RATE_LIMIT_AUTH_PER_MIN", "600"))
RATE_LIMIT_HEAVY_PER_MIN = int(os.getenv("RATE_LIMIT_HEAVY_PER_MIN", "300"))
RATE_LIMIT_GENERAL_PER_MIN = int(os.getenv("RATE_LIMIT_GENERAL_PER_MIN", "2400"))

# MuPDF (fitz) C-contexts share process globals; guard within-process threads while multi-worker processes scale across cores.
_PDF_ENGINE_LOCK = threading.RLock()
_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, deque[float]] = {}


def _cleanup_stale_storage(max_age_seconds: int = 7200) -> None:
    """Purge orphaned temp tool/bulk/_tmp folders older than 2 hours without touching Vault docs."""
    cutoff = time.time() - max_age_seconds
    try:
        for entry in STORAGE_DIR.iterdir():
            if not entry.is_dir():
                continue
            if entry.name.startswith(("tool_", "bulk_")):
                try:
                    if entry.stat().st_mtime < cutoff:
                        shutil.rmtree(entry, ignore_errors=True)
                except Exception:
                    pass
            elif entry.name == "_tmp":
                for sub in entry.iterdir():
                    try:
                        if sub.stat().st_mtime < cutoff:
                            sub.unlink(missing_ok=True)
                    except Exception:
                        pass
    except Exception:
        pass


def _save_upload_limited(upload: UploadFile, dest: Path, max_bytes: int = MAX_UPLOAD_BYTES) -> int:
    """Stream upload in 1 MB chunks, enforcing hard max size limit cleanly."""
    written = 0
    with dest.open("wb") as out:
        while True:
            chunk = upload.file.read(1024 * 1024)
            if not chunk:
                break
            written += len(chunk)
            if written > max_bytes:
                out.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=413,
                    detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
                )
            out.write(chunk)
    return written


@asynccontextmanager
async def _lifespan(_: FastAPI):
    try:
        init_db()
    except Exception as exc:
        print(f"[startup] init_db deferred: {exc}")
    try:
        limiter = anyio.to_thread.current_default_thread_limiter()
        limiter.total_tokens = int(os.getenv("ANYIO_THREADS", "128"))
    except Exception:
        pass
    _cleanup_stale_storage()

    async def _periodic_cleanup():
        while True:
            await asyncio.sleep(900)
            await anyio.to_thread.run_sync(_cleanup_stale_storage)

    task = asyncio.create_task(_periodic_cleanup())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title="DocModify Studio — Exact-Format Document Platform",
    version="2.1.0",
    lifespan=_lifespan,
)

_raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
_cors_origins = ["*"] if _raw_origins in ("", "*") else [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=_cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    if not RATE_LIMIT_ENABLED or path == "/api/health" or request.method == "OPTIONS":
        return await call_next(request)

    xff = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    client_ip = xff or (request.client.host if request.client else "unknown")

    if path.startswith("/api/auth/"):
        bucket_type, limit = "auth", RATE_LIMIT_AUTH_PER_MIN
    elif any(path.startswith(p) for p in ("/api/upload", "/api/edit", "/api/tools/", "/api/pdf/")):
        bucket_type, limit = "heavy", RATE_LIMIT_HEAVY_PER_MIN
    else:
        bucket_type, limit = "gen", RATE_LIMIT_GENERAL_PER_MIN

    key = f"{client_ip}:{bucket_type}"
    now = time.time()
    cutoff = now - 60.0
    with _RATE_LOCK:
        if len(_RATE_BUCKETS) > 50_000:
            _RATE_BUCKETS.clear()
        dq = _RATE_BUCKETS.setdefault(key, deque())
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please wait a moment and try again."},
            )
        dq.append(now)
    return await call_next(request)

SUPPORTED_EXTS: dict[str, DocType] = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".xlsx": "xlsx",
    ".pptx": "pptx",
    ".png": "image",
    ".jpg": "image",
    ".jpeg": "image",
    ".webp": "image",
}


def require_current_user(
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> dict[str, Any]:
    """Authenticate caller from Bearer header or ?token= query param; 401 if unauthenticated."""
    raw_token = ""
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    elif token:
        raw_token = token.strip()

    payload = decode_token(raw_token)
    if not payload:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    user = get_user_by_id(payload["sub"])
    if not user:
        raise HTTPException(status_code=401, detail="User session invalid or expired. Please sign in again.")
    return user


def require_admin_user(user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    """Restrict access exclusively to authorized owner/admin accounts (e.g. jainakarsh2805@gmail.com)."""
    if not user.get("is_admin"):
        raise HTTPException(status_code=403, detail="Owner admin access required.")
    return user


def _doc_dir(doc_id: str) -> Path:
    return STORAGE_DIR / doc_id


def _load_meta(doc_id: str) -> dict[str, Any]:
    d_dir = _doc_dir(doc_id)
    meta_path = d_dir / "meta.json"
    if not meta_path.exists():
        restored = load_document_blob(doc_id)
        if not restored:
            raise HTTPException(status_code=404, detail=f"Document session '{doc_id}' not found.")
        meta_json, orig_bytes, cur_bytes = restored
        meta = json.loads(meta_json)
        ext = meta.get("ext", ".pdf")
        d_dir.mkdir(parents=True, exist_ok=True)
        (d_dir / f"original{ext}").write_bytes(orig_bytes)
        (d_dir / f"current{ext}").write_bytes(cur_bytes)
        ver = int(meta.get("version", 0))
        if ver > 0:
            (d_dir / f"v{ver}{ext}").write_bytes(cur_bytes)
        meta_path.write_text(meta_json, encoding="utf-8")
        return meta
    return json.loads(meta_path.read_text(encoding="utf-8"))


def _load_owned_meta(doc_id: str, user_id: str) -> dict[str, Any]:
    meta = _load_meta(doc_id)
    owner = meta.get("owner_id")
    if owner and owner != user_id:
        raise HTTPException(status_code=403, detail="You do not have access to this document.")
    if not owner:
        raise HTTPException(status_code=403, detail="Document has no owner assigned.")
    return meta


def _save_meta(doc_id: str, meta: dict[str, Any]) -> None:
    d_dir = _doc_dir(doc_id)
    meta_json = json.dumps(meta, indent=2)
    (d_dir / "meta.json").write_text(meta_json, encoding="utf-8")
    ext = meta.get("ext", "")
    orig_file = d_dir / f"original{ext}"
    cur_file = d_dir / f"current{ext}"
    if ext and orig_file.exists() and cur_file.exists():
        try:
            save_document_blob(doc_id, meta_json, orig_file.read_bytes(), cur_file.read_bytes())
        except Exception:
            pass


def _build_preview(doc_id: str, file_path: Path, doc_type: DocType, version: int) -> dict[str, Any]:
    preview_dir = _doc_dir(doc_id) / f"preview_v{version}"
    if doc_type == "pdf":
        with _PDF_ENGINE_LOCK:
            structure = extract_pdf_structure(file_path)
            img_names = render_pdf_previews(file_path, preview_dir)
            image_urls = [f"/api/preview/{doc_id}/{version}/{name}" for name in img_names]
            orig_urls = [f"/api/preview/{doc_id}/0/{name}" for name in img_names]
            emb_raw = structure.get("embedded_images", [])
            emb_thumbs = render_embedded_image_thumbnails(
                file_path, preview_dir, [int(e["xref"]) for e in emb_raw]
            )
        embedded_images = [
            {
                **e,
                "thumbnail_url": (
                    f"/api/preview/{doc_id}/{version}/{emb_thumbs[int(e['xref'])]}"
                    if int(e["xref"]) in emb_thumbs
                    else None
                ),
            }
            for e in emb_raw
        ]
        return {
            "doc_type": "pdf",
            "page_count": structure["page_count"],
            "image_urls": image_urls,
            "original_image_urls": orig_urls,
            "styles_detected": structure["styles_detected"],
            "text_preview": "\n\n".join(p["text"] for p in structure["pages"]),
            "pages": structure["pages"],
            "embedded_images": embedded_images,
        }
    if doc_type == "docx":
        structure = extract_docx_structure(file_path)
        return {
            "doc_type": "docx",
            "paragraph_count": structure["paragraph_count"],
            "table_count": structure["table_count"],
            "blocks": structure["blocks"],
            "styles_detected": structure["styles_detected"],
            "text_preview": structure["text"],
        }
    if doc_type == "xlsx":
        structure = extract_xlsx_structure(file_path)
        return {
            "doc_type": "xlsx",
            "sheet_count": structure["sheet_count"],
            "sheets": structure["sheets"],
            "styles_detected": structure["styles_detected"],
            "text_preview": structure["text"],
        }
    if doc_type == "image":
        structure = extract_image_structure(file_path)
        preview_dir.mkdir(parents=True, exist_ok=True)
        prev_name = f"image_v{version}{file_path.suffix.lower()}"
        shutil.copyfile(file_path, preview_dir / prev_name)
        return {
            "doc_type": "image",
            "page_count": 1,
            "image_urls": [f"/api/preview/{doc_id}/{version}/{prev_name}"],
            "lines": structure["lines"],
            "styles_detected": structure["styles_detected"],
            "text_preview": structure["text"],
        }
    structure = extract_pptx_structure(file_path)
    return {
        "doc_type": "pptx",
        "slide_count": structure["slide_count"],
        "slides": structure["slides"],
        "styles_detected": structure["styles_detected"],
        "text_preview": structure["text"],
    }


def _register_document(
    file_path: Path,
    original_name: str,
    doc_type: DocType,
    owner_id: str,
) -> dict[str, Any]:
    doc_id = uuid.uuid4().hex[:12]
    d_dir = _doc_dir(doc_id)
    d_dir.mkdir(parents=True, exist_ok=True)
    ext = file_path.suffix.lower()
    orig_copy = d_dir / f"original{ext}"
    current_copy = d_dir / f"current{ext}"
    shutil.copyfile(file_path, orig_copy)
    shutil.copyfile(file_path, current_copy)

    preview = _build_preview(doc_id, current_copy, doc_type, version=0)
    thumb = (preview.get("image_urls") or [None])[0]
    meta = {
        "doc_id": doc_id,
        "file_name": original_name,
        "ext": ext,
        "doc_type": doc_type,
        "owner_id": owner_id,
        "version": 0,
        "max_version": 0,
        "history": [],
    }
    _save_meta(doc_id, meta)
    upsert_document_record(
        doc_id=doc_id,
        file_name=original_name,
        doc_type=doc_type,
        version=0,
        max_version=0,
        owner_id=owner_id,
        thumbnail_url=thumb,
    )
    record_activity(owner_id, "upload", f"Uploaded {original_name}", doc_id=doc_id, file_name=original_name, version=0)
    return {
        "doc_id": doc_id,
        "file_name": original_name,
        "doc_type": doc_type,
        "version": 0,
        "max_version": 0,
        "can_undo": False,
        "can_redo": False,
        "history": [],
        "preview": preview,
        "download_url": f"/api/download/{doc_id}",
        "original_download_url": f"/api/download/{doc_id}?original=true",
    }


# --- Public Health & Auth Endpoints ---

@app.get("/api/health")
def health() -> dict[str, Any]:
    db_ok = check_db_ready()
    return {
        "status": "ok" if db_ok else "degraded",
        "service": "DocModify Studio",
        "database": "postgresql" if USE_POSTGRES else "sqlite_wal",
        "db_connected": db_ok,
        "max_upload_mb": MAX_UPLOAD_BYTES // (1024 * 1024),
    }


@app.post("/api/auth/register")
def api_register(req: AuthRegisterRequest) -> dict[str, Any]:
    try:
        return register_user(req.name, req.email, req.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/auth/login")
def api_login(req: AuthLoginRequest) -> dict[str, Any]:
    try:
        return login_user(req.email, req.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))


@app.post("/api/auth/google")
def api_google_auth(req: GoogleAuthRequest) -> dict[str, Any]:
    try:
        return login_with_google_credential(req.credential)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))


@app.get("/api/auth/me")
def api_auth_me(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        return {"user": None}
    payload = decode_token(authorization.split(" ", 1)[1].strip())
    if not payload:
        return {"user": None}
    user = get_user_by_id(payload["sub"])
    return {"user": user}


# --- Protected Font Library ---

@app.get("/api/fonts")
def list_fonts(user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    entries = scan_local_fonts()
    return {
        "total": len(entries),
        "custom": [e["name"] for e in entries if e["source"] == "custom"],
        "library_count": sum(1 for e in entries if e["source"] == "library"),
        "fonts": [{"name": e["name"], "source": e["source"]} for e in entries],
    }


@app.post("/api/fonts/upload")
def upload_custom_font(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    fname = Path(file.filename or "custom.ttf").name
    if Path(fname).suffix.lower() not in (".ttf", ".otf"):
        raise HTTPException(status_code=400, detail="Only .ttf or .otf font files are supported.")
    CUSTOM_FONTS_DIR.mkdir(parents=True, exist_ok=True)
    dest = CUSTOM_FONTS_DIR / fname
    _save_upload_limited(file, dest, max_bytes=15 * 1024 * 1024)
    entries = scan_local_fonts()
    record_activity(user["id"], "font_upload", f"Installed custom font {fname}")
    return {
        "uploaded": fname,
        "total": len(entries),
        "custom": [e["name"] for e in entries if e["source"] == "custom"],
    }


# --- Protected Document Upload, Preview, Edit, Undo/Redo, Export ---

@app.get("/api/preview/{doc_id}/{version}/{filename}")
def get_preview_asset(
    doc_id: str,
    version: int,
    filename: str,
    user: dict[str, Any] = Depends(require_current_user),
):
    meta = _load_owned_meta(doc_id, user["id"])
    safe_name = Path(filename).name
    target = _doc_dir(doc_id) / f"preview_v{version}" / safe_name
    if not target.exists():
        ext = meta.get("ext", ".pdf")
        src = _doc_dir(doc_id) / (f"original{ext}" if version == 0 else f"v{version}{ext}")
        if not src.exists():
            src = _doc_dir(doc_id) / f"current{ext}"
        if src.exists():
            _build_preview(doc_id, src, meta["doc_type"], version=version)
    if not target.exists():
        raise HTTPException(status_code=404, detail="Preview image not found.")
    return FileResponse(
        path=str(target),
        headers={"Cache-Control": "private, max-age=3600"},
    )


@app.post("/api/upload")
def upload_document(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    fname = file.filename or "document.pdf"
    ext = Path(fname).suffix.lower()
    if ext not in SUPPORTED_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Supported types: .pdf, .docx, .xlsx, .pptx, .png, .jpg",
        )
    temp_dir = STORAGE_DIR / "_tmp"
    temp_dir.mkdir(parents=True, exist_ok=True)
    tmp_path = temp_dir / f"{uuid.uuid4().hex}{ext}"
    try:
        _save_upload_limited(file, tmp_path)
        return _register_document(tmp_path, fname, SUPPORTED_EXTS[ext], owner_id=user["id"])
    finally:
        tmp_path.unlink(missing_ok=True)


@app.post("/api/create-from-text")
def create_from_text(
    text: str = Form(...),
    title: str = Form(default="Pasted_Document"),
    format: str = Form(default="docx"),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    clean_text = text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Pasted text cannot be empty.")

    temp_dir = STORAGE_DIR / "_tmp"
    temp_dir.mkdir(parents=True, exist_ok=True)
    safe_title = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in title).strip("_") or "Pasted_Document"

    if format == "pdf":
        out = temp_dir / f"{uuid.uuid4().hex}.pdf"
        pdf = fitz.open()
        page = pdf.new_page(width=595, height=842)
        segoe_path = Path(r"C:\Windows\Fonts\segoeui.ttf")
        use_fontfile = str(segoe_path) if segoe_path.exists() else None
        use_fontname = "segoeui_custom" if use_fontfile else "helv"
        y = 56.0
        for line in clean_text.splitlines():
            if y > 790:
                page = pdf.new_page(width=595, height=842)
                y = 56.0
            page.insert_text(
                (48, y),
                line or " ",
                fontname=use_fontname,
                fontfile=use_fontfile,
                fontsize=11.5,
                color=(0.1, 0.12, 0.18),
            )
            y += 18.0
        pdf.save(str(out))
        pdf.close()
        try:
            return _register_document(out, f"{safe_title}.pdf", "pdf", owner_id=user["id"])
        finally:
            out.unlink(missing_ok=True)

    out = temp_dir / f"{uuid.uuid4().hex}.docx"
    doc = Document()
    for line in clean_text.splitlines():
        p = doc.add_paragraph()
        r = p.add_run(line)
        r.font.name = "Calibri"
        r.font.size = Pt(11.5)
        r.font.color.rgb = RGBColor(0x11, 0x18, 0x27)
    doc.save(str(out))
    try:
        return _register_document(out, f"{safe_title}.docx", "docx", owner_id=user["id"])
    finally:
        out.unlink(missing_ok=True)


@app.post("/api/sample/{kind}")
def create_sample_document(
    kind: str = "project-pdf",
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    temp_dir = STORAGE_DIR / "_tmp"
    temp_dir.mkdir(parents=True, exist_ok=True)

    if kind == "assignment-docx":
        out = temp_dir / f"{uuid.uuid4().hex}.docx"
        doc = Document()
        h = doc.add_paragraph()
        r_title = h.add_run("RESEARCH LAB REPORT — CS-402")
        r_title.bold = True
        r_title.font.name = "Calibri"
        r_title.font.size = Pt(18)
        r_title.font.color.rgb = RGBColor(0x1E, 0x3A, 0x8A)

        p1 = doc.add_paragraph()
        r1 = p1.add_run("Student Author: ")
        r1.bold = True
        r1.font.name = "Calibri"
        r1.font.size = Pt(12)
        r2 = p1.add_run("John Doe")
        r2.font.name = "Calibri"
        r2.font.size = Pt(12)
        r2.font.color.rgb = RGBColor(0x11, 0x18, 0x27)

        p2 = doc.add_paragraph()
        r3 = p2.add_run("Project Stage: ")
        r3.bold = True
        r3.font.name = "Calibri"
        r3.font.size = Pt(12)
        r4 = p2.add_run("Draft Proposal (v1)")
        r4.bold = True
        r4.font.name = "Calibri"
        r4.font.size = Pt(12)
        r4.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)

        p3 = doc.add_paragraph()
        r5 = p3.add_run("Submission Date: November 27, 2026")
        r5.font.name = "Calibri"
        r5.font.size = Pt(11)

        doc.save(str(out))
        try:
            return _register_document(out, "Sample_Lab_Report.docx", "docx", owner_id=user["id"])
        finally:
            out.unlink(missing_ok=True)

    if kind == "project-pdf":
        out = temp_dir / f"{uuid.uuid4().hex}.pdf"
        pdf = fitz.open()
        page = pdf.new_page(width=595, height=842)

        page.draw_rect(fitz.Rect(0, 0, 595, 110), color=None, fill=(0.09, 0.14, 0.28))
        page.insert_text((42, 52), "CAPSTONE PROJECT SYNOPSIS", fontname="hebo", fontsize=22, color=(1, 1, 1))
        page.insert_text((42, 78), "Course Code: CS-402 Applied AI Systems", fontname="helv", fontsize=11, color=(0.82, 0.88, 1))

        page.insert_text((42, 155), "Prepared By:", fontname="hebo", fontsize=11, color=(0.25, 0.3, 0.4))
        page.insert_text((42, 175), "John Doe", fontname="hebo", fontsize=14, color=(0.07, 0.09, 0.15))
        page.insert_text((42, 194), "Department of Computer Science & Engineering", fontname="helv", fontsize=10.5, color=(0.3, 0.35, 0.42))
        page.insert_text((380, 155), "Term: Fall 2026", fontname="helv", fontsize=11, color=(0.15, 0.18, 0.25))
        page.insert_text((380, 175), "Target Date: Nov 14, 2026", fontname="helv", fontsize=11, color=(0.15, 0.18, 0.25))

        page.draw_rect(fitz.Rect(40, 235, 555, 265), color=None, fill=(0.94, 0.96, 0.99))
        page.insert_text((50, 254), "Project Section", fontname="hebo", fontsize=11, color=(0.1, 0.15, 0.25))
        page.insert_text((345, 254), "Credits", fontname="hebo", fontsize=11, color=(0.1, 0.15, 0.25))
        page.insert_text((455, 254), "Status", fontname="hebo", fontsize=11, color=(0.1, 0.15, 0.25))

        page.insert_text((50, 290), "Literature Review & Methodology", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
        page.insert_text((355, 290), "2", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
        page.insert_text((455, 290), "Verified", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))

        page.insert_text((50, 320), "Document Layout Engine Benchmarks", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
        page.insert_text((355, 320), "2", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
        page.insert_text((455, 320), "Draft v1", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))

        page.draw_rect(fitz.Rect(330, 365, 555, 410), color=(0.88, 0.9, 0.94), fill=(0.98, 0.98, 1.0))
        page.insert_text((345, 392), "Track:", fontname="hebo", fontsize=12, color=(0.1, 0.14, 0.25))
        page.insert_text((395, 392), "Draft Proposal (v1)", fontname="hebo", fontsize=13, color=(0.15, 0.39, 0.92))

        page.insert_text((42, 460), "Notes: Reviewed by Faculty Advisor in Lab B-12.", fontname="heit", fontsize=10.5, color=(0.35, 0.4, 0.48))

        pdf.save(str(out))
        pdf.close()
        try:
            return _register_document(out, "Sample_Project_Synopsis.pdf", "pdf", owner_id=user["id"])
        finally:
            out.unlink(missing_ok=True)

    if kind == "contract-docx":
        out = temp_dir / f"{uuid.uuid4().hex}.docx"
        doc = Document()
        h = doc.add_paragraph()
        r_title = h.add_run("SERVICE AGREEMENT & INVOICE SUMMARY")
        r_title.bold = True
        r_title.font.name = "Calibri"
        r_title.font.size = Pt(18)
        r_title.font.color.rgb = RGBColor(0x1E, 0x3A, 0x8A)

        p1 = doc.add_paragraph()
        r1 = p1.add_run("Client Name: ")
        r1.bold = True
        r1.font.name = "Calibri"
        r1.font.size = Pt(12)
        r2 = p1.add_run("John Doe")
        r2.font.name = "Calibri"
        r2.font.size = Pt(12)
        r2.font.color.rgb = RGBColor(0x11, 0x18, 0x27)

        p2 = doc.add_paragraph()
        r3 = p2.add_run("Contract Value: ")
        r3.bold = True
        r3.font.name = "Calibri"
        r3.font.size = Pt(12)
        r4 = p2.add_run("$4,500.00")
        r4.bold = True
        r4.font.name = "Calibri"
        r4.font.size = Pt(12)
        r4.font.color.rgb = RGBColor(0xB9, 0x1C, 0x1C)

        p3 = doc.add_paragraph()
        r5 = p3.add_run("Effective Date: November 27, 2026")
        r5.font.name = "Calibri"
        r5.font.size = Pt(11)

        doc.save(str(out))
        try:
            return _register_document(out, "Sample_Service_Agreement.docx", "docx", owner_id=user["id"])
        finally:
            out.unlink(missing_ok=True)

    out = temp_dir / f"{uuid.uuid4().hex}.pdf"
    pdf = fitz.open()
    page = pdf.new_page(width=595, height=842)

    page.draw_rect(fitz.Rect(0, 0, 595, 110), color=None, fill=(0.09, 0.14, 0.28))
    page.insert_text((42, 52), "ACME STUDIO INVOICE", fontname="hebo", fontsize=22, color=(1, 1, 1))
    page.insert_text((42, 78), "Invoice Number: INV-2026-1042", fontname="helv", fontsize=11, color=(0.82, 0.88, 1))

    page.insert_text((42, 155), "Billed To:", fontname="hebo", fontsize=11, color=(0.25, 0.3, 0.4))
    page.insert_text((42, 175), "John Doe", fontname="hebo", fontsize=14, color=(0.07, 0.09, 0.15))
    page.insert_text((42, 194), "124 Market Street, San Francisco, CA", fontname="helv", fontsize=10.5, color=(0.3, 0.35, 0.42))
    page.insert_text((380, 155), "Issue Date: Nov 27, 2026", fontname="helv", fontsize=11, color=(0.15, 0.18, 0.25))
    page.insert_text((380, 175), "Due Date: Dec 15, 2026", fontname="helv", fontsize=11, color=(0.15, 0.18, 0.25))

    page.draw_rect(fitz.Rect(40, 235, 555, 265), color=None, fill=(0.94, 0.96, 0.99))
    page.insert_text((50, 254), "Description", fontname="hebo", fontsize=11, color=(0.1, 0.15, 0.25))
    page.insert_text((360, 254), "Qty", fontname="hebo", fontsize=11, color=(0.1, 0.15, 0.25))
    page.insert_text((455, 254), "Amount", fontname="hebo", fontsize=11, color=(0.1, 0.15, 0.25))

    page.insert_text((50, 290), "UI/UX Architecture & Prototyping", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
    page.insert_text((365, 290), "1", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
    page.insert_text((455, 290), "$1,250.00", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))

    page.insert_text((50, 320), "Backend API & Document Engine", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
    page.insert_text((365, 320), "1", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))
    page.insert_text((455, 320), "$2,000.00", fontname="helv", fontsize=11, color=(0.12, 0.15, 0.2))

    page.draw_rect(fitz.Rect(340, 365, 555, 410), color=(0.88, 0.9, 0.94), fill=(0.98, 0.98, 1.0))
    page.insert_text((355, 392), "Total Amount:", fontname="hebo", fontsize=12, color=(0.1, 0.14, 0.25))
    page.insert_text((458, 392), "$3,250.00", fontname="hebo", fontsize=13, color=(0.75, 0.12, 0.12))

    page.insert_text((42, 460), "Notes: Payment due within 18 days via wire transfer.", fontname="heit", fontsize=10.5, color=(0.35, 0.4, 0.48))

    pdf.save(str(out))
    pdf.close()
    try:
        return _register_document(out, "Sample_Invoice.pdf", "pdf", owner_id=user["id"])
    finally:
        out.unlink(missing_ok=True)


@app.get("/api/document/{doc_id}")
def get_document(doc_id: str, user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    d_dir = _doc_dir(doc_id)
    current_file = d_dir / f"current{meta['ext']}"
    ver = int(meta.get("version", 0))
    max_ver = int(meta.get("max_version", ver))
    preview = _build_preview(doc_id, current_file, meta["doc_type"], version=ver)
    return {
        **meta,
        "version": ver,
        "max_version": max_ver,
        "can_undo": ver > 0,
        "can_redo": ver < max_ver,
        "preview": preview,
        "download_url": f"/api/download/{doc_id}",
        "original_download_url": f"/api/download/{doc_id}?original=true",
    }


@app.post("/api/edit", response_model=EditResponse)
def edit_document(
    req: EditRequest,
    user: dict[str, Any] = Depends(require_current_user),
) -> EditResponse:
    meta = _load_owned_meta(req.doc_id, user["id"])
    d_dir = _doc_dir(req.doc_id)
    ext = meta["ext"]
    doc_type: DocType = meta["doc_type"]
    current_file = d_dir / f"current{ext}"

    if not current_file.exists():
        raise HTTPException(status_code=404, detail="Current document file missing.")

    if doc_type == "pdf":
        with _PDF_ENGINE_LOCK:
            structure = extract_pdf_structure(current_file)
    elif doc_type == "docx":
        structure = extract_docx_structure(current_file)
    elif doc_type == "xlsx":
        structure = extract_xlsx_structure(current_file)
    elif doc_type == "image":
        structure = extract_image_structure(current_file)
    else:
        structure = extract_pptx_structure(current_file)

    if req.operations:
        planner_used = "Direct Structured Operations"
        summary = f"Applying {len(req.operations)} explicit edit(s)."
        operations = req.operations
    else:
        planner_used, summary, operations = plan_edits(
            instruction=req.instruction,
            doc_structure=structure,
            doc_type=doc_type,
            openai_api_key=req.openai_api_key,
            model=req.model,
        )

    if not operations:
        ver = int(meta.get("version", 0))
        max_ver = int(meta.get("max_version", ver))
        preview = _build_preview(req.doc_id, current_file, doc_type, version=ver)
        return EditResponse(
            doc_id=req.doc_id,
            file_name=meta["file_name"],
            doc_type=doc_type,
            version=ver,
            max_version=max_ver,
            can_undo=ver > 0,
            can_redo=ver < max_ver,
            planner_used=planner_used,
            summary=summary,
            changes=[],
            preview=preview,
            download_url=f"/api/download/{req.doc_id}?v={ver}",
        )

    next_ver = int(meta.get("version", 0)) + 1
    out_file = d_dir / f"v{next_ver}{ext}"

    if doc_type == "pdf":
        with _PDF_ENGINE_LOCK:
            changes = apply_pdf_operations(current_file, out_file, operations)
    elif doc_type == "docx":
        changes = apply_docx_operations(current_file, out_file, operations)
    elif doc_type == "xlsx":
        changes = apply_xlsx_operations(current_file, out_file, operations)
    elif doc_type == "image":
        changes = apply_image_operations(current_file, out_file, operations)
    else:
        changes = apply_pptx_operations(current_file, out_file, operations)

    old_max = int(meta.get("max_version", next_ver - 1))
    for stale_v in range(next_ver + 1, old_max + 1):
        (d_dir / f"v{stale_v}{ext}").unlink(missing_ok=True)

    shutil.copyfile(out_file, current_file)
    meta["version"] = next_ver
    meta["max_version"] = next_ver
    meta["history"].append(
        {
            "version": next_ver,
            "instruction": req.instruction,
            "planner": planner_used,
            "changes": [c.model_dump() for c in changes],
        }
    )
    _save_meta(req.doc_id, meta)

    preview = _build_preview(req.doc_id, current_file, doc_type, version=next_ver)
    upsert_document_record(
        doc_id=req.doc_id,
        file_name=meta["file_name"],
        doc_type=doc_type,
        version=next_ver,
        max_version=next_ver,
        owner_id=user["id"],
        thumbnail_url=(preview.get("image_urls") or [None])[0],
    )
    record_activity(
        user["id"],
        "edit",
        req.instruction or summary,
        doc_id=req.doc_id,
        file_name=meta["file_name"],
        version=next_ver,
    )
    return EditResponse(
        doc_id=req.doc_id,
        file_name=meta["file_name"],
        doc_type=doc_type,
        version=next_ver,
        max_version=next_ver,
        can_undo=next_ver > 0,
        can_redo=False,
        planner_used=planner_used,
        summary=summary,
        changes=changes,
        preview=preview,
        download_url=f"/api/download/{req.doc_id}?v={next_ver}",
    )


def _switch_version(doc_id: str, user_id: str, target_ver: int, action_label: str) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user_id)
    d_dir = _doc_dir(doc_id)
    ext = meta["ext"]
    max_ver = int(meta.get("max_version", meta.get("version", 0)))
    if target_ver < 0 or target_ver > max_ver:
        raise HTTPException(status_code=400, detail="No further undo/redo step available.")

    src_file = d_dir / (f"original{ext}" if target_ver == 0 else f"v{target_ver}{ext}")
    if not src_file.exists():
        raise HTTPException(status_code=404, detail=f"Version {target_ver} file missing.")

    current_file = d_dir / f"current{ext}"
    shutil.copyfile(src_file, current_file)
    meta["version"] = target_ver
    meta["max_version"] = max_ver
    _save_meta(doc_id, meta)

    preview = _build_preview(doc_id, current_file, meta["doc_type"], version=target_ver)
    upsert_document_record(
        doc_id=doc_id,
        file_name=meta["file_name"],
        doc_type=meta["doc_type"],
        version=target_ver,
        max_version=max_ver,
        owner_id=user_id,
        thumbnail_url=(preview.get("image_urls") or [None])[0],
    )
    record_activity(
        user_id,
        action_label,
        f"{action_label.title()} to version {target_ver}",
        doc_id=doc_id,
        file_name=meta["file_name"],
        version=target_ver,
    )
    return {
        "doc_id": doc_id,
        "file_name": meta["file_name"],
        "doc_type": meta["doc_type"],
        "version": target_ver,
        "max_version": max_ver,
        "can_undo": target_ver > 0,
        "can_redo": target_ver < max_ver,
        "preview": preview,
        "download_url": f"/api/download/{doc_id}?v={target_ver}",
    }


@app.post("/api/undo/{doc_id}")
def undo_document(doc_id: str, user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    cur_ver = int(meta.get("version", 0))
    if cur_ver <= 0:
        raise HTTPException(status_code=400, detail="Nothing to undo.")
    return _switch_version(doc_id, user["id"], cur_ver - 1, "undo")


@app.post("/api/redo/{doc_id}")
def redo_document(doc_id: str, user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    cur_ver = int(meta.get("version", 0))
    max_ver = int(meta.get("max_version", cur_ver))
    if cur_ver >= max_ver:
        raise HTTPException(status_code=400, detail="Nothing to redo.")
    return _switch_version(doc_id, user["id"], cur_ver + 1, "redo")


@app.post("/api/reset/{doc_id}")
def reset_document(doc_id: str, user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    d_dir = _doc_dir(doc_id)
    ext = meta["ext"]
    orig_file = d_dir / f"original{ext}"
    current_file = d_dir / f"current{ext}"
    next_ver = int(meta.get("version", 0)) + 1
    out_file = d_dir / f"v{next_ver}{ext}"
    shutil.copyfile(orig_file, out_file)
    shutil.copyfile(orig_file, current_file)
    old_max = int(meta.get("max_version", next_ver - 1))
    for stale_v in range(next_ver + 1, old_max + 1):
        (d_dir / f"v{stale_v}{ext}").unlink(missing_ok=True)
    meta["version"] = next_ver
    meta["max_version"] = next_ver
    meta["history"].append({"version": next_ver, "instruction": "Reset to original", "planner": "System", "changes": []})
    _save_meta(doc_id, meta)
    preview = _build_preview(doc_id, current_file, meta["doc_type"], version=next_ver)
    upsert_document_record(
        doc_id=doc_id,
        file_name=meta["file_name"],
        doc_type=meta["doc_type"],
        version=next_ver,
        max_version=next_ver,
        owner_id=user["id"],
        thumbnail_url=(preview.get("image_urls") or [None])[0],
    )
    record_activity(user["id"], "reset", "Reset to original", doc_id=doc_id, file_name=meta["file_name"], version=next_ver)
    return {
        "doc_id": doc_id,
        "file_name": meta["file_name"],
        "doc_type": meta["doc_type"],
        "version": next_ver,
        "max_version": next_ver,
        "can_undo": True,
        "can_redo": False,
        "preview": preview,
        "download_url": f"/api/download/{doc_id}?v={next_ver}",
    }


@app.get("/api/download/{doc_id}")
def download_document(
    doc_id: str,
    original: bool = False,
    user: dict[str, Any] = Depends(require_current_user),
):
    meta = _load_owned_meta(doc_id, user["id"])
    d_dir = _doc_dir(doc_id)
    ext = meta["ext"]
    target_file = d_dir / (f"original{ext}" if original else f"current{ext}")
    if not target_file.exists():
        raise HTTPException(status_code=404, detail="File not found.")
    stem = Path(meta["file_name"]).stem
    dl_name = f"{stem}{'_original' if original else '_edited'}{ext}"
    record_activity(user["id"], "download", f"Downloaded {dl_name}", doc_id=doc_id, file_name=meta["file_name"])
    return FileResponse(path=str(target_file), filename=dl_name)


# --- Protected Vault, Activity, and Utility Endpoints ---

@app.get("/api/documents")
def api_list_documents(user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    docs = list_documents_for_user(user["id"])
    return {"documents": docs}


@app.get("/api/activity")
def api_user_activity(user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    return {
        "stats": get_user_stats(user["id"]),
        "activity": list_user_activity(user["id"]),
    }


@app.delete("/api/documents/{doc_id}")
def api_delete_document(doc_id: str, user: dict[str, Any] = Depends(require_current_user)) -> dict[str, str]:
    meta = _load_owned_meta(doc_id, user["id"])
    d_dir = _doc_dir(doc_id)
    if d_dir.exists():
        shutil.rmtree(d_dir, ignore_errors=True)
    delete_document_record(doc_id)
    record_activity(user["id"], "delete", f"Deleted {meta['file_name']}", doc_id=doc_id, file_name=meta["file_name"])
    return {"deleted": doc_id}


@app.post("/api/documents/{doc_id}/duplicate")
def api_duplicate_document(
    doc_id: str,
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    src = _doc_dir(doc_id) / f"current{meta['ext']}"
    if not src.exists():
        raise HTTPException(status_code=404, detail="Source document not found.")
    stem = Path(meta["file_name"]).stem
    return _register_document(src, f"{stem}_copy{meta['ext']}", meta["doc_type"], owner_id=user["id"])


@app.post("/api/tools/merge")
def tool_merge_pdfs(
    files: list[UploadFile] = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    if len(files) < 2:
        raise HTTPException(status_code=400, detail="Please upload at least 2 PDF files to merge.")
    job_id = uuid.uuid4().hex[:12]
    job_dir = STORAGE_DIR / f"tool_{job_id}"
    job_dir.mkdir(parents=True, exist_ok=True)
    in_paths: list[Path] = []
    for idx, uf in enumerate(files):
        p = job_dir / f"in_{idx}.pdf"
        _save_upload_limited(uf, p)
        in_paths.append(p)
    out_path = job_dir / "merged.pdf"
    with _PDF_ENGINE_LOCK:
        stats = merge_pdfs(in_paths, out_path)
    reg = _register_document(out_path, "Merged_Document.pdf", "pdf", owner_id=user["id"])
    return {**stats, **reg}


@app.post("/api/tools/split")
def tool_split_pdf(
    file: UploadFile = File(...),
    ranges: str = Form(default=""),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    job_id = uuid.uuid4().hex[:12]
    job_dir = STORAGE_DIR / f"tool_{job_id}"
    job_dir.mkdir(parents=True, exist_ok=True)
    in_path = job_dir / "input.pdf"
    _save_upload_limited(file, in_path)
    is_range = bool(ranges.strip())
    out_name = "Split_Pages.pdf" if is_range else "Split_Pages.zip"
    out_path = job_dir / out_name
    with _PDF_ENGINE_LOCK:
        stats = split_pdf(in_path, out_path, ranges=ranges)
    if is_range:
        reg = _register_document(out_path, out_name, "pdf", owner_id=user["id"])
        return {**stats, **reg}
    record_activity(user["id"], "split", f"Split PDF into {stats['extracted_pages']} pages")
    return {
        **stats,
        "file_name": out_name,
        "download_url": f"/api/tool-download/tool_{job_id}/{out_name}",
    }


@app.get("/api/tool-download/{job_folder}/{filename}")
def download_tool_artifact(
    job_folder: str,
    filename: str,
    user: dict[str, Any] = Depends(require_current_user),
):
    safe_folder = Path(job_folder).name
    safe_file = Path(filename).name
    target = STORAGE_DIR / safe_folder / safe_file
    if not target.exists():
        raise HTTPException(status_code=404, detail="Generated file not found.")
    return FileResponse(path=str(target), filename=safe_file)


@app.post("/api/tools/compare")
def tool_compare_pdfs(
    file_a: UploadFile = File(...),
    file_b: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    job_id = uuid.uuid4().hex[:12]
    job_dir = STORAGE_DIR / f"tool_{job_id}"
    job_dir.mkdir(parents=True, exist_ok=True)
    path_a = job_dir / "a.pdf"
    path_b = job_dir / "b.pdf"
    _save_upload_limited(file_a, path_a)
    _save_upload_limited(file_b, path_b)
    with _PDF_ENGINE_LOCK:
        result = compare_pdfs(path_a, path_b)
    record_activity(
        user["id"],
        "compare",
        f"Compared {file_a.filename or 'A.pdf'} vs {file_b.filename or 'B.pdf'}",
        file_name=file_a.filename or "compare.pdf",
    )
    return result


@app.post("/api/tools/compress")
def tool_compress_pdf(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    job_id = uuid.uuid4().hex[:12]
    job_dir = STORAGE_DIR / f"tool_{job_id}"
    job_dir.mkdir(parents=True, exist_ok=True)
    in_path = job_dir / "input.pdf"
    _save_upload_limited(file, in_path)
    out_path = job_dir / "compressed.pdf"
    with _PDF_ENGINE_LOCK:
        stats = compress_pdf(in_path, out_path)
    reg = _register_document(out_path, f"Compressed_{file.filename or 'Document.pdf'}", "pdf", owner_id=user["id"])
    return {**stats, **reg}


@app.post("/api/tools/pdf-to-word")
def tool_pdf_to_word(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    job_id = uuid.uuid4().hex[:12]
    job_dir = STORAGE_DIR / f"tool_{job_id}"
    job_dir.mkdir(parents=True, exist_ok=True)
    in_path = job_dir / "input.pdf"
    _save_upload_limited(file, in_path)
    stem = Path(file.filename or "Document").stem
    out_path = job_dir / f"{stem}.docx"
    with _PDF_ENGINE_LOCK:
        stats = pdf_to_word(in_path, out_path)
    reg = _register_document(out_path, f"{stem}.docx", "docx", owner_id=user["id"])
    return {**stats, **reg}


@app.post("/api/tools/word-to-pdf")
def tool_word_to_pdf(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    job_id = uuid.uuid4().hex[:12]
    job_dir = STORAGE_DIR / f"tool_{job_id}"
    job_dir.mkdir(parents=True, exist_ok=True)
    in_path = job_dir / "input.docx"
    _save_upload_limited(file, in_path)
    stem = Path(file.filename or "Document").stem
    out_path = job_dir / f"{stem}.pdf"
    with _PDF_ENGINE_LOCK:
        stats = word_to_pdf(in_path, out_path)
    reg = _register_document(out_path, f"{stem}.pdf", "pdf", owner_id=user["id"])
    return {**stats, **reg}


# --- Protected Advanced Studio Endpoints (Page Organizer, Signatures, Multi-Export, Templates) ---

def _commit_new_version(
    doc_id: str,
    user_id: str,
    meta: dict[str, Any],
    out_file: Path,
    instruction_label: str,
    planner: str,
    action_key: str,
) -> dict[str, Any]:
    d_dir = _doc_dir(doc_id)
    ext = meta["ext"]
    current_file = d_dir / f"current{ext}"
    next_ver = int(meta.get("version", 0)) + 1
    old_max = int(meta.get("max_version", next_ver - 1))
    for stale_v in range(next_ver + 1, old_max + 1):
        (d_dir / f"v{stale_v}{ext}").unlink(missing_ok=True)
    shutil.copyfile(out_file, current_file)
    meta["version"] = next_ver
    meta["max_version"] = next_ver
    meta["history"].append({"version": next_ver, "instruction": instruction_label, "planner": planner, "changes": []})
    _save_meta(doc_id, meta)
    preview = _build_preview(doc_id, current_file, meta["doc_type"], version=next_ver)
    upsert_document_record(
        doc_id=doc_id,
        file_name=meta["file_name"],
        doc_type=meta["doc_type"],
        version=next_ver,
        max_version=next_ver,
        owner_id=user_id,
        thumbnail_url=(preview.get("image_urls") or [None])[0],
    )
    record_activity(user_id, action_key, instruction_label, doc_id=doc_id, file_name=meta["file_name"], version=next_ver)
    return {
        "doc_id": doc_id,
        "file_name": meta["file_name"],
        "doc_type": meta["doc_type"],
        "version": next_ver,
        "max_version": next_ver,
        "can_undo": True,
        "can_redo": False,
        "preview": preview,
        "download_url": f"/api/download/{doc_id}?v={next_ver}",
    }


@app.post("/api/pdf/{doc_id}/organize")
def api_organize_pdf(
    doc_id: str,
    req: OrganizePagesRequest,
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    if meta["doc_type"] != "pdf":
        raise HTTPException(status_code=400, detail="Page organizer applies to PDF files.")
    d_dir = _doc_dir(doc_id)
    current_file = d_dir / f"current{meta['ext']}"
    next_ver = int(meta.get("version", 0)) + 1
    out_file = d_dir / f"v{next_ver}{meta['ext']}"
    try:
        with _PDF_ENGINE_LOCK:
            stats = organize_pdf_pages(current_file, out_file, page_order=req.page_order, rotations=req.rotations)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    res = _commit_new_version(doc_id, user["id"], meta, out_file, "Organized PDF pages", "Page Organizer", "organize")
    return {**res, **stats}


@app.post("/api/pdf/{doc_id}/stamp-image")
def api_stamp_image(
    doc_id: str,
    image: UploadFile = File(...),
    page: int = Form(default=1),
    x_pct: float = Form(default=0.65),
    y_pct: float = Form(default=0.76),
    width_pct: float = Form(default=0.22),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    if meta["doc_type"] != "pdf":
        raise HTTPException(status_code=400, detail="Signature/stamp placement applies to PDF files.")
    d_dir = _doc_dir(doc_id)
    current_file = d_dir / f"current{meta['ext']}"
    next_ver = int(meta.get("version", 0)) + 1
    out_file = d_dir / f"v{next_ver}{meta['ext']}"

    tmp_img = d_dir / f"_stamp_{uuid.uuid4().hex}.png"
    _save_upload_limited(image, tmp_img, max_bytes=15 * 1024 * 1024)
    try:
        with _PDF_ENGINE_LOCK:
            info = stamp_image_on_pdf(
                current_file,
                out_file,
                tmp_img,
                page_num=page,
                x_pct=x_pct,
                y_pct=y_pct,
                width_pct=width_pct,
            )
    finally:
        tmp_img.unlink(missing_ok=True)

    res = _commit_new_version(
        doc_id, user["id"], meta, out_file, f"Placed signature/image on page {info['page']}", "Signature Stamp", "stamp"
    )
    return {**res, **info}


@app.post("/api/pdf/{doc_id}/replace-image")
def api_replace_embedded_image(
    doc_id: str,
    xref: int = Form(...),
    page: int = Form(default=1),
    image: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    if meta["doc_type"] != "pdf":
        raise HTTPException(status_code=400, detail="Embedded image replacement applies to PDF files.")
    d_dir = _doc_dir(doc_id)
    current_file = d_dir / f"current{meta['ext']}"
    next_ver = int(meta.get("version", 0)) + 1
    out_file = d_dir / f"v{next_ver}{meta['ext']}"

    ext_img = Path(image.filename or "replacement.png").suffix.lower() or ".png"
    tmp_img = d_dir / f"_repl_{uuid.uuid4().hex}{ext_img}"
    _save_upload_limited(image, tmp_img, max_bytes=15 * 1024 * 1024)
    try:
        with _PDF_ENGINE_LOCK:
            info = replace_embedded_image_in_pdf(
                current_file,
                out_file,
                xref=xref,
                new_image_path=tmp_img,
                page_num=page,
            )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    finally:
        tmp_img.unlink(missing_ok=True)

    res = _commit_new_version(
        doc_id,
        user["id"],
        meta,
        out_file,
        f"Replaced embedded image #{xref} on page {info['page']}",
        "Embedded Image Replacer",
        "replace_image",
    )
    return {**res, **info}


@app.get("/api/export/{doc_id}")
def api_export_document(
    doc_id: str,
    format: str = "original",
    user: dict[str, Any] = Depends(require_current_user),
):
    meta = _load_owned_meta(doc_id, user["id"])
    d_dir = _doc_dir(doc_id)
    ext = meta["ext"]
    doc_type = meta["doc_type"]
    current_file = d_dir / f"current{ext}"
    stem = Path(meta["file_name"]).stem
    fmt = format.lower().strip()

    if fmt in ("original", doc_type):
        return FileResponse(path=str(current_file), filename=f"{stem}_edited{ext}")

    export_dir = d_dir / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)

    if doc_type == "pdf" and fmt in ("png", "images", "zip"):
        out_zip = export_dir / f"{stem}_pages.zip"
        export_pdf_as_images_zip(current_file, out_zip)
        record_activity(user["id"], "export", f"Exported {stem} as PNG ZIP", doc_id=doc_id, file_name=meta["file_name"])
        return FileResponse(path=str(out_zip), filename=f"{stem}_pages.zip")

    if doc_type == "pdf" and fmt == "docx":
        out_docx = export_dir / f"{stem}.docx"
        pdf_to_word(current_file, out_docx)
        record_activity(user["id"], "export", f"Exported {stem} as Word", doc_id=doc_id, file_name=meta["file_name"])
        return FileResponse(path=str(out_docx), filename=f"{stem}.docx")

    if doc_type == "docx" and fmt == "pdf":
        out_pdf = export_dir / f"{stem}.pdf"
        word_to_pdf(current_file, out_pdf)
        record_activity(user["id"], "export", f"Exported {stem} as PDF", doc_id=doc_id, file_name=meta["file_name"])
        return FileResponse(path=str(out_pdf), filename=f"{stem}.pdf")

    raise HTTPException(status_code=400, detail=f"Export from {doc_type} to '{fmt}' is not supported.")


@app.post("/api/templates/{doc_id}/detect")
def api_detect_template_placeholders(
    doc_id: str,
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    meta = _load_owned_meta(doc_id, user["id"])
    current_file = _doc_dir(doc_id) / f"current{meta['ext']}"
    placeholders = detect_placeholders(current_file, meta["doc_type"])
    return {"doc_id": doc_id, "placeholders": placeholders}


@app.post("/api/templates")
def api_save_template(
    req: TemplateCreateRequest,
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    meta = _load_owned_meta(req.doc_id, user["id"])
    current_file = _doc_dir(req.doc_id) / f"current{meta['ext']}"
    placeholders = req.placeholders if req.placeholders is not None else detect_placeholders(current_file, meta["doc_type"])
    return save_template_record(
        name=req.name,
        doc_id=req.doc_id,
        placeholders=placeholders,
        owner_id=user["id"],
    )


@app.get("/api/templates")
def api_list_templates(user: dict[str, Any] = Depends(require_current_user)) -> dict[str, Any]:
    return {"templates": list_template_records(user["id"])}


@app.post("/api/templates/{template_id}/generate")
def api_generate_bulk(
    template_id: str,
    req: TemplateGenerateRequest,
    user: dict[str, Any] = Depends(require_current_user),
) -> dict[str, Any]:
    tpl = get_template_record(template_id)
    if not tpl or tpl.get("owner_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Template not found.")
    if not req.rows:
        raise HTTPException(status_code=400, detail="Provide at least 1 row of values.")
    meta = _load_owned_meta(tpl["doc_id"], user["id"])
    tpl_file = _doc_dir(tpl["doc_id"]) / f"current{meta['ext']}"
    job_id = uuid.uuid4().hex[:10]
    out_dir = STORAGE_DIR / f"bulk_{job_id}"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_zip = out_dir / "Generated_Documents.zip"
    names = generate_from_template(tpl_file, meta["doc_type"], req.rows, out_zip)
    record_activity(user["id"], "bulk_generate", f"Generated {len(names)} files from template '{tpl['name']}'")
    return {
        "generated": len(names),
        "files": names,
        "download_url": f"/api/tool-download/bulk_{job_id}/Generated_Documents.zip",
    }


# --- Owner / Admin User Directory & Telemetry Endpoints ---


@app.get("/api/admin/users")
def api_admin_users(admin: dict[str, Any] = Depends(require_admin_user)) -> dict[str, Any]:
    return admin_list_users_overview()


@app.get("/api/admin/users/{target_user_id}")
def api_admin_user_detail(
    target_user_id: str,
    admin: dict[str, Any] = Depends(require_admin_user),
) -> dict[str, Any]:
    try:
        return admin_get_user_detail(target_user_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.post("/api/admin/users")
def api_admin_create_user(
    req: AdminCreateUserRequest,
    admin: dict[str, Any] = Depends(require_admin_user),
) -> dict[str, Any]:
    try:
        user_rec = admin_create_manual_user(
            name=req.name,
            email=req.email,
            password=req.password,
            role=req.role,
            created_by=admin["email"],
        )
        return {"user": user_rec}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.patch("/api/admin/users/{target_user_id}/role")
def api_admin_update_role(
    target_user_id: str,
    req: AdminRoleUpdateRequest,
    admin: dict[str, Any] = Depends(require_admin_user),
) -> dict[str, Any]:
    try:
        user_rec = admin_set_user_role(target_user_id, req.role)
        return {"user": user_rec}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/admin/export-csv")
def api_admin_export_csv(admin: dict[str, Any] = Depends(require_admin_user)):
    overview = admin_list_users_overview()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "User ID",
            "Name",
            "Email",
            "Auth Provider",
            "Gmail User",
            "Role",
            "Login Count",
            "Documents",
            "Edits",
            "Templates",
            "Features Used",
            "Last Action",
        ]
    )
    for u in overview["users"]:
        tools_str = "; ".join(f"{t['action']}({t['count']})" for t in u.get("tools_used", []))
        writer.writerow(
            [
                u["id"],
                u["name"],
                u["email"],
                u["provider"],
                "Yes" if u.get("is_gmail") else "No",
                u.get("role", "user"),
                u.get("login_count", 0),
                u.get("doc_count", 0),
                u.get("edit_count", 0),
                u.get("template_count", 0),
                tools_str,
                u.get("last_action", ""),
            ]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="docmodify_registered_users.csv"'},
    )

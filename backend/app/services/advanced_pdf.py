from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path
from typing import Any

import pymupdf as fitz
from PIL import Image

from app.models import AppliedChange, EditOperation
from app.services.docx_editor import apply_docx_operations, extract_docx_structure
from app.services.pdf_editor import apply_pdf_operations, extract_pdf_structure


def organize_pdf_pages(
    input_path: Path,
    output_path: Path,
    page_order: list[int] | None = None,
    rotations: dict[int, int] | None = None,
) -> dict[str, int]:
    """Reorder, keep/delete, and rotate PDF pages cleanly without rasterizing."""
    src = fitz.open(str(input_path))
    total = len(src)
    order = page_order if page_order else list(range(1, total + 1))

    out = fitz.open()
    for p_num in order:
        if 1 <= p_num <= total:
            out.insert_pdf(src, from_page=p_num - 1, to_page=p_num - 1)
            if rotations and p_num in rotations:
                deg = int(rotations[p_num]) % 360
                if deg:
                    new_page = out[-1]
                    new_page.set_rotation((new_page.rotation + deg) % 360)

    if len(out) == 0:
        out.close()
        src.close()
        raise ValueError("Cannot delete every page from a PDF.")

    out.save(str(output_path), garbage=3, deflate=True)
    new_count = len(out)
    out.close()
    src.close()
    return {"original_pages": total, "new_pages": new_count}


def stamp_image_on_pdf(
    input_path: Path,
    output_path: Path,
    image_path: Path,
    page_num: int = 1,
    x_pct: float = 0.65,
    y_pct: float = 0.78,
    width_pct: float = 0.22,
) -> dict[str, Any]:
    """Place a transparent PNG signature, stamp, or logo onto a PDF page cleanly."""
    doc = fitz.open(str(input_path))
    idx = max(0, min(len(doc) - 1, page_num - 1))
    page = doc[idx]

    with Image.open(str(image_path)) as im:
        iw, ih = im.size
    aspect = (ih / iw) if iw > 0 else 0.4

    pw, ph = page.rect.width, page.rect.height
    w = max(24.0, pw * max(0.05, min(0.9, width_pct)))
    h = w * aspect
    x0 = max(0.0, min(pw - w, pw * x_pct))
    y0 = max(0.0, min(ph - h, ph * y_pct))
    rect = fitz.Rect(x0, y0, x0 + w, y0 + h)

    page.insert_image(rect, filename=str(image_path), keep_proportion=True, overlay=True)
    doc.save(str(output_path), garbage=3, deflate=True)
    doc.close()
    return {"page": idx + 1, "rect": [round(rect.x0, 1), round(rect.y0, 1), round(rect.x1, 1), round(rect.y1, 1)]}


def replace_embedded_image_in_pdf(
    input_path: Path,
    output_path: Path,
    xref: int,
    new_image_path: Path,
    page_num: int = 1,
) -> dict[str, Any]:
    """Replace an embedded raster image (identified by xref) inside a PDF cleanly without disturbing vector text."""
    norm_path = new_image_path
    temp_png: Path | None = None
    with Image.open(str(new_image_path)) as im:
        ext = (new_image_path.suffix or "").lower()
        if ext not in (".png", ".jpg", ".jpeg"):
            norm_img = im.convert("RGBA" if "A" in im.getbands() else "RGB")
            temp_png = new_image_path.with_suffix(".norm.png")
            norm_img.save(str(temp_png))
            norm_path = temp_png

    doc = fitz.open(str(input_path))
    target_page = None
    try:
        # Check preferred page first, then scan all pages
        indices = list(range(len(doc)))
        pref = max(0, min(len(doc) - 1, page_num - 1))
        if pref in indices:
            indices.remove(pref)
            indices.insert(0, pref)

        for idx in indices:
            pg = doc[idx]
            for info in pg.get_image_info(xrefs=True):
                if int(info.get("xref", 0)) == int(xref):
                    pg.clean_contents()
                    pg.replace_image(int(xref), filename=str(norm_path))
                    pg.clean_contents()
                    target_page = idx + 1
                    break
            if target_page is not None:
                break

        if target_page is None:
            raise ValueError(f"Embedded image xref={xref} was not found in this PDF.")

        doc.save(str(output_path), garbage=4, deflate=True)
    finally:
        doc.close()
        if temp_png is not None:
            temp_png.unlink(missing_ok=True)

    return {"replaced_xref": int(xref), "page": target_page}


def export_pdf_as_images_zip(pdf_path: Path, out_zip: Path, dpi: int = 180) -> int:
    doc = fitz.open(str(pdf_path))
    count = len(doc)
    with zipfile.ZipFile(str(out_zip), "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, page in enumerate(doc):
            pix = page.get_pixmap(dpi=dpi, alpha=False)
            zf.writestr(f"page_{idx + 1}.png", pix.tobytes("png"))
    doc.close()
    return count


PLACEHOLDER_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_.\- ]+?)\s*\}\}")


def detect_placeholders(file_path: Path, doc_type: str) -> list[str]:
    """Find {{variable}} placeholders in a PDF or Word document."""
    if doc_type == "pdf":
        st = extract_pdf_structure(file_path)
        text = "\n".join(p["text"] for p in st.get("pages", []))
    elif doc_type == "docx":
        st = extract_docx_structure(file_path)
        text = st.get("text", "")
    else:
        return []

    found: list[str] = []
    for m in PLACEHOLDER_RE.finditer(text):
        key = m.group(1).strip()
        if key not in found:
            found.append(key)
    return found


def generate_from_template(
    template_path: Path,
    doc_type: str,
    rows: list[dict[str, str]],
    out_zip: Path,
) -> list[str]:
    """Generate personalized PDF/DOCX files for each data row into a ZIP archive."""
    ext = template_path.suffix.lower()
    generated_names: list[str] = []
    tmp_dir = out_zip.parent / "_gen_tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)

    # Extract raw text to match exact {{ key }} spacing inside document
    if doc_type == "pdf":
        st = extract_pdf_structure(template_path)
        raw_text = "\n".join(p["text"] for p in st.get("pages", []))
    else:
        st = extract_docx_structure(template_path)
        raw_text = st.get("text", "")

    token_map: dict[str, list[str]] = {}
    for m in PLACEHOLDER_RE.finditer(raw_text):
        k = m.group(1).strip()
        token_map.setdefault(k, [])
        if m.group(0) not in token_map[k]:
            token_map[k].append(m.group(0))

    with zipfile.ZipFile(str(out_zip), "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, row in enumerate(rows, start=1):
            ops: list[EditOperation] = []
            for key, val in row.items():
                exact_tokens = token_map.get(key) or [f"{{{{{key}}}}}", f"{{{{ {key} }}}}"]
                for tok in exact_tokens:
                    ops.append(EditOperation(op="replace", target=tok, replacement=str(val), occurrence="all"))

            out_file = tmp_dir / f"document_{idx}{ext}"
            if doc_type == "pdf":
                apply_pdf_operations(template_path, out_file, ops)
            elif doc_type == "docx":
                apply_docx_operations(template_path, out_file, ops)
            else:
                raise ValueError("Templates currently support PDF and Word (.docx) files.")

            label_hint = next((str(v) for v in row.values() if str(v).strip()), f"item_{idx}")
            safe_hint = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in label_hint)[:30]
            arc_name = f"{idx:02d}_{safe_hint}{ext}"
            zf.write(str(out_file), arcname=arc_name)
            generated_names.append(arc_name)
            out_file.unlink(missing_ok=True)

    return generated_names

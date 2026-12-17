from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pymupdf as fitz  # PyMuPDF
from docx import Document
from pdf2docx import Converter
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def merge_pdfs(input_paths: list[Path], output_path: Path) -> dict[str, int]:
    merged = fitz.open()
    total_pages = 0
    for p in input_paths:
        src = fitz.open(str(p))
        total_pages += len(src)
        merged.insert_pdf(src)
        src.close()
    merged.save(str(output_path), garbage=3, deflate=True)
    merged.close()
    return {"files_merged": len(input_paths), "total_pages": total_pages}


def _parse_page_ranges(ranges_str: str, max_pages: int) -> list[int]:
    """Parse '1-3, 5' into 0-based page indices."""
    indices: list[int] = []
    if not ranges_str.strip():
        return list(range(max_pages))
    for part in ranges_str.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            start = max(1, int(a.strip()))
            end = min(max_pages, int(b.strip()))
            for p in range(start, end + 1):
                if (p - 1) not in indices:
                    indices.append(p - 1)
        else:
            p = int(part)
            if 1 <= p <= max_pages and (p - 1) not in indices:
                indices.append(p - 1)
    return indices


def split_pdf(input_path: Path, output_path: Path, ranges: str = "") -> dict[str, int | str]:
    src = fitz.open(str(input_path))
    total = len(src)

    if ranges.strip():
        pages = _parse_page_ranges(ranges, total)
        out_doc = fitz.open()
        for idx in pages:
            out_doc.insert_pdf(src, from_page=idx, to_page=idx)
        out_doc.save(str(output_path), garbage=3, deflate=True)
        out_doc.close()
        src.close()
        return {"mode": "range_pdf", "extracted_pages": len(pages), "total_pages": total}

    # Split into individual single-page PDFs inside a ZIP archive
    with zipfile.ZipFile(str(output_path), "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx in range(total):
            single = fitz.open()
            single.insert_pdf(src, from_page=idx, to_page=idx)
            buf = io.BytesIO()
            single.save(buf, garbage=3, deflate=True)
            single.close()
            zf.writestr(f"page_{idx + 1}.pdf", buf.getvalue())
    src.close()
    return {"mode": "all_pages_zip", "extracted_pages": total, "total_pages": total}


def compress_pdf(input_path: Path, output_path: Path) -> dict[str, int | float]:
    orig_size = input_path.stat().st_size
    doc = fitz.open(str(input_path))
    # Scrub unused objects, compress streams, and deduplicate fonts/images
    doc.save(str(output_path), garbage=4, deflate=True, clean=True)
    doc.close()
    new_size = output_path.stat().st_size
    saved_pct = round(max(0.0, (1 - new_size / orig_size) * 100), 1) if orig_size else 0.0
    return {"original_bytes": orig_size, "compressed_bytes": new_size, "saved_percent": saved_pct}


def pdf_to_word(input_path: Path, output_path: Path) -> dict[str, int]:
    cv = Converter(str(input_path))
    cv.convert(str(output_path), start=0, end=None)
    cv.close()
    doc = Document(str(output_path))
    return {"paragraphs": len(doc.paragraphs), "tables": len(doc.tables)}


def word_to_pdf(input_path: Path, output_path: Path) -> dict[str, int]:
    """Convert .docx to styled PDF preserving font sizes, bold/italic, colors, and tables."""
    doc = Document(str(input_path))
    pdf = SimpleDocTemplate(
        str(output_path),
        pagesize=LETTER,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54,
    )
    styles = getSampleStyleSheet()
    story = []

    def esc(text: str) -> str:
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    def build_rich_html(p) -> str:
        chunks = []
        for r in p.runs:
            txt = esc(r.text or "")
            if not txt:
                continue
            font = r.font
            attrs = []
            if font.size:
                attrs.append(f'size="{font.size.pt:.1f}"')
            if font.color and font.color.rgb:
                attrs.append(f'color="#{font.color.rgb}"')
            open_tag = f"<font {' '.join(attrs)}>" if attrs else ""
            close_tag = "</font>" if attrs else ""
            if r.bold:
                txt = f"<b>{txt}</b>"
            if r.italic:
                txt = f"<i>{txt}</i>"
            if r.underline:
                txt = f"<u>{txt}</u>"
            chunks.append(f"{open_tag}{txt}{close_tag}")
        return "".join(chunks) or "&nbsp;"

    body_para_map = {p._p: p for p in doc.paragraphs}
    body_tbl_map = {t._tbl: t for t in doc.tables}
    align_map = {0: 0, 1: 1, 2: 2, 3: 4}

    for idx, child in enumerate(doc.element.body):
        if child in body_para_map:
            p = body_para_map[child]
            align_val = align_map.get(p.alignment, 0) if p.alignment is not None else 0
            style = ParagraphStyle(
                f"P_{idx}",
                parent=styles["Normal"],
                fontSize=11,
                leading=15,
                alignment=align_val,
                spaceAfter=6,
            )
            story.append(Paragraph(build_rich_html(p), style))
        elif child in body_tbl_map:
            tbl = body_tbl_map[child]
            data = []
            for row in tbl.rows:
                row_vals = []
                for cell in row.cells:
                    cell_html = "<br/>".join(build_rich_html(cp) for cp in cell.paragraphs)
                    row_vals.append(Paragraph(cell_html, styles["Normal"]))
                data.append(row_vals)
            if data:
                t = Table(data, hAlign="LEFT")
                t.setStyle(
                    TableStyle(
                        [
                            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                            ("VALIGN", (0, 0), (-1, -1), "TOP"),
                            ("TOPPADDING", (0, 0), (-1, -1), 6),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                            ("LEFTPADDING", (0, 0), (-1, -1), 8),
                            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                        ]
                    )
                )
                story.append(t)
                story.append(Spacer(1, 10))

    if not story:
        story.append(Paragraph(" ", styles["Normal"]))
    pdf.build(story)
    rendered = fitz.open(str(output_path))
    page_count = len(rendered)
    rendered.close()
    return {"pages": page_count}


def audit_pdf_integrity(pdf_path: str | Path) -> dict[str, Any]:
    """Run structural integrity signals: EOF markers, metadata dates, and font subset consistency."""
    import re

    p = Path(pdf_path)
    raw_bytes = p.read_bytes()
    eof_count = raw_bytes.count(b"%%EOF")

    doc = fitz.open(str(p))
    try:
        meta = dict(doc.metadata or {})
        fonts_seen: list[str] = []
        subset_count = 0
        non_subset_embedded_count = 0
        for page in doc:
            for finfo in page.get_fonts(full=True):
                fname = finfo[3] or ""
                ftype = finfo[2] or ""
                if fname and fname not in fonts_seen:
                    fonts_seen.append(fname)
                    if re.match(r"^[A-Z]{6}\+", fname):
                        subset_count += 1
                    elif ftype != "Type1":
                        non_subset_embedded_count += 1
    finally:
        doc.close()

    cdate = (meta.get("creationDate") or "").strip()
    mdate = (meta.get("modDate") or "").strip()
    date_mismatch = bool(cdate and mdate and cdate != mdate)
    mixed_subsets = subset_count > 0 and non_subset_embedded_count > 0

    flags: list[str] = []
    if eof_count > 1:
        flags.append(f"Multiple EOF markers detected ({eof_count}), indicating incremental saves.")
    if mixed_subsets:
        flags.append("Subset and non-subset embedded fonts are mixed in the document.")
    if date_mismatch:
        flags.append("Modification date differs from creation date.")

    return {
        "status": "Suspicious" if flags else "No signs of editing found",
        "eof_count": eof_count,
        "date_mismatch": date_mismatch,
        "mixed_subsets": mixed_subsets,
        "fonts": fonts_seen,
        "producer": meta.get("producer") or "",
        "creator": meta.get("creator") or "",
        "flags": flags,
    }


def compare_pdfs(pdf_a_path: str | Path, pdf_b_path: str | Path) -> dict[str, Any]:
    """Compare two PDFs, returning similarity percentage and line-level differences."""
    import difflib

    doc_a = fitz.open(str(pdf_a_path))
    doc_b = fitz.open(str(pdf_b_path))
    try:
        pages_a = [p.get_text("text") for p in doc_a]
        pages_b = [p.get_text("text") for p in doc_b]
    finally:
        doc_a.close()
        doc_b.close()

    text_a = "\n".join(pages_a)
    text_b = "\n".join(pages_b)

    matcher = difflib.SequenceMatcher(None, text_a, text_b)
    similarity_percent = round(matcher.ratio() * 100.0, 2)

    lines_a = [ln.strip() for ln in text_a.splitlines() if ln.strip()]
    lines_b = [ln.strip() for ln in text_b.splitlines() if ln.strip()]

    diff_lines: list[dict[str, str]] = []
    added_count = 0
    removed_count = 0
    for tag in difflib.ndiff(lines_a, lines_b):
        if tag.startswith("+ "):
            added_count += 1
            diff_lines.append({"type": "added", "text": tag[2:]})
        elif tag.startswith("- "):
            removed_count += 1
            diff_lines.append({"type": "removed", "text": tag[2:]})

    return {
        "page_count_a": len(pages_a),
        "page_count_b": len(pages_b),
        "similarity_percent": similarity_percent,
        "added_count": added_count,
        "removed_count": removed_count,
        "diff_lines": diff_lines[:200],
        "audit_a": audit_pdf_integrity(pdf_a_path),
        "audit_b": audit_pdf_integrity(pdf_b_path),
        "summary": (
            f"Similarity: {similarity_percent}% | "
            f"{added_count} added line(s), {removed_count} removed line(s) "
            f"across {len(pages_a)} vs {len(pages_b)} page(s)."
        ),
    }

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


def _format_pdf_date(raw: str) -> str:
    """Convert PDF date string like D:20261217072832+05'30' into readable timestamp."""
    import re

    s = (raw or "").strip()
    if not s:
        return "Not set"
    m = re.match(
        r"^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([+\-Z].*)?$",
        s,
    )
    if not m:
        return s
    y, mo, da, hh, mm, ss, tz = m.groups()
    date_part = f"{y}-{mo or '01'}-{da or '01'}"
    time_part = f"{hh or '00'}:{mm or '00'}:{ss or '00'}"
    tz_clean = (tz or "").replace("'", ":").rstrip(":")
    return f"{date_part} {time_part}{(' ' + tz_clean) if tz_clean else ''}"


def audit_pdf_integrity(pdf_path: str | Path) -> dict[str, Any]:
    """Run structural integrity signals: EOF markers, metadata dates, font inventory, and span styles."""
    import re

    p = Path(pdf_path)
    raw_bytes = p.read_bytes()
    eof_count = raw_bytes.count(b"%%EOF")
    file_size_bytes = len(raw_bytes)

    doc = fitz.open(str(p))
    try:
        meta = dict(doc.metadata or {})
        page_count = len(doc)
        fonts_seen: list[str] = []
        font_details_map: dict[str, dict[str, Any]] = {}
        styles_seen: list[str] = []
        subset_count = 0
        non_subset_embedded_count = 0
        for pg_idx, page in enumerate(doc):
            for finfo in page.get_fonts(full=True):
                fname = finfo[3] or ""
                ftype = finfo[2] or ""
                fenc = finfo[5] or ""
                is_sub = bool(re.match(r"^[A-Z]{6}\+", fname))
                clean_f = fname.split("+", 1)[1] if "+" in fname else fname
                if fname and fname not in fonts_seen:
                    fonts_seen.append(fname)
                    if is_sub:
                        subset_count += 1
                    elif ftype != "Type1":
                        non_subset_embedded_count += 1
                if fname:
                    if fname not in font_details_map:
                        font_details_map[fname] = {
                            "raw_name": fname,
                            "clean_name": clean_f,
                            "type": ftype,
                            "encoding": fenc,
                            "is_subset": is_sub,
                            "pages": [pg_idx + 1],
                        }
                    elif (pg_idx + 1) not in font_details_map[fname]["pages"]:
                        font_details_map[fname]["pages"].append(pg_idx + 1)

            td = page.get_text("dict")
            for blk in td.get("blocks", []):
                if blk.get("type") != 0:
                    continue
                for ln in blk.get("lines", []):
                    for sp in ln.get("spans", []):
                        st_txt = (sp.get("text") or "").strip()
                        if not st_txt:
                            continue
                        sp_font = (sp.get("font") or "Helvetica")
                        if "+" in sp_font:
                            sp_font = sp_font.split("+", 1)[1]
                        sp_size = round(float(sp.get("size", 11.0)), 1)
                        c_int = int(sp.get("color", 0))
                        c_hex = f"#{c_int:06X}"
                        badge = f"{sp_font} {sp_size}pt {c_hex}"
                        if badge not in styles_seen:
                            styles_seen.append(badge)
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
        "file_size_bytes": file_size_bytes,
        "page_count": page_count,
        "pdf_format": meta.get("format") or "PDF",
        "date_mismatch": date_mismatch,
        "mixed_subsets": mixed_subsets,
        "fonts": fonts_seen,
        "font_details": list(font_details_map.values()),
        "styles": styles_seen[:30],
        "producer": meta.get("producer") or "",
        "creator": meta.get("creator") or "",
        "creation_date": cdate,
        "mod_date": mdate,
        "creation_date_readable": _format_pdf_date(cdate),
        "mod_date_readable": _format_pdf_date(mdate),
        "flags": flags,
    }


def compare_pdfs(pdf_a_path: str | Path, pdf_b_path: str | Path) -> dict[str, Any]:
    """Compare two PDFs deeply across content, paired line changes, timestamps, metadata, fonts, and integrity."""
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

    # Per-page similarity + paired (before -> after) change extraction
    changed_pairs: list[dict[str, Any]] = []
    added_items: list[dict[str, Any]] = []
    removed_items: list[dict[str, Any]] = []
    page_breakdown: list[dict[str, Any]] = []

    max_pages = max(len(pages_a), len(pages_b))
    for p_idx in range(max_pages):
        txt_a_p = pages_a[p_idx] if p_idx < len(pages_a) else ""
        txt_b_p = pages_b[p_idx] if p_idx < len(pages_b) else ""
        p_sim = round(difflib.SequenceMatcher(None, txt_a_p, txt_b_p).ratio() * 100.0, 2)
        la = [ln.strip() for ln in txt_a_p.splitlines() if ln.strip()]
        lb = [ln.strip() for ln in txt_b_p.splitlines() if ln.strip()]
        sm = difflib.SequenceMatcher(None, la, lb)
        p_changes = 0
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == "equal":
                continue
            if tag == "replace":
                seg_a = la[i1:i2]
                seg_b = lb[j1:j2]
                pair_n = min(len(seg_a), len(seg_b))
                for k in range(pair_n):
                    changed_pairs.append({"page": p_idx + 1, "before": seg_a[k], "after": seg_b[k]})
                    p_changes += 1
                for extra_a in seg_a[pair_n:]:
                    removed_items.append({"page": p_idx + 1, "text": extra_a})
                    p_changes += 1
                for extra_b in seg_b[pair_n:]:
                    added_items.append({"page": p_idx + 1, "text": extra_b})
                    p_changes += 1
            elif tag == "delete":
                for ln in la[i1:i2]:
                    removed_items.append({"page": p_idx + 1, "text": ln})
                    p_changes += 1
            elif tag == "insert":
                for ln in lb[j1:j2]:
                    added_items.append({"page": p_idx + 1, "text": ln})
                    p_changes += 1

        page_breakdown.append(
            {
                "page": p_idx + 1,
                "similarity_percent": p_sim,
                "chars_a": len(txt_a_p),
                "chars_b": len(txt_b_p),
                "words_a": len(txt_a_p.split()),
                "words_b": len(txt_b_p.split()),
                "changed_count": p_changes,
            }
        )

    audit_a = audit_pdf_integrity(pdf_a_path)
    audit_b = audit_pdf_integrity(pdf_b_path)

    metadata_comparison = [
        {
            "field": "Producer",
            "file_a": audit_a["producer"] or "Not set",
            "file_b": audit_b["producer"] or "Not set",
            "changed": audit_a["producer"] != audit_b["producer"],
        },
        {
            "field": "Creator",
            "file_a": audit_a["creator"] or "Not set",
            "file_b": audit_b["creator"] or "Not set",
            "changed": audit_a["creator"] != audit_b["creator"],
        },
        {
            "field": "Creation Timestamp",
            "file_a": audit_a["creation_date_readable"],
            "file_b": audit_b["creation_date_readable"],
            "changed": audit_a["creation_date"] != audit_b["creation_date"],
        },
        {
            "field": "Modification Timestamp",
            "file_a": audit_a["mod_date_readable"],
            "file_b": audit_b["mod_date_readable"],
            "changed": audit_a["mod_date"] != audit_b["mod_date"],
        },
        {
            "field": "PDF Version",
            "file_a": audit_a["pdf_format"],
            "file_b": audit_b["pdf_format"],
            "changed": audit_a["pdf_format"] != audit_b["pdf_format"],
        },
        {
            "field": "Page Count",
            "file_a": str(len(pages_a)),
            "file_b": str(len(pages_b)),
            "changed": len(pages_a) != len(pages_b),
        },
        {
            "field": "File Size",
            "file_a": f"{round(audit_a['file_size_bytes'] / 1024, 1)} KB",
            "file_b": f"{round(audit_b['file_size_bytes'] / 1024, 1)} KB",
            "changed": audit_a["file_size_bytes"] != audit_b["file_size_bytes"],
        },
        {
            "field": "EOF Markers (Incremental Saves)",
            "file_a": str(audit_a["eof_count"]),
            "file_b": str(audit_b["eof_count"]),
            "changed": audit_a["eof_count"] != audit_b["eof_count"],
        },
        {
            "field": "Subset / Non-Subset Font Mix",
            "file_a": "Mixed" if audit_a["mixed_subsets"] else "Consistent",
            "file_b": "Mixed" if audit_b["mixed_subsets"] else "Consistent",
            "changed": audit_a["mixed_subsets"] != audit_b["mixed_subsets"],
        },
    ]

    clean_fonts_a = list(dict.fromkeys(f["clean_name"] for f in audit_a["font_details"]))
    clean_fonts_b = list(dict.fromkeys(f["clean_name"] for f in audit_b["font_details"]))
    set_fa = set(clean_fonts_a)
    set_fb = set(clean_fonts_b)
    added_fonts = [f for f in clean_fonts_b if f not in set_fa]
    removed_fonts = [f for f in clean_fonts_a if f not in set_fb]
    common_fonts = [f for f in clean_fonts_a if f in set_fb]

    styles_a = audit_a["styles"]
    styles_b = audit_b["styles"]
    added_styles = [s for s in styles_b if s not in set(styles_a)]
    removed_styles = [s for s in styles_a if s not in set(styles_b)]

    font_comparison = {
        "fonts_a": clean_fonts_a,
        "fonts_b": clean_fonts_b,
        "raw_fonts_a": audit_a["font_details"],
        "raw_fonts_b": audit_b["font_details"],
        "added_fonts": added_fonts,
        "removed_fonts": removed_fonts,
        "common_fonts": common_fonts,
        "styles_a": styles_a,
        "styles_b": styles_b,
        "added_styles": added_styles,
        "removed_styles": removed_styles,
    }

    words_a = len(text_a.split())
    words_b = len(text_b.split())
    stats = {
        "words_a": words_a,
        "words_b": words_b,
        "chars_a": len(text_a),
        "chars_b": len(text_b),
        "lines_a": len(lines_a),
        "lines_b": len(lines_b),
        "modified_pairs": len(changed_pairs),
        "added_lines": len(added_items),
        "removed_lines": len(removed_items),
    }

    meta_changed_fields = [m["field"] for m in metadata_comparison if m["changed"]]
    exec_bullets: list[str] = [
        f"Overall text similarity is {similarity_percent}% across {len(pages_a)} page(s) vs {len(pages_b)} page(s) "
        f"({words_a} vs {words_b} words).",
        f"Detected {len(changed_pairs)} modified line pair(s), {len(added_items)} added line(s), and {len(removed_items)} removed line(s).",
    ]
    if meta_changed_fields:
        exec_bullets.append(f"Metadata & timestamp differences found in: {', '.join(meta_changed_fields)}.")
    else:
        exec_bullets.append("All document metadata and creation/modification timestamps match identically.")
    if added_fonts or removed_fonts:
        exec_bullets.append(
            f"Font inventory changed — Added: {', '.join(added_fonts) or 'None'}; Removed: {', '.join(removed_fonts) or 'None'}."
        )
    else:
        exec_bullets.append(f"Font families are identical across both PDFs ({len(common_fonts)} shared font family/families).")
    if audit_a["flags"] or audit_b["flags"]:
        exec_bullets.append(
            f"Structural integrity flags — File 1: {'; '.join(audit_a['flags']) or 'None'} | File 2: {'; '.join(audit_b['flags']) or 'None'}."
        )
    else:
        exec_bullets.append("Both files have single EOF markers, consistent font subsetting, and matching creation/modification dates.")

    return {
        "page_count_a": len(pages_a),
        "page_count_b": len(pages_b),
        "similarity_percent": similarity_percent,
        "added_count": added_count,
        "removed_count": removed_count,
        "diff_lines": diff_lines[:200],
        "changed_pairs": changed_pairs[:120],
        "added_items": added_items[:120],
        "removed_items": removed_items[:120],
        "page_breakdown": page_breakdown,
        "stats": stats,
        "metadata_comparison": metadata_comparison,
        "font_comparison": font_comparison,
        "executive_summary": exec_bullets,
        "audit_a": audit_a,
        "audit_b": audit_b,
        "summary": (
            f"Similarity: {similarity_percent}% | "
            f"{len(changed_pairs)} modified pair(s), {len(added_items)} added, {len(removed_items)} removed "
            f"across {len(pages_a)} vs {len(pages_b)} page(s)."
        ),
    }

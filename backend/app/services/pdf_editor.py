from __future__ import annotations

import hashlib
import os
import re
from pathlib import Path
from typing import Any

import pymupdf as fitz  # PyMuPDF

from app.models import AppliedChange, EditOperation
from app.services.font_manager import resolve_best_font

# Bounded in-memory cache of embedded-image OCR results keyed by image md5
_GLOBAL_OCR_CACHE: dict[str, tuple[tuple[int, int], list[dict[str, Any]]]] = {}

WINDOWS_FONT_DIR = Path(r"C:\Windows\Fonts")

# Map common PDF font families to Windows TTF files for high-fidelity font preservation
TTF_FONT_MAP: dict[tuple[str, bool, bool], list[str]] = {
    ("arial", False, False): ["arial.ttf", "calibri.ttf"],
    ("arial", True, False): ["arialbd.ttf", "calibrib.ttf"],
    ("arial", False, True): ["ariali.ttf", "calibrii.ttf"],
    ("arial", True, True): ["arialbi.ttf", "calibriz.ttf"],
    ("helvetica", False, False): ["arial.ttf"],
    ("helvetica", True, False): ["arialbd.ttf"],
    ("helvetica", False, True): ["ariali.ttf"],
    ("helvetica", True, True): ["arialbi.ttf"],
    ("calibri", False, False): ["calibri.ttf", "arial.ttf"],
    ("calibri", True, False): ["calibrib.ttf", "arialbd.ttf"],
    ("calibri", False, True): ["calibrii.ttf", "ariali.ttf"],
    ("calibri", True, True): ["calibriz.ttf", "arialbi.ttf"],
    ("times", False, False): ["times.ttf"],
    ("times", True, False): ["timesbd.ttf"],
    ("times", False, True): ["timesi.ttf"],
    ("times", True, True): ["timesbi.ttf"],
    ("courier", False, False): ["cour.ttf"],
    ("courier", True, False): ["courbd.ttf"],
    ("courier", False, True): ["couri.ttf"],
    ("courier", True, True): ["courbi.ttf"],
    ("segoe", False, False): ["segoeui.ttf", "arial.ttf"],
    ("segoe", True, False): ["segoeuib.ttf", "arialbd.ttf"],
    ("segoe", False, True): ["segoeuii.ttf", "ariali.ttf"],
    ("segoe", True, True): ["segoeuiz.ttf", "arialbi.ttf"],
    ("verdana", False, False): ["verdana.ttf"],
    ("verdana", True, False): ["verdanab.ttf"],
    ("verdana", False, True): ["verdanai.ttf"],
    ("verdana", True, True): ["verdanaz.ttf"],
    ("georgia", False, False): ["georgia.ttf"],
    ("georgia", True, False): ["georgiab.ttf"],
    ("georgia", False, True): ["georgiai.ttf"],
    ("georgia", True, True): ["georgiaz.ttf"],
    ("tahoma", False, False): ["tahoma.ttf"],
    ("tahoma", True, False): ["tahomabd.ttf"],
    ("tahoma", False, True): ["tahoma.ttf"],
    ("tahoma", True, True): ["tahomabd.ttf"],
}


def _int_to_rgb_tuple(color_int: int) -> tuple[float, float, float]:
    r = ((color_int >> 16) & 255) / 255.0
    g = ((color_int >> 8) & 255) / 255.0
    b = (color_int & 255) / 255.0
    return (r, g, b)


def _int_to_hex(color_int: int) -> str:
    return f"#{color_int & 0xFFFFFF:06X}"


def _clean_font_name(raw_font: str) -> str:
    if "+" in raw_font:
        return raw_font.split("+", 1)[1]
    return raw_font


def _detect_style_flags(font_name: str, flags: int) -> tuple[bool, bool, bool, bool, bool]:
    from app.services.font_manager import detect_font_traits

    weight, is_italic, is_mono, is_serif = detect_font_traits(font_name, flags)
    is_bold = weight in ("bold", "semibold")
    is_medium = weight == "medium"
    return is_bold, is_medium, is_italic, is_mono, is_serif


def resolve_pdf_font(raw_font: str, flags: int, required_text: str = "") -> tuple[str, str | None, fitz.Font]:
    """Resolve the closest font file via font_manager (custom -> Google Fonts library -> Windows -> Base14)."""
    return resolve_best_font(raw_font, flags, required_text=required_text)


def _sample_background_rgb(page: fitz.Page, rect: fitz.Rect) -> tuple[float, float, float]:
    """Sample pixels right outside the text bbox so redaction matches colored headers/cells."""
    page_rect = page.rect
    pad = 2.0
    sample_rect = fitz.Rect(
        max(page_rect.x0, rect.x0 - pad),
        max(page_rect.y0, rect.y0 - pad),
        min(page_rect.x1, rect.x1 + pad),
        min(page_rect.y1, rect.y1 + pad),
    )
    if sample_rect.is_empty or sample_rect.width < 1 or sample_rect.height < 1:
        return (1.0, 1.0, 1.0)

    pix = page.get_pixmap(clip=sample_rect, dpi=72, alpha=False)
    w, h = pix.width, pix.height
    if w < 2 or h < 2:
        return (1.0, 1.0, 1.0)

    samples: list[tuple[int, int, int]] = []
    coords = [
        (0, 0),
        (w - 1, 0),
        (0, h - 1),
        (w - 1, h - 1),
        (w // 2, 0),
        (w // 2, h - 1),
    ]
    for x, y in coords:
        px = pix.pixel(x, y)
        samples.append((px[0], px[1], px[2]))

    # Pick the brightest/most-common border color (avoids edge anti-aliasing of dark glyphs)
    # Using median channel values across border pixels
    rs = sorted(s[0] for s in samples)
    gs = sorted(s[1] for s in samples)
    bs = sorted(s[2] for s in samples)
    mid = len(samples) // 2
    return (rs[mid] / 255.0, gs[mid] / 255.0, bs[mid] / 255.0)


def extract_pdf_structure(pdf_path: str | Path) -> dict[str, Any]:
    """Extract readable text, detailed font/color/position spans, and embedded image OCR lines from a PDF."""
    import tempfile
    from app.services.ocr_editor import extract_ocr_lines_from_bytes

    doc = fitz.open(str(pdf_path))
    pages_info: list[dict[str, Any]] = []
    font_palette: dict[str, dict[str, Any]] = {}
    embedded_images: list[dict[str, Any]] = []
    ocr_cache: dict[int, tuple[tuple[int, int], list[dict[str, Any]]]] = {}

    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        for page_idx, page in enumerate(doc):
            text_dict = page.get_text("dict")
            lines_data: list[dict[str, Any]] = []
            full_lines: list[str] = []

            for block in text_dict.get("blocks", []):
                if block.get("type") != 0:
                    continue
                for line in block.get("lines", []):
                    spans = line.get("spans", [])
                    if not spans:
                        continue
                    line_text = "".join(s.get("text", "") for s in spans).replace("\xa0", " ")
                    if not line_text.strip():
                        continue
                    full_lines.append(line_text)
                    span_summaries = []
                    for s in spans:
                        s_text = s.get("text", "").replace("\xa0", " ")
                        if not s_text:
                            continue
                        fname = _clean_font_name(s.get("font", "Helvetica"))
                        size = round(float(s.get("size", 11.0)), 2)
                        color_hex = _int_to_hex(int(s.get("color", 0)))
                        is_bold, _, is_italic, _, _ = _detect_style_flags(fname, int(s.get("flags", 0)))
                        key = f"{fname}|{size}|{color_hex}|{is_bold}|{is_italic}"
                        if key not in font_palette:
                            font_palette[key] = {
                                "font": fname,
                                "size": size,
                                "color": color_hex,
                                "bold": is_bold,
                                "italic": is_italic,
                            }
                        span_summaries.append(
                            {
                                "text": s_text,
                                "font": fname,
                                "size": size,
                                "color": color_hex,
                                "bold": is_bold,
                                "italic": is_italic,
                                "bbox": [round(v, 2) for v in s["bbox"]],
                                "origin": [round(v, 2) for v in s["origin"]],
                            }
                        )
                    lines_data.append(
                        {
                            "text": line_text,
                            "bbox": [round(v, 2) for v in line["bbox"]],
                            "spans": span_summaries,
                        }
                    )

            # Track whether page has native selectable text before inspecting embedded images
            has_vector_text = len(page.get_text("text").strip()) >= 20
            page_area = max(1.0, page.rect.width * page.rect.height)
            has_fullpage_image = False

            # Embedded image inspection & OCR (works on BOTH mixed text+image pages AND image-only PDFs)
            seen_page_xrefs: set[int] = set()
            for info in page.get_image_info(xrefs=True):
                xref = int(info.get("xref", 0))
                if xref <= 0 or xref in seen_page_xrefs:
                    continue
                iw = int(info.get("width", 0))
                ih = int(info.get("height", 0))
                if iw < 24 or ih < 24:
                    continue
                seen_page_xrefs.add(xref)
                bx0, by0, bx1, by1 = [float(v) for v in info.get("bbox", (0, 0, page.rect.width, page.rect.height))]
                bw = max(1.0, bx1 - bx0)
                bh = max(1.0, by1 - by0)
                if (bw * bh) >= page_area * 0.55:
                    has_fullpage_image = True

                ocr_lines: list[dict[str, Any]] = []
                img_dims = (iw, ih)
                # Run OCR on embedded images large enough to hold readable text (skip tiny icons/dividers)
                if (not full_lines or (iw >= 100 and ih >= 40)) and len(embedded_images) < 8:
                    try:
                        if xref not in ocr_cache:
                            raw = doc.extract_image(xref)
                            if raw and raw.get("image"):
                                img_bytes = raw["image"]
                                img_hash = hashlib.md5(img_bytes).hexdigest()
                                if img_hash in _GLOBAL_OCR_CACHE:
                                    ocr_cache[xref] = _GLOBAL_OCR_CACHE[img_hash]
                                else:
                                    res_ocr = extract_ocr_lines_from_bytes(
                                        img_bytes, td_path, tag=f"struct_{xref}"
                                    )
                                    if len(_GLOBAL_OCR_CACHE) > 64:
                                        _GLOBAL_OCR_CACHE.clear()
                                    _GLOBAL_OCR_CACHE[img_hash] = res_ocr
                                    ocr_cache[xref] = res_ocr
                            else:
                                ocr_cache[xref] = ((iw, ih), [])
                        img_dims, ocr_lines = ocr_cache[xref]
                    except Exception:
                        ocr_lines = []

                embedded_images.append(
                    {
                        "xref": xref,
                        "page": page_idx + 1,
                        "width": iw,
                        "height": ih,
                        "bbox": [round(bx0, 2), round(by0, 2), round(bx1, 2), round(by1, 2)],
                        "ocr_text": " | ".join(ol["text"] for ol in ocr_lines),
                    }
                )

                pw_px = max(1, img_dims[0])
                ph_px = max(1, img_dims[1])
                scale_x = bw / pw_px
                scale_y = bh / ph_px
                for ol in ocr_lines:
                    ix0, iy0, ix1, iy1 = ol["bbox"]
                    bbox_pts = [
                        round(bx0 + ix0 * scale_x, 2),
                        round(by0 + iy0 * scale_y, 2),
                        round(bx0 + ix1 * scale_x, 2),
                        round(by0 + iy1 * scale_y, 2),
                    ]
                    pt_size = max(6.0, round(ol["font_px"] * scale_y, 1))
                    full_lines.append(ol["text"])
                    fname = "Image OCR Bold" if ol["bold"] else "Image OCR Sans"
                    key = f"{fname}|{pt_size}|{ol['color']}|{ol['bold']}|False"
                    if key not in font_palette:
                        font_palette[key] = {
                            "font": fname,
                            "size": pt_size,
                            "color": ol["color"],
                            "bold": ol["bold"],
                            "italic": False,
                        }
                    lines_data.append(
                        {
                            "text": ol["text"],
                            "bbox": bbox_pts,
                            "source": "embedded_image",
                            "image_xref": xref,
                            "spans": [
                                {
                                    "text": ol["text"],
                                    "font": fname,
                                    "size": pt_size,
                                    "color": ol["color"],
                                    "bold": ol["bold"],
                                    "italic": False,
                                    "bbox": bbox_pts,
                                    "origin": [bbox_pts[0], bbox_pts[3]],
                                }
                            ],
                        }
                    )

            # Full-page OCR when page has < 20 selectable vector chars AND no single full-page raster image
            # (covers vector-outlined PDFs with small logos so every line is clickable from v0!)
            if not lines_data or (not has_vector_text and not has_fullpage_image):
                try:
                    from app.services.ocr_editor import extract_ocr_lines_from_image

                    dpi = 250
                    scale = 72.0 / dpi
                    pix = page.get_pixmap(dpi=dpi, alpha=False)
                    tmp_png = td_path / f"fullocr_{page_idx}.png"
                    pix.save(str(tmp_png))
                    ocr_lines = extract_ocr_lines_from_image(tmp_png)
                    if ocr_lines:
                        lines_data = []
                        full_lines = []
                    for ol in ocr_lines:
                        pt_size = max(6.0, round(ol["font_px"] * scale, 1))
                        bbox_pts = [round(v * scale, 2) for v in ol["bbox"]]
                        full_lines.append(ol["text"])
                        fname = "OCR Sans Bold" if ol["bold"] else "OCR Sans"
                        key = f"{fname}|{pt_size}|{ol['color']}|{ol['bold']}|False"
                        if key not in font_palette:
                            font_palette[key] = {
                                "font": fname,
                                "size": pt_size,
                                "color": ol["color"],
                                "bold": ol["bold"],
                                "italic": False,
                            }
                        lines_data.append(
                            {
                                "text": ol["text"],
                                "bbox": bbox_pts,
                                "spans": [
                                    {
                                        "text": ol["text"],
                                        "font": fname,
                                        "size": pt_size,
                                        "color": ol["color"],
                                        "bold": ol["bold"],
                                        "italic": False,
                                        "bbox": bbox_pts,
                                        "origin": [bbox_pts[0], bbox_pts[3]],
                                    }
                                ],
                            }
                        )
                    tmp_png.unlink(missing_ok=True)
                except Exception:
                    pass

            pages_info.append(
                {
                    "page": page_idx + 1,
                    "width": round(page.rect.width, 2),
                    "height": round(page.rect.height, 2),
                    "text": "\n".join(full_lines),
                    "lines": lines_data,
                }
            )

    doc.close()
    return {
        "page_count": len(pages_info),
        "pages": pages_info,
        "styles_detected": list(font_palette.values())[:25],
        "embedded_images": embedded_images,
    }


def _find_line_matches(line_text: str, target: str, match_case: bool) -> list[tuple[int, int]]:
    if not target:
        return []
    haystack = line_text if match_case else line_text.lower()
    needle = target if match_case else target.lower()
    matches: list[tuple[int, int]] = []
    start = 0
    while True:
        idx = haystack.find(needle, start)
        if idx == -1:
            break
        matches.append((idx, idx + len(needle)))
        start = idx + max(1, len(needle))
    if not matches and re.search(r"\d", target):
        # Handle PDF kerning spaces inserted inside numbers/currency (e.g. "804 .13" or "₹ 804.13")
        parts = [re.escape(ch) for ch in needle if not ch.isspace()]
        if parts:
            flex_pat = r"\s*".join(parts)
            for m in re.finditer(flex_pat, haystack):
                matches.append((m.start(), m.end()))
    return matches


def _build_char_map(line: dict[str, Any]) -> list[dict[str, Any]]:
    """Build per-character list with bbox, origin, and span style from rawdict line."""
    chars: list[dict[str, Any]] = []
    for span in line.get("spans", []):
        style = {
            "font": span.get("font", "Helvetica"),
            "size": float(span.get("size", 11.0)),
            "color": int(span.get("color", 0)),
            "flags": int(span.get("flags", 0)),
            "span_origin": span.get("origin", (0.0, 0.0)),
        }
        for ch in span.get("chars", []):
            c_val = " " if ch["c"] == "\xa0" else ch["c"]
            chars.append(
                {
                    "c": c_val,
                    "bbox": fitz.Rect(ch["bbox"]),
                    "origin": ch["origin"],
                    "style": style,
                }
            )
    return chars


def _resolve_task_font(raw_font: str, flags: int) -> tuple[str, str | None, fitz.Font]:
    return resolve_pdf_font(raw_font, flags)


def _extract_doc_embedded_fonts(doc: fitz.Document) -> dict[str, list[tuple[bytes, fitz.Font]]]:
    """Extract only full (non-subsetted) embedded fonts; subsetted fonts have stripped cmaps and corrupt glyphs if re-embedded."""
    out: dict[str, list[tuple[bytes, fitz.Font]]] = {}
    seen_xrefs: set[int] = set()
    for pg in doc:
        for finfo in pg.get_fonts(full=True):
            xref = finfo[0]
            if xref in seen_xrefs:
                continue
            seen_xrefs.add(xref)
            raw_name = finfo[3] or ""
            # Subsetted fonts (e.g. ABCDEF+UberMoveText-Regular) have stripped/remapped cmaps;
            # re-embedding them via insert_font(fontbuffer=...) produces '=' / tofu glyphs.
            if "+" in raw_name:
                continue
            clean = _clean_font_name(raw_name)
            if not clean:
                continue
            try:
                _, ext, _, buf = doc.extract_font(xref)
                if buf and ext in ("ttf", "otf"):
                    fobj = fitz.Font(fontbuffer=buf)
                    if all(fobj.has_glyph(ord(ch)) for ch in "0123456789ae"):
                        out.setdefault(clean, []).append((buf, fobj))
            except Exception:
                continue
    return out


def _split_top_level_q_blocks(stream_bytes: bytes) -> list[bytes]:
    """Split a normalized PDF content stream at top-level q/Q boundaries."""
    text = stream_bytes.decode("latin1")
    tokens = re.findall(
        r"\s+|\[[^\]]*\]|\([^\)]*\)|<[^>]*>|/[A-Za-z0-9_.#+\-]+|[^\s\[\]\(\)<>\/]+",
        text,
    )
    chunks: list[bytes] = []
    cur: list[str] = []
    depth = 0
    for tok in tokens:
        s = tok.strip()
        if s == "q" and depth == 0:
            if cur and "".join(cur).strip():
                chunks.append("".join(cur).encode("latin1"))
                cur = []
        cur.append(tok)
        if s == "q":
            depth += 1
        elif s == "Q":
            depth = max(0, depth - 1)
            if depth == 0:
                chunks.append("".join(cur).encode("latin1"))
                cur = []
    if cur and "".join(cur).strip():
        chunks.append("".join(cur).encode("latin1"))
    return chunks


def _extract_chunk_visual_yx(chunk_bytes: bytes, page_height: float) -> tuple[float, float] | None:
    """Extract visual (y_top, x_left) of a BT..ET text chunk for reading-order placement."""
    if b"BT" not in chunk_bytes or b"ET" not in chunk_bytes:
        return None
    s = chunk_bytes.decode("latin1")
    ctm = fitz.Matrix(1, 0, 0, 1, 0, 0)
    m_cm = re.search(
        r"([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+cm\b",
        s,
    )
    if m_cm:
        ctm = fitz.Matrix(*[float(v) for v in m_cm.groups()])

    bt_idx = s.find("BT")
    bt_sub = s[bt_idx:]
    m_tm = re.search(
        r"([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+Tm\b",
        bt_sub,
    )
    if m_tm:
        px, py = float(m_tm.group(5)), float(m_tm.group(6))
    else:
        m_td = re.search(r"([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+T[dD]\b", bt_sub)
        if not m_td:
            return None
        px, py = float(m_td.group(1)), float(m_td.group(2))

    pt = fitz.Point(px, py) * ctm
    # In PDF user space (bottom-up), visual y_top = page_height - pt.y
    return (page_height - pt.y, pt.x)


def _resolve_font_for_text(
    embedded_fonts: dict[str, list[tuple[bytes, fitz.Font]]],
    raw_font: str,
    flags: int,
    text: str,
    orig_size: float,
) -> tuple[str, str | None, bytes | None, fitz.Font, float]:
    """Use the PDF's own embedded font subset if any page subset contains all glyphs; else matched font at EXACT orig_size."""
    clean = _clean_font_name(raw_font)
    emb_list = embedded_fonts.get(clean, [])
    needed = [c for c in text if not c.isspace()]
    for idx, (buf, emb_font) in enumerate(emb_list):
        if needed and all(emb_font.has_glyph(ord(c)) for c in needed):
            safe_key = f"emb_{idx}_" + "".join(ch if ch.isalnum() else "_" for ch in clean)[:24]
            return safe_key, None, buf, emb_font, orig_size

    key, fontfile, fb_font = resolve_pdf_font(raw_font, flags, required_text=text)
    # Always preserve the exact original PDF point size (never mutate 24pt -> 25.63pt!)
    return key, fontfile, None, fb_font, orig_size


def apply_pdf_operations(
    input_path: str | Path,
    output_path: str | Path,
    operations: list[EditOperation],
) -> list[AppliedChange]:
    """Apply exact style-preserving edits to a PDF and save to output_path."""
    doc = fitz.open(str(input_path))
    orig_meta = dict(doc.metadata or {})
    try:
        orig_xmp = doc.get_xml_metadata() or ""
    except Exception:
        orig_xmp = ""
    results_by_idx: dict[int, AppliedChange] = {}
    ocr_pending: list[tuple[int, EditOperation]] = []

    for op_idx, op in enumerate(operations):
        target = op.target
        if not target:
            continue

        # Collect all candidate matches across pages
        candidates: list[tuple[int, int, int, int, int]] = []  # (page_idx, block_idx, line_idx, start_c, end_c)
        # Try exact match_case first; if empty and match_case was False, fall back to case-insensitive
        for strict_case in ([True] if op.match_case else [True, False]):
            candidates.clear()
            for p_idx, page in enumerate(doc):
                if op.page is not None and (p_idx + 1) != op.page:
                    continue
                raw = page.get_text("rawdict")
                for b_idx, block in enumerate(raw.get("blocks", [])):
                    if block.get("type") != 0:
                        continue
                    for l_idx, line in enumerate(block.get("lines", [])):
                        chars = _build_char_map(line)
                        if not chars:
                            continue
                        line_str = "".join(c["c"] for c in chars)
                        for s_c, e_c in _find_line_matches(line_str, target, strict_case):
                            candidates.append((p_idx, b_idx, l_idx, s_c, e_c))
            if candidates:
                break

        if not candidates:
            ocr_pending.append((op_idx, op))
            continue

        # Filter by occurrence
        if op.occurrence == "first":
            selected = [candidates[0]]
        elif op.occurrence == "last":
            selected = [candidates[-1]]
        elif isinstance(op.occurrence, int) and op.occurrence >= 1:
            idx = op.occurrence - 1
            selected = [candidates[idx]] if idx < len(candidates) else []
        else:
            selected = candidates

        # Group selected edits per page so we apply redactions cleanly per page
        by_page: dict[int, list[tuple[int, int, int, int]]] = {}
        for p_idx, b_idx, l_idx, s_c, e_c in selected:
            by_page.setdefault(p_idx, []).append((b_idx, l_idx, s_c, e_c))

        applied_count = 0
        style_notes: list[str] = []

        embedded_fonts = _extract_doc_embedded_fonts(doc)

        for p_idx, edits_on_page in by_page.items():
            page = doc[p_idx]
            raw = page.get_text("rawdict")
            draw_tasks: list[dict[str, Any]] = []

            # Group edits on the same line and process right-to-left or rebuild line tail cleanly
            by_line: dict[tuple[int, int], list[tuple[int, int]]] = {}
            for b_idx, l_idx, s_c, e_c in edits_on_page:
                by_line.setdefault((b_idx, l_idx), []).append((s_c, e_c))

            for (b_idx, l_idx), ranges in by_line.items():
                line = raw["blocks"][b_idx]["lines"][l_idx]
                chars = _build_char_map(line)
                if not chars:
                    continue

                # Sort ranges left-to-right; handle replacement/deletion/insert_after
                ranges.sort(key=lambda r: r[0])

                if op.op == "insert_after":
                    _, e_c = ranges[-1]
                    anchor_char = chars[max(0, e_c - 1)]
                    first_char = chars[ranges[0][0]]
                    style = anchor_char["style"]
                    line_bbox = fitz.Rect(line["bbox"])
                    line_h = max(style["size"] * 1.35, line_bbox.height * 1.28)
                    insert_x = chars[0]["origin"][0]
                    insert_y = first_char["origin"][1] + line_h
                    font_key, font_file, font_buf, _, draw_size = _resolve_font_for_text(
                        embedded_fonts, style["font"], style["flags"], op.replacement, style["size"]
                    )
                    draw_tasks.append(
                        {
                            "text": op.replacement,
                            "origin": fitz.Point(insert_x, insert_y),
                            "font_key": font_key,
                            "font_file": font_file,
                            "font_buffer": font_buf,
                            "size": draw_size,
                            "color": _int_to_rgb_tuple(style["color"]),
                        }
                    )
                    applied_count += 1
                    style_notes.append(
                        f"{_clean_font_name(style['font'])} {style['size']:.1f}pt {_int_to_hex(style['color'])}"
                    )
                    continue

                # Split line ranges into contiguous inline groups (separated only by large column gaps)
                inline_groups: list[list[tuple[int, int]]] = []
                for rng in ranges:
                    if not inline_groups:
                        inline_groups.append([rng])
                        continue
                    prev_end = inline_groups[-1][-1][1]
                    has_col_gap = any(
                        (chars[idx_g]["bbox"].x0 - chars[idx_g - 1]["bbox"].x1) > chars[idx_g]["style"]["size"] * 2.5
                        for idx_g in range(max(1, prev_end), min(len(chars), rng[0] + 1))
                    )
                    if has_col_gap:
                        inline_groups.append([rng])
                    else:
                        inline_groups[-1].append(rng)

                def _emit_styled_slice(char_slice: list[dict[str, Any]], dx: float) -> None:
                    if not char_slice:
                        return
                    seg_text = ""
                    seg_style = char_slice[0]["style"]
                    seg_origin = char_slice[0]["origin"]
                    for ch in char_slice:
                        if ch["style"] == seg_style:
                            seg_text += ch["c"]
                        else:
                            fk, ff, fb, _, d_sz = _resolve_font_for_text(
                                embedded_fonts, seg_style["font"], seg_style["flags"], seg_text, seg_style["size"]
                            )
                            draw_tasks.append(
                                {
                                    "text": seg_text,
                                    "origin": fitz.Point(seg_origin[0] + dx, seg_origin[1]),
                                    "font_key": fk,
                                    "font_file": ff,
                                    "font_buffer": fb,
                                    "size": d_sz,
                                    "color": _int_to_rgb_tuple(seg_style["color"]),
                                }
                            )
                            seg_text = ch["c"]
                            seg_style = ch["style"]
                            seg_origin = ch["origin"]
                    if seg_text:
                        fk, ff, fb, _, d_sz = _resolve_font_for_text(
                            embedded_fonts, seg_style["font"], seg_style["flags"], seg_text, seg_style["size"]
                        )
                        draw_tasks.append(
                            {
                                "text": seg_text,
                                "origin": fitz.Point(seg_origin[0] + dx, seg_origin[1]),
                                "font_key": fk,
                                "font_file": ff,
                                "font_buffer": fb,
                                "size": d_sz,
                                "color": _int_to_rgb_tuple(seg_style["color"]),
                            }
                        )

                for group in inline_groups:
                    norm_ranges: list[tuple[int, int, str]] = []
                    for s_c, e_c in group:
                        rep_txt = "" if op.op == "delete" else op.replacement
                        if (
                            op.op == "replace"
                            and s_c > 0
                            and chars[s_c - 1]["c"] in ("₹", "$", "€", "£")
                            and chars[e_c - 1]["bbox"].x1 > page.rect.width * 0.62
                            and (chars[s_c]["bbox"].x0 - chars[s_c - 1]["bbox"].x1) < chars[s_c]["style"]["size"] * 0.45
                        ):
                            curr_ch = chars[s_c - 1]["c"]
                            s_c -= 1
                            if rep_txt and not rep_txt.startswith(curr_ch):
                                rep_txt = curr_ch + rep_txt
                        norm_ranges.append((s_c, e_c, rep_txt))

                    g_start = norm_ranges[0][0]
                    g_last_end = norm_ranges[-1][1]
                    if not chars[g_start:g_last_end]:
                        continue

                    # Find contiguous tail characters after the last match in this group
                    tail_end_idx = g_last_end
                    prev_x1 = chars[g_last_end - 1]["bbox"].x1
                    for idx_t in range(g_last_end, len(chars)):
                        cur_gap = chars[idx_t]["bbox"].x0 - prev_x1
                        if cur_gap > chars[g_last_end - 1]["style"]["size"] * 2.2:
                            break
                        tail_end_idx = idx_t + 1
                        prev_x1 = chars[idx_t]["bbox"].x1

                    has_inline_tail = tail_end_idx > g_last_end
                    multi_in_group = len(norm_ranges) > 1
                    trailing_after_tail = chars[tail_end_idx:]

                    if not multi_in_group and not has_inline_tail:
                        # Single standalone match (or cleanly right-aligned column value)
                        s_c, e_c, new_text = norm_ranges[0]
                        target_chars = chars[s_c:e_c]
                        primary_style = target_chars[0]["style"]
                        font_key, font_file, font_buf, font_obj, draw_size = _resolve_font_for_text(
                            embedded_fonts,
                            primary_style["font"],
                            primary_style["flags"],
                            new_text or "A",
                            primary_style["size"],
                        )
                        raw_rect = fitz.Rect(target_chars[0]["bbox"])
                        for tc in target_chars[1:]:
                            raw_rect |= tc["bbox"]
                        redact_rect = fitz.Rect(raw_rect.x0 - 0.4, raw_rect.y0 - 0.4, raw_rect.x1 + 0.5, raw_rect.y1 + 0.4)
                        bg_rgb = _sample_background_rgb(page, redact_rect)
                        # On pure white background, fill=None avoids appending redundant white rectangles
                        is_white_bg = bg_rgb[0] > 0.97 and bg_rgb[1] > 0.97 and bg_rgb[2] > 0.97
                        page.add_redact_annot(redact_rect, fill=None if is_white_bg else bg_rgb)

                        if new_text:
                            orig_pt = target_chars[0]["origin"]
                            new_width = font_obj.text_length(new_text, fontsize=draw_size)
                            no_left_touch = (
                                s_c == 0
                                or (target_chars[0]["bbox"].x0 - chars[s_c - 1]["bbox"].x1) > primary_style["size"] * 0.45
                            )
                            is_right_col = (
                                no_left_touch
                                and not trailing_after_tail
                                and target_chars[-1]["bbox"].x1 > page.rect.width * 0.62
                                and target_chars[0]["bbox"].x0 > page.rect.width * 0.48
                            )
                            if is_right_col:
                                insert_x = target_chars[-1]["bbox"].x1 - new_width
                                if s_c > 0:
                                    min_x = chars[s_c - 1]["bbox"].x1 + 4.0
                                    if insert_x < min_x:
                                        avail_w = max(8.0, target_chars[-1]["bbox"].x1 - min_x)
                                        draw_size = max(5.5, draw_size * (avail_w / max(1.0, new_width)))
                                        new_width = font_obj.text_length(new_text, fontsize=draw_size)
                                        insert_x = target_chars[-1]["bbox"].x1 - new_width
                                insert_x = max(0.0, insert_x)
                            else:
                                insert_x = orig_pt[0]
                                if trailing_after_tail:
                                    max_x1 = trailing_after_tail[0]["bbox"].x0 - 2.0
                                    avail_w = max(8.0, max_x1 - insert_x)
                                    if new_width > avail_w:
                                        draw_size = max(5.5, draw_size * (avail_w / max(1.0, new_width)))
                            draw_tasks.append(
                                {
                                    "text": new_text,
                                    "origin": fitz.Point(insert_x, orig_pt[1]),
                                    "font_key": font_key,
                                    "font_file": font_file,
                                    "font_buffer": font_buf,
                                    "size": draw_size,
                                    "color": _int_to_rgb_tuple(primary_style["color"]),
                                }
                            )

                        applied_count += 1
                        style_notes.append(
                            f"{_clean_font_name(primary_style['font'])} {primary_style['size']:.1f}pt {_int_to_hex(primary_style['color'])}"
                        )
                    else:
                        # Single pass left-to-right across contiguous span + inline tail (zero overlaps, exact glyph advance!)
                        full_rect = fitz.Rect(chars[g_start]["bbox"])
                        for tc in chars[g_start + 1 : tail_end_idx]:
                            full_rect |= tc["bbox"]
                        full_rect = fitz.Rect(full_rect.x0 - 0.4, full_rect.y0 - 0.4, full_rect.x1 + 0.5, full_rect.y1 + 0.4)
                        bg_rgb = _sample_background_rgb(page, full_rect)
                        is_white_bg = bg_rgb[0] > 0.97 and bg_rgb[1] > 0.97 and bg_rgb[2] > 0.97
                        page.add_redact_annot(full_rect, fill=None if is_white_bg else bg_rgb)

                        # Compute total width shift first so we never collide into a separate right column
                        probe_delta = 0.0
                        pending_draws: list[dict[str, Any]] = []
                        pos = g_start
                        for s_c, e_c, new_text in norm_ranges:
                            if s_c > pos:
                                pending_draws.append({"kind": "slice", "chars": chars[pos:s_c], "dx": probe_delta})
                            target_chars = chars[s_c:e_c]
                            primary_style = target_chars[0]["style"]
                            font_key, font_file, font_buf, font_obj, draw_size = _resolve_font_for_text(
                                embedded_fonts,
                                primary_style["font"],
                                primary_style["flags"],
                                new_text or "A",
                                primary_style["size"],
                            )
                            new_width = font_obj.text_length(new_text, fontsize=draw_size) if new_text else 0.0
                            next_orig_x = chars[e_c]["origin"][0] if e_c < len(chars) else target_chars[-1]["bbox"].x1
                            orig_adv = max(0.0, next_orig_x - target_chars[0]["origin"][0])
                            if new_text:
                                pending_draws.append(
                                    {
                                        "kind": "text",
                                        "text": new_text,
                                        "origin": fitz.Point(target_chars[0]["origin"][0] + probe_delta, target_chars[0]["origin"][1]),
                                        "font_key": font_key,
                                        "font_file": font_file,
                                        "font_buffer": font_buf,
                                        "size": draw_size,
                                        "color": _int_to_rgb_tuple(primary_style["color"]),
                                    }
                                )
                            probe_delta += new_width - orig_adv
                            pos = e_c
                            applied_count += 1
                            style_notes.append(
                                f"{_clean_font_name(primary_style['font'])} {primary_style['size']:.1f}pt {_int_to_hex(primary_style['color'])}"
                            )
                        if tail_end_idx > pos:
                            pending_draws.append({"kind": "slice", "chars": chars[pos:tail_end_idx], "dx": probe_delta})

                        # Prevent right-shifting past a separate right column on the same line
                        if trailing_after_tail and (chars[tail_end_idx - 1]["bbox"].x1 + probe_delta) > (trailing_after_tail[0]["bbox"].x0 - 2.0):
                            max_end = trailing_after_tail[0]["bbox"].x0 - 2.0
                            block_x0 = chars[g_start]["origin"][0]
                            raw_block_w = max(1.0, (chars[tail_end_idx - 1]["bbox"].x1 + probe_delta) - block_x0)
                            fit_ratio = max(0.55, min(1.0, (max_end - block_x0) / raw_block_w))
                            for item in pending_draws:
                                if item["kind"] == "text":
                                    item["size"] = round(item["size"] * fit_ratio, 2)
                                item["origin" if item["kind"] == "text" else "dx"] = (
                                    fitz.Point(block_x0 + (item["origin"].x - block_x0) * fit_ratio, item["origin"].y)
                                    if item["kind"] == "text"
                                    else item["dx"] * fit_ratio
                                )

                        for item in pending_draws:
                            if item["kind"] == "slice":
                                _emit_styled_slice(item["chars"], item["dx"])
                            else:
                                item.pop("kind", None)
                                draw_tasks.append(item)

            # Apply all redactions on the page first (images=0 keeps background graphics/logos intact)
            page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE)

            # Register any embedded font buffers AFTER redactions so apply_redactions cannot strip them
            existing_res_names: set[str] = {str(f[4]) for f in page.get_fonts(full=True) if len(f) > 4 and f[4]}
            font_remap: dict[tuple[str, str | None, bool], str] = {}
            registered_buf_keys: set[str] = set()
            inserted_items: list[tuple[float, float, bytes]] = []
            for task in draw_tasks:
                fb = task.get("font_buffer")
                ff = task.get("font_file")
                fk = task["font_key"]
                if ff or fb is not None:
                    map_k = (fk, ff, fb is not None)
                    if map_k not in font_remap:
                        cand_fk = fk
                        if cand_fk in existing_res_names:
                            suffix = 1
                            while f"{fk}_{suffix}" in existing_res_names:
                                suffix += 1
                            cand_fk = f"{fk}_{suffix}"
                        existing_res_names.add(cand_fk)
                        font_remap[map_k] = cand_fk
                    fk = font_remap[map_k]
                if fb is not None and fk not in registered_buf_keys:
                    page.insert_font(fontname=fk, fontbuffer=fb)
                    registered_buf_keys.add(fk)

                kwargs: dict[str, Any] = {
                    "fontname": fk,
                    "fontsize": task["size"],
                    "color": task["color"],
                }
                if ff and fb is None:
                    kwargs["fontfile"] = ff

                pre_xrefs = list(page.get_contents())
                page.insert_text(task["origin"], task["text"], **kwargs)
                post_xrefs = list(page.get_contents())
                new_xrefs = [x for x in post_xrefs if x not in pre_xrefs]
                if new_xrefs:
                    stream_bytes = b"\n".join(doc.xref_stream(x) for x in new_xrefs)
                    inserted_items.append((float(task["origin"].y), float(task["origin"].x), stream_bytes))

            # Splice newly inserted text blocks back into exact top-to-bottom, left-to-right reading order
            # while keeping all existing non-text graphics/banners in their exact original order.
            if inserted_items:
                try:
                    all_xrefs = list(page.get_contents())
                    base_xref_count = len(all_xrefs) - len(inserted_items)
                    if base_xref_count >= 1:
                        base_xrefs = all_xrefs[:base_xref_count]
                        extra_xrefs = all_xrefs[base_xref_count:]
                        # Separate any trailing redaction-fill stream created by apply_redactions
                        raw_main_stream = doc.xref_stream(base_xrefs[0])
                        chunks = _split_top_level_q_blocks(raw_main_stream)
                        # If apply_redactions appended extra base_xrefs, include their chunks in order
                        if len(base_xrefs) > 1:
                            tail_bytes = b"\n".join(doc.xref_stream(x) for x in base_xrefs[1:])
                            # Extract each redaction rect chunk and match its visual y so it draws BEFORE new text at that y
                            tail_chunks = _split_top_level_q_blocks(tail_bytes)
                        else:
                            tail_chunks = []

                        bt_indices = [
                            (i_c, _extract_chunk_visual_yx(c, float(page.rect.height)))
                            for i_c, c in enumerate(chunks)
                        ]
                        bt_valid = [(i_c, yx) for i_c, yx in bt_indices if yx is not None]

                        if len(bt_valid) >= 1:
                            page_h = float(page.rect.height)
                            # Keep tail redaction fills right before the first BT block at/below their y
                            combined: list[bytes] = list(chunks)
                            # Build list of (y, x, bytes_to_insert) sorted in reading order
                            pending_splices: list[tuple[float, float, int, bytes]] = []
                            for t_idx, tc in enumerate(tail_chunks):
                                s_tc = tc.decode("latin1")
                                m_re = re.search(r"([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\s+re\b", s_tc)
                                if m_re:
                                    ry = float(m_re.group(2)) + float(m_re.group(4))
                                    rx = float(m_re.group(1))
                                    pending_splices.append((page_h - ry, rx, 0, tc))
                                else:
                                    combined.append(tc)
                            for i_idx, (iy, ix, ibytes) in enumerate(inserted_items):
                                pending_splices.append((iy, ix, 1 + i_idx, ibytes))

                            pending_splices.sort(key=lambda p: (round(p[0] / 3.0) * 3.0, p[1], p[2]))

                            # Insert each pending splice at its reading-order slot without moving existing chunks
                            out_chunks: list[bytes] = []
                            p_ptr = 0
                            for ch in combined:
                                cyx = _extract_chunk_visual_yx(ch, page_h)
                                if cyx is not None:
                                    cy, cx = cyx
                                    while p_ptr < len(pending_splices):
                                        py, px, _, pbytes = pending_splices[p_ptr]
                                        if py < cy - 2.5 or (abs(py - cy) <= 2.5 and px <= cx):
                                            out_chunks.append(pbytes.strip())
                                            p_ptr += 1
                                        else:
                                            break
                                out_chunks.append(ch.strip())
                            while p_ptr < len(pending_splices):
                                out_chunks.append(pending_splices[p_ptr][3].strip())
                                p_ptr += 1

                            merged_stream = b"\n".join(c for c in out_chunks if c) + b"\n"
                            doc.update_stream(base_xrefs[0], merged_stream)
                            for x_clear in base_xrefs[1:] + extra_xrefs:
                                doc.update_stream(x_clear, b"")
                except Exception:
                    pass

        unique_styles = ", ".join(dict.fromkeys(style_notes))
        results_by_idx[op_idx] = AppliedChange(
            op=op.op,
            target=target,
            replacement=op.replacement,
            locations=applied_count,
            preserved_style=unique_styles or "Matched span style",
        )

    # Batch OCR pass for any operations not found in vector text spans
    if ocr_pending:
        try:
            import tempfile
            from app.services.ocr_editor import apply_ocr_to_embedded_pdf_images, apply_ocr_to_pdf_page

            with tempfile.TemporaryDirectory() as td:
                td_path = Path(td)
                emb_hits = apply_ocr_to_embedded_pdf_images(
                    doc, td_path, [op for _, op in ocr_pending]
                )
                emb_by_key = {(c.op, c.target, c.replacement): c for c in emb_hits}

                still_pending: list[tuple[int, EditOperation]] = []
                for idx, op in ocr_pending:
                    hit = emb_by_key.get((op.op, op.target, op.replacement))
                    if hit and hit.locations > 0:
                        results_by_idx[idx] = hit
                    else:
                        still_pending.append((idx, op))

                if still_pending:
                    # Full-page scan fallback for pages with little/no selectable text
                    agg_locs: dict[int, int] = {idx: 0 for idx, _ in still_pending}
                    agg_styles: dict[int, list[str]] = {idx: [] for idx, _ in still_pending}
                    for p_idx, page in enumerate(doc):
                        if len(page.get_text("text").strip()) >= 20:
                            continue
                        page_pending = [
                            (idx, op)
                            for idx, op in still_pending
                            if op.page is None or op.page == (p_idx + 1)
                        ]
                        if not page_pending:
                            continue
                        page_res = apply_ocr_to_pdf_page(
                            page, td_path, [op for _, op in page_pending]
                        )
                        for (idx, _), ch in zip(page_pending, page_res):
                            if ch.locations > 0:
                                agg_locs[idx] += ch.locations
                                agg_styles[idx].append(ch.preserved_style)
                    for idx, op in still_pending:
                        if agg_locs[idx] > 0:
                            results_by_idx[idx] = AppliedChange(
                                op=op.op,
                                target=op.target,
                                replacement=op.replacement,
                                locations=agg_locs[idx],
                                preserved_style=", ".join(dict.fromkeys(agg_styles[idx])),
                            )
        except Exception:
            pass

        for idx, op in ocr_pending:
            if idx not in results_by_idx:
                results_by_idx[idx] = AppliedChange(
                    op=op.op,
                    target=op.target,
                    replacement=op.replacement,
                    locations=0,
                    preserved_style="N/A (target text not found in PDF)",
                    note="No matching text span was found.",
                )

    changes = [results_by_idx[i] for i in range(len(operations)) if i in results_by_idx]
    try:
        doc.subset_fonts()
    except Exception:
        pass
    if orig_meta:
        try:
            doc.set_metadata(orig_meta)
        except Exception:
            pass
    try:
        if orig_xmp:
            doc.set_xml_metadata(orig_xmp)
        else:
            doc.del_xml_metadata()
    except Exception:
        pass
    doc.save(str(output_path), garbage=4, deflate=True)
    doc.close()
    return changes


def render_pdf_previews(pdf_path: str | Path, out_dir: str | Path, max_pages: int = 12) -> list[str]:
    """Render high-DPI PNG page previews and return relative filenames."""
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(str(pdf_path))
    filenames: list[str] = []
    for idx in range(min(len(doc), max_pages)):
        pix = doc[idx].get_pixmap(dpi=115, alpha=False)
        fname = f"page_{idx + 1}.png"
        pix.save(str(out_path / fname))
        filenames.append(fname)
    doc.close()
    return filenames


def render_embedded_image_thumbnails(pdf_path: str | Path, out_dir: str | Path, xrefs: list[int]) -> dict[int, str]:
    """Save preview PNG thumbnails for embedded PDF images keyed by xref."""
    if not xrefs:
        return {}
    import io
    from PIL import Image

    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(str(pdf_path))
    saved: dict[int, str] = {}
    try:
        for xref in dict.fromkeys(xrefs):
            try:
                raw = doc.extract_image(int(xref))
                if not raw or not raw.get("image"):
                    continue
                fname = f"emb_{int(xref)}.png"
                with Image.open(io.BytesIO(raw["image"])) as im:
                    im.thumbnail((420, 420))
                    im.convert("RGBA" if "A" in im.getbands() else "RGB").save(str(out_path / fname))
                saved[int(xref)] = fname
            except Exception:
                continue
    finally:
        doc.close()
    return saved

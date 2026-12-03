from __future__ import annotations

import io
import os
import re
from pathlib import Path
from typing import Any

import numpy as np
import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFont

from app.models import AppliedChange, EditOperation

WINDOWS_FONT_DIR = Path(r"C:\Windows\Fonts")

_OCR_ENGINE = None


def _get_ocr():
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


FONTS_DIR = Path(__file__).resolve().parent.parent.parent / "fonts"


def _pick_ttf_path(is_bold: bool) -> str | None:
    lib_candidates = (
        ["PlusJakartaSans-Bold.ttf", "Inter-Bold.ttf", "NotoSans-Bold.ttf"]
        if is_bold
        else ["PlusJakartaSans-Regular.ttf", "Inter-Regular.ttf", "NotoSans-Regular.ttf"]
    )
    for fname in lib_candidates:
        fpath = FONTS_DIR / fname
        if fpath.exists():
            return str(fpath)
    win_candidates = ["arialbd.ttf", "segoeuib.ttf"] if is_bold else ["arial.ttf", "segoeui.ttf"]
    for fname in win_candidates:
        fpath = WINDOWS_FONT_DIR / fname
        if fpath.exists():
            return str(fpath)
    return None


def _pick_pil_font(size_px: int, is_bold: bool) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    ttf = _pick_ttf_path(is_bold)
    if ttf:
        try:
            return ImageFont.truetype(ttf, max(8, size_px))
        except Exception:
            pass
    return ImageFont.load_default()


def _sample_box_colors(img_rgb: np.ndarray, x0: int, y0: int, x1: int, y1: int) -> tuple[tuple[int, int, int], tuple[int, int, int], bool]:
    """Sample background color, foreground text color, and estimate bold weight from an image crop."""
    h, w, _ = img_rgb.shape
    bx0, by0 = max(0, x0 - 3), max(0, y0 - 3)
    bx1, by1 = min(w, x1 + 3), min(h, y1 + 3)
    crop = img_rgb[by0:by1, bx0:bx1]
    if crop.size == 0:
        return (255, 255, 255), (17, 24, 39), False

    # Border pixels give the background color
    top = crop[0, :, :]
    bot = crop[-1, :, :]
    left = crop[:, 0, :]
    right = crop[:, -1, :]
    border = np.concatenate([top, bot, left, right], axis=0)
    bg = np.median(border, axis=0).astype(int)
    bg_tuple = (int(bg[0]), int(bg[1]), int(bg[2]))

    # Inner crop pixels furthest from background color give the text foreground color
    ix0, iy0 = max(0, x0), max(0, y0)
    ix1, iy1 = min(w, x1), min(h, y1)
    inner = img_rgb[iy0:iy1, ix0:ix1]
    if inner.size == 0:
        return bg_tuple, (17, 24, 39), False

    flat = inner.reshape(-1, 3).astype(float)
    dists = np.linalg.norm(flat - bg.astype(float), axis=1)
    max_dist = float(np.max(dists)) if dists.size else 0.0
    if max_dist < 18.0:
        return bg_tuple, (17, 24, 39), False

    fg_mask = dists > max(20.0, max_dist * 0.45)
    fg_pixels = flat[fg_mask]
    if fg_pixels.size == 0:
        return bg_tuple, (17, 24, 39), False

    fg = np.median(fg_pixels, axis=0).astype(int)
    fg_tuple = (int(fg[0]), int(fg[1]), int(fg[2]))

    # Rough stroke density heuristic for bold vs regular
    fg_ratio = float(np.sum(fg_mask)) / float(len(dists))
    is_bold = fg_ratio > 0.24
    return bg_tuple, fg_tuple, is_bold


def extract_ocr_lines_from_image(img_path: str | Path) -> list[dict[str, Any]]:
    """Run RapidOCR on an image file and extract text lines + sampled color/size/weight."""
    ocr = _get_ocr()
    result, _ = ocr(str(img_path))
    if not result:
        return []

    pil_img = Image.open(str(img_path)).convert("RGB")
    img_np = np.array(pil_img)

    raw_lines: list[dict[str, Any]] = []
    for box, text, conf in result:
        xs = [int(pt[0]) for pt in box]
        ys = [int(pt[1]) for pt in box]
        x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
        bg_rgb, fg_rgb, is_bold = _sample_box_colors(img_np, x0, y0, x1, y1)
        box_h = max(8, y1 - y0)
        color_hex = f"#{fg_rgb[0]:02X}{fg_rgb[1]:02X}{fg_rgb[2]:02X}"
        raw_lines.append(
            {
                "text": str(text),
                "conf": round(float(conf), 3),
                "bbox": [x0, y0, x1, y1],
                "bg_rgb": bg_rgb,
                "fg_rgb": fg_rgb,
                "color": color_hex,
                "bold": is_bold,
                "font_px": max(10, int(round(box_h * 0.88))),
            }
        )

    # Cluster boxes into horizontal baseline bands (avoids integer-bucket boundary splits like y0=23 vs 24),
    # sort each band left-to-right, then merge tightly spaced words on the same baseline.
    raw_lines.sort(key=lambda ln: ((ln["bbox"][1] + ln["bbox"][3]) / 2.0, ln["bbox"][0]))
    bands: list[list[dict[str, Any]]] = []
    for ln in raw_lines:
        cy = (ln["bbox"][1] + ln["bbox"][3]) / 2.0
        ch = max(1, ln["bbox"][3] - ln["bbox"][1])
        placed = False
        for band in bands:
            b0 = band[0]
            b_cy = (b0["bbox"][1] + b0["bbox"][3]) / 2.0
            b_h = max(1, b0["bbox"][3] - b0["bbox"][1])
            if abs(cy - b_cy) <= min(ch, b_h) * 0.55 and 0.65 <= (ch / b_h) <= 1.55:
                band.append(ln)
                placed = True
                break
        if not placed:
            bands.append([ln])

    merged: list[dict[str, Any]] = []
    for band in bands:
        band.sort(key=lambda ln: ln["bbox"][0])
        for ln in band:
            if not merged:
                merged.append(ln)
                continue
            prev = merged[-1]
            px0, py0, px1, py1 = prev["bbox"]
            cx0, cy0, cx1, cy1 = ln["bbox"]
            ph = max(1, py1 - py0)
            ch = max(1, cy1 - cy0)
            p_cy = (py0 + py1) / 2.0
            c_cy = (cy0 + cy1) / 2.0
            gap_x = cx0 - px1
            same_band = abs(c_cy - p_cy) <= min(ph, ch) * 0.55 and 0.65 <= (ch / ph) <= 1.55
            if same_band and -12 <= gap_x <= max(ph, ch) * 0.85:
                sep = "" if (prev["text"].endswith(" ") or ln["text"].startswith(" ")) else " "
                # Deduplicate overlapping split edge characters when RapidOCR splits a word with slight x overlap
                t_cur = ln["text"]
                if gap_x < 0 and prev["text"] and t_cur and prev["text"][-1].lower() == t_cur[0].lower():
                    t_cur = t_cur[1:]
                prev["text"] = f"{prev['text']}{sep}{t_cur}"
                prev["bbox"] = [min(px0, cx0), min(py0, cy0), max(px1, cx1), max(py1, cy1)]
                prev["conf"] = round(min(prev["conf"], ln["conf"]), 3)
            else:
                merged.append(ln)
    return merged


def extract_image_structure(img_path: str | Path) -> dict[str, Any]:
    pil_img = Image.open(str(img_path))
    w, h = pil_img.size
    lines = extract_ocr_lines_from_image(img_path)
    styles: dict[str, dict[str, Any]] = {}
    for ln in lines:
        key = f"{ln['font_px']}|{ln['color']}|{ln['bold']}"
        if key not in styles:
            styles[key] = {
                "font": "OCR Matched Sans" + (" Bold" if ln["bold"] else ""),
                "size": round(ln["font_px"] * 0.75, 1),
                "color": ln["color"],
                "bold": ln["bold"],
                "italic": False,
            }
    return {
        "width": w,
        "height": h,
        "lines": lines,
        "text": "\n".join(ln["text"] for ln in lines),
        "styles_detected": list(styles.values())[:20],
    }


def _find_ocr_span(line_text: str, target: str, match_case: bool) -> tuple[int, int] | None:
    """Locate target in an OCR line, normalizing currency symbols and OCR '0'/'o' digit confusion."""
    if not target:
        return None
    for strict in ([True] if match_case else [True, False]):
        hay = line_text if strict else line_text.lower()
        needle = target if strict else target.lower()
        if needle.isdigit():
            # Prefer bounded numeric match so '500' does not match inside '633305001'
            m_b = re.search(rf"(?<![\dA-Za-z]){re.escape(needle)}(?![\dA-Za-z])", hay)
            if m_b:
                return (m_b.start(), m_b.end())
        idx = hay.find(needle)
        if idx != -1:
            return (idx, idx + len(target))

    # Numeric OCR '0' <-> 'o'/'O' confusion (e.g. 'INR: 5oo' when target is '500')
    if target.isdigit() and "0" in target:
        pat = "".join("[0oO]" if ch == "0" else ("[1lI]" if ch == "1" else re.escape(ch)) for ch in target)
        m_n = re.search(rf"(?<![\dA-Za-z]){pat}(?![\dA-Za-z])", line_text)
        if m_n:
            return (m_n.start(), m_n.end())

    stripped = re.sub(r"^(?:₹|Rs\.?\s*)", "", target).strip()
    if stripped and stripped != target:
        m = re.search(rf"(?:₹|Rs\.?|\?|R(?=\s*[\d]))?\s*{re.escape(stripped)}", line_text, flags=re.IGNORECASE)
        if m:
            return (m.start(), m.end())

    parts = target.split()
    if len(parts) > 1:
        flex = r"\s*".join(re.escape(p) for p in parts)
        m2 = re.search(flex, line_text, flags=re.IGNORECASE)
        if m2:
            return (m2.start(), m2.end())
    return None


def _word_clusters_for_line(img_np: np.ndarray, ln: dict[str, Any]) -> list[tuple[int, int]]:
    """Find dark-ink word horizontal clusters (cx0, cx1) in full-image pixel coordinates."""
    x0, y0, x1, y1 = ln["bbox"]
    h, w, _ = img_np.shape
    cx0, cy0 = max(0, int(x0)), max(0, int(y0))
    cx1, cy1 = min(w, int(x1)), min(h, int(y1))
    if cx1 <= cx0 or cy1 <= cy0:
        return []
    bg = np.array(ln["bg_rgb"], dtype=float)
    crop = img_np[cy0:cy1, cx0:cx1]
    dists = np.linalg.norm(crop.reshape(-1, 3).astype(float) - bg, axis=1).reshape(crop.shape[:2])
    has_ink = np.any(dists > 28.0, axis=0)
    gap_thresh = max(6, min(13, round(int(ln.get("font_px", 20)) * 0.19)))

    clusters: list[tuple[int, int]] = []
    in_c = False
    gap = 0
    c_start = 0
    last_ink = 0
    for i, flag in enumerate(has_ink):
        if flag:
            if not in_c:
                in_c = True
                c_start = i
            gap = 0
            last_ink = i
        elif in_c:
            gap += 1
            if gap >= gap_thresh:
                clusters.append((cx0 + c_start, cx0 + last_ink + 1))
                in_c = False
    if in_c:
        clusters.append((cx0 + c_start, cx0 + last_ink + 1))
    return clusters


def _rec_cluster_matches(img_np: np.ndarray, bounds: tuple[int, int], y0: int, y1: int, target: str) -> bool:
    """Verify via RapidOCR recognition whether an image slice matches the target token."""
    h, w, _ = img_np.shape
    pad_x, pad_y = 6, 6
    cx0, cy0 = max(0, bounds[0] - pad_x), max(0, y0 - pad_y)
    cx1, cy1 = min(w, bounds[1] + pad_x), min(h, y1 + pad_y)
    if cx1 <= cx0 or cy1 <= cy0:
        return False
    crop = img_np[cy0:cy1, cx0:cx1]
    try:
        res, _ = _get_ocr()(crop, use_det=False, use_cls=False, use_rec=True)
    except Exception:
        return False
    if not res:
        return False
    texts: list[str] = []
    for item in res:
        if isinstance(item, (list, tuple)):
            if len(item) >= 2 and isinstance(item[1], str):
                texts.append(item[1])
            elif len(item) >= 1 and isinstance(item[0], str):
                texts.append(item[0])
    joined = " ".join(texts).strip()
    return bool(joined and _find_ocr_span(joined, target, match_case=False) is not None)


def _measure_subslice(
    img_np: np.ndarray,
    ln: dict[str, Any],
    s_idx: int,
    e_idx: int,
    measure_font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    draw: ImageDraw.ImageDraw,
    target_hint: str = "",
) -> tuple[int, int, int, int, int, int, int, int | None]:
    """Compute exact sub-rectangle (sx0, sy0, sx1, sy1), est_px, ink_top, ink_bot, and next_c_x0."""
    x0, y0, x1, y1 = ln["bbox"]
    orig_text = ln["text"]
    font_px = int(ln["font_px"])
    box_w = max(1, x1 - x0)
    total_len = max(1.0, float(draw.textlength(orig_text, font=measure_font)))
    pre_len = float(draw.textlength(orig_text[:s_idx], font=measure_font))
    end_len = float(draw.textlength(orig_text[:e_idx], font=measure_font))

    sx0 = x0 + int(round((pre_len / total_len) * box_w))
    sx1 = x0 + int(round((end_len / total_len) * box_w))
    sx0 = max(x0, min(x1 - 2, sx0))
    sx1 = max(sx0 + 4, min(x1, sx1))

    sub_text = orig_text[s_idx:e_idx]
    tail_text = orig_text[e_idx:]
    sub_words = sub_text.split()
    clusters = _word_clusters_for_line(img_np, ln)

    snapped = False
    if clusters and not tail_text.strip() and 1 <= len(sub_words) <= len(clusters):
        # Right-anchored exact match for trailing text (immune to earlier garbled Hindi widths)
        rx0 = clusters[-len(sub_words)][0]
        rx1 = clusters[-1][1]
        exp_w = max(12.0, float(draw.textlength(sub_text, font=measure_font)))
        if 0.35 * exp_w <= (rx1 - rx0) <= 2.1 * exp_w:
            sx0, sx1 = rx0, rx1
            snapped = True

    if not snapped and clusters and sub_words:
        # Cluster verification around proportional midpoint for exact sub-token positioning
        g_mid = (sx0 + sx1) / 2.0
        k = len(sub_words)
        probe_target = target_hint or sub_text
        if k == 1 and len(clusters) >= 1:
            scored = sorted(
                [c for c in clusters if (len(sub_text) <= 1 or (c[1] - c[0]) >= max(8, font_px * 0.25))],
                key=lambda c: abs(((c[0] + c[1]) / 2.0) - g_mid),
            )
            nearby = [c for c in scored if abs(((c[0] + c[1]) / 2.0) - g_mid) <= max(160, font_px * 5.0)][:4]
            for c in nearby:
                if _rec_cluster_matches(img_np, c, y0, y1, probe_target):
                    sx0, sx1 = c[0], c[1]
                    snapped = True
                    break
        elif k >= 2 and len(clusters) >= k:
            wins = [(clusters[wi][0], clusters[wi + k - 1][1]) for wi in range(len(clusters) - k + 1)]
            wins.sort(key=lambda c: abs(((c[0] + c[1]) / 2.0) - g_mid))
            for w_bounds in wins[:4]:
                if abs(((w_bounds[0] + w_bounds[1]) / 2.0) - g_mid) > max(200, font_px * 6.0):
                    continue
                if _rec_cluster_matches(img_np, w_bounds, y0, y1, probe_target):
                    sx0, sx1 = w_bounds[0], w_bounds[1]
                    snapped = True
                    break

    # Measure actual ink vertical bounds in [sx0:sx1] so adjacent Devanagari matras don't inflate English size
    h, w, _ = img_np.shape
    cx0, cy0 = max(0, sx0), max(0, y0)
    cx1, cy1 = min(w, sx1), min(h, y1)
    bg = np.array(ln["bg_rgb"], dtype=float)
    crop = img_np[cy0:cy1, cx0:cx1]
    sy0, sy1 = y0, y1
    ink_top, ink_bot = y0 + 2, y1 - 2
    est_px = font_px
    if crop.size > 0:
        dists = np.linalg.norm(crop.reshape(-1, 3).astype(float) - bg, axis=1).reshape(crop.shape[:2])
        ys_ink = np.where(np.any(dists > 28.0, axis=1))[0]
        if ys_ink.size > 0:
            ink_top = cy0 + int(ys_ink[0])
            ink_bot = cy0 + int(ys_ink[-1])
            ink_h = max(8, ink_bot - ink_top + 1)
            sy0 = max(y0, ink_top - 2)
            sy1 = min(y1, ink_bot + 2)
            has_desc = any(ch in "gjpqy," for ch in sub_text)
            est_px = max(9, int(round(ink_h * (1.06 if has_desc else 1.32))))
    next_c_x0 = next((c[0] for c in clusters if c[0] >= sx1 - 1 and c[1] > sx1 + 2), None)
    return sx0, sy0, sx1, sy1, est_px, ink_top, ink_bot, next_c_x0


def _apply_edits_to_pil_image(
    pil_img: Image.Image,
    ocr_lines: list[dict[str, Any]],
    operations: list[EditOperation],
    dpi_scale: float = 1.0,
) -> tuple[Image.Image, list[AppliedChange]]:
    img = pil_img.convert("RGB")
    img_np = np.array(img)
    draw = ImageDraw.Draw(img)
    img_w, _ = img.size
    changes: list[AppliedChange] = []

    for op in operations:
        target = op.target
        if not target:
            continue

        matched: list[tuple[dict[str, Any], tuple[int, int]]] = []
        for ln in ocr_lines:
            span = _find_ocr_span(ln["text"], target, op.match_case)
            if span is not None:
                matched.append((ln, span))

        if not matched:
            changes.append(
                AppliedChange(
                    op=op.op,
                    target=target,
                    replacement=op.replacement,
                    locations=0,
                    preserved_style="N/A (OCR text not found)",
                )
            )
            continue

        if op.occurrence == "first":
            matched = matched[:1]
        elif op.occurrence == "last":
            matched = matched[-1:]

        applied = 0
        styles_used: list[str] = []

        for ln, (s_idx, e_idx) in matched:
            x0, y0, x1, y1 = ln["bbox"]
            bg_rgb = tuple(ln["bg_rgb"])
            fg_rgb = tuple(ln["fg_rgb"])
            is_bold = bool(ln["bold"])
            font_px = int(ln["font_px"])
            orig_text = ln["text"]

            if op.op == "insert_after":
                pil_font = _pick_pil_font(font_px, is_bold)
                line_h = max(int((y1 - y0) * 1.35), font_px + 6)
                draw.text((x0, y0 + line_h), op.replacement, font=pil_font, fill=fg_rgb)
                applied += 1
                styles_used.append(f"OCR Sans {round(font_px * 0.75 / dpi_scale, 1)}pt {ln['color']}")
                continue

            new_val = "" if op.op == "delete" else op.replacement
            full_line_replace = s_idx == 0 and e_idx == len(orig_text)
            if full_line_replace:
                updated_line = new_val
                pad = 2
                draw.rectangle([max(0, x0 - pad), max(0, y0 - pad), x1 + pad, y1 + pad], fill=bg_rgb)
                if updated_line:
                    pil_font = _pick_pil_font(font_px, is_bold)
                    bbox_new = draw.textbbox((0, 0), updated_line, font=pil_font)
                    new_w = bbox_new[2] - bbox_new[0]
                    draw_x = x0
                    if x1 > img_w * 0.65 and x0 > img_w * 0.50:
                        draw_x = max(0, x1 - new_w)
                    new_h = bbox_new[3] - bbox_new[1]
                    draw_y = y0 + max(0, ((y1 - y0) - new_h) // 2) - bbox_new[1]
                    draw.text((draw_x, draw_y), updated_line, font=pil_font, fill=fg_rgb)
                used_px = font_px
            else:
                # Sub-box replacement: erase & redraw ONLY the targeted substring (keeps Hindi/label prefix intact!)
                m_font = _pick_pil_font(font_px, is_bold)
                sx0, sy0, sx1, sy1, est_px, _, _, next_c_x0 = _measure_subslice(img_np, ln, s_idx, e_idx, m_font, draw, target_hint=target)
                suffix = orig_text[e_idx:]
                glue_punct = bool(suffix.strip()) and len(suffix.strip()) <= 2 and suffix.lstrip()[:1] in ("]", ")", "}", ".", ",", ";", ":")
                draw_str = (new_val + suffix) if glue_punct else new_val
                pil_font = _pick_pil_font(est_px, is_bold)
                new_str_w = int(draw.textlength(draw_str, font=pil_font)) if draw_str else 0
                if not glue_punct and next_c_x0 is not None and draw_str:
                    max_w_px = max(6, next_c_x0 - sx0 - 3)
                    if new_str_w > max_w_px:
                        est_px = max(8, int(round(est_px * (max_w_px / max(1, new_str_w)))))
                        pil_font = _pick_pil_font(est_px, is_bold)
                        new_str_w = int(draw.textlength(draw_str, font=pil_font))
                clear_x1 = max(sx1, sx0 + new_str_w)
                if not glue_punct and next_c_x0 is not None:
                    clear_x1 = min(clear_x1, next_c_x0 - 2)

                draw.rectangle([max(0, sx0 - 2), max(0, sy0 - 2), min(img_w, clear_x1 + 2), sy1 + 2], fill=bg_rgb)
                if draw_str:
                    bbox_new = draw.textbbox((0, 0), draw_str, font=pil_font)
                    new_h = bbox_new[3] - bbox_new[1]
                    draw_y = sy0 + max(0, ((sy1 - sy0) - new_h) // 2) - bbox_new[1]
                    draw.text((sx0, draw_y), draw_str, font=pil_font, fill=fg_rgb)
                used_px = est_px

            applied += 1
            styles_used.append(
                f"OCR {'Bold ' if is_bold else ''}{round(used_px * 0.75 / dpi_scale, 1)}pt {ln['color']}"
            )

        changes.append(
            AppliedChange(
                op=op.op,
                target=target,
                replacement=op.replacement,
                locations=applied,
                preserved_style=", ".join(dict.fromkeys(styles_used)) or "OCR style matched",
            )
        )

    return img, changes


def apply_image_operations(
    input_path: str | Path,
    output_path: str | Path,
    operations: list[EditOperation],
) -> list[AppliedChange]:
    lines = extract_ocr_lines_from_image(input_path)
    pil_img = Image.open(str(input_path))
    updated_img, changes = _apply_edits_to_pil_image(pil_img, lines, operations, dpi_scale=1.0)
    updated_img.save(str(output_path))
    return changes


def apply_ocr_to_pdf_page(
    page: fitz.Page,
    tmp_dir: Path,
    operations: list[EditOperation],
    dpi: int = 250,
) -> list[AppliedChange]:
    """Edit scanned or vector-outlined PDF pages via OCR.
    On vector-outlined pages (no full-page raster scan), selectively redact ONLY target sub-boxes
    and insert sharp vector text so surrounding text, Hindi scripts, and logos stay 100% untouched."""
    page_area = max(1.0, page.rect.width * page.rect.height)
    has_fullpage_raster = any(
        ((info["bbox"][2] - info["bbox"][0]) * (info["bbox"][3] - info["bbox"][1])) >= page_area * 0.55
        for info in page.get_image_info(xrefs=True)
    )

    pix = page.get_pixmap(dpi=dpi, alpha=False)
    tmp_img = tmp_dir / f"ocr_page_{page.number}.png"
    pix.save(str(tmp_img))
    lines = extract_ocr_lines_from_image(tmp_img)
    pil_img = Image.open(str(tmp_img)).convert("RGB")
    img_np = np.array(pil_img)
    scale = dpi / 72.0
    px_to_pt = 72.0 / dpi

    if not has_fullpage_raster:
        # Selective vector redaction + vector text insertion (preserves sharp vector outlines everywhere else)
        draw_meas = ImageDraw.Draw(pil_img)
        draw_tasks: list[dict[str, Any]] = []
        changes: list[AppliedChange] = []

        for op in operations:
            target = op.target
            if not target:
                continue
            matched: list[tuple[dict[str, Any], tuple[int, int]]] = []
            for ln in lines:
                span = _find_ocr_span(ln["text"], target, op.match_case)
                if span is not None:
                    matched.append((ln, span))

            if not matched:
                changes.append(
                    AppliedChange(
                        op=op.op,
                        target=target,
                        replacement=op.replacement,
                        locations=0,
                        preserved_style="N/A (OCR text not found)",
                    )
                )
                continue

            if op.occurrence == "first":
                matched = matched[:1]
            elif op.occurrence == "last":
                matched = matched[-1:]

            applied = 0
            styles_used: list[str] = []
            for ln, (s_idx, e_idx) in matched:
                x0, y0, x1, y1 = ln["bbox"]
                bg_float = tuple(round(c / 255.0, 3) for c in ln["bg_rgb"])
                fg_float = tuple(round(c / 255.0, 3) for c in ln["fg_rgb"])
                is_bold = bool(ln["bold"])
                font_px = int(ln["font_px"])
                orig_text = ln["text"]
                ttf_path = _pick_ttf_path(is_bold)
                fobj = fitz.Font(fontfile=ttf_path) if ttf_path else fitz.Font("helv")

                if op.op == "insert_after":
                    pt_sz = max(7.0, round(font_px * px_to_pt * 0.88, 1))
                    line_y = (y1 * px_to_pt) + pt_sz * 1.2
                    draw_tasks.append(
                        {
                            "text": op.replacement,
                            "origin": fitz.Point(x0 * px_to_pt, line_y),
                            "fontfile": ttf_path,
                            "fontsize": pt_sz,
                            "color": fg_float,
                        }
                    )
                    applied += 1
                    styles_used.append(f"Vector {pt_sz}pt {ln['color']}")
                    continue

                new_val = "" if op.op == "delete" else op.replacement
                full_line_replace = s_idx == 0 and e_idx == len(orig_text)
                if full_line_replace:
                    sx0, sy0, sx1, sy1, est_px = x0, y0, x1, y1, font_px
                    ink_top, ink_bot = y0 + 2, y1 - 2
                    next_c_x0 = None
                    glue_punct = False
                    sub_txt = orig_text
                    draw_str = new_val
                    pt_sz = max(6.5, round(est_px * px_to_pt * 0.85, 1))
                else:
                    m_font = _pick_pil_font(font_px, is_bold)
                    sx0, sy0, sx1, sy1, est_px, ink_top, ink_bot, next_c_x0 = _measure_subslice(
                        img_np, ln, s_idx, e_idx, m_font, draw_meas, target_hint=target
                    )
                    sub_txt = orig_text[s_idx:e_idx]
                    suffix = orig_text[e_idx:]
                    glue_punct = bool(suffix.strip()) and len(suffix.strip()) <= 2 and suffix.lstrip()[:1] in ("]", ")", "}", ".", ",", ";", ":")
                    draw_str = (new_val + suffix) if glue_punct else new_val
                    pt_sz = max(6.5, round(est_px * px_to_pt, 1))

                new_w_pt = fobj.text_length(draw_str, fontsize=pt_sz) if draw_str else 0.0
                if not glue_punct and next_c_x0 is not None and draw_str:
                    max_w_pt = max(6.0, (next_c_x0 * px_to_pt) - (sx0 * px_to_pt) - 1.5)
                    if new_w_pt > max_w_pt:
                        pt_sz = max(6.0, round(pt_sz * (max_w_pt / new_w_pt), 1))
                        new_w_pt = fobj.text_length(draw_str, fontsize=pt_sz)
                rx0 = max(0.0, sx0 * px_to_pt - 1.0)
                ry0 = max(0.0, sy0 * px_to_pt - 1.0)
                rx1 = min(page.rect.width, max(sx1 * px_to_pt, rx0 + new_w_pt) + 1.5)
                if not glue_punct and next_c_x0 is not None:
                    rx1 = min(rx1, next_c_x0 * px_to_pt - 0.6)
                ry1 = min(page.rect.height, sy1 * px_to_pt + 1.5)
                page.add_redact_annot(fitz.Rect(rx0, ry0, rx1, ry1), fill=bg_float)

                if draw_str:
                    has_desc = any(ch in "gjpqy," for ch in sub_txt)
                    baseline_y = (ink_top * px_to_pt + 0.72 * pt_sz) if has_desc else (ink_bot * px_to_pt)
                    draw_tasks.append(
                        {
                            "text": draw_str,
                            "origin": fitz.Point(sx0 * px_to_pt, baseline_y),
                            "fontfile": ttf_path,
                            "fontsize": pt_sz,
                            "color": fg_float,
                        }
                    )

                applied += 1
                styles_used.append(f"Selective Vector {pt_sz}pt {ln['color']}")

            changes.append(
                AppliedChange(
                    op=op.op,
                    target=target,
                    replacement=op.replacement,
                    locations=applied,
                    preserved_style=", ".join(dict.fromkeys(styles_used)) or "Matched style",
                )
            )

        if draw_tasks or any(c.locations > 0 for c in changes):
            page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE)
            for t in draw_tasks:
                kw: dict[str, Any] = {"fontsize": t["fontsize"], "color": t["color"]}
                if t.get("fontfile"):
                    kw["fontfile"] = t["fontfile"]
                    kw["fontname"] = "ocrv_" + Path(t["fontfile"]).stem[:14]
                else:
                    kw["fontname"] = "helv"
                page.insert_text(t["origin"], t["text"], **kw)

        tmp_img.unlink(missing_ok=True)
        return changes

    updated_img, changes = _apply_edits_to_pil_image(pil_img, lines, operations, dpi_scale=scale)

    if any(c.locations > 0 for c in changes):
        edited_img_path = tmp_dir / f"ocr_edited_{page.number}.png"
        updated_img.save(str(edited_img_path))
        rect = page.rect
        page.clean_contents()
        page.add_redact_annot(rect, fill=(1, 1, 1))
        page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_REMOVE)
        page.insert_image(rect, filename=str(edited_img_path))
        edited_img_path.unlink(missing_ok=True)

    tmp_img.unlink(missing_ok=True)
    return changes


def extract_ocr_lines_from_bytes(img_bytes: bytes, tmp_dir: Path, tag: str = "emb") -> tuple[tuple[int, int], list[dict[str, Any]]]:
    """Normalize raw embedded image bytes (RGB/RGBA/CMYK) to PNG and run RapidOCR."""
    with Image.open(io.BytesIO(img_bytes)) as im:
        norm = im.convert("RGB")
        w, h = norm.size
        tmp_png = tmp_dir / f"{tag}.png"
        norm.save(str(tmp_png))
    try:
        lines = extract_ocr_lines_from_image(tmp_png)
    finally:
        tmp_png.unlink(missing_ok=True)
    return (w, h), lines


def apply_ocr_to_embedded_pdf_images(
    doc: fitz.Document,
    tmp_dir: Path,
    operations: list[EditOperation],
) -> list[AppliedChange]:
    """Edit text inside embedded raster images on ANY PDF page (including mixed text+image pages)
    using page.replace_image(xref, ...), keeping surrounding vector text 100% untouched."""
    op_hits: dict[int, int] = {i: 0 for i in range(len(operations))}
    op_styles: dict[int, list[str]] = {i: [] for i in range(len(operations))}
    processed_xrefs: set[int] = set()

    for page_idx, page in enumerate(doc):
        page_ops = [
            (i, op)
            for i, op in enumerate(operations)
            if op.target and (op.page is None or op.page == (page_idx + 1))
        ]
        if not page_ops:
            continue

        for info in page.get_image_info(xrefs=True):
            xref = int(info.get("xref", 0))
            if xref <= 0 or xref in processed_xrefs:
                continue
            if int(info.get("width", 0)) < 24 or int(info.get("height", 0)) < 24:
                continue

            try:
                raw = doc.extract_image(xref)
            except Exception:
                continue
            if not raw or not raw.get("image"):
                continue

            tmp_img = tmp_dir / f"emb_{page_idx}_{xref}.png"
            with Image.open(io.BytesIO(raw["image"])) as im:
                pil_rgb = im.convert("RGB")
                pil_rgb.save(str(tmp_img))

            try:
                ocr_lines = extract_ocr_lines_from_image(tmp_img)
                matching_pairs = [
                    (i, op)
                    for i, op in page_ops
                    if any(_find_ocr_span(ln["text"], op.target, op.match_case) is not None for ln in ocr_lines)
                ]
                if not matching_pairs:
                    continue

                bbox = info.get("bbox", (0.0, 0.0, float(pil_rgb.width), float(pil_rgb.height)))
                box_w_pts = max(1.0, float(bbox[2] - bbox[0]))
                scale = float(pil_rgb.width) / box_w_pts
                updated_img, img_changes = _apply_edits_to_pil_image(
                    pil_rgb, ocr_lines, [op for _, op in matching_pairs], dpi_scale=scale
                )
                if any(c.locations > 0 for c in img_changes):
                    edited_path = tmp_dir / f"emb_edited_{page_idx}_{xref}.png"
                    updated_img.save(str(edited_path))
                    page.replace_image(xref, filename=str(edited_path))
                    page.clean_contents()
                    edited_path.unlink(missing_ok=True)
                    processed_xrefs.add(xref)
                    for (orig_i, _), ch in zip(matching_pairs, img_changes):
                        if ch.locations > 0:
                            op_hits[orig_i] += ch.locations
                            op_styles[orig_i].append(f"{ch.preserved_style} (embedded image #{xref})")
            finally:
                tmp_img.unlink(missing_ok=True)

    all_changes: list[AppliedChange] = []
    for i, op in enumerate(operations):
        if op_hits[i] > 0:
            all_changes.append(
                AppliedChange(
                    op=op.op,
                    target=op.target,
                    replacement=op.replacement,
                    locations=op_hits[i],
                    preserved_style=", ".join(dict.fromkeys(op_styles[i])) or "Embedded Image OCR",
                )
            )
    return all_changes

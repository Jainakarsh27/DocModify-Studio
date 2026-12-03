from __future__ import annotations

from pathlib import Path
from typing import Any

from pptx import Presentation

from app.models import AppliedChange, EditOperation


def _describe_pptx_run(run) -> str:
    font = run.font
    parts: list[str] = []
    if font.name:
        parts.append(font.name)
    if font.size:
        parts.append(f"{font.size.pt:.1f}pt")
    if font.color and getattr(font.color, "rgb", None):
        parts.append(f"#{font.color.rgb}")
    if font.bold:
        parts.append("Bold")
    if font.italic:
        parts.append("Italic")
    return " ".join(parts) if parts else "Slide Master Style"


def _iter_slide_paragraphs(slide):
    for shape in slide.shapes:
        if shape.has_text_frame:
            for p in shape.text_frame.paragraphs:
                yield p
        if shape.has_table:
            for row in shape.table.rows:
                for cell in row.cells:
                    for p in cell.text_frame.paragraphs:
                        yield p


def extract_pptx_structure(pptx_path: str | Path) -> dict[str, Any]:
    prs = Presentation(str(pptx_path))
    slides_data: list[dict[str, Any]] = []
    text_lines: list[str] = []

    for idx, slide in enumerate(prs.slides):
        items: list[dict[str, Any]] = []
        for p in _iter_slide_paragraphs(slide):
            if not p.text.strip():
                continue
            text_lines.append(f"[Slide {idx + 1}] {p.text}")
            runs_info = []
            for r in p.runs:
                if not r.text:
                    continue
                font = r.font
                color_hex = "#111827"
                try:
                    if font.color and font.color.rgb:
                        color_hex = f"#{font.color.rgb}"
                except Exception:
                    pass
                runs_info.append(
                    {
                        "text": r.text,
                        "font": font.name or "Calibri",
                        "size": round(font.size.pt, 1) if font.size else 16.0,
                        "color": color_hex,
                        "bold": bool(font.bold),
                        "italic": bool(font.italic),
                    }
                )
            items.append({"text": p.text, "runs": runs_info})
        slides_data.append({"slide": idx + 1, "items": items})

    return {
        "slide_count": len(slides_data),
        "slides": slides_data,
        "text": "\n".join(text_lines),
        "styles_detected": [{"font": "Slide Theme & Run Styles", "size": 16.0, "color": "#111827"}],
    }


def apply_pptx_operations(
    input_path: str | Path,
    output_path: str | Path,
    operations: list[EditOperation],
) -> list[AppliedChange]:
    prs = Presentation(str(input_path))
    changes: list[AppliedChange] = []

    for op in operations:
        target = op.target
        if not target:
            continue
        new_val = "" if op.op == "delete" else op.replacement
        applied = 0
        styles: list[str] = []

        matches = []
        for strict in ([True] if op.match_case else [True, False]):
            matches.clear()
            needle = target if strict else target.lower()
            for s_idx, slide in enumerate(prs.slides):
                if op.page is not None and (s_idx + 1) != op.page:
                    continue
                for p in _iter_slide_paragraphs(slide):
                    full = "".join(r.text or "" for r in p.runs)
                    hay = full if strict else full.lower()
                    pos = 0
                    while True:
                        hit = hay.find(needle, pos)
                        if hit == -1:
                            break
                        matches.append((p, hit, hit + len(needle)))
                        pos = hit + max(1, len(needle))
            if matches:
                break

        if op.occurrence == "first":
            matches = matches[:1]
        elif op.occurrence == "last":
            matches = matches[-1:]

        by_para: dict[int, tuple[Any, list[tuple[int, int]]]] = {}
        for p, s, e in matches:
            pid = id(p._p)
            if pid not in by_para:
                by_para[pid] = (p, [])
            by_para[pid][1].append((s, e))

        for p, spans in by_para.values():
            for s, e in sorted(spans, key=lambda x: x[0], reverse=True):
                cursor = 0
                replaced = False
                for r in p.runs:
                    txt = r.text or ""
                    r_start, r_end = cursor, cursor + len(txt)
                    cursor = r_end
                    if r_end <= s or r_start >= e:
                        continue
                    ls = max(0, s - r_start)
                    le = min(len(txt), e - r_start)
                    if not replaced:
                        styles.append(_describe_pptx_run(r))
                        r.text = txt[:ls] + new_val + txt[le:]
                        replaced = True
                    else:
                        r.text = txt[:ls] + txt[le:]
                applied += 1

        changes.append(
            AppliedChange(
                op=op.op,
                target=target,
                replacement=op.replacement,
                locations=applied,
                preserved_style=", ".join(dict.fromkeys(styles)) or "Slide run style preserved",
            )
        )

    prs.save(str(output_path))
    return changes

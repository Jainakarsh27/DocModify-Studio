from __future__ import annotations

from copy import deepcopy
from pathlib import Path
from typing import Any

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph

from app.models import AppliedChange, EditOperation


def _iter_all_paragraphs(doc: Document) -> list[Paragraph]:
    """Collect paragraphs from body, tables (recursively), headers, and footers."""
    paragraphs: list[Paragraph] = []

    def walk_table(table) -> None:
        for row in table.rows:
            for cell in row.cells:
                paragraphs.extend(cell.paragraphs)
                for nested in cell.tables:
                    walk_table(nested)

    paragraphs.extend(doc.paragraphs)
    for tbl in doc.tables:
        walk_table(tbl)

    for section in doc.sections:
        for container in (
            section.header,
            section.first_page_header,
            section.even_page_header,
            section.footer,
            section.first_page_footer,
            section.even_page_footer,
        ):
            if container is None:
                continue
            paragraphs.extend(container.paragraphs)
            for tbl in container.tables:
                walk_table(tbl)

    return paragraphs


def _describe_run_style(run) -> str:
    font = run.font
    parts: list[str] = []
    if font.name:
        parts.append(font.name)
    if font.size:
        parts.append(f"{font.size.pt:.1f}pt")
    if font.color and font.color.rgb:
        parts.append(f"#{font.color.rgb}")
    if run.bold:
        parts.append("Bold")
    if run.italic:
        parts.append("Italic")
    return " ".join(parts) if parts else "Inherited Docx Style"


def _find_matches(text: str, target: str, match_case: bool) -> list[tuple[int, int]]:
    if not target:
        return []
    haystack = text if match_case else text.lower()
    needle = target if match_case else target.lower()
    out: list[tuple[int, int]] = []
    idx = 0
    while True:
        pos = haystack.find(needle, idx)
        if pos == -1:
            break
        out.append((pos, pos + len(needle)))
        idx = pos + max(1, len(needle))
    return out


def _replace_span_in_paragraph(paragraph: Paragraph, start: int, end: int, replacement: str) -> str:
    """Replace [start, end) across paragraph runs while preserving exact XML w:rPr formatting."""
    runs = paragraph.runs
    if not runs:
        return "Default Paragraph Style"

    offsets: list[tuple[int, int, Any]] = []
    cursor = 0
    for r in runs:
        txt = r.text or ""
        offsets.append((cursor, cursor + len(txt), r))
        cursor += len(txt)

    primary_style = "Inherited Docx Style"
    replaced = False

    for r_start, r_end, run in offsets:
        if r_end <= start or r_start >= end:
            continue
        txt = run.text or ""
        local_s = max(0, start - r_start)
        local_e = min(len(txt), end - r_start)
        if not replaced:
            primary_style = _describe_run_style(run)
            run.text = txt[:local_s] + replacement + txt[local_e:]
            replaced = True
        else:
            run.text = txt[:local_s] + txt[local_e:]

    return primary_style


def _insert_paragraph_after(anchor_p: Paragraph, text: str) -> str:
    """Insert a new paragraph immediately after anchor_p, cloning its pPr and primary run rPr."""
    new_p_el = OxmlElement("w:p")

    # Copy paragraph properties (alignment, spacing, indentation, list numbering)
    pPr = anchor_p._p.find(qn("w:pPr"))
    if pPr is not None:
        new_p_el.append(deepcopy(pPr))

    new_r_el = OxmlElement("w:r")
    style_desc = "Inherited Docx Style"
    if anchor_p.runs:
        template_run = anchor_p.runs[0]
        style_desc = _describe_run_style(template_run)
        rPr = template_run._r.find(qn("w:rPr"))
        if rPr is not None:
            new_r_el.append(deepcopy(rPr))

    t_el = OxmlElement("w:t")
    t_el.set(qn("xml:space"), "preserve")
    t_el.text = text
    new_r_el.append(t_el)
    new_p_el.append(new_r_el)

    anchor_p._p.addnext(new_p_el)
    return style_desc


def extract_docx_structure(docx_path: str | Path) -> dict[str, Any]:
    """Extract styled paragraphs and tables for AI planning and rich frontend preview."""
    doc = Document(str(docx_path))
    blocks: list[dict[str, Any]] = []
    plain_lines: list[str] = []
    styles_seen: dict[str, dict[str, Any]] = {}

    def serialize_paragraph(p: Paragraph) -> dict[str, Any]:
        runs_data = []
        for r in p.runs:
            if not r.text:
                continue
            font = r.font
            color_hex = f"#{font.color.rgb}" if (font.color and font.color.rgb) else "#111827"
            size_pt = round(font.size.pt, 1) if font.size else 11.0
            fname = font.name or "Calibri"
            style_key = f"{fname}|{size_pt}|{color_hex}|{bool(r.bold)}|{bool(r.italic)}"
            if style_key not in styles_seen:
                styles_seen[style_key] = {
                    "font": fname,
                    "size": size_pt,
                    "color": color_hex,
                    "bold": bool(r.bold),
                    "italic": bool(r.italic),
                }
            runs_data.append(
                {
                    "text": r.text,
                    "font": fname,
                    "size": size_pt,
                    "color": color_hex,
                    "bold": bool(r.bold),
                    "italic": bool(r.italic),
                    "underline": bool(r.underline),
                }
            )
        align_map = {0: "left", 1: "center", 2: "right", 3: "justify"}
        align = align_map.get(p.alignment, "left") if p.alignment is not None else "left"
        return {
            "type": "paragraph",
            "text": p.text,
            "align": align,
            "style_name": p.style.name if p.style else "Normal",
            "runs": runs_data,
        }

    # Walk body children in exact document order
    body_para_map = {p._p: p for p in doc.paragraphs}
    body_tbl_map = {t._tbl: t for t in doc.tables}

    for child in doc.element.body:
        if child in body_para_map:
            p = body_para_map[child]
            if p.text.strip():
                plain_lines.append(p.text)
            blocks.append(serialize_paragraph(p))
        elif child in body_tbl_map:
            tbl = body_tbl_map[child]
            rows_data = []
            for row in tbl.rows:
                row_cells = []
                row_texts = []
                for cell in row.cells:
                    cell_paras = [serialize_paragraph(cp) for cp in cell.paragraphs]
                    row_cells.append(cell_paras)
                    row_texts.append(cell.text.strip())
                rows_data.append(row_cells)
                if any(row_texts):
                    plain_lines.append(" | ".join(row_texts))
            blocks.append({"type": "table", "rows": rows_data})

    return {
        "paragraph_count": len(doc.paragraphs),
        "table_count": len(doc.tables),
        "text": "\n".join(plain_lines),
        "blocks": blocks,
        "styles_detected": list(styles_seen.values())[:25],
    }


def apply_docx_operations(
    input_path: str | Path,
    output_path: str | Path,
    operations: list[EditOperation],
) -> list[AppliedChange]:
    """Apply exact run-level edits to a Word (.docx) document."""
    doc = Document(str(input_path))
    changes: list[AppliedChange] = []

    for op in operations:
        target = op.target
        if not target:
            continue

        paragraphs = _iter_all_paragraphs(doc)
        # Collect matches: list of (paragraph, start, end)
        matches: list[tuple[Paragraph, int, int]] = []
        for strict in ([True] if op.match_case else [True, False]):
            matches.clear()
            for p in paragraphs:
                full_text = "".join(r.text or "" for r in p.runs)
                for s, e in _find_matches(full_text, target, strict):
                    matches.append((p, s, e))
            if matches:
                break

        if not matches:
            changes.append(
                AppliedChange(
                    op=op.op,
                    target=target,
                    replacement=op.replacement,
                    locations=0,
                    preserved_style="N/A (target text not found in Word document)",
                )
            )
            continue

        if op.occurrence == "first":
            selected = [matches[0]]
        elif op.occurrence == "last":
            selected = [matches[-1]]
        elif isinstance(op.occurrence, int) and op.occurrence >= 1:
            idx = op.occurrence - 1
            selected = [matches[idx]] if idx < len(matches) else []
        else:
            selected = matches

        styles_used: list[str] = []
        applied = 0

        if op.op == "insert_after":
            seen_p: set[int] = set()
            for p, _, _ in selected:
                if id(p._p) in seen_p:
                    continue
                seen_p.add(id(p._p))
                style_desc = _insert_paragraph_after(p, op.replacement)
                styles_used.append(style_desc)
                applied += 1
        else:
            new_val = "" if op.op == "delete" else op.replacement
            # Process in reverse order per paragraph so offsets stay valid
            by_para: dict[int, tuple[Paragraph, list[tuple[int, int]]]] = {}
            for p, s, e in selected:
                pid = id(p._p)
                if pid not in by_para:
                    by_para[pid] = (p, [])
                by_para[pid][1].append((s, e))

            for p, spans in by_para.values():
                for s, e in sorted(spans, key=lambda x: x[0], reverse=True):
                    style_desc = _replace_span_in_paragraph(p, s, e, new_val)
                    styles_used.append(style_desc)
                    applied += 1

        changes.append(
            AppliedChange(
                op=op.op,
                target=target,
                replacement=op.replacement,
                locations=applied,
                preserved_style=", ".join(dict.fromkeys(styles_used)) or "Run XML style preserved",
            )
        )

    doc.save(str(output_path))
    return changes

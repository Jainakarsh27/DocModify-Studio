from __future__ import annotations

from pathlib import Path
from typing import Any

import openpyxl

from app.models import AppliedChange, EditOperation


def _cell_style_summary(cell) -> str:
    parts: list[str] = []
    if cell.font:
        if cell.font.name:
            parts.append(cell.font.name)
        if cell.font.size:
            parts.append(f"{cell.font.size}pt")
        if cell.font.color and cell.font.color.rgb:
            parts.append(f"#{str(cell.font.color.rgb)[-6:]}")
        if cell.font.bold:
            parts.append("Bold")
    if cell.number_format and cell.number_format != "General":
        parts.append(f"fmt:{cell.number_format}")
    return " ".join(parts) if parts else "Preserved Cell Style"


def _coerce_value(raw: str, original: Any) -> Any:
    if isinstance(original, (int, float)):
        cleaned = raw.replace(",", "").strip()
        try:
            if "." in cleaned:
                return float(cleaned)
            return int(cleaned)
        except ValueError:
            return raw
    return raw


def extract_xlsx_structure(xlsx_path: str | Path) -> dict[str, Any]:
    wb = openpyxl.load_workbook(str(xlsx_path), data_only=False)
    sheets: list[dict[str, Any]] = []
    text_lines: list[str] = []

    for name in wb.sheetnames:
        ws = wb[name]
        rows: list[list[dict[str, Any]]] = []
        max_r = min(ws.max_row or 0, 100)
        max_c = min(ws.max_column or 0, 26)
        for r_idx in range(1, max_r + 1):
            row_cells: list[dict[str, Any]] = []
            row_strs: list[str] = []
            for c_idx in range(1, max_c + 1):
                cell = ws.cell(row=r_idx, column=c_idx)
                val = "" if cell.value is None else str(cell.value)
                color_hex = "#111827"
                if cell.font and cell.font.color and cell.font.color.rgb:
                    rgb_str = str(cell.font.color.rgb)
                    if len(rgb_str) >= 6:
                        color_hex = f"#{rgb_str[-6:]}"
                bg_hex = None
                if cell.fill and cell.fill.fill_type == "solid" and cell.fill.start_color and cell.fill.start_color.rgb:
                    bg_str = str(cell.fill.start_color.rgb)
                    if len(bg_str) >= 6 and bg_str[-6:] != "000000":
                        bg_hex = f"#{bg_str[-6:]}"
                row_cells.append(
                    {
                        "coord": cell.coordinate,
                        "value": val,
                        "bold": bool(cell.font and cell.font.bold),
                        "color": color_hex,
                        "bg": bg_hex,
                    }
                )
                row_strs.append(f"{cell.coordinate}:{val}" if val else "")
            rows.append(row_cells)
            non_empty = [s for s in row_strs if s]
            if non_empty:
                text_lines.append(f"[{name}] " + " | ".join(non_empty))
        sheets.append({"name": name, "rows": rows})

    wb.close()
    return {
        "sheet_count": len(sheets),
        "sheets": sheets,
        "text": "\n".join(text_lines),
        "styles_detected": [{"font": "Workbook Native Cell Styles", "size": 11.0, "color": "#111827"}],
    }


def apply_xlsx_operations(
    input_path: str | Path,
    output_path: str | Path,
    operations: list[EditOperation],
) -> list[AppliedChange]:
    wb = openpyxl.load_workbook(str(input_path))
    changes: list[AppliedChange] = []

    for op in operations:
        applied = 0
        styles: list[str] = []

        if op.op == "update_cell" and op.cell:
            target_sheets = [wb[op.sheet_name]] if (op.sheet_name and op.sheet_name in wb.sheetnames) else [wb.active]
            for ws in target_sheets:
                cell = ws[op.cell.upper()]
                styles.append(_cell_style_summary(cell))
                cell.value = _coerce_value(op.replacement, cell.value)
                applied += 1
        else:
            target = op.target
            if target:
                new_val = "" if op.op == "delete" else op.replacement
                sheets = [wb[op.sheet_name]] if (op.sheet_name and op.sheet_name in wb.sheetnames) else [wb[s] for s in wb.sheetnames]
                matched_cells = []
                for strict in ([True] if op.match_case else [True, False]):
                    matched_cells.clear()
                    needle = target if strict else target.lower()
                    for ws in sheets:
                        for row in ws.iter_rows():
                            for cell in row:
                                if cell.value is None:
                                    continue
                                s_val = str(cell.value)
                                hay = s_val if strict else s_val.lower()
                                if needle in hay:
                                    matched_cells.append(cell)
                    if matched_cells:
                        break

                if op.occurrence == "first":
                    matched_cells = matched_cells[:1]
                elif op.occurrence == "last":
                    matched_cells = matched_cells[-1:]

                for cell in matched_cells:
                    styles.append(_cell_style_summary(cell))
                    orig = cell.value
                    s_val = str(orig)
                    if s_val == target or (not op.match_case and s_val.lower() == target.lower()):
                        cell.value = _coerce_value(new_val, orig)
                    else:
                        idx = s_val.find(target) if op.match_case else s_val.lower().find(target.lower())
                        if idx != -1:
                            cell.value = s_val[:idx] + new_val + s_val[idx + len(target):]
                    applied += 1

        changes.append(
            AppliedChange(
                op=op.op,
                target=op.cell or op.target,
                replacement=op.replacement,
                locations=applied,
                preserved_style=", ".join(dict.fromkeys(styles)) or "Cell formatting preserved",
            )
        )

    wb.save(str(output_path))
    wb.close()
    return changes

# Project Rules & Verification Checks (`kkiioo` — AI Document Studio)

1. **Exact Format Preservation ("Same-to-Same" Rule)**:
   - **PDF**: Never flatten or re-render entire pages as lossy images when editing text. Extract exact span font, size, color, flags, origin, and background fill color; redact cleanly and re-insert using matching font metrics.
   - **Word (`.docx`)**: Edit at the XML run (`w:r`) level so `w:rPr` (font family, size, color, bold, italic, underline) and table/header/footer structures remain intact.
   - **Excel (`.xlsx`)**: Preserve `cell.font`, `cell.fill`, `cell.border`, `cell.alignment`, and `cell.number_format`.
   - **PowerPoint (`.pptx`)**: Preserve `run.font` attributes across shapes and table cells.

2. **UI Layout Contract**:
   - Main/Left pane: Clean iLovePDF-inspired light workspace (hero, category filter pills, tool grid, and live document preview/tool runner).
   - Right pane: Antigravity IDE-inspired dark assistant sidebar (`#18191c` / `#1e1f22`) with file attachment chip, prompt composer, model selector, and circular blue submit button.

3. **Reliability & Verification**:
   - Every edit endpoint must work both with an OpenAI API key and via the deterministic smart fallback parser when no API key is provided.
   - After implementation, run backend unit/integration tests covering PDF, DOCX, XLSX, PPTX edits and PDF tools (Merge/Split/Compress/Convert), plus frontend typecheck/build and live browser verification.

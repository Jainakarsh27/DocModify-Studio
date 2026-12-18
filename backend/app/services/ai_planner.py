from __future__ import annotations

import difflib
import json
import os
import re
from typing import Any

import httpx
from openai import OpenAI

from app.models import DocType, EditOperation


SYSTEM_PROMPT = """You are an ultra-precise Document Editing Planner.
Given the extracted text/structure of a user's document (PDF, Word, Excel, PowerPoint, or Image) and a natural-language edit instruction, produce an exact JSON plan of edit operations that will be executed while preserving the original font family, font size, font color, and layout.

Output strictly valid JSON with this schema:
{
  "summary": "1-sentence summary of the planned changes",
  "operations": [
    {
      "op": "replace" | "insert_after" | "delete" | "update_cell",
      "target": "EXACT substring present in the document (verbatim!)",
      "replacement": "new text/number/line",
      "occurrence": "all" | "first" | "last",
      "page": null | 1,
      "sheet_name": null | "Sheet1",
      "cell": null | "B4",
      "match_case": false
    }
  ]
}"""


NOISE_PREFIX_RE = re.compile(
    r"^(?:and|then|also|the|this|my|in\s+words|wording|name|person|customer|rider|driver|client|amount|total|price|fare|fee|value|number|no\.?|date|time|text|line|word|address|title|heading|field|entry|label|item|called|named|is|of|too)\s+",
    flags=re.I,
)


def _strip_quotes(val: str) -> str:
    val = val.strip()
    if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
        return val[1:-1]
    return val


def _resolve_target_in_doc(raw_target: str, doc_text: str) -> str:
    """Resolve natural phrasing like 'the name arzoo' or 'booking fee 85.00' to exact doc substring."""
    cand = raw_target.strip()
    if not cand:
        return cand

    doc_lower = doc_text.lower()
    if cand.lower() in doc_lower:
        idx = doc_lower.find(cand.lower())
        return doc_text[idx : idx + len(cand)]

    stripped = cand
    for _ in range(5):
        nxt = NOISE_PREFIX_RE.sub("", stripped).strip()
        if nxt == stripped:
            break
        stripped = nxt
        if stripped and stripped.lower() in doc_lower:
            idx = doc_lower.find(stripped.lower())
            return doc_text[idx : idx + len(stripped)]

    words = stripped.split()
    # 1. Exact tail slice keeping at least 2 words (strips leftover multi-word instruction prefixes)
    for start_i in range(1, max(1, len(words) - 1)):
        sub = " ".join(words[start_i:]).strip()
        if len(sub) >= 2 and sub.lower() in doc_lower:
            idx = doc_lower.find(sub.lower())
            return doc_text[idx : idx + len(sub)]

    # 2. Fuzzy sliding-window fallback for minor typos (e.g. "five hundred rupeed only" -> "Five Hundred Rupees only")
    if len(words) >= 2:
        for start_i in range(0, min(2, len(words) - 1)):
            probe_words = words[start_i:]
            best_ratio = 0.0
            best_match = ""
            cand_low = " ".join(probe_words).lower()
            for line in doc_text.splitlines():
                l_words = line.strip().split()
                if len(l_words) < len(probe_words):
                    continue
                for wi in range(0, len(l_words) - len(probe_words) + 1):
                    win = " ".join(l_words[wi : wi + len(probe_words)])
                    ratio = difflib.SequenceMatcher(None, cand_low, win.lower()).ratio()
                    if ratio > best_ratio:
                        best_ratio = ratio
                        best_match = win
            threshold = 0.80 if start_i == 0 else 0.85
            if best_ratio >= threshold and best_match:
                return best_match

    # 3. Single trailing token exact match (e.g. "rider John" -> "John") only if fuzzy didn't match
    if len(words) >= 2:
        last_tok = words[-1].strip()
        if len(last_tok) >= 2 and last_tok.lower() in doc_lower:
            idx = doc_lower.find(last_tok.lower())
            return doc_text[idx : idx + len(last_tok)]

    return stripped


def _find_value_near_label(doc_text: str, label: str) -> str | None:
    """Locate the current value next to (or right below) a label, or infer generic 'amount'/'name' targets."""
    clean_label = re.sub(r"^(?:the|my|this)\s+", "", label.strip(), flags=re.I)
    if not clean_label:
        return None

    low = clean_label.lower()
    is_money_label = low in (
        "amount",
        "total",
        "total amount",
        "price",
        "final price",
        "final amount",
        "fare",
        "total fare",
        "bill",
        "grand total",
        "amount payable",
        "net payable",
        "balance due",
    )
    lines = doc_text.splitlines()
    for i, line in enumerate(lines):
        if clean_label.lower() in line.lower():
            idx = line.lower().find(clean_label.lower())
            after = line[idx + len(clean_label) :].strip()
            after = re.sub(r"^[\s:=\-]+", "", after)
            if after:
                if is_money_label:
                    m_curr = re.search(r"([₹$€£]\s?[\d,]+(?:\.\d+)?)", after)
                    if m_curr:
                        return m_curr.group(1)
                if "|" in after:
                    parts = [p.strip() for p in after.split("|") if p.strip()]
                    if parts:
                        cand = re.sub(r"^[A-Z]+\d+:", "", parts[0])
                        if cand:
                            return cand
                return after
            if i + 1 < len(lines) and lines[i + 1].strip():
                return lines[i + 1].strip()

    # Smart generic aliases when user says "change amount to X" or "change total to X"
    if is_money_label:
        for i, line in enumerate(lines):
            if re.search(r"\b(?:total|amount|grand total|balance due)\b", line, flags=re.I):
                m_curr = re.search(r"([₹$€£]\s?[\d,]+(?:\.\d+)?)", line)
                if m_curr:
                    return m_curr.group(1)
                if i + 1 < len(lines):
                    m_next = re.search(r"([₹$€£]\s?[\d,]+(?:\.\d+)?)", lines[i + 1])
                    if m_next:
                        return m_next.group(1)
        # Fallback to first currency value in doc
        m_any = re.search(r"([₹$€£]\s?[\d,]+(?:\.\d+)?)", doc_text)
        if m_any:
            return m_any.group(1)

    if low in ("name", "customer name", "client name", "rider name", "user name"):
        for line in lines:
            m_greeting = re.search(r"(?:thanks for riding|hello|dear|hi|billed to|client|name)\s*[,:\-]?\s*([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)", line, flags=re.I)
            if m_greeting:
                return m_greeting.group(1).strip()

    if low in ("distance", "trip distance", "ride distance", "km", "total distance"):
        m_dist = re.search(r"\b(\d+(?:\.\d+)?\s*(?:km|kms|kilometers?|mi|miles?))\b", doc_text, flags=re.I)
        if m_dist:
            return m_dist.group(1)

    if low in ("time", "duration", "trip time", "ride time", "travel time", "total time"):
        m_dur = re.search(r"\b(\d+(?:\.\d+)?\s*(?:mins?|minutes?|hrs?|hours?)(?:\s+\d+\s*(?:mins?|minutes?|sec|seconds?))?)\b", doc_text, flags=re.I)
        if m_dur:
            return m_dur.group(1)
        m_clock = re.search(r"\b(\d{1,2}:\d{2}(?:\s*[AP]M)?)\b", doc_text, flags=re.I)
        if m_clock:
            return m_clock.group(1)

    return None


def _preserve_currency_prefix(target_val: str, replacement_val: str) -> str:
    """If target starts with ₹/$ and user passed plain number like 1567.09, keep currency symbol."""
    m_curr = re.match(r"^([₹$€£]\s*)", target_val)
    if m_curr and replacement_val and replacement_val[0].isdigit():
        return m_curr.group(1) + replacement_val
    return replacement_val


def _parse_number(val: str) -> float | None:
    cleaned = re.sub(r"[^\d.]", "", val.replace(",", ""))
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _format_currency_value(template_str: str, value: float) -> str:
    """Format a numeric value using the currency symbol, sign, commas, and decimal precision of template_str."""
    has_decimals = "." in template_str
    m_prefix = re.match(r"^([+\-−]?\s*[₹$€£]?\s*)", template_str)
    prefix = m_prefix.group(1) if m_prefix else ""
    if has_decimals:
        dec_part = template_str.split(".")[-1]
        dec_len = len(re.sub(r"\D", "", dec_part)) or 2
        formatted = f"{value:,.{dec_len}f}" if "," in template_str else f"{value:.{dec_len}f}"
    else:
        formatted = f"{round(value):,}" if "," in template_str else f"{round(value)}"
    return f"{prefix}{formatted}"


def _format_scaled_currency(original_str: str, ratio: float) -> str:
    """Scale a currency/numeric string by ratio while preserving symbol, sign, and decimal places."""
    num = _parse_number(original_str)
    if num is None:
        return original_str
    return _format_currency_value(original_str, num * ratio)


def _build_proportional_price_ops(
    doc_text: str, old_total_str: str, new_total_str: str
) -> list[EditOperation]:
    """Proportionally recalculate fare/discount/fees and enforce 5% total GST+SGST+CGST."""
    old_num = _parse_number(old_total_str)
    new_num = _parse_number(new_total_str)
    if not old_num or not new_num or old_num <= 0 or abs(old_num - new_num) < 1e-6:
        return []

    ratio = new_num / old_num
    price_label_re = re.compile(
        r"\b(?:trip\s*charge|trip\s*fare|paid\s*to\s*airport|airport(?:\s*fee|\s*charge)?|"
        r"fare|base\s*fare|ride\s*fare|distance\s*fare|time\s*fare|subtotal|sub\s*total|"
        r"discount|promotion|promo|coupon|service\s*charge|"
        r"convenience\s*fee|platform\s*fee|booking\s*fee|toll|tolls|surcharge|tip|waiting\s*charge|rounding)\b",
        flags=re.I,
    )
    split_gst_re = re.compile(r"\b(?:cgst|sgst)\b", flags=re.I)
    total_gst_re = re.compile(r"\b(?:gst|igst)\b", flags=re.I)
    curr_re = re.compile(r"([+\-−]?\s*[₹$€£]\s*[\d,]+(?:\.\d+)?)")
    ops: list[EditOperation] = []
    seen_targets: set[str] = {old_total_str.strip()}

    # Combined GST + SGST + CGST = 5% of base (i.e. new_total * 5 / 105)
    total_tax_amount = new_num * (5.0 / 105.0)
    split_tax_amount = new_num * (2.5 / 105.0)

    lines = doc_text.splitlines()
    for i, line in enumerate(lines):
        is_split_gst = bool(split_gst_re.search(line))
        is_total_gst = bool(total_gst_re.search(line)) and not is_split_gst
        is_price_line = bool(price_label_re.search(line))

        if not (is_split_gst or is_total_gst or is_price_line):
            continue

        matches = list(curr_re.finditer(line))
        if not matches and i + 1 < len(lines):
            # Also check immediately following line if label and amount are stacked
            next_line = lines[i + 1].strip()
            if curr_re.fullmatch(next_line):
                matches = list(curr_re.finditer(next_line))
        for m in matches:
            val_str = m.group(1).strip()
            if val_str in seen_targets:
                continue
            val_num = _parse_number(val_str)
            if val_num is None or val_num <= 0:
                continue
            seen_targets.add(val_str)
            if is_split_gst:
                rep_val = _format_currency_value(val_str, split_tax_amount)
            elif is_total_gst:
                rep_val = _format_currency_value(val_str, total_tax_amount)
            else:
                rep_val = _format_scaled_currency(val_str, ratio)
            ops.append(
                EditOperation(
                    op="replace",
                    target=val_str,
                    replacement=rep_val,
                )
            )
    return ops


def _split_clauses(instruction: str) -> list[str]:
    """Split multi-step instructions on semicolons, newlines, commas before action verbs, or 'and'."""
    parts: list[str] = []
    buf: list[str] = []
    in_quote: str | None = None
    i = 0
    while i < len(instruction):
        ch = instruction[i]
        if ch in ('"', "'"):
            if in_quote == ch:
                in_quote = None
            elif in_quote is None:
                in_quote = ch
            buf.append(ch)
            i += 1
        elif in_quote is None and ch in (";", "\n"):
            seg = "".join(buf).strip()
            if seg:
                parts.append(seg)
            buf.clear()
            i += 1
        elif in_quote is None and instruction[i : i + 5].lower() == " and ":
            rest = instruction[i + 5 :].lstrip()
            if (
                re.match(r"^(?:change|replace|update|set|edit|modify|make|add|insert|append|delete|remove)\b", rest, re.I)
                or re.search(r"(?:->|=>|\s+(?:to|with|into|as)\s+|\s*=\s*)", rest, re.I)
                or re.match(r"^[A-Za-z][A-Za-z\s]{1,25}\s+[₹$€£]?[\d,]+(?:\.\d+)?(?:\s|$)", rest)
            ):
                seg = "".join(buf).strip()
                if seg:
                    parts.append(seg)
                buf.clear()
                i += 5
                continue
            buf.append(ch)
            i += 1
        elif in_quote is None and ch == ",":
            rest = instruction[i + 1 :].lstrip().lower()
            if re.match(r"^(?:change|replace|update|set|edit|modify|make|add|insert|append|delete|remove)\b", rest):
                seg = "".join(buf).strip()
                if seg:
                    parts.append(seg)
                buf.clear()
                i += 1
                continue
            buf.append(ch)
            i += 1
        else:
            buf.append(ch)
            i += 1
    tail = "".join(buf).strip()
    if tail:
        parts.append(tail)
    return parts


def parse_instruction_fallback(instruction: str, doc_text: str, doc_type: DocType) -> tuple[str, list[EditOperation]]:
    """Smart deterministic natural-language edit parser requiring zero external API key."""
    clauses = _split_clauses(instruction)
    ops: list[EditOperation] = []
    proportional_requests: list[tuple[str, str]] = []
    total_label_re = re.compile(
        r"\b(?:total|final\s*price|grand\s*total|total\s*amount|total\s*fare|amount\s*payable|balance\s*due|price|bill)\b",
        flags=re.I,
    )

    for clause in clauses:
        c = re.sub(r"^(?:and|then|also)\s+", "", clause.strip(), flags=re.I).strip()
        if not c:
            continue

        # 1. Excel cell update: "set cell B4 to 500" or "update B4 = 500"
        m_cell = re.match(
            r"^(?:set|change|update|make)\s+(?:cell\s+)?([A-Za-z]{1,3}\d{1,5})\s*(?:to|=|as)\s*(.+)$",
            c,
            flags=re.I,
        )
        if m_cell and doc_type == "xlsx":
            cell_ref = m_cell.group(1).upper()
            new_val = _strip_quotes(m_cell.group(2))
            ops.append(EditOperation(op="update_cell", cell=cell_ref, target=cell_ref, replacement=new_val))
            continue

        # 2. Insert after: 'add "X" after "Y"' / 'insert X below Y'
        m_ins = re.match(
            r"^(?:add|insert|append)\s+(.+?)\s+(?:after|below|under)\s+(.+)$",
            c,
            flags=re.I,
        )
        if m_ins:
            new_line = _strip_quotes(m_ins.group(1))
            anchor = _resolve_target_in_doc(_strip_quotes(m_ins.group(2)), doc_text)
            ops.append(EditOperation(op="insert_after", target=anchor, replacement=new_line, occurrence="first"))
            continue

        # 3. Delete / remove: 'delete "X"' / 'remove the line X'
        m_del = re.match(r"^(?:delete|remove)\s+(.+)$", c, flags=re.I)
        if m_del:
            target = _resolve_target_in_doc(_strip_quotes(m_del.group(1)), doc_text)
            ops.append(EditOperation(op="delete", target=target, replacement=""))
            continue

        # 4. Natural replace with verb OR bare "X to/->/=>/-/= Y"
        m_rep = re.match(
            r"^(?:(?:please\s+)?(?:change|replace|update|set|edit|modify|make|convert)\s+(?:from\s+)?)?"
            r"(\"[^\"]+\"|'[^']+'|.+?)\s*(?:->|=>|\s+to\s+|\s+with\s+|\s+into\s+|\s+as\s+|\s+-\s+|\s*=\s*)\s*"
            r"(\"[^\"]+\"|'[^']+'|.+)$",
            c,
            flags=re.I,
        )
        if m_rep:
            old_raw = _strip_quotes(m_rep.group(1))
            new_part = _strip_quotes(m_rep.group(2))
            resolved = _resolve_target_in_doc(old_raw, doc_text)

            if resolved.lower() in doc_text.lower():
                is_label_only = any(
                    re.match(rf"^{re.escape(resolved)}\s*(?:[:=\-]|$)", line.strip(), flags=re.I)
                    for line in doc_text.splitlines()
                )
                label_val = (
                    _find_value_near_label(doc_text, resolved)
                    if (is_label_only or total_label_re.fullmatch(resolved.strip()))
                    else None
                )
                looks_like_value = bool(re.search(r"[\d₹$€£]", new_part)) or not re.search(r"[A-Za-z]{3,}", new_part)
                if label_val and new_part.lower() != label_val.lower() and looks_like_value:
                    final_new = _preserve_currency_prefix(label_val, new_part)
                    ops.append(EditOperation(op="replace", target=label_val, replacement=final_new))
                    if total_label_re.search(old_raw) or total_label_re.search(resolved):
                        proportional_requests.append((label_val, final_new))
                else:
                    ops.append(EditOperation(op="replace", target=resolved, replacement=new_part))
            else:
                inferred = _find_value_near_label(doc_text, resolved)
                if inferred:
                    final_new = _preserve_currency_prefix(inferred, new_part)
                    ops.append(EditOperation(op="replace", target=inferred, replacement=final_new))
                    if total_label_re.search(old_raw) or total_label_re.search(resolved):
                        proportional_requests.append((inferred, final_new))
                else:
                    ops.append(EditOperation(op="replace", target=resolved, replacement=new_part))
            continue

        # 5. Shorthand "change <label> <new_value>" (e.g., "change Total 1567.09" or "Booking fee 125.00")
        m_short = re.match(
            r"^(?:(?:change|update|set|edit|modify)\s+)?(.+?)\s+([₹$€£]?[\d,]+(?:\.\d+)?)$",
            c,
            flags=re.I,
        )
        if m_short:
            lbl = NOISE_PREFIX_RE.sub("", m_short.group(1).strip()).strip()
            new_num = m_short.group(2).strip()
            inferred = _find_value_near_label(doc_text, lbl)
            if inferred:
                final_new = _preserve_currency_prefix(inferred, new_num)
                ops.append(EditOperation(op="replace", target=inferred, replacement=final_new))
                if total_label_re.search(m_short.group(1)):
                    proportional_requests.append((inferred, final_new))
                continue

    # Deduplicate explicit ops by (op, target) preserving order
    seen_op_keys: set[tuple[str, str]] = set()
    deduped_ops: list[EditOperation] = []
    for o in ops:
        k = (o.op, o.target)
        if k not in seen_op_keys:
            seen_op_keys.add(k)
            deduped_ops.append(o)
    ops = deduped_ops

    # Proportionally scale related fare/discount/GST items when a total price was updated
    if proportional_requests:
        explicit_targets = {o.target for o in ops}
        for old_tot, new_tot in proportional_requests:
            for prop_op in _build_proportional_price_ops(doc_text, old_tot, new_tot):
                if prop_op.target not in explicit_targets:
                    explicit_targets.add(prop_op.target)
                    ops.append(prop_op)

    summary = (
        f"Applied {len(ops)} modification(s) via Smart Local Engine."
        if ops
        else "Could not match that instruction. Try: 'Change John Doe to Bob Miller', 'amount -> 1567.09', or click any text on the page!"
    )
    return summary, ops


def plan_edits(
    instruction: str,
    doc_structure: dict[str, Any],
    doc_type: DocType,
    openai_api_key: str | None = None,
    model: str = "gpt-4o-mini",
) -> tuple[str, str, list[EditOperation]]:
    """Return (planner_used, summary, operations)."""
    if doc_type == "pdf":
        pages = doc_structure.get("pages", [])
        doc_text = "\n\n".join(f"--- Page {p['page']} ---\n{p['text']}" for p in pages)
    else:
        doc_text = doc_structure.get("text", "")

    trimmed_text = doc_text[:16000]
    user_prompt = (
        f"Document Type: {doc_type.upper()}\n"
        f"Document Content:\n```\n{trimmed_text}\n```\n\n"
        f"User Edit Instruction:\n{instruction}"
    )

    gemini_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if model.startswith("gemini") and gemini_key:
        try:
            gem_model = model if model else "gemini-2.5-flash"
            resp = httpx.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{gem_model}:generateContent",
                headers={"x-goog-api-key": gemini_key, "Content-Type": "application/json"},
                json={
                    "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                    "contents": [{"parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.0, "responseMimeType": "application/json"},
                },
                timeout=20.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                raw_json = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "{}")
                )
                parsed = json.loads(raw_json)
                ops = [EditOperation(**item) for item in parsed.get("operations", [])]
                summary = parsed.get("summary") or f"Planned {len(ops)} edit(s) with Gemini."
                if ops:
                    return f"Gemini ({gem_model})", summary, ops
        except Exception:
            pass

    api_key = (openai_api_key or os.getenv("OPENAI_API_KEY") or "").strip()
    if api_key and model != "smart-local" and not model.startswith("gemini"):
        try:
            client = OpenAI(api_key=api_key)
            resp = client.chat.completions.create(
                model=model or "gpt-4o-mini",
                temperature=0.0,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt},
                ],
            )
            raw_json = resp.choices[0].message.content or "{}"
            parsed = json.loads(raw_json)
            ops = [EditOperation(**item) for item in parsed.get("operations", [])]
            summary = parsed.get("summary") or f"Planned {len(ops)} edit(s) with {model}."
            if ops:
                return f"OpenAI ({model})", summary, ops
        except Exception as exc:
            summary, ops = parse_instruction_fallback(instruction, doc_text, doc_type)
            return f"Smart Local Engine (fallback: {exc})", summary, ops

    summary, ops = parse_instruction_fallback(instruction, doc_text, doc_type)
    return "Smart Local Engine", summary, ops

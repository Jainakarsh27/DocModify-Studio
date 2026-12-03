from __future__ import annotations

import uuid
from pathlib import Path
import pymupdf as fitz
from docx import Document
from docx.shared import Pt, RGBColor
from fastapi.testclient import TestClient
from openpyxl import Workbook
from pptx import Presentation
from pptx.util import Pt as PptxPt

from app.main import app
from app.models import EditOperation
from app.services.ai_planner import plan_edits
from app.services.docx_editor import apply_docx_operations
from app.services.pdf_editor import apply_pdf_operations, extract_pdf_structure
from app.services.pptx_editor import apply_pptx_operations
from app.services.xlsx_editor import apply_xlsx_operations

client = TestClient(app)


def _auth_headers(name: str = "Test User") -> dict[str, str]:
    email = f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": "password123"},
    )
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_pdf_exact_font_size_color_preservation(tmp_path):
    in_pdf = tmp_path / "invoice.pdf"
    out_pdf = tmp_path / "invoice_edited.pdf"

    doc = fitz.open()
    page = doc.new_page()
    # Colored banner + white bold text + red amount
    page.draw_rect(fitz.Rect(0, 0, 595, 80), color=None, fill=(0.1, 0.2, 0.4))
    page.insert_text((40, 50), "Invoice for John Doe", fontname="hebo", fontsize=18, color=(1, 1, 1))
    page.insert_text((40, 140), "Total Amount: $1,250.00 USD", fontname="helv", fontsize=12, color=(0.8, 0.1, 0.1))
    doc.save(str(in_pdf))
    doc.close()

    changes = apply_pdf_operations(
        in_pdf,
        out_pdf,
        [
            EditOperation(op="replace", target="John Doe", replacement="Bob Miller"),
            EditOperation(op="replace", target="$1,250.00", replacement="$4,999.00"),
            EditOperation(op="insert_after", target="Total Amount:", replacement="Payment Status: Approved"),
        ],
    )
    assert changes[0].locations == 1
    assert changes[1].locations == 1
    assert changes[2].locations == 1

    edited = fitz.open(str(out_pdf))
    text_dict = edited[0].get_text("dict")
    spans = [
        s
        for b in text_dict["blocks"]
        if b.get("type") == 0
        for l in b["lines"]
        for s in l["spans"]
    ]
    full_text = "\n".join(s["text"].replace("\xa0", " ") for s in spans)
    assert "Bob Miller" in full_text
    assert "$4,999.00" in full_text
    assert "Payment Status: Approved" in full_text
    assert "John Doe" not in full_text

    # Verify preserved font size (~18pt for Bob Miller, ~12pt for $4,999.00) and color
    bob_span = next(s for s in spans if "Bob Miller" in s["text"].replace("\xa0", " "))
    assert abs(bob_span["size"] - 18.0) < 0.5
    assert bob_span["color"] == 0xFFFFFF

    amt_span = next(s for s in spans if "$4,999.00" in s["text"].replace("\xa0", " "))
    assert abs(amt_span["size"] - 12.0) < 0.5
    assert amt_span["color"] != 0
    edited.close()


def test_docx_cross_run_style_preservation(tmp_path):
    in_docx = tmp_path / "contract.docx"
    out_docx = tmp_path / "contract_edited.docx"

    doc = Document()
    p = doc.add_paragraph()
    r1 = p.add_run("Client: ")
    r1.bold = True
    r1.font.name = "Calibri"
    r1.font.size = Pt(14)

    # Split "John Doe" across two runs intentionally to test cross-run XML preservation
    r2 = p.add_run("John ")
    r2.bold = True
    r2.font.name = "Georgia"
    r2.font.size = Pt(16)
    r2.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)

    r3 = p.add_run("Doe")
    r3.bold = True
    r3.font.name = "Georgia"
    r3.font.size = Pt(16)
    r3.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)

    doc.save(str(in_docx))

    changes = apply_docx_operations(
        in_docx,
        out_docx,
        [
            EditOperation(op="replace", target="John Doe", replacement="Bob Miller"),
            EditOperation(op="insert_after", target="Client:", replacement="Status: Active Contract"),
        ],
    )
    assert changes[0].locations == 1
    assert changes[1].locations == 1

    edited = Document(str(out_docx))
    assert "Bob Miller" in edited.paragraphs[0].text
    assert "Status: Active Contract" in edited.paragraphs[1].text
    styled_run = next(r for r in edited.paragraphs[0].runs if "Bob Miller" in r.text)
    assert styled_run.font.name == "Georgia"
    assert styled_run.font.size == Pt(16)
    assert styled_run.font.color.rgb == RGBColor(0x1D, 0x4E, 0xD8)
    assert styled_run.bold is True


def test_xlsx_and_pptx_preservation(tmp_path):
    in_xlsx = tmp_path / "budget.xlsx"
    out_xlsx = tmp_path / "budget_edited.xlsx"
    wb = Workbook()
    ws = wb.active
    ws["A1"] = "Revenue"
    ws["B1"] = 1000
    ws["B1"].number_format = "$#,##0"
    wb.save(str(in_xlsx))

    changes_x = apply_xlsx_operations(
        in_xlsx,
        out_xlsx,
        [EditOperation(op="update_cell", cell="B1", target="B1", replacement="2500")],
    )
    assert changes_x[0].locations == 1
    from openpyxl import load_workbook

    wb2 = load_workbook(str(out_xlsx))
    assert wb2.active["B1"].value == 2500
    assert wb2.active["B1"].number_format == "$#,##0"

    in_pptx = tmp_path / "deck.pptx"
    out_pptx = tmp_path / "deck_edited.pptx"
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    title = slide.shapes.title
    title.text = "Q1 Revenue: $10M"
    title.text_frame.paragraphs[0].runs[0].font.size = PptxPt(32)
    prs.save(str(in_pptx))

    changes_p = apply_pptx_operations(
        in_pptx,
        out_pptx,
        [EditOperation(op="replace", target="$10M", replacement="$18M")],
    )
    assert changes_p[0].locations == 1
    prs2 = Presentation(str(out_pptx))
    run2 = prs2.slides[0].shapes.title.text_frame.paragraphs[0].runs[0]
    assert "$18M" in run2.text
    assert run2.font.size == PptxPt(32)


def test_api_sample_and_smart_fallback_edit():
    headers = _auth_headers("Sample Tester")
    r_sample = client.post("/api/sample/invoice-pdf", headers=headers)
    assert r_sample.status_code == 200
    doc_id = r_sample.json()["doc_id"]

    r_edit = client.post(
        "/api/edit",
        headers=headers,
        json={
            "doc_id": doc_id,
            "instruction": 'Change "John Doe" to "Bob Miller" and change "$3,250.00" to "$5,400.00"',
            "model": "smart-local",
        },
    )
    assert r_edit.status_code == 200
    payload = r_edit.json()
    assert len(payload["changes"]) == 2
    assert all(c["locations"] >= 1 for c in payload["changes"])
    assert "Bob Miller" in payload["preview"]["text_preview"]
    assert "$5,400.00" in payload["preview"]["text_preview"]

    r_dl = client.get(payload["download_url"], headers=headers)
    assert r_dl.status_code == 200
    assert len(r_dl.content) > 500


def test_pdf_utility_tools_merge_split_compress_convert(tmp_path):
    headers = _auth_headers("Tools Tester")
    # Create two sample PDFs
    pdf1 = tmp_path / "p1.pdf"
    pdf2 = tmp_path / "p2.pdf"
    for idx, p in enumerate((pdf1, pdf2), start=1):
        d = fitz.open()
        pg = d.new_page()
        pg.insert_text((50, 70), f"Document {idx} Page 1", fontsize=14)
        d.save(str(p))
        d.close()

    # Merge
    with pdf1.open("rb") as f1, pdf2.open("rb") as f2:
        r_merge = client.post(
            "/api/tools/merge",
            headers=headers,
            files=[
                ("files", ("p1.pdf", f1, "application/pdf")),
                ("files", ("p2.pdf", f2, "application/pdf")),
            ],
        )
    assert r_merge.status_code == 200
    assert r_merge.json()["total_pages"] == 2

    # Split range
    merged_bytes = client.get(r_merge.json()["download_url"], headers=headers).content
    merged_file = tmp_path / "merged.pdf"
    merged_file.write_bytes(merged_bytes)
    with merged_file.open("rb") as fm:
        r_split = client.post(
            "/api/tools/split",
            headers=headers,
            files={"file": ("merged.pdf", fm, "application/pdf")},
            data={"ranges": "2"},
        )
    assert r_split.status_code == 200
    assert r_split.json()["extracted_pages"] == 1

    # Compress
    with merged_file.open("rb") as fm:
        r_comp = client.post(
            "/api/tools/compress",
            headers=headers,
            files={"file": ("merged.pdf", fm, "application/pdf")},
        )
    assert r_comp.status_code == 200
    assert "compressed_bytes" in r_comp.json()

    # Word to PDF
    docx_in = tmp_path / "note.docx"
    doc = Document()
    doc.add_paragraph("Hello from Word to PDF conversion")
    doc.save(str(docx_in))
    with docx_in.open("rb") as fd:
        r_w2p = client.post(
            "/api/tools/word-to-pdf",
            headers=headers,
            files={"file": ("note.docx", fd, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
    assert r_w2p.status_code == 200
    assert r_w2p.json()["pages"] == 1


def test_rupee_symbol_and_create_from_text():
    headers = _auth_headers("Rupee Tester")
    # Create from pasted text with Rupee symbol
    r_create = client.post(
        "/api/create-from-text",
        headers=headers,
        data={"text": "Receipt for John Doe\nTotal: ₹944.04", "title": "UberTest", "format": "pdf"},
    )
    assert r_create.status_code == 200
    doc_id = r_create.json()["doc_id"]

    # Modify name and rupee amount
    r_edit = client.post(
        "/api/edit",
        headers=headers,
        json={
            "doc_id": doc_id,
            "operations": [
                {"op": "replace", "target": "John Doe", "replacement": "Bob Miller"},
                {"op": "replace", "target": "₹944.04", "replacement": "₹1,250.00"},
            ],
        },
    )
    assert r_edit.status_code == 200
    txt = r_edit.json()["preview"]["text_preview"]
    assert "Bob Miller" in txt
    assert "₹1,250.00" in txt


def test_natural_prompt_uber_sans_font_and_image_pdf_ocr(tmp_path):
    # 1. Verify natural-language prompt ("change the name john to bob") + sans-serif preservation (never Times!)
    from app.services.pdf_editor import resolve_pdf_font

    fk, ff, _ = resolve_pdf_font("UberMoveText-Medium", 16, required_text="₹944.04")  # bit 16 (bold flag) set on Medium font
    assert "times" not in fk.lower()
    assert ff is not None and any(k in ff.lower() for k in ("plusjakartasans-medium", "inter-medium", "notosans-medium", "arial"))
    # Regular font with accidental bold flag must NOT bold
    fk_reg, ff_reg, _ = resolve_pdf_font("UberMoveText-Regular", 16, required_text="John Doe")
    assert ff_reg is not None and any(k in ff_reg.lower() for k in ("plusjakartasans-regular", "inter-regular", "notosans-regular", "arial.ttf"))

    pdf_path = tmp_path / "uber_like.pdf"
    d = fitz.open()
    pg = d.new_page()
    pg.insert_text((40, 80), "Thanks for riding, John", fontname="arbd", fontfile=r"C:\Windows\Fonts\arialbd.ttf", fontsize=24, color=(0, 0, 0))
    pg.insert_text((40, 140), "Total", fontname="arbd", fontfile=r"C:\Windows\Fonts\arialbd.ttf", fontsize=20, color=(0, 0, 0))
    pg.insert_text((450, 140), "₹944.04", fontname="arbd", fontfile=r"C:\Windows\Fonts\arialbd.ttf", fontsize=20, color=(0, 0, 0))
    pg.insert_text((40, 180), "Booking fee", fontname="arreg", fontfile=r"C:\Windows\Fonts\arial.ttf", fontsize=12, color=(0, 0, 0))
    pg.insert_text((460, 180), "₹85.00", fontname="arreg", fontfile=r"C:\Windows\Fonts\arial.ttf", fontsize=12, color=(0, 0, 0))
    d.save(str(pdf_path))
    d.close()

    headers = _auth_headers("OCR Tester")
    with pdf_path.open("rb") as f:
        up = client.post("/api/upload", headers=headers, files={"file": ("uber_like.pdf", f, "application/pdf")})
    assert up.status_code == 200
    doc_id = up.json()["doc_id"]

    r_nat = client.post(
        "/api/edit",
        headers=headers,
        json={
            "doc_id": doc_id,
            "instruction": "change the name john to Bob, change the amount to 1567.09 and Booking fee 125.00",
            "model": "smart-local",
        },
    )
    assert r_nat.status_code == 200
    body = r_nat.json()
    assert all(c["locations"] >= 1 for c in body["changes"])
    assert "Bob" in body["preview"]["text_preview"]
    assert "₹1567.09" in body["preview"]["text_preview"]
    assert "₹125.00" in body["preview"]["text_preview"]

    # 2. Verify Image-PDF (raster-only page with 0 text spans) OCR detection & modification
    from PIL import Image, ImageDraw, ImageFont

    img = Image.new("RGB", (600, 220), color=(248, 250, 252))
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 34)
    draw.text((40, 70), "Hello John", fill=(15, 23, 42), font=font)
    img_path = tmp_path / "scan.png"
    img.save(str(img_path))

    scan_pdf = tmp_path / "image_only.pdf"
    dp = fitz.open()
    pg2 = dp.new_page(width=600, height=220)
    pg2.insert_image(pg2.rect, filename=str(img_path))
    dp.save(str(scan_pdf))
    dp.close()

    with scan_pdf.open("rb") as fs:
        up_scan = client.post("/api/upload", headers=headers, files={"file": ("image_only.pdf", fs, "application/pdf")})
    assert up_scan.status_code == 200
    scan_id = up_scan.json()["doc_id"]
    assert "John" in up_scan.json()["preview"]["text_preview"]

    r_ocr_edit = client.post(
        "/api/edit",
        headers=headers,
        json={
            "doc_id": scan_id,
            "instruction": "change the name john to Bob",
            "model": "smart-local",
        },
    )
    assert r_ocr_edit.status_code == 200
    assert r_ocr_edit.json()["changes"][0]["locations"] >= 1
    assert "Bob" in r_ocr_edit.json()["preview"]["text_preview"]


def test_undo_redo_lifecycle():
    headers = _auth_headers("Undo Tester")
    r_sample = client.post("/api/sample/invoice-pdf", headers=headers)
    assert r_sample.status_code == 200
    doc_id = r_sample.json()["doc_id"]
    assert r_sample.json()["can_undo"] is False
    assert r_sample.json()["can_redo"] is False

    # Edit v1
    r1 = client.post(
        "/api/edit",
        headers=headers,
        json={"doc_id": doc_id, "instruction": "Change John Doe to Bob Miller", "model": "smart-local"},
    )
    assert r1.status_code == 200
    assert r1.json()["version"] == 1
    assert r1.json()["can_undo"] is True
    assert r1.json()["can_redo"] is False
    assert "Bob Miller" in r1.json()["preview"]["text_preview"]

    # Edit v2
    r2 = client.post(
        "/api/edit",
        headers=headers,
        json={"doc_id": doc_id, "instruction": "Change Bob Miller to Alex Carter", "model": "smart-local"},
    )
    assert r2.status_code == 200
    assert r2.json()["version"] == 2
    assert "Alex Carter" in r2.json()["preview"]["text_preview"]

    # Undo back to v1 ("Bob Miller")
    u1 = client.post(f"/api/undo/{doc_id}", headers=headers)
    assert u1.status_code == 200
    assert u1.json()["version"] == 1
    assert u1.json()["can_undo"] is True
    assert u1.json()["can_redo"] is True
    assert "Bob Miller" in u1.json()["preview"]["text_preview"]

    # Undo back to v0 ("John Doe")
    u0 = client.post(f"/api/undo/{doc_id}", headers=headers)
    assert u0.status_code == 200
    assert u0.json()["version"] == 0
    assert u0.json()["can_undo"] is False
    assert u0.json()["can_redo"] is True
    assert "John Doe" in u0.json()["preview"]["text_preview"]

    # Redo back to v1 ("Bob Miller")
    rd1 = client.post(f"/api/redo/{doc_id}", headers=headers)
    assert rd1.status_code == 200
    assert rd1.json()["version"] == 1
    assert rd1.json()["can_undo"] is True
    assert rd1.json()["can_redo"] is True
    assert "Bob Miller" in rd1.json()["preview"]["text_preview"]

    # Branching edit from v1 clears stale v2 redo
    r3 = client.post(
        "/api/edit",
        headers=headers,
        json={"doc_id": doc_id, "instruction": "Change Bob Miller to Jane Smith", "model": "smart-local"},
    )
    assert r3.status_code == 200
    assert r3.json()["version"] == 2
    assert r3.json()["can_redo"] is False
    assert "Jane Smith" in r3.json()["preview"]["text_preview"]


def test_exact_font_size_metadata_never_scales(tmp_path):
    """Ensure 24.0pt and 12.0pt stay exact 24.0pt and 12.0pt (never 25.63pt or 12.81pt)."""
    pdf_path = tmp_path / "exact_pts.pdf"
    out_path = tmp_path / "exact_pts_out.pdf"
    doc = fitz.open()
    pg = doc.new_page()
    pg.insert_text((40, 80), "Total", fontname="hebo", fontsize=24.0, color=(0, 0, 0))
    pg.insert_text((450, 80), "₹944.04", fontname="arbd", fontfile=r"C:\Windows\Fonts\arialbd.ttf", fontsize=24.0, color=(0, 0, 0))
    pg.insert_text((460, 120), "₹85.00", fontname="arreg", fontfile=r"C:\Windows\Fonts\arial.ttf", fontsize=12.0, color=(0, 0, 0))
    doc.save(str(pdf_path))
    doc.close()

    apply_pdf_operations(
        pdf_path,
        out_path,
        [
            EditOperation(op="replace", target="944.04", replacement="1567.09"),
            EditOperation(op="replace", target="85.00", replacement="125.00"),
        ],
    )
    edited = fitz.open(str(out_path))
    spans = [
        s
        for b in edited[0].get_text("dict")["blocks"]
        if b.get("type") == 0
        for l in b["lines"]
        for s in l["spans"]
    ]
    s_tot = next(s for s in spans if "1567.09" in s["text"])
    s_fee = next(s for s in spans if "125.00" in s["text"])
    assert abs(s_tot["size"] - 24.0) < 0.05
    assert abs(s_fee["size"] - 12.0) < 0.05
    edited.close()

    headers = _auth_headers("Fonts Tester")
    r_fonts = client.get("/api/fonts", headers=headers)
    assert r_fonts.status_code == 200
    assert r_fonts.json()["total"] >= 1


def test_auth_vault_organize_stamp_export_and_bulk_templates(tmp_path):
    from PIL import Image

    # 1. Auth register, login, me
    email = f"tester_{uuid.uuid4().hex[:6]}@example.com"
    r_reg = client.post("/api/auth/register", json={"name": "John Doe", "email": email, "password": "secret123"})
    assert r_reg.status_code == 200
    token = r_reg.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    r_me = client.get("/api/auth/me", headers=headers)
    assert r_me.status_code == 200
    assert r_me.json()["user"]["email"] == email

    r_login = client.post("/api/auth/login", json={"email": email, "password": "secret123"})
    assert r_login.status_code == 200
    assert r_login.json()["user"]["login_count"] >= 2

    # 2. Upload 2-page PDF -> Vault -> Page Organizer -> Signature Stamp -> Export
    pdf_2p = tmp_path / "two_pages.pdf"
    d = fitz.open()
    for pno in (1, 2):
        pg = d.new_page()
        pg.insert_text((40, 60), f"Page {pno} Header", fontsize=16)
    d.save(str(pdf_2p))
    d.close()

    with pdf_2p.open("rb") as f:
        up = client.post("/api/upload", files={"file": ("two_pages.pdf", f, "application/pdf")}, headers=headers)
    assert up.status_code == 200
    doc_id = up.json()["doc_id"]

    # Vault list + duplicate
    r_vault = client.get("/api/documents", headers=headers)
    assert r_vault.status_code == 200
    assert any(item["doc_id"] == doc_id for item in r_vault.json()["documents"])

    r_dup = client.post(f"/api/documents/{doc_id}/duplicate", headers=headers)
    assert r_dup.status_code == 200
    dup_id = r_dup.json()["doc_id"]
    r_del = client.delete(f"/api/documents/{dup_id}", headers=headers)
    assert r_del.status_code == 200

    # Organize pages: reverse order [2, 1] and rotate page 2 by 90
    r_org = client.post(
        f"/api/pdf/{doc_id}/organize",
        headers=headers,
        json={"page_order": [2, 1], "rotations": {"2": 90}},
    )
    assert r_org.status_code == 200
    assert r_org.json()["new_pages"] == 2
    assert r_org.json()["can_undo"] is True

    # Stamp PNG signature
    sig_png = tmp_path / "sig.png"
    Image.new("RGBA", (180, 60), (15, 23, 42, 220)).save(str(sig_png))
    with sig_png.open("rb") as fs:
        r_sig = client.post(
            f"/api/pdf/{doc_id}/stamp-image",
            headers=headers,
            files={"image": ("sig.png", fs, "image/png")},
            data={"page": "1", "x_pct": "0.65", "y_pct": "0.75", "width_pct": "0.22"},
        )
    assert r_sig.status_code == 200

    # Export PDF pages as PNG ZIP
    r_exp = client.get(f"/api/export/{doc_id}?format=png", headers=headers)
    assert r_exp.status_code == 200
    assert len(r_exp.content) > 500

    # 3. Smart Templates: create {{name}} / {{amount}} doc -> detect -> save -> generate bulk ZIP
    r_tpl_doc = client.post(
        "/api/create-from-text",
        data={"text": "Invoice for {{name}}\nTotal: {{amount}}", "title": "TplDoc", "format": "docx"},
        headers=headers,
    )
    assert r_tpl_doc.status_code == 200
    tpl_doc_id = r_tpl_doc.json()["doc_id"]

    r_det = client.post(f"/api/templates/{tpl_doc_id}/detect", headers=headers)
    assert r_det.status_code == 200
    assert "name" in r_det.json()["placeholders"]
    assert "amount" in r_det.json()["placeholders"]

    r_save_tpl = client.post(
        "/api/templates",
        json={"name": "Invoice Tpl", "doc_id": tpl_doc_id},
        headers=headers,
    )
    assert r_save_tpl.status_code == 200
    tpl_id = r_save_tpl.json()["id"]

    r_gen = client.post(
        f"/api/templates/{tpl_id}/generate",
        headers=headers,
        json={"rows": [{"name": "John Doe", "amount": "₹1,500.00"}, {"name": "Bob Miller", "amount": "₹2,200.00"}]},
    )
    assert r_gen.status_code == 200
    assert r_gen.json()["generated"] == 2


def test_auth_gate_and_user_isolation():
    # 1. Guest endpoint removed; unauthenticated endpoints blocked with 401
    assert client.post("/api/auth/guest").status_code == 404
    assert client.get("/api/documents").status_code == 401
    assert client.get("/api/activity").status_code == 401
    assert client.get("/api/fonts").status_code == 401
    assert client.post("/api/sample/invoice-pdf").status_code == 401
    assert client.get("/api/templates").status_code == 401

    # 2. Register User A and User B
    email_a = f"alice_{uuid.uuid4().hex[:6]}@example.com"
    r_a = client.post("/api/auth/register", json={"name": "Alice", "email": email_a, "password": "password123"})
    assert r_a.status_code == 200
    headers_a = {"Authorization": f"Bearer {r_a.json()['token']}"}

    headers_b = _auth_headers("Bob")

    # User A creates a document & applies an edit
    r_doc = client.post(
        "/api/create-from-text",
        headers=headers_a,
        data={"text": "Contract for Alice Corp\nTotal: ₹900.00", "title": "AliceDoc", "format": "pdf"},
    )
    assert r_doc.status_code == 200
    doc_id = r_doc.json()["doc_id"]

    r_edit = client.post(
        "/api/edit",
        headers=headers_a,
        json={"doc_id": doc_id, "instruction": 'Change "Alice Corp" to "Alice Ventures"', "model": "smart-local"},
    )
    assert r_edit.status_code == 200

    # 3. User B is strictly blocked (403 Forbidden) from User A's document & vault
    assert client.get(f"/api/document/{doc_id}", headers=headers_b).status_code == 403
    assert client.get(f"/api/download/{doc_id}", headers=headers_b).status_code == 403
    assert (
        client.post(
            "/api/edit",
            headers=headers_b,
            json={"doc_id": doc_id, "instruction": "hack", "model": "smart-local"},
        ).status_code
        == 403
    )
    assert client.get("/api/documents", headers=headers_b).json()["documents"] == []

    # 4. Re-login as User A persists documents, edit history, and SQL activity logs
    r_login = client.post("/api/auth/login", json={"email": email_a, "password": "password123"})
    assert r_login.status_code == 200
    headers_a2 = {"Authorization": f"Bearer {r_login.json()['token']}"}
    assert r_login.json()["user"]["login_count"] >= 2

    reopened = client.get(f"/api/document/{doc_id}", headers=headers_a2)
    assert reopened.status_code == 200
    assert len(reopened.json().get("history", [])) == 1

    act = client.get("/api/activity", headers=headers_a2)
    assert act.status_code == 200
    act_body = act.json()
    assert act_body["stats"]["documents"] >= 1
    assert act_body["stats"]["edits"] >= 1
    actions = {item["action"] for item in act_body["activity"]}
    assert {"register", "upload", "edit", "login"}.issubset(actions)


def test_mixed_page_embedded_image_ocr_and_replace_image(tmp_path):
    from PIL import Image, ImageDraw, ImageFont

    headers = _auth_headers("Mixed PDF Tester")
    font_bold = r"C:\Windows\Fonts\segoeuib.ttf"

    # Embedded image inside a PDF that ALSO has >20 chars of normal vector text
    emb_img = Image.new("RGB", (440, 140), (241, 245, 249))
    draw = ImageDraw.Draw(emb_img)
    f_b = ImageFont.truetype(font_bold, 26)
    draw.text((20, 25), "Client: Jane Smith", fill=(15, 23, 42), font=f_b)
    draw.text((20, 75), "Approved Fee: ₹4,500.00", fill=(16, 120, 75), font=f_b)
    emb_path = tmp_path / "scan_snippet.png"
    emb_img.save(str(emb_path))

    pdf_path = tmp_path / "mixed_doc.pdf"
    doc = fitz.open()
    pg = doc.new_page(width=560, height=400)
    pg.insert_text((30, 45), "SERVICE AGREEMENT HEADER VECTOR TEXT", fontsize=15, color=(0, 0, 0))
    pg.insert_text((30, 72), "Surrounding vector paragraph stays 100% vector.", fontsize=11, color=(0.2, 0.2, 0.2))
    pg.insert_image(fitz.Rect(30, 100, 470, 240), filename=str(emb_path))
    doc.save(str(pdf_path))
    doc.close()

    with pdf_path.open("rb") as f:
        up = client.post("/api/upload", headers=headers, files={"file": ("mixed_doc.pdf", f, "application/pdf")})
    assert up.status_code == 200
    up_body = up.json()
    doc_id = up_body["doc_id"]
    emb_list = up_body["preview"].get("embedded_images", [])
    assert len(emb_list) == 1
    assert "Jane Smith" in up_body["preview"]["text_preview"]
    xref = emb_list[0]["xref"]

    # Edit text INSIDE the embedded image on this mixed page
    r_edit = client.post(
        "/api/edit",
        headers=headers,
        json={
            "doc_id": doc_id,
            "operations": [
                {"op": "replace", "target": "Jane Smith", "replacement": "Bob Miller"},
                {"op": "replace", "target": "₹4,500.00", "replacement": "₹7,250.00"},
            ],
        },
    )
    assert r_edit.status_code == 200
    ebody = r_edit.json()
    assert all(c["locations"] >= 1 for c in ebody["changes"])
    assert "bobmiller" in ebody["preview"]["text_preview"].replace(" ", "").lower()
    assert "7,250.00" in ebody["preview"]["text_preview"] or "7.250.00" in ebody["preview"]["text_preview"]
    assert "SERVICE AGREEMENT HEADER VECTOR TEXT" in ebody["preview"]["text_preview"]

    # Replace the embedded image completely via /api/pdf/{doc_id}/replace-image
    new_xref = ebody["preview"]["embedded_images"][0]["xref"]
    rep_img = Image.new("RGB", (320, 120), (209, 250, 229))
    d2 = ImageDraw.Draw(rep_img)
    d2.text((20, 40), "APPROVED STAMP", fill=(4, 120, 87), font=f_b)
    rep_path = tmp_path / "approved.png"
    rep_img.save(str(rep_path))

    with rep_path.open("rb") as rf:
        r_rep = client.post(
            f"/api/pdf/{doc_id}/replace-image",
            headers=headers,
            data={"xref": str(new_xref), "page": "1"},
            files={"image": ("approved.png", rf, "image/png")},
        )
    assert r_rep.status_code == 200, r_rep.text
    assert r_rep.json()["version"] == 2
    assert r_rep.json()["can_undo"] is True
    assert "SERVICE AGREEMENT HEADER VECTOR TEXT" in r_rep.json()["preview"]["text_preview"]
    assert len(r_rep.json()["preview"].get("embedded_images", [])) == 1
    assert r_rep.json()["preview"]["embedded_images"][0]["width"] == 320
    assert r_rep.json()["preview"]["embedded_images"][0]["height"] == 120
    assert "APPROVED" in r_rep.json()["preview"]["text_preview"]


def test_owner_admin_registry_and_role_access(monkeypatch):
    from app.services import auth_service

    # 1. Verify jainakarsh2805@gmail.com is configured as primary owner by default
    assert "jainakarsh2805@gmail.com" in auth_service.ADMIN_EMAILS

    # Use an isolated test owner email via monkeypatch so jainakarsh2805@gmail.com remains free for real registration
    owner_email = f"owner_{uuid.uuid4().hex[:6]}@gmail.com"
    monkeypatch.setattr(auth_service, "ADMIN_EMAILS", {"jainakarsh2805@gmail.com", owner_email})

    # Regular user is strictly forbidden (403)
    reg_headers = _auth_headers("Regular User")
    assert client.get("/api/admin/users", headers=reg_headers).status_code == 403
    assert client.post("/api/admin/users", headers=reg_headers, json={"name": "X", "email": "x@gmail.com"}).status_code == 403
    assert client.get("/api/admin/export-csv", headers=reg_headers).status_code == 403

    # Owner registers & logs in -> is_admin is True
    r_own = client.post(
        "/api/auth/register",
        json={"name": "Main Owner", "email": owner_email, "password": "password123"},
    )
    assert r_own.status_code == 200
    assert r_own.json()["user"]["is_admin"] is True
    assert r_own.json()["user"]["role"] == "owner"
    own_headers = {"Authorization": f"Bearer {r_own.json()['token']}"}

    # Owner manually adds a Gmail user + inspects full overview table
    manual_gmail = f"manual_{uuid.uuid4().hex[:6]}@gmail.com"
    r_add = client.post(
        "/api/admin/users",
        headers=own_headers,
        json={"name": "John Gmail", "email": manual_gmail, "password": "password123", "role": "user"},
    )
    assert r_add.status_code == 200
    added_uid = r_add.json()["user"]["id"]
    assert r_add.json()["user"]["is_admin"] is False

    ov = client.get("/api/admin/users", headers=own_headers)
    assert ov.status_code == 200
    body = ov.json()
    assert body["summary"]["total_users"] >= 2
    assert body["summary"]["gmail_users"] >= 2
    assert any(u["email"] == manual_gmail and u["is_gmail"] is True for u in body["users"])

    # Owner inspects single user detail & grants owner view to another user, then revokes
    det = client.get(f"/api/admin/users/{added_uid}", headers=own_headers)
    assert det.status_code == 200
    assert det.json()["user"]["email"] == manual_gmail

    r_prom = client.patch(f"/api/admin/users/{added_uid}/role", headers=own_headers, json={"role": "owner"})
    assert r_prom.status_code == 200
    assert r_prom.json()["user"]["is_admin"] is True

    # Newly promoted co-owner can now view /api/admin/users too
    r_co_login = client.post("/api/auth/login", json={"email": manual_gmail, "password": "password123"})
    assert r_co_login.status_code == 200
    co_headers = {"Authorization": f"Bearer {r_co_login.json()['token']}"}
    assert client.get("/api/admin/users", headers=co_headers).status_code == 200

    # Revoke back to regular user -> 403 again
    r_rev = client.patch(f"/api/admin/users/{added_uid}/role", headers=own_headers, json={"role": "user"})
    assert r_rev.status_code == 200
    assert client.get("/api/admin/users", headers=co_headers).status_code == 403

    # Export CSV works for owner
    csv_res = client.get("/api/admin/export-csv", headers=own_headers)
    assert csv_res.status_code == 200
    assert "User ID,Name,Email" in csv_res.text


def test_vector_outlined_pdf_selective_ocr_and_typos(tmp_path: Path):
    """Vector-outlined PDFs (0 text layer + small footer logo) must still expose full-page OCR lines
    on v0, handle multi-clause prompts with typos via Smart Local Engine, and redact only target sub-boxes."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont

    src_pdf = tmp_path / "vector_outlined.pdf"
    out_pdf = tmp_path / "vector_outlined_out.pdf"
    logo_png = tmp_path / "footer_logo.png"

    # Small footer logo image (simulating NIC / e-Challan footer badge)
    logo_img = Image.new("RGB", (140, 44), (240, 245, 255))
    ld = ImageDraw.Draw(logo_img)
    ld.text((10, 14), "OfficialBadge", fill=(20, 40, 120))
    logo_img.save(str(logo_png))

    # Render crisp synthetic receipt lines to RGB and trace horizontal ink runs as PDF vector paths
    font_path = Path(__file__).resolve().parent.parent / "fonts" / "PlusJakartaSans-Regular.ttf"
    pil_font = ImageFont.truetype(str(font_path), 28) if font_path.exists() else ImageFont.load_default()
    canvas = Image.new("RGB", (1200, 500), (255, 255, 255))
    cd = ImageDraw.Draw(canvas)
    cd.text((60, 80), "Invoice fee INR: 500 ( Online ) settled", font=pil_font, fill=(0, 0, 0))
    cd.text((60, 160), "Summary [Fine - 500]", font=pil_font, fill=(0, 0, 0))
    cd.text((60, 240), "Received Rs : 500 Words : Five Hundred Rupees only", font=pil_font, fill=(0, 0, 0))

    arr = np.array(canvas)
    ink_mask = np.any(arr < 150, axis=2)

    doc = fitz.open()
    page = doc.new_page(width=600, height=700)
    page.insert_image(fitz.Rect(40, 620, 180, 664), filename=str(logo_png))
    scale_pt = 0.45
    shape = page.new_shape()
    for y in range(ink_mask.shape[0]):
        row = ink_mask[y]
        if not np.any(row):
            continue
        x = 0
        w = row.shape[0]
        while x < w:
            if row[x]:
                x_end = x + 1
                while x_end < w and row[x_end]:
                    x_end += 1
                shape.draw_rect(
                    fitz.Rect(x * scale_pt, y * scale_pt + 40, x_end * scale_pt, (y + 1) * scale_pt + 40)
                )
                x = x_end
            else:
                x += 1
    shape.finish(fill=(0, 0, 0), color=None, width=0)
    shape.commit()
    doc.save(str(src_pdf))
    doc.close()

    structure = extract_pdf_structure(src_pdf)
    lines = structure["pages"][0]["lines"]
    joined_text = "\n".join(ln["text"] for ln in lines)
    assert len(lines) >= 3
    assert "Five Hundred Rupees only" in joined_text

    prompt = "change 500 to 2000 \nand change in words also five hundred rupeed only to two thousand rupees only"
    engine, _, ops = plan_edits(prompt, structure, "pdf")
    assert engine == "Smart Local Engine"
    targets = [op.target for op in ops]
    assert "500" in targets
    assert any("Five Hundred Rupees only" in t for t in targets)

    report = apply_pdf_operations(src_pdf, out_pdf, ops)
    assert any(c.target == "500" and c.locations >= 2 and "Selective Vector" in c.preserved_style for c in report)
    assert any(
        "Five Hundred Rupees only" in c.target and c.locations == 1 and "Selective Vector" in c.preserved_style
        for c in report
    )

    out_doc = fitz.open(str(out_pdf))
    out_text = out_doc[0].get_text()
    out_doc.close()
    assert "2000" in out_text
    assert "two thousand rupees only" in out_text


def test_latex_serif_font_detection_and_same_line_no_overlap(tmp_path: Path):
    """LaTeX Roman / Serif PDF fonts must resolve to Serif (never sans-serif) and multi-match/partial
    inline replacements on one line must preserve exact advance without overlapping trailing characters."""
    from app.services.font_manager import detect_font_traits, resolve_best_font

    w, it, mono, serif = detect_font_traits("VIQRRK+LMRoman12-Bold", 20)
    assert w == "bold" and serif is True and mono is False
    _, _, fobj = resolve_best_font("VIQRRK+LMRoman12-Bold", 20, "Kushal Jain")
    assert "serif" in fobj.name.lower() or "caladea" in fobj.name.lower() or "times" in fobj.name.lower()

    src_pdf = tmp_path / "serif_multi.pdf"
    out_pdf = tmp_path / "serif_multi_out.pdf"
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((60, 100), "Jan 2025 - Feb 2025", fontname="tiro", fontsize=11)
    page.insert_text((440, 130), "CGPA: 8.56/10", fontname="tiro", fontsize=10)
    doc.save(str(src_pdf))
    doc.close()

    report = apply_pdf_operations(
        src_pdf,
        out_pdf,
        [
            EditOperation(op="replace", target="2025", replacement="2029"),
            EditOperation(op="replace", target="8.56", replacement="9.6"),
        ],
    )
    assert report[0].locations == 2
    assert report[1].locations == 1

    out_doc = fitz.open(str(out_pdf))
    out_text = out_doc[0].get_text(sort=True).replace("\xa0", " ").replace("\xad", "-")
    assert "Jan 2029 - Feb 2029" in out_text
    assert "CGPA: 9.6/10" in out_text

    # Verify non-overlapping character bounding boxes on both edited lines
    raw = out_doc[0].get_text("rawdict")
    all_chars = sorted(
        (ch for b in raw["blocks"] for ln in b.get("lines", []) for sp in ln["spans"] for ch in sp.get("chars", []) if not ch["c"].isspace()),
        key=lambda c: (round(c["origin"][1], 1), c["bbox"][0]),
    )
    for i in range(1, len(all_chars)):
        if abs(all_chars[i]["origin"][1] - all_chars[i - 1]["origin"][1]) < 2.0:
            assert all_chars[i]["bbox"][0] >= all_chars[i - 1]["bbox"][2] - 0.5
    out_doc.close()







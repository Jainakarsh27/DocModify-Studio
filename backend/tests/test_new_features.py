from pathlib import Path
import fitz

from app.services.ai_planner import parse_instruction_fallback
from app.services.pdf_tools import compare_pdfs


def test_distance_and_time_fallback_parsing():
    doc_text = "Trip Receipt\nDistance: 10.5 km\nTime: 24 mins\nTotal: ₹250.00"
    _, ops_dist = parse_instruction_fallback("change distance to 15.2 km", doc_text, "pdf")
    assert any(op.target == "10.5 km" and op.replacement == "15.2 km" for op in ops_dist)

    _, ops_time = parse_instruction_fallback("update time to 35 mins", doc_text, "pdf")
    assert any(op.target == "24 mins" and op.replacement == "35 mins" for op in ops_time)


def test_proportional_price_recalculation():
    doc_text = (
        "Ride Fare: ₹200.00\n"
        "Discount: ₹20.00\n"
        "CGST: ₹9.00\n"
        "SGST: ₹9.00\n"
        "Total: ₹210.00"
    )
    _, ops = parse_instruction_fallback("change total to 420.00", doc_text, "pdf")
    targets = {op.target: op.replacement for op in ops}
    assert targets.get("₹210.00") == "₹420.00"
    assert targets.get("₹200.00") == "₹400.00"
    assert targets.get("₹20.00") == "₹40.00"
    # Combined CGST (2.5%) + SGST (2.5%) = 5% of base (420 * 5/105 = 20.00 -> 10.00 each)
    assert targets.get("₹9.00") == "₹10.00"

    doc_gst = "Trip charge: ₹1000.00\nThe total of ₹1050.00 has a GST of ₹90.00 included."
    _, ops_gst = parse_instruction_fallback("change total to 2100.00", doc_gst, "pdf")
    t_gst = {op.target: op.replacement for op in ops_gst}
    assert t_gst.get("₹1050.00") == "₹2100.00"
    assert t_gst.get("₹90.00") == "₹100.00"  # 2100 * 5/105 = 100.00 (5% total GST)


def test_compare_pdfs(tmp_path: Path):
    pdf_a = tmp_path / "a.pdf"
    pdf_b = tmp_path / "b.pdf"

    d1 = fitz.open()
    p1 = d1.new_page()
    p1.insert_text((72, 72), "Invoice #101\nTotal: $100\nThank you")
    d1.save(str(pdf_a))
    d1.close()

    d2 = fitz.open()
    p2 = d2.new_page()
    p2.insert_text((72, 72), "Invoice #101\nTotal: $150\nThank you")
    d2.save(str(pdf_b))
    d2.close()

    res = compare_pdfs(pdf_a, pdf_b)
    assert res["page_count_a"] == 1
    assert res["page_count_b"] == 1
    assert 0 < res["similarity_percent"] < 100
    assert res["added_count"] >= 1
    assert res["removed_count"] >= 1
    assert any(p["before"] == "Total: $100" and p["after"] == "Total: $150" for p in res["changed_pairs"])
    assert len(res["metadata_comparison"]) >= 6
    assert "fonts_a" in res["font_comparison"] and "fonts_b" in res["font_comparison"]
    assert len(res["executive_summary"]) >= 3
    assert len(res["page_breakdown"]) == 1


def test_pdf_forensic_clean_save_and_metadata(tmp_path: Path):
    from app.models import EditOperation
    from app.services.pdf_editor import apply_pdf_operations

    in_pdf = tmp_path / "orig.pdf"
    out_pdf = tmp_path / "edited.pdf"

    d = fitz.open()
    p = d.new_page()
    p.insert_text((72, 72), "Total Fare: $100.00")
    d.set_metadata({
        "producer": "Skia/PDF m120",
        "creator": "Chromium",
        "creationDate": "D:20261022100000+05'30'",
        "modDate": "D:20261022100000+05'30'",
    })
    d.save(str(in_pdf))
    d.close()

    apply_pdf_operations(in_pdf, out_pdf, [EditOperation(op="replace", target="$100.00", replacement="$150.00")])

    raw = out_pdf.read_bytes()
    assert raw.count(b"%%EOF") == 1

    d_out = fitz.open(str(out_pdf))
    meta = d_out.metadata or {}
    d_out.close()
    assert meta.get("producer") == "Skia/PDF m120"
    assert meta.get("creator") == "Chromium"
    assert meta.get("creationDate") == "D:20261022100000+05'30'"
    assert meta.get("modDate") == "D:20261022100000+05'30'"


def test_pdf_passes_forensic_integrity_after_edit(tmp_path: Path):
    from app.models import EditOperation
    from app.services.pdf_editor import apply_pdf_operations
    from app.services.pdf_tools import audit_pdf_integrity

    # 1. Base14 Type1 PDF (Helvetica) should remain clean Base14 without injecting TTF
    b14_in = tmp_path / "base14_in.pdf"
    b14_out = tmp_path / "base14_out.pdf"
    d1 = fitz.open()
    p1 = d1.new_page()
    p1.insert_text((72, 72), "Amount: $200.00", fontname="helv", fontsize=12)
    d1.set_metadata({"producer": "PyPDF", "creator": "App", "creationDate": "D:20261022100000Z", "modDate": "D:20261022100000Z"})
    d1.save(str(b14_in), garbage=4, deflate=True, clean=True)
    d1.close()

    apply_pdf_operations(b14_in, b14_out, [EditOperation(op="replace", target="$200.00", replacement="$350.00")])
    audit1 = audit_pdf_integrity(b14_out)
    assert audit1["status"] == "No signs of editing found"
    assert audit1["flags"] == []

    # 2. Subsetted TTF PDF should stay fully subsetted with no mixed subsets, single EOF, matching dates
    ttf_in = tmp_path / "ttf_in.pdf"
    ttf_out = tmp_path / "ttf_out.pdf"
    d2 = fitz.open()
    p2 = d2.new_page()
    p2.insert_font(fontname="F0", fontfile="fonts/Roboto-Regular.ttf")
    p2.insert_text((72, 72), "Total Fare: $100.00", fontname="F0", fontsize=12)
    d2.subset_fonts()
    d2.set_metadata({"producer": "Skia/PDF", "creator": "Chromium", "creationDate": "D:20261022100000Z", "modDate": "D:20261022100000Z"})
    d2.save(str(ttf_in), garbage=4, deflate=True, clean=True)
    d2.close()

    apply_pdf_operations(ttf_in, ttf_out, [EditOperation(op="replace", target="$100.00", replacement="$150.00")])
    audit2 = audit_pdf_integrity(ttf_out)
    assert audit2["status"] == "No signs of editing found"
    assert audit2["flags"] == []
    assert audit2["eof_count"] == 1
    assert audit2["mixed_subsets"] is False
    assert audit2["date_mismatch"] is False


def test_document_session_restores_after_ephemeral_storage_wipe(tmp_path: Path):
    import shutil
    import uuid
    from fastapi.testclient import TestClient
    from app.main import STORAGE_DIR, app
    from app.services.auth_service import register_user

    client = TestClient(app)
    reg = register_user("Persist Tester", f"persist_{uuid.uuid4().hex[:8]}@example.com", "Secret123!")
    token = reg["token"]
    headers = {"Authorization": f"Bearer {token}"}

    pdf_path = tmp_path / "sample.pdf"
    d = fitz.open()
    pg = d.new_page()
    pg.insert_text((72, 72), "Total Fare: $100.00")
    d.save(str(pdf_path))
    d.close()

    with pdf_path.open("rb") as f:
        up = client.post("/api/upload", headers=headers, files={"file": ("sample.pdf", f, "application/pdf")})
    assert up.status_code == 200
    doc_id = up.json()["doc_id"]

    # Simulate ephemeral container storage wipe (e.g. Render redeploy/restart)
    shutil.rmtree(STORAGE_DIR / doc_id, ignore_errors=True)
    assert not (STORAGE_DIR / doc_id / "meta.json").exists()

    # Session and preview should automatically restore from DB!
    res = client.get(f"/api/document/{doc_id}", headers=headers)
    assert res.status_code == 200
    assert res.json()["doc_id"] == doc_id
    prev_url = res.json()["preview"]["image_urls"][0]
    p_res = client.get(prev_url, headers=headers)
    assert p_res.status_code == 200


def test_multiline_uber_receipt_proportional_pdf_edit(tmp_path: Path):
    import uuid
    from fastapi.testclient import TestClient
    from app.main import app
    from app.services.auth_service import register_user

    client = TestClient(app)
    reg = register_user("Uber Tester", f"uber_{uuid.uuid4().hex[:8]}@example.com", "Secret123!")
    headers = {"Authorization": f"Bearer {reg['token']}"}

    pdf_path = tmp_path / "uber.pdf"
    d = fitz.open()
    pg = d.new_page()
    pg.insert_font(fontname="F0", fontfile="fonts/Roboto-Regular.ttf")
    pg.insert_text((40, 60), "Thanks for riding, Arzoo", fontname="F0", fontsize=18)
    pg.insert_text((40, 100), "Total", fontname="F0", fontsize=14)
    pg.insert_text((420, 100), "₹804.13", fontname="F0", fontsize=14)
    pg.insert_text((40, 140), "Trip charge", fontname="F0", fontsize=11)
    pg.insert_text((420, 140), "₹704.13", fontname="F0", fontsize=11)
    pg.insert_text((40, 160), "Paid to airport", fontname="F0", fontsize=11)
    pg.insert_text((420, 160), "₹250.00", fontname="F0", fontsize=11)
    pg.insert_text((40, 180), "Promotion", fontname="F0", fontsize=11)
    pg.insert_text((420, 180), "-₹150.00", fontname="F0", fontsize=11)
    d.subset_fonts()
    d.save(str(pdf_path))
    d.close()

    with pdf_path.open("rb") as f:
        up = client.post("/api/upload", headers=headers, files={"file": ("uber.pdf", f, "application/pdf")})
    assert up.status_code == 200
    doc_id = up.json()["doc_id"]

    ed = client.post(
        "/api/edit",
        headers=headers,
        json={"doc_id": doc_id, "instruction": "change total amount to 1204.13", "model": "smart-local"},
    )
    assert ed.status_code == 200
    body = ed.json()
    assert any(c["replacement"] == "₹1204.13" and c["locations"] >= 1 for c in body["changes"])
    assert any(c["replacement"] == "₹1054.39" and c["locations"] >= 1 for c in body["changes"])


def test_subset_font_edit_renders_valid_glyphs_not_tofu(tmp_path: Path):
    from app.models import EditOperation
    from app.services.pdf_editor import apply_pdf_operations

    in_pdf = tmp_path / "subset_in.pdf"
    out_pdf = tmp_path / "subset_out.pdf"
    d = fitz.open()
    pg = d.new_page()
    pg.insert_font(fontname="F0", fontfile="fonts/PlusJakartaSans-Regular.ttf")
    pg.insert_text((40, 72), "8.72 kilometres, 20 minutes", fontname="F0", fontsize=10.5)
    d.subset_fonts()
    d.save(str(in_pdf), garbage=4, deflate=True)
    d.close()

    apply_pdf_operations(
        in_pdf,
        out_pdf,
        [EditOperation(op="replace", target="8.72 kilometres, 20 minutes", replacement="8.72 kilometres, 35 minutes")],
    )
    d_out = fitz.open(str(out_pdf))
    txt = d_out[0].get_text()
    d_out.close()
    assert "8.72 kilometres, 35 minutes" in txt


def test_repeated_sequential_pdf_edits_keep_valid_glyphs(tmp_path: Path):
    from app.models import EditOperation
    from app.services.pdf_editor import apply_pdf_operations

    p0 = tmp_path / "v0.pdf"
    p1 = tmp_path / "v1.pdf"
    p2 = tmp_path / "v2.pdf"
    p3 = tmp_path / "v3.pdf"
    d = fitz.open()
    pg = d.new_page()
    pg.insert_font(fontname="F0", fontfile="fonts/Roboto-Regular.ttf")
    pg.insert_text((40, 60), "8.72 kilometres, 20 minutes", fontname="F0", fontsize=10.5)
    pg.insert_text((40, 90), "12/17/26 12:58 PM", fontname="F0", fontsize=10.5)
    pg.insert_text((40, 120), "The total of ₹804.13 has a GST of ₹69.14 included.", fontname="F0", fontsize=10.5)
    d.subset_fonts()
    d.save(str(p0), garbage=4, deflate=True)
    d.close()

    apply_pdf_operations(p0, p1, [EditOperation(op="replace", target="8.72 kilometres, 20 minutes", replacement="8.72 kilometres, 35 minutes")])
    apply_pdf_operations(p1, p2, [EditOperation(op="replace", target="₹804.13", replacement="₹1204.13")])
    apply_pdf_operations(p2, p3, [EditOperation(op="replace", target="12:58 PM", replacement="01:12 PM")])

    d3 = fitz.open(str(p3))
    txt = d3[0].get_text()
    d3.close()
    assert "\x00" not in txt
    assert "8.72 kilometres, 35 minutes" in txt
    assert "01:12 PM" in txt
    assert "₹1204.13" in txt
    assert "₹69.14" in txt


def test_pdf_preserves_stream_reading_order_after_edits(tmp_path: Path):
    from app.models import EditOperation
    from app.services.pdf_editor import apply_pdf_operations

    p0 = tmp_path / "orig.pdf"
    p1 = tmp_path / "edited.pdf"
    d = fitz.open()
    pg = d.new_page()
    pg.insert_font(fontname="F0", fontfile="fonts/Roboto-Regular.ttf")
    pg.insert_text((40, 100), "Total", fontname="F0", fontsize=14)
    pg.insert_text((420, 100), "₹804.13", fontname="F0", fontsize=14)
    pg.insert_text((40, 140), "Trip charge", fontname="F0", fontsize=11)
    pg.insert_text((420, 140), "₹704.13", fontname="F0", fontsize=11)
    pg.insert_text((40, 180), "Payments", fontname="F0", fontsize=11)
    pg.insert_text((420, 180), "₹804.13", fontname="F0", fontsize=11)
    d.subset_fonts()
    d.save(str(p0))
    d.close()

    apply_pdf_operations(
        p0,
        p1,
        [
            EditOperation(op="replace", target="₹804.13", replacement="₹1204.13"),
            EditOperation(op="replace", target="₹704.13", replacement="₹1054.39"),
        ],
    )
    d1 = fitz.open(str(p1))
    stream_lines = [ln.strip() for ln in d1[0].get_text().splitlines() if ln.strip()]
    d1.close()
    assert stream_lines == ["Total", "₹1204.13", "Trip charge", "₹1054.39", "Payments", "₹1204.13"]

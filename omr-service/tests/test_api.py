import pytest
import io
import zipfile
from test_helpers import make_synthetic_sheet_bytes


async def test_health(client):
    response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_process_single_image_returns_sheet_array(client):
    jpeg = make_synthetic_sheet_bytes()
    response = await client.post(
        "/process",
        files={"files": ("sheet.jpg", io.BytesIO(jpeg), "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    assert "sheets" in data
    assert isinstance(data["sheets"], list)
    assert len(data["sheets"]) == 1
    sheet = data["sheets"][0]
    assert "answers" in sheet
    assert len(sheet["answers"]) == 75
    assert "detected_student_no" in sheet
    assert "ocr_confidence" in sheet
    assert "bubble_issues" in sheet
    assert "processing_error" in sheet


async def test_process_invalid_file_returns_error_in_sheet(client):
    response = await client.post(
        "/process",
        files={"files": ("bad.jpg", io.BytesIO(b"not an image"), "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 1
    assert data["sheets"][0]["processing_error"] is not None


async def test_process_multiple_files_returns_multiple_sheets(client):
    jpeg = make_synthetic_sheet_bytes()
    response = await client.post(
        "/process",
        files=[
            ("files", ("sheet1.jpg", io.BytesIO(jpeg), "image/jpeg")),
            ("files", ("sheet2.jpg", io.BytesIO(jpeg), "image/jpeg")),
        ],
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 2


async def test_process_zip_file_returns_one_sheet_per_image(client):
    jpeg = make_synthetic_sheet_bytes()
    # Build a ZIP with 2 JPEG files
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("sheet1.jpg", jpeg)
        zf.writestr("sheet2.jpg", jpeg)
    zip_buf.seek(0)
    response = await client.post(
        "/process",
        files={"files": ("batch.zip", zip_buf, "application/zip")},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 2


async def test_process_ignores_non_image_files_in_zip(client):
    jpeg = make_synthetic_sheet_bytes()
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w") as zf:
        zf.writestr("sheet.jpg", jpeg)
        zf.writestr("readme.txt", b"ignore me")
        zf.writestr(".DS_Store", b"ignore me")
    zip_buf.seek(0)
    response = await client.post(
        "/process",
        files={"files": ("batch.zip", zip_buf, "application/zip")},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 1  # only the JPEG


# ── PDF-specific tests ────────────────────────────────────────────────────────

async def test_pdf_without_poppler_returns_pdf_rendering_unavailable(client):
    """When Poppler is not installed the response is HTTP 200 with a clear error — not decode_failed."""
    from unittest.mock import patch
    from pdf2image.exceptions import PDFInfoNotInstalledError

    fake_pdf = b"%PDF-1.4 fake content"
    with patch("pdf2image.convert_from_bytes",
               side_effect=PDFInfoNotInstalledError("no poppler")):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(fake_pdf), "application/pdf")},
        )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 1
    err = data["sheets"][0]["processing_error"]
    assert err is not None
    assert "decode_failed" not in err
    assert err.startswith("pdf_rendering_unavailable")


async def test_pdf_without_poppler_sets_failed_stage_pdf_expand(client):
    from unittest.mock import patch
    from pdf2image.exceptions import PDFInfoNotInstalledError

    fake_pdf = b"%PDF-1.4 fake"
    with patch("pdf2image.convert_from_bytes",
               side_effect=PDFInfoNotInstalledError("no poppler")):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(fake_pdf), "application/pdf")},
        )
    data = response.json()
    assert data["sheets"][0]["failed_stage"] == "pdf_expand"


async def test_pdf_with_poppler_returns_one_sheet_per_page(client):
    """When Poppler works, each PDF page produces one sheet result."""
    from unittest.mock import patch
    from PIL import Image

    fake_pages = [Image.new("RGB", (100, 100), "white") for _ in range(3)]
    with patch("pdf2image.convert_from_bytes", return_value=fake_pages):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(b"fake"), "application/pdf")},
        )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 3


async def test_pdf_sheet_result_includes_page_img_b64(client):
    """Each sheet result from a PDF upload includes page_img_b64 as a valid base64 JPEG."""
    import base64
    from unittest.mock import patch
    from PIL import Image

    fake_pages = [Image.new("RGB", (100, 100), "white")]
    with patch("pdf2image.convert_from_bytes", return_value=fake_pages):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(b"fake"), "application/pdf")},
        )
    data = response.json()
    sheet = data["sheets"][0]
    assert "page_img_b64" in sheet
    b64_str = sheet["page_img_b64"]
    assert b64_str is not None
    decoded = base64.b64decode(b64_str)
    assert decoded[:2] == b"\xff\xd8"  # JPEG magic bytes


async def test_jpeg_sheet_result_has_null_page_img_b64(client):
    """JPEG/PNG uploads have page_img_b64=null — Next.js uses the source file path."""
    jpeg = make_synthetic_sheet_bytes()
    response = await client.post(
        "/process",
        files={"files": ("sheet.jpg", io.BytesIO(jpeg), "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    sheet = data["sheets"][0]
    assert "page_img_b64" in sheet
    assert sheet["page_img_b64"] is None

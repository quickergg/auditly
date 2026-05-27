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

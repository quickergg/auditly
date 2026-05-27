# omr-service/main.py
from fastapi import FastAPI, UploadFile, File
from typing import Annotated
from processor import process_image
from format_utils import expand_upload

app = FastAPI(title="Auditly OMR Service", version="1.0.0")


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/process")
async def process_sheets(
    files: Annotated[list[UploadFile], File(description="Images, PDFs, or ZIP archives")]
):
    """
    Process one or more answer sheets.

    Accepts: JPEG, PNG (single), PDF (one sheet per page), ZIP (images inside).
    Returns: { "sheets": [ SheetResult, ... ] }
    """
    image_list: list[tuple[str, bytes]] = []
    for upload in files:
        raw = await upload.read()
        image_list.extend(expand_upload(upload.filename or "upload", raw))

    results = []
    for name, img_bytes in image_list:
        sheet = process_image(img_bytes)
        results.append(sheet.to_dict())

    return {"sheets": results}

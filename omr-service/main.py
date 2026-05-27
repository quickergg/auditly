from fastapi import FastAPI, UploadFile, File
from typing import Annotated
from processor import process_image

app = FastAPI(title="Auditly OMR Service", version="1.0.0")


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/process")
async def process_sheets(
    files: Annotated[list[UploadFile], File(description="One or more answer sheet images")]
):
    """
    Process one or more answer sheet images.

    Accepts multipart/form-data with field name 'files'.
    Returns: { "sheets": [ SheetResult, ... ] }
    """
    results = []
    for upload in files:
        image_bytes = await upload.read()
        sheet = process_image(image_bytes)
        results.append(sheet.to_dict())
    return {"sheets": results}

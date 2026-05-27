# omr-service/format_utils.py
"""
Utilities to normalize uploaded file bytes into a list of raw image
byte strings regardless of whether the upload is a JPEG, PNG, PDF, or ZIP.
"""
import io
import zipfile
from pathlib import Path

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


def expand_upload(filename: str, data: bytes) -> list[tuple[str, bytes]]:
    """
    Given an uploaded file's name and bytes, return a list of
    (name, raw_image_bytes) tuples ready to pass to process_image().

    Handles:
      - JPEG / PNG  -> [(filename, data)]
      - PDF         -> [(filename_p1.png, page1_bytes), ...]
      - ZIP         -> expand and recurse on images inside
    """
    ext = Path(filename).suffix.lower()

    if ext in IMAGE_EXTENSIONS:
        return [(filename, data)]

    if ext == ".pdf":
        return _pdf_to_images(filename, data)

    if ext == ".zip":
        return _zip_to_images(data)

    # Unknown format -- return as-is and let process_image handle the error
    return [(filename, data)]


def _pdf_to_images(pdf_name: str, data: bytes) -> list[tuple[str, bytes]]:
    """Convert each page of a PDF to a PNG image."""
    try:
        from pdf2image import convert_from_bytes
        pages = convert_from_bytes(data, dpi=300, fmt="png")
    except Exception:
        return [(pdf_name, data)]  # process_image will fail gracefully

    results = []
    stem = Path(pdf_name).stem
    for i, page in enumerate(pages, start=1):
        buf = io.BytesIO()
        page.save(buf, format="PNG")
        results.append((f"{stem}_p{i}.png", buf.getvalue()))
    return results


def _zip_to_images(data: bytes) -> list[tuple[str, bytes]]:
    """Extract images from a ZIP archive."""
    results = []
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for name in sorted(zf.namelist()):
                ext = Path(name).suffix.lower()
                if ext not in IMAGE_EXTENSIONS:
                    continue
                img_bytes = zf.read(name)
                results.append((name, img_bytes))
    except Exception:
        pass
    return results

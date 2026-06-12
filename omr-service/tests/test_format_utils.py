"""Tests for format_utils.expand_upload().

Patch target for pdf2image is "pdf2image.convert_from_bytes" — the function
is imported lazily inside _pdf_to_images() on each call, so patching at the
source module captures the lazy import correctly.
"""
import io
import sys
import os
import zipfile

import pytest
from unittest.mock import patch
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from format_utils import expand_upload, PdfExpansionError


class TestExpandUploadPassthrough:
    def test_jpeg_returned_as_is(self):
        data = b"fake jpeg bytes"
        assert expand_upload("sheet.jpg", data) == [("sheet.jpg", data)]

    def test_png_returned_as_is(self):
        data = b"fake png bytes"
        assert expand_upload("sheet.png", data) == [("sheet.png", data)]

    def test_jpeg_uppercase_extension(self):
        data = b"fake bytes"
        assert expand_upload("SHEET.JPG", data) == [("SHEET.JPG", data)]

    def test_unknown_extension_returned_as_is(self):
        data = b"unknown format"
        assert expand_upload("sheet.tiff", data) == [("sheet.tiff", data)]


class TestExpandUploadZip:
    def _make_zip(self, files: dict) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            for name, content in files.items():
                zf.writestr(name, content)
        return buf.getvalue()

    def test_zip_extracts_image_files(self):
        zip_data = self._make_zip({"a.jpg": b"img1", "b.png": b"img2"})
        result = expand_upload("batch.zip", zip_data)
        names = [r[0] for r in result]
        assert "a.jpg" in names and "b.png" in names

    def test_zip_skips_non_image_files(self):
        zip_data = self._make_zip({"a.jpg": b"img", "readme.txt": b"ignore"})
        result = expand_upload("batch.zip", zip_data)
        assert len(result) == 1 and result[0][0] == "a.jpg"


class TestExpandUploadPdf:
    def _fake_pages(self, count: int) -> list:
        return [Image.new("RGB", (100, 100), "white") for _ in range(count)]

    def test_pdf_raises_pdf_expansion_error_when_poppler_missing(self):
        from pdf2image.exceptions import PDFInfoNotInstalledError
        with patch("pdf2image.convert_from_bytes",
                   side_effect=PDFInfoNotInstalledError("no poppler")):
            with pytest.raises(PdfExpansionError) as exc_info:
                expand_upload("sheet.pdf", b"%PDF-1.4 fake")
        msg = str(exc_info.value)
        assert "decode_failed" not in msg
        assert "Poppler" in msg or "unavailable" in msg.lower()

    def test_pdf_raises_pdf_expansion_error_for_corrupt_pdf(self):
        from pdf2image.exceptions import PDFPageCountError
        with patch("pdf2image.convert_from_bytes",
                   side_effect=PDFPageCountError("bad pdf", "pdfinfo")):
            with pytest.raises(PdfExpansionError) as exc_info:
                expand_upload("corrupt.pdf", b"garbage")
        msg = str(exc_info.value).lower()
        assert "corrupt" in msg or "unreadable" in msg

    def test_pdf_raises_pdf_expansion_error_on_generic_exception(self):
        """Verifies that no generic exception silently falls through."""
        with patch("pdf2image.convert_from_bytes",
                   side_effect=RuntimeError("unexpected")):
            with pytest.raises(PdfExpansionError):
                expand_upload("sheet.pdf", b"fake")

    def test_pdf_returns_one_tuple_per_page(self):
        with patch("pdf2image.convert_from_bytes",
                   return_value=self._fake_pages(3)):
            result = expand_upload("sheet.pdf", b"fake-pdf")
        assert len(result) == 3

    def test_pdf_names_pages_with_stem_and_index(self):
        with patch("pdf2image.convert_from_bytes",
                   return_value=self._fake_pages(3)):
            result = expand_upload("my-scan.pdf", b"fake-pdf")
        assert result[0][0] == "my-scan_p1.jpg"
        assert result[1][0] == "my-scan_p2.jpg"
        assert result[2][0] == "my-scan_p3.jpg"

    def test_pdf_page_bytes_are_valid_jpeg(self):
        with patch("pdf2image.convert_from_bytes",
                   return_value=self._fake_pages(1)):
            result = expand_upload("sheet.pdf", b"fake-pdf")
        _, page_bytes = result[0]
        assert page_bytes[:2] == b"\xff\xd8"  # JPEG magic bytes

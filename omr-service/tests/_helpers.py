"""Shared test helpers.

These are plain functions imported directly by test modules — not pytest
fixtures. Keeping them in a non-conftest module makes the import explicit
and grep-able. Both existing and new test files use this module; no
test-to-test imports.
"""
import os

import pytest


def skip_if_missing(path: str, purpose: str = "") -> str:
    """Return `path` if the file exists; otherwise call pytest.skip().

    The optional `purpose` argument names the test's intent so a skipped
    test communicates *what is being deferred* (e.g. "validating reference
    scan acceptance after column-2 fix") rather than the bare "file
    missing". Callers should set it whenever the skip would otherwise
    be opaque.
    """
    if not os.path.exists(path):
        msg = f"benchmark/upload file not present: {path}"
        if purpose:
            msg += f"  (test was verifying: {purpose})"
        pytest.skip(msg)
    return path

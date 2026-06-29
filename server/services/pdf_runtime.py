from __future__ import annotations

import base64

import pymupdf


def _png_data_url(pixmap: pymupdf.Pixmap) -> str:
    return "data:image/png;base64," + base64.b64encode(pixmap.tobytes("png")).decode("ascii")


def _render_page(path: str, page_index: int, scale: float) -> str:
    document = pymupdf.open(path)
    try:
        page = document[page_index]
        pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        return _png_data_url(pixmap)
    finally:
        document.close()


def render_document_preview(path: str) -> str:
    return _render_page(path, 0, 1.7)


def render_page_preview(path: str, page_index: int) -> str:
    return _render_page(path, page_index, 1.7)


def render_document_pages(path: str, scale: float = 1.7) -> list[str]:
    document = pymupdf.open(path)
    try:
        previews: list[str] = []
        for page in document:
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
            previews.append(_png_data_url(pixmap))
        return previews
    finally:
        document.close()

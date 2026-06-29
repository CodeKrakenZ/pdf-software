from __future__ import annotations

import base64
from pathlib import Path
from uuid import uuid4

import pymupdf

from config import OUTPUTS_ROOT, UPLOADS_ROOT
from models import PageItem, UploadedDocument


def _safe_stem(filename: str) -> str:
    sanitized = "".join(character if character.isalnum() or character in {"-", "_"} else "-" for character in Path(filename).stem)
    return sanitized.strip("-_") or "document"


def _png_data_url(pixmap: pymupdf.Pixmap) -> str:
    encoded = base64.b64encode(pixmap.tobytes("png")).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _output_url(path: Path) -> str:
    return f"/storage/{path.relative_to(OUTPUTS_ROOT.parent).as_posix()}"


def _detect_source_type(name: str) -> str:
    suffix = Path(name).suffix.lower()
    if suffix == ".pdf":
        return "pdf"
    if suffix in {".png", ".jpg", ".jpeg", ".webp"}:
        return "image"
    raise ValueError(f"Unsupported upload type: {suffix or name}")


def save_upload(name: str, content: bytes) -> tuple[UploadedDocument, list[PageItem]]:
    document_id = uuid4().hex
    safe_stem = _safe_stem(name)
    suffix = Path(name).suffix.lower() or ".bin"
    source_type = _detect_source_type(name)
    upload_path = UPLOADS_ROOT / f"{document_id}-{safe_stem}{suffix}"
    upload_path.write_bytes(content)

    if source_type == "pdf":
        document = pymupdf.open(upload_path)
    else:
        document = pymupdf.open(stream=content, filetype=suffix.lstrip("."))

    page_items: list[PageItem] = []
    document_preview_url = ""

    for source_index, page in enumerate(document):
        pixmap = page.get_pixmap(matrix=pymupdf.Matrix(0.58, 0.58), alpha=False)
        thumb_url = _png_data_url(pixmap)

        if source_index == 0:
            document_preview_url = thumb_url

        page_items.append(
            PageItem(
                id=f"{document_id}-page-{source_index + 1}",
                document_id=document_id,
                document_name=name,
                page_number=source_index + 1,
                source_index=source_index,
                thumb_url=thumb_url,
            )
        )

    uploaded_document = UploadedDocument(
        id=document_id,
        name=name,
        path=str(upload_path),
        page_count=len(document),
        preview_url=document_preview_url,
        source_type=source_type,
    )
    document.close()
    return uploaded_document, page_items


def open_documents(documents: list[UploadedDocument]) -> dict[str, pymupdf.Document]:
    return {document.id: pymupdf.open(document.path) for document in documents}


def close_documents(opened: dict[str, pymupdf.Document]) -> None:
    for document in opened.values():
        document.close()


def save_output(document: pymupdf.Document, base_name: str) -> str:
    output_path = OUTPUTS_ROOT / f"{uuid4().hex[:8]}-{_safe_stem(base_name)}.pdf"
    document.save(output_path)
    document.close()
    return _output_url(output_path)


def save_binary_output(content: bytes, filename: str) -> str:
    output_path = OUTPUTS_ROOT / f"{uuid4().hex[:8]}-{filename}"
    output_path.write_bytes(content)
    return _output_url(output_path)

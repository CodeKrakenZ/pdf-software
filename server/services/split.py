from __future__ import annotations

from io import BytesIO
import pymupdf
from zipfile import ZIP_DEFLATED, ZipFile

from config import OUTPUTS_ROOT
from models import PageItem, UploadedDocument
from services.documents import _safe_stem, close_documents, open_documents, save_binary_output, save_output


def split_by_markers(
    uploaded_documents: list[UploadedDocument],
    ordered_pages: list[PageItem],
    split_after_page_ids: list[str],
) -> list[str]:
    if not ordered_pages:
        return []

    groups: list[list[PageItem]] = []
    current_group: list[PageItem] = []

    for page in ordered_pages:
        if page.deleted:
            continue

        current_group.append(page)
        if page.id in split_after_page_ids:
            groups.append(current_group)
            current_group = []

    if current_group:
        groups.append(current_group)

    opened = open_documents(uploaded_documents)
    output_urls: list[str] = []

    try:
        base_name = _safe_stem(uploaded_documents[0].name.rsplit(".", 1)[0]) if uploaded_documents else "split"
        for index, group in enumerate(groups, start=1):
            output = pymupdf.open()

            for page in group:
                source = opened[page.document_id]
                output.insert_pdf(source, from_page=page.source_index, to_page=page.source_index)
                new_page = output[-1]
                if page.rotation:
                    new_page.set_rotation(page.rotation)

            output_urls.append(save_output(output, f"{base_name}-pages-{index}"))
    finally:
        close_documents(opened)

    return output_urls


def build_split_bundle(output_urls: list[str], bundle_name: str = "split-files.zip") -> str | None:
    if not output_urls:
        return None

    archive_buffer = BytesIO()
    with ZipFile(archive_buffer, "w", ZIP_DEFLATED) as archive:
        for output_url in output_urls:
            output_name = output_url.split("/")[-1]
            output_path = OUTPUTS_ROOT / output_name
            if output_path.exists():
                archive.write(output_path, arcname=output_path.name)

    return save_binary_output(archive_buffer.getvalue(), bundle_name)

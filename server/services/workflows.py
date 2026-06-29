from __future__ import annotations

from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from openpyxl import Workbook
from PIL import Image
import pymupdf
from pptx import Presentation

from models import PageItem, UploadedDocument
from services.documents import close_documents, open_documents, save_binary_output, save_output


def export_pages(
    uploaded_documents: list[UploadedDocument],
    ordered_pages: list[PageItem],
    *,
    base_name: str,
) -> str | None:
    pages_to_export = [page for page in ordered_pages if not page.deleted]
    if not pages_to_export:
        return None

    opened = open_documents(uploaded_documents)
    output = pymupdf.open()

    try:
        for page in pages_to_export:
            source_document = next((document for document in uploaded_documents if document.id == page.document_id), None)
            if source_document is None:
                continue

            source = opened[page.document_id]
            if source_document.source_type == "pdf":
                output.insert_pdf(source, from_page=page.source_index, to_page=page.source_index)
                new_page = output[-1]
                if page.rotation:
                    new_page.set_rotation(page.rotation)
            else:
                pdf_bytes = source.convert_to_pdf()
                image_pdf = pymupdf.open("pdf", pdf_bytes)
                try:
                    output.insert_pdf(image_pdf, from_page=0, to_page=0)
                    new_page = output[-1]
                    if page.rotation:
                        new_page.set_rotation(page.rotation)
                finally:
                    image_pdf.close()

        return save_output(output, base_name)
    finally:
        close_documents(opened)


def merge_documents(uploaded_documents: list[UploadedDocument], ordered_pages: list[PageItem]) -> str | None:
    return export_pages(uploaded_documents, ordered_pages, base_name="merged-document")


def delete_pages(uploaded_documents: list[UploadedDocument], ordered_pages: list[PageItem]) -> str | None:
    return export_pages(uploaded_documents, ordered_pages, base_name="deleted-pages")


def rotate_pages(uploaded_documents: list[UploadedDocument], ordered_pages: list[PageItem]) -> str | None:
    return export_pages(uploaded_documents, ordered_pages, base_name="rotated-pages")


def extract_pages(uploaded_documents: list[UploadedDocument], ordered_pages: list[PageItem]) -> str | None:
    selected_pages = [page for page in ordered_pages if page.selected and not page.deleted]
    return export_pages(uploaded_documents, selected_pages, base_name="extracted-pages")


def compress_document(uploaded_documents: list[UploadedDocument], ordered_pages: list[PageItem]) -> str | None:
    pages_to_export = [page for page in ordered_pages if not page.deleted]
    if not pages_to_export:
        return None

    opened = open_documents(uploaded_documents)
    output = pymupdf.open()

    try:
        for page in pages_to_export:
            source_document = next((document for document in uploaded_documents if document.id == page.document_id), None)
            if source_document is None or source_document.source_type != "pdf":
                continue
            source = opened[page.document_id]
            output.insert_pdf(source, from_page=page.source_index, to_page=page.source_index)
            new_page = output[-1]
            if page.rotation:
                new_page.set_rotation(page.rotation)

        output_path = BytesIO()
        output.save(output_path, garbage=4, deflate=True, use_objstms=1, compression_effort=100)
        output.close()
        return save_binary_output(output_path.getvalue(), "compressed-document.pdf")
    finally:
        close_documents(opened)


def convert_from_pdf(uploaded_documents: list[UploadedDocument], ordered_pages: list[PageItem]) -> str | None:
    pages_to_export = [page for page in ordered_pages if not page.deleted]
    if not pages_to_export:
        return None

    opened = open_documents(uploaded_documents)
    archive_buffer = BytesIO()

    try:
        with ZipFile(archive_buffer, "w", ZIP_DEFLATED) as archive:
            for index, page in enumerate(pages_to_export, start=1):
                source_document = next((document for document in uploaded_documents if document.id == page.document_id), None)
                if source_document is None or source_document.source_type != "pdf":
                    continue

                source = opened[page.document_id]
                source_page = source[page.source_index]
                pixmap = source_page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False)
                archive.writestr(
                    f"{Path(page.file_name if hasattr(page, 'file_name') else page.document_name).stem}-page-{index}.png",
                    pixmap.tobytes("png"),
                )

        return save_binary_output(archive_buffer.getvalue(), "converted-pages.zip")
    finally:
        close_documents(opened)


def export_output_as_images(path: str, image_format: str = "png") -> str:
    document = pymupdf.open(path)
    archive_buffer = BytesIO()

    try:
        with ZipFile(archive_buffer, "w", ZIP_DEFLATED) as archive:
            base_name = Path(path).stem
            for index, page in enumerate(document, start=1):
                pixmap = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False)
                archive.writestr(
                    f"{base_name}-page-{index}.{image_format}",
                    pixmap.tobytes(image_format),
                )
        return save_binary_output(archive_buffer.getvalue(), f"{Path(path).stem}-{image_format}-pages.zip")
    finally:
        document.close()


def compress_output_file(path: str) -> str:
    source = pymupdf.open(path)
    output = pymupdf.open()

    try:
        output.insert_pdf(source)
        output_path = BytesIO()
        output.save(output_path, garbage=4, deflate=True, use_objstms=1, compression_effort=100)
        output.close()
        return save_binary_output(output_path.getvalue(), f"{Path(path).stem}-compressed.pdf")
    finally:
        source.close()


def export_output_as_docx(path: str) -> str:
    source = pymupdf.open(path)
    document = Document()

    try:
        for index, page in enumerate(source, start=1):
            document.add_heading(f"Page {index}", level=1)
            text = page.get_text("text").strip()
            document.add_paragraph(text or "[No extractable text on this page]")
        output_buffer = BytesIO()
        document.save(output_buffer)
        return save_binary_output(output_buffer.getvalue(), f"{Path(path).stem}.docx")
    finally:
        source.close()


def export_output_as_pptx(path: str) -> str:
    source = pymupdf.open(path)
    presentation = Presentation()
    blank_layout = presentation.slide_layouts[6]

    try:
        for page in source:
            slide = presentation.slides.add_slide(blank_layout)
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False)
            image_stream = BytesIO(pixmap.tobytes("png"))
            slide.shapes.add_picture(
                image_stream,
                0,
                0,
                width=presentation.slide_width,
                height=presentation.slide_height,
            )
        output_buffer = BytesIO()
        presentation.save(output_buffer)
        return save_binary_output(output_buffer.getvalue(), f"{Path(path).stem}.pptx")
    finally:
        source.close()


def export_output_as_xlsx(path: str) -> str:
    source = pymupdf.open(path)
    workbook = Workbook()
    default_sheet = workbook.active
    workbook.remove(default_sheet)

    try:
        for index, page in enumerate(source, start=1):
            sheet = workbook.create_sheet(title=f"Page {index}"[:31])
            text = page.get_text("text").strip()
            lines = text.splitlines() or ["[No extractable text on this page]"]
            for row_index, line in enumerate(lines, start=1):
                sheet.cell(row=row_index, column=1, value=line)
            sheet.column_dimensions["A"].width = 100
        output_buffer = BytesIO()
        workbook.save(output_buffer)
        return save_binary_output(output_buffer.getvalue(), f"{Path(path).stem}.xlsx")
    finally:
        source.close()


def export_output_as_single_image(path: str, image_format: str = "png") -> str:
    source = pymupdf.open(path)

    try:
        page_images: list[Image.Image] = []
        widths: list[int] = []
        heights: list[int] = []

        for page in source:
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False)
            image = Image.open(BytesIO(pixmap.tobytes("png"))).convert("RGB")
            page_images.append(image)
            widths.append(image.width)
            heights.append(image.height)

        if not page_images:
            raise ValueError("No pages available to export")

        canvas = Image.new("RGB", (max(widths), sum(heights)), "white")
        y_offset = 0
        for image in page_images:
            canvas.paste(image, ((canvas.width - image.width) // 2, y_offset))
            y_offset += image.height

        output_buffer = BytesIO()
        save_format = "JPEG" if image_format == "jpg" else "PNG"
        save_kwargs = {"quality": 92} if save_format == "JPEG" else {}
        canvas.save(output_buffer, format=save_format, **save_kwargs)
        return save_binary_output(output_buffer.getvalue(), f"{Path(path).stem}.{image_format}")
    finally:
        source.close()


def export_output_as_svg(path: str) -> str:
    source = pymupdf.open(path)

    try:
        if source.page_count == 1:
            svg_markup = source[0].get_svg_image()
            return save_binary_output(svg_markup.encode("utf-8"), f"{Path(path).stem}.svg")

        archive_buffer = BytesIO()
        with ZipFile(archive_buffer, "w", ZIP_DEFLATED) as archive:
            base_name = Path(path).stem
            for index, page in enumerate(source, start=1):
                archive.writestr(f"{base_name}-page-{index}.svg", page.get_svg_image())
        return save_binary_output(archive_buffer.getvalue(), f"{Path(path).stem}-svg-pages.zip")
    finally:
        source.close()


def export_output_as_txt(path: str) -> str:
    source = pymupdf.open(path)

    try:
        sections: list[str] = []
        for index, page in enumerate(source, start=1):
            text = page.get_text("text").strip()
            sections.append(f"Page {index}\n\n{text or '[No extractable text on this page]'}")
        content = ("\n\n" + ("-" * 40) + "\n\n").join(sections) if sections else ""
        return save_binary_output(content.encode("utf-8"), f"{Path(path).stem}.txt")
    finally:
        source.close()

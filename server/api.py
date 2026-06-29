from __future__ import annotations

from pathlib import Path
import shutil
import subprocess

from fastapi import FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from config import OUTPUTS_ROOT, STORAGE_ROOT, UPLOADS_ROOT
from models import UploadedDocument
from schemas import (
    HealthResponse,
    PreviewResponse,
    OutputPreviewPagesResponse,
    OutputExportResponse,
    OutputRenameRequest,
    OutputRenameResponse,
    SessionMutationRequest,
    SessionResponse,
    SplitWorkflowResponse,
    UploadResponse,
    WorkflowRequest,
    WorkflowResponse,
)
from services.documents import save_upload
from services.documents import _output_url, _safe_stem
from services.pdf_runtime import render_document_pages, render_document_preview, render_page_preview
from services.sessions import append_session_uploads, apply_session_mutation, create_session, delete_session, get_session
from services.split import build_split_bundle, split_by_markers
from services.workflows import compress_document, compress_output_file, convert_from_pdf, delete_pages, export_output_as_images, export_pages, extract_pages, merge_documents, rotate_pages
from services.workflows import export_output_as_docx, export_output_as_pptx, export_output_as_single_image, export_output_as_svg, export_output_as_txt, export_output_as_xlsx


def _resolve_upload_path(document_id: str) -> Path:
    matches = list(UPLOADS_ROOT.glob(f"{document_id}-*"))
    if not matches:
        raise HTTPException(status_code=404, detail="Document not found")
    return matches[0]


def _resolve_output_path(output_name: str) -> Path:
    path = (OUTPUTS_ROOT / output_name).resolve()
    outputs_root = OUTPUTS_ROOT.resolve()
    if outputs_root not in path.parents or not path.exists():
        raise HTTPException(status_code=404, detail="Output file not found")
    return path


def _reveal_in_file_manager(path: Path) -> None:
    target = path.parent
    if shutil.which("xdg-open"):
        subprocess.Popen(["xdg-open", str(target)])
        return
    raise HTTPException(status_code=500, detail="No supported file manager opener found")


app = FastAPI(title="PDFFlow API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/storage", StaticFiles(directory=STORAGE_ROOT), name="storage")


def _session_response(session_id: str, session) -> SessionResponse:
    return SessionResponse(
        session_id=session_id,
        uploaded_documents=[
            {
                "id": document.id,
                "name": document.name,
                "page_count": document.page_count,
                "preview_url": document.preview_url,
                "source_type": document.source_type,
            }
            for document in session.uploaded_documents
        ],
        page_items=[
            {
                "id": page.id,
                "document_id": page.document_id,
                "document_name": page.document_name,
                "page_number": page.page_number,
                "source_index": page.source_index,
                "thumb_url": page.thumb_url,
                "selected": page.selected,
                "rotation": page.rotation,
                "deleted": page.deleted,
            }
            for page in session.page_items
        ],
        split_after_page_ids=session.split_after_page_ids,
        split_every_n=session.split_every_n,
    )


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok")


@app.get("/api/sessions/{session_id}", response_model=SessionResponse)
def read_session(session_id: str) -> SessionResponse:
    session = get_session(session_id)
    return _session_response(session_id, session)


@app.post("/api/sessions/{session_id}/mutations", response_model=SessionResponse)
def mutate_session_state(session_id: str, payload: SessionMutationRequest) -> SessionResponse:
    session = apply_session_mutation(
        session_id,
        payload.action,
        payload.page_id,
        payload.target_page_id,
        payload.document_id,
        payload.split_every_n,
    )
    return _session_response(session_id, session)


@app.post("/api/uploads", response_model=UploadResponse)
async def upload_pdfs(files: list[UploadFile] = File(...), session_id: str | None = Form(default=None)) -> UploadResponse:
    uploaded_documents: list[UploadedDocument] = []
    page_items: list[PageItem] = []

    for upload in files:
        if not upload.filename:
            continue

        content = await upload.read()
        try:
            document, pages = save_upload(upload.filename, content)
        except ValueError:
            continue
        uploaded_documents.append(document)
        page_items.extend(pages)

    if not uploaded_documents:
        raise HTTPException(status_code=400, detail="No supported files were uploaded")

    if session_id:
        session = append_session_uploads(session_id, uploaded_documents, page_items)
    else:
        session_id = create_session(uploaded_documents, page_items)
        session = get_session(session_id)
    return _session_response(session_id, session)


@app.delete("/api/sessions/{session_id}", status_code=204)
def drop_session(session_id: str) -> Response:
    delete_session(session_id)
    return Response(status_code=204)


@app.get("/api/documents/{document_id}/preview", response_model=PreviewResponse)
def document_preview(document_id: str) -> PreviewResponse:
    path = _resolve_upload_path(document_id)
    return PreviewResponse(preview_url=render_document_preview(str(path)))


@app.get("/api/documents/{document_id}/pages/{page_number}/preview", response_model=PreviewResponse)
def page_preview(document_id: str, page_number: int) -> PreviewResponse:
    if page_number < 1:
        raise HTTPException(status_code=400, detail="page_number must be >= 1")
    path = _resolve_upload_path(document_id)
    return PreviewResponse(preview_url=render_page_preview(str(path), page_number - 1))


@app.get("/api/outputs/{output_name}/preview-pages", response_model=OutputPreviewPagesResponse)
def output_preview_pages(output_name: str) -> OutputPreviewPagesResponse:
    path = _resolve_output_path(output_name)
    if path.suffix.lower() != ".pdf":
        return OutputPreviewPagesResponse(page_count=0, preview_urls=[])
    preview_urls = render_document_pages(str(path), scale=1.45)
    return OutputPreviewPagesResponse(page_count=len(preview_urls), preview_urls=preview_urls)


@app.post("/api/outputs/{output_name}/rename", response_model=OutputRenameResponse)
def rename_output_file(output_name: str, payload: OutputRenameRequest) -> OutputRenameResponse:
    path = _resolve_output_path(output_name)
    requested_name = payload.filename.strip()
    if not requested_name:
        raise HTTPException(status_code=400, detail="filename is required")

    requested_path = Path(requested_name)
    suffix = path.suffix
    next_stem = _safe_stem(requested_path.stem or requested_name)
    next_suffix = requested_path.suffix or suffix
    next_path = path.with_name(f"{next_stem}{next_suffix}")

    if next_path == path:
        return OutputRenameResponse(output_url=_output_url(next_path))

    if next_path.exists():
        raise HTTPException(status_code=409, detail="A file with this name already exists")

    path.rename(next_path)
    return OutputRenameResponse(output_url=_output_url(next_path))


@app.post("/api/outputs/{output_name}/reveal", status_code=204)
def reveal_output_file(output_name: str) -> Response:
    path = _resolve_output_path(output_name)
    _reveal_in_file_manager(path)
    return Response(status_code=204)


@app.delete("/api/outputs/{output_name}", status_code=204)
def delete_output_file(output_name: str) -> Response:
    path = _resolve_output_path(output_name)
    path.unlink(missing_ok=True)
    return Response(status_code=204)


@app.post("/api/outputs/{output_name}/export/{export_format}", response_model=OutputExportResponse)
def export_output_file(output_name: str, export_format: str) -> OutputExportResponse:
    path = _resolve_output_path(output_name)
    if path.suffix.lower() != ".pdf":
        raise HTTPException(status_code=400, detail="Only PDF outputs can be exported")

    if export_format == "compressed-pdf":
        return OutputExportResponse(output_url=compress_output_file(str(path)))
    if export_format == "png-zip":
        return OutputExportResponse(output_url=export_output_as_images(str(path), "png"))
    if export_format == "jpg-zip":
        return OutputExportResponse(output_url=export_output_as_images(str(path), "jpg"))
    if export_format == "docx":
        return OutputExportResponse(output_url=export_output_as_docx(str(path)))
    if export_format == "pptx":
        return OutputExportResponse(output_url=export_output_as_pptx(str(path)))
    if export_format == "xlsx":
        return OutputExportResponse(output_url=export_output_as_xlsx(str(path)))
    if export_format == "merged-png":
        return OutputExportResponse(output_url=export_output_as_single_image(str(path), "png"))
    if export_format == "merged-jpg":
        return OutputExportResponse(output_url=export_output_as_single_image(str(path), "jpg"))
    if export_format == "svg":
        return OutputExportResponse(output_url=export_output_as_svg(str(path)))
    if export_format == "txt":
        return OutputExportResponse(output_url=export_output_as_txt(str(path)))

    raise HTTPException(status_code=400, detail=f"Unsupported export format: {export_format}")


@app.post("/api/workflows/merge", response_model=WorkflowResponse)
def merge_workflow(payload: WorkflowRequest) -> WorkflowResponse:
    session = get_session(payload.session_id)
    return WorkflowResponse(output_url=merge_documents(session.uploaded_documents, session.page_items))


@app.post("/api/workflows/delete", response_model=WorkflowResponse)
def delete_workflow(payload: WorkflowRequest) -> WorkflowResponse:
    session = get_session(payload.session_id)
    return WorkflowResponse(output_url=delete_pages(session.uploaded_documents, session.page_items))


@app.post("/api/workflows/rotate", response_model=WorkflowResponse)
def rotate_workflow(payload: WorkflowRequest) -> WorkflowResponse:
    session = get_session(payload.session_id)
    return WorkflowResponse(output_url=rotate_pages(session.uploaded_documents, session.page_items))


@app.post("/api/workflows/extract", response_model=WorkflowResponse)
def extract_workflow(payload: WorkflowRequest) -> WorkflowResponse:
    session = get_session(payload.session_id)
    return WorkflowResponse(output_url=extract_pages(session.uploaded_documents, session.page_items))


@app.post("/api/workflows/split", response_model=SplitWorkflowResponse)
def split_workflow(payload: WorkflowRequest) -> SplitWorkflowResponse:
    session = get_session(payload.session_id)
    output_urls = split_by_markers(
        session.uploaded_documents,
        session.page_items,
        session.split_after_page_ids,
    )
    bundle_name = f"{_safe_stem(Path(session.uploaded_documents[0].name).stem) if session.uploaded_documents else 'split'}-pages.zip"
    return SplitWorkflowResponse(
        output_urls=output_urls,
        bundle_url=build_split_bundle(output_urls, bundle_name),
    )


@app.post("/api/workflows/compress", response_model=WorkflowResponse)
def compress_workflow(payload: WorkflowRequest) -> WorkflowResponse:
    session = get_session(payload.session_id)
    return WorkflowResponse(output_url=compress_document(session.uploaded_documents, session.page_items))


@app.post("/api/workflows/convert-to", response_model=WorkflowResponse)
def convert_to_workflow(payload: WorkflowRequest) -> WorkflowResponse:
    session = get_session(payload.session_id)
    return WorkflowResponse(
        output_url=export_pages(session.uploaded_documents, session.page_items, base_name="converted-to-pdf")
    )


@app.post("/api/workflows/convert-from", response_model=WorkflowResponse)
def convert_from_workflow(payload: WorkflowRequest) -> WorkflowResponse:
    session = get_session(payload.session_id)
    return WorkflowResponse(output_url=convert_from_pdf(session.uploaded_documents, session.page_items))

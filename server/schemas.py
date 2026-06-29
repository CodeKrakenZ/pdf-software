from __future__ import annotations

from pydantic import BaseModel, Field


class UploadedDocumentPayload(BaseModel):
    id: str
    name: str
    page_count: int
    preview_url: str
    source_type: str = "pdf"


class PageItemPayload(BaseModel):
    id: str
    document_id: str
    document_name: str
    page_number: int
    source_index: int
    thumb_url: str
    selected: bool = False
    rotation: int = 0
    deleted: bool = False


class UploadResponse(BaseModel):
    session_id: str
    uploaded_documents: list[UploadedDocumentPayload]
    page_items: list[PageItemPayload]
    split_after_page_ids: list[str] = Field(default_factory=list)
    split_every_n: int = 1


class SessionResponse(UploadResponse):
    pass


class WorkflowRequest(BaseModel):
    session_id: str


class SessionMutationRequest(BaseModel):
    action: str
    page_id: str | None = None
    target_page_id: str | None = None
    document_id: str | None = None
    split_every_n: int | None = None


class WorkflowResponse(BaseModel):
    output_url: str | None


class SplitWorkflowResponse(BaseModel):
    output_urls: list[str]
    bundle_url: str | None = None


class PreviewResponse(BaseModel):
    preview_url: str


class OutputPreviewPagesResponse(BaseModel):
    page_count: int
    preview_urls: list[str]


class OutputRenameRequest(BaseModel):
    filename: str


class OutputRenameResponse(BaseModel):
    output_url: str


class OutputExportResponse(BaseModel):
    output_url: str


class HealthResponse(BaseModel):
    status: str

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(slots=True)
class ToolDefinition:
    id: str
    name: str
    description: str
    accent_class: str


@dataclass(slots=True)
class UploadedDocument:
    id: str
    name: str
    path: str
    page_count: int
    preview_url: str
    source_type: str = "pdf"


@dataclass(slots=True)
class PageItem:
    id: str
    document_id: str
    document_name: str
    page_number: int
    source_index: int
    thumb_url: str
    selected: bool = False
    rotation: int = 0
    deleted: bool = False


@dataclass(slots=True)
class SessionState:
    active_tool: str | None = None
    uploaded_documents: list[UploadedDocument] = field(default_factory=list)
    page_items: list[PageItem] = field(default_factory=list)
    split_after_page_ids: list[str] = field(default_factory=list)
    split_every_n: int = 1
    output_files: list[str] = field(default_factory=list)

    def reset_workspace(self) -> None:
        self.uploaded_documents.clear()
        self.page_items.clear()
        self.split_after_page_ids.clear()
        self.split_every_n = 1
        self.output_files.clear()

    def reset_all(self) -> None:
        self.active_tool = None
        self.reset_workspace()

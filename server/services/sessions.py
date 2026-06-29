from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException

from config import SESSIONS_ROOT
from models import PageItem, SessionState, UploadedDocument


_SESSIONS: dict[str, SessionState] = {}


def _session_path(session_id: str) -> Path:
    return SESSIONS_ROOT / f"{session_id}.json"


def _persist_session(session_id: str, session: SessionState) -> None:
    _session_path(session_id).write_text(json.dumps(asdict(session)), encoding="utf-8")


def _normalize_split_ids(session: SessionState) -> None:
    split_ids = set(session.split_after_page_ids)
    session.split_after_page_ids = [
        page.id
        for page in session.page_items
        if not page.deleted and page.id in split_ids
    ]


def _load_session(session_id: str) -> SessionState | None:
    path = _session_path(session_id)
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    return SessionState(
        active_tool=data.get("active_tool"),
        uploaded_documents=[UploadedDocument(**item) for item in data.get("uploaded_documents", [])],
        page_items=[PageItem(**item) for item in data.get("page_items", [])],
        split_after_page_ids=list(data.get("split_after_page_ids", [])),
        split_every_n=int(data.get("split_every_n", 1)),
        output_files=list(data.get("output_files", [])),
    )


def create_session(uploaded_documents: list[UploadedDocument], page_items: list[PageItem]) -> str:
    session_id = uuid4().hex
    session = SessionState(
        uploaded_documents=list(uploaded_documents),
        page_items=list(page_items),
    )
    _SESSIONS[session_id] = session
    _persist_session(session_id, session)
    return session_id


def get_session(session_id: str) -> SessionState:
    session = _SESSIONS.get(session_id)
    if session is None:
        session = _load_session(session_id)
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        _SESSIONS[session_id] = session
    return session


def delete_session(session_id: str) -> None:
    _SESSIONS.pop(session_id, None)
    _session_path(session_id).unlink(missing_ok=True)


def apply_session_mutation(
    session_id: str,
    action: str,
    page_id: str | None = None,
    target_page_id: str | None = None,
    document_id: str | None = None,
    split_every_n: int | None = None,
) -> SessionState:
    session = get_session(session_id)

    def active_pages() -> list[PageItem]:
        return [page for page in session.page_items if not page.deleted]

    if action == "toggle_select":
        if not page_id:
            raise HTTPException(status_code=400, detail="page_id is required")
        for page in session.page_items:
            if page.id == page_id:
                page.selected = not page.selected
                break
    elif action == "toggle_all":
        pages = active_pages()
        should_select_all = any(not page.selected for page in pages)
        for page in pages:
            page.selected = should_select_all
    elif action == "rotate_page":
        if not page_id:
            raise HTTPException(status_code=400, detail="page_id is required")
        for page in session.page_items:
            if page.id == page_id:
                page.rotation = (page.rotation + 90) % 360
                break
    elif action == "rotate_document":
        if not document_id:
            raise HTTPException(status_code=400, detail="document_id is required")
        for page in session.page_items:
            if page.document_id == document_id and not page.deleted:
                page.rotation = (page.rotation + 90) % 360
    elif action == "delete_document":
        if not document_id:
            raise HTTPException(status_code=400, detail="document_id is required")
        session.uploaded_documents = [
            document for document in session.uploaded_documents if document.id != document_id
        ]
        removed_page_ids = {
            page.id for page in session.page_items if page.document_id == document_id
        }
        session.page_items = [
            page for page in session.page_items if page.document_id != document_id
        ]
        if removed_page_ids:
            session.split_after_page_ids = [
                split_id for split_id in session.split_after_page_ids if split_id not in removed_page_ids
            ]
    elif action == "delete_page":
        if not page_id:
            raise HTTPException(status_code=400, detail="page_id is required")
        for page in session.page_items:
            if page.id == page_id:
                page.deleted = True
                page.selected = False
                session.split_after_page_ids = [split_id for split_id in session.split_after_page_ids if split_id != page.id]
                break
    elif action == "rotate_selected":
        for page in session.page_items:
            if page.selected and not page.deleted:
                page.rotation = (page.rotation + 90) % 360
    elif action == "delete_selected":
        deleted_ids: set[str] = set()
        for page in session.page_items:
            if page.selected and not page.deleted:
                page.deleted = True
                page.selected = False
                deleted_ids.add(page.id)
        if deleted_ids:
            session.split_after_page_ids = [split_id for split_id in session.split_after_page_ids if split_id not in deleted_ids]
    elif action == "reorder_page":
        if not page_id or not target_page_id:
            raise HTTPException(status_code=400, detail="page_id and target_page_id are required")
        from_index = next((index for index, page in enumerate(session.page_items) if page.id == page_id), -1)
        to_index = next((index for index, page in enumerate(session.page_items) if page.id == target_page_id), -1)
        if from_index != -1 and to_index != -1 and from_index != to_index:
            moved_page = session.page_items.pop(from_index)
            session.page_items.insert(to_index, moved_page)
    elif action == "toggle_split_after":
        if not page_id:
            raise HTTPException(status_code=400, detail="page_id is required")
        if page_id in session.split_after_page_ids:
            session.split_after_page_ids = [split_id for split_id in session.split_after_page_ids if split_id != page_id]
        else:
            session.split_after_page_ids.append(page_id)
    elif action == "apply_split_every":
        group_size = max(1, split_every_n or 1)
        pages = active_pages()
        session.split_every_n = group_size
        session.split_after_page_ids = [
            pages[index].id
            for index in range(group_size - 1, len(pages) - 1, group_size)
        ]
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported mutation action: {action}")

    _normalize_split_ids(session)
    _persist_session(session_id, session)
    return session


def append_session_uploads(session_id: str, uploaded_documents: list[UploadedDocument], page_items: list[PageItem]) -> SessionState:
    session = get_session(session_id)
    session.uploaded_documents.extend(uploaded_documents)
    session.page_items.extend(page_items)
    _persist_session(session_id, session)
    return session

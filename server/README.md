# PDFFlow Server

FastAPI + PyMuPDF backend for PDF upload, preview, and processing workflows.

This server is intended for local/internal use. It does **not** add login or authentication.

## Setup

```bash
cd /home/kraken/Downloads/pdf-software/server
uv sync
```

## Run

```bash
uv run python run.py
```

Or:

```bash
./run.sh
```

Default local URL:

```text
http://127.0.0.1:8000
```

## Docker Compose

From the repository root:

```bash
docker compose up --build
```

Frontend URL:

```text
http://localhost:3000
```

The compose setup is local-only and does not add authentication or login flows.

## Runtime Storage

Outside Docker, runtime files are stored under:

```text
server/assets/storage
```

That includes:

- uploaded source files
- generated output files
- session state

In Docker Compose, that path is backed by the named volume:

- `server_storage`

## Endpoints

- `GET /health`
- `POST /api/uploads`
- `GET /api/sessions/{session_id}`
- `POST /api/sessions/{session_id}/mutations`
- `DELETE /api/sessions/{session_id}`
- `GET /api/documents/{document_id}/preview`
- `GET /api/documents/{document_id}/pages/{page_number}/preview`
- `POST /api/workflows/merge`
- `POST /api/workflows/delete`
- `POST /api/workflows/rotate`
- `POST /api/workflows/extract`
- `POST /api/workflows/split`
- `POST /api/workflows/compress`
- `POST /api/workflows/convert-to`
- `POST /api/workflows/convert-from`

Generated files are served from `/storage/...`.

## Notes

The upload endpoint returns a durable `session_id`, document metadata, and ordered page items. Editor changes are persisted through session mutation endpoints, and workflow endpoints execute from the stored session state. Sessions are persisted to disk under `server/assets/storage/sessions`.

Current scope:

- `convert-to` accepts image uploads (`.png`, `.jpg`, `.jpeg`, `.webp`) and builds a PDF.
- `convert-from` exports PDF pages as PNG images inside a ZIP archive.

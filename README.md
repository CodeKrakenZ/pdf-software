# PDFFlow

Local PDF workflow software for a small internal team.

This setup does **not** require user accounts or login. It is intended to run on a trusted local network or a colleague machine with Docker.

## Recommended Start

The repo is now set up Docker-first. The simplest way to run the full app is:

From the repository root:

```bash
docker compose up --build
```

Open:

```text
http://localhost:3000
```

This starts:

- `client`: React app built once and served by Nginx
- `server`: FastAPI + PyMuPDF backend

Nginx proxies:

- `/api/*` -> FastAPI
- `/storage/*` -> FastAPI static storage

## Stop

```bash
docker compose down
```

To also remove the persisted backend storage volume:

```bash
docker compose down -v
```

## Local Development

### Frontend

The cleanup removed local frontend install artifacts such as `node_modules`, so reinstall dependencies before running it outside Docker:

```bash
cd /home/kraken/Downloads/pdf-software/client
npm install
npm start
```

### Backend

```bash
cd /home/kraken/Downloads/pdf-software/server
uv sync
uv run python run.py
```

Backend URL:

```text
http://127.0.0.1:8000
```

## Persistence

In Docker Compose, uploaded files, generated outputs, thumbnails, and session state are stored in the Docker volume:

- `server_storage`

That means sessions survive container restarts unless you remove the volume.

Outside Docker, the backend stores runtime files under:

- `server/assets/storage`

## Current Architecture

- Frontend: React + TypeScript
- Backend: FastAPI + PyMuPDF
- No authentication layer
- Session-based local workflow persistence

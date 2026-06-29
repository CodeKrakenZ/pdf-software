# PDFFlow Client

React frontend for the local PDFFlow workspace.

## Local development

The cleanup removed local install artifacts such as `node_modules`, so reinstall dependencies first:

```bash
cd /home/kraken/Downloads/pdf-software/client
npm install
npm start
```

The frontend expects the FastAPI server at:

```text
http://127.0.0.1:8000
```

In Docker Compose, the production build is served by Nginx and uses same-origin `/api` and `/storage` routes.

## Notes

- No login/auth flow is required by the UI.
- Page previews and workflow execution are backed by the FastAPI session state.

import { PdfPage, SessionMutationPayload, UploadedFile, WorkflowPayload } from '../types';

const API_BASE = process.env.REACT_APP_API_BASE ?? (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:8000' : '');

interface UploadApiDocument {
  id: string;
  name: string;
  page_count: number;
  preview_url: string;
  source_type: string;
}

interface UploadApiPage {
  id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  source_index: number;
  thumb_url: string;
  selected: boolean;
  rotation: number;
  deleted: boolean;
}

interface UploadApiResponse {
  session_id: string;
  uploaded_documents: UploadApiDocument[];
  page_items: UploadApiPage[];
  split_after_page_ids: string[];
  split_every_n: number;
}

interface WorkflowApiResponse {
  output_url: string | null;
}

interface SplitWorkflowApiResponse {
  output_urls: string[];
  bundle_url: string | null;
}

export interface SplitWorkflowResult {
  outputUrls: string[];
  bundleUrl: string | null;
}

interface SessionSnapshot {
  sessionId: string;
  files: UploadedFile[];
  pages: PdfPage[];
  splitAfterPageIds: string[];
  splitEveryN: number;
}

interface OutputPreviewPagesApiResponse {
  page_count: number;
  preview_urls: string[];
}

interface OutputRenameApiResponse {
  output_url: string;
}

interface OutputExportApiResponse {
  output_url: string;
}

const TOOL_ENDPOINTS: Record<string, string> = {
  merge: 'merge',
  split: 'split',
  delete: 'delete',
  rotate: 'rotate',
  extract: 'extract',
  compress: 'compress',
  'convert-to': 'convert-to',
  'convert-from': 'convert-from',
};

function formatFileSize(sizeInBytes: number): string {
  return `${(sizeInBytes / 1024 / 1024).toFixed(2)} MB`;
}

function mapApiPage(page: UploadApiPage): PdfPage {
  return {
    id: page.id,
    fileId: page.document_id,
    fileName: page.document_name,
    pageNumber: page.page_number,
    sourceIndex: page.source_index,
    thumbUrl: page.thumb_url,
    rotation: page.rotation,
    selected: page.selected,
    deleted: page.deleted,
  };
}

export async function uploadPdfFiles(rawFiles: File[], sessionId?: string | null): Promise<{ sessionId: string; files: UploadedFile[]; pages: PdfPage[]; splitAfterPageIds: string[]; splitEveryN: number }> {
  const formData = new FormData();
  rawFiles.forEach((file) => formData.append('files', file));
  if (sessionId) {
    formData.append('session_id', sessionId);
  }

  const response = await fetch(`${API_BASE}/api/uploads`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Upload failed with status ${response.status}`);
  }

  const data = (await response.json()) as UploadApiResponse;

  const files: UploadedFile[] = data.uploaded_documents.map((document, index) => ({
    id: document.id,
    name: document.name,
    size: formatFileSize(rawFiles[index]?.size ?? 0),
    pageCount: document.page_count,
    previewUrl: document.preview_url,
    sourceType: document.source_type,
    rawFile: rawFiles[index],
  }));

  const pages = data.page_items.map(mapApiPage);

  return {
    sessionId: data.session_id,
    files,
    pages,
    splitAfterPageIds: data.split_after_page_ids ?? [],
    splitEveryN: data.split_every_n ?? 1,
  };
}

export async function fetchSession(sessionId: string): Promise<{ sessionId: string; files: UploadedFile[]; pages: PdfPage[]; splitAfterPageIds: string[]; splitEveryN: number }> {
  const response = await fetch(`${API_BASE}/api/sessions/${sessionId}`);
  if (!response.ok) {
    throw new Error(`Session restore failed with status ${response.status}`);
  }
  const data = (await response.json()) as UploadApiResponse;
  const files: UploadedFile[] = data.uploaded_documents.map((document) => ({
    id: document.id,
    name: document.name,
    size: `${document.page_count} page${document.page_count === 1 ? '' : 's'}`,
    pageCount: document.page_count,
    previewUrl: document.preview_url,
    sourceType: document.source_type,
  }));
  const pages = data.page_items.map(mapApiPage);
  return {
    sessionId: data.session_id,
    files,
    pages,
    splitAfterPageIds: data.split_after_page_ids ?? [],
    splitEveryN: data.split_every_n ?? 1,
  };
}

export async function fetchPagePreview(documentId: string, pageNumber: number): Promise<string> {
  const response = await fetch(`${API_BASE}/api/documents/${documentId}/pages/${pageNumber}/preview`);
  if (!response.ok) {
    throw new Error(`Preview failed with status ${response.status}`);
  }
  const data = (await response.json()) as { preview_url: string };
  return data.preview_url;
}

export async function fetchOutputPreviewPages(outputUrl: string): Promise<{ pageCount: number; previewUrls: string[] }> {
  const outputName = outputUrl.split('/').pop();
  if (!outputName) {
    return { pageCount: 0, previewUrls: [] };
  }

  const response = await fetch(`${API_BASE}/api/outputs/${encodeURIComponent(outputName)}/preview-pages`);
  if (!response.ok) {
    throw new Error(`Output preview failed with status ${response.status}`);
  }

  const data = (await response.json()) as OutputPreviewPagesApiResponse;
  return {
    pageCount: data.page_count,
    previewUrls: data.preview_urls,
  };
}

export async function renameOutputFile(outputUrl: string, filename: string): Promise<string> {
  const outputName = outputUrl.split('/').pop();
  if (!outputName) {
    throw new Error('Invalid output URL');
  }

  const response = await fetch(`${API_BASE}/api/outputs/${encodeURIComponent(outputName)}/rename`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename }),
  });

  if (!response.ok) {
    throw new Error(`Rename failed with status ${response.status}`);
  }

  const data = (await response.json()) as OutputRenameApiResponse;
  return data.output_url;
}

export async function revealOutputFile(outputUrl: string): Promise<void> {
  const outputName = outputUrl.split('/').pop();
  if (!outputName) {
    throw new Error('Invalid output URL');
  }

  const response = await fetch(`${API_BASE}/api/outputs/${encodeURIComponent(outputName)}/reveal`, {
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error(`Reveal failed with status ${response.status}`);
  }
}

export async function deleteOutputFile(outputUrl: string): Promise<void> {
  const outputName = outputUrl.split('/').pop();
  if (!outputName) {
    throw new Error('Invalid output URL');
  }

  const response = await fetch(`${API_BASE}/api/outputs/${encodeURIComponent(outputName)}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new Error(`Delete failed with status ${response.status}`);
  }
}

export async function downloadOutputFile(outputUrl: string, filename?: string): Promise<void> {
  const response = await fetch(outputUrl);
  if (!response.ok) {
    throw new Error(`Download failed with status ${response.status}`);
  }

  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename || outputUrl.split('/').pop() || 'output';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(objectUrl);
}

export async function exportOutputFile(
  outputUrl: string,
  exportFormat:
    | 'compressed-pdf'
    | 'png-zip'
    | 'jpg-zip'
    | 'docx'
    | 'pptx'
    | 'xlsx'
    | 'merged-png'
    | 'merged-jpg'
    | 'svg'
    | 'txt',
): Promise<string> {
  const outputName = outputUrl.split('/').pop();
  if (!outputName) {
    throw new Error('Invalid output URL');
  }

  const response = await fetch(`${API_BASE}/api/outputs/${encodeURIComponent(outputName)}/export/${exportFormat}`, {
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error(`Export failed with status ${response.status}`);
  }

  const data = (await response.json()) as OutputExportApiResponse;
  return data.output_url;
}

export async function deleteSession(sessionId: string): Promise<void> {
  await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

export async function mutateSessionState(sessionId: string, payload: SessionMutationPayload): Promise<SessionSnapshot> {
  const response = await fetch(`${API_BASE}/api/sessions/${sessionId}/mutations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Session mutation failed with status ${response.status}`);
  }

  const data = (await response.json()) as UploadApiResponse;
  const files: UploadedFile[] = data.uploaded_documents.map((document) => ({
    id: document.id,
    name: document.name,
    size: `${document.page_count} page${document.page_count === 1 ? '' : 's'}`,
    pageCount: document.page_count,
    previewUrl: document.preview_url,
    sourceType: document.source_type,
  }));

  return {
    sessionId: data.session_id,
    files,
    pages: data.page_items.map(mapApiPage),
    splitAfterPageIds: data.split_after_page_ids ?? [],
    splitEveryN: data.split_every_n ?? 1,
  };
}

export async function runWorkflow(toolId: string, sessionId: string): Promise<string | SplitWorkflowResult | null> {
  const endpoint = TOOL_ENDPOINTS[toolId];
  if (!endpoint) {
    throw new Error(`Backend workflow not implemented for tool "${toolId}"`);
  }

  const payload: WorkflowPayload = {
    session_id: sessionId,
  };

  const response = await fetch(`${API_BASE}/api/workflows/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Workflow failed with status ${response.status}`);
  }

  if (toolId === 'split') {
    const data = (await response.json()) as SplitWorkflowApiResponse;
    return {
      outputUrls: data.output_urls,
      bundleUrl: data.bundle_url,
    };
  }

  const data = (await response.json()) as WorkflowApiResponse;
  return data.output_url;
}

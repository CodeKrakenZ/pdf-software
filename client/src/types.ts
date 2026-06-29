import { LucideIcon } from 'lucide-react';

export interface Tool {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  color: string;
}

export interface UploadedFile {
  id: string;
  name: string;
  size: string;
  pageCount: number;
  previewUrl: string;
  sourceType: string;
  rawFile?: File;
}

export interface PdfPage {
  id: string;
  fileId: string;
  fileName: string;
  pageNumber: number;
  sourceIndex: number;
  thumbUrl: string;
  rotation: number;
  selected: boolean;
  deleted: boolean;
}

export type AppState = 'idle' | 'staging' | 'editing' | 'processing' | 'success' | 'error';

export interface WorkflowPayload {
  session_id: string;
}

export interface PageItemPayload {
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

export interface SessionMutationPayload {
  action: string;
  page_id?: string;
  target_page_id?: string;
  document_id?: string;
  split_every_n?: number;
}

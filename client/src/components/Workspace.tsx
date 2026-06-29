import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { ArrowLeft, UploadCloud, FileType2, Download, CheckCircle, GripVertical, X, RotateCcw, AlertCircle, Plus, RefreshCcw, Undo2, Redo2, ArrowUpDown, List, Grid2x2, Square, Share2, Printer, Trash2, ChevronDown, ChevronRight, ZoomIn, RotateCw, Pencil, FileText } from 'lucide-react';
import { closestCenter, DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Tool, AppState, UploadedFile, PdfPage } from '../types';
import { TOOLS } from '../data/tools';
import PageEditor from './PageEditor';
import PdfThumbnail from './PdfThumbnail';
import { deleteOutputFile, deleteSession, downloadOutputFile, exportOutputFile, fetchOutputPreviewPages, fetchSession, mutateSessionState, renameOutputFile, revealOutputFile, runWorkflow, SplitWorkflowResult, uploadPdfFiles } from '../lib/api';
import type { ToolHandoff } from '../App';

interface WorkspaceProps {
  tool: Tool;
  onBack: () => void;
  onContinueWith: (toolId: string, files: Array<{ url: string; name: string }>) => void;
  handoff: ToolHandoff | null;
  onHandoffConsumed: (handoffId: number) => void;
}

type ExportFormat =
  | 'compressed-pdf'
  | 'png-zip'
  | 'jpg-zip'
  | 'docx'
  | 'pptx'
  | 'xlsx'
  | 'merged-png'
  | 'merged-jpg'
  | 'svg'
  | 'txt';

const SESSION_STORAGE_PREFIX = 'pdfflow-session:';

interface SortableFileTileProps {
  file: UploadedFile;
  rotation: number;
  onPreview: (file: UploadedFile) => void;
  onRotate: (documentId: string) => void;
  onDelete: (documentId: string) => void;
}

function SortableFileTile({ file, rotation, onPreview, onRotate, onDelete }: SortableFileTileProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: file.id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className="group relative mx-auto flex w-full max-w-[220px] flex-col"
    >
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none active:cursor-grabbing"
      >
        <div className="absolute left-0 -top-2 z-20 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/95 shadow-sm dark:border-slate-700 dark:bg-slate-900/95">
          <Square className="text-slate-400" size={18} />
        </div>
        <div className={`aspect-[1/1.414] w-full overflow-hidden rounded-sm border border-slate-200 bg-slate-50 shadow-[0_10px_25px_rgba(15,23,42,0.08)] transition-all duration-200 group-hover:-translate-y-1 group-hover:shadow-[0_16px_30px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-900 dark:shadow-[0_12px_30px_rgba(2,6,23,0.4)] dark:group-hover:shadow-[0_16px_36px_rgba(2,6,23,0.55)] ${isDragging ? 'scale-[0.98] opacity-60 shadow-[0_18px_32px_rgba(37,99,235,0.18)]' : ''}`}>
          <div className="h-full w-full transition-transform duration-300" style={{ transform: `rotate(${rotation}deg)` }}>
            <PdfThumbnail src={file.previewUrl} alt={file.name} />
          </div>
        </div>
      </div>
      <div className="mt-4 text-center">
        <p className="mx-auto max-w-[10rem] truncate rounded-md bg-rose-100 px-3 py-1.5 text-[12px] font-medium uppercase tracking-[0.08em] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {file.name.replace(/\.pdf$/i, '')}
        </p>
        <p className="mt-2 text-[13px] font-medium text-slate-500 dark:text-slate-400">
          Page 1
        </p>
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        <button type="button" onClick={() => onPreview(file)} className="flex h-9 w-9 items-center justify-center rounded-lg p-2 text-slate-400 transition-all hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/30" title="Preview File">
          <ZoomIn size={18} />
        </button>
        <button type="button" onClick={() => onRotate(file.id)} className="flex h-9 w-9 items-center justify-center rounded-lg p-2 text-slate-400 transition-all hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/30" title="Rotate File">
          <RotateCw size={18} />
        </button>
        <button type="button" onClick={() => onDelete(file.id)} className="flex h-9 w-9 items-center justify-center rounded-lg p-2 text-slate-400 transition-all hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-900/30" title="Delete File">
          <Trash2 size={18} />
        </button>
      </div>
    </div>
  );
}

export default function Workspace({ tool, onBack, onContinueWith, handoff, onHandoffConsumed }: WorkspaceProps) {
  const [appState, setAppState] = useState<AppState>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [pages, setPages] = useState<PdfPage[]>([]);
  const [splitAfterPageIds, setSplitAfterPageIds] = useState<string[]>([]);
  const [splitEveryN, setSplitEveryN] = useState(1);
  const [progress, setProgress] = useState(0);
  const [previewFile, setPreviewFile] = useState<UploadedFile | null>(null);
  const [outputUrls, setOutputUrls] = useState<string[]>([]);
  const [splitBundleUrl, setSplitBundleUrl] = useState<string | null>(null);
  const [outputPreviewUrls, setOutputPreviewUrls] = useState<string[]>([]);
  const [splitOutputItems, setSplitOutputItems] = useState<Array<{ url: string; label: string; previewUrl: string | null; pageCount: number }>>([]);
  const [outputPreviewLoading, setOutputPreviewLoading] = useState(false);
  const [outputNameDraft, setOutputNameDraft] = useState('');
  const [isEditingOutputName, setIsEditingOutputName] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const progressInterval = useRef<number | null>(null);
  const editorAddInputRef = useRef<HTMLInputElement | null>(null);
  const importedHandoffIdsRef = useRef<Set<number>>(new Set());
  const fileAccept = tool.id === 'convert-to' ? '.png,.jpg,.jpeg,.webp' : '.pdf';
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const sessionStorageKey = `${SESSION_STORAGE_PREFIX}${tool.id}`;

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      const storedSessionId = window.localStorage.getItem(sessionStorageKey);
      if (!storedSessionId) return;
      try {
        setAppState('processing');
        setProgress(20);
        const restored = await fetchSession(storedSessionId);
        if (cancelled) return;
        setSessionId(restored.sessionId);
        setFiles(restored.files);
        setPages(restored.pages);
        setSplitAfterPageIds(restored.splitAfterPageIds);
        setSplitEveryN(restored.splitEveryN);
        setOutputUrls([]);
        setSplitBundleUrl(null);
        setOutputPreviewUrls([]);
        setSplitOutputItems([]);
        setOutputNameDraft('');
        setIsEditingOutputName(false);
        setErrorMessage(null);
        setProgress(0);
        setAppState(tool.id === 'split' ? 'editing' : 'staging');
      } catch (error) {
        console.error(error);
        window.localStorage.removeItem(sessionStorageKey);
        if (cancelled) return;
        setSessionId(null);
        setFiles([]);
        setPages([]);
        setProgress(0);
        setAppState('idle');
      }
    };
    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [sessionStorageKey, tool.id]);

  const processFiles = useCallback(async (fileList: FileList | File[], targetSessionId: string | null = sessionId) => {
    const newRawFiles = Array.from(fileList).filter((file) => {
      const lowerName = file.name.toLowerCase();
      if (tool.id === 'convert-to') {
        return ['.png', '.jpg', '.jpeg', '.webp'].some((suffix) => lowerName.endsWith(suffix));
      }
      return file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    });
    if (newRawFiles.length === 0) return;

    try {
      setAppState('processing');
      setProgress(10);
      setErrorMessage(null);
      const {
        sessionId: nextSessionId,
        files: uploadedFiles,
        pages: uploadedPages,
        splitAfterPageIds: restoredSplitAfterPageIds,
        splitEveryN: restoredSplitEveryN,
      } = await uploadPdfFiles(newRawFiles, targetSessionId);
      setSessionId(nextSessionId);
      window.localStorage.setItem(sessionStorageKey, nextSessionId);
      setFiles(uploadedFiles);
      setPages(uploadedPages);
      setSplitAfterPageIds(restoredSplitAfterPageIds);
      setSplitEveryN(restoredSplitEveryN);
      setPreviewFile(null);
      setOutputUrls([]);
      setSplitBundleUrl(null);
      setOutputPreviewUrls([]);
      setSplitOutputItems([]);
      setOutputNameDraft('');
      setIsEditingOutputName(false);
      setProgress(0);
      setAppState(tool.id === 'split' ? 'editing' : 'staging');
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Upload failed');
      setAppState('error');
    }
  }, [sessionId, sessionStorageKey, tool.id]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) await processFiles(e.target.files);
    e.target.value = '';
  };
  const handleDrop = async (e: React.DragEvent) => { e.preventDefault(); if (e.dataTransfer.files) await processFiles(e.dataTransfer.files); };
  const handleEditorFileAdd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) await processFiles(e.target.files);
    e.target.value = '';
  };

  useEffect(() => {
    if (!handoff || importedHandoffIdsRef.current.has(handoff.id)) {
      return;
    }

    importedHandoffIdsRef.current.add(handoff.id);
    let cancelled = false;

    const importHandoff = async () => {
      try {
        if (sessionId) {
          await deleteSession(sessionId);
        }

        window.localStorage.removeItem(sessionStorageKey);
        setSessionId(null);
        setFiles([]);
        setPages([]);
        setSplitAfterPageIds([]);
        setSplitEveryN(1);
        setPreviewFile(null);
        setOutputUrls([]);
        setSplitBundleUrl(null);
        setOutputPreviewUrls([]);
        setSplitOutputItems([]);
        setOutputNameDraft('');
        setIsEditingOutputName(false);
        setErrorMessage(null);

        const handoffFiles = await Promise.all(
          handoff.files.map(async ({ url, name }) => {
            const response = await fetch(url);
            if (!response.ok) {
              throw new Error(`Unable to fetch handoff file: ${name}`);
            }
            const blob = await response.blob();
            const inferredType = blob.type || (name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
            return new File([blob], name, { type: inferredType });
          }),
        );

        if (cancelled) return;

        await processFiles(handoffFiles, null);

        if (!cancelled) {
          onHandoffConsumed(handoff.id);
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        setErrorMessage(error instanceof Error ? error.message : 'Unable to continue with generated files');
        setAppState('error');
        onHandoffConsumed(handoff.id);
      }
    };

    void importHandoff();

    return () => {
      cancelled = true;
    };
  }, [handoff, onHandoffConsumed, processFiles, sessionId, sessionStorageKey]);

  const handleSort = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const currentIndex = files.findIndex((file) => file.id === active.id);
    const nextIndex = files.findIndex((file) => file.id === over.id);
    if (currentIndex === -1 || nextIndex === -1) return;

    const nextFiles = [...files];
    const [dragged] = nextFiles.splice(currentIndex, 1);
    nextFiles.splice(nextIndex, 0, dragged);

    setFiles(nextFiles);
    setPages((currentPages) => {
      const groups = new Map<string, PdfPage[]>();
      currentPages.forEach((page) => {
        const group = groups.get(page.fileId) ?? [];
        group.push(page);
        groups.set(page.fileId, group);
      });
      return nextFiles.flatMap((file) => groups.get(file.id) ?? []);
    });
  };

  const resetWorkspace = () => {
    if (sessionId) {
      void deleteSession(sessionId);
    }
    window.localStorage.removeItem(sessionStorageKey);
    setAppState('idle');
    setSessionId(null);
    setFiles([]);
    setPages([]);
    setSplitAfterPageIds([]);
    setSplitEveryN(1);
    setProgress(0);
    setPreviewFile(null);
    setOutputUrls([]);
    setSplitBundleUrl(null);
    setOutputPreviewUrls([]);
    setSplitOutputItems([]);
    setOutputNameDraft('');
    setIsEditingOutputName(false);
    setErrorMessage(null);
  };

  useEffect(() => {
    if (appState === 'processing') {
      progressInterval.current = window.setInterval(() => {
        setProgress(p => {
          if (p >= 90) return 90;
          return p + 8;
        });
      }, 300);
      return () => {
        if (progressInterval.current !== null) {
          window.clearInterval(progressInterval.current);
          progressInterval.current = null;
        }
      };
    }
  }, [appState]);

  const handleProcess = async () => {
    if (!sessionId) {
      setErrorMessage('No active session');
      setAppState('error');
      return;
    }
    setAppState('processing');
    setProgress(15);
    setErrorMessage(null);

    try {
      const result = await runWorkflow(tool.id, sessionId);
      if (progressInterval.current !== null) {
        window.clearInterval(progressInterval.current);
        progressInterval.current = null;
      }
      setProgress(100);
      if (tool.id === 'split' && result && typeof result === 'object' && 'outputUrls' in result) {
        const splitResult = result as SplitWorkflowResult;
        setOutputUrls(splitResult.outputUrls);
        setSplitBundleUrl(splitResult.bundleUrl);
      } else {
        setOutputUrls(result ? [result as string] : []);
        setSplitBundleUrl(null);
      }
      setOutputPreviewUrls([]);
      setSplitOutputItems([]);
      setIsEditingOutputName(false);
      setAppState('success');
    } catch (error) {
      if (progressInterval.current !== null) {
        window.clearInterval(progressInterval.current);
        progressInterval.current = null;
      }
      console.error(error);
      setProgress(0);
      setErrorMessage(error instanceof Error ? error.message : 'Processing failed');
      setAppState('error');
    }
  };

  const handleSessionStateChange = (nextPages: PdfPage[], nextSplitAfterPageIds: string[], nextSplitEveryN: number) => {
    setPages(nextPages);
    setSplitAfterPageIds(nextSplitAfterPageIds);
    setSplitEveryN(nextSplitEveryN);
  };

  const handlePreviewFile = (file: UploadedFile) => {
    setPreviewFile(file);
  };

  const handleRotateFile = async (documentId: string) => {
    if (!sessionId) return;
    const snapshot = await mutateSessionState(sessionId, {
      action: 'rotate_document',
      document_id: documentId,
    });
    handleSessionStateChange(snapshot.pages, snapshot.splitAfterPageIds, snapshot.splitEveryN);
    setFiles(snapshot.files);
  };

  const handleDeleteFile = async (documentId: string) => {
    if (!sessionId) return;
    const snapshot = await mutateSessionState(sessionId, {
      action: 'delete_document',
      document_id: documentId,
    });
    if (previewFile?.id === documentId) {
      setPreviewFile(null);
    }
    setFiles(snapshot.files);
    handleSessionStateChange(snapshot.pages, snapshot.splitAfterPageIds, snapshot.splitEveryN);
  };

  const fileRotationById = pages.reduce<Record<string, number>>((accumulator, page) => {
    if (!(page.fileId in accumulator)) {
      accumulator[page.fileId] = page.rotation;
    }
    return accumulator;
  }, {});

  const resolvedOutputUrls = useMemo(
    () => outputUrls.map((url) => (url.startsWith('http') ? url : `${window.location.origin}${url}`)),
    [outputUrls],
  );
  const resolvedSplitBundleUrl = useMemo(
    () => (splitBundleUrl ? (splitBundleUrl.startsWith('http') ? splitBundleUrl : `${window.location.origin}${splitBundleUrl}`) : null),
    [splitBundleUrl],
  );

  const primaryOutputUrl = tool.id === 'split' ? resolvedSplitBundleUrl : (resolvedOutputUrls[0] ?? null);
  const downloadTargetUrl = primaryOutputUrl ?? resolvedOutputUrls[0] ?? null;
  const primaryOutputLabel = downloadTargetUrl ? decodeURIComponent(downloadTargetUrl.split('/').pop() ?? 'output.pdf') : 'output.pdf';
  const primaryOutputMeta = tool.id === 'split'
    ? `${resolvedOutputUrls.length} file${resolvedOutputUrls.length === 1 ? '' : 's'}`
    : `${pages.filter((page) => !page.deleted).length} page${pages.filter((page) => !page.deleted).length === 1 ? '' : 's'}`;
  const hasDownloadableOutput = Boolean(downloadTargetUrl);
  const continueTools = TOOLS.filter((candidateTool) => candidateTool.id !== tool.id);
  const continuationFiles = tool.id === 'split'
    ? resolvedOutputUrls.map((outputUrl) => ({
        url: outputUrl,
        name: decodeURIComponent(outputUrl.split('/').pop() ?? 'split-part.pdf'),
      }))
    : (downloadTargetUrl
        ? [
            {
              url: downloadTargetUrl,
              name: primaryOutputLabel,
            },
          ]
        : []);
  const exportOptions = downloadTargetUrl?.toLowerCase().endsWith('.pdf')
    ? [
        { id: 'compressed-pdf' as const, label: 'Compressed PDF' },
        { id: 'docx' as const, label: 'DOCX' },
        { id: 'pptx' as const, label: 'PPTX' },
        { id: 'xlsx' as const, label: 'Excel (.xlsx)' },
        { id: 'merged-png' as const, label: 'Merged PNG' },
        { id: 'merged-jpg' as const, label: 'Merged JPG' },
        { id: 'png-zip' as const, label: 'PNG pages (.zip)' },
        { id: 'jpg-zip' as const, label: 'JPG pages (.zip)' },
        { id: 'svg' as const, label: 'SVG' },
        { id: 'txt' as const, label: 'TXT' },
      ]
    : [];

  useEffect(() => {
    setOutputNameDraft(primaryOutputLabel);
  }, [primaryOutputLabel]);

  useEffect(() => {
    let cancelled = false;

    const loadOutputPreviews = async () => {
      if (appState === 'success' && tool.id === 'split') {
        setOutputPreviewLoading(true);
        try {
          const items = await Promise.all(
            resolvedOutputUrls.map(async (outputUrl) => {
              const previewData = await fetchOutputPreviewPages(outputUrl);
              return {
                url: outputUrl,
                label: decodeURIComponent(outputUrl.split('/').pop() ?? 'split-part.pdf'),
                previewUrl: previewData.previewUrls[0] ?? null,
                pageCount: previewData.pageCount,
              };
            }),
          );
          if (cancelled) return;
          setSplitOutputItems(items);
        } catch (error) {
          console.error(error);
          if (cancelled) return;
          setSplitOutputItems(
            resolvedOutputUrls.map((outputUrl) => ({
              url: outputUrl,
              label: decodeURIComponent(outputUrl.split('/').pop() ?? 'split-part.pdf'),
              previewUrl: null,
              pageCount: 0,
            })),
          );
        } finally {
          if (!cancelled) {
            setOutputPreviewLoading(false);
          }
        }
        return;
      }

      if (appState !== 'success' || !downloadTargetUrl || !downloadTargetUrl.toLowerCase().endsWith('.pdf')) {
        setOutputPreviewUrls([]);
        setOutputPreviewLoading(false);
        return;
      }

      setOutputPreviewLoading(true);
      try {
        const previewData = await fetchOutputPreviewPages(downloadTargetUrl);
        if (cancelled) return;
        setOutputPreviewUrls(previewData.previewUrls);
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        setOutputPreviewUrls([]);
      } finally {
        if (!cancelled) {
          setOutputPreviewLoading(false);
        }
      }
    };

    void loadOutputPreviews();

    return () => {
      cancelled = true;
    };
  }, [appState, downloadTargetUrl, resolvedOutputUrls, tool.id]);

  const handleRevealOutput = async () => {
    if (!downloadTargetUrl) return;
    try {
      await revealOutputFile(downloadTargetUrl);
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to open file manager');
    }
  };

  const handleDownloadOutput = async () => {
    if (!downloadTargetUrl) return;
    try {
      await downloadOutputFile(downloadTargetUrl, primaryOutputLabel);
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to download output');
    }
  };

  const handleDownloadSplitOutput = async (outputUrl: string) => {
    try {
      await downloadOutputFile(outputUrl, decodeURIComponent(outputUrl.split('/').pop() ?? 'split-part.pdf'));
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to download split output');
    }
  };

  const handleShareOutput = async () => {
    if (!downloadTargetUrl) return;
    try {
      if (navigator.share) {
        await navigator.share({
          title: primaryOutputLabel,
          text: primaryOutputLabel,
          url: downloadTargetUrl,
        });
        return;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(downloadTargetUrl);
        return;
      }

      throw new Error('Sharing is not supported in this browser');
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to share output');
    }
  };

  const handlePrintOutput = () => {
    if (!downloadTargetUrl) return;
    const printFrame = document.createElement('iframe');
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    printFrame.src = downloadTargetUrl;
    printFrame.onload = () => {
      try {
        printFrame.contentWindow?.focus();
        printFrame.contentWindow?.print();
      } catch (error) {
        console.error(error);
        setErrorMessage(error instanceof Error ? error.message : 'Unable to print output');
      } finally {
        window.setTimeout(() => {
          printFrame.remove();
        }, 1000);
      }
    };
    document.body.appendChild(printFrame);
  };

  const handleDeleteOutput = async () => {
    if (!downloadTargetUrl) return;
    try {
      await deleteOutputFile(downloadTargetUrl);
      setOutputUrls((current) => current.slice(1));
      setOutputPreviewUrls([]);
      setAppState('editing');
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to delete output');
    }
  };

  const handleExportOutput = async (exportFormat: ExportFormat) => {
    if (!downloadTargetUrl) return;
    try {
      const exportedOutputUrl = await exportOutputFile(downloadTargetUrl, exportFormat);
      const exportedFilename = decodeURIComponent(exportedOutputUrl.split('/').pop() ?? 'export');
      const resolvedExportUrl = exportedOutputUrl.startsWith('http') ? exportedOutputUrl : `${window.location.origin}${exportedOutputUrl}`;
      await downloadOutputFile(resolvedExportUrl, exportedFilename);
      setIsExportMenuOpen(false);
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to export output');
    }
  };

  const commitOutputRename = async () => {
    if (!downloadTargetUrl) return;
    const trimmed = outputNameDraft.trim();
    if (!trimmed || trimmed === primaryOutputLabel) {
      setOutputNameDraft(primaryOutputLabel);
      setIsEditingOutputName(false);
      return;
    }

    try {
      const renamedOutputUrl = await renameOutputFile(downloadTargetUrl, trimmed);
      setOutputUrls((current) => {
        if (current.length === 0) return current;
        const next = [...current];
        next[0] = renamedOutputUrl;
        return next;
      });
      setIsEditingOutputName(false);
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to rename output');
      setOutputNameDraft(primaryOutputLabel);
      setIsEditingOutputName(false);
    }
  };

  return (
    <>
      <input
        ref={editorAddInputRef}
        type="file"
        multiple
        className="hidden"
        accept={fileAccept}
        onChange={handleEditorFileAdd}
      />
      <div className="mx-auto flex h-[calc(100vh-4rem)] w-full max-w-[1800px] flex-col px-6 py-6">
        <div className="mb-5 flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-[2rem] font-bold tracking-tight text-slate-900 dark:text-white">{tool.id === 'merge' ? 'Merge' : tool.name.replace(' PDF', '')}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{tool.description}</p>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col">
          {appState === 'idle' || appState === 'staging' ? (
            <div className="flex h-full flex-col overflow-hidden rounded-[28px] border border-slate-200 bg-[#edf3ff] shadow-sm dark:border-slate-800 dark:bg-slate-950">
              {files.length === 0 ? (
                <div
                  className="relative flex flex-1 flex-col overflow-hidden border-2 border-dashed border-blue-200 bg-[#edf3ff] transition-all hover:border-blue-400 dark:border-blue-900/50 dark:bg-slate-950"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                >
                  <div className="absolute inset-0 flex items-center justify-center">
                    <input type="file" id="file-upload" multiple className="hidden" accept={fileAccept} onChange={handleFileUpload} />
                    <label htmlFor="file-upload" className="flex cursor-pointer flex-col items-center p-12 text-center">
                      <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-white shadow-sm dark:bg-slate-800">
                        <UploadCloud size={32} className="text-[#155dfc]" />
                      </div>
                      <h3 className="mb-2 text-2xl font-bold text-slate-900 dark:text-white">Drop files here or click to browse</h3>
                      <p className="text-slate-500 dark:text-slate-400">Supports multiple PDF files and opens directly into the card workspace.</p>
                    </label>
                  </div>
                </div>
              ) : (
                <>
                  <div className="border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className="inline-flex h-10 items-center rounded-md bg-blue-50 px-4 text-[15px] font-medium text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/70">Files</button>
                        <button type="button" className="inline-flex h-10 items-center rounded-md px-4 text-[15px] font-medium text-slate-400 ring-1 ring-slate-200 dark:text-slate-500 dark:ring-slate-800" disabled>Pages</button>
                        <div className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-800" />
                        <button type="button" onClick={() => editorAddInputRef.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-md px-4 text-[15px] font-medium text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800">
                          <Plus size={18} />
                          Add
                        </button>
                        <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 dark:text-slate-400 dark:ring-slate-700 dark:hover:bg-slate-800" title="Undo">
                          <Undo2 size={18} />
                        </button>
                        <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 dark:text-slate-400 dark:ring-slate-700 dark:hover:bg-slate-800" title="Redo">
                          <Redo2 size={18} />
                        </button>
                        <div className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-800" />
                        <button type="button" onClick={resetWorkspace} className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-[15px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                          Retry
                        </button>
                      </div>
                      <div className="ml-auto flex items-center">
                        <button type="button" onClick={() => void handleProcess()} className="inline-flex h-11 min-w-[220px] items-center justify-center rounded-md bg-[#155dfc] px-6 text-[15px] font-semibold text-white shadow-sm transition-colors hover:bg-[#1447e6]">
                          {tool.name}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex min-h-[66px] items-center justify-between gap-4 border-b border-slate-200 bg-[#edf3ff] px-5 py-4 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center gap-3">
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                        {files.length} files
                      </div>
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                        {pages.filter((page) => !page.deleted).length} pages
                      </div>
                      <div className="hidden items-center gap-2 rounded-full bg-white px-4 py-2 text-sm text-slate-500 shadow-sm dark:bg-slate-800 dark:text-slate-400 md:flex">
                        <GripVertical size={16} /> Drag items below to reorder
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-white text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700 dark:hover:bg-slate-800" title="Sort">
                        <ArrowUpDown size={18} />
                      </button>
                      <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-white text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700 dark:hover:bg-slate-800" title="List view">
                        <List size={18} />
                      </button>
                      <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-blue-50 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/70" title="Grid view">
                        <Grid2x2 size={18} />
                      </button>
                    </div>
                  </div>

                  <div
                    className="flex-1 overflow-y-auto bg-[#edf3ff] dark:bg-slate-950"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop}
                  >
                    <div className="grid grid-cols-2 gap-x-8 gap-y-10 px-6 py-8 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleSort}>
                        <SortableContext items={files.map((file) => file.id)} strategy={rectSortingStrategy}>
                          {files.map((file) => (
                            <SortableFileTile
                              key={file.id}
                              file={file}
                              rotation={fileRotationById[file.id] ?? 0}
                              onPreview={handlePreviewFile}
                              onRotate={handleRotateFile}
                              onDelete={handleDeleteFile}
                            />
                          ))}
                        </SortableContext>
                      </DndContext>
                      <button
                        type="button"
                        onClick={() => editorAddInputRef.current?.click()}
                        className="flex aspect-[1/1.414] w-full max-w-[220px] flex-col items-center justify-center rounded-sm border border-dashed border-blue-300 bg-transparent px-6 text-center text-blue-500 transition-colors hover:border-blue-400 hover:bg-blue-50/50 dark:border-blue-900/70 dark:text-blue-300 dark:hover:bg-slate-900/40"
                      >
                        <Plus size={28} className="mb-4" />
                        <span className="text-[15px] font-semibold leading-8">Add more PDF files</span>
                        <span className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">Keep building this workspace</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : appState === 'editing' ? (
             <PageEditor
               tool={tool}
               files={files}
               sessionId={sessionId}
               initialPages={pages}
               initialSplitAfterPages={splitAfterPageIds}
               initialSplitEveryPages={splitEveryN}
               onProcess={handleProcess}
               onSessionStateChange={handleSessionStateChange}
               onAddFiles={() => editorAddInputRef.current?.click()}
               onReset={resetWorkspace}
             />
          ) : appState === 'processing' ? (
             <div className="flex flex-col items-center justify-center h-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm relative">
                <button type="button" onClick={resetWorkspace} className="absolute top-6 right-6 flex items-center gap-2 text-slate-500 hover:text-rose-500 transition-colors"><X size={18} /> Cancel & Start Over</button>
                <FileType2 size={48} className="text-indigo-500 mb-6 animate-pulse" />
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-6">Processing {tool.name}...</h3>
                <div className="w-64 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-600 transition-all duration-300 ease-out" style={{ width: `${progress}%` }}></div>
                </div>
                <p className="text-slate-400 mt-3 text-sm">{progress}% complete</p>
             </div>
          ) : appState === 'error' ? (
             <div className="flex flex-col items-center justify-center h-full bg-white dark:bg-slate-900 rounded-3xl border border-rose-100 dark:border-rose-900/30 shadow-sm relative">
                <div className="w-20 h-20 bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mb-6"><AlertCircle size={40} /></div>
                <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">{tool.name} Failed</h3>
                <p className="text-slate-500 dark:text-slate-400 mb-4">An error occurred while generating your document.</p>
                {errorMessage && <p className="text-sm text-rose-500 mb-8">{errorMessage}</p>}
                <div className="flex gap-4">
                  <button type="button" onClick={() => setAppState('editing')} className="bg-slate-900 dark:bg-slate-700 text-white px-6 py-3 rounded-xl font-medium hover:bg-slate-800 transition-colors flex items-center gap-2"><RotateCcw size={20} /> Retry Last Step</button>
                  <button type="button" onClick={resetWorkspace} className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-6 py-3 rounded-xl font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-2"><RefreshCcw size={18} /> Start Over</button>
                </div>
             </div>
          ) : (
             <div className="h-full overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900 shadow-sm">
               <div className="grid h-full grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px]">
                 <div className="min-h-0 overflow-auto bg-[#eaf0ff] p-8 dark:bg-slate-950/60">
                   <div className="mx-auto max-w-[980px] space-y-8">
                     {tool.id === 'split' ? (
                       <div className="overflow-hidden rounded-[28px] border border-slate-200/80 bg-white/70 shadow-[0_24px_60px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/70 dark:shadow-[0_24px_60px_rgba(2,6,23,0.45)]">
                         {splitOutputItems.map((item, index) => (
                           <div key={item.url} className={`flex items-center justify-between gap-6 px-6 py-5 ${index !== splitOutputItems.length - 1 ? 'border-b border-slate-200 dark:border-slate-800' : ''}`}>
                             <div className="flex min-w-0 items-center gap-5">
                               <div className="flex h-24 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
                                 {item.previewUrl ? (
                                   <img src={item.previewUrl} alt={item.label} className="h-full w-full object-cover" />
                                 ) : (
                                   <FileText size={22} className="text-slate-400" />
                                 )}
                               </div>
                               <div className="min-w-0">
                                 <p className="truncate border-b border-dashed border-slate-300 pb-1 text-lg font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100">
                                   {item.label}
                                 </p>
                                 <p className="mt-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">Done</p>
                               </div>
                             </div>
                             <div className="flex shrink-0 items-center">
                               <button
                                 type="button"
                                 onClick={() => void handleDownloadSplitOutput(item.url)}
                                 className="inline-flex h-10 w-10 items-center justify-center rounded-l-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                 title="Download split file"
                               >
                                 <Download size={18} />
                               </button>
                               <button
                                 type="button"
                                 onClick={() => void revealOutputFile(item.url)}
                                 className="inline-flex h-10 w-10 items-center justify-center rounded-r-lg border border-l-0 border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                 title="Reveal in file manager"
                               >
                                 <ChevronDown size={18} />
                               </button>
                             </div>
                           </div>
                         ))}
                       </div>
                     ) : outputPreviewLoading ? (
                       <div className="flex min-h-[70vh] items-center justify-center rounded-[28px] border border-slate-200/80 bg-white/70 p-6 text-slate-500 shadow-[0_24px_60px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                         Loading preview...
                       </div>
                     ) : outputPreviewUrls.length > 0 ? (
                       outputPreviewUrls.map((previewUrl, index) => (
                         <div key={`${primaryOutputLabel}-${index}`} className="rounded-[28px] border border-slate-200/80 bg-white/70 p-6 shadow-[0_24px_60px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/70 dark:shadow-[0_24px_60px_rgba(2,6,23,0.45)]">
                           <img
                             src={previewUrl}
                             alt={`${primaryOutputLabel} page ${index + 1}`}
                             className="block w-full rounded-2xl bg-white shadow-sm"
                           />
                         </div>
                       ))
                     ) : downloadTargetUrl ? (
                       <div className="rounded-[28px] border border-slate-200/80 bg-white/70 p-6 shadow-[0_24px_60px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/70 dark:shadow-[0_24px_60px_rgba(2,6,23,0.45)]">
                         <div className="flex min-h-[70vh] items-center justify-center rounded-2xl bg-white text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                           Preview is not available for this output format.
                         </div>
                       </div>
                     ) : (
                       <div className="rounded-[28px] border border-slate-200/80 bg-white/70 p-6 shadow-[0_24px_60px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/70 dark:shadow-[0_24px_60px_rgba(2,6,23,0.45)]">
                         <div className="flex min-h-[70vh] items-center justify-center rounded-2xl bg-white text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                           No output preview available.
                         </div>
                       </div>
                     )}
                   </div>
                 </div>
                 <aside className="flex min-h-0 flex-col border-l border-slate-200 bg-white px-9 py-10 dark:border-slate-800 dark:bg-slate-900">
                   <div className="mb-8 flex items-start gap-4">
                     <div className="rounded-xl bg-emerald-500/12 p-2.5 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
                       <CheckCircle size={24} />
                     </div>
                     <div className="min-w-0">
                       <h3 className="text-[2rem] font-bold leading-none text-slate-900 dark:text-white">Done</h3>
                       <div className="mt-5 flex items-center gap-2 border-b border-dashed border-slate-300 pb-1 dark:border-slate-700">
                         <Pencil size={15} className="shrink-0 text-slate-400" />
                         {isEditingOutputName ? (
                           <input
                             autoFocus
                             value={outputNameDraft}
                             onChange={(event) => setOutputNameDraft(event.target.value)}
                             onBlur={() => void commitOutputRename()}
                             onKeyDown={(event) => {
                               if (event.key === 'Enter') {
                                 void commitOutputRename();
                               }
                               if (event.key === 'Escape') {
                                 setOutputNameDraft(primaryOutputLabel);
                                 setIsEditingOutputName(false);
                               }
                             }}
                             className="min-w-0 flex-1 bg-transparent text-[1.05rem] font-medium text-slate-800 outline-none dark:text-slate-100"
                           />
                         ) : (
                           <button
                             type="button"
                             onClick={() => setIsEditingOutputName(true)}
                             className="min-w-0 flex-1 truncate text-left text-[1.05rem] font-medium text-slate-800 transition-colors hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-300"
                             title="Rename output file"
                           >
                             {primaryOutputLabel}
                           </button>
                         )}
                       </div>
                       <p className="mt-2 text-base text-slate-500 dark:text-slate-400">{primaryOutputMeta}</p>
                     </div>
                   </div>
                   <div className="mb-3 flex h-12 overflow-hidden rounded-xl shadow-sm shadow-indigo-500/10">
                     <button
                       type="button"
                       onClick={() => void handleDownloadOutput()}
                       className="flex h-full flex-1 items-center justify-center gap-2 bg-indigo-600 px-5 text-center font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-500 disabled:text-slate-200"
                     >
                       <Download size={18} />
                       Download
                     </button>
                   </div>
                   <div className="relative mb-3">
                     <button
                       type="button"
                       disabled={exportOptions.length === 0}
                       onClick={() => setIsExportMenuOpen((current) => !current)}
                       className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-100 px-5 font-medium text-slate-700 transition-colors hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                     >
                       Export As
                       <ChevronDown size={16} />
                     </button>
                     {isExportMenuOpen && exportOptions.length > 0 && (
                       <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                         {exportOptions.map((option) => (
                           <button
                             key={option.id}
                             type="button"
                             onClick={() => void handleExportOutput(option.id)}
                             className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                           >
                             <span>{option.label}</span>
                             <ChevronRight size={15} className="text-slate-400" />
                           </button>
                         ))}
                       </div>
                     )}
                   </div>
                   <div className={`mb-6 grid gap-3 ${tool.id === 'split' ? 'grid-cols-2' : 'grid-cols-3'}`}>
                     <button type="button" onClick={() => void handleShareOutput()} className="inline-flex h-11 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">
                       <Share2 size={18} />
                     </button>
                     {tool.id !== 'split' && (
                       <button type="button" onClick={handlePrintOutput} className="inline-flex h-11 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">
                         <Printer size={18} />
                       </button>
                     )}
                     <button type="button" onClick={() => void handleDeleteOutput()} className="inline-flex h-11 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors hover:bg-rose-100 hover:text-rose-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300">
                       <Trash2 size={18} />
                     </button>
                   </div>
                   <div className="mt-2 border-t border-slate-200 pt-6 dark:border-slate-800">
                     <p className="mb-4 text-lg font-semibold text-slate-900 dark:text-white">Or continue in</p>
                     <div className="space-y-2">
                       {continueTools.map((continueTool) => (
                         <button
                           key={continueTool.id}
                           type="button"
                           onClick={() => onContinueWith(continueTool.id, continuationFiles)}
                           disabled={continuationFiles.length === 0}
                           className="flex h-12 w-full items-center justify-between rounded-xl bg-slate-100 px-3.5 text-left text-slate-700 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                         >
                           <span className="flex items-center gap-3">
                             <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${continueTool.color}`}>
                               <continueTool.icon size={16} />
                             </span>
                             <span className="font-medium">{continueTool.name}</span>
                           </span>
                           <ChevronRight size={16} className="text-slate-400" />
                         </button>
                       ))}
                     </div>
                   </div>
                   <button type="button" onClick={resetWorkspace} className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-xl border border-slate-300/80 px-5 font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"><RefreshCcw size={18} className="mr-2 inline-block" />Start over</button>
                 </aside>
               </div>
             </div>
          )}
        </div>
      </div>

      {previewFile && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/90 backdrop-blur-sm flex items-center justify-center p-8 animate-in fade-in"
          onClick={() => setPreviewFile(null)}
        >
          <button type="button" onClick={() => setPreviewFile(null)} className="absolute top-6 right-6 text-white hover:text-rose-400 bg-slate-800 p-2 rounded-full transition-colors"><X size={24} /></button>
          <div className="flex flex-col items-center max-h-full max-w-4xl w-full gap-4" onClick={(event) => event.stopPropagation()}>
            <h2 className="text-white text-xl font-bold mb-2">Preview: {previewFile.name}</h2>
            <div className="bg-white dark:bg-slate-800 rounded-lg w-full max-w-2xl aspect-[1/1.414] shadow-2xl p-2 border border-slate-700 flex flex-col items-center justify-center">
               <PdfThumbnail src={previewFile.previewUrl} alt={previewFile.name} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

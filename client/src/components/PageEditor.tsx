import React, { useEffect, useMemo, useState } from 'react';
import { RotateCw, Trash2, ZoomIn, X, Loader2, ScissorsLineDashed, CheckSquare, Square, Plus, Undo2, Redo2, ArrowUpDown, List, Grid2x2 } from 'lucide-react';
import { closestCenter, DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { PdfPage, Tool, UploadedFile } from '../types';
import PdfThumbnail from './PdfThumbnail';
import { fetchPagePreview, mutateSessionState } from '../lib/api';

interface PageEditorProps {
  tool: Tool;
  files: UploadedFile[];
  sessionId: string | null;
  initialPages: PdfPage[];
  initialSplitAfterPages: string[];
  initialSplitEveryPages: number;
  onProcess: () => Promise<void>;
  onAddFiles: () => void;
  onReset: () => void;
  onSessionStateChange: (pages: PdfPage[], splitAfterPages: string[], splitEveryPages: number) => Promise<void> | void;
}

function getPageStateSignature(pages: PdfPage[]): string {
  return pages
    .map((page, index) => `${index}:${page.id}:${page.selected ? 1 : 0}:${page.rotation}:${page.deleted ? 1 : 0}`)
    .join('|');
}

interface SortablePageTileProps {
  page: PdfPage;
  isSplitMode: boolean;
  showCenterAction: boolean;
  centerActionType: 'rotate' | 'delete' | null;
  fileLabel: string;
  onToggleSelect: (pageId: string) => void;
  onOpenPreview: (page: PdfPage, event: React.MouseEvent) => void;
  onRotatePage: (pageId: string, event: React.MouseEvent) => void;
  onDeletePage: (pageId: string, event: React.MouseEvent) => void;
}

function SortablePageTile({
  page,
  isSplitMode,
  showCenterAction,
  centerActionType,
  fileLabel,
  onToggleSelect,
  onOpenPreview,
  onRotatePage,
  onDeletePage,
}: SortablePageTileProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: page.id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className="relative flex flex-col items-center gap-3"
    >
      <div className="relative w-full max-w-[220px] mx-auto">
        <div
          {...attributes}
          {...listeners}
          className="relative cursor-grab active:cursor-grabbing touch-none"
        >
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onToggleSelect(page.id);
            }}
            className="absolute left-0 -top-2 z-20 flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white shadow-sm transition-colors hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
            title={page.selected ? 'Deselect page' : 'Select page'}
          >
            {page.selected ? <CheckSquare size={20} className="text-[#155dfc]" /> : <Square size={20} className="text-slate-400" />}
          </button>

          <div
            className={`relative w-full aspect-[1/1.414] rounded-sm border border-slate-200 bg-white shadow-[0_4px_14px_rgba(15,23,42,0.06)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_10px_24px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-800 dark:shadow-[0_12px_30px_rgba(2,6,23,0.4)] dark:hover:shadow-[0_16px_36px_rgba(2,6,23,0.55)] ${page.selected ? 'bg-blue-50 ring-2 ring-blue-300/80 dark:bg-blue-950/20 dark:ring-blue-700/60' : ''} ${isDragging ? 'scale-[0.98] opacity-60 shadow-[0_18px_32px_rgba(37,99,235,0.18)]' : ''}`}
          >
            <div className="absolute inset-0 flex items-center justify-center transition-transform duration-300 p-1" style={{ transform: `rotate(${page.rotation}deg)` }}>
              <PdfThumbnail src={page.thumbUrl} alt={`${page.fileName} page ${page.pageNumber}`} />
            </div>
          </div>
        </div>

        <div className="mt-4 text-center">
          <div className="mx-auto mb-2 max-w-[10rem] truncate rounded-md bg-rose-100 px-3 py-1.5 text-[12px] font-medium uppercase tracking-[0.08em] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {fileLabel}
          </div>
          <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Page {page.pageNumber}</div>
        </div>

        {!showCenterAction && (
          <div className="mt-3 flex items-center justify-center gap-2">
            <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => void onOpenPreview(page, event)} className="flex h-9 w-9 items-center justify-center rounded-lg p-2 text-slate-400 transition-all hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/30" title="Preview Page">
              <ZoomIn size={18} />
            </button>
            <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => onRotatePage(page.id, event)} className="flex h-9 w-9 items-center justify-center rounded-lg p-2 text-slate-400 transition-all hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/30" title="Rotate Page">
              <RotateCw size={18} />
            </button>
            <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => onDeletePage(page.id, event)} className="flex h-9 w-9 items-center justify-center rounded-lg p-2 text-slate-400 transition-all hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-900/30" title="Delete Page">
              <Trash2 size={18} />
            </button>
          </div>
        )}

        {showCenterAction && (
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => (centerActionType === 'rotate' ? onRotatePage(page.id, event) : onDeletePage(page.id, event))}
            className="absolute left-1/2 top-[42%] z-20 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-blue-500 bg-white text-blue-600 shadow-sm transition-colors hover:bg-blue-50 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-800"
            title={centerActionType === 'rotate' ? 'Rotate Page' : 'Delete Page'}
          >
            {centerActionType === 'rotate' ? <RotateCw size={18} /> : <Trash2 size={18} />}
          </button>
        )}
      </div>
    </div>
  );
}

export default function PageEditor({
  tool,
  files,
  sessionId,
  initialPages,
  initialSplitAfterPages,
  initialSplitEveryPages,
  onProcess,
  onAddFiles,
  onReset,
  onSessionStateChange,
}: PageEditorProps) {
  const [pages, setPages] = useState<PdfPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewPage, setPreviewPage] = useState<PdfPage | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [splitAfterPages, setSplitAfterPages] = useState<string[]>([]);
  const [splitEveryPagesInput, setSplitEveryPagesInput] = useState('1');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  useEffect(() => {
    const nextSplitEveryPagesInput = String(Math.max(1, initialSplitEveryPages));
    const localMatchesIncoming =
      getPageStateSignature(pages) === getPageStateSignature(initialPages) &&
      splitAfterPages.join('|') === initialSplitAfterPages.join('|') &&
      splitEveryPagesInput === nextSplitEveryPagesInput;

    if (localMatchesIncoming) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setPages(initialPages);
    setPreviewPage(null);
    setPreviewUrl('');
    setSplitAfterPages(initialSplitAfterPages);
    setSplitEveryPagesInput(nextSplitEveryPagesInput);
    setLoading(false);
  }, [initialPages, initialSplitAfterPages, initialSplitEveryPages, pages, splitAfterPages, splitEveryPagesInput]);

  const activePages = useMemo(() => pages.filter((page) => !page.deleted), [pages]);
  const selectedPages = useMemo(() => activePages.filter((page) => page.selected), [activePages]);
  const allPagesSelected = activePages.length > 0 && activePages.every((page) => page.selected);
  const isSplitMode = tool.id === 'split';
  const splitCount = splitAfterPages.length + 1;
  const processLabel = isSplitMode ? `Split (${splitCount} PDF${splitCount === 1 ? '' : 's'})` : tool.name;
  const showCenterAction = tool.id === 'rotate' || tool.id === 'delete';
  const centerActionType = tool.id === 'rotate' ? 'rotate' : tool.id === 'delete' ? 'delete' : null;
  const toolStatusLabel = tool.id === 'merge'
    ? 'Ready to merge'
    : tool.id === 'rotate'
      ? 'Rotate mode'
      : tool.id === 'delete'
        ? 'Delete mode'
        : tool.id === 'extract'
          ? 'Extract selected'
          : 'Editor ready';
  const toolInstruction = tool.id === 'merge'
    ? 'Reorder the cards, then merge them into one document.'
    : tool.id === 'rotate'
      ? 'Rotate individual pages or use selection controls before finishing.'
      : tool.id === 'delete'
        ? 'Select or remove pages, then generate the cleaned document.'
        : tool.id === 'extract'
          ? 'Select the pages you want to export into a new file.'
          : 'Review your pages and continue when the document looks right.';

  const applyServerSnapshot = (nextPages: PdfPage[], nextSplitAfterPages: string[], nextSplitEveryPages: number) => {
    setPages(nextPages);
    setSplitAfterPages(nextSplitAfterPages);
    setSplitEveryPagesInput(String(Math.max(1, nextSplitEveryPages)));
    setPreviewPage((currentPreview) => {
      if (!currentPreview) return null;
      const nextPreviewPage = nextPages.find((page) => page.id === currentPreview.id && !page.deleted);
      return nextPreviewPage ?? null;
    });
    onSessionStateChange(nextPages, nextSplitAfterPages, nextSplitEveryPages);
  };

  const runServerMutation = async (action: string, payload: { pageId?: string; targetPageId?: string; splitEveryN?: number } = {}) => {
    if (!sessionId) return;
    const snapshot = await mutateSessionState(sessionId, {
      action,
      page_id: payload.pageId,
      target_page_id: payload.targetPageId,
      split_every_n: payload.splitEveryN,
    });
    applyServerSnapshot(snapshot.pages, snapshot.splitAfterPageIds, snapshot.splitEveryN);
  };

  const toggleSelect = (id: string) => {
    void runServerMutation('toggle_select', { pageId: id });
  };

  const rotatePage = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    void runServerMutation('rotate_page', { pageId: id });
  };

  const deletePage = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (previewPage?.id === id) {
      setPreviewPage(null);
    }
    void runServerMutation('delete_page', { pageId: id });
  };

  const openPreview = async (page: PdfPage, e: React.MouseEvent) => {
    e.stopPropagation();
    setPreviewPage(page);
    setPreviewLoading(true);
    try {
      const nextPreviewUrl = await fetchPagePreview(page.fileId, page.pageNumber);
      setPreviewUrl(nextPreviewUrl);
    } catch (error) {
      console.error(error);
      setPreviewUrl(page.thumbUrl);
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleAllPages = () => {
    void runServerMutation('toggle_all');
  };

  const toggleSplitAfterPage = (pageId: string) => {
    void runServerMutation('toggle_split_after', { pageId });
  };

  const getFileLabel = (fileId: string) => {
    const file = files.find((item) => item.id === fileId);
    return file ? file.name.replace(/\.pdf$/i, '') : 'Document page';
  };

  const applySplitEveryPages = () => {
    const groupSize = Number.parseInt(splitEveryPagesInput, 10);
    if (!Number.isFinite(groupSize) || groupSize < 1) return;
    void runServerMutation('apply_split_every', { splitEveryN: groupSize });
  };

  const handlePageSort = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    void runServerMutation('reorder_page', {
      pageId: String(active.id),
      targetPageId: String(over.id),
    });
  };

  return (
    <>
      <div className={`flex h-full flex-col overflow-hidden rounded-[28px] border border-slate-200 bg-[#edf3ff] shadow-sm dark:border-slate-800 dark:bg-slate-950 ${isSplitMode ? 'gap-0' : ''}`}>
        {loading ? (
          <div className="flex flex-1 flex-col items-center justify-center">
            <Loader2 size={48} className="animate-spin text-indigo-500 mb-4" />
            <p className="text-slate-600 dark:text-slate-400 font-medium">Loading pages from server...</p>
          </div>
        ) : (
          <>
            <div className="border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  {isSplitMode ? (
                    <>
                      <button type="button" className="inline-flex h-10 items-center rounded-md bg-blue-50 px-4 text-[15px] font-medium text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/70">Split</button>
                      <button type="button" className="inline-flex h-10 items-center rounded-md px-4 text-[15px] font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800">Extract</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="inline-flex h-10 items-center rounded-md bg-blue-50 px-4 text-[15px] font-medium text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/70">
                        {tool.name.replace(' PDF', '')}
                      </button>
                      <button type="button" className="inline-flex h-10 items-center rounded-md px-4 text-[15px] font-medium text-slate-400 ring-1 ring-slate-200 dark:text-slate-500 dark:ring-slate-800" disabled>Pages</button>
                    </>
                  )}
                  <div className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-800" />
                  <button type="button" onClick={onAddFiles} className="inline-flex h-10 items-center gap-2 rounded-md px-4 text-[15px] font-medium text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800">
                    <Plus size={18} />
                    Add
                  </button>
                  <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 dark:text-slate-400 dark:ring-slate-700 dark:hover:bg-slate-800" title="Undo">
                    <Undo2 size={18} />
                  </button>
                  <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 dark:text-slate-400 dark:ring-slate-700 dark:hover:bg-slate-800" title="Redo">
                    <Redo2 size={18} />
                  </button>
                  <button type="button" onClick={onReset} className="inline-flex h-10 items-center rounded-md px-4 text-[15px] font-medium text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800">
                    Reset
                  </button>
                </div>
                <button type="button" onClick={() => void onProcess()} className="inline-flex h-11 min-w-[220px] items-center justify-center rounded-md bg-[#155dfc] px-6 text-[15px] font-semibold text-white shadow-sm transition-colors hover:bg-[#1447e6]">
                  {processLabel}
                </button>
              </div>
            </div>

            <div className="flex min-h-[66px] items-center justify-between gap-4 border-b border-slate-200 bg-[#edf3ff] px-5 py-4 dark:border-slate-800 dark:bg-slate-950">
              <button type="button" onClick={toggleAllPages} className="inline-flex h-10 items-center gap-3 text-[15px] font-medium text-slate-700 dark:text-slate-200">
                {allPagesSelected ? <CheckSquare size={18} className="text-indigo-500" /> : <Square size={18} className="text-slate-400" />}
                Select all
              </button>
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

            <div className="border-b border-slate-200 bg-[#edf3ff] px-5 py-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  {isSplitMode ? (
                    <>
                      <button type="button" onClick={toggleAllPages} className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                        {allPagesSelected ? <CheckSquare size={18} className="text-indigo-500" /> : <Square size={18} className="text-slate-400" />}
                        Select all pages
                      </button>
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                        {activePages.length} pages
                      </div>
                      <div className="rounded-md border border-blue-200/70 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/30 dark:text-blue-300">
                        {splitCount} output files
                      </div>
                      <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-2 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                        <span className="pl-1 text-sm text-slate-500 dark:text-slate-400">Split every</span>
                        <input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={splitEveryPagesInput}
                          onChange={(event) => setSplitEveryPagesInput(event.target.value)}
                          className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-400"
                        />
                        <span className="text-sm text-slate-500 dark:text-slate-400">pages</span>
                        <button type="button" onClick={applySplitEveryPages} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700">
                          Apply
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                        {activePages.length} pages
                      </div>
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                        {selectedPages.length} selected
                      </div>
                      <div className="rounded-md border border-blue-200/70 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/30 dark:text-blue-300">
                        {toolStatusLabel}
                      </div>
                    </>
                  )}
                </div>
                <div className="text-[13px] text-slate-500 dark:text-slate-400">
                  {isSplitMode ? 'Click the scissors between cards to create split points.' : toolInstruction}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#edf3ff] dark:bg-slate-950">
              <div className="grid grid-cols-2 gap-x-8 gap-y-10 px-6 py-8 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handlePageSort}>
                  <SortableContext items={activePages.map((page) => page.id)} strategy={rectSortingStrategy}>
                    {activePages.map((page, index) => (
                      <div key={page.id} className="relative">
                        <SortablePageTile
                          page={page}
                          isSplitMode={isSplitMode}
                          showCenterAction={showCenterAction}
                          centerActionType={centerActionType}
                          fileLabel={getFileLabel(page.fileId)}
                          onToggleSelect={toggleSelect}
                          onOpenPreview={openPreview}
                          onRotatePage={rotatePage}
                          onDeletePage={deletePage}
                        />

                        {isSplitMode && index < activePages.length - 1 && (
                          <div className="pointer-events-none absolute inset-y-0 mr-5 -right-10 hidden md:flex items-center">
                            <div className="flex h-full items-center">
                              <div className={`h-full border-r-2 border-dashed ${splitAfterPages.includes(page.id) ? 'border-[#155dfc]' : 'border-blue-200 dark:border-slate-700'}`}></div>
                            </div>
                            <div className={`pointer-events-auto absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-[#edf3ff] shadow-lg transition-all dark:border-slate-950 ${splitAfterPages.includes(page.id) ? 'bg-[#155dfc] text-white scale-105' : 'bg-[#93b5fd] text-white hover:bg-[#7ea6fd] dark:bg-blue-900/50 dark:text-blue-200'}`}>
                              <button
                                type="button"
                                onMouseDown={(event) => event.stopPropagation()}
                                onPointerDown={(event) => event.stopPropagation()}
                                onClick={() => toggleSplitAfterPage(page.id)}
                                className="flex h-10 w-10 items-center justify-center rounded-full"
                                title={`Split after page ${page.pageNumber}`}
                              >
                                <ScissorsLineDashed size={18} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </SortableContext>
                </DndContext>
                <button
                  type="button"
                  onClick={onAddFiles}
                  className="flex aspect-[1/1.414] w-full max-w-[220px] flex-col items-center justify-center rounded-sm border border-dashed border-blue-300 bg-transparent px-6 text-center text-blue-500 transition-colors hover:border-blue-400 hover:bg-blue-50/50 dark:border-blue-900/70 dark:text-blue-300 dark:hover:bg-slate-900/40"
                >
                  <Plus size={28} className="mb-4" />
                  <span className="text-[15px] font-semibold leading-8">Add PDF, image,</span>
                  <span className="text-[15px] font-semibold leading-8">Word, Excel, and</span>
                  <span className="text-[15px] font-semibold leading-8">PowerPoint files</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {previewPage && (
        <div className="fixed inset-0 z-[100] bg-slate-900/90 backdrop-blur-sm flex items-center justify-center p-8 animate-in fade-in" onClick={() => setPreviewPage(null)}>
          <button type="button" onClick={() => setPreviewPage(null)} className="absolute top-6 right-6 text-white hover:text-rose-400 bg-slate-800 p-2 rounded-full transition-colors">
            <X size={24} />
          </button>
          <div className="flex flex-col items-center max-h-full max-w-4xl w-full gap-4" onClick={(event) => event.stopPropagation()}>
            <h2 className="text-white text-xl font-bold">Preview: Page {previewPage.pageNumber}</h2>
            <div className="bg-white dark:bg-slate-800 rounded-lg w-full max-w-2xl aspect-[1/1.414] shadow-2xl p-2 border border-slate-700 transition-transform duration-300" style={{ transform: `rotate(${previewPage.rotation}deg)` }}>
              {previewLoading ? (
                <div className="w-full h-full flex items-center justify-center">
                  <Loader2 className="animate-spin text-slate-300 dark:text-slate-600" size={28} />
                </div>
              ) : (
                <PdfThumbnail src={previewUrl || previewPage.thumbUrl} alt={`Page ${previewPage.pageNumber}`} />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

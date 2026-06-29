import { Layers, SplitSquareHorizontal, Trash2, RotateCw, FileOutput, FilePlus, FileMinus, FileArchive } from 'lucide-react';
import { Tool } from '../types';

export const TOOLS: Tool[] = [
  { id: 'merge', name: 'Merge PDF', description: 'Combine multiple PDFs into one unified document.', icon: Layers, color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-900/30 dark:text-indigo-400' },
  { id: 'split', name: 'Split PDF', description: 'Extract pages or split a PDF into multiple files.', icon: SplitSquareHorizontal, color: 'text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400' },
  { id: 'delete', name: 'Delete Pages', description: 'Remove unwanted pages from your document.', icon: Trash2, color: 'text-rose-600 bg-rose-50 dark:bg-rose-900/30 dark:text-rose-400' },
  { id: 'rotate', name: 'Rotate Pages', description: 'Rotate individual pages or the entire document.', icon: RotateCw, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400' },
  { id: 'extract', name: 'Extract Pages', description: 'Pull specific pages out to create a new PDF.', icon: FileOutput, color: 'text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400' },
  { id: 'convert-to', name: 'Convert to PDF', description: 'Turn image files into a PDF document.', icon: FilePlus, color: 'text-purple-600 bg-purple-50 dark:bg-purple-900/30 dark:text-purple-400' },
  { id: 'convert-from', name: 'Convert from PDF', description: 'Export PDF pages as image files.', icon: FileMinus, color: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-900/30 dark:text-cyan-400' },
  { id: 'compress', name: 'Compress PDF', description: 'Reduce file size without losing quality.', icon: FileArchive, color: 'text-orange-600 bg-orange-50 dark:bg-orange-900/30 dark:text-orange-400' }
];

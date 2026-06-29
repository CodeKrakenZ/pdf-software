import React from 'react';
import { LayoutGrid } from 'lucide-react';
import { TOOLS } from '../data/tools';

interface ToolSidebarProps {
  activeToolId: string;
  onSelectTool: (toolId: string) => void;
  onOpenDashboard: () => void;
}

export default function ToolSidebar({ activeToolId, onSelectTool, onOpenDashboard }: ToolSidebarProps) {
  return (
    <aside className="hidden w-[248px] shrink-0 border-r border-slate-200 bg-white/95 px-4 py-5 dark:border-slate-800 dark:bg-slate-950/95 lg:flex lg:flex-col">
      <button
        type="button"
        onClick={onOpenDashboard}
        className="mb-6 flex items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900"
      >
        <div className="rounded-xl bg-slate-100 p-3 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <LayoutGrid size={18} />
        </div>
        <div>
          <div className="text-[15px] font-semibold text-slate-900 dark:text-white">All Tools</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Return to dashboard</div>
        </div>
      </button>

      <div className="mb-3 px-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
        Switch Tool
      </div>

      <nav className="flex flex-1 flex-col gap-2">
        {TOOLS.map((tool) => {
          const isActive = tool.id === activeToolId;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              className={`flex items-start gap-3 rounded-2xl px-3 py-3 text-left transition-all ${
                isActive
                  ? 'bg-blue-50 ring-1 ring-blue-200 shadow-[0_8px_18px_rgba(37,99,235,0.08)] dark:bg-blue-950/30 dark:ring-blue-900/70'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-900'
              }`}
            >
              <div className={`mt-0.5 rounded-xl p-2.5 ${tool.color}`}>
                <tool.icon size={18} />
              </div>
              <div className="min-w-0">
                <div className={`truncate text-[15px] font-semibold ${isActive ? 'text-blue-700 dark:text-blue-300' : 'text-slate-900 dark:text-white'}`}>
                  {tool.name}
                </div>
                <div className="mt-1 line-clamp-2 text-[13px] leading-5 text-slate-500 dark:text-slate-400">
                  {tool.description}
                </div>
              </div>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

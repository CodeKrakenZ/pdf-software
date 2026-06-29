import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { TOOLS } from '../data/tools';

interface DashboardProps {
  onSelectTool: (toolId: string) => void;
}

export default function Dashboard({ onSelectTool }: DashboardProps) {
  return (
    <div className="max-w-7xl mx-auto px-6 py-12">
      <div className="text-center mb-16 max-w-2xl mx-auto">
        <h1 className="text-4xl md:text-5xl font-extrabold text-slate-900 dark:text-white mb-6 tracking-tight">
          Document workflow, <span className="text-indigo-600 dark:text-indigo-400">simplified.</span>
        </h1>
        <p className="text-lg text-slate-600 dark:text-slate-400">
          Everything you need to manage, edit, and convert your PDFs in one secure place. No technical skills required.
        </p>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            onClick={() => onSelectTool(tool.id)}
            className="group bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-indigo-200 dark:hover:border-indigo-800 transition-all text-left flex flex-col items-start"
          >
            <div className={`p-3 rounded-xl mb-4 ${tool.color} group-hover:scale-110 transition-transform`}>
              <tool.icon size={24} />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{tool.name}</h3>
            <p className="text-slate-500 dark:text-slate-400 text-sm leading-relaxed">{tool.description}</p>
          </button>
        ))}
      </div>
      
      <div className="flex items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-sm bg-slate-100 dark:bg-slate-800 w-fit mx-auto px-4 py-2 rounded-full">
        <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
        Files are processed through the secure PDF service.
      </div>
    </div>
  );
}

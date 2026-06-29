import React, { useState, useEffect } from 'react';
import { Box, Moon, Sun } from 'lucide-react';
import { TOOLS } from './data/tools';
import Dashboard from './components/Dashboard';
import Workspace from './components/Workspace';
import ToolSidebar from './components/ToolSidebar';

const THEME_STORAGE_KEY = 'pdfflow-theme';

export interface ToolHandoffFile {
  url: string;
  name: string;
}

export interface ToolHandoff {
  id: number;
  files: ToolHandoffFile[];
}

export default function App() {
  const [activeToolId, setActiveToolId] = useState<string | null>(null);
  const [pendingHandoff, setPendingHandoff] = useState<ToolHandoff | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);

      if (savedTheme === 'dark') return true;
      if (savedTheme === 'light') return false;

      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    return false;
  });

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;

    html.classList.toggle('dark', isDarkMode);
    body.classList.toggle('dark', isDarkMode);
    html.style.colorScheme = isDarkMode ? 'dark' : 'light';
    window.localStorage.setItem(THEME_STORAGE_KEY, isDarkMode ? 'dark' : 'light');
  }, [isDarkMode]);

  const activeTool = TOOLS.find(t => t.id === activeToolId);
  const handleContinueWith = (toolId: string, files: ToolHandoffFile[]) => {
    setPendingHandoff({
      id: Date.now(),
      files,
    });
    setActiveToolId(toolId);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-50 transition-colors duration-300">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-50 transition-colors duration-300 shadow-sm">
        <div className="w-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity" onClick={() => setActiveToolId(null)}>
            <div className="bg-indigo-600 p-1.5 rounded-lg shadow-sm"><Box size={20} className="text-white" /></div>
            <span className="text-xl font-bold tracking-tight">Audifi PDF</span>
          </div>
          <div className="flex items-center gap-6 ml-auto">
            <button
              type="button"
              onClick={() => setIsDarkMode((current) => !current)}
              aria-pressed={isDarkMode}
              className="p-2.5 text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 transition-colors rounded-full bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-slate-700 shadow-inner"
              title="Toggle Dark Mode"
            >
              {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1">
        {activeTool ? (
          <div className="flex h-[calc(100vh-4rem)]">
            <ToolSidebar
              activeToolId={activeTool.id}
              onSelectTool={(toolId) => {
                setPendingHandoff(null);
                setActiveToolId(toolId);
              }}
              onOpenDashboard={() => {
                setPendingHandoff(null);
                setActiveToolId(null);
              }}
            />
            <div className="min-w-0 flex-1">
              <Workspace
                tool={activeTool}
                onBack={() => {
                  setPendingHandoff(null);
                  setActiveToolId(null);
                }}
                onContinueWith={handleContinueWith}
                handoff={pendingHandoff}
                onHandoffConsumed={(handoffId) => {
                  setPendingHandoff((current) => (current?.id === handoffId ? null : current));
                }}
              />
            </div>
          </div>
        ) : (
          <Dashboard onSelectTool={setActiveToolId} />
        )}
      </main>
    </div>
  );
}

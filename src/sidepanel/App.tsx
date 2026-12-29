import { useState } from 'react';
import { QueuePanel } from './QueuePanel';
import { PeoplePanel } from './PeoplePanel';
import { JobsPanel } from './JobsPanel';
import { ResultsPanel } from './ResultsPanel';
import { SettingsPanel } from './SettingsPanel';

type Tab = 'search' | 'people' | 'jobs' | 'results' | 'settings';

const TABS: { id: Tab; label: string }[] = [
  { id: 'search', label: 'Search' },
  { id: 'people', label: 'People' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'results', label: 'Results' },
  { id: 'settings', label: 'Settings' },
];

export function App() {
  const [tab, setTab] = useState<Tab>('search');
  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-slate-200 bg-white px-3 pt-3">
        <h1 className="text-sm font-semibold text-slate-900">
          AfterQuery X-Ray Professional Finder
        </h1>
        <nav className="mt-2 flex gap-1" aria-label="Main">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-t-md px-3 py-1.5 text-xs font-medium ${
                tab === t.id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="flex-1 space-y-3 overflow-y-auto p-3">
        {tab === 'search' && <QueuePanel />}
        {tab === 'people' && <PeoplePanel />}
        {tab === 'jobs' && <JobsPanel />}
        {tab === 'results' && <ResultsPanel />}
        {tab === 'settings' && <SettingsPanel />}
      </main>
    </div>
  );
}

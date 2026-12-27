import { useEffect, useState } from 'react';
import { loadSettings, saveSettings } from '../extension/settings';
import { getGoogleToken } from '../extension/chrome-api';
import type { Settings } from '../shared/schemas';
import { Message, Section } from './ui';

type Notice = { tone: 'info' | 'ok' | 'error'; text: string };

export function SettingsPanel() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    void loadSettings().then(setSettings);
  }, []);

  if (!settings) return <p className="text-xs text-slate-500">Loading…</p>;

  const update = <K extends keyof Settings>(key: K, value: Settings[K]): void =>
    setSettings({ ...settings, [key]: value });

  async function save(): Promise<void> {
    if (!settings) return;
    try {
      await saveSettings(settings);
      setNotice({ tone: 'ok', text: 'Settings saved.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
    }
  }

  async function testGoogle(): Promise<void> {
    try {
      await getGoogleToken(true);
      setNotice({ tone: 'ok', text: 'Google sign-in works. Sheets access is available.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <>
      <Section title="Qualification analysis">
        <label className="label" htmlFor="analyzer">
          Analyzer
        </label>
        <select
          id="analyzer"
          className="input"
          value={settings.analyzerKind}
          onChange={(e) => update('analyzerKind', e.target.value as Settings['analyzerKind'])}
        >
          <option value="rule">Rule-based (offline, default)</option>
          <option value="ollama">Local model via Ollama</option>
          <option value="claude">Claude API</option>
          <option value="openai">OpenAI API</option>
        </select>
        <label className="label" htmlFor="threshold">
          Minimum score to count as a match ({Math.round(settings.threshold * 100)}%)
        </label>
        <input
          id="threshold"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.threshold}
          onChange={(e) => update('threshold', Number(e.target.value))}
        />

        {settings.analyzerKind === 'ollama' && (
          <div className="grid grid-cols-1 gap-2">
            <input
              className="input"
              placeholder="Ollama URL"
              value={settings.ollamaUrl}
              onChange={(e) => update('ollamaUrl', e.target.value)}
            />
            <input
              className="input"
              placeholder="Model"
              value={settings.ollamaModel}
              onChange={(e) => update('ollamaModel', e.target.value)}
            />
          </div>
        )}
        {settings.analyzerKind === 'claude' && (
          <div className="grid grid-cols-1 gap-2">
            <input
              className="input"
              type="password"
              placeholder="Anthropic API key"
              value={settings.claudeApiKey}
              onChange={(e) => update('claudeApiKey', e.target.value)}
            />
            <input
              className="input"
              placeholder="Model"
              value={settings.claudeModel}
              onChange={(e) => update('claudeModel', e.target.value)}
            />
          </div>
        )}
        {settings.analyzerKind === 'openai' && (
          <div className="grid grid-cols-1 gap-2">
            <input
              className="input"
              type="password"
              placeholder="OpenAI API key"
              value={settings.openaiApiKey}
              onChange={(e) => update('openaiApiKey', e.target.value)}
            />
            <input
              className="input"
              placeholder="Model"
              value={settings.openaiModel}
              onChange={(e) => update('openaiModel', e.target.value)}
            />
          </div>
        )}
        <p className="text-[11px] text-slate-500">
          AI analyzers send job descriptions and captured public snippets to the provider you
          choose. Keys are stored in this browser's extension storage only.
        </p>
      </Section>

      <Section title="Google Sheets export">
        <input
          className="input"
          placeholder="Spreadsheet ID"
          value={settings.spreadsheetId}
          onChange={(e) => update('spreadsheetId', e.target.value)}
        />
        <input
          className="input"
          placeholder="Sheet name"
          value={settings.sheetName}
          onChange={(e) => update('sheetName', e.target.value)}
        />
        <button type="button" className="btn-secondary w-full" onClick={() => void testGoogle()}>
          Test Google Sign-In
        </button>
      </Section>

      <button type="button" className="btn-primary w-full" onClick={() => void save()}>
        Save Settings
      </button>
      {notice && <Message tone={notice.tone}>{notice.text}</Message>}
    </>
  );
}

import { SettingsSchema, type Settings } from '../shared/schemas';
import { bumpVersion, getStored, setStored } from './chrome-api';

const SETTINGS_KEY = 'settings';

/** Missing fields fall back to defaults; the default analyzer is the offline rule-based one. */
export async function loadSettings(): Promise<Settings> {
  return SettingsSchema.parse((await getStored<Partial<Settings>>(SETTINGS_KEY)) ?? {});
}

export async function saveSettings(settings: Settings): Promise<void> {
  await setStored(SETTINGS_KEY, SettingsSchema.parse(settings));
  await bumpVersion();
}

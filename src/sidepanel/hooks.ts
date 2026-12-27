import { useEffect, useState, type DependencyList } from 'react';
import { onDataChanged, getStored } from '../extension/chrome-api';

/** Re-runs a data loader whenever any extension context changes stored data. */
export function useDataVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => onDataChanged(() => setVersion((v) => v + 1)), []);
  return version;
}

/** Loads a value asynchronously. The result is ignored if the inputs change before it resolves. */
export function useQuery<T>(loader: () => Promise<T>, deps: DependencyList): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    loader()
      .then((result) => {
        if (!cancelled) setValue(result);
      })
      .catch((error: unknown) => {
        console.error('Query failed', error);
      });
    return () => {
      cancelled = true;
    };
    // The loader is re-created each render; callers pass the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** A value kept in chrome.storage.local that updates when it changes. */
export function useStoredValue<T>(key: string): T | undefined {
  const version = useDataVersion();
  return useQuery(() => getStored<T>(key), [key, version]);
}

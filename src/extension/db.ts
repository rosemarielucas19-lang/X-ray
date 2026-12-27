import { XrayDatabase } from '../core/database';

let instance: XrayDatabase | undefined;

/** One database per extension context. IndexedDB is shared across extension pages. */
export function getDb(): XrayDatabase {
  instance ??= new XrayDatabase();
  return instance;
}

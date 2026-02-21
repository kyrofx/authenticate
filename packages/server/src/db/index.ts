import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return db;
}

export function initDb(dbPath: string): Database.Database {
  const resolvedPath = path.resolve(__dirname, '../..', dbPath);
  const dir = path.dirname(resolvedPath);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  try {
    db = new Database(resolvedPath);
  } catch (error) {
    let dirMode = 'unknown';
    let dirWritable = 'unknown';
    try {
      const stat = fs.statSync(dir);
      dirMode = (stat.mode & 0o777).toString(8);
      fs.accessSync(dir, fs.constants.W_OK);
      dirWritable = 'yes';
    } catch {
      dirWritable = 'no';
    }

    console.error(
      `Failed opening SQLite DB at "${resolvedPath}" (dir="${dir}", mode=${dirMode}, writable=${dirWritable}).`
    );
    throw error;
  }
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

export function _setDb(instance: Database.Database | null): void {
  db = instance;
}

export { db };

import Database from 'better-sqlite3';
import { runMigrations } from '../db/schema.js';
import { _setDb } from '../db/index.js';

let testDb: Database.Database | null = null;

export function setupTestDb(): Database.Database {
  testDb = new Database(':memory:');
  testDb.pragma('foreign_keys = ON');

  runMigrations(testDb);
  _setDb(testDb);

  return testDb;
}

export function teardownTestDb(): void {
  if (testDb) {
    testDb.close();
    testDb = null;
    _setDb(null);
  }
}

export function getTestDb(): Database.Database {
  if (!testDb) {
    throw new Error('Test DB not initialized. Call setupTestDb() first.');
  }
  return testDb;
}

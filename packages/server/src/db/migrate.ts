import { initDb, closeDb } from './index.js';
import { runMigrations } from './schema.js';
import { config } from '../config.js';

console.log('Starting database migration...');

const db = initDb(config.DATABASE_PATH);
runMigrations(db);

console.log('Migrations complete.');
closeDb();

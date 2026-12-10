import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const DATA_DIR = path.resolve(process.env.PSYCHOCULTURA_DATA_DIR || path.join(ROOT, 'data'));
export const DB_PATH = path.resolve(process.env.PSYCHOCULTURA_DB || path.join(DATA_DIR, 'psychocultura.db'));
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

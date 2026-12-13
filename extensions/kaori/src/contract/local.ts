import { homedir } from 'node:os';
import path from 'node:path';

/** Node only. Raycast and the review CLI can run outside the checkout. */
export const KAORI_DIR = path.join(homedir(), '.kaori');
export const DEFAULT_INBOX_PATH = path.join(KAORI_DIR, 'inbox.jsonl');

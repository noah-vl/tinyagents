// Where tinyagents keeps its own data, and where Claude Code keeps its files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const HOME_DIR = process.env.TINYAGENTS_HOME || path.join(os.homedir(), '.tinyagents');
export const CLAUDE_DIR = process.env.TINYAGENTS_CLAUDE || path.join(os.homedir(), '.claude');
// the folder's name before the rename, moved over once so trades and events carry on
export const OLD_HOME_DIR = path.join(os.homedir(), '.agentviz');

// Moves the old folder's files to the new one, once. The hooks may have made the new
// folder already, so each file the new folder lacks moves on its own; files it has stay.
// The old folder goes once it is empty. Returns true if anything moved.
export function migrateHome(oldDir = OLD_HOME_DIR, newDir = HOME_DIR) {
  if (!fs.existsSync(oldDir)) return false;
  if (!fs.existsSync(newDir)) {
    try { fs.renameSync(oldDir, newDir); return true; } catch { return false; }
  }
  let moved = false;
  for (const f of fs.readdirSync(oldDir)) {
    if (fs.existsSync(path.join(newDir, f))) continue;
    try { fs.renameSync(path.join(oldDir, f), path.join(newDir, f)); moved = true; } catch {}
  }
  try { fs.rmdirSync(oldDir); } catch {}
  return moved;
}

export function ensureHome() {
  if (!process.env.TINYAGENTS_HOME) migrateHome();
  // private to you: it holds the questions your chats ask
  fs.mkdirSync(HOME_DIR, { recursive: true, mode: 0o700 });
  try { if ((fs.statSync(HOME_DIR).mode & 0o077) !== 0) fs.chmodSync(HOME_DIR, 0o700); } catch {}
}

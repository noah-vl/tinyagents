// What tinyagents checks and says before and around drawing: Node's version, where the
// hooks install from, and why the screen is empty.
import fs from 'node:fs';
import path from 'node:path';

export const HOOKS_REPO = 'noah-vl/tinyagents';

// A git clone (a developer's copy) installs the hooks from itself; an npm copy from GitHub,
// because npm and npx folders move or vanish.
export function hookSource(repoDir) {
  return fs.existsSync(path.join(repoDir, '.git')) ? repoDir : HOOKS_REPO;
}

export function checkNode(version = process.version) {
  const major = +String(version).replace(/^v/, '').split('.')[0];
  return major >= 22 ? null : `tinyagents needs Node 22 or newer (you have ${version}). Get it at https://nodejs.org`;
}

export function agentsProblem(err) {
  if (!err) return null;
  return err.code === 'ENOENT' ? 'missing' : 'failed';
}

export function emptyMessage(problem) {
  if (problem === 'missing') return "Claude Code isn't installed: no claude command found";
  if (problem === 'failed') return "couldn't list your chats: try claude update";
  return 'no Claude chats are running';
}

// someone who ran `npx @noah-vl/tinyagents` has no tinyagents command
export function hooksTip(dir) {
  const cmd = /[\\/]_npx[\\/]/.test(dir) ? 'npx @noah-vl/tinyagents' : 'tinyagents';
  return `tip: run ${cmd} install-hooks to see exactly when a chat needs you`;
}

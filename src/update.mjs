// Once a day, ask npm for the newest version, so the header can say when there's an update.
// Nothing is sent about the user: it's one plain request for the package's version number.
import fs from 'node:fs';
import path from 'node:path';

export const PACKAGE = '@noah-vl/tinyagents';
const DAY = 86_400_000;

export function isNewer(a, b) {
  const p = (v) => String(v).split('.').map((n) => parseInt(n, 10));
  const x = p(a), y = p(b);
  if (x.length < 3 || y.length < 3 || [...x, ...y].some((n) => Number.isNaN(n))) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

export async function fetchLatest() {
  const r = await fetch(`https://registry.npmjs.org/${PACKAGE}/latest`, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`npm said ${r.status}`);
  return (await r.json()).version;
}

// the newest version if it's newer than ours, else null; never throws
export async function checkForUpdate({ dir, current, now = Date.now(), off = !!process.env.TINYAGENTS_NO_UPDATE_CHECK, fetchLatest: get = fetchLatest }) {
  if (off) return null;
  const file = path.join(dir, 'update.json');
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  let latest = saved && now - saved.checkedAt < DAY ? saved.latest : null;
  if (!latest) {
    try { latest = await get(); } catch { return null; }
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ checkedAt: now, latest })); } catch {}
  }
  return isNewer(latest, current) ? latest : null;
}

// how this copy was installed, which decides how to update it
export function installKind(root) {
  if (fs.existsSync(path.join(root, '.git'))) return 'clone';
  // npx, pnpm dlx, yarn dlx and bunx unpack into a cache and fetch the newest version each run
  return /[\\/](_npx|dlx[^\\/]*|\.bun[\\/]install[\\/]cache)[\\/]/.test(root) ? 'npx' : 'global';
}

export function updateNotice(latest, kind) {
  if (!latest || kind === 'clone') return null;
  return kind === 'npx' ? `${latest} available · start it again to get it` : `${latest} available · run tinyagents update`;
}

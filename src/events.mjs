// Tails ~/.tinyagents/events.jsonl, which the hooks plugin appends to.
import fs from 'node:fs';

export function createEventsReader(file) {
  let ino = null, off = 0, rest = '';
  return {
    poll() {
      let st; try { st = fs.statSync(file); } catch { return []; }
      if (ino === null) ino = st.ino;
      // replaced (trimmed) or truncated: what is left was already read, so skip to its end
      if (st.ino !== ino || st.size < off) { ino = st.ino; off = st.size; rest = ''; return []; }
      if (st.size === off) return [];
      const len = st.size - off, buf = Buffer.alloc(len);
      let fd; try { fd = fs.openSync(file, 'r'); fs.readSync(fd, buf, 0, len, off); } catch { return []; } finally { if (fd !== undefined) fs.closeSync(fd); }
      off += len;
      const lines = (rest + buf.toString('utf8')).split('\n');
      rest = lines.pop();
      const out = [];
      for (const l of lines) { if (!l) continue; try { out.push(JSON.parse(l)); } catch {} }
      return out;
    },
  };
}

// Once the file passes maxBytes, keep its newest maxBytes / 2, starting at a whole line.
export function trimEvents(file, maxBytes = 20 * 2 ** 20) {
  let st; try { st = fs.statSync(file); } catch { return false; }
  if (st.size <= maxBytes) return false;
  const keep = Math.floor(maxBytes / 2), buf = Buffer.alloc(keep);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, keep, st.size - keep); } finally { fs.closeSync(fd); }
  const nl = buf.indexOf(10);
  const tmp = file + '.trim';
  fs.writeFileSync(tmp, buf.subarray(nl + 1));
  fs.renameSync(tmp, file);
  return true;
}

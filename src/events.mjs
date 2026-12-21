// Tails ~/.tinyagents/events.jsonl, which the hooks plugin appends to.
import fs from 'node:fs';

export function createEventsReader(file) {
  let ino = null, off = 0, rest = '', lastT = -Infinity;
  return {
    poll() {
      let st; try { st = fs.statSync(file); } catch { return []; }
      if (ino === null) ino = st.ino;
      // replaced (trimmed) or truncated: read it again from the start, keeping only events newer
      // than the last one seen, so lines written just before the trim are not lost
      let replay = false;
      if (st.ino !== ino || st.size < off) { ino = st.ino; off = 0; rest = ''; replay = true; }
      if (st.size === off) return [];
      const len = st.size - off, buf = Buffer.alloc(len);
      let fd; try { fd = fs.openSync(file, 'r'); fs.readSync(fd, buf, 0, len, off); } catch { return []; } finally { if (fd !== undefined) fs.closeSync(fd); }
      off += len;
      const lines = (rest + buf.toString('utf8')).split('\n');
      rest = lines.pop();
      const out = [];
      for (const l of lines) {
        if (!l) continue;
        let e; try { e = JSON.parse(l); } catch { continue; }
        if (replay && !(e.t > lastT)) continue;
        out.push(e);
        if (e.t > lastT) lastT = e.t;
      }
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
  fs.writeFileSync(tmp, buf.subarray(nl + 1), { mode: 0o600 });
  fs.renameSync(tmp, file);
  return true;
}

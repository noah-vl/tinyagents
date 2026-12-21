// A chat that closes doesn't vanish: it keeps its place for a moment as "leaving",
// so its character can wave and walk off. A chat that opens after startup gets arrivedAt,
// so its character walks in.
export const LEAVE_MS = 2400;
const SETTLE_MS = 5000; // chats found in the first seconds were already there

// Chats are drawn by position, but a selection belongs to a chat: where is it in the new list?
export function reselect(prev, next, i) {
  const c = prev[i];
  return c ? next.findIndex((x) => x === c || (c.key != null && x.key === c.key)) : -1;
}

export class Leavers {
  constructor(startAt = Date.now()) { this.prev = []; this.gone = new Map(); this.seen = new Set(); this.startAt = startAt; }
  apply(list, now) {
    const live = new Set(list.map((c) => c.key));
    for (const c of list) {
      if (this.seen.has(c.key)) continue;
      this.seen.add(c.key);
      if (now - this.startAt > SETTLE_MS && c.arrivedAt == null) c.arrivedAt = now;
    }
    this.prev.forEach((c, i) => {
      if (live.has(c.key) || this.gone.has(c.key)) return;
      const ghost = Object.create(c);
      const v = c.view(now);
      ghost.view = () => ({ ...v, state: 'leaving' });
      this.gone.set(c.key, { c: ghost, at: now, i });
    });
    for (const [k, g] of this.gone) if (live.has(k) || now - g.at > LEAVE_MS) { this.gone.delete(k); if (!live.has(k)) this.seen.delete(k); }
    const out = [...list];
    for (const g of [...this.gone.values()].sort((a, b) => a.i - b.i)) out.splice(Math.min(g.i, out.length), 0, g.c);
    this.prev = list;
    return out;
  }
}

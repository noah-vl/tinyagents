// A chat that closes doesn't vanish: it keeps its place for a moment as "leaving",
// so its character can wave and walk off.
export const LEAVE_MS = 2400;

export class Leavers {
  constructor() { this.prev = []; this.gone = new Map(); }
  apply(list, now) {
    const live = new Set(list.map((c) => c.key));
    this.prev.forEach((c, i) => {
      if (live.has(c.key) || this.gone.has(c.key)) return;
      const ghost = Object.create(c);
      const v = c.view(now);
      ghost.view = () => ({ ...v, state: 'leaving' });
      this.gone.set(c.key, { c: ghost, at: now, i });
    });
    for (const [k, g] of this.gone) if (live.has(k) || now - g.at > LEAVE_MS) this.gone.delete(k);
    const out = [...list];
    for (const g of [...this.gone.values()].sort((a, b) => a.i - b.i)) out.splice(Math.min(g.i, out.length), 0, g.c);
    this.prev = list;
    return out;
  }
}

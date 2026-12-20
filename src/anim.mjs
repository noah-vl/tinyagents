// How a character moves. One animator per character: on a state change it plays a
// short chain of clips (yawn, sit, close eyes...), then settles into the state's own
// pose. Motion means work: once settled, only working and needing you move; sleep
// keeps the body still and only its z's drift up.
//
// frame(now, state, trade) returns a pose:
//   { clip, settled, armL, armR, eyes, bob, sit, rise, dx, look, toolActive, p, beat }
// sit: 0 standing, 1 halfway, 2 sitting.  rise: lifts the body a pixel (no clip uses it yet).
// beat: { name, u } during a pause in work.

export const CLIPS = {
  hop: { ms: 350, pose: (u) => ({ bob: u < 0.5 }) },
  cheer: { ms: 900, pose: (u) => ({ armL: 'up', armR: 'up', bob: u % 0.5 < 0.22 }) },
  lower: { ms: 300, pose: () => ({}) },
  yawn: { ms: 1100, pose: () => ({ armL: 'up', armR: 'up', eyes: 'half' }) },
  sit: { ms: 500, pose: (u) => ({ sit: u < 0.5 ? 1 : 2, eyes: 'half' }) },
  close: { ms: 400, pose: () => ({ sit: 2, eyes: 'shut' }) },
  pop: { ms: 350, pose: () => ({ sit: 2, eyes: 'wide' }) },
  stand: { ms: 450, pose: (u) => ({ sit: u < 0.5 ? 1 : 0, bob: u >= 0.5, eyes: 'wide' }) },
  turn: { ms: 300, pose: () => ({ look: 0 }) },
  raise: { ms: 300, pose: (u) => ({ armR: u < 0.5 ? 'mid' : 'up' }) },
  drop: { ms: 400, pose: () => ({ armL: 'down', armR: 'down' }) },
  slump: { ms: 500, pose: (u) => ({ armL: 'down', armR: 'down', sit: u < 0.5 ? 1 : 2 }) },
};

// pauses in work: each trade has a beat of its own, and any trade may look around.
// tool: the trade keeps drawing its tool in hand during the beat.
export const BEATS = {
  look: { pose: (u) => ({ look: u < 0.35 ? -1 : u < 0.7 ? 1 : 0 }) },
  wipe: { pose: (u) => ({ armL: u > 0.15 && u < 0.85 ? 'up' : 'mid', eyes: Math.abs(u - 0.5) < 0.06 ? 'blink' : 'open' }) },
  stepback: { pose: (u) => ({ dx: u > 0.1 && u < 0.9 ? -2 : 0, look: 1 }) },
  catch: { tool: true, pose: (u) => ({ armR: 'up', look: 1, bob: u < 0.15 }) },
  stretch: { pose: (u) => (u > 0.2 && u < 0.8 ? { armL: 'up', armR: 'up', eyes: 'half' } : {}) },
  page: { tool: true, pose: () => ({ look: 1 }) },
  highthrow: { tool: true, pose: (u) => ({ armR: u < 0.15 || u > 0.85 ? 'up' : 'mid', armL: u < 0.15 || u > 0.85 ? 'up' : 'mid', bob: u > 0.9 }) },
  admire: { pose: (u) => ({ dx: u > 0.15 && u < 0.85 ? 2 : 0, look: 1, eyes: u > 0.4 && u < 0.6 ? 'wide' : 'open' }) },
  inspect: { tool: true, pose: () => ({ armR: 'up', look: 1 }) },
  taste: { tool: true, pose: (u) => ({ armR: u > 0.2 && u < 0.85 ? 'up' : 'mid', eyes: u > 0.45 && u < 0.8 ? 'shut' : 'open' }) },
  holdup: { pose: (u) => ({ armR: u > 0.15 && u < 0.85 ? 'up' : 'mid', look: 1 }) },
  restbroom: { pose: () => ({ dx: 1, eyes: 'half' }) },
  point: { pose: (u) => ({ armR: u > 0.1 && u < 0.9 ? 'up' : 'mid', look: 1 }) },
};

const SITTING = new Set(['asleep', 'stopped', 'stale']);
const WORKING = new Set(['working', 'quiet']);

export function chainFor(from, to) {
  if (from === to) return [];
  const wake = from === 'asleep' ? ['pop', 'stand'] : SITTING.has(from) ? ['stand'] : [];
  if (WORKING.has(to)) return WORKING.has(from) ? [] : wake.length ? wake : ['hop'];
  if (to === 'done') return WORKING.has(from) ? ['cheer', 'lower'] : wake;
  if (to === 'idle') return wake;
  if (to === 'asleep') return SITTING.has(from) ? ['close'] : ['yawn', 'sit', 'close'];
  if (to === 'needs') return [...wake, 'turn', 'raise'];
  if (to === 'stopped' || to === 'stale') return SITTING.has(from) ? (from === 'asleep' ? ['pop'] : []) : ['drop', 'slump'];
  return [];
}

function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const NEUTRAL = { armL: 'mid', armR: 'mid', eyes: 'open', bob: false, sit: 0, rise: 0, dx: 0, look: 0, toolActive: false, p: 0.3, beat: null };
const WAVE_EVERY = 3000, WAVE_FOR = 600;

export function createAnimator({ seed = 1, trade, state = 'idle', now = 0 }) {
  const rand = rng(seed);
  const a = {
    trade, state, since: now, from: state, chain: [], chainStart: now, rhythm: null,

    setState(to, t) {
      const inChain = a.chain.length && t < a.chainStart + a.chain.reduce((s, n) => s + CLIPS[n].ms, 0);
      a.from = inChain ? a.from : a.state; // the body is still in the shape it started the chain from
      a.chain = chainFor(a.from, to);
      a.chainStart = t; a.state = to; a.since = t; a.rhythm = null;
    },

    work(t, tr) {
      const speed = tr.speed || 0.5;
      if (!a.rhythm) a.rhythm = { mode: 'beat', start: t, until: t };
      const r = a.rhythm;
      while (t >= r.until) {
        r.start = r.until;
        if (r.mode === 'beat') { r.mode = 'burst'; r.until = r.start + ((4 + Math.floor(rand() * 5)) / speed) * 1000; }
        else { r.mode = 'beat'; const pool = [...(tr.beats || []), 'look']; r.beat = pool[Math.floor(rand() * pool.length)]; r.until = r.start + 1000 + rand() * 1000; }
      }
      if (r.mode === 'burst') {
        const p = (((t - r.start) / 1000) * speed) % 1;
        return { look: 1, ...tr.pose(p, t / 1000), toolActive: true, p, beat: null };
      }
      const u = (t - r.start) / (r.until - r.start);
      const bt = BEATS[r.beat];
      return { look: 1, ...bt.pose(u), toolActive: !!bt.tool, beat: { name: r.beat, u } };
    },

    frame(t, st = a.state, tr = a.trade) {
      if (tr) a.trade = tr;
      if (st !== a.state) a.setState(st, t);
      // a chain still playing?
      let at = t - a.chainStart;
      for (const name of a.chain) {
        const c = CLIPS[name];
        if (at < c.ms) return (a.last = { ...NEUTRAL, ...c.pose(at / c.ms), clip: name, settled: false });
        at -= c.ms;
      }
      const since = t - a.since;
      let pose;
      if (a.state === 'working') pose = a.work(t, a.trade);
      else if (a.state === 'quiet') pose = { look: 1 };
      else if (a.state === 'needs') {
        const w = since % WAVE_EVERY;
        pose = { look: 0, armR: w < WAVE_FOR && Math.floor(w / 150) % 2 ? 'mid' : 'up' };
      } else if (a.state === 'asleep') pose = { sit: 2, eyes: 'shut' };
      else if (a.state === 'stopped' || a.state === 'stale') pose = { sit: 2, armL: 'down', armR: 'down' };
      else pose = {};
      const out = { ...NEUTRAL, ...pose, clip: null, settled: true };
      // a blink now and then keeps a still character from looking frozen
      if (out.eyes === 'open' && ((t / 1000 + seed * 1.7) % (3.5 + (seed % 3))) < 0.14) out.eyes = 'blink';
      return (a.last = out);
    },
  };
  return a;
}

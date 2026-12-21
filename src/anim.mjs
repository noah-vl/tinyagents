// How a character moves. One animator per character: on a state change it plays a
// short chain of clips (yawn, sit, nod, close eyes...), then settles into the state's own
// pose. Motion means work: once settled, only working and needing you move; sleep
// keeps the body still and only its z's drift up.
//
// frame(now, state, trade, ctx) returns a pose:
//   { clip, settled, armL, armR, eyes, bob, sit, rise, dx, look, fade, toolActive, p, beat, sweat }
// ctx: { tempo (work speed, 1 = the trade's own), tired (memory nearly full), longRun (an hour in) }
// sit: 0 standing, 1 crouched, 2 sitting, 3 sitting with the head dipped.
// beat: { name, u } during a pause in work.

// clips: crouch before a jump and squash on landing; steps come quick, then ease in
export const CLIPS = {
  hop: { ms: 420, pose: (u) => (u < 0.22 ? { sit: 1 } : u < 0.62 ? { bob: true } : u < 0.84 ? { sit: 1 } : {}) },
  cheer: { ms: 1000, pose: (u) => (u < 0.15 ? { sit: 1, armL: 'mid', armR: 'mid' } : u < 0.55 ? { armL: 'up', armR: 'up', bob: true, eyes: 'wide' } : u < 0.68 ? { armL: 'up', armR: 'up', sit: 1 } : { armL: 'up', armR: 'up', bob: u > 0.8 && u < 0.9 }) },
  lower: { ms: 350, pose: (u) => (u < 0.5 ? { armL: 'mid', armR: 'mid' } : {}) },
  yawn: { ms: 1100, pose: (u) => (u < 0.15 ? { armL: 'mid', armR: 'mid', eyes: 'half' } : u < 0.85 ? { armL: 'up', armR: 'up', eyes: 'half' } : { eyes: 'half' }) },
  sit: { ms: 520, pose: (u) => ({ sit: u < 0.35 ? 1 : 2, eyes: 'half' }) },
  nod: { ms: 1500, pose: (u) => { const dip = (u > 0.12 && u < 0.32) || (u > 0.58 && u < 0.82); return { sit: dip ? 3 : 2, eyes: dip ? 'shut' : 'half' }; } },
  close: { ms: 400, pose: () => ({ sit: 2, eyes: 'shut' }) },
  pop: { ms: 380, pose: (u) => ({ sit: u < 0.3 ? 2 : 1, eyes: 'wide' }) },
  stand: { ms: 480, pose: (u) => (u < 0.3 ? { sit: 1, eyes: 'wide' } : u < 0.65 ? { bob: true, eyes: 'wide' } : u < 0.85 ? { sit: 1 } : {}) },
  freeze: { ms: 320, pose: () => ({}) }, // holds whatever pose the character was in
  turn: { ms: 280, pose: (u) => ({ look: u < 0.5 ? 1 : 0, eyes: u > 0.5 ? 'wide' : 'open' }) },
  raise: { ms: 360, pose: (u) => ({ armR: u < 0.4 ? 'mid' : 'up', bob: u > 0.4 && u < 0.7 }) },
  drop: { ms: 400, pose: (u) => ({ armL: u < 0.5 ? 'mid' : 'down', armR: u < 0.5 ? 'mid' : 'down' }) },
  slump: { ms: 520, pose: (u) => ({ armL: 'down', armR: 'down', sit: u < 0.4 ? 1 : 2 }) },
  walkin: { ms: 1400, pose: (u) => { const e = 1 - (1 - u) ** 2; return { dx: -Math.round((1 - e) * 14), bob: u < 0.9 && Math.floor(u * 10) % 2 === 1, fade: Math.min(1, 0.25 + u * 1.2), look: 1 }; } },
  wave: { ms: 900, pose: (u) => ({ look: 0, armR: Math.floor(u * 6) % 2 ? 'mid' : 'up' }) },
  walkout: { ms: 1300, pose: (u) => ({ dx: Math.round(u * u * 16), bob: Math.floor(u * 10) % 2 === 1, fade: Math.max(0, 1 - u * 1.1), look: 1 }) },
  startle: { ms: 750, pose: (u) => (u < 0.12 ? { sit: 1, eyes: 'wide' } : u < 0.45 ? { bob: true, eyes: 'wide', armL: 'up', armR: 'up' } : u < 0.6 ? { sit: 1, eyes: 'wide' } : {}) },
  resettle: { ms: 700, pose: (u) => ({ sit: 2, eyes: u < 0.5 ? 'half' : 'shut' }) },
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
  // tired: a slump between strokes, arms hanging, eyes heavy
  weary: { pose: (u) => ({ sit: u > 0.15 && u < 0.85 ? 1 : 0, armL: 'down', armR: 'down', eyes: u > 0.3 && u < 0.7 ? 'half' : 'open' }) },
  // rare moments, a few minutes apart
  gem: { rare: true, tool: true, pose: (u) => ({ armR: u > 0.3 ? 'up' : 'mid', look: 1, eyes: u > 0.3 && u < 0.8 ? 'wide' : 'open', bob: u > 0.3 && u < 0.4 }) },
  boot: { rare: true, tool: true, pose: (u) => ({ armR: 'up', look: 1, eyes: u > 0.55 ? 'half' : 'wide' }) },
  boilover: { rare: true, pose: (u) => ({ dx: u > 0.1 && u < 0.8 ? -2 : 0, eyes: 'wide', armL: u > 0.1 && u < 0.8 ? 'up' : 'mid', armR: u > 0.1 && u < 0.8 ? 'up' : 'mid' }) },
  bloom: { rare: true, pose: (u) => ({ dx: u > 0.15 && u < 0.85 ? 2 : 0, look: 1, eyes: u > 0.3 ? 'wide' : 'open', bob: u > 0.5 && u < 0.58 }) },
  shooting: { rare: true, pose: (u) => ({ armR: u > 0.2 ? 'up' : 'mid', look: 1, eyes: u > 0.25 && u < 0.75 ? 'wide' : 'open' }) },
};
// short poses laid over whatever the character is doing
export const FLASHES = {
  highfive: { ms: 700, pose: (u) => ({ armL: u < 0.75 ? 'down' : 'mid', eyes: u > 0.2 && u < 0.6 ? 'wide' : undefined }) },
};

const SITTING = new Set(['asleep', 'stopped', 'stale']);
const WORKING = new Set(['working', 'quiet']);
const RESTING = new Set(['idle', 'done', 'asleep', 'stopped', 'stale']);
export const RARE_CHANCE = 0.05, WEARY_CHANCE = 0.5, SWEAT_CHANCE = 0.5;

export function chainFor(from, to) {
  if (from === to) return [];
  if (to === 'leaving') return ['wave', 'walkout'];
  if (from === 'new') return ['walkin', ...(WORKING.has(to) ? ['hop'] : to === 'needs' ? ['raise'] : [])];
  const wake = from === 'asleep' ? ['pop', 'stand'] : SITTING.has(from) ? ['stand'] : [];
  if (WORKING.has(to)) return WORKING.has(from) ? [] : wake.length ? wake : ['hop'];
  if (to === 'done') return WORKING.has(from) ? ['cheer', 'lower'] : wake;
  if (to === 'idle') return wake;
  if (to === 'asleep') return SITTING.has(from) ? ['close'] : ['yawn', 'sit', 'nod', 'close'];
  if (to === 'needs') return [...wake, ...(WORKING.has(from) ? ['freeze'] : []), 'turn', 'raise'];
  if (to === 'stopped' || to === 'stale') return SITTING.has(from) ? (from === 'asleep' ? ['pop'] : []) : ['drop', 'slump'];
  return [];
}

function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const NEUTRAL = { armL: 'mid', armR: 'mid', eyes: 'open', bob: false, sit: 0, rise: 0, dx: 0, look: 0, fade: 1, toolActive: false, p: 0.3, beat: null, sweat: false };
const WAVE_EVERY = 3000, WAVE_FOR = 600;
const chainMs = (names) => names.reduce((s, n) => s + CLIPS[n].ms, 0);

export function createAnimator({ seed = 1, trade, state = 'idle', now = 0 }) {
  const rand = rng(seed);
  const a = {
    trade, state, since: now, from: state, chain: [], chainStart: now, rhythm: null,
    frozen: null, flashing: null, tempo: 1, forceRare: false, cheerAt: null,

    setState(to, t) {
      const inChain = a.chain.length && t < a.chainStart + chainMs(a.chain);
      a.from = inChain ? a.from : a.state; // the body is still in the shape it started the chain from
      a.frozen = a.last ? { ...a.last } : null;
      a.chain = chainFor(a.from, to);
      a.chainStart = t; a.state = to; a.since = t; a.rhythm = null;
      if (a.chain.includes('cheer')) a.cheerAt = t;
    },

    // a click on a resting character: it jumps (or, asleep, opens its eyes), then settles back
    poke(t) {
      if (!RESTING.has(a.state) || (a.chain.length && t < a.chainStart + chainMs(a.chain))) return false;
      a.chain = a.state === 'asleep' ? ['pop', 'resettle'] : SITTING.has(a.state) ? [] : ['startle'];
      a.chainStart = t; a.from = a.state;
      return a.chain.length > 0;
    },
    flash(name, t) { a.flashing = { name, start: t }; },

    // 'fast' while a transition plays, 'work' while it works or waves, 'still' otherwise
    motion() {
      const f = a.last;
      if (!f) return 'still';
      if (f.clip || a.flashing) return 'fast';
      return WORKING.has(a.state) || a.state === 'needs' ? 'work' : 'still';
    },

    work(t, tr, ctx) {
      const speed = tr.speed || 0.5;
      // tempo eases toward the chat's real pace, and the phase carries on from where it was
      a.tempo += ((ctx.tempo || 1) - a.tempo) * 0.08;
      if (!a.rhythm) a.rhythm = { mode: 'beat', start: t, until: t, phase: 0, strokes: 0, at: t };
      const r = a.rhythm;
      const dt = Math.max(0, Math.min(250, t - r.at)); r.at = t;
      if (r.mode === 'burst') r.phase += (dt / 1000) * speed * a.tempo;
      for (let guard = 0; guard < 50; guard++) {
        if (r.mode === 'burst' && r.phase < r.strokes) break;
        if (r.mode === 'beat' && t < r.until) break;
        if (r.mode === 'beat') {
          r.mode = 'burst'; r.start = t; r.phase = 0; r.strokes = 4 + Math.floor(rand() * 5);
        } else {
          r.mode = 'beat'; r.start = t;
          const rare = (tr.rare || []).filter((n) => BEATS[n]);
          if (rare.length && (a.forceRare || rand() < RARE_CHANCE)) { r.beat = rare[Math.floor(rand() * rare.length)]; a.forceRare = false; }
          else if (ctx.tired && rand() < WEARY_CHANCE) r.beat = 'weary';
          else { const pool = [...(tr.beats || []), 'look']; r.beat = pool[Math.floor(rand() * pool.length)]; }
          r.sweat = !!ctx.longRun && rand() < SWEAT_CHANCE;
          r.until = t + (BEATS[r.beat].rare ? 2600 : 1000 + rand() * 1000);
        }
      }
      if (r.mode === 'burst') {
        const p = r.phase % 1;
        return { look: 1, ...tr.pose(p, t / 1000), toolActive: true, p, beat: null };
      }
      const u = Math.min(1, (t - r.start) / (r.until - r.start));
      const bt = BEATS[r.beat];
      return { look: 1, ...bt.pose(u), toolActive: !!bt.tool, beat: { name: r.beat, u }, sweat: r.sweat };
    },

    frame(t, st = a.state, tr = a.trade, ctx = {}) {
      if (tr) a.trade = tr;
      if (st !== a.state) a.setState(st, t);
      let out = null;
      // a chain still playing?
      let at = t - a.chainStart;
      for (const name of a.chain) {
        const c = CLIPS[name];
        if (at < c.ms) {
          const held = name === 'freeze' && a.frozen ? { ...a.frozen } : {};
          out = { ...NEUTRAL, ...held, ...c.pose(at / c.ms), clip: name, settled: false };
          break;
        }
        at -= c.ms;
      }
      if (!out) {
        const since = t - a.since;
        let pose;
        if (a.state === 'working') pose = a.work(t, a.trade, ctx);
        else if (a.state === 'quiet') pose = { look: 1 };
        else if (a.state === 'needs') {
          const w = since % WAVE_EVERY;
          pose = { look: 0, armR: w < WAVE_FOR && Math.floor(w / 150) % 2 ? 'mid' : 'up' };
        } else if (a.state === 'asleep') pose = { sit: 2, eyes: 'shut' };
        else if (a.state === 'stopped' || a.state === 'stale') pose = { sit: 2, armL: 'down', armR: 'down' };
        else if (a.state === 'leaving') pose = { fade: 0, dx: 16 };
        else pose = {};
        out = { ...NEUTRAL, ...pose, clip: null, settled: true };
        // a blink now and then keeps a still character from looking frozen
        if (out.eyes === 'open' && ((t / 1000 + seed * 1.7) % (3.5 + (seed % 3))) < 0.22) out.eyes = 'blink';
      }
      if (a.flashing) {
        const fl = FLASHES[a.flashing.name], u = (t - a.flashing.start) / fl.ms;
        if (u >= 1 || u < 0) a.flashing = null;
        else for (const [k, v] of Object.entries(fl.pose(u))) if (v !== undefined) out[k] = v;
      }
      return (a.last = out);
    },
  };
  return a;
}

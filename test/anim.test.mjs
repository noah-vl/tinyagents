import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnimator, chainFor, CLIPS } from '../src/anim.mjs';

const MINING = { name: 'mining', speed: 0.8, beats: ['wipe'], pose: (p) => ({ armR: p < 0.5 ? 'up' : 'mid' }) };
const FISHING = { name: 'fishing', speed: 0.15, beats: ['catch'], pose: () => ({ armR: 'up', look: 1 }) };
const len = (names) => names.reduce((a, n) => a + CLIPS[n].ms, 0);

// the clips a chain plays, sampled every 20 ms
function clipsBetween(a, from, to, now = 0) {
  const seen = [];
  for (let t = now; t < now + 8000; t += 20) {
    const f = a.frame(t, t === now ? to : to);
    if (f.clip && seen[seen.length - 1] !== f.clip) seen.push(f.clip);
  }
  return seen;
}

test('a new character starts settled in its state, with no chain', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'idle', now: 0 });
  assert.equal(a.frame(0, 'idle').clip, null);
});

test('chains follow the states', () => {
  assert.deepEqual(chainFor('working', 'done'), ['cheer', 'lower']);
  assert.deepEqual(chainFor('idle', 'asleep'), ['yawn', 'sit', 'nod', 'close']);
  assert.deepEqual(chainFor('asleep', 'working'), ['pop', 'stand']);
  assert.deepEqual(chainFor('idle', 'working'), ['hop']);
  assert.deepEqual(chainFor('working', 'needs'), ['freeze', 'turn', 'raise']);
  assert.deepEqual(chainFor('asleep', 'needs'), ['pop', 'stand', 'turn', 'raise']);
  assert.deepEqual(chainFor('working', 'stopped'), ['drop', 'slump']);
  assert.deepEqual(chainFor('stopped', 'asleep'), ['close']);
  assert.deepEqual(chainFor('working', 'quiet'), []);
  assert.deepEqual(chainFor('idle', 'idle'), []);
});

test('falling asleep plays yawn, sit, nod, close, then sits with eyes shut', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'idle', now: 0 });
  assert.deepEqual(clipsBetween(a, 'idle', 'asleep'), ['yawn', 'sit', 'nod', 'close']);
  const f = a.frame(len(['yawn', 'sit', 'nod', 'close']) + 100, 'asleep');
  assert.equal(f.clip, null);
  assert.equal(f.sit, 2);
  assert.equal(f.eyes, 'shut');
  assert.equal(f.settled, true);
});

test('asleep, the body stays still: only the z\'s move', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'asleep', now: 0 });
  for (let t = 0; t < 8000; t += 100) { const f = a.frame(t, 'asleep'); assert.equal(f.rise, 0); assert.equal(f.bob, false); }
});

test('finishing work cheers once, then stands still with arms down', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'working', now: 0 });
  a.frame(0, 'working');
  assert.deepEqual(clipsBetween(a, 'working', 'done', 1000), ['cheer', 'lower']);
  const f = a.frame(1000 + len(['cheer', 'lower']) + 50, 'done');
  assert.equal(f.toolActive, false);
  assert.equal(f.armR, 'mid');
});

test('a state change halfway through a chain starts the new chain at once', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'idle', now: 0 });
  a.frame(0, 'asleep');
  assert.equal(a.frame(200, 'asleep').clip, 'yawn');
  assert.equal(a.frame(220, 'needs').clip, 'turn');
});

test('work comes in bursts of 4 to 8 strokes with 1 to 2 second beats between', () => {
  const a = createAnimator({ seed: 7, trade: MINING, state: 'working', now: 0 });
  const runs = [];
  let cur = null;
  for (let t = 0; t < 120_000; t += 20) {
    const f = a.frame(t, 'working');
    const kind = f.beat ? 'beat' : 'burst';
    if (!cur || cur.kind !== kind) { cur = { kind, start: t, end: t, beat: f.beat && f.beat.name }; runs.push(cur); }
    cur.end = t;
  }
  const bursts = runs.filter((r) => r.kind === 'burst').slice(0, -1);
  const beats = runs.filter((r) => r.kind === 'beat').slice(0, -1);
  assert.ok(bursts.length >= 5 && beats.length >= 5);
  for (const b of bursts) { const strokes = Math.round(((b.end - b.start + 20) / 1000) * MINING.speed); assert.ok(strokes >= 4 && strokes <= 8, `strokes ${strokes}`); }
  for (const b of beats) { const ms = b.end - b.start + 20; assert.ok(ms >= 1000 && ms <= 2000, `beat ${ms}`); }
  assert.ok(beats.some((b) => b.beat === 'wipe'), 'the trade\'s own beat shows up');
});

test('the same seed gives the same rhythm', () => {
  const sample = (seed) => { const a = createAnimator({ seed, trade: FISHING, state: 'working', now: 0 }); return Array.from({ length: 300 }, (_, i) => (a.frame(i * 200, 'working').beat || {}).name || '-').join(','); };
  assert.equal(sample(3), sample(3));
  assert.notEqual(sample(3), sample(4));
});

test('needs you: hand up, eyes on you, a short wave every few seconds', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'needs', now: 0 });
  let up = 0, mid = 0;
  for (let t = 0; t < 9000; t += 50) { const f = a.frame(t, 'needs'); assert.equal(f.look, 0); f.armR === 'up' ? up++ : mid++; }
  assert.ok(up > mid * 3, `mostly up: ${up} up, ${mid} mid`);
  assert.ok(mid > 0, 'but it waves');
});

test('stopped sits with arms down, eyes open, and no breathing', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'stopped', now: 0 });
  for (let t = 0; t < 6000; t += 250) {
    const f = a.frame(t, 'stopped');
    assert.equal(f.sit, 2); assert.equal(f.armR, 'down'); assert.notEqual(f.eyes, 'shut'); assert.equal(f.rise, 0);
  }
});

test('resting is still: idle and done never move the body or the tool', () => {
  for (const st of ['idle', 'done']) {
    const a = createAnimator({ seed: 1, trade: MINING, state: st, now: 0 });
    for (let t = 0; t < 10_000; t += 100) {
      const f = a.frame(t, st);
      assert.equal(f.bob, false); assert.equal(f.toolActive, false); assert.equal(f.sit, 0); assert.equal(f.rise, 0);
    }
  }
});

import { BEATS } from '../src/anim.mjs';
import { TRADES } from '../src/trades.mjs';

test('every trade has a beat of its own, and every beat it names exists', () => {
  for (const tr of TRADES) {
    assert.ok(tr.beats && tr.beats.length >= 1, `${tr.name} has a beat`);
    for (const b of tr.beats) { assert.ok(BEATS[b], `${tr.name}: ${b} exists`); assert.equal(typeof BEATS[b].pose, 'function'); }
  }
  assert.equal(new Set(TRADES.flatMap((t) => t.beats)).size, TRADES.length, 'no two trades share a beat');
});

test('a trade\'s draw survives every point of its beats', () => {
  const calls = { put() {}, line() {}, rect() {}, sprite() {}, text() {} };
  for (const tr of TRADES) for (const b of tr.beats) for (const u of [0, 0.25, 0.5, 0.75, 0.99]) {
    tr.draw(calls, { x: 10, y: 10, by: 10, floor: 20, p: 0.3, t: 1, progress: 0.5, hand: { x: 27, y: 14 }, active: !!BEATS[b].tool, beat: { name: b, u }, seed: 1 });
  }
});

// ── round 2: smoother, wider, transitions, easter eggs ──

test('a hop crouches first, lifts, then lands with a squash', () => {
  const ms = CLIPS.hop.ms, at = (u) => CLIPS.hop.pose(u);
  assert.equal(at(0.05).sit, 1, 'crouch before the jump');
  assert.equal(at(0.45).bob, true, 'in the air');
  assert.equal(at(0.8).sit, 1, 'squash on landing');
  assert.ok(ms >= 400);
});

test('needs you freezes mid-stroke, then turns and raises a hand', () => {
  assert.deepEqual(chainFor('working', 'needs'), ['freeze', 'turn', 'raise']);
  const a = createAnimator({ seed: 3, trade: MINING, state: 'working', now: 0 });
  let last; for (let t = 0; t <= 2000; t += 40) last = a.frame(t, 'working');
  const f = a.frame(2040, 'needs');
  assert.equal(f.clip, 'freeze');
  assert.equal(f.armR, last.armR, 'holds the pose it was in');
});

test('falling asleep nods off before the eyes close', () => {
  assert.deepEqual(chainFor('idle', 'asleep'), ['yawn', 'sit', 'nod', 'close']);
  const nods = new Set(); for (let u = 0; u < 1; u += 0.05) nods.add(CLIPS.nod.pose(u).sit);
  assert.ok(nods.has(2) && nods.has(3), 'the head dips and comes back up');
});

test('a new chat walks in from the left and fades in; a closed one waves and walks off', () => {
  assert.deepEqual(chainFor('new', 'working'), ['walkin', 'hop']);
  assert.deepEqual(chainFor('new', 'idle'), ['walkin']);
  assert.deepEqual(chainFor('idle', 'leaving'), ['wave', 'walkout']);
  const a = createAnimator({ seed: 1, trade: MINING, state: 'new', now: 0 });
  const f0 = a.frame(0, 'idle');
  assert.equal(f0.clip, 'walkin'); assert.ok(f0.dx < 0); assert.ok(f0.fade < 1);
  const b = createAnimator({ seed: 1, trade: MINING, state: 'idle', now: 0 });
  b.frame(0, 'idle');
  const g = b.frame(10_000, 'leaving');
  assert.equal(g.clip, 'wave');
  const gone = b.frame(20_000, 'leaving');
  assert.equal(gone.fade, 0, 'gone once it has walked off');
});

test('a resting character can be poked: it jumps, then settles back', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'idle', now: 0 });
  a.frame(0, 'idle');
  a.poke(1000);
  const f = a.frame(1050, 'idle');
  assert.equal(f.clip, 'startle'); assert.equal(f.eyes, 'wide');
  assert.equal(a.frame(5000, 'idle').settled, true);
  const s = createAnimator({ seed: 1, trade: MINING, state: 'asleep', now: 0 });
  s.frame(0, 'asleep'); s.poke(1000);
  assert.equal(s.frame(1050, 'asleep').eyes, 'wide', 'opens its eyes');
  const back = s.frame(5000, 'asleep');
  assert.equal(back.eyes, 'shut'); assert.equal(back.sit, 2);
  const w = createAnimator({ seed: 1, trade: MINING, state: 'working', now: 0 });
  w.frame(0, 'working'); w.poke(1000);
  assert.notEqual(w.frame(1050, 'working').clip, 'startle', 'a working character is busy');
});

test('work speed follows the tempo, and the rhythm never jumps when it changes', () => {
  const strokes = (tempo) => {
    const a = createAnimator({ seed: 5, trade: MINING, state: 'working', now: 0 });
    let n = 0, prev = 0;
    for (let t = 0; t < 20_000; t += 20) { const f = a.frame(t, 'working', MINING, { tempo }); if (f.beat === null && f.p < prev - 0.5) n++; if (f.beat === null) prev = f.p; }
    return n;
  };
  assert.ok(strokes(1.6) > strokes(0.6) * 1.8, 'a fast chat works faster');
  const a = createAnimator({ seed: 5, trade: MINING, state: 'working', now: 0 });
  let prev = null;
  for (let t = 0; t < 6000; t += 20) {
    const f = a.frame(t, 'working', MINING, { tempo: t < 3000 ? 0.6 : 1.8 });
    if (prev && f.beat === null && prev.beat === null) { const d = (f.p - prev.p + 1) % 1; assert.ok(d < 0.2, `p jumped by ${d.toFixed(2)} at ${t}`); }
    prev = f;
  }
});

test('rare moments: each such trade has one, and it turns up only now and then', () => {
  const GEMMY = { ...MINING, rare: ['gem'] };
  const a = createAnimator({ seed: 2, trade: GEMMY, state: 'working', now: 0 });
  const beats = []; let last = null;
  for (let t = 0; t < 1_800_000; t += 100) { const f = a.frame(t, 'working', GEMMY); if (f.beat && f.beat.name !== last) beats.push(f.beat.name); last = f.beat ? f.beat.name : null; }
  const gems = beats.filter((b) => b === 'gem').length;
  assert.ok(gems >= 1 && gems < beats.length * 0.15, `${gems} gems in ${beats.length} beats`);
  const b = createAnimator({ seed: 2, trade: GEMMY, state: 'working', now: 0 });
  b.forceRare = true;
  let seen = false; for (let t = 0; t < 20_000 && !seen; t += 100) { const f = b.frame(t, 'working', GEMMY); seen = !!(f.beat && f.beat.name === 'gem'); }
  assert.ok(seen, 'the lab can ask for one');
});

test('a tired chat (memory nearly full) slumps between strokes; a long run sweats', () => {
  const a = createAnimator({ seed: 4, trade: MINING, state: 'working', now: 0 });
  const beats = new Set(); let sweat = false;
  for (let t = 0; t < 300_000; t += 100) { const f = a.frame(t, 'working', MINING, { tired: true, longRun: true }); if (f.beat) beats.add(f.beat.name); sweat ||= !!f.sweat; }
  assert.ok(beats.has('weary')); assert.ok(sweat);
  const b = createAnimator({ seed: 4, trade: MINING, state: 'working', now: 0 });
  for (let t = 0; t < 300_000; t += 100) { const f = b.frame(t, 'working', MINING, {}); assert.ok(!f.sweat && !(f.beat && f.beat.name === 'weary')); }
});

test('a high five plays over whatever the character is doing, then lets go', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'working', now: 0 });
  a.frame(0, 'working'); a.flash('highfive', 1000);
  assert.equal(a.frame(1100, 'working').armL, 'down');
  assert.notEqual(a.frame(3000, 'working').armL, 'down');
});

test('moving() says when a character needs smooth frames', () => {
  const a = createAnimator({ seed: 1, trade: MINING, state: 'idle', now: 0 });
  a.frame(0, 'idle');
  assert.equal(a.motion(), 'still');
  a.frame(100, 'working');
  assert.equal(a.motion(), 'fast', 'a transition is playing');
  a.frame(10_000, 'working');
  assert.equal(a.motion(), 'work');
});

test('five trades have a rare moment, and each draws something of its own', () => {
  const rare = TRADES.filter((t) => t.rare && t.rare.length);
  assert.deepEqual(rare.map((t) => t.name + ':' + t.rare.join()), ['mining:gem', 'gardening:bloom', 'fishing:boot', 'cooking:boilover', 'stargazing:shooting']);
  for (const tr of rare) for (const b of tr.rare) {
    assert.ok(BEATS[b] && BEATS[b].rare, `${b} is a rare beat`);
    const plain = [], special = [];
    const rec = (arr) => ({ put: (x, y, c) => arr.push(`${x},${y},${c}`), line() {}, rect() {}, sprite() {}, text() {} });
    for (const u of [0.3, 0.5, 0.7]) {
      const g = { x: 10, y: 10, by: 10, floor: 20, p: 0.3, t: 1, progress: 0.5, hand: { x: 27, y: 14 }, active: !!BEATS[b].tool, seed: 1 };
      tr.draw(rec(plain), { ...g, beat: { name: 'look', u } });
      tr.draw(rec(special), { ...g, beat: { name: b, u } });
    }
    assert.notDeepEqual(special, plain, `${tr.name} draws its ${b}`);
  }
});

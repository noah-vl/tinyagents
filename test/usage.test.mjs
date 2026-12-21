import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BUCKET_MS } from '../src/transcript.mjs';
import { usageSeries, saveLimits, readLimits, limitsLine, statusText } from '../src/usage.mjs';

const B = (min) => Math.floor((Date.parse('2026-12-21T12:00:00Z') + min * 60_000) / BUCKET_MS);
const NOW = Date.parse('2026-12-21T12:02:00Z');

test('usageSeries sums every chat per 5 minutes, oldest first, ending with the current bucket', () => {
  const a = new Map([[B(0), 100], [B(-5), 40]]), b = new Map([[B(0), 5], [B(-60), 9]]);
  const s = usageSeries([a, b], NOW, 4);
  assert.deepEqual(s, [0, 0, 40, 105]);
  assert.equal(usageSeries([a, b], NOW, 13)[0], 9);
});

test('saveLimits keeps only the rate limit windows, and readLimits drops a window once it has reset', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-l-'));
  const now = 1_800_000_000_000, s = (ms) => Math.floor((now + ms) / 1000);
  const input = { model: { id: 'x' }, cwd: '/secret', rate_limits: { five_hour: { used_percentage: 48.2, resets_at: s(3_600_000) }, seven_day: { used_percentage: 21, resets_at: s(-1000) } } };
  saveLimits(input, dir, now);
  const raw = fs.readFileSync(path.join(dir, 'limits.json'), 'utf8');
  assert.doesNotMatch(raw, /secret|model/);
  const L = readLimits(dir, now);
  assert.equal(L.five_hour.used, 48.2);
  assert.equal(L.five_hour.resetsAt, s(3_600_000) * 1000);
  assert.equal(L.seven_day, undefined);
});

test('saveLimits ignores input without rate limits (API users), and readLimits copes with no file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-l-'));
  saveLimits({ model: {} }, dir, 1);
  assert.equal(fs.existsSync(path.join(dir, 'limits.json')), false);
  assert.equal(readLimits(dir, 1), null);
  saveLimits('not json at all', dir, 1);
  assert.equal(readLimits(dir, 1), null);
});

test('limitsLine reads as short plain text', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  const L = { five_hour: { used: 48.4, resetsAt: now + (2 * 60 + 10) * 60_000 }, seven_day: { used: 21, resetsAt: now + 3 * 86_400_000 } };
  assert.deepEqual(limitsLine(L, now).map((w) => [w.label, w.pct, w.resets]), [['5h', 48, '2h 10m'], ['week', 21, '3d']]);
  assert.equal(statusText(L, now), '5h 48% · week 21%');
  assert.equal(statusText(null, now), '');
});

test('a status line killed halfway leaves nothing that piles up, and the folder is private', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-lim-')), 'home');
  const input = JSON.stringify({ rate_limits: { five_hour: { used_percentage: 5, resets_at: 9e9 } } });
  assert.ok(saveLimits(input, dir));
  assert.equal(fs.statSync(dir).mode & 0o077, 0);
  // two half-written leftovers from killed runs share one name, and the next save clears it
  fs.writeFileSync(path.join(dir, 'limits.json.tmp'), '');
  assert.ok(saveLimits(input, dir));
  assert.deepEqual(fs.readdirSync(dir), ['limits.json']);
});

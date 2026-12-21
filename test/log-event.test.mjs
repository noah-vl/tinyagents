import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { toEvent, trimIfLarge } from '../plugin/scripts/log-event.mjs';

const SCRIPT = path.join(import.meta.dirname, '..', 'plugin', 'scripts', 'log-event.mjs');
function run(input) {
  const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-h-')), 'nested');
  const r = spawnSync(process.execPath, [SCRIPT], { input, env: { ...process.env, TINYAGENTS_HOME: home } });
  const file = path.join(home, 'events.jsonl');
  return { code: r.status, text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null, home, file };
}

test('tool input and output never reach the file, only the short label', () => {
  const { code, text } = run(JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Bash', tool_input: { command: 'rm -rf x', description: 'Clean build' }, tool_response: { stdout: 'zzz-output' }, cwd: '/x', transcript_path: '/t.jsonl' }));
  assert.equal(code, 0);
  const ev = JSON.parse(text.trim());
  assert.equal(ev.label, undefined, 'not even the short label: tinyagents does not use it');
  assert.equal(ev.cwd, undefined, 'no folder');
  assert.equal(ev.transcript_path, undefined, 'no transcript path');
  assert.equal(ev.event, 'PreToolUse');
  assert.equal(ev.session_id, 's1');
  assert.ok(!text.includes('rm -rf'));
  assert.ok(!text.includes('zzz-output'));
  assert.ok(!text.includes('tool_input'));
});

test('prompts never reach the file', () => {
  const { text } = run(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt: 'secret' }));
  assert.ok(!text.includes('secret'));
});

test('an AskUserQuestion call keeps its question', () => {
  const ev = toEvent({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Which one?' }] } }, 5);
  assert.equal(ev.question, 'Which one?');
  assert.equal(ev.t, 5);
});

test('a notification keeps its type and message', () => {
  const ev = toEvent({ hook_event_name: 'Notification', session_id: 's1', notification_type: 'permission_prompt', message: 'Claude needs your permission to use Edit' }, 1);
  assert.equal(ev.notification_type, 'permission_prompt');
  assert.equal(ev.question, 'Claude needs your permission to use Edit');
});

test('invalid input exits cleanly and writes nothing', () => {
  const { code, text } = run('not json');
  assert.equal(code, 0);
  assert.equal(text, null);
});

test('the events folder is created when missing', () => {
  const { text } = run(JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' }));
  assert.equal(JSON.parse(text.trim()).event, 'Stop');
});

test('the folder is private to you, so other accounts on the Mac cannot read the questions', () => {
  const { home } = run(JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' }));
  assert.equal(fs.statSync(home).mode & 0o777, 0o700);
});

test('an existing open folder is made private', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'av-p-'));
  fs.chmodSync(home, 0o755);
  spawnSync(process.execPath, [SCRIPT], { input: JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' }), env: { ...process.env, TINYAGENTS_HOME: home } });
  assert.equal(fs.statSync(home).mode & 0o777, 0o700);
});

test('the events file trims itself to its newest lines once it passes the cap', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-tr-')), 'events.jsonl');
  const lines = Array.from({ length: 1000 }, (_, i) => JSON.stringify({ t: i, event: 'Stop' })).join('\n') + '\n';
  fs.writeFileSync(file, lines);
  trimIfLarge(file, 50_000, 10_000);
  assert.equal(fs.readFileSync(file, 'utf8'), lines, 'under the cap: untouched');
  trimIfLarge(file, 20_000, 5_000);
  const kept = fs.readFileSync(file, 'utf8');
  assert.ok(kept.length <= 5_000 && kept.length > 4_000);
  assert.ok(kept.split('\n').filter(Boolean).every((l) => JSON.parse(l)), 'only whole lines');
  assert.match(kept, /"t":999/);
});

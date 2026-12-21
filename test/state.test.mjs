import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newHookState, applyEvent, fallbackState, viewState } from '../src/state.mjs';

const MIN = 60_000;
const apply = (events) => events.reduce((h, e, i) => applyEvent(h, { t: e.t ?? i, session_id: 's', ...e }), newHookState());

test('events map to states as in the design table', () => {
  const rows = [
    [{ event: 'UserPromptSubmit' }, 'working'],
    [{ event: 'PreToolUse', tool_name: 'Edit' }, 'working'],
    [{ event: 'PostToolUse', tool_name: 'Edit' }, 'working'],
    [{ event: 'PostToolUseFailure', tool_name: 'Edit' }, 'working'],
    [{ event: 'SubagentStart' }, 'working'],
    [{ event: 'PostCompact' }, 'working'],
    [{ event: 'PreCompact' }, 'working'],
    [{ event: 'PermissionRequest', tool_name: 'Edit' }, 'needs'],
    [{ event: 'Notification', notification_type: 'permission_prompt' }, 'needs'],
    [{ event: 'Notification', notification_type: 'elicitation_dialog' }, 'needs'],
    [{ event: 'Notification', notification_type: 'agent_needs_input' }, 'needs'],
    [{ event: 'Elicitation' }, 'needs'],
    [{ event: 'PreToolUse', tool_name: 'AskUserQuestion', question: 'Which?' }, 'needs'],
    [{ event: 'PreToolUse', tool_name: 'ExitPlanMode' }, 'needs'],
    [{ event: 'Stop' }, 'done'],
    [{ event: 'StopFailure' }, 'stopped'],
    [{ event: 'Interrupt' }, 'done'],
    [{ event: 'SessionEnd' }, 'ended'],
  ];
  for (const [e, want] of rows) assert.equal(apply([{ event: 'UserPromptSubmit' }, e]).state, want, e.event + ' ' + (e.tool_name || e.notification_type || ''));
});

test('PreCompact notes the memory tidy-up', () => {
  assert.equal(apply([{ event: 'PreCompact' }]).note, 'tidying up its memory');
  assert.equal(apply([{ event: 'PreCompact' }, { event: 'PostCompact' }]).note, '');
});

test('the your-turn reminder does not change a done chat', () => {
  assert.equal(apply([{ event: 'Stop' }, { event: 'Notification', notification_type: 'idle_prompt' }]).state, 'done');
});

test('a question is kept while the chat needs you', () => {
  assert.equal(apply([{ event: 'PreToolUse', tool_name: 'AskUserQuestion', question: 'Which?' }]).question, 'Which?');
  assert.equal(apply([{ event: 'PreToolUse', tool_name: 'AskUserQuestion', question: 'Which?' }, { event: 'PostToolUse', tool_name: 'AskUserQuestion' }]).question, '');
});

test('done turns idle after 2 minutes and asleep 10 minutes later', () => {
  const hook = apply([{ event: 'Stop', t: 0 }]);
  const at = (m) => viewState({ hook, fallback: null, lastAct: 0 }, m * MIN).state;
  assert.equal(at(1), 'done');
  assert.equal(at(3), 'idle');
  assert.equal(at(13), 'asleep');
});

test('working with nothing new for 4 minutes is quiet', () => {
  const hook = apply([{ event: 'UserPromptSubmit', t: 0 }]);
  assert.equal(viewState({ hook, fallback: null, lastAct: 0 }, 4 * MIN).state, 'quiet');
  assert.equal(viewState({ hook, fallback: null, lastAct: 3.5 * MIN }, 4 * MIN).state, 'working');
});

test('fallback: a stuck Edit needs you after 7 seconds, a long Bash does not', () => {
  const base = { kind: 'interactive', status: 'working', statusSince: 0 };
  assert.equal(fallbackState({ ...base, pendingTool: 'Edit', pendingSince: 0 }, 8000).state, 'needs');
  assert.equal(fallbackState({ ...base, pendingTool: 'Edit', pendingSince: 0 }, 5000).state, 'working');
  assert.equal(fallbackState({ ...base, pendingTool: 'Bash', pendingSince: 0 }, 60000).state, 'working');
  assert.equal(fallbackState({ ...base, pendingTool: 'AskUserQuestion', pendingSince: 0 }, 1000).state, 'needs');
});

test('fallback: idle sessions count as done, then go idle', () => {
  const fb = fallbackState({ kind: 'interactive', status: 'idle', statusSince: 0 }, 1000);
  assert.equal(fb.state, 'done');
  assert.equal(viewState({ hook: newHookState(), fallback: fb, lastAct: 0 }, 3 * MIN).state, 'idle');
});

test('fallback: a background chat blocked for 25 hours is stale, 1 hour is needs you', () => {
  const H = 3_600_000;
  assert.equal(fallbackState({ kind: 'background', blocked: true, blockedSince: H, question: 'restart?' }, 26 * H).state, 'stale');
  const fb = fallbackState({ kind: 'background', blocked: true, blockedSince: H, question: 'restart?' }, 2 * H);
  assert.equal(fb.state, 'needs');
  assert.equal(fb.question, 'restart?');
});

test('hook state wins over the fallback once events were seen', () => {
  const hook = apply([{ event: 'Stop', t: 0 }]);
  const fallback = fallbackState({ kind: 'interactive', status: 'working', statusSince: 0 }, 1000);
  assert.equal(viewState({ hook, fallback, lastAct: 0 }, 1000).state, 'done');
  assert.equal(viewState({ hook: newHookState(), fallback, lastAct: 0 }, 1000).state, 'working');
});

test('out-of-order events never leave a stuck state', () => {
  assert.equal(apply([{ event: 'PostToolUse', tool_name: 'Edit' }]).state, 'working');
  assert.equal(apply([{ event: 'PermissionRequest', tool_name: 'Edit' }, { event: 'PostToolUse', tool_name: 'Edit' }]).state, 'working');
});

test('state since only moves when the state changes', () => {
  const h = apply([{ event: 'UserPromptSubmit', t: 10 }, { event: 'PreToolUse', tool_name: 'Read', t: 20 }]);
  assert.equal(h.since, 10);
});

test('a helper\'s tool calls do not end the main chat\'s question', () => {
  const h = apply([
    { event: 'PreToolUse', tool_name: 'AskUserQuestion', question: 'Which?' },
    { event: 'PreToolUse', tool_name: 'Read', agent_id: 'h1' },
    { event: 'PostToolUse', tool_name: 'Read', agent_id: 'h1' },
  ]);
  assert.equal(h.state, 'needs');
});

test('a helper\'s tool calls do not make a done chat look busy', () => {
  assert.equal(apply([{ event: 'Stop' }, { event: 'PreToolUse', tool_name: 'Bash', agent_id: 'h1' }]).state, 'done');
});

test('a helper asking for permission still means the chat needs you', () => {
  assert.equal(apply([{ event: 'Stop' }, { event: 'PermissionRequest', tool_name: 'Edit', agent_id: 'h1' }]).state, 'needs');
});

test('a PreToolUse landing after its PermissionRequest keeps needs you', () => {
  const h = apply([{ event: 'UserPromptSubmit' }, { event: 'PermissionRequest', tool_name: 'Edit' }, { event: 'PreToolUse', tool_name: 'Edit' }]);
  assert.equal(h.state, 'needs');
  assert.equal(apply([{ event: 'PermissionRequest', tool_name: 'Edit' }, { event: 'PreToolUse', tool_name: 'Edit' }, { event: 'PostToolUse', tool_name: 'Edit' }]).state, 'working');
});

test('a blocked background chat with an unreadable job file needs you, with no start time, and is not stale', () => {
  const s = fallbackState({ kind: 'background', blocked: true, blockedSince: 0, question: '' }, Date.now());
  assert.equal(s.state, 'needs');
  assert.equal(s.since, 0);
});

test('hooks say done but Claude Code still says busy (helpers in the background): working, after a short grace', () => {
  const hook = { state: 'done', since: 0, note: '', question: '', seen: true };
  const fallback = { state: 'working', since: 0 };
  assert.equal(viewState({ hook, fallback, lastAct: 50_000 }, 60_000).state, 'working');
  assert.equal(viewState({ hook, fallback, lastAct: 0 }, 5_000).state, 'done');
  const idle = { ...hook, state: 'idle' };
  assert.equal(viewState({ hook: idle, fallback, lastAct: 50_000 }, 60_000).state, 'working');
});

test('a chat resumed after it ended starts idle, not ended', () => {
  let h = newHookState();
  h = applyEvent(h, { event: 'SessionEnd', t: 1000 });
  assert.equal(h.state, 'ended');
  h = applyEvent(h, { event: 'SessionStart', t: 5000 });
  assert.equal(h.state, 'idle');
  assert.equal(h.since, 5000);
});

test('a helper asks, you approve, its tool runs: the chat stops needing you', () => {
  let h = newHookState();
  h = applyEvent(h, { event: 'PreToolUse', tool_name: 'Agent', t: 1 });
  h = applyEvent(h, { event: 'PermissionRequest', tool_name: 'Bash', agent_id: 'a1', t: 2 });
  assert.equal(h.state, 'needs');
  h = applyEvent(h, { event: 'PostToolUse', tool_name: 'Bash', agent_id: 'a1', t: 3 });
  assert.equal(h.state, 'working');
});

test('without hooks, a slow MCP tool is not mistaken for a permission prompt', () => {
  const f = fallbackState({ kind: 'interactive', status: 'working', statusSince: 0, pendingTool: 'mcp__claude-in-chrome__navigate', pendingSince: 0 }, 60_000);
  assert.notEqual(f.state, 'needs');
});

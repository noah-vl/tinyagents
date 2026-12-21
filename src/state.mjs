// The rules that turn hook events and fallback signals into what a character shows.
export const DONE_FOR = 2 * 60_000;      // done shows this long, then idle
export const SLEEP_AFTER = 10 * 60_000;  // idle this long, then asleep
export const QUIET_AFTER = 3 * 60_000;   // working with nothing new this long is quiet
export const PERMISSION_AFTER = 7_000;   // a tool call with no result this long needs you
export const STALE_AFTER = 24 * 3_600_000;
export const BUSY_GRACE = 20_000;     // hooks say done but Claude Code says busy this long: working

// tools that are often slow on their own, so a missing result means nothing
const SLOW_TOOLS = new Set(['Agent', 'Task', 'Bash', 'WebFetch', 'WebSearch', 'Monitor', 'ScheduleWakeup', 'SendMessage']);
// tools that ask you something the moment they are called
const ASKING_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);
const NEEDS_NOTIFICATIONS = new Set(['permission_prompt', 'elicitation_dialog', 'agent_needs_input']);
// once a chat needs you, only these end it (a late PreToolUse from a slow async hook must not)
const ENDS_NEEDS = new Set(['PostToolUse', 'PostToolUseFailure', 'UserPromptSubmit', 'Stop', 'Interrupt', 'StopFailure', 'SessionEnd']);
const WORKING_EVENTS = new Set(['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'SubagentStart', 'PostCompact', 'PreCompact']);

export function newHookState() { return { state: null, since: 0, note: '', question: '', seen: false }; }

const askText = (ev) => ev.question || (ev.tool_name === 'ExitPlanMode' ? 'wants you to approve a plan' : 'waiting for you');

export function applyEvent(hook, ev) {
  let state = hook.state, note = hook.note, question = hook.question;
  const e = ev.event;
  const asks = e === 'PermissionRequest' || e === 'Elicitation'
    || (e === 'Notification' && NEEDS_NOTIFICATIONS.has(ev.notification_type))
    || (e === 'PreToolUse' && ASKING_TOOLS.has(ev.tool_name));
  // a helper's own work says nothing about the main chat, unless the helper is asking,
  // or it carries on after you answered it (its tool ran, so the chat is working again)
  if (ev.agent_id && !asks) {
    if (hook.state === 'needs' && hook.askedBy === ev.agent_id && (e === 'PostToolUse' || e === 'PostToolUseFailure')) {
      return { ...hook, state: 'working', since: ev.t, question: '', askedBy: '', seen: true };
    }
    return { ...hook, seen: true };
  }
  if (hook.state === 'needs' && !asks && !ENDS_NEEDS.has(e)) return { ...hook, seen: true };
  if (asks) {
    state = 'needs'; question = e === 'PermissionRequest' && !ev.question ? `wants to use ${ev.tool_name || 'a tool'}` : askText(ev);
  } else if (WORKING_EVENTS.has(e)) {
    state = 'working'; question = '';
    note = e === 'PreCompact' ? 'tidying up its memory' : e === 'PostCompact' ? '' : note;
  } else if (e === 'Stop' || e === 'Interrupt') { state = 'done'; question = ''; note = ''; }
  else if (e === 'StopFailure') { state = 'stopped'; question = ev.error || ''; note = ''; }
  else if (e === 'SessionEnd') state = 'ended';
  else if (e === 'SessionStart') state = !hook.state || hook.state === 'ended' ? 'idle' : hook.state;
  const askedBy = asks ? ev.agent_id || '' : state === 'needs' ? hook.askedBy || '' : '';
  return { state, since: state !== hook.state ? ev.t : hook.since, note, question, askedBy, seen: true };
}

// What the files say when no hook events have arrived for a chat.
export function fallbackState(f, now) {
  if (f.kind === 'background' && f.blocked) {
    if (!f.blockedSince) return { state: 'needs', since: 0, question: f.question || 'waiting for you' };
    return now - f.blockedSince > STALE_AFTER
      ? { state: 'stale', since: f.blockedSince + STALE_AFTER, question: f.question || '' }
      : { state: 'needs', since: f.blockedSince, question: f.question || 'waiting for you' };
  }
  if (f.status === 'working') {
    if (f.pendingTool && ASKING_TOOLS.has(f.pendingTool)) return { state: 'needs', since: f.pendingSince, question: f.pendingTool === 'ExitPlanMode' ? 'wants you to approve a plan' : 'asking you something' };
    if (f.pendingTool && !SLOW_TOOLS.has(f.pendingTool) && !f.pendingTool.startsWith('mcp__') && now - f.pendingSince > PERMISSION_AFTER) {
      return { state: 'needs', since: f.pendingSince + PERMISSION_AFTER, question: `may want permission for ${f.pendingTool}` };
    }
    return { state: 'working', since: f.statusSince };
  }
  if (f.status === 'needs') return { state: 'needs', since: f.statusSince, question: f.question || 'waiting for you' };
  return { state: 'done', since: f.statusSince };
}

// The state a character shows right now.
export function viewState({ hook, fallback, lastAct }, now) {
  const src = hook && hook.seen && hook.state ? hook : fallback || { state: 'idle', since: now };
  let { state, since } = src;
  // the turn ended but Claude Code still says busy (helpers working in the background)
  if (src === hook && (state === 'done' || state === 'idle') && fallback && fallback.state === 'working' && now - since > BUSY_GRACE) {
    state = 'working'; since = hook.since;
  }
  const extra = { question: src.question || '', note: (hook && hook.seen && hook.note) || '' };
  if (state === 'working') {
    const last = Math.max(lastAct || 0, since);
    if (now - last > QUIET_AFTER) return { state: 'quiet', since: last, ...extra };
  }
  if (state === 'done' && now - since > DONE_FOR) { state = 'idle'; since += DONE_FOR; }
  if (state === 'idle' && now - since > SLEEP_AFTER) { state = 'asleep'; since += SLEEP_AFTER; }
  return { state, since, ...extra };
}

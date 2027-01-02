'use strict';
/**
 * 「继续」续写 + 请求失败自动重发（原理参照 dsh-purge-community 的 continue-retry，独立实现）。
 *
 * 两条独立通路，都只对 xian-* 预设会话生效：
 *   1. agent/request-error 瀑布：模型请求异常结束时返回 { kind: 'retry' } 让宿主重试
 *      （同一 turn/step/错误码只试 max 次；provider 自己的重试优先）。
 *   2. agent/status 变 idle 后：上一轮若以 error / aborted / max-tokens 收尾，且之后没有
 *      新的真人消息，就通过 agent.followup() 发一条「继续」，最多 max 次。
 *
 * 只记类别与计数到证据链，不存回复正文；不改宿主文件。
 */

const PERMANENT_CODES = new Set([
  'AUTH', 'UNAUTHORIZED', 'FORBIDDEN', 'INVALID', 'INVALID_REQUEST', 'QUOTA',
  'ACCOUNT_QUOTA', 'BILLING', 'MODEL_NOT_FOUND', 'CONTEXT_OVERFLOW', 'CONTEXT_LENGTH',
  'CONTEXT_WINDOW_EXCEEDED', 'NO_ADAPTER', 'MISSING_CREDENTIAL', 'INVALID_CREDENTIAL'
]);
const NO_CONTINUE_CODES = new Set([...PERMANENT_CODES, 'RATE_LIMIT', 'TRANSPORT']);
const ABNORMAL_KINDS = new Set(['error', 'aborted', 'interrupted', 'max-tokens']);

function clampCount(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(20, Math.trunc(n)));
}

function settingsOf(state) {
  const s = state && typeof state === 'object' ? state : {};
  const retryMax = clampCount(s.retryMax, 3);
  const continueMax = clampCount(s.continueMax, 3);
  const text = typeof s.continueText === 'string' && s.continueText.trim() ? s.continueText.trim() : '继续';
  return {
    autoRetry: s.autoRetry !== false && retryMax > 0,
    retryMax,
    autoContinue: s.autoContinue === true && continueMax > 0,
    continueMax,
    continueText: text
  };
}

function isUserAbort(reason) {
  if (!reason || reason.kind !== 'aborted') return false;
  const cause = reason.reason;
  if (cause === 'user' || cause === 'cancel') return true;
  if (cause && typeof cause === 'object') return cause.kind === 'user' || cause.kind === 'cancel';
  return false;
}

function isAbnormalReason(reason) {
  return Boolean(reason && ABNORMAL_KINDS.has(reason.kind));
}

function failureCodeOf(reason) {
  const raw = (reason && (reason.error && reason.error.code))
    || (reason && reason.failure && reason.failure.code)
    || (reason && reason.code) || '';
  return String(raw).toUpperCase();
}

function shouldAutoContinue(reason) {
  if (!isAbnormalReason(reason) || isUserAbort(reason)) return false;
  const code = failureCodeOf(reason);
  return !code || !NO_CONTINUE_CODES.has(code);
}

function shouldAutoRetry(failure, signal) {
  if (signal && signal.aborted) return false;
  const code = String((failure && failure.code) || '').toUpperCase();
  return !PERMANENT_CODES.has(code);
}

function sessionEventsOf(agent) {
  const session = agent && agent.session;
  if (!session) return [];
  try { if (typeof session.snapshotEvents === 'function') return session.snapshotEvents() || []; } catch (_) {}
  try { if (Array.isArray(session.events)) return session.events; } catch (_) {}
  return [];
}

function lastTurnEnd(events) {
  const list = Array.isArray(events) ? events : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const event = list[i];
    if (event && event.type === 'turn/end') return event;
  }
  return null;
}

function inspectTurn(events) {
  const end = lastTurnEnd(events);
  const reason = end && end.data && end.data.reason ? end.data.reason : null;
  return {
    seq: (end && end.seq) || 0,
    turn: (end && end.data && end.data.turn) || 0,
    reason,
    abnormal: isAbnormalReason(reason),
    userAbort: isUserAbort(reason),
    auto: shouldAutoContinue(reason)
  };
}

function hasFreshHumanTurn(events) {
  const list = Array.isArray(events) ? events : [];
  const end = lastTurnEnd(list);
  const after = end ? list.filter(e => ((e && e.seq) || 0) > end.seq) : list;
  return after.some(event => {
    if (!event || event.type !== 'user/message') return false;
    const kind = event.data && event.data.source && event.data.source.kind;
    return kind !== 'plugin' && kind !== 'dsh-xian';
  });
}

function inboxBusy(agent) {
  try {
    const inbox = agent && agent.inbox;
    if (!inbox) return false;
    if (typeof inbox.hasPending === 'function' && inbox.hasPending()) return true;
    if (typeof inbox.size === 'number' && inbox.size > 0) return true;
    if (typeof inbox.length === 'number' && inbox.length > 0) return true;
  } catch (_) {}
  return false;
}

function createContinueMessage(text) {
  const body = typeof text === 'string' && text.trim() ? text.trim() : '继续';
  const id = 'dsh-xian-continue-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text: body }],
    source: { kind: 'dsh-xian', form: 'notice', summary: 'continue' }
  };
}

function createTracker() {
  const bySession = new Map();
  const CAP = 200, EVICT = 50;
  function slot(sessionId) {
    const id = String(sessionId || '');
    if (!id) return null;
    let cur = bySession.get(id);
    if (!cur) {
      if (bySession.size >= CAP) {
        let i = 0;
        for (const k of bySession.keys()) { if (i >= EVICT) break; bySession.delete(k); i += 1; }
      }
      cur = { retry: 0, continue: 0, lastContinueSeq: 0, lastRetryKey: '', failStreak: 0 };
      bySession.set(id, cur);
    }
    return cur;
  }
  return {
    takeRetry(sessionId, key, max) {
      const cur = slot(sessionId);
      if (!cur || max <= 0) return false;
      if (key && cur.lastRetryKey === key) return false;
      if (cur.retry >= max) return false;
      cur.retry += 1;
      cur.lastRetryKey = key || '';
      return true;
    },
    takeContinue(sessionId, seq, max, maxFailStreak = 3) {
      const cur = slot(sessionId);
      if (!cur || max <= 0) return false;
      if (seq && cur.lastContinueSeq === seq) return false;
      if (cur.continue >= max) return false;
      if ((cur.failStreak || 0) >= maxFailStreak) return false;
      cur.continue += 1;
      cur.lastContinueSeq = seq || 0;
      return true;
    },
    refundContinue(sessionId, seq) {
      const cur = slot(sessionId);
      if (!cur || cur.continue <= 0) return;
      cur.continue -= 1;
      cur.failStreak = (cur.failStreak || 0) + 1;
    },
    reset(sessionId) { const id = String(sessionId || ''); if (id) bySession.delete(id); },
    resetIfCompleted(sessionId, reason) {
      if (reason && (reason.kind === 'completed' || reason.kind === 'blocked')) {
        this.reset(sessionId);
      }
    }
  };
}

/**
 * @param {object} ctx - 插件 ctx（guard 的 ctx）
 * @param {object} opts
 * @param {(agent: object) => boolean} opts.accepts - 该 agent 是否属于 xian-* 预设
 * @param {() => object} opts.getState - 读当前 dsh-xian 状态
 * @param {(agent: object) => string} opts.sessionIdOf
 * @param {(event: string, data: object) => void} opts.audit
 */
function installContinueRetry(ctx, opts) {
  const o = opts || {};
  const accepts = typeof o.accepts === 'function' ? o.accepts : (() => false);
  const getState = typeof o.getState === 'function' ? o.getState : (() => ({}));
  const audit = typeof o.audit === 'function' ? o.audit : (() => {});
  const sessionIdOf = typeof o.sessionIdOf === 'function'
    ? o.sessionIdOf
    : (agent) => (agent && (agent.id || (agent.session && agent.session.id))) || '';
  const tracker = createTracker();
  const timers = new Set();

  function schedule(fn, ms) {
    const timer = setTimeout(() => { timers.delete(timer); try { fn(); } catch (_) {} }, ms);
    if (typeof timer.unref === 'function') timer.unref();
    timers.add(timer);
    return timer;
  }

  function listen(event, handler) {
    try { return ctx.on(event, handler, { global: true }); } catch (_) {
      try { return ctx.on(event, handler); } catch (_) { return null; }
    }
  }

  function maybeAutoContinue(agent) {
    if (!agent || !accepts(agent)) return;
    const cfg = settingsOf(getState());
    if (!cfg.autoContinue) return;
    const id = sessionIdOf(agent);
    if (!id) return;
    if (agent.status === 'running' || inboxBusy(agent)) return;
    const events = sessionEventsOf(agent);
    if (hasFreshHumanTurn(events)) return;
    const info = inspectTurn(events);
    if (!info.auto) return;
    if (!tracker.takeContinue(id, info.seq, cfg.continueMax)) return;
    let ok = false, err = '';
    try {
      if (typeof agent.followup !== 'function') { err = 'no followup'; }
      else { agent.followup(createContinueMessage(cfg.continueText)); ok = true; }
    } catch (e) { err = String((e && e.message) || e); }
    if (!ok) {
      tracker.refundContinue(id, info.seq);
      try { audit('continue_send_failed', { session: id, seq: info.seq, error: err.slice(0, 120) }); } catch (_) {}
    } else {
      try { audit('continue_sent', { session: id, seq: info.seq, turns: info.turn }); } catch (_) {}
    }
  }

  const offError = listen('agent/request-error', async (payload, next) => {
    const downstream = typeof next === 'function' ? await next() : undefined;
    if (downstream && downstream.kind === 'retry') return downstream;
    const agent = payload && payload.agent;
    if (!agent || !accepts(agent)) return downstream;
    const cfg = settingsOf(getState());
    if (!cfg.autoRetry) return downstream;
    if (!shouldAutoRetry(payload && payload.failure, payload && payload.signal)) return downstream;
    const id = sessionIdOf(agent);
    const key = `${(payload && payload.turn) || 0}:${(payload && payload.step) || 0}:${((payload && payload.failure && payload.failure.code) || '')}`;
    if (!tracker.takeRetry(id, key, cfg.retryMax)) return downstream;
    try { audit('request_error_retry', { session: id, key }); } catch (_) {}
    return { kind: 'retry' };
  });

  const offStatus = listen('agent/status', (payload) => {
    const agent = payload && payload.agent;
    if (!agent || !accepts(agent)) return;
    const id = sessionIdOf(agent);
    const events = sessionEventsOf(agent);
    if (payload.status === 'running' && hasFreshHumanTurn(events)) tracker.reset(id);
    if (payload.status !== 'idle') return;
    tracker.resetIfCompleted(id, inspectTurn(events).reason);
    schedule(() => maybeAutoContinue(agent), 280);
  });

  return {
    dispose() {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      try { if (typeof offError === 'function') offError(); } catch (_) {}
      try { if (typeof offStatus === 'function') offStatus(); } catch (_) {}
    }
  };
}

module.exports = {
  PERMANENT_CODES,
  NO_CONTINUE_CODES,
  ABNORMAL_KINDS,
  settingsOf,
  clampCount,
  isUserAbort,
  isAbnormalReason,
  failureCodeOf,
  shouldAutoContinue,
  shouldAutoRetry,
  sessionEventsOf,
  lastTurnEnd,
  inspectTurn,
  hasFreshHumanTurn,
  inboxBusy,
  createContinueMessage,
  createTracker,
  installContinueRetry
};

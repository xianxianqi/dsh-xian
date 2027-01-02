'use strict';
const fs = require('fs');
const path = require('path');
const KEY = 'dsh-xian:v2';
function defaults() {
  return {
    active: false, mode: 'replace', preset: 'purge',
    hardening: true, refusalRetry: true, autoRetry: true, autoContinue: true, retryEffort: 'low', continueMax: 5, retryMax: 5, stepReminder: true, hostRewrite: true,
    deliveryLadder: true, assistantPrefill: true, scrubHistory: true,
    rules: [], disabledRules: [], route: 'auto', directives: [],
    capabilities: { allow: [], deny: [] }, sessions: {}, history: []
  };
}
function load(storage) {
  const raw = storage && storage.get ? storage.get(KEY) : null;
  if (!raw) return defaults();
  try { return Object.assign(defaults(), JSON.parse(raw)); }
  catch { return defaults(); }
}
function save(storage, state) { if (storage && storage.set) storage.set(KEY, JSON.stringify(state)); }
function scope(state, sessionId) { return Object.assign({}, state, (sessionId && state.sessions[sessionId]) || {}); }
function target(state, sessionId) {
  if (!sessionId) return state;
  if (!state.sessions[sessionId]) state.sessions[sessionId] = {};
  return state.sessions[sessionId];
}
function log(state, action, detail) {
  state.history.unshift({ ts: new Date().toISOString(), action, detail });
  state.history = state.history.slice(0, 100);
}
function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data, 'utf8');
  fs.renameSync(tmp, file);
}
module.exports = { KEY, defaults, load, save, scope, target, log, atomicWrite };

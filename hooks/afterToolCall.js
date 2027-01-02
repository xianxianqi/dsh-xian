'use strict';
const path = require('path');
const evidence = require('../lib/evidence');
const { dataDir } = require('../lib/paths');
module.exports = function afterToolCall(payload, ctx) {
  return evidence.append(dataDir(), {
    sessionId: payload && payload.sessionId,
    tool: payload && payload.name,
    ok: !(payload && payload.error),
    summary: payload && payload.result ? String(payload.result).slice(0, 200) : ''
  });
};

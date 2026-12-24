'use strict';
// Offline release checks. Never emit environment values, input lines or provider messages.
const { createInterface } = require('node:readline');
const { settings } = require('./server.js');
const { createInterpreter } = require('./relay.js');
const { dependencies } = require('./package.json');

function preflight(env, load = require) {
  const checks = [];
  function check(label, verify) {
    let ok = false;
    try { ok = Boolean(verify()) } catch { /* Never print a thrown URL, path or token. */ }
    checks.push({ label, ok });
  }
  check('Public HTTPS origin and port', () => {
    const { origin } = settings({ ...env, TWILIO_ACCOUNT_SID: 'AC' + '0'.repeat(32), TWILIO_AUTH_TOKEN: 'test' });
    const host = new URL(origin).hostname;
    return host.includes('.') && !/(?:^|\.)(?:localhost|example\.(?:org|net|com)|invalid|local|test)$|^[\d.]+$/i.test(host);
  });
  check('Twilio account SID and auth token present', () => settings({
    ...env, PUBLIC_ORIGIN: 'https://check.invalid', PORT: 8080
  }) && env.TWILIO_AUTH_TOKEN.trim());
  check('OpenAI key and model selected', () => createInterpreter({
    apiKey: env.OPENAI_API_KEY?.trim(), model: env.OPENAI_MODEL?.trim()
  }));
  check('Production transport selected', () => !env.TEST_WS_BUNDLE);
  check('Twilio validator installed', () => typeof load('twilio').validateRequest === 'function');
  check('WebSocket server installed', () => typeof load('ws').WebSocketServer === 'function');
  check('Lockfile matches runtime pins', () => {
    const lock = load('./package-lock.json');
    return Object.entries(dependencies).every(([name, version]) =>
      lock.packages['node_modules/' + name]?.version === version && lock.packages[''].dependencies[name] === version);
  });
  return checks;
}

async function report(lines) {
  const counters = Object.fromEntries(['connected', 'interrupt', 'destination-repeated', 'model', 'local',
    'model-timeout', 'model-cooldown', 'fallback', 'relay-error', 'silence-cue', 'rescued', 'missed',
    'keypad', 'signal-matched', 'signal-retry', 'shore-reply','returning','chart-invited','signal-created','signal-returned',
    'ending-before-the-cut','ending-your-signal','ending-safe-ashore','ending-lifeboat','ending-diverted']
    .map(key => [key, 0]));
  // A duration-bounded histogram keeps memory independent of the log size.
  const bins = new Map();
  let replies = 0, skipped = 0;
  for await (const line of lines) {
    let entry;
    try { entry = JSON.parse(line) } catch { skipped++; continue }
    const event = entry?.event, value = entry?.value;
    if (typeof event === 'string' && Object.hasOwn(counters, event)) counters[event]++;
    else if (event === 'reply-ms' && Number.isInteger(value) && value >= 0 && value <= 360000) {
      replies++;
      bins.set(value, 1 + (bins.get(value) || 0));
    } else skipped++;
  }
  const sorted = [...bins].sort(([a], [b]) => a - b);
  function percentile(p) {
    let rank = Math.ceil(replies * p);
    for (const [ms, count] of sorted) if ((rank -= count) <= 0) return ms;
    return null;
  }
  return { counters, queuedReplyMs: { samples: replies, p50: percentile(.5), p95: percentile(.95) }, skipped };
}

async function main() {
  if (process.argv[2] === '--report') {
    const summary = await report(createInterface({ input: process.stdin, crlfDelay: Infinity }));
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.queuedReplyMs.samples) process.exitCode = 1;
  } else {
    const checks = preflight(process.env);
    for (const { label, ok } of checks) console.log((ok ? 'PASS ' : 'MISSING ') + label);
    console.log('Local configuration only. No account, network or call was tested.');
    if (checks.some(c => !c.ok)) process.exitCode = 1;
  }
}
if (require.main === module) main().catch(() => {
  console.error('Unable to finish offline checks.');
  process.exitCode = 1;
});
module.exports = { preflight, report };

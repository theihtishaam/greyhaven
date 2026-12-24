'use strict';
// Deterministic, private and offline. This exercises the same event handler
// as the signed Relay socket. It never makes a network request or a call.
const assert = require('node:assert/strict');
const H = require('./case.js');
const { conversation } = require('./relay.js');

async function run({answer, pattern, tapeFirst, keys, win}) {
  const out = [], metrics = [], modelInputs = [];
  const call = conversation({
    answer, pattern,
    mediaOrigin: 'https://studio.invalid',
    metric: name => metrics.push(name),
    close: () => assert.fail('Unexpected disconnect'),
    send: packet => out.push(packet),
    // This deliberately disagrees with a spoken destination. Consent and
    // named-place routing must still belong to the human caller.
    interpret: async (text, context) => {
      modelInputs.push({text, context});
      return {intent: 'send' + ((answer + 2) % 4), tone: 'urgent'};
    }
  });
  const say = voicePrompt => call.receive({type:'prompt', last:true, turnState:'end', voicePrompt});
  const key = digit => call.receive({type:'dtmf', digit});
  const latest = () => out.at(-1).token;
  try {
    await say(tapeFirst ? 'Play the tape' : 'Check the power log');
    await say('Compare them');
    const comparison = latest();
    assert.match(comparison, tapeFirst ? /Both have/ : /Both run/);
    await say('Knock back');
    assert.equal(out.at(-2).source, 'https://studio.invalid/audio/knock-' + pattern + '.wav');
    // Fail once. An unrelated DTMF key must not contribute to the rhythm.
    await key('8');
    if (keys) {
      for (const d of '111') await key(d);
    } else await say('short short short');
    assert.match(latest(), /Only static/);
    if (keys) {
      for (const d of pattern) await key(d);
    } else await say(H.rhythm(pattern));
    assert.match(latest(), /I hear you/);
    assert.equal(out.at(-2).source, 'https://studio.invalid/audio/knock-11.wav');
    await say('Compare them');
    assert.equal(latest(), comparison);
    await say(tapeFirst ? 'Check the power log' : 'Play the tape');
    await say('Send the boat to ' + H.sites[(answer + 3) % 4].name);
    await say('cancel');
    await say('confirm');
    assert.match(latest(), /destination first/);
    const goal = H.sites[win ? answer : (answer + 1) % 4].name;
    await say('Send the boat to ' + goal);
    assert.ok(latest().includes(goal));
    await call.receive({type:'interrupt', utteranceUntilInterrupt:'Send our only boat'});
    await say('yes');
    assert.match(latest(), /confirm or cancel/);
    await say('confirm');
    assert.match(latest(), win ? /tapping twice/ : /Another crew/);
    assert.ok(latest().includes(H.sites[answer].name));
    assert.deepEqual(metrics.filter(k => k === 'rescued' || k === 'missed'), [win ? 'rescued' : 'missed']);
    for (const event of ['destination-repeated', 'signal-retry', 'signal-matched'])
      assert.equal(metrics.filter(m => m === event).length, 1);
    assert.equal(modelInputs.length, 2);
    for (const {text, context} of modelInputs) {
      assert.ok(text.startsWith('Send the boat to '));
      for (const field of ['answer','pattern','accountSid','from']) assert.ok(!Object.hasOwn(context, field));
    }
    return {win, keys};
  } finally {
    call.stop();
  }
}

async function rehearse() {
  const total = {scope:'Offline simulated calls, scripted model, no provider traffic', routes:0,
    viaKeypad:0, viaTranscript:0, rescued:0, missed:0};
  const either = [false, true];
  for (const answer of [0,1,2,3])
    for (const pattern of H.patterns)
      for (const tapeFirst of either)
        for (const keys of either)
          for (const win of either) {
            await run({answer, pattern, tapeFirst, keys, win});
            total.routes++;
            total[keys ? 'viaKeypad' : 'viaTranscript']++;
            total[win ? 'rescued' : 'missed']++;
          }
  assert.equal(total.routes, 192);
  return total;
}
module.exports = {rehearse};
if (require.main === module) rehearse().then(result => console.log(JSON.stringify(result, null, 2)));

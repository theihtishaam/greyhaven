'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const H = require('./case.js');
const { createInterpreter, conversation } = require('./relay.js');
const { settings, build } = require('./server.js');
const tape = require('./tape.js');
const { preflight, report } = require('./readiness.cjs');
const { rehearse } = require('./rehearsal.cjs');

test('All 192 simulated call routes respect contact, interruption and caller consent', async () => {
  const result = await rehearse();
  assert.equal(result.viaKeypad, 96);
  assert.equal(result.viaTranscript, 96);
  assert.equal(result.rescued, 96);
  assert.equal(result.missed, 96);
});

test('Signal audio preserves every short and long beat in phone-band mono PCM', () => {
  for (const pattern of [...H.patterns, '11', '2', '111','222']) {
    const wave = Buffer.from(tape.knockWav(pattern));
    assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wave.readUInt32LE(24), 8000);
    assert.equal(wave.readUInt16LE(22), 1);
    assert.equal(wave.readUInt16LE(34), 16);
    const beats = [];
    let block = 0;
    for (let i = 44; i + 160 <= wave.length; i += 160) {
      let level = 0;
      for (let j = 0; j < 160; j += 2) level = Math.max(level, Math.abs(wave.readInt16LE(i+j)));
      assert.ok(level < 28000);
      if (level > 500) block++;
      else if (block) { beats.push(block > 22 ? '2' : '1'); block = 0 }
    }
    assert.equal(beats.join(''), pattern);
  }
  assert.throws(() => tape.knocks('one'), RangeError);
});

test('Knocking never orders a boat, leaks a station, or transfers contact across cases', () => {
  for (const pattern of H.patterns) {
    const prompts = new Set();
    for (const answer of [0,1,2,3]) {
      let s = H.step(H.fresh(answer, pattern), 'send1');
      s = H.step(s, 'echo');
      prompts.add(s.last);
      assert.equal(s.pending, null);
      s = H.step(s, 'tap' + pattern);
      assert.equal(s.contact, true);
      assert.equal(H.step(s,'confirm').outcome, null);
      assert.equal(H.candidates(s).length, 4);
      s = H.step(s,'reset');
      assert.equal(s.contact, false);
      assert.equal(s.attempts, 0);
      assert.notEqual(s.pattern, pattern);
    }
    assert.equal(prompts.size, 1);
  }
});

test('Star cancels a partial answer and a second call cannot inherit its rhythm', async () => {
  const buffers = [[], []];
  const cases = buffers.map((buffer, i) => conversation({
    send:m=>buffer.push(m), pattern:i ? '212' : '121',
    interpret:async()=>assert.fail('No model expected')
  }));
  const tap = (idx, digit) => cases[idx].receive({type:'dtmf', digit});
  for (const key of ['0','1','2']) await tap(0,key);
  await tap(1,'1');
  assert.equal(buffers[1].length, 0);
  cases[0].nudge();
  assert.match(buffers[0].at(-1).token, /zero/);
  await tap(0,'*');
  assert.match(buffers[0].at(-1).token, /line open/);
  for (const key of ['0','2','1','2']) await tap(1,key);
  assert.match(buffers[1].at(-1).token, /I hear you/);
  assert.doesNotMatch(JSON.stringify(buffers[0]), /I hear you/);
  cases.forEach(c=>c.stop());
});

test('Release preflight fails closed for fixtures, private values and mismatched runtime pins', () => {
  const env = {
    PUBLIC_ORIGIN: 'https://voice.greyhaven.app', TWILIO_ACCOUNT_SID: 'AC' + 'f'.repeat(32),
    TWILIO_AUTH_TOKEN: 'sensitive-test-value', OPENAI_API_KEY: 'sensitive-test-value', OPENAI_MODEL: 'fixture'
  };
  const { dependencies } = require('./package.json');
  const mock = {
    twilio: { validateRequest() {} }, ws: { WebSocketServer: class {} },
    './package-lock.json': { packages: { '': { dependencies }, 'node_modules/twilio': { version: dependencies.twilio },
      'node_modules/ws': { version: dependencies.ws }, 'node_modules/@twilio/voice-sdk': { version: dependencies['@twilio/voice-sdk'] } } }
  };
  const load = name => mock[name];
  assert.ok(preflight(env, load).every(c => c.ok));
  for (const PUBLIC_ORIGIN of ['https://voice.example.org', 'http://greyhaven.app', 'sensitive-test-value',
    'https://localhost', 'https://127.0.0.1', 'https://voice.greyhaven.app/secret']) {
    const checks = preflight({ ...env, PUBLIC_ORIGIN }, load);
    assert.ok(checks.some(c => !c.ok));
    assert.doesNotMatch(JSON.stringify(checks), /sensitive-test-value/);
  }
  mock['./package-lock.json'].packages['node_modules/ws'].version = '0.0.0';
  const missing = preflight({ ...env, TEST_WS_BUNDLE: 'fixture', OPENAI_API_KEY: '' }, load);
  assert.equal(missing.filter(c => !c.ok).length, 3);
});
test('Latency reports aggregate only approved events and omit private or malformed input', async () => {
  const data = await report(['not json', '{"event":"connected","caller":"sensitive-test-value"}',
    '{"event":"reply-ms","value":-1}', '{"event":"__proto__"}', '{"event":"sensitive-test-value"}',
    ...Array.from({ length: 20 }, (_, i) => JSON.stringify({ event: 'reply-ms', value: 20 - i }))]);
  assert.equal(data.counters.connected, 1);
  assert.equal(data.skipped, 4);
  assert.deepEqual(data.queuedReplyMs, { samples: 20, p50: 10, p95: 19 });
  assert.doesNotMatch(JSON.stringify(data), /sensitive-test-value|__proto__/);
  assert.deepEqual((await report([])).queuedReplyMs, { samples: 0, p50: null, p95: null });
});
test('Telephone PCM clips have the promised bell count and a valid WAV header', () => {
  for (const bells of [1, 2]) {
    const audio = Buffer.from(tape.wav(bells));
    assert.equal(audio.toString('ascii', 0, 4), 'RIFF');
    assert.equal(audio.toString('ascii', 8, 12), 'WAVE');
    assert.equal(audio.readUInt16LE(20), 1);
    assert.equal(audio.readUInt16LE(22), 1);
    assert.equal(audio.readUInt32LE(24), 8000);
    assert.equal(audio.readUInt16LE(34), 16);
    assert.equal(audio.readUInt32LE(40), audio.length - 44);
    let attacks = 0,
      lastAttack = -8000;
    for (let n = 0; n < (audio.length - 44) / 2; n++) {
      const level = Math.abs(audio.readInt16LE(44 + n * 2));
      assert.ok(level < 30000);
      if (level > 10000 && n - lastAttack > 3000) {
        attacks++;
        lastAttack = n
      }
    }
    assert.equal(attacks, bells);
  }
  assert.throws(() => tape.wav(3), RangeError);
});
test('Story callback and clue audio belong to one case', () => {
  const known = H.step(H.step(H.fresh(), 'eli'), 'eli');
  assert.match(known.last, /yellow coat/);
  const heard = H.step(known, 'tape');
  assert.equal(heard.lastCue, 2);
  assert.equal(H.step(heard, 'repeat').lastCue, 2);
  assert.equal(H.step(heard, 'log').lastCue, 0);
  const win = H.step(H.step(heard, 'send2'), 'confirm');
  assert.match(win.last, /remember the yellow coat/);
  assert.equal(H.step(win, 'reset').story, 0);
});
test('A caller can challenge a station or mention two destinations without placing an order', () => {
  assert.equal(H.parse("Don't send to Ferry Gate"), 'cancel');
  assert.equal(H.parse('Send to Salt Mill or Dry Dock?'), 'map');
  assert.match(H.step(H.step(H.fresh(3), 'log'), 'inspect2').last, /no power/);
  assert.match(H.step(H.step(H.fresh(2), 'tape'), 'inspect1').last, /bell count/);
  assert.match(H.step(H.fresh(), 'confirm').last, /destination first/);
});
for (let i = 0; i < 4; i++) {
  test('Unique solution, confirmation, replay and alternate ending: ' + H.sites[i].name, () => {
    for (const [a, b] of [
        ['log', 'tape'],
        ['tape', 'log']
      ]) {
      const fresh = H.fresh(i),
        first = H.step(fresh, a),
        both = H.step(first, b);
      assert.equal(H.candidates(fresh).length, 4);
      assert.equal(H.candidates(first).length, 2);
      assert.deepEqual(H.candidates(both), [i]);
      assert.deepEqual(H.candidates(H.step(both, 'eli')), [i]);
      assert.equal(H.step(both, 'repeat').last, both.last);
      assert.equal(H.step(both, 'confirm').outcome, null);
      const queue = H.step(both, H.parse('Send the boat to ' + H.sites[i].name + '.'));
      assert.equal(queue.pending, i);
      assert.equal(queue.outcome, null);
      assert.equal(H.step(queue, 'cancel').pending, null);
      const won = H.step(queue, 'confirm');
      assert.equal(won.outcome, 'rescued');
      assert.equal(H.step(won, 'reset').answer, (i + 1) % 4);
      const lost = H.step(H.step(both, 'send' + (i + 1) % 4), 'confirm');
      assert.equal(lost.outcome, 'missed');
      assert.equal(H.step(lost, 'hint').outcome, 'missed');
    }
  });
}
test('Recognize caller phrases and keep uncertain orders reversible', () => {
  for (const [input, action] of [
      ['Do not send to Dry Dock', 'inspect2'],
      ['Check the power log.', 'log'],
      ['New case!', 'reset'],
      ['Play the tape again', 'tape'],
      ['Who is Eli?', 'eli'],
      ['Are you sure about Ferry Gate?', 'inspect3'],
      ['No, cancel', 'cancel'],
      ['YES!', 'confirm'],
      ['Where is he?', 'hint'],
      ['Read the map', 'map']
    ]) assert.equal(H.parse(input), action, input);
});
const speak = voicePrompt => ({ type: 'prompt', voicePrompt, last: true });
test('Answering Eli opens an independent shore clue in all 96 station, rhythm, question and clue combinations', () => {
  let count = 0;
  for (const answer of [0,1,2,3]) for (const pattern of H.patterns)
    for (const question of ['west','east']) for (const clue of ['tape','log']) {
      const bank = [0,2].includes(answer) ? 'west' : 'east';
      const fresh = H.fresh(answer,pattern);
      const locked = H.step(fresh,question);
      assert.equal(locked.bank,null);
      assert.equal(locked.lastEcho,null);
      assert.deepEqual(H.candidates(locked),[0,1,2,3]);
      const online = H.step(H.step(fresh,'echo'),'tap' + pattern);
      const asked = H.step(online,question);
      assert.equal(asked.lastEcho,bank === question ? '11' : '2');
      assert.equal(asked.bank,bank);
      assert.equal(H.candidates(asked).length,2);
      assert.equal(H.step(asked,'repeat').lastEcho,asked.lastEcho);
      assert.equal(H.step(asked,'confirm').outcome,null);
      const first = H.step(asked,clue), second = H.step(H.step(online,clue),question);
      for (const s of [first,second]) {
        assert.deepEqual(H.candidates(s),[answer]);
        assert.equal(s[clue === 'log' ? 'tape' : 'log'],false);
        assert.equal(s.pending,null);
        assert.match(H.step(s,'inspect'+(answer ^ 1)).last,/Wrong shore/);
        assert.match(H.step(s,'compare'+answer+(answer ^ 1)).last,/tapped out/);
        const order = H.step(s,'send'+answer);
        assert.doesNotMatch(order.last,/haven.t checked/);
        const win = H.step(order,'confirm');
        assert.equal(win.outcome,'rescued');
        assert.ok(win.last.includes(bank+' shore'));
        assert.equal(H.step(win,'reset').bank,null);
      }
      count++;
    }
  assert.equal(count,96);
});

test('AI resolves shore paraphrases from public context without receiving the station, secret rhythm or keys', async () => {
  const log=[], out=[];
  const c=conversation({answer:2,pattern:'121',send:p=>out.push(p),interpret:async(text,ctx)=>{
    log.push({text,ctx});
    return {intent:'east',tone:'kind'};
  }});
  const key=digit=>c.receive({type:'dtmf',digit});
  await key('4');
  assert.equal(out.length,0);
  for (const k of '0121') await key(k);
  await c.receive(speak('Could he be on the side that gets the sunrise?'));
  assert.equal(log.length,1);
  assert.equal(log[0].ctx.contact,true);
  assert.equal(log[0].ctx.shoreHeard,null);
  assert.equal('answer' in log[0].ctx,false);
  assert.equal('pattern' in log[0].ctx,false);
  assert.equal(log[0].ctx.candidates.length,4);
  assert.match(out.at(-1).token,/One long tap.*west shore/);
  await c.receive(speak('Are you on the west shore?'));
  assert.match(out.at(-1).token,/Two quick taps.*west shore/);
  await c.receive(speak('West or east?'));
  assert.equal(log.length,1);
  await c.receive(speak('confirm'));
  assert.match(out.at(-1).token,/destination first/);
  c.stop();
});
test('A comparison uses only public station facts and the evidence already heard', () => {
  for (const first of ['log', 'tape']) {
    for (const i of [0, 1, 2, 3]) {
      const trial = H.step(H.fresh(i), first);
      const [a, b] = H.candidates(trial);
      const compared = H.step(trial, H.parse('How do I tell them apart?'));
      const named = H.parse('Why ' + H.sites[b].name + ' instead of ' + H.sites[a].name + '?');
      assert.equal(H.step(trial, named).last, compared.last);
      assert.match(compared.last, first === 'log' ? /Both run.*play the tape/ : /Both have.*power log/);
      assert.equal(compared.pending, null);
      assert.equal(H.candidates(compared).length, 2);
      const alternate = H.step(H.fresh(i === a ? b : a), first);
      assert.equal(H.step(alternate, named).last, compared.last);
      const both = H.step(compared, first === 'log' ? 'tape' : 'log');
      assert.ok(H.step(both, named).last.startsWith(H.sites[i].name + ' fits better.'));
    }
  }
  const solved = H.step(H.step(H.fresh(), 'tape'), 'log');
  assert.match(H.step(solved, H.parse('Salt Mill or North Light?')).last, /Neither fits.*Dry Dock/);
  assert.match(H.step(H.fresh(), H.parse('Dry Dock or North Light?')).last, /Either clue/);
});
test('Direct requests and named comparisons have no inference wait', async () => {
  let calls = 0;
  const session = mockCall(async () => { calls++; return { intent: 'send3' } });
  for (const text of ['Play the tape!', 'Compare them', 'Check the power log.', 'Dry Dock or Ferry Gate?'])
    await session.receive(speak(text));
  assert.equal(calls, 0);
  assert.match(session.messages.at(-1).token, /Dry Dock fits better/);
  assert.equal(session.metrics.filter(x => x === 'local').length, 4);
  await session.receive(speak('Maybe send the boat?'));
  assert.doesNotMatch(session.messages.at(-1).token, /confirm or cancel/);
  assert.equal(calls, 1);
  session.stop();
});
test('Early interruption repeats the destination before accepting confirmation', async () => {
  for (const heard of ['', 'Send our only boat to Dry', 'Send our only boat to Dry Dock?']) {
    const c = mockCall(async () => ({ intent: 'send2' }));
    await c.receive(speak('Send to Dry Dock'));
    await c.receive({ type: 'interrupt', utteranceUntilInterrupt: heard });
    await c.receive(speak('yes'));
    if (!heard.includes('Dry Dock')) {
      assert.match(c.messages.at(-1).token, /Dry Dock.*confirm or cancel/);
      await c.receive(speak('confirm'));
    }
    assert.match(c.messages.at(-1).token, /aboard/);
    c.stop();
  }
});
test('Repeated model errors temporarily route speech locally and retry on the same call', async () => {
  let calls = 0, clock = 0;
  const messages = [], events = [];
  const c = conversation({
    answer: 2, now: () => clock, metric: name => events.push(name), send: msg => messages.push(msg),
    interpret: async () => {
      if (++calls <= 2) throw Error('unavailable');
      return { intent: 'tape', tone: 'neutral' };
    }
  });
  for (const text of ['signal', 'log', 'Who is Eli?']) await c.receive(speak(text));
  assert.equal(calls, 2);
  assert.match(messages.at(-1).token, /fixes the harbor phones/);
  assert.ok(events.includes('model-cooldown'));
  clock = 8000;
  await c.receive(speak('The little metal things on the wire'));
  assert.match(messages.at(-1).token, /Two bells/);
  assert.equal(calls, 3);
  c.stop();
});
test('A stalled interpreter expires, even when it ignores its abort signal', async () => {
  const messages = [],
    metrics = [];
  const session = conversation({
    answer: 2,
    timeout: 10,
    interpret: () => new Promise(() => {}),
    send: x => messages.push(x),
    metric: event => metrics.push(event)
  });
  await session.receive(speak('tape'));
  assert.match(messages[0].token, /Two bells/);
  assert.ok(metrics.includes('model-timeout'));
  session.stop();
});
test('Speech start revokes a pending model turn before it can speak', async () => {
  const session = mockCall(() => new Promise(() => {}));
  const old = session.receive(speak('tape'));
  await session.receive({ type: 'prompt', turnState: 'start', last: false, voicePrompt: '' });
  await old;
  assert.deepEqual(session.messages, []);
  session.stop();
});
test('AI may resolve a paraphrase but cannot redirect a named destination', async () => {
  const session = mockCall(async () => ({ intent: 'send3', tone: 'neutral' }));
  await session.receive(speak('Send to Dry Dock.'));
  assert.match(session.messages.at(-1).token, /Dry Dock/);
  await session.receive(speak('Should we go to North Light?'));
  assert.doesNotMatch(session.messages.at(-1).token, /confirm or cancel/);
  await session.receive(speak('yes'));
  assert.match(session.messages.at(-1).token, /destination first/);
  session.stop();
});

function mockCall(interpret) {
  const messages = [],
    metrics = [];
  const c = conversation({
    interpret,
    answer: 2,
    send: x => messages.push(x),
    metric: x => metrics.push(x),
    close: () => metrics.push('closed')
  });
  return { ...c, messages, metrics };
}
test('Voice path resolves a paraphrase and keeps model from executing dispatch', async () => {
  const c = mockCall(async t => ({
    intent: t === 'Listen closely' ? 'tape' : t === 'Find our harbor crew' ?
      'send2' : 'confirm',
    tone: 'kind'
  }));
  await c.receive({ ...speak('partial'), last: false });
  assert.equal(c.messages.length, 0);
  await c.receive(speak('Listen closely'));
  assert.match(c.messages.at(-1).token, /Two bells/);
  await c.receive(speak('Find our harbor crew'));
  assert.match(c.messages.at(-1).token, /confirm/);
  await c.receive(speak('is it raining'));
  assert.doesNotMatch(c.messages.at(-1).token, /aboard/);
  await c.receive(speak('Find our harbor crew'));
  await c.receive(speak('confirm'));
  assert.match(c.messages.at(-1).token, /aboard/);
  await c.receive(speak('repeat'));
  assert.equal(c.metrics.filter(x => x === 'rescued').length, 1);
  assert.equal(c.messages.at(-1).last, true);
  c.stop();
});
test('Punctuation from speech recognition preserves explicit approval without model authority', async () => {
  assert.equal(H.parse('Yes, please.'), 'confirm');
  assert.equal(H.parse('Don’t send it to Salt Mill.'), 'cancel');
  assert.equal(H.parse('Yes, please do not.'), 'other');
  const c = mockCall(async () => ({ intent: 'send2' }));
  await c.receive(speak('Send it to Dry Dock.'));
  await c.receive(speak('Yes, please.'));
  assert.match(c.messages.at(-1).token, /aboard/);
  assert.equal(c.metrics.filter(event => event === 'model').length, 1);
  c.stop();
});
test('Interrupted or superseded reply does not leak state or arrive late', async () => {
  let unblock;
  const c = mockCall((text) => text === 'stall' ? new Promise(r => { unblock = r }) : Promise
    .resolve({ intent: 'log' }));
  const slow = c.receive(speak('stall'));
  await c.receive({ type: 'interrupt', utteranceUntilInterrupt: 'Li' });
  unblock({ intent: 'tape' });
  await slow;
  assert.equal(c.messages.length, 0);
  const old = c.receive(speak('stall'));
  await c.receive(speak('now'));
  unblock({ intent: 'tape' });
  await old;
  assert.equal(c.messages.length, 1);
  assert.match(c.messages[0].token, /play the tape/);
  c.stop();
});
test('Provider outage falls back to local grammar and enforces call budget', async () => {
  const c = mockCall(async () => { throw Error('unavailable') });
  for (let i = 0; i < 45; i++) await c.receive(speak('power log'));
  assert.equal(c.messages.length, 40);
  assert.match(c.messages[0].token, /steam/);
  assert.equal(c.metrics.at(-1), 'closed');
});
test('Structured gateway validates the response, never speaks model-supplied prose', async () => {
  const fake = (intent) => createInterpreter({
    apiKey: 'stub',
    model: 'test',
    fetchFn: async (url, opts) => {
      assert.equal(new URL(url).hostname, 'api.openai.com');
      const body = JSON.parse(opts.body);
      assert.equal(body.store, false);
      assert.equal(body.response_format.json_schema.strict, true);
      return {
        ok: true,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                intent,
                tone: 'kind'
              })
            }
          }]
        })
      };
    }
  });
  assert.equal((await fake('eli')('who', {})).intent, 'eli');
  await assert.rejects(fake('untrusted')('who', {}), /Invalid classification/);
});
test('Webhook and WebSocket use signed URLs and one-time call-bound paths with mock SDKs', async t => {
  const env = {
    PUBLIC_ORIGIN: 'https://unit.invalid',
    TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32),
    TWILIO_AUTH_TOKEN: 'stub'
  };
  const config = settings(env),
    call = 'CA' + 'b'.repeat(32);
  assert.throws(() => settings({ ...env, PUBLIC_ORIGIN: 'http://unit.invalid' }));
  class MockWSS extends EventEmitter {
    clients = new Set();
    handleUpgrade(req, socket, head, open) { open(socket) }
  }
  const validate = (token, sig, url, params) => token === 'stub' && sig === 'stub' && (url === env
    .PUBLIC_ORIGIN + '/voice' ? params.CallSid === call : url.startsWith('wss://unit.invalid/relay/'));
  const server = build({
    drama:false,
    config,
    WebSocketServer: MockWSS,
    validate,
    interpret: async () =>
      ({ intent: 'log' })
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const invoke = sig => fetch('http://127.0.0.1:' + server.address().port + '/voice', {
    method: 'POST',
    headers: { 'X-Twilio-Signature': sig },
    body: new URLSearchParams({
      CallSid: call,
      AccountSid: config
        .account
    })
  });
  assert.equal((await invoke('bad')).status, 403);
  const response = await invoke('stub');
  assert.equal(response.status, 200);
  const xml = await response.text();
  assert.match(xml, /interruptible="any" reportInputDuringAgentSpeech="any" dtmfDetection="true"/);
  const path = xml.match(/wss:\/\/unit\.invalid(\/relay\/[a-f0-9]{48})/)[1];

  function open(sig) {
    const socket = new EventEmitter();
    socket.destroy = socket.close = () => {
      socket.closed = true;
      socket.emit('close')
    };
    socket.readyState = 1;
    socket.send = x => { socket.packet = JSON.parse(x) };
    server.emit('upgrade', { url: path, headers: { 'x-twilio-signature': sig } }, socket, Buffer.alloc(0));
    return socket;
  }
  assert.equal(open('bad').closed, true);
  const ws = open('stub');
  assert.equal(open('stub').closed, true);
  ws.emit('message', JSON.stringify({ type: 'setup', accountSid: config.account, callSid: call }));
  ws.emit('message', JSON.stringify(speak('log')));
  await new Promise(r => setImmediate(r));
  assert.equal(ws.packet.type, 'text');
  assert.match(ws.packet.token, /eleven forty-seven/);
  for (let i = 1; i < 40; i++) ws.emit('message', JSON.stringify(speak('repeat')));
  assert.equal(ws.packet.type, 'text');
  ws.emit('message', JSON.stringify(speak('log')));
  assert.deepEqual(ws.packet, { type: 'end' });
  assert.equal(ws.closed, undefined);
  ws.emit('message', JSON.stringify(speak('repeat')));
  assert.deepEqual(ws.packet, { type: 'end' });
  ws.close();
});

test('All eight personal rhythms come back only on a rescue at each of the four stations',()=>{
  for(let a=0;a<4;a++)for(let n=0;n<8;n++){
    const code=n.toString(2).padStart(3,'0').replace(/[01]/g,k=>String(+k+1));
    let s=H.fresh(a);
    assert.equal(H.step(s,'signature').composing,false);
    for(const input of ['echo','tap121','tape','west',H.parse('My signal!'),'tap'+code[0],H.parse(H.rhythm(code.slice(1)))])s=H.step(s,input);
    assert.equal(s.signature,code);
    assert.equal(s.pending,null);assert.equal(s.outcome,null);
    assert.deepEqual(H.candidates(s),[a]);assert.equal(s.attempts,1);
    assert.equal(H.step(s,'confirm').outcome,null);
    const win=H.step(H.step(s,'send'+a),'confirm');
    assert.equal(win.lastEcho,code);
    assert.match(win.last,/Your signal/);
    const lose=H.step(H.step(s,'send'+(a^1)),'confirm');
    assert.equal(lose.lastEcho,null);assert.doesNotMatch(lose.last,/Your signal/);
    assert.equal(H.step(win,'reset').signature,null);
    const edited=H.step(H.step(H.step(s,'signature'),'tap2'),'cancel');
    assert.equal(edited.signature,code);assert.equal(edited.echo,null);
  }
});
test('Keypad signature never reaches the interpreter or approves a boat, and closing audio precedes speech',async()=>{
  const sent=[],seen=[],stats=[];
  const c=conversation({answer:2,pattern:'121',mediaOrigin:'https://demo.invalid',send:m=>sent.push(m),
    metric:k=>stats.push(k),interpret:async text=>{seen.push(text);return {intent:'other',tone:'neutral'};}});
  const key=digit=>c.receive({type:'dtmf',digit});
  for(const k of '01214712*7222')await key(k);
  assert.equal(stats.filter(k=>k==='signal-created').length,1);
  assert.deepEqual(seen,[]);
  await c.receive(speak('confirm'));assert.match(sent.at(-1).token,/destination first/);
  await c.receive(speak('send to Dry Dock'));
  for(const k of '7111')await key(k);
  assert.equal(stats.includes('rescued'),false);
  await c.receive(speak('confirm'));
  assert.equal(sent.at(-2).source,'https://demo.invalid/audio/knock-222.wav');
  assert.match(sent.at(-1).token,/Your signal/);
  assert.equal(stats.filter(k=>k==='signal-returned').length,1);
});

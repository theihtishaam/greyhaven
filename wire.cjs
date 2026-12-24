'use strict';
// An actual loopback HTTP + WebSocket test. No account, network provider or
// credentials required. All calls use synthetic identities and a fake model.
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHmac } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const { settings, build } = require('./server.js');
const { createInterpreter } = require('./relay.js');
const H = require('./case.js');
const config = settings({
  PUBLIC_ORIGIN: 'https://voice.test.invalid',
  TWILIO_ACCOUNT_SID: 'AC' + 'b'.repeat(32),
  TWILIO_AUTH_TOKEN: 'local-protocol-fixture'
});

function signature(url, params = {}) {
  const fields = Object.keys(params).sort().map(key => key + params[key]).join('');
  return createHmac('sha1', config.token).update(url + fields).digest('base64');
}

// Only this test harness accepts an alternative transport for offline QA.
// The production entry point always requires both ws and the official SDK.
const offline = Boolean(process.env.TEST_WS_BUNDLE);

function loadTransport() {
  if (offline) {
    const bundle = require(process.env.TEST_WS_BUNDLE);
    return {
      Client: bundle.ws,
      WebSocketServer: bundle.wsServer,
      validate: (token, sig, url, params) => token === config.token && sig === signature(url, params)
    };
  }
  const { WebSocket: Client, WebSocketServer } = require('ws');
  return { Client, WebSocketServer, validate: require('twilio').validateRequest };
}
const { Client, WebSocketServer, validate } = loadTransport();
const mode = offline ? 'bundled ws, signature fixture' : 'installed ws and Twilio SDK';

async function serve(t, { idleMs, drama=false } = {}) {
  const metrics = [],
    queries = [],
    clients = [];
  const interpret = createInterpreter({
    apiKey: 'test',
    model: 'fixture',
    fetchFn: async (url, opts) => {
      const body = JSON.parse(opts.body);
      const context = JSON.parse(body.messages[1].content);
      queries.push(context);
      const text = context.caller;
      if (text === 'slow') await wait(200, undefined, { signal: opts.signal });
      if (text === 'generator failed') return { ok: false };
      const intent = text === 'The little metal things on the wire' ? 'tape' : H.parse(text);
      return {
        ok: true,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                intent,
                tone: 'neutral'
              })
            }
          }]
        })
      };
    }
  });
  const server = build({
    drama,
    config,
    WebSocketServer,
    validate,
    interpret,
    idleMs,
    metric: (event, value) => metrics
      .push({ event, value })
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    clients.forEach(client => client.terminate());
    server.closeAllConnections();
    server.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function post(call, bad = false) {
    const params = { CallSid: call, AccountSid: config.account, From: '+15550000000' };
    const sig = bad ? 'invalid' : signature(config.origin + '/voice', params);
    return fetch(origin + '/voice', {
      method: 'POST',
      headers: { 'X-Twilio-Signature': sig },
      body: new URLSearchParams(params)
    });
  }
  async function route(call) {
    const reply = await post(call);
    assert.equal(reply.status, 200);
    const xml = await reply.text();
    if(drama){
      for(const v of ['Niamh-Neural','Joey-Neural','Brian-Neural'])assert.ok(xml.includes(v));
    }else assert.match(xml, /voice="Joanna-Neural"/);
    assert.match(xml, /turnDetection="true"/);
    assert.match(xml, /includeInPrompt="turn-state"/);
    assert.match(xml, /dtmfDetection="true"/);
    assert.match(xml, /reportInputDuringAgentSpeech="any"/);
    return new URL(xml.match(/url="(wss:[^"]+)"/)[1]).pathname;
  }
  async function connect(path, bad = false) {
    const sig = bad ? 'invalid' : signature(config.origin.replace('https:', 'wss:') + path);
    const client = new Client(origin.replace('http:', 'ws:') +
      path, { headers: { 'X-Twilio-Signature': sig } });
    clients.push(client);
    await once(client, 'open');
    const queue = [],
      listeners = [];
    client.on('message', bytes => {
      const data = JSON.parse(bytes.toString());
      if (listeners.length) listeners.shift()(data);
      else queue.push(data);
    });
    const send = data => client.send(JSON.stringify(data));
    return {
      client,
      send,
      queue,
      init: callSid => send({ type: 'setup', callSid, accountSid: config.account }),
      prompt: voicePrompt => send({ type: 'prompt', last: true, voicePrompt }),
      next: async () => queue.length ? queue.shift() : new Promise(resolve => listeners.push(resolve))
    };
  }
  return { metrics, queries, origin, post, route, connect };
}

const a = 'CA' + '1'.repeat(32),
  b = 'CA' + '2'.repeat(32);
test('Voice entry and call-bound setup via ' + mode, { timeout: 5000 }, async t => {
  const app = await serve(t);
  assert.equal((await app.post(a, true)).status, 403);
  const path = await app.route(a);
  await assert.rejects(app.connect(path, true));
  const first = await app.connect(path);
  await assert.rejects(app.connect(path));
  first.init(b);
  await once(first.client, 'close');
  assert.equal(app.queries.length, 0);
  const invalid = await app.connect(await app.route(b));
  invalid.client.send('{');
  await once(invalid.client, 'close');
  assert.deepEqual(app.metrics, []);
  for (const route of ['/.env', '/audio/bell-3.wav', '/voice', '/server.js']) {
    assert.equal((await fetch(app.origin + route)).status, 404);
  }
});

test('Two simultaneous calls, bell media, interrupted model, dispatch and replay via ' + mode, { timeout: 5000 },
  async t => {
    const app = await serve(t);
    const [left, right] = await Promise.all([a, b].map(async call => {
      const peer = await app.connect(await app.route(call));
      peer.init(call);
      return peer;
    }));
    left.send({ type: 'prompt', voicePrompt: 'Bogus fragment', last: false });
    left.prompt('slow');
    left.send({ type: 'interrupt', utteranceUntilInterrupt: 'Nora here.' });
    left.prompt('The little metal things on the wire');
    const media = await left.next(),
      tape = await left.next();
    assert.equal(media.type, 'play');
    assert.equal(media.loop, 1);
    assert.equal(media.interruptible, true);
    assert.equal(media.preemptible, false);
    const bells = /Two bells/.test(tape.token) ? 2 : 1;
    assert.equal(media.source, config.origin + '/audio/bell-' + bells + '.wav');
    const clip = await fetch(app.origin + new URL(media.source).pathname);
    assert.equal(clip.headers.get('content-type'), 'audio/wav');
    assert.equal(Buffer.from(await clip.arrayBuffer()).toString('ascii', 0, 4), 'RIFF');
    assert.equal(app.queries.at(-1).heard, 'Nora here.');
    assert.equal(app.queries.some(q => q.caller === 'Bogus fragment'), false);
    assert.equal(app.queries.some(q => 'answer' in q || 'From' in q), false);
    const beforeCompare = app.queries.length;
    left.prompt('Compare them.');
    assert.match((await left.next()).token, /Both have .*bell.*power log/);
    assert.equal(app.queries.length, beforeCompare);
    right.prompt('generator failed');
    assert.match((await right.next()).token, /play the tape/);
    assert.equal(app.queries.at(-1).tapeChecked, false);
    left.prompt('power log');
    const log = await left.next();
    const power = /steam lines at/.test(log.token) ? 'steam' : 'battery';
    const target = H.sites.find(s => s.power === power && s.bell === bells).name;
    left.prompt('send the boat to ' + target);
    assert.match((await left.next()).token, /confirm or cancel/);
    left.prompt('cancel');
    assert.match((await left.next()).token, /Holding/);
    left.prompt('send to ' + target);
    await left.next();
    left.send({ type: 'interrupt', utteranceUntilInterrupt: 'Send our only' });
    left.prompt('yes');
    assert.match((await left.next()).token, /confirm or cancel/);
    left.prompt('confirm');
    assert.match((await left.next()).token, /aboard/);
    left.prompt('new case');
    assert.equal((await left.next()).token, H.intro);
    await wait(230);
    assert.equal(left.queue.length, 0);
    assert.equal(app.metrics.filter(m => m.event === 'connected').length, 2);
    assert.ok(app.metrics.some(m => m.event === 'fallback'));
    assert.ok(app.metrics.some(m => m.event === 'interrupt'));
    assert.ok(app.metrics.some(m => m.event === 'model'));
    assert.ok(app.metrics.some(m => m.event === 'reply-ms' && m.value >= 0));
    assert.doesNotMatch(JSON.stringify(app.metrics), /1555|metal|CA111/);
  });

test('Keypad and speech share a signal over a real socket via ' + mode, {timeout: 9000}, async t => {
  const app = await serve(t);
  const caller = await app.connect(await app.route(a));
  caller.init(a);
  const key = digit => caller.send({ type: 'dtmf', digit });
  caller.prompt('slow');
  key('0');
  const cue = await caller.next();
  assert.equal(cue.type, 'play');
  assert.equal(cue.preemptible, false);
  const path = new URL(cue.source).pathname;
  const pattern = /^\/audio\/knock-([12]{3})\.wav$/.exec(path)[1];
  assert.ok(H.patterns.includes(pattern));
  assert.ok((await caller.next()).token.includes(H.rhythm(pattern)));
  const clips = ['bell-1','bell-2', ...H.patterns.map(code => 'knock-' + code), 'knock-11','knock-2','knock-111','knock-222'];
  for (const clipName of clips) for (const method of ['HEAD', 'GET']) {
    const clip = await fetch(app.origin + '/audio/' + clipName + '.wav', {method});
    assert.equal(clip.status, 200);
    assert.equal(clip.headers.get('content-type'), 'audio/wav');
    assert.ok(Number(clip.headers.get('content-length')) > 1000);
    assert.equal((await clip.arrayBuffer()).byteLength, method === 'GET' ? Number(clip.headers.get('content-length')) : 0);
  }
  assert.equal((await fetch(app.origin + '/audio/knock-1111.wav')).status, 404);
  key(pattern[0]);
  key('9'); // unrelated digit does not count as a beat
  key('#'); // clears partial answer and replays the cue
  assert.equal((await caller.next()).source, cue.source);
  assert.match((await caller.next()).token, /childhood code/);
  key('1'); key('1'); key('1');
  assert.equal((await caller.next()).source, cue.source);
  assert.match((await caller.next()).token, /Only static/);
  key(pattern[0]);
  caller.prompt(H.rhythm(pattern.slice(1)));
  assert.equal((await caller.next()).source, config.origin + '/audio/knock-11.wav');
  assert.match((await caller.next()).token, /I hear you/);
  key('4');
  const west = await caller.next();
  const report = (await caller.next()).token;
  assert.match(report,/shore/);
  const side = report.includes('west shore') ? 'west' : 'east';
  assert.equal(west.source,config.origin + '/audio/knock-' + (side === 'west' ? '11' : '2') + '.wav');
  caller.prompt('Is Eli on the east bank?');
  const east = await caller.next();
  assert.equal(east.source,config.origin + '/audio/knock-' + (side === 'east' ? '11' : '2') + '.wav');
  assert.ok((await caller.next()).token.includes(side+' shore'));
  assert.equal(app.metrics.filter(m=>m.event==='shore-reply').length,2);
  key('7');
  assert.match((await caller.next()).token,/three knocks/);
  key('2');key('#');
  assert.match((await caller.next()).token,/three knocks/);
  key('1');key('1');key('1');
  assert.match((await caller.next()).token,/He has your signal/);
  assert.equal(app.metrics.filter(m=>m.event==='signal-created').length,1);
  caller.prompt('confirm');
  assert.match((await caller.next()).token, /destination first/);
  await wait(220);
  assert.equal(caller.queue.length, 0);
  assert.deepEqual(app.queries.map(x => x.caller), ['slow']);
  assert.equal(app.metrics.filter(x => x.event === 'signal-matched').length, 1);
  assert.equal(app.metrics.filter(x => x.event === 'signal-retry').length, 1);
});

test('One contextual reminder per quiet spell via ' + mode, { timeout: 5000 }, async t => {
  const app = await serve(t, { idleMs: 50 });
  const caller = await app.connect(await app.route(a));
  caller.init(a);
  assert.match((await caller.next()).token, /play tape/);
  await wait(115);
  assert.equal(caller.queue.length, 0);
  caller.prompt('Send to Ferry Gate');
  await caller.next();
  assert.match((await caller.next()).token, /holding the boat for Ferry Gate/);
  caller.prompt('cancel');
  assert.match((await caller.next()).token, /Holding/);
});

test('New episode from gateway to paired chart, live-style interruption and opt-in return via '+mode,{timeout:12000},async t=>{
  const app=await serve(t,{drama:true});
  const caller=await app.connect(await app.route(a));caller.init(a);
  const post=(path,key,origin=config.origin)=>fetch(app.origin+'/bridge/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key})});
  const digits=msg=>msg.token.replace(/\D/g,'');
  const keypad=(c,pattern)=>{for(const digit of pattern)c.send({type:'dtmf',digit})};
  const receive=async (type,lang)=>{
    const x=await caller.next();assert.equal(x.type,type);
    if(lang)assert.equal(x.lang,lang);return x;
  };
  caller.prompt('play his voice');await receive('text','en-US');
  caller.prompt('The little metal things on the wire');
  const bells=(await receive('play')).source.match(/bell-([12])/)[1];await receive('text','en-IE');
  caller.prompt('knock back');
  const rhythm=(await receive('play')).source.match(/knock-([12]{3})/)[1];await receive('text','en-IE');
  keypad(caller,rhythm);await receive('play');await receive('text','en-IE');
  caller.prompt('west');await receive('play');await receive('text','en-IE');
  caller.prompt('show chart');const pin=digits(await receive('text'));
  assert.equal(pin.length,8);assert.equal((await post('join',pin,'https://elsewhere.invalid')).status,403);
  const {key}=await (await post('join',pin)).json();assert.equal(key.length,48);
  assert.equal((await post('join',pin)).status,404);
  const chart=async()=>await (await post('chart',key)).json();
  const v=await chart();assert.equal(v.bells,Number(bells));assert.ok(v.contact);
  assert.ok(!('last' in v)&&!('signature' in v)&&!('callSid' in v));
  const site=H.sites[(Number(bells)-1)*2+Number(v.bank==='east')];
  caller.prompt('my signal');await receive('text');keypad(caller,'212');await receive('text');
  caller.prompt('send to '+site.name);await receive('text','en-GB');
  caller.prompt(H.stamp(site)+' and '+v.bank+' shore');await receive('text','en-GB');
  assert.equal((await chart()).stage,'ready');
  caller.prompt('confirm');assert.match((await receive('text','en-GB')).token,/shears/);
  caller.send({type:'interrupt',utteranceUntilInterrupt:'Reed here'});
  caller.prompt('stop');assert.match((await receive('play')).source,/knock-212/);
  assert.match((await receive('text','en-GB')).token,/mid-cut/);
  caller.prompt('pull him up');await receive('play');await receive('text','en-US');
  assert.equal((await chart()).ending,'before-the-cut');
  caller.prompt('save signal');const code=digits(await receive('text'));
  assert.equal(code.length,8);
  const second=await app.connect(await app.route(b));second.init(b);
  second.prompt('restore signal');await second.next();keypad(second,code);
  assert.match((await second.next()).source,/knock-212/);
  assert.match((await second.next()).token,/know those knocks/);
  second.prompt('restore signal');await second.next();keypad(second,code);
  assert.match((await second.next()).token,/retry/);
  caller.client.terminate();await once(caller.client,'close');await wait(35);
  assert.equal((await post('chart',key)).status,404);
  assert.equal(app.queries.length,1);
});

test('Real browser follows a loopback call, cannot see the transcript and returns to its own case on hangup',
 {timeout:30000,skip:!process.env.GREYHAVEN_SCREEN},async t=>{
 const {chromium}=require('playwright');
 const app=await serve(t,{drama:true});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 t.after(()=>browser.close());
 const p=await browser.newPage(), errors=[],external=[];
 p.on('pageerror',err=>errors.push(err.message));
 await p.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin!==config.origin){external.push(u.origin);return route.abort()}
   const headers={};if(r.method()==='POST'){headers.origin=r.headers().origin;headers['Content-Type']=r.headers()['content-type']}
   const response=await fetch(app.origin+u.pathname,{method:r.method(),headers,body:r.postData()||undefined});
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 p.setDefaultTimeout(5500);await p.goto(config.origin);
 await p.locator('[data-command="play his voice"]').click();
 const caller=await app.connect(await app.route(a));caller.init(a);caller.prompt('show chart');
 const code=(await caller.next()).token.replace(/\D/g,'');
 await p.locator('#pair').click();await p.getByLabel('Chart code').fill(code);
 await p.getByText('Connect chart',{exact:true}).click();await p.getByText('Live phone chart').waitFor();
 assert.equal(await p.locator('#radio').isVisible(),false);assert.equal(await p.locator('.site').first().isDisabled(),true);
 caller.prompt('play tape');await caller.next();const line=(await caller.next()).token;
 await p.locator('#bells.found').waitFor();
 assert.equal(await p.locator('#bells').textContent(),line.includes('Two bells')?'Two bells':'One bell');
 assert.equal((await p.locator('body').innerText()).includes(line),false);
 caller.client.terminate();await p.getByText('The chart connection ended.').waitFor();
 assert.equal(await p.locator('#speaker').textContent(),'Eli Vale');
 assert.equal(await p.locator('#radio').isVisible(),true);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
});

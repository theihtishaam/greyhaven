'use strict';
const { createServer } = require('node:http');
const {setupBrowserVoice}=require('./browser-voice.cjs');
const { operator, bridge } = require('./operator.js');
const S = require('./story.js');
const publicFiles=new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],
 ['/coast.css',['coast.css','text/css; charset=utf-8']],...['story.js','console.js','nora.js','case.js','tape.js','map.js','ui.js'].map(f=>['/'+f,[f,'text/javascript; charset=utf-8']]),
 ['/classic.html',['classic.html','text/html; charset=utf-8']],['/style.css',['style.css','text/css; charset=utf-8']]]);
const { randomBytes } = require('node:crypto');
const { conversation, createInterpreter } = require('./relay.js');
const { intro, patterns } = require('./case.js');
const { wav, knockWav } = require('./tape.js');
const GREETING = 'This game uses AI to understand you. Please skip personal details. ' + intro;
const clips = new Map([1, 2].map(n => ['/audio/bell-' + n + '.wav', Buffer.from(wav(n))]));
for (const pattern of [...patterns, '111', '222', '11', '2']) {
  clips.set('/audio/knock-' + pattern + '.wav', Buffer.from(knockWav(pattern)));
}

function twiml(ws,drama) {
  const escapeAttr = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  if(drama){
    const hello="An AI radio mystery. Please skip personal details. "+S.greeting;
    return '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay url="'+escapeAttr(ws)+'" welcomeGreeting="'+escapeAttr(hello)+'" '+
     'transcriptionLanguage="en-US" ttsLanguage="en-IE" ttsProvider="Amazon" voice="Niamh-Neural" dtmfDetection="true" interruptible="any" reportInputDuringAgentSpeech="any" interruptSensitivity="medium" turnDetection="true" partialPrompts="true" includeInPrompt="turn-state" partialPromptOnHangup="false" '+
     'hints="Greyhaven, Eli, Nora, Reed, Dry Dock, North Light, Salt Mill, Ferry Gate, knock back, stop the engine, show chart, pull him up, my signal, short, long">'+
     '<Language code="en-GB" ttsProvider="Amazon" voice="Brian-Neural"/><Language code="en-US" ttsProvider="Amazon" voice="Joey-Neural"/></ConversationRelay></Connect><Hangup/></Response>';
  }
  return '<?xml version="1.0" encoding="UTF-8"?><Response><Connect>' +
    '<ConversationRelay url="' + escapeAttr(ws) + '" welcomeGreeting="' + escapeAttr(GREETING) + '" ' +
    'language="en-US" ttsProvider="Amazon" voice="Joanna-Neural" ' +
    'interruptible="any" reportInputDuringAgentSpeech="any" dtmfDetection="true" interruptSensitivity="medium" ' +
    'turnDetection="true" partialPrompts="true" includeInPrompt="turn-state" partialPromptOnHangup="false" ' +
    'hints="Eli, Greyhaven, North Light, Salt Mill, Dry Dock, Ferry Gate, knock back, my signal, short, long, west shore, east shore" />' +
    '</Connect><Hangup/></Response>';
}

function settings(env) {
  if (!URL.canParse(env.PUBLIC_ORIGIN)) throw Error('Invalid PUBLIC_ORIGIN.');
  const origin = new URL(env.PUBLIC_ORIGIN);
  if (origin.protocol !== 'https:' || origin.origin !== env.PUBLIC_ORIGIN || origin.port || origin.username ||
    origin.password) throw Error('Use a public HTTPS origin without a port, path or trailing slash.');
  if (!/^AC[0-9a-f]{32}$/i.test(env.TWILIO_ACCOUNT_SID) || !env.TWILIO_AUTH_TOKEN) throw Error(
    'Missing Twilio account SID or auth token.');
  const port = Number(env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT');
  return { port, account: env.TWILIO_ACCOUNT_SID, token: env.TWILIO_AUTH_TOKEN, origin: origin.origin };
}

function build({ config, validate, WebSocketServer, interpret, metric = () => {}, idleMs = 26000, drama=true, browserVoice=null }) {
  const hub=bridge();
  const pending = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false });

  function signed(req, url, params) {
    const sig = req.headers['x-twilio-signature'];
    if (typeof sig !== 'string' || !sig.length) return false;
    try { return validate(config.token, sig, url, params) } catch { return false }
  }
  const server = createServer({ requestTimeout: 12000, headersTimeout: 8000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const fail = code => res.writeHead(code).end();
    // Liveness only. It makes no API requests and returns no account or call status.
    if ((req.method === 'GET' || req.method === 'HEAD') && req.url === '/healthz')
      return res.writeHead(204).end();
    if ((req.method === 'GET' || req.method === 'HEAD') && clips.has(req.url)) {
      const audio = clips.get(req.url);
      return res.writeHead(200, {
        'Content-Type': 'audio/wav',
        'Content-Length': audio.length,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      }).end(req.method === 'HEAD' ? undefined : audio);
    }
    if(drama&&req.url==='/browser/status'&&req.method==='GET'){
      return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({enabled:!!browserVoice}));
    }
    if(drama&&browserVoice&&req.method==='GET'&&req.url==='/voice-sdk.js')
      return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','X-Content-Type-Options':'nosniff'}).end(browserVoice.sdk);
    if(drama&&req.url==='/browser/token'&&req.method==='POST'){
      if(!browserVoice)return fail(503);
      if(req.headers.origin!==config.origin||req.headers['content-type']!=='application/json')return fail(403);
      try{
        let body='';
        for await(const part of req){body+=part;if(body.length>32)return fail(413)}
        if(body.trim()!=='{}')return fail(400);
        const token=browserVoice.grant();
        if(!token)return fail(429);
        return res.writeHead(200,{'Content-Type':'application/json','X-Content-Type-Options':'nosniff'}).end(JSON.stringify({token}));
      }catch{return fail(503)}
    }
    if(drama&&req.method==='GET'&&publicFiles.has(req.url)){
      const [file,mime]=publicFiles.get(req.url);
      let content=require('node:fs').readFileSync(require('node:path').join(__dirname,file));
      const live=browserVoice&&file==='index.html';
      const policy=live?"connect-src 'self' https://eventgw.twilio.com https://media.twiliocdn.com https://sdk.twilio.com wss://voice-js.roaming.twilio.com; media-src 'self' blob: mediastream: https://media.twiliocdn.com https://sdk.twilio.com":"connect-src 'self'";
      if(live)content=content.toString('utf8').replace("connect-src 'self'",policy);
      res.writeHead(200,{'Content-Type':mime,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'microphone=(self), camera=()','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'; base-uri 'none'; "+policy});
      return res.end(content);
    }
    if(drama&&req.method==='POST'&&['/bridge/join','/bridge/chart'].includes(req.url)){
      if(req.headers.origin!==config.origin||req.headers['content-type']!=='application/json')return fail(403);
      try{
        let text='';
        for await(const part of req){text+=part;if(text.length>150)return fail(413)}
        const {key}=JSON.parse(text);
        if(typeof key!=='string')return fail(400);
        const pairing=req.url==='/bridge/join';
        if(!(pairing?/^\d{8}$/:/^[a-f0-9]{48}$/).test(key))return fail(400);
        const value=pairing?hub.join(key):hub.read(key);
        if(!value)return fail(404);
        return res.writeHead(200,{'Content-Type':'application/json','X-Content-Type-Options':'nosniff'}).end(JSON.stringify(pairing?{key:value}:value));
      }catch{return fail(400)}
    }
    const browserCall=drama&&browserVoice&&req.url==='/browser/voice';
    if ((!browserCall&&req.url !== '/voice') || req.method !== 'POST') return fail(404);
    if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) return fail(415);
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) { body += chunk; if (body.length > 32768) return fail(413) }
      const form = new URLSearchParams(body),
        params = Object.fromEntries(form);
      if (form.size !== Object.keys(params).length || params.AccountSid !== config.account) return fail(403);
      if (!/^CA[0-9a-f]{32}$/i.test(params.CallSid)) return fail(403);
      if (!signed(req, config.origin + req.url, params)) return fail(403);
      if (browserCall ? !browserVoice.claim(params.From) : /^client:/i.test(params.From||''))return fail(403);
      for (const [id, item] of pending)
        if (item.exp < Date.now()) pending.delete(id);
      if (pending.size >= 64 || sockets.clients.size >= 12) return fail(503);
      const id = randomBytes(24).toString('hex');
      pending.set(id, { call: params.CallSid, exp: Date.now() + 45000 });
      const ws = config.origin.replace('https:', 'wss:') + '/relay/' + id;
      const xml = twiml(ws,drama);
      res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' }).end(xml);
    } catch { if (!res.headersSent) fail(400) }
  });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const id = /^\/relay\/([0-9a-f]{48})$/.exec(req.url)?.[1],
      item = pending.get(id);
    if (!item || item.exp < Date.now() || sockets.clients.size >= 12) return socket.destroy();
    const https = config.origin + req.url,
      wss = https.replace('https:', 'wss:');
    if (!signed(req, wss, {}) && !signed(req, https, {})) return socket.destroy();
    pending.delete(id);
    sockets.handleUpgrade(req, socket, head, ws => {
      sockets.emit('connection', ws, req, item.call);
    });
  });
  sockets.on('connection', (ws, req, call) => {
    let setup = false,
      ending = false,
      shutdown, idle;
    const quit = () => {
      ending = true;
      session.stop();
      ws.close(1000)
    };
    // One reminder per stretch of silence. Don't loop cues into an empty line.
    function rearm() {
      clearTimeout(idle);
      idle = setTimeout(() => { if (!ending && ws.readyState === 1) session.nudge() }, idleMs);
    }
    // A planned exit hands control back to the <Hangup/> following <Connect>.
    // A short fallback also releases the socket if the peer never responds.
    function finish() {
      if (ending) return;
      ending = true;
      session.stop();
      if (!setup || ws.readyState !== 1) return quit();
      shutdown = setTimeout(quit, 2500);
      try { ws.send(JSON.stringify({ type: 'end' })) } catch { quit() }
    }
    const session = (drama?operator:conversation)({
      hub,
      interpret,
      metric,
      mediaOrigin: config.origin,
      send: obj => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)) },
      close: finish
    });
    const startup = setTimeout(() => { if (!setup) quit() }, 8000);
    const duration = setTimeout(finish, 6 * 60 * 1000);
    const clean = () => {
      ending = true;
      session.stop();
      clearTimeout(startup);
      clearTimeout(duration);
      clearTimeout(shutdown);
      clearTimeout(idle)
    };
    ws.on('close', clean);
    ws.on('error', () => {
      clean();
      ws.terminate()
    });
    ws.on('message', (bytes, binary) => {
      if (ending) return;
      if (binary) return quit();
      try {
        const msg = JSON.parse(bytes.toString());
        if (!setup) {
          if (msg.type !== 'setup' || msg.accountSid !== config.account || msg.callSid !== call)
            return quit();
          setup = true;
          clearTimeout(startup);
          metric('connected');
          rearm();
          return;
        }
        if (msg.type === 'setup') return quit();
        if (['prompt', 'interrupt', 'dtmf'].includes(msg.type)) rearm();
        session.receive(msg).catch(quit);
      } catch { quit() }
    });
  });
  server.once('close',()=>hub.dispose());
  return server;
}
function launch() {
  if (process.env.TEST_WS_BUNDLE) throw Error('Disable test mode before starting the voice server.');
  const config = settings(process.env);
  const interpret = createInterpreter({ apiKey: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL });
  const { WebSocketServer } = require('ws'), twilio = require('twilio');
  const metric = (event, value) => console.log(JSON.stringify({ event, value }));
  const browserVoice=setupBrowserVoice(process.env,config,twilio);
  return build({ config, validate: twilio.validateRequest, WebSocketServer, interpret, metric, browserVoice }).listen(config.port,
    '127.0.0.1', () => console.log('Greyhaven HTTP listener ready'));
}
if (require.main === module) launch();
module.exports = { settings, build, launch };

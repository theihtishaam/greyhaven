'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter,once}=require('node:events');
const {setupBrowserVoice,browserLine}=require('./browser-voice.cjs');
const {build}=require('./server.js');
const config={origin:'https://voice.example.org',account:'AC'+'a'.repeat(32),token:'fixture'};
const env={ENABLE_BROWSER_CALLS:'1',TWILIO_API_KEY_SID:'SK'+'a'.repeat(32),TWILIO_API_KEY_SECRET:'test-only',TWILIO_TWIML_APP_SID:'AP'+'b'.repeat(32)};
async function serve(t,browserVoice){
 class TestSockets extends EventEmitter {clients=new Set()}
 const server=build({config,browserVoice,WebSocketServer:TestSockets,validate:(_,sig,url)=>sig==='test'&&url===config.origin+'/browser/voice'});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port;
 const post=(path,body='{}',origin=config.origin)=>fetch(base+path,{method:'POST',headers:{origin,'content-type':'application/json'},body});
 return {post,base}
}
test('No live flag, no browser tokens, credentials or voice SDK',async t=>{
 assert.equal(setupBrowserVoice({},config),null);
 assert.throws(()=>setupBrowserVoice({ENABLE_BROWSER_CALLS:'1'},config),/dedicated/);
 const {base,post}=await serve(t,null);
 assert.deepEqual(await (await fetch(base+'/browser/status')).json(),{enabled:false});
 assert.equal((await post('/browser/token')).status,503);
 assert.equal((await fetch(base+'/voice-sdk.js')).status,404);
 assert.equal((await post('/browser/voice')).status,404);
});
test('Only a signed request can use an issued browser identity, and only once',async t=>{
 const {base,post}=await serve(t,browserLine(Buffer.from('fixture'),id=>id));
 assert.equal((await post('/browser/token','{}','https://wrong.example')).status,403);
 assert.equal((await post('/browser/token','{"To":"wrong"}')).status,400);
 assert.equal((await post('/browser/token','x'.repeat(35))).status,413);
 const r=await post('/browser/token');assert.equal(r.headers.get('cache-control'),'no-store');
 const {token}=await r.json();assert.match(token,/^radio_[a-f0-9]{32}$/);
 const dial=(from,sig)=>fetch(base+'/browser/voice',{method:'POST',headers:{'x-twilio-signature':sig},
  body:new URLSearchParams({From:from,AccountSid:config.account,CallSid:'CA'+'c'.repeat(32),To:'ignored'})});
 const id='client:'+token;
 assert.equal((await dial(id,'invalid')).status,403);
 assert.equal((await dial('client:wrong','test')).status,403);
 const resp=await dial(id,'test');assert.equal(resp.status,200);
 const xml=await resp.text();assert.match(xml,/<ConversationRelay /);assert.doesNotMatch(xml,/<Dial|ignored/);
 assert.equal((await dial(id,'test')).status,403);
 const page=await fetch(base+'/');assert.match(page.headers.get('content-security-policy'),/voice-js.roaming.twilio.com/);
 assert.match(await page.text(),/voice-js.roaming.twilio.com/);
});
test('Browser grants expire and stay within minute and hourly limits',()=>{
 let at=0;const line=browserLine(null,id=>id,()=>at);
 const expired=line.grant();line.grant();line.grant();assert.equal(line.grant(),null);
 at=90001;assert.equal(line.claim('client:'+expired),false);
 for(let n=0;n<17;n++){assert.ok(line.grant());at+=60001}
 assert.equal(line.grant(),null);
 at+=3600001;assert.ok(line.grant());
});
if(!process.env.TEST_WS_BUNDLE&&require('node:fs').existsSync(__dirname+'/node_modules/@twilio/voice-sdk')){
 test('Installed SDK issues a short outgoing-only grant for the dedicated TwiML app',()=>{
   const line=setupBrowserVoice(env,config,require('twilio'));assert.ok(line.sdk.length>50000);
   const p=JSON.parse(Buffer.from(line.grant().split('.')[1],'base64url').toString());
   assert.equal(p.grants.voice.outgoing.application_sid,env.TWILIO_TWIML_APP_SID);
   assert.ok(!p.grants.voice.incoming?.allow);assert.ok(p.exp-p.iat<=90);
   assert.ok(line.claim('client:'+p.grants.identity));
 })
}

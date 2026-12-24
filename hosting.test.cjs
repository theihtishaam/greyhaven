'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { EventEmitter, once } = require('node:events');
const { build, settings } = require('./server.js');

test('The hosted entry point starts exactly one listener when loaded as a module', t => {
  const lib = require('./server.js');
  const fake = {};
  const stub = t.mock.method(lib, 'launch', () => fake);
  const path = require.resolve('./app.cjs');
  t.after(() => {delete require.cache[path]});
  assert.equal(require('./app.cjs'), fake);
  assert.equal(require('./app.cjs'), fake);
  assert.equal(stub.mock.callCount(), 1);
});

test('The real entry point refuses fixtures or incomplete settings before opening any port', () => {
  for(const [testFlag,expected] of [['fixture',/Disable test mode/],['',/Invalid PUBLIC_ORIGIN/]]){
    const result = spawnSync(process.execPath,['app.cjs'],{cwd:__dirname,windowsHide:true,timeout:5000,
      encoding:'utf8',env:{SystemRoot:process.env.SystemRoot,TEST_WS_BUNDLE:testFlag,TWILIO_AUTH_TOKEN:'synthetic-value'}});
    assert.equal(result.status,1);
    assert.match(result.stderr,expected);
    assert.doesNotMatch(result.stderr,/synthetic-value/);
  }
});

test('Liveness accepts GET and HEAD with no data, provider use or source disclosure', async t => {
  const config = settings({PUBLIC_ORIGIN:'https://relay.invalid',TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),
    TWILIO_AUTH_TOKEN:'fixture'});
  let effects=0;
  const record=()=>{effects++;return false};
  const server=build({config,WebSocketServer:EventEmitter,validate:record,interpret:record,metric:record});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  for(const method of ['HEAD','GET']){
    const r=await fetch(base+'/healthz',{method});
    assert.equal(r.status,204);
    assert.equal(await r.text(),'');
    assert.equal(r.headers.get('cache-control'),'no-store');
  }
  for (const path of ['/app.cjs','/.env','/server.js','/package.json','/healthz?verbose=1'])
    assert.equal((await fetch(base+path)).status,404);
  assert.equal((await fetch(base+'/healthz',{method:'POST'})).status,404);
  assert.equal(effects,0);
});

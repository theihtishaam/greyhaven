'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const target=path.resolve(process.env.DRAMA_ENTRY||'index.html');
test('Talk to Nora works offline without a mic, isolates commands, and waits for Send', {timeout:65000},async t=>{
 const b=await chromium.launch({channel:'chrome',headless:true});t.after(()=>b.close());
 const p=await b.newPage({offline:true,viewport:{width:320,height:710},reducedMotion:'reduce'});
 p.setDefaultTimeout(4000);
 const errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{if(!r.url().startsWith('file:'))external.push(r.url())});
 await p.addInitScript(()=>{
   class Local{
     static async available(opts){return opts.processLocally?'available':'unavailable'}
     get processLocally(){return this.local}set processLocally(v){this.local=v}
     start(){if(!this.local)throw Error();window.started++;
      if(window.deny)this.onerror({error:'not-allowed'});else this.onresult({results:[[{transcript:'play tape'}]]})}
     abort(){}
   }
   window.started=0;window.SpeechRecognition=Local;
 });
 await p.goto(pathToFileURL(target).href);
 for(const w of [320,390,600,768,1024,1440]){
   await p.setViewportSize({width:w,height:746});
   await p.click('#talk');
   assert.ok(await p.isVisible('#nora-speak'));assert.ok(!(await p.isVisible('#nora-call')));
   const shape=await p.evaluate(()=>[document.documentElement.scrollWidth<=innerWidth+1,document.querySelector('#nora').scrollWidth<=document.querySelector('#nora').clientWidth+1,window.started]);
   assert.deepEqual(shape,[true,true,0]);
   if(process.env.NORA_CAPTURE&&[390,1440].includes(w))await p.screenshot({path:path.resolve(process.env.NORA_CAPTURE,'voice-'+w+'.png')});
   await p.keyboard.press('Escape');
   assert.equal(await p.isVisible('#nora'),false);
 }
 await p.click('#talk');await p.click('#nora-speak');
 assert.equal(await p.inputValue('#nora-text'),'play tape');assert.equal(await p.textContent('#bells'),'Unheard');
 await p.click('#nora-form button');assert.equal(await p.textContent('#bells'),'Two bells');
 await p.click('#talk');await p.evaluate(()=>window.deny=true);await p.click('#nora-speak');
 assert.match(await p.textContent('#nora-feedback'),/denied/);
 await p.fill('#nora-text','knock back');await p.press('#nora-text','Enter');assert.ok(await p.isVisible('#beats'));
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
});
if(!process.env.DRAMA_ENTRY)test('Twilio browser flow connects by choice, handles keypad, mute, end, retry and denied permission', {timeout:55000},async t=>{
 const b=await chromium.launch({channel:'chrome',headless:true});t.after(()=>b.close());
 const p=await b.newPage({reducedMotion:'reduce'});p.setDefaultTimeout(4500);
 const requests=[],errors=[];p.on('pageerror',e=>errors.push(e.message));
 const sdk=`class Bus {handlers={};on(name,f){this.handlers[name]=f}}
 class Device extends Bus {async connect(){
  if(window.deny)throw Object.assign(Error(),{name:'NotAllowedError'});
  const c=new Bus();c.sendDigits=n=>window.pressed=n;c.status=()=>'open';c.mute=b=>window.muted=b;c.disconnect=()=>{window.done=true;c.handlers.disconnect?.()};return c}
  destroy(){window.destroyed=true}}
 window.Twilio={Device}`;
 await p.route('**/*',async route=>{
  const url=new URL(route.request().url());const name=url.pathname;requests.push(name);
  if(url.origin!=='https://greyhaven.invalid')return route.abort();
  if(name==='/browser/status')return route.fulfill({json:{enabled:true}});
  if(name==='/browser/token')return route.fulfill({json:{token:'fake'}});
  if(name==='/voice-sdk.js')return route.fulfill({body:sdk,contentType:'text/javascript'});
  return route.fulfill({path:path.resolve(__dirname,name==='/'?'index.html':name.slice(1))});
 });
 await p.goto('https://greyhaven.invalid/');
 await p.click('[data-command="play tape"]');await p.click('#talk');
 await p.waitForSelector('#nora-call',{state:'visible'});assert.ok(!requests.includes('/browser/token'));
 await p.click('#nora-call');await p.waitForSelector('#nora-pad button');await p.getByRole('button',{name:'2',exact:true}).click();
 await p.click('#nora-mute');assert.deepEqual(await p.evaluate(()=>[window.pressed,window.muted]),['2',true]);
 await p.click('#nora-end');assert.ok(await p.evaluate(()=>window.done&&window.destroyed));
 await p.evaluate(()=>window.deny=true);await p.click('#nora-call');
 await p.getByText(/Microphone permission was denied/).waitFor({state:'visible'});
 await p.click('#nora-close');assert.equal(await p.textContent('#bells'),'Two bells');
 assert.deepEqual(errors,[]);assert.equal(requests.filter(x=>x==='/browser/token').length,2);
})

const sdkPath=path.join(__dirname,'node_modules','@twilio','voice-sdk','dist','twilio.min.js');
if(!process.env.DRAMA_ENTRY&&require('node:fs').existsSync(sdkPath)){
 test('The installed Voice SDK exports a Device in Chrome with no call or network', {timeout:30000},async t=>{
  const b=await chromium.launch({channel:'chrome',headless:true});t.after(()=>b.close());
  const p=await b.newPage({offline:true});
  const unexpected=[];p.on('request',r=>unexpected.push(r.url()));
  await p.addScriptTag({path:sdkPath});
  assert.deepEqual(await p.evaluate(()=>[typeof window.Twilio?.Device,typeof window.Twilio?.Device?.prototype?.connect]),['function','function']);
  assert.deepEqual(unexpected,[]);
 });
}

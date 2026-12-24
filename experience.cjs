'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{resolve}=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const demo=pathToFileURL(resolve(process.env.DRAMA_ENTRY||resolve(__dirname,'index.html'))).href;
test('Captioned radio game works without a network or microphone across five viewports', {timeout:75000},async t=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 t.after(()=>browser.close());
 const p=await browser.newPage({offline:true,reducedMotion:'reduce'});
 const errors=[],requests=[];
 p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(!r.url().startsWith('file:'))requests.push(r.url())});
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 p.setDefaultTimeout(3500);await p.goto(demo);
 const by=s=>p.locator(s),txt=s=>by(s).textContent(),cmd=s=>by('[data-command="'+s+'"]').click();
 const say=async line=>{await by('#say').fill(line);await by('#say').press('Enter')};
 const clip=async name=>{
   if(!process.env.GREYHAVEN_CAPTURES)return;
   await p.waitForTimeout(220);
   await p.screenshot({path:resolve(process.env.GREYHAVEN_CAPTURES,name+'.png'),fullPage:true});
 };
 assert.deepEqual(errors,[]);assert.equal(await by('#pair').isVisible(),false);
 const validate=async()=>{
   const layout=await p.evaluate(()=>{
    const rects=[...document.querySelectorAll('.site')].map(x=>x.getBoundingClientRect()),sea=document.querySelector('#sea').getBoundingClientRect();
    const tests=[document.documentElement.scrollWidth<=innerWidth+1,rects.length===4,rects.every(r=>r.left>=sea.left-2&&r.right<=sea.right+2&&r.top>=sea.top-2&&r.bottom<=sea.bottom+2),
     rects.every((a,i)=>rects.every((b,j)=>i===j||a.left>=b.right||a.right<=b.left||a.top>=b.bottom||a.bottom<=b.top))];
    return {width:innerWidth,tests};
   });
   assert.ok(layout.tests.every(Boolean),JSON.stringify(layout));
 };
 for(const [width,height] of [[320,640],[390,844],[768,1024],[1024,768],[1440,900]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(100);
   if(width===390)await clip('phone');if(width===1440)await clip('opening');
   await validate();
 }
 await by('#guide').click();await by('#dismiss').click();await by('.site').first().click();await by('#dismiss').click();
 await cmd('play his voice');assert.equal(await txt('#speaker'),'Eli Vale');await clip('eli');
 await say('Stay with me');assert.match(await txt('#heard'),/yellow coat/);await clip('nora');
 await cmd('play tape');assert.equal(await txt('#bells'),'Two bells');await clip('tape');
 await cmd('knock back');await clip('pattern');await p.keyboard.press('1');await p.keyboard.press('1');await p.keyboard.press('1');
 assert.match(await txt('#heard'),/static/);await clip('retry');
 await p.keyboard.press('1');await p.keyboard.press('2');await clip('two');await p.keyboard.press('1');await clip('answer');
 await cmd('east');assert.equal(await txt('#bank'),'West');await clip('west');
 await cmd('my signal');await cmd('2');await cmd('1');await clip('signature');await cmd('2');
 await cmd('send to Dry Dock');assert.equal(await txt('#speaker'),'Captain Reed');await clip('evidence');
 await cmd('two bells and east shore');assert.match(await txt('#heard'),/actually heard/);
 await say('Two bells, west shore.');await clip('ready');
 await cmd('confirm');assert.match(await txt('#heard'),/shears/);await clip('cable');
 await cmd('stop');await clip('quiet');await cmd('pull him up');await clip('ending');
 assert.equal(await txt('#objective'),'Signal returned');
 const mem=()=>p.evaluate(()=>localStorage.getItem('greyhaven.signal.v1'));
 assert.equal(await mem(),null);
 await by('#memory').click();await p.getByText('Remember for 24 hours',{exact:true}).click();
 assert.deepEqual(Object.keys(JSON.parse(await mem())).sort(),['beat','exp']);
 await p.reload();await by('#memory').click();await p.getByText('Start a return case',{exact:true}).click();await clip('return');
 assert.match(await txt('#heard'),/know those knocks/);
 await by('#memory').click();await p.getByText('Forget signal',{exact:true}).click();assert.equal(await mem(),null);
 await by('#log').click();assert.doesNotMatch(await txt('#content'),/yellow coat/);await by('#dismiss').click();
 await p.setViewportSize({width:320,height:640});await cmd('play tape');await cmd('power log');await cmd('send to Ferry Gate');
 await validate();await cmd('two bells and battery power');await cmd('confirm');await cmd('cut the cable');
 assert.equal(await txt('#objective'),'Against the tide');await validate();
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
});

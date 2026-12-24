'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('./story'),H=require('./case'),{bridge,operator}=require('./operator');
const walk=(s,...phrases)=>phrases.reduce((s,p)=>S.step(s,p),s);
const sail=(site='Dry Dock')=>walk(S.begin(),'play tape','power log','send to '+site,'two bells and steam','confirm');
test('768 rescues across all stations, patterns, personal signals, shore questions and interruptions',()=>{
 let count=0;
 for(const [id,site] of H.sites.entries())for(const pattern of H.patterns)
 for(const beat of ['111','222',...H.patterns])for(const shore of ['east','west'])for(const interrupt of [true,false]){
   let s=walk(S.begin(id,pattern),'play tape','knock back',H.rhythm(pattern),shore);
   assert.equal(s.lastEcho,H.shore(id)===shore?'11':'2');
   assert.deepEqual(H.candidates(s),[id]);
   s=walk(s,'my signal',...beat,'send to '+site.name);
   assert.equal(s.stage,'evidence');assert.equal(s.signature,beat);
   const opts=S.actions(s).slice(0,2).map(x=>S.step(s,x[1]).stage).sort();
   assert.deepEqual(opts,['evidence','ready']);
   s=walk(s,H.stamp(site)+' and '+H.shore(id)+' shore','confirm');
   assert.equal(s.stage,'cable');
   s=S.step(s,'stop the engine',{interrupted:interrupt});
   assert.equal(s.lastEcho,beat);
   s=S.step(s,'pull him up');assert.equal(s.ending,interrupt?'before-the-cut':'your-signal');
   assert.equal(s.lastEcho,beat);count++;
 }
 assert.equal(count,768);
});
test('Five distinct outcomes with a real choice after launch',()=>{
 const s=sail();assert.equal(s.stage,'cable');
 assert.equal(walk(s,'stop','pull').ending,'safe-ashore');
 assert.equal(walk(s,'cut it').ending,'lifeboat');
 assert.equal(walk(s,'stop','cut the cable').ending,'lifeboat');
 assert.equal(sail('North Light').ending,'diverted');
 assert.equal(walk(s,'do not cut it').ending,null);
 assert.equal(walk(s,'cut it','new case').stage,'search');
});
test('Only earned and consistent evidence can prepare a launch. Approval is separate',()=>{
 const s=walk(S.begin(),'send to dry dock','play tape','send to dry dock');
 assert.equal(s.pending,null);assert.equal(s.stage,'search');
 const p=walk(s,'power log','send to dry dock');
 for(const bad of ['two bells','steam','steam or two bells','steam, one bell','steam and two bells but east','steam, two bells and west','confirm','no idea','repeat','one bell or two bells'])
   assert.ok(['search','evidence'].includes(walk(p,bad).stage),bad);
 const ready=walk(p,'two bells and steam');
 assert.equal(walk(ready,'cancel').pending,null);
 assert.equal(walk(ready,'should we launch?').stage,'ready');
 assert.equal(walk(ready,'not yet').stage,'search');
 assert.equal(walk(ready,'confirm').stage,'cable');
});
test('Nora and Eli remember reassurance and fear through the rescue',()=>{
 const s=walk(S.begin(),'play his voice','stay with me',"I'm scared");
 assert.equal(s.heardEli,true);assert.match(s.last,/My turn now/);
 const end=walk(s,'play tape','power log','send to dry dock','two bells and steam','confirm','stop','pull');
 assert.equal(end.speaker,'eli');assert.match(end.last,/still stayed/);
});
test('Public chart omits unearned clues, authoring variables and input',()=>{
 const s=S.begin(3,'122','111'), v=S.chart(s);
 assert.deepEqual(v.possible,[0,1,2,3]);assert.equal(v.bells,null);
 for(const key of ['answer','pattern','signature','last','caller','transcript','code'])assert.equal(key in v,false);
 assert.equal(v.knownSignal,true);assert.match(s.last,/know those knocks/);
});
test('Pairing expires in 90 seconds, re-pairing retires viewers, each memory expires or can be used once',t=>{
 let now=0;const b=bridge(()=>now);t.after(()=>b.dispose());
 const panel={snapshot:S.chart(S.begin())};
 const first=b.invite(panel);now+=90000;assert.equal(b.join(first),null);
 const pin=b.invite(panel),key=b.join(pin);assert.equal(b.join(pin),null);
 assert.deepEqual(b.read(key),panel.snapshot);const k2=b.join(b.invite(panel));assert.equal(b.read(key),null);
 now+=360000;assert.equal(b.read(k2),null);
 const k3=b.join(b.invite(panel));b.remove(panel);assert.equal(b.read(k3),null);
 assert.equal(b.store('abc'),null);const keep=b.store('212');
 assert.equal(b.redeem(keep),'212');assert.equal(b.redeem(keep),null);
 const erased=b.store('122');b.revoke(erased);assert.equal(b.redeem(erased),null);
 const expired=b.store('121');now+=86400000;assert.equal(b.redeem(expired),null);
});
function harness(t,interpret){
 const hub=bridge(),out=[],events=[];
 const o=operator({send:x=>out.push(x),close(){},metric:x=>events.push(x),interpret,answer:2,pattern:'121',hub,timeout:100});
 t.after(()=>{o.stop();hub.dispose()});
 return {o,out,events,async say(...lines){for(const voicePrompt of lines)await o.receive({type:'prompt',voicePrompt,last:true});return out.at(-1).token}};
}
test('Indirect shore question uses model, but model never assigns a destination or approves a launch',async t=>{
 const {say,events}=harness(t,async raw=>({intent:raw.includes('dawn')?'east':'send2',tone:'neutral'}));
 await say('play tape','knock back','121');
 assert.match(await say('does dawn hit his window'),/west shore/);
 assert.ok(events.includes('model'));
 assert.doesNotMatch(await say('proceed as you see fit'),/You want/);
 assert.match(await say('send to Dry Dock','two bells and west','proceed as you see fit'),/confirm/);
});
test('Interrupting the destination before hearing it forces a fresh read-back',async t=>{
 const {o,say,events}=harness(t);
 await say('play tape','power log','send to Dry Dock','two bells and steam');
 await o.receive({type:'interrupt',utteranceUntilInterrupt:'Course set for'});
 assert.match(await say('confirm'),/Orders for Dry Dock/);
 assert.ok(events.includes('destination-repeated'));assert.match(await say('confirm'),/shears/);
});
test('A superseded inference cannot speak over a later decision',async t=>{
 let resolve;const {say,out,o}=harness(t,()=>new Promise(r=>{resolve=r}));
 const pending=o.receive({type:'prompt',last:true,voicePrompt:'what about that sound over there'});
 await o.receive({type:'interrupt',utteranceUntilInterrupt:'Please'});
 await say('play tape');resolve({intent:'log'});await pending;
 assert.equal(out.length,1);assert.match(out[0].token,/Two bells/);
});

test('Caller promises survive the rescue, are never stored in the chart and reset with a new call',()=>{
 for(const [line,re] of [['Tell him the kettle is on',/two sugars/],['Leave the porch light on',/see the porch light/]]){
   const x=walk(S.begin(),line);
   assert.ok(x.promise);assert.equal('promise' in S.chart(x),false);
   const s=walk(x,'play tape','power log','send to Dry Dock','two bells and steam','confirm','stop','pull him up');
   assert.match(s.last,re);assert.equal(walk(s,'new case').promise,undefined);
 }
 const s=walk(S.begin(),'do not promise him tea','do not send to dry dock');
 assert.equal(s.promise,undefined);assert.equal(s.pending,null);
 assert.match(walk(S.begin(),'why that radio','why that radio').last,/aerial/);
 assert.match(walk(S.begin(),'can he swim').last,/swim/);
 assert.equal(walk(sail(),'do not cut it').stage,'quiet');
});
test('An indirect suggestion from the model can shape dialogue, never the proof or rescue',async t=>{
 const {say}=harness(t,async()=>({intent:'tea',tone:'kind'}));
 assert.match(await say('something warm when he comes home'),/kettle/);
 assert.match(await say('send to Dry Dock'),/guess/);
 assert.match(await say('play tape','power log','send to Dry Dock','two bells and steam','confirm','stop','pull him up'),/two sugars/);
});
test('An expired model returns a usable prompt and the next explicit command works',async t=>{
 const {say,events}=harness(t,async()=>new Promise(()=>{}));
 const keepAlive=setTimeout(()=>{},700);t.after(()=>clearTimeout(keepAlive));
 assert.match(await say('what was the thing we were discussing'),/tape/i);
 assert.ok(events.includes('model-timeout'));assert.match(await say('play tape'),/Two bells/);
});

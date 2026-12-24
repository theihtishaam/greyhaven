'use strict';
const {randomBytes,randomInt}=require('node:crypto');
const H=require('./case'),S=require('./story');
const sayDigits=code=>[...code].join(', ');
const voices={nora:'en-IE',captain:'en-GB',eli:'en-US'};
// Volatile, single-use capabilities. No phone number, recording or caller transcript.
function bridge(clock=Date.now){
 const pair=new Map(), viewers=new Map(), keeps=new Map();
 let attempts=0,epoch=clock();
 function sweep(){
   for(const registry of [pair,viewers,keeps])for(const [k,r] of registry)
     if(r.until<=clock())registry.delete(k);
 }
 const timer=setInterval(sweep,30000);timer.unref();
 function unique(){
   let k;
   do{k=String(randomInt(10000000,100000000))}while(pair.has(k)||keeps.has(k));
   return k;
 }
 function remove(call){
   for(const m of [pair,viewers])for(const [k,v] of m)if(v.call===call)m.delete(k);
 }
 return {
  dispose(){clearInterval(timer);pair.clear();viewers.clear();keeps.clear()},
  remove,
  invite(call){
    remove(call);sweep();const pin=unique();pair.set(pin,{call,until:clock()+90000});return pin;
  },
  join(pin){
    sweep();if(clock()-epoch>=60000){epoch=clock();attempts=0}
    if(++attempts>45)return null;
    const r=pair.get(pin);if(!r)return null;pair.delete(pin);
    const key=randomBytes(24).toString('hex');
    viewers.set(key,{call:r.call,until:clock()+360000});return key;
  },
  read(key){const r=viewers.get(key);return r&&r.until>clock()?r.call.snapshot:null},
  store(rhythm){
    sweep();if(!/^[12]{3}$/.test(rhythm)||keeps.size>=1000)return null;
    const k=unique();keeps.set(k,{rhythm,until:clock()+86400000});return k;
  },
  revoke(k){keeps.delete(k)},
  redeem(pin){sweep();const r=keeps.get(pin);keeps.delete(pin);return r?.rhythm||null}
 };
}
function operator({send,close,interpret,answer=randomInt(4),pattern=H.patterns[randomInt(6)],timeout=1800,metric=()=>{},mediaOrigin,hub}){
 let state=S.begin(answer,pattern),active=null,ended=false,barge=false,partial='',guard=false,events=0,stored='',resume=null,tries=0;
 let cooldown=0,failures=0;
 const panel={snapshot:S.chart(state)};
 function cancel(){active?.abort();active=null}
 function stop(){if(ended)return;ended=true;cancel();hub.remove(panel);resume=null}
 function speak(words,who='nora'){
   if(!ended)send({type:'text',token:words,lang:voices[who]||voices.nora,last:true,preemptible:false,interruptible:true});
 }
 function nudge(){
   if(ended||active)return;
   metric('silence-cue');
   if(resume!==null)return speak('Use the eight digits on your keypad, or star to cancel.');
   if(state.ending)return speak('Say new case or hang up.'+(state.signature?' To remember your own signal for one day, say save signal.':''));
   if(state.stage==='cable')return speak('I am waiting for your call. Stop the engine, or cut the cable?','captain');
   if(state.stage==='quiet')return speak('Say pull him up to follow the line.','captain');
   if(state.stage==='ready')return speak('Holding at '+H.sites[state.pending].name+'. Confirm or cancel?','captain');
   if(state.stage==='evidence')return speak('Tell me two clues together, or say cancel.','captain');
   speak(S.step(state,'help').last);
 }
 function emit(){
   panel.snapshot=S.chart(state);
   const path=state.lastEcho?'knock-'+state.lastEcho:state.lastCue?'bell-'+state.lastCue:'';
   if(path&&mediaOrigin)send({type:'play',source:mediaOrigin+'/audio/'+path+'.wav',loop:1,interruptible:true,preemptible:false});
   speak(state.last,state.speaker);
 }
 async function receive(msg){
   if(ended)return;
   if(msg.type==='interrupt'){
     cancel();barge=true;partial=typeof msg.utteranceUntilInterrupt==='string'?msg.utteranceUntilInterrupt.slice(0,350):'';
     if(state.stage==='ready')guard=!partial.toLowerCase().includes(H.sites[state.pending].name.toLowerCase());
     metric('interrupt');return;
   }
   if(msg.type==='error'){metric('relay-error');return}
   if(msg.type==='prompt'&&msg.last===false&&msg.turnState==='start'){cancel();return}
   const digit=msg.type==='dtmf'?msg.digit:null;
   let raw='';
   if(digit!==null){
     if(typeof digit!=='string'||!/^[012467*#]$/.test(digit)&&!(resume!==null&&/^\d$/.test(digit)))return;
     if(resume!==null){
       if(digit==='*'){resume=null;return speak('I cleared that. Ask for the tape.')}
       if(!/^\d$/.test(digit))return;
       resume+=digit;if(resume.length<8)return;
       const rhythm=hub.redeem(resume);resume=null;
       if(!rhythm)return speak('I couldn’t find that signal. Say restore signal to retry or ask for the tape.');
       state=S.begin(state.answer,state.pattern,rhythm);metric('returning');emit();return;
     }
     if(state.stage!=='search')return;
     if(digit==='0'||digit==='#')raw=state.composing?'my signal':'knock back';
     else if(digit==='*'&&state.echo!==null)raw='cancel';
     else if(digit==='7'&&state.contact)raw='my signal';
     else if(state.contact&&state.echo===null&&['4','6'].includes(digit))raw=digit==='4'?'west':'east';
     else if(state.echo!==null&&['1','2'].includes(digit))raw=digit;
     else return;
     metric('keypad');
   }else if(msg.type==='prompt'&&msg.last===true&&typeof msg.voicePrompt==='string')raw=msg.voicePrompt.trim().slice(0,360);
   if(!raw)return;
   cancel();if(++events>60){stop();return close()}
   const input=S.clean(raw);
   if(resume!==null){if(input==='cancel'){resume=null;return speak('Cleared. Ask for the tape.')}return speak('Keypad only, please, or say cancel.')}
   if(/^(?:show|open|pair)(?: my| the)? (?:map|chart|screen)$/.test(input)){
     barge=false;partial='';const code=hub.invite(panel);metric('chart-invited');
     return speak('For the private chart, type '+sayDigits(code)+'. You have ninety seconds. Say repeat to resume.');
   }
   if(input==='save signal'||input==='save my signal'){
     if(!state.ending||!state.signature)return speak('You can opt in after a case with your own three knocks.');
     hub.revoke(stored);stored=hub.store(state.signature);
     return speak(stored?'I’ll keep only your knocks for up to one day. Your one-use code is '+sayDigits(stored)+'. Next call say restore signal. Say forget signal to remove it.':'Memory is full. Please play without saving.');
   }
   if(input==='forget signal'||input==='forget my signal'){
     hub.revoke(stored);stored='';return speak('Any saved signal from this call is erased.');
   }
   if(input==='restore signal'||input==='restore my signal'){
     if(state.stage!=='search'||state.tape||state.contact||++tries>3)return speak('Restore is available at the beginning of a case, with three tries per call.');
     resume='';return speak('Enter your eight digit code on the keypad, or press star to cancel.');
   }
   let decision={},local=S.parse(raw);
   const start=performance.now(),ctl=new AbortController();active=ctl;
   const infer=state.stage==='search'&&state.echo===null&&digit===null&&
     !['message','tea','lamp','dad','swim','coat','reset','confirm','cancel','hold','signature','repeat','echo','help','scared','voice','comfort','captain'].includes(local)&&
     !/^(?:tap[12]|inspect|send)/.test(local)&&!/\d{4}/.test(raw)&&!/^(?:play tape|check power log|east|west|listen|map)$/.test(input);
   if(infer&&interpret&&Date.now()>=cooldown){
     const signal=AbortSignal.any([ctl.signal,AbortSignal.timeout(timeout)]);
     try{
       decision=await Promise.race([interpret(raw,{heard:(partial||state.last).slice(0,330),speaker:state.speaker,
        tapeChecked:state.tape,powerChecked:state.log,contact:state.contact,shoreHeard:state.bank,
        reassured:state.calm,heardMessage:state.heardEli,promise:state.promise||null,
        candidates:H.candidates(state).map(i=>H.sites[i].name)},signal),
         new Promise((_,fail)=>signal.addEventListener('abort',()=>fail(Error('expired')),{once:true}))]);
       if(signal.aborted)throw Error('expired');
       failures=0;metric('model');
     }catch{
       if(ctl.signal.aborted)return;
       decision={};if(++failures>=2){failures=0;cooldown=Date.now()+8000}
       metric(signal.aborted?'model-timeout':'fallback');
     }
   }else metric(infer&&interpret?'model-cooldown':'local');
   if(ended||active!==ctl||ctl.signal.aborted)return;
   active=null;
   const prev=state;
   state=S.step(state,raw,{...decision,interrupted:barge,repeatDestination:guard});
   if(guard&&local==='confirm')metric('destination-repeated');
   guard=false;barge=false;partial='';
   if(!prev.contact&&!state.contact&&state.attempts>prev.attempts)metric('signal-retry');
   if(state.bank&&['east','west'].includes(local))metric('shore-reply');
   if(!prev.contact&&state.contact)metric('signal-matched');
   if(prev.composing&&state.signature&&!state.composing&&local.startsWith('tap'))metric('signal-created');
   if(!prev.ending&&state.ending){
     metric(state.outcome);metric('ending-'+state.ending);
     if(state.signature&&state.lastEcho)metric('signal-returned');
   }
   if(prev.ending&&!state.ending)hub.remove(panel);
   if(digit!==null&&state.echo){panel.snapshot=S.chart(state);return}
   emit();metric('reply-ms',Math.round(performance.now()-start));
 }
 return {receive,stop,nudge};
}
module.exports={operator,bridge};

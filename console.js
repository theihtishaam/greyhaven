'use strict';
(()=>{
const S=Broadcast,H=Harbor,$=id=>document.getElementById(id);
const memoryKey='greyhaven.signal.v1',roles={nora:'Radio operator',eli:'Lineman · on the wire',captain:'Lifeboat · rescue 01'};
const endings={'before-the-cut':'Just in time','your-signal':'Signal returned','safe-ashore':'Back on deck',lifeboat:'Against the tide',diverted:'A different boat'};
const online=location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1';
let state=S.begin(),transcript=[],sound=false,audio=null,clip=null,spoken=false,voiceTimer,epoch=0,watch=null,pollTimer;
const notify=t=>$('notice').textContent=t;
function element(tag,txt,cls){
 const el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;if(cls)el.className=cls;return el;
}
function action(title,fn,cls=''){
 const el=element('button',title,cls);el.type='button';el.addEventListener('click',fn);return el;
}
function dialog(title,...items){
 $('dialog-title').textContent=title;
 const c=$('content');c.replaceChildren(...items.map(x=>typeof x==='string'?element('p',x):x));
 c.scrollTop=0;$('panel').showModal();
}
function close(){$('panel').close()}
$('dismiss').onclick=close;
const labels=['North Light','Salt Mill','Dry Dock','Ferry Gate'];
const siteButtons=Coast.sites.map(([x,y],i)=>{
 const el=action('',()=>{if(watch||state.stage!=='search')return;
   const site=H.sites[i];dialog(site.name,H.stamp(site)+', '+site.power+' power, '+H.shore(i)+' shore.',
     H.candidates(state).includes(i)?'This location is still possible.':'Our evidence rules this one out.',
     action('Ask Nora',()=>{close();go('check '+site.name)}),
     action('Propose station',()=>{close();go('send to '+site.name)},'primary'));
 },'site');
 el.style.left=(100*x)+'%';el.style.top=(100*y)+'%';el.append(element('span',labels[i]),element('small',H.stamp(H.sites[i])+' · '+H.sites[i].power));
 $('sites').append(el);return el;
});
function halt(){
 epoch++;clearTimeout(voiceTimer);if(clip){try{clip.stop()}catch{}clip=null}
 if('speechSynthesis' in window)window.speechSynthesis.cancel();
 spoken=false;Coast.audio(0);
}
function voiceFor(role){
 const list=window.speechSynthesis.getVoices().filter(x=>x.localService&&/^en([-_]|$)/i.test(x.lang));
 if(!list.length)return null;
 const wants={nora:/hazel|zira|samantha|karen|serena|moira|aria|susan|victoria/i,captain:/george|daniel|rishi|james|alex|ryan/i,eli:/david|aaron|mark|fred|evan|tom/i};
 return list.find(v=>wants[role].test(v.name))||list[['nora','captain','eli'].indexOf(role)%list.length];
}
function speak(){
 halt();if(!sound||watch)return;
 const ticket=epoch;
 let wait=0;
 if(audio&&(state.lastEcho||state.lastCue)){
   const data=state.lastEcho?HarborTape.knocks(state.lastEcho):HarborTape.samples(state.lastCue);
   const wav=audio.createBuffer(1,data.length,HarborTape.rate);wav.copyToChannel(data,0);
   clip=audio.createBufferSource();clip.buffer=wav;clip.connect(audio.destination);clip.start();wait=Math.round(1000*wav.duration)+110;Coast.audio(wait);
 }
 voiceTimer=setTimeout(()=>{
  if(!sound||ticket!==epoch)return;
  const voice='speechSynthesis' in window?voiceFor(state.speaker):null;
  if(!voice){notify('No local English voice. Read the captions.');return}
  const u=new SpeechSynthesisUtterance(state.last);
  u.voice=voice;u.rate={nora:.98,eli:.94,captain:1.01}[state.speaker];u.pitch={nora:1,eli:1.02,captain:.89}[state.speaker];
  u.onstart=()=>{if(ticket===epoch){spoken=true;Coast.audio(30000)}};
  u.onend=u.onerror=()=>{if(ticket===epoch){spoken=false;Coast.audio(0)}};
  window.speechSynthesis.speak(u);
 },wait);
}
$('sound').onclick=()=>{
 sound=!sound;
 if(sound&&window.AudioContext){audio??=new AudioContext();audio.resume().catch(()=>notify('Audio paused. Enable sound again.'))}
 $('sound').textContent=sound?'Sound on':'Sound off';$('sound').setAttribute('aria-pressed',String(sound));notify('');speak();
};
function drawChart(v){
 const few=v.possible.length===1;
 $('objective').textContent=endings[v.ending]||S.stageNames[v.stage];
 $('matches').textContent=v.ending?'CASE CLOSED':few?'1 MATCH':v.possible.length+' POSSIBLE';
 for(const [i,b] of siteButtons.entries()){
  b.classList.toggle('out',!v.possible.includes(i));b.classList.toggle('match',few&&v.possible.includes(i));
  b.classList.toggle('target',v.selected===i);b.disabled=!!watch||v.stage!=='search';
  b.setAttribute('aria-label',labels[i]+', '+H.stamp(H.sites[i])+', '+H.sites[i].power+', '+H.shore(i)+' shore, '+(v.possible.includes(i)?'possible':'ruled out'));
 }
 for(const [id,detail,otherwise] of [['bells',v.bells?v.bells===2?'Two bells':'One bell':null,'Unheard'],['bank',v.bank,'Unknown'],['power',v.power,'Unchecked']]){
   $(id).textContent=detail?detail[0].toUpperCase()+detail.slice(1):otherwise;$(id).classList.toggle('found',!!detail)
 }
 const underway=['cable','quiet','closed'].includes(v.stage);
 $('launch').textContent=underway?'':'RESCUE 01';
 $('route').textContent=watch?'On air · '+S.cast[v.speaker]+' · Turn '+v.turn:
  v.ending?'Case closed · '+labels[v.possible[0]]:v.selected!==null?(underway?'Boat at ':'Proposed course · ')+labels[v.selected]:
  few?'Only '+labels[v.possible[0]]+' fits the evidence.':'Inspect any station on the chart.';
 Coast.update(v);
}
function rhythm(title,seq){
 const row=element('div',undefined,'rhythm');row.append(element('span',title));
 for(const c of seq.padEnd(3,'_')){const el=element('i');el.dataset.k=c;row.append(el)}
 row.setAttribute('aria-label',title+' '+(seq?H.rhythm(seq):'waiting'));return row;
}
function draw(){
 const role=state.speaker,name=S.cast[role];
 $('initial').textContent=name.split(' ').map(x=>x[0]).join('');
 $('speaker').textContent=name;$('role').textContent=role==='eli'&&state.heardEli&&!state.ending?'Eli’s message':roles[role];
 $('heard').replaceChildren();
 const cap=state.lastEcho?H.rhythm(state.lastEcho):state.lastCue===1?'Single bell':state.lastCue===2?'Two bells':state.ending?endings[state.ending]:'';
 if(cap)$('heard').append(element('span',cap,'caption'));
 $('heard').append(element('p',state.last));
 $('say').placeholder=state.stage==='evidence'?'Name two clues together…':'Say something to '+(role==='captain'?'Reed':name.split(' ')[0])+'…';
 $('beats').hidden=state.echo===null;$('beats').replaceChildren();
 if(state.echo!==null){if(!state.composing)$('beats').append(rhythm('ELI',state.pattern));$('beats').append(rhythm('YOU',state.echo))}
 $('actions').replaceChildren();
 S.actions(state).forEach(([txt,cmd],i)=>{
   const b=action(txt,()=>go(cmd),i===0&&state.stage!=='evidence'?'primary':'');
   b.dataset.command=cmd;if(cmd==='stop')b.classList.add('urgent');
   $('actions').append(b);
 });
 $('clock').textContent=state.outcome?'END':'23:47';
 $('memory').textContent=state.outcome&&state.signature?'Save signal':'Signal memory';
 drawChart(S.chart(state));
}
function go(raw){
 if(watch)return;
 const t=raw.trim();if(!t)return;
 notify('');
 const intent=S.parse(t);
 if(intent==='reset'){start((state.answer+1)%4,H.patterns[(H.patterns.indexOf(state.pattern)+1)%H.patterns.length]);return}
 if(state.outcome&&intent!=='repeat')return;
 const fromButton=$('actions').contains(document.activeElement);
 const before=state;
 state=S.step(state,t,{interrupted:spoken&&state.stage==='cable'});
 if(before!==state)transcript.push(['You',t],[S.cast[state.speaker],state.last]);
 $('say').value='';draw();speak();
 if(fromButton)$('actions').firstElementChild?.focus({preventScroll:true});
}
function start(answer,pattern,signal){
 stopWatching();state=S.begin(answer,pattern,signal);$('say').value='';transcript=[[S.cast.nora,state.last]];draw();speak();
}
$('form').onsubmit=e=>{e.preventDefault();go($('say').value)};
$('repeat').onclick=()=>go('repeat');
$('reset').onclick=()=>dialog('Restart this case?','The current conversation will clear. A saved return signal stays available until you forget it or it expires.',action('Keep playing',close),action('Restart case',()=>{close();start(state.answer,state.pattern)},'primary'));
$('log').onclick=()=>{
 const lines=transcript.map(([who,phrase])=>{const p=element('p');p.append(element('span',who,'who'),document.createTextNode(phrase));return p});
 dialog('Transmission log',...lines);
};
$('guide').onclick=()=>dialog('How to play','Find Eli using two independent clues. The chart lists four stations. Your choices change what the crew does.',
 'Listen to the tape for bells. To reach Eli, knock back his three taps with 1 for short and 2 for long. Ask which shore he is on. Two quick taps mean yes and one long tap means no.',
 'Talk to Nora about the coat or her father’s radio. Try “tell him the kettle is on” or “leave the porch light on” before proposing a station. See what Eli says when he gets home.',
 'Try “my signal” to invent a reply for Eli. Propose a station, give the captain two facts together and confirm only when ready. Listen to him before you choose what to do with the cable.',
 'This rehearsal uses text, buttons and optional device speech. No microphone is active. On a real phone call, you can talk over a character. On a hosted copy, say “show chart” on the call to pair a screen.',
 action('Back to the radio',close,'primary'));
function recall(){
 try{
  const r=JSON.parse(localStorage.getItem(memoryKey)||'null');
  if(r&&r.exp>Date.now()&&/^[12]{3}$/.test(r.beat))return r.beat;
  if(r)localStorage.removeItem(memoryKey);
 }catch{}return null;
}
$('memory').onclick=()=>{
 const beat=recall(),choices=[];
 if(state.outcome&&state.signature)choices.push(action('Remember for 24 hours',()=>{
  try{localStorage.setItem(memoryKey,JSON.stringify({exp:Date.now()+86400000,beat:state.signature}));notify('Signal saved on this device.')}catch{notify('This browser does not offer local storage.')}
  close();
 },'primary'));
 if(beat){
  choices.push(action('Start a return case',()=>{close();start((state.answer+1)%4,H.patterns[(H.patterns.indexOf(state.pattern)+1)%6],beat)}));
  choices.push(action('Forget signal',()=>{try{localStorage.removeItem(memoryKey);notify('Signal erased.')}catch{notify('Storage unavailable.')}close()}));
 }
 dialog('A familiar rhythm',beat?'A saved signal is available. A return case replaces the current case.':'Finish a case with your own three taps to unlock this option.',
 'Only your three beats and their expiry are saved on this device if you opt in. Nothing is shared with the phone service. On a call, say “save signal” for a separate one-use code.',...choices);
};
document.addEventListener('keydown',e=>{
 if(e.target.tagName==='INPUT'||$('panel').open||$('nora').open||e.repeat||e.altKey||e.metaKey||e.ctrlKey||watch)return;
 const cmd={'1':'1','2':'2','4':'west','6':'east','7':'my signal','Escape':'cancel'}[e.key];
 const b=[...$('actions').children].find(x=>x.dataset.command===cmd);
 if(b){e.preventDefault();b.click()}
});
function stopWatching(){
 clearTimeout(pollTimer);watch=null;$('radio').hidden=false;$('deck').classList.remove('watch');
 $('session').textContent='Offline rehearsal';$('pair').textContent='Pair call';
 $('access').textContent='LOCAL GAME · OPTIONAL VOICE';
 for(const k of ['sound','reset','talk'])$(k).disabled=false;
}
async function post(path,key){
 const r=await fetch('/bridge/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key}),cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!r.ok)throw Error('Not available');return r.json();
}
async function poll(token){
 try{
   const v=await post('chart',token);if(token!==watch)return;
   drawChart(v);pollTimer=setTimeout(()=>poll(token),1000);
 }catch{if(token===watch){stopWatching();draw();notify('The chart connection ended.')}}
}
$('pair').hidden=!online;
$('pair').onclick=()=>{
 if(watch){stopWatching();draw();return}
 const pin=element('input');pin.inputMode='numeric';pin.maxLength=8;pin.placeholder='8-digit chart code';pin.setAttribute('aria-label','Chart code');pin.autocomplete='off';
 const tip=element('p','Say “show chart” during a call. Enter the one-time code within 90 seconds. The chart only shows clues and the rescue route.');
 const join=action('Connect chart',async()=>{
  if(!/^\d{8}$/.test(pin.value)){tip.textContent='Enter eight digits.';return}
  join.disabled=true;
  try{
    const {key}=await post('join',pin.value);if(!$('panel').open)return;
    pin.value='';watch=key;halt();close();$('radio').hidden=true;$('deck').classList.add('watch');
    $('session').textContent='Live phone chart';$('pair').textContent='Disconnect';$('access').textContent='READ-ONLY · NO CALL TRANSCRIPT';
    for(const k of ['sound','reset','talk'])$(k).disabled=true;
    poll(key);
  }catch{tip.textContent='Code invalid, expired or service unavailable. Ask for a new chart code.';join.disabled=false}
 },'primary');
 dialog('Follow a phone call',tip,pin,join);pin.focus();
};
window.addEventListener('pagehide',()=>{halt();if(watch)stopWatching()});
document.addEventListener('nora:pause',halt);
document.addEventListener('nora:message',e=>{if(!watch)go(e.detail)});
start(2,'121');
})();

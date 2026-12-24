'use strict';
// Story authority for both telephone and rehearsal. No network or persistence.
(function(root,make){
 if(typeof module==='object')module.exports=make(require('./case.js'));
 else root.Broadcast=make(root.Harbor);
})(globalThis,H=>{
const cast={nora:'Nora Vale',captain:'Captain Reed',eli:'Eli Vale'};
const greeting="Greyhaven Radio. Please stay with me. My brother called from a flooded station. Then the line went dead. Can you listen to his tape?";
const stageNames={search:'Find the station',evidence:'Explain the evidence',ready:'Clear the boat',cable:'A line under strain',quiet:'Listen beneath the engine',closed:'Signal closed'};
function begin(answer=2,pattern='121',remembered=null){
 const returning=/^[12]{3}$/.test(remembered||'');
 return {...H.fresh(answer,pattern),stage:'search',speaker:'nora',last:returning?
   "I know those knocks. You were on the line before. A different call box is flooding tonight. Can you listen to this tape?":greeting,
   lastEcho:returning?remembered:null,signature:returning?remembered:null,returning,
   calm:false,hurried:false,intervened:false,ending:null,proven:[],heardEli:false,interrupted:false};
}
const clean=s=>String(s).toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
const signals=s=>[s.tape?H.stamp(H.sites[s.answer]):'',s.bank?s.bank+' shore':'',s.log?H.sites[s.answer].power+' power':''].filter(Boolean);
const evidence=s=>signals(s).slice(0,2).join(' and ');
const station=i=>H.sites[i].name;
const next=s=>!s.tape?'Ask for his tape.':!s.contact?'Say knock back to reach him.':!s.bank?'Ask if he is on the east or west shore.':
 !s.signature?'Say my signal to give him a way to answer you, or name a station.':'Where should the boat go?';
function parse(raw){
 const t=clean(raw);
 if(/^(?:help|instructions|what now|what do i do)$/.test(t))return 'help';
 if(/^(?:say that again|repeat|again|pardon|repeat that)$/.test(t))return 'repeat';
 if(/^(?:start over|new case|play again|restart|reset)$/.test(t))return 'reset';
 if(/^(?:my signal|our signal|make a signal|teach him my signal)$/.test(t))return 'signature';
 if(/^(?:stop|wait|hold|hold on|stop the engine|cut the engine|stop the boat|dont cut(?: it| the cable)?|leave it|kill the engine|no|listen first|hold fire|stop cutting)(?: please)?$/.test(t))return 'hold';
 if(/^(?:cut|cut it|cut the (?:cable|line)|go ahead and cut it|use the shears)$/.test(t))return 'cut';
 if(/^(?:pull|pull him (?:in|up)|haul him in|lift him|follow the line|follow the cable|bring him aboard)$/.test(t))return 'pull';
 if(/\b(?:do not|dont|never|not|no)\b/.test(t)&&/\b(?:cut|launch|send|promise|tell)\b/.test(t))return 'hold';
 if(/\b(?:what can i tell|what should i tell|send a message|leave a message|say something to eli|pass a message)\b/.test(t))return 'message';
 if(/\b(?:tell him|tell eli|promise|say|leave|keep|put|switch|turn|porch|kettle)\b/.test(t)){
   if(/\b(?:kettle|tea|cuppa)\b/.test(t))return 'tea';
   if(/\b(?:porch light|light on|lamp on|lantern|hall light)\b/.test(t))return 'lamp';
 }
 if(/\b(?:saved|save|keep|why|whose|mean|about|dad|father|special)\b/.test(t)&&/\b(?:dad|father|radio|wireless)\b/.test(t))return 'dad';
 if(/\b(?:swim|afloat|float|drown|good swimmer)\b/.test(t))return 'swim';
 if(/\b(?:why|tell|where|his|yellow)\b/.test(t)&&/\b(?:coat|jacket|oilskin)\b/.test(t))return 'coat';
 if(/^(?:captain|call the captain|reed|speak to the captain|boat status|check the boat|how much time.*)$/.test(t))return 'captain';
 if(/\b(?:im scared|im afraid|i am scared|i am afraid|im panicking|i cant do this|im nervous)\b/.test(t))return 'scared';
 if(/\b(?:breathe|breath|stay with me|im here|its okay|youre not alone|calm down|ill help|got you)\b/.test(t))return 'comfort';
 if(/^(?:eli|listen to eli|play his voice|let me hear him|last message|play the message|his voice)$/.test(t))return 'voice';
 if(/^(?:listen|listen to the tape|yes play it|play it|play the recording|his tape)$/.test(t))return 'tape';
 return H.parse(raw);
}
function proof(s,raw){
 const t=clean(raw);
 if(/\b(?:no|not|dont|never|isnt|maybe|either|or|wont|unsure|cant)\b/.test(t))return [];
 const pairs=[[/\b(?:one|1|single) bells?\b/,/\b(?:two|2|double) bells?\b/],[/\bwest(?:ern)?\b/,/\beast(?:ern)?\b/],[/\bsteam\b/,/\b(?:battery|batteries)\b/]];
 const known=[s.tape,s.bank,s.log],x=H.sites[s.answer],actual=[x.bell-1,Number(H.shore(s.answer)==='east'),Number(x.power==='battery')];
 const found=[];
 for(let i=0;i<pairs.length;i++){
   const bit=actual[i];
   if(pairs[i][1-bit].test(t)||(!known[i]&&pairs[i][bit].test(t)))return [];
   if(known[i]&&pairs[i][bit].test(t))found.push(['bell','shore','power'][i]);
 }
 return found;
}
function step(state,raw,options={}){
 const local=parse(raw),t=clean(raw);
 const contextual=['scared','message','tea','lamp','coat','dad','swim'];
 const intent=['other','eli','hint','help'].includes(local)&&contextual.includes(options.intent)?options.intent:
   local==='other'&&['tape','log','map','eli','compare','hint','comfort','voice','captain','shore','east','west','echo','help'].includes(options.intent)?options.intent:local;
 if(intent==='reset')return begin((state.answer+1)%4,H.patterns[(H.patterns.indexOf(state.pattern)+1)%H.patterns.length]);
 if(intent==='repeat')return {...state,turn:state.turn+1};
 if(state.outcome)return state;
 const s={...state,turn:state.turn+1,lastEcho:null,lastCue:0,interrupted:!!options.interrupted};
 const say=(last,speaker='nora')=>({...s,last,speaker});
 const warm=options.tone==='kind'||intent==='comfort';
 if(warm)s.calm=true;
 if(options.tone==='urgent')s.hurried=true;
 const isCancel=intent==='cancel'||intent==='hold';
 const home=()=>s.promise==='lamp'?' I see the porch light.':s.promise==='tea'?' Tell Nora I take two sugars.':'';
 const finish=(ending,words,who='eli')=>{
   s.ending=ending;s.stage='closed';s.outcome=ending==='diverted'?'missed':'rescued';
   if(s.outcome==='rescued')s.lastEcho=s.signature||'11';
   return say(words+' Say new case to play again.',who);
 };
 if(s.stage==='cable'){
   if(intent==='cut')return finish('lifeboat',"The line is gone. We picked him up downstream. He’s safe, but his father’s radio went under.",'captain');
   if(isCancel||/^(?:please )?(?:listen|wait a second|hear him|shut it down|stop the motor)$/.test(t)){
     s.stage='quiet';s.intervened=!!options.interrupted;s.lastEcho=s.signature||'11';
     return say((s.intervened?'You stopped me mid-cut. ':'Engine off. ')+(s.signature?'That’s your signal on the cable. ':'Two knocks. He’s alive. ')+
       'He’s holding the other end. Say pull him up, or cut the line and use the lifeboat.','captain');
   }
   return say('The line is tight. Do I cut the cable or stop the engine and listen?','captain');
 }
 if(s.stage==='quiet'){
   if(intent==='cut')return finish('lifeboat',"We caught him downstream. His father’s old radio is gone. He’s asking for Nora.",'captain');
   if(intent==='pull'){
     const win=s.intervened?'before-the-cut':s.signature?'your-signal':'safe-ashore';
     return finish(win,(s.intervened?'You stopped that blade just in time. ':'I’m on deck. ')+
       (s.signature?'I kept tapping your signal. ':'I heard you through the wire. ')+
       (s.frightened?'Nora says you were scared too. You still stayed. ':s.calm?'Nora said you stayed with her. ':'')+'Tell my sister I saved Dad’s radio.'+home());
   }
   return say('I can feel him. Say pull him up to save him and the radio, or cut the line.','captain');
 }
 if(s.stage==='evidence'||s.stage==='ready'){
   if(isCancel){s.stage='search';s.pending=null;s.proven=[];return say('Standing by. No boat has left. '+next(s),'captain')}
   if(s.stage==='evidence'){
     const match=proof(s,raw);
     if(match.length<2)return say('Give me two things you actually heard. Try the bells, the shore or the power. Say cancel to check again.','captain');
     s.proven=match;s.stage='ready';
     const fits=H.candidates(s).includes(s.pending);
     return say('Course set for '+station(s.pending)+'. '+(fits?'That fits. ':'That contradicts the clues. ')+
       'Say confirm to launch or cancel to turn back.','captain');
   }
   if(intent!=='confirm'||options.repeatDestination)return say('Orders for '+station(s.pending)+'. Say confirm to launch or cancel to change course.','captain');
   s.pick=s.pending;s.pending=null;
   if(s.pick!==s.answer)return finish('diverted','Empty station. A fishing crew found Eli at '+station(s.answer)+'. We got there too late to save his boat.','captain');
   s.stage='cable';return say('Reed here. At '+station(s.pick)+'. A cable is caught round the propeller. Tell me to stop if you hear anything. I’m getting the shears. Should I cut the cable, or stop and listen?','captain');
 }
 if(intent==='message')return say("I can pass him one thing. Do you want me to put the kettle on or leave the porch light on?");
 if(intent==='lamp'||intent==='tea'){
   s.promise=intent;
   return say((intent==='tea'?"I’ll tell him the kettle’s on. He takes his tea so strong the spoon stands up. ":"I’ll leave the porch light on. He always counts the flashes on his way home. ")+next(s));
 }
 if(intent==='coat')return say((s.calm?"The yellow one, yes. ":"He left his yellow coat here. ")+"He stitched a silver fish on the sleeve so I could spot him in the dark. "+next(s));
 if(intent==='dad'){s.dadAsked=true;return say((state.dadAsked?"Dad taught us to tap so we could talk when the aerial failed. ":"Dad built that radio from a biscuit tin. He let us stay up late to hear ships coming in. ")+next(s))}
 if(intent==='swim')return say((s.bank?"His taps are steady. ":"He used to swim across this bay. ")+"But the tide’s going out fast. "+next(s));
 if(intent==='scared'){
   s.frightened=true;return say((state.calm?"You stayed with me. My turn now. ":"You're not on your own. ")+"Just follow my voice. "+next(s));
 }
 if(intent==='comfort')return say(state.calm?'I’m still here. I can do this. '+next(s):'Okay. One breath. Thank you. His yellow coat is hanging by the door. He went out without it. '+next(s));
 if(intent==='voice'||intent==='eli'){s.heardEli=true;return say('Nora? It’s Eli. Water’s in the exchange. Dad’s old radio is still working. If my voice goes, I’ll tap the line. Listen for the bells.','eli')}
 if(intent==='captain')return say('Reed here. Only one boat. We need two clues and your say-so before we move. '+next(s),'captain');
 if(intent==='help'||intent==='hint'){
   if(s.echo!==null)return say(s.composing?'Give me three knocks. One short, two long.':'Copy '+H.rhythm(s.pattern)+'. One for short and two for long.');
   return say((signals(s).length?'We heard '+signals(s).join(', ')+'. ':'')+(H.candidates(s).length===1?'One match. Say send to '+station(H.candidates(s)[0])+'.':next(s)));
 }
 if(!s.tape&&!s.contact&&!s.log&&intent==='confirm')return step(state,'play tape');
 if(/^send[0-3]$/.test(intent)){
   if(signals(s).length<2||H.candidates(s).length!==1)return say('I can’t risk the crew on a guess. '+next(s),'captain');
   s.echo=null;s.composing=false;s.pending=Number(intent.slice(-1));s.stage='evidence';
   return say('Reed here. You want '+station(s.pending)+'. What puts him there? Tell me two clues together. The bell, the shore or the power source.','captain');
 }
 if(intent==='confirm')return say('No course set. '+next(s));
 if(intent==='other')return say((options.interrupted?'I’ll stop. ':'I lost part of that. ')+next(s));
 const q=H.step(state,intent==='hold'?'cancel':intent,options.tone);
 Object.assign(s,q,{interrupted:!!options.interrupted,calm:s.calm,hurried:s.hurried,speaker:'nora'});
 if(intent==='tape'){
  const two=H.sites[s.answer].bell===2;
  return say((s.calm?'Steady now. ':s.hurried?'Quickly. ':'')+(two?'Two bells. Dry Dock or Ferry Gate. ':'One bell. North Light or Salt Mill. ')+next(s));
 }
 if(intent==='log')return say((H.sites[s.answer].power==='steam'?'Only steam lines had power. Salt Mill and Dry Dock. ':'Only batteries worked. North Light and Ferry Gate. ')+next(s));
 if(s.contact&&intent==='shore')return say('He can only answer yes or no. Ask him if he is on the west shore, or press four.');
 if(s.contact&&!state.contact)return say('Two quick taps. He can hear you. Ask him if he’s on the west shore, or the east. Four for west, six for east.');
 if(s.contact&&['west','east'].includes(intent))return say((s.bank===intent?'Two short knocks. Yes. ':'A long knock. No. ')+
   'He’s on the '+s.bank+' shore. '+(!s.tape?'Ask for the tape. ':!s.signature?'Say my signal or press seven to give him your own rhythm. ':'')+
   (H.candidates(s).length===1?'You can also say send to '+station(H.candidates(s)[0])+'.':''));
 if(s.signature&&state.composing&&!s.composing&&intent.startsWith('tap'))return say('He has your signal. Listen for it when the boat arrives. '+(H.candidates(s).length===1?'Say send to '+station(H.candidates(s)[0])+'.':next(s)));
 return s;
}
function actions(s){
 if(s.outcome)return [['New case','new case'],['Replay ending','repeat']];
 if(s.stage==='cable')return [['Stop & listen','stop'],['Cut cable','cut the cable']];
 if(s.stage==='quiet')return [['Pull him up','pull him up'],['Use lifeboat','cut it']];
 if(s.stage==='ready')return [['Confirm launch','confirm'],['Cancel','cancel']];
 if(s.stage==='evidence'){
    const truth=evidence(s);
    const decoy=truth.replace(/west|east|steam|battery/,w=>({west:'east',east:'west',steam:'battery',battery:'steam'})[w]);
    const options=(s.answer+s.turn)%2?[truth,decoy]:[decoy,truth];
    return [...options.map(text=>[text,text]),['Cancel','cancel']];
 }
 if(s.echo!==null)return [['1 · Short','1'],['2 · Long','2'],[s.composing?'Start again':'Replay',s.composing?'my signal':'knock back'],['Cancel','cancel']];
 const out=[];
 if(!s.tape)out.push(['Play tape','play tape']);
 if(!s.heardEli)out.push(['Hear Eli','play his voice']);
 if(s.tape&&!s.contact)out.push(['Knock back','knock back']);
 if(s.contact&&!s.bank)out.push(['4 · West','west'],['6 · East','east']);
 if(s.contact&&!s.signature)out.push(['7 · My signal','my signal']);
 if(H.candidates(s).length===1){const n=station(H.candidates(s)[0]);out.push(['Send to '+n,'send to '+n])}
 if(!s.log)out.push(['Power log','power log']);
 if(!s.calm)out.push(['Reassure Nora','stay with me']);
 if(s.tape)out.push(['Replay tape','play tape']);
 return out;
}
function chart(s){
 return {stage:s.stage,speaker:s.speaker,turn:s.turn,selected:s.pending??s.pick??null,possible:s.outcome?[s.answer]:H.candidates(s),
  bells:s.tape?H.sites[s.answer].bell:null,power:s.log?H.sites[s.answer].power:null,bank:s.bank,contact:s.contact,
  ending:s.ending,knownSignal:!!s.signature,intervened:s.intervened};
}
return {begin,parse,step,chart,actions,cast,stageNames,greeting,signals,evidence,proof,clean};
});

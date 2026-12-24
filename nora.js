'use strict';
(() => {
 const el=id=>document.getElementById(id);
 const panel=el('nora'), text=el('nora-text'), speak=el('nora-speak'), call=el('nora-call');
 const status=s=>{el('nora-feedback').textContent=s};
 let recognition=null, round=0, stopCall=()=>{}, checkLine=()=>{}, calling=false;
 const Recognizer=window.SpeechRecognition || window.webkitSpeechRecognition;
 function cancelSpeech(){
   const prev=recognition;
   recognition=null;
   if(prev){clearTimeout(prev.timer);try{prev.abort()}catch{}}
   speak.textContent='Speak a command';
   call.disabled=false;
 }
 function exit(){
   round++;cancelSpeech();stopCall('');
   if(panel.open)panel.close();
 }
 el('talk').onclick=async()=>{
   document.dispatchEvent(new Event('nora:pause'));
   const id=++round;
   status('');text.value='';speak.hidden=true;call.hidden=true;
   const info=el('speech-info');
   info.textContent='Type a message. Local voice commands need a browser with offline English speech recognition.';
   panel.showModal();el('nora-close').focus();
   checkLine(id);
   if(!window.isSecureContext||!Recognizer||typeof Recognizer.available!=='function'||!('processLocally' in Recognizer.prototype))return;
   try{
     const available=await Recognizer.available({langs:['en-US'],processLocally:true});
     if(round!==id||calling||!panel.open)return;
     if(available==='available'){
       speak.hidden=false;
       info.textContent='Speak one English command on this device. Review the words before sending. The replies follow the written story.';
     }else if(available==='downloadable'||available==='downloading'){
       info.textContent='Voice commands need the browser’s offline US English pack. Type below to play without it.';
     }
   }catch{}
 };
 el('nora-close').onclick=exit;
 panel.oncancel=e=>{e.preventDefault();exit()};
 panel.onclose=()=>{if(!panel.open){cancelSpeech();stopCall('')}};
 window.addEventListener('pagehide',exit);
 el('nora-form').onsubmit=e=>{
   e.preventDefault();
   const value=text.value.trim();
   if(calling||!value)return;
   exit();document.dispatchEvent(new CustomEvent('nora:message',{detail:value}));
   el('heard').scrollIntoView({block:'nearest'});
 };
 speak.onclick=()=>{
   if(calling)return;
   if(recognition){cancelSpeech();status('Stopped listening.');return}
   try{
     const mic=new Recognizer();
     mic.lang='en-US';mic.processLocally=true;mic.continuous=false;mic.interimResults=false;
     if(mic.processLocally!==true)throw Error();
     recognition=mic;
     mic.onresult=e=>{
       if(recognition!==mic)return;
       text.value=String(e.results?.[0]?.[0]?.transcript||'').trim().slice(0,240);
       cancelSpeech();status('Check the words, then press Send.');text.focus()
     };
     mic.onerror=e=>{
       if(mic!==recognition)return;
       cancelSpeech();status(e.error==='not-allowed'?'Microphone access was denied. You can type instead.':'No clear command. Try again or type below.');
     };
     mic.onend=()=>{if(recognition===mic){cancelSpeech();status('No command heard. Try again or type below.')}};
     mic.timer=setTimeout(()=>{if(recognition===mic){cancelSpeech();status('Listening timed out.')}},15000);
     status('Listening on this device…');call.disabled=true;speak.textContent='Stop listening';mic.start();
   }catch{cancelSpeech();status('Local listening is unavailable. Please type your message.')}
 };
 /* VOICE_SERVER_BEGIN */
 if(!/^https?:$/.test(location.protocol))return;
 const line=el('nora-line'),badge=el('nora-badge'),during=el('nora-during'),mode=el('nora-mode');
 const mute=el('nora-mute'),timer=el('nora-timer'),pad=el('nora-pad');
 const unavailable=()=>{
   call.hidden=true;badge.textContent='Offline';line.textContent='Live calling is offline. You can still play this case here.';
 };
 let current=null,sdk=null;
 function loadSDK(){
   if(!sdk)sdk=new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     script.src='/voice-sdk.js';
     script.onload=()=>window.Twilio?.Device?resolve(window.Twilio.Device):reject(Error());
     script.onerror=()=>reject(Error());
     document.head.append(script);
   }).catch(e=>{sdk=null;throw e});
   return sdk;
 }
 checkLine=async id=>{
   unavailable();
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)return;
   try{
     const r=await fetch('/browser/status',{cache:'no-store',signal:AbortSignal.timeout(4000)});
     const state=r.ok&&await r.json();
     if(!state?.enabled||round!==id||!panel.open)return;
     call.hidden=false;badge.textContent='Available';
     line.textContent='Start a separate six-minute case with Nora. Twilio processes your microphone audio and AI interprets some phrases. Avoid personal information. Your browser case will stay here.';
   }catch{}
 };
 function end(message){
   const s=current;if(!s)return;
   current=null;calling=false;
   clearTimeout(s.timeout);clearInterval(s.tick);s.controller.abort();
   try{s.call?.disconnect()}catch{}
   try{s.device?.destroy()}catch{}
   mode.hidden=false;during.hidden=true;call.disabled=false;
   status(message);
 }
 stopCall=end;
 const on=s=>current===s;
 function fail(s,e){
   if(!on(s))return;
   const blocked=e?.code===31208||e?.name==='NotAllowedError';
   end(blocked?'Microphone permission was denied. Type instead or allow it and retry.':'The voice line could not connect. You can still play this case here.');
 }
 for(const n of '123456789*0#'){
   const key=document.createElement('button');key.textContent=n;key.type='button';
   key.onclick=()=>{const s=current;if(s?.active)try{s.call.sendDigits(n)}catch{fail(s)}};
   pad.append(key);
 }
 el('nora-end').onclick=()=>end('Call ended. Your original case is unchanged.');
 mute.onclick=()=>{
   const s=current;if(!s?.active)return;
   try{s.call.mute(!s.muted);s.muted=!s.muted;
     mute.textContent=s.muted?'Unmute':'Mute';mute.setAttribute('aria-pressed',String(s.muted))
   }catch{fail(s)}
 };
 call.onclick=async()=>{
   if(calling||call.hidden||recognition)return;
   const s={controller:new AbortController(),muted:false,active:false};
   current=s;calling=true;mode.hidden=true;during.hidden=false;mute.disabled=true;pad.hidden=true;
   mute.textContent='Mute';mute.setAttribute('aria-pressed','false');status('');
   timer.textContent='Connecting to Greyhaven…';el('nora-end').focus();
   s.timeout=setTimeout(()=>{if(on(s))end('The call timed out. Try again later.')},35000);
   try{
     const Device=await loadSDK();
     if(!on(s))return;
     if(Device.isSupported===false)return end('This browser does not support voice calls.');
     const r=await fetch('/browser/token',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',cache:'no-store',signal:s.controller.signal});
     if(!on(s))return;
     if(!r.ok)return end(r.status===429?'The line is busy. Please try later.':'Calling is temporarily unavailable.');
     const {token}=await r.json();
     if(!on(s))return;
     if(!token)throw Error();
     s.device=new Device(token,{edge:'roaming',logLevel:'error',allowIncomingWhileBusy:false});
     s.device.on('error',e=>fail(s,e));
     const conn=await s.device.connect({rtcConstraints:{audio:true}});
     if(!on(s)){conn.disconnect();return}
     s.call=conn;
     const finish=()=>{if(on(s))end('Call ended. Your original case is unchanged.')};
     for(const ev of ['disconnect','cancel','reject'])conn.on(ev,finish);
     conn.on('error',e=>fail(s,e));
     conn.on('reconnecting',()=>{if(on(s))status('Reconnecting…')});
     conn.on('reconnected',()=>{if(on(s))status('')});
     function accepted(){
       if(!on(s)||s.active)return;
       s.active=true;clearTimeout(s.timeout);pad.hidden=false;mute.disabled=false;
       const from=Date.now();
       const tick=()=>{
         const n=Math.floor((Date.now()-from)/1000);
         if(n>=360)return finish();
         timer.textContent='Connected  ·  '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+'  /  6:00';
       };tick();s.tick=setInterval(tick,1000);
     }
     conn.on('accept',accepted);
     const phase=conn.status?.();
     if(phase==='open')accepted();if(phase==='closed')finish();
   }catch(e){fail(s,e)}
 };
 /* VOICE_SERVER_END */
})();

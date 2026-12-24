'use strict';
const {randomBytes}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');

function setupBrowserVoice(env, config, twilio) {
 if(env.ENABLE_BROWSER_CALLS!=='1')return null;
 const key=env.TWILIO_API_KEY_SID,secret=env.TWILIO_API_KEY_SECRET,app=env.TWILIO_TWIML_APP_SID;
 if(!/^SK[a-f0-9]{32}$/i.test(key)||!secret?.trim()||!/^AP[a-f0-9]{32}$/i.test(app))
   throw Error('Browser calling needs a Twilio API key, secret and dedicated TwiML app.');
 const AccessToken=twilio.jwt.AccessToken;
 const sdk=fs.readFileSync(path.join(__dirname,'node_modules','@twilio','voice-sdk','dist','twilio.min.js'));
 return browserLine(sdk,identity=>{
   const token=new AccessToken(config.account,key,secret,{identity,ttl:90});
   token.addGrant(new AccessToken.VoiceGrant({outgoingApplicationSid:app,incomingAllow:false}));
   return token.toJwt();
 });
}
function browserLine(sdk,issue,now=Date.now){
 // Globally bound issuance per single server process. Limit charges at the provider too.
 const tickets=new Map(),times=[];
 function sweep(){
   const at=now();
   for(const [id,exp] of tickets)if(exp<=at)tickets.delete(id);
   while(times.length&&times[0]<=at-3600000)times.shift();
 }
 return {sdk,
   grant(){
     sweep();
     if(times.length>=20||times.filter(x=>x>now()-60000).length>=3)return null;
     const id='radio_'+randomBytes(16).toString('hex');
     const token=issue(id);tickets.set('client:'+id,now()+90000);times.push(now());return token;
   },
   claim(from){sweep();return tickets.delete(from)}
 };
}
module.exports={setupBrowserVoice,browserLine};


'use strict';
// Make the self-contained browser edition. Keep all phone handlers server-side.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8').replace(/\r\n/g,'\n');
const hashes=[];
function pack(file){
 let src=read(file);
 if(file==='console.js'){
  src=src.replace(/^const online=.*;$/m,'')
    .replace(/async function post\(path,key\)[\s\S]*?(?=window.addEventListener\('pagehide')/,'')
    .replace(/This rehearsal uses text,[^']+/, 'Type or use the buttons. Talk to Nora can also transcribe one command on supported devices. Turn sound on for bells, knocks and device voices where available. The browser edition uses written dialogue, without a live AI call.')
    .replace(/Nothing is shared with the phone service\.[^']+/, 'Choose Forget signal to erase it. Your dialogue stays on this page.')
    .replaceAll('Offline rehearsal','Browser edition').replaceAll('LOCAL GAME · OPTIONAL VOICE','BROWSER EDITION · OPTIONAL VOICE');
 }
 if(file==='nora.js')src=src.replace(/\/\* VOICE_SERVER_BEGIN \*\/[\s\S]*?\/\* VOICE_SERVER_END \*\//,'');
 if(/<\/script|\bfetch\(|\bWebSocket\b|TWILIO_AUTH_TOKEN|OPENAI_API_KEY/i.test(src))throw Error('Unexpected content in '+file);
 hashes.push("'sha256-"+createHash('sha256').update(src).digest('base64')+"'");
 return '<script>'+src+'</script>';
}
const bundled=['case.js','tape.js','story.js','map.js','console.js','nora.js'].map(pack).join('\n');
const html=read('index.html')
 .replace(/<script defer src="[^"]+"><\/script>/g,'')
 .replace('<link rel="stylesheet" href="coast.css">',()=>'<style>'+read('coast.css')+'</style>')
 .replace("script-src 'self'","script-src "+hashes.join(' ')).replace("connect-src 'self'","connect-src 'none'")
 .replace('<title>', '<meta name="description" content="A three-minute radio mystery. Find a missing lineman using four stations, a tape, and three knocks. Play in your browser with optional sound."><title>')
 .replaceAll('Offline rehearsal','Browser edition').replaceAll('LOCAL GAME · OPTIONAL VOICE','BROWSER EDITION · OPTIONAL VOICE')
 .replace('Enable JavaScript to play this offline radio drama.','Enable JavaScript to play this radio drama.')
 .replace('</body>',()=>bundled+'\n</body>');
if(/<script[^>]* src=|\/bridge\/|show chart|Live phone chart|\bfetch\(/.test(html))throw Error('Check browser-only build');
const dir=path.join(__dirname,'dist');
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,'index.html'),html);
console.log('Built dist/index.html without server calls or credentials.');

'use strict';
// A fictional chart drawn at the current device scale. Coordinates are normalized.
window.Coast=(()=>{
 const sites=[[.212,.237],[.788,.237],[.212,.77],[.788,.77]];
 const canvas=document.querySelector('#water'),ctx=canvas.getContext('2d'),base=document.createElement('canvas'),m=document.querySelector('#meter').getContext('2d');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let view=null,w=0,h=0,d=1,last=-100,spoken=0,hit=0,stamp='',trails=[];
 const path=(c,points,color,size=1,fill=false)=>{
   c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
   if(fill){c.closePath();c.fillStyle=color;c.fill()}else{c.lineWidth=size;c.strokeStyle=color;c.stroke()}
 };
 const dot=(c,x,y,r,color,solid=true)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(solid){c.fillStyle=color;c.fill()}else{c.lineWidth=1;c.strokeStyle=color;c.stroke()}};
 function land(){
   const c=base.getContext('2d');c.setTransform(d,0,0,d,0,0);
   let seed=442;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
   const bg=c.createRadialGradient(w*.51,h*.44,3,w*.51,h*.44,w*.66);
   bg.addColorStop(0,'#1b5559');bg.addColorStop(.54,'#0b3038');bg.addColorStop(1,'#081f27');
   c.fillStyle=bg;c.fillRect(0,0,w,h);
   for(let j=0;j<3000;j++){const x=rand()*w,y=rand()*h;path(c,[[x,y],[x+rand()*13,y-rand()*2]],'rgba(184,247,247,'+rand()*.10+')',.7)}
   for(let side=0;side<2;side++){
     c.save();if(side){c.translate(w,0);c.scale(-1,1)}
     const edge=[];
     for(let i=0;i<=250;i++){
       const t=i/250,y=t*h;
       const x=w*(.15+.075*Math.sin(10*t+.5+side)+.04*Math.cos(35*t+side)+.027*Math.sin(64*t+side)+.01*Math.sin(160*t)+.015*rand());
       edge.push([x,y]);
     }
     for(const k of [53,34,20,10,3])path(c,edge.map(([x,y])=>[x+k*(1+.12*Math.sin(.09*y)),y]),'#85cfbd30',.8);
     c.save();path(c,[[0,0],...edge,[0,h]],'#203e3d',0,true);c.clip();
     for(let j=0;j<110;j++)dot(c,rand()*w*.3,rand()*h,rand()*21,'rgba(93,150,115,.09)');
     for(let road=0;road<3;road++)path(c,edge.filter((_,i)=>i%8===0).map(([x,y])=>[x-15-road*21,y]),'#a9cdae3a',1.35);
     for(let j=0;j<620;j++){
       const x=rand()*w*.29,y=rand()*h;
       c.fillStyle=rand()<.29?'#0e2929':'#406061';c.fillRect(x,y,2+rand()*7,2+rand()*4);
       if(rand()<.26){c.shadowBlur=8;c.shadowColor='#ffe492';c.fillStyle='#ffcc83';c.fillRect(x,y,1.8,1.2);c.shadowBlur=0}
     }
     c.restore();path(c,edge,'#7aaca0af',1.25);
     for(const j of [24,76,91,140,161,194,211]){
       const [x,y]=edge[j],end=x+rand()*w*.055+6;
       path(c,[[x-5,y],[end,y+3]],'#5d7568',4);dot(c,end,y+3,1.45,'#fdb474')
     }
     c.restore();
   }
   for(let i=0;i<9;i++){
     const x=(.28+rand()*.46)*w,y=(i%2?.88:.02)*h+rand()*h*.09;
     const a=rand()*8+2;const p=Array.from({length:17},(_,k)=>[x+Math.sin(k*.37)*(1+rand())*a,y+Math.cos(k*.37)*a*.62]);
     path(c,p,'#46675c',1,true);path(c,p,'#91b7a3aa',1);
   }
   c.save();c.translate(w/2,h/2);
   for(let i=-14;i<=14;i++){
     path(c,[[i*40,-h],[i*40,h]],'#97d6d21f',.7);
     path(c,[[-w,i*40],[w,i*40]],'#97d6d21f',.7);
   }
   const radius=Math.min(w*.31,h*.48);
   for(let i=1;i<=4;i++)dot(c,0,0,radius*i/4,'#aae8d345',false);
   for(let i=0;i<120;i++){
     c.rotate(Math.PI/60);path(c,[[0,radius-1],[0,radius+(i%10?2:7)]],'#86d8ce66',1)
   }
   c.font='11px Consolas,monospace';c.textAlign='center';c.fillStyle='#a3d7c9';c.fillText('N',0,-radius+17);
   path(c,[[0,-radius+21],[-4,-radius+31],[0,-radius+28],[4,-radius+31]],'#9cdac7',1,true);
   c.restore();
   trails=Array.from({length:95},()=>[rand()*w,rand()*h,rand()*23+12,rand()*120+60]);
 }
 function redraw(now){
   if(!view||!w||!h)return;
   const c=ctx;c.setTransform(d,0,0,d,0,0);c.drawImage(base,0,0,w,h);
   const cx=w/2,cy=h/2,time=reduce.matches?0:now/1000;
   const radar=time*.61-1.4;
   c.save();c.translate(cx,cy);c.rotate(radar);
   const r=Math.min(h*.48,w*.31);
   for(let i=0;i<32;i++){c.beginPath();c.moveTo(0,0);c.arc(0,0,r,-i*.022,-(i-1)*.022);c.closePath();c.fillStyle='rgba(100,249,212,'+(32-i)*.004+')';c.fill()}
   path(c,[[0,0],[r,0]],'#85e5cb95',1.2);c.restore();
   for(const [x,y,n,speed]of trails){
     const a=(y+time*speed)%(h+60)-30,b=(x+w-(time*speed*.26)%w)%w;
     path(c,[[b,a],[b-n*.2,a+n*.4]],'#cdfbff26',.7)
   }
   const travel=view.selected!==null&&['quiet','cable','closed'].includes(view.stage);
   let x=cx,y=cy,angle=.48;
   if(view.selected!==null){
     const [a,b]=sites[view.selected];const tx=a*w,ty=b*h;
     const destX=tx+(tx<cx?1:-1)*Math.min(w*.085,56),destY=ty+(ty<cy?1:-1)*42;
     const p=travel?(reduce.matches?1:Math.min(1,(now-hit)/1950)):0;
     const route=f=>[cx+f*(destX-cx)+Math.sin(f*Math.PI)*w*.025,cy+f*(destY-cy)];
     const points=Array.from({length:41},(_,k)=>route(k/40));
     c.setLineDash([4,4]);path(c,points,'#ffc57a',1.8);c.setLineDash([]);
     if(p>0)path(c,points.slice(0,1+Math.round(40*p)),'#ffc57a',2.2);
     [x,y]=route(Math.max(0,p));const t2=route(p+.01);angle=Math.atan2(t2[1]-y,t2[0]-x)+Math.PI*.5;
   }
   c.save();c.translate(x,y);c.rotate(angle);
   dot(c,0,0,13+Math.sin(time*3), '#ffb46255',false);
   c.shadowBlur=11;c.shadowColor='#ffb767';
   path(c,[[0,-10],[5,1],[4,8],[-4,8],[-5,1]],'#ffd8a0',1,true);c.restore();
   const playing=performance.now()<spoken;
   m.clearRect(0,0,218,80);
   for(let i=0;i<34;i++){
     const ht=(playing?31:12)*(.25+.75*Math.abs(Math.sin(i*.68+time*3.5)*Math.cos(i*.32-time*2)))+2;
     m.fillStyle=playing?'#ffcc91':'#6fafa4';m.fillRect(i*6.5,40-ht,3,ht*2);
   }
 }
 function resize(){
   const dim=canvas.getBoundingClientRect();w=dim.width;h=dim.height;d=Math.min(devicePixelRatio||1,2);
   if(!w||!h)return;
   base.width=canvas.width=Math.round(w*d);base.height=canvas.height=Math.round(h*d);land();redraw(performance.now())
 }
 new ResizeObserver(resize).observe(canvas);
 function animate(t){if(!reduce.matches&&!document.hidden&&t-last>41){redraw(t);last=t}requestAnimationFrame(animate)}requestAnimationFrame(animate);
 return {sites,update(x){const k=x.selected+'-'+Number(['quiet','cable','closed'].includes(x.stage));if(k!==stamp){stamp=k;hit=performance.now()}view=x;redraw(performance.now())},audio(ms){spoken=performance.now()+ms}};
})();

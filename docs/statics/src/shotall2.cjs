const {chromium}=require('playwright');const fs=require('fs');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1350}});
const issues=[];
for(const f of fs.readdirSync(__dirname+'/out2').filter(x=>x.endsWith('.html'))){await p.goto('file://'+__dirname+'/out2/'+f);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
 const o=await p.evaluate(()=>{const r=[];const top=document.querySelector('.top'),card=document.querySelector('.card,.paper'),note=document.querySelector('.note ol'),sig=document.querySelector('.sig');
  if(top&&card){const a=top.getBoundingClientRect(),c=card.getBoundingClientRect();if(a.bottom>c.top-10)r.push('headline overlaps card '+Math.round(a.bottom)+'>'+Math.round(c.top));}
  if(note&&sig){if(note.getBoundingClientRect().bottom>sig.getBoundingClientRect().top-10)r.push('notes overlap sig');}
  const foot=document.querySelector('.foot,.bar'); if(card&&foot&&card.getBoundingClientRect().bottom>foot.getBoundingClientRect().top-10)r.push('card overlaps foot');
  return r;});
 if(o.length)issues.push(f+': '+o.join('; '));
 await p.screenshot({path:__dirname+'/out2/'+f.replace('.html','.png')});}
console.log(issues.join('\n')||'no overlaps');await b.close();})();

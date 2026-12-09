const {chromium}=require('playwright');const fs=require('fs');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1350}});
const only=process.argv[2]; const issues=[];
for(const f of fs.readdirSync(__dirname+'/out3').filter(x=>x.endsWith('.html')&&(!only||x.startsWith(only)))){await p.goto('file://'+__dirname+'/out3/'+f);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(200);
 const o=await p.evaluate(()=>{const r=[];const h=document.querySelector('.h').getBoundingClientRect(),w=document.querySelector('.what').getBoundingClientRect(),g=document.querySelector('.get').getBoundingClientRect(),ph=document.querySelector('.ph').getBoundingClientRect(),bar=document.querySelector('.bar').getBoundingClientRect();
  if(h.bottom>w.top-16)r.push('headline hits body '+Math.round(h.bottom)+'>'+Math.round(w.top));if(h.bottom>ph.top-10)r.push('headline hits phone');const ww=document.querySelector('.what').getBoundingClientRect();if(ww.bottom>g.top-10)r.push('what hits list');if(g.bottom>bar.top-10)r.push('list hits bar '+Math.round(g.bottom));if(ph.bottom>bar.top+30)r.push('phone hits bar '+Math.round(ph.bottom));return r;});
 if(o.length)issues.push(f+': '+o.join('; '));await p.screenshot({path:__dirname+'/out3/'+f.replace('.html','.png')});}
console.log(issues.join('\n')||'no overlaps');await b.close();})();

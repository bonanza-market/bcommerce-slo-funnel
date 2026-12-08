import fs from 'node:fs'; import {D} from './data.mjs';
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const r1=fs.readFileSync('c1-receipt.html','utf8'), r2=fs.readFileSync('c2-notes.html','utf8'), r3=fs.readFileSync('c3-plan.html','utf8');
const css=h=>h.slice(0,h.indexOf('</style>')+8);
fs.mkdirSync('out',{recursive:true});
for(const [k,d] of Object.entries(D)){
  const r=d.r;
  fs.writeFileSync(`out/${k}-R.html`, css(r1).replace('<head>','<head><base href="../">')+`</head><body>
<div class="top"><div class="h" style="font-size:${r.h.replace(/<[^>]+>/g,'').length>34?80:92}px">${r.h}</div></div>
<div class="paper"><div class="c">${esc(r.store)}</div><div class="c" style="font-size:22px;font-weight:400;letter-spacing:1px;margin-top:6px">${esc(r.sub)}</div><div class="dash"></div>
${r.lines.map(([a,b])=>`<div class="ln"><span>${esc(a)}</span><span>${esc(b)}</span></div>`).join('')}
<div class="dash"></div>${r.tot?`<div class="ln tot"><span>${r.tot[0]}</span><span>${r.tot[1]}</span></div><div class="dash"></div>`:''}
<div class="left"><span>${r.last}</span><span>?</span></div></div>
<div class="sample">Sample</div><div class="bar"><p>Find your biggest leak. <b>$47</b></p><img src="logo-white.png" alt=""></div></body></html>`);
  const n=d.n; const L=n.t.length;
  fs.writeFileSync(`out/${k}-F.html`, css(r2).replace('<head>','<head><base href="../">')+`</head><body>
<div class="status"><span>9:41</span><span>●●● ▮</span></div><div class="nav"><span>‹ Notes</span><span>Done</span></div><div class="date">Today</div>
<div class="note"><h1 style="font-size:${L>36?70:78}px">${esc(n.t)}</h1><ol>
${n.i.map((t,i)=>i===4?`<li><span>5.</span><span class="hl" style="color:#0E0E0E;width:auto">${esc(t)}</span></li>`:`<li><span>${i+1}.</span>${esc(t)}</li>`).join('')}
</ol></div><div class="sig"><p>The exact order I'd follow.<br>Founder, bCommerce360</p><img src="logo.png" alt=""></div></body></html>`);
  const p=d.p;
  fs.writeFileSync(`out/${k}-P.html`, css(r3).replace('<head>','<head><base href="../">')+`</head><body>
<img class="logo" src="logo-white.png" alt=""><div class="top"><div class="h" style="font-size:${p.h.length>28?76:88}px">${esc(p.h)} <span class="mint" style="white-space:nowrap">in order</span></div></div>
<div class="sample">Sample</div><div class="card">
${p.rows.map((rw,i)=>`<div class="row"><span class="tag ${['now','next','later'][i]}">${['NOW','NEXT','LATER'][i]}</span><p>${esc(rw[0])}<small>${esc(rw[1])}</small></p></div>`).join('')}
</div><div class="foot"><div class="price">$47<span>Instant. One time.</span></div><div class="badge"><div>No leak found?<b>$47 back</b>+ $100</div></div></div></body></html>`);
}

import fs from 'node:fs'; import {E} from './data2.mjs';
const lt=fs.readFileSync('lt-fig.html','utf8');
const head=(extra,css='')=>`<!doctype html><html><head><meta charset="utf-8"><base href="../"><link rel="stylesheet" href="base.css">${extra}<style>${css}</style></head><body>`;
const bar=`<div class="bar"><p>Find your biggest leak. <b>$47</b></p><img src="logo-white.png" alt=""></div>`;
const barCss=`.bar{position:absolute;left:0;right:0;bottom:0;height:150px;background:#0E0E0E;display:flex;align-items:center;justify-content:space-between;padding:0 72px}.bar p{color:#fff;font:600 34px Montserrat}.bar b{color:#84E3A8}.bar img{height:46px}`;
const hs=t=>t.replace(/<[^>]+>/g,'').length>44?74:t.replace(/<[^>]+>/g,'').length>32?84:92;
fs.mkdirSync('out2',{recursive:true});
for(const [k,e] of Object.entries(E)){
 // L1 bucket
 const [bh,bl,leaks]=e.b;
 fs.writeFileSync(`out2/${k}-B.html`, head('',`body{background:#E9F7EF;position:relative}.top{position:absolute;left:72px;right:72px;top:64px}${barCss}
 .lk{position:absolute;font:700 34px Montserrat;color:#D8362F;background:#fff;border:3px solid #D8362F;border-radius:14px;padding:10px 18px}`)+
 `<div class="top"><div class="h" style="font-size:${hs(bh)}px">${bh}</div></div>
 <svg style="position:absolute;left:0;top:0" width="1080" height="1350" viewBox="0 0 1080 1350">
  <g fill="#84E3A8" stroke="#167A45" stroke-width="4"><circle cx="470" cy="410" r="30"/><circle cx="560" cy="380" r="30"/><circle cx="620" cy="430" r="30"/></g>
  <g font-family="Poppins" font-weight="800" font-size="32" fill="#167A45" text-anchor="middle"><text x="470" y="421">$</text><text x="560" y="391">$</text><text x="620" y="441">$</text></g>
  <path d="M330 470 L750 470 L700 960 Q540 990 380 960 Z" fill="#fff" stroke="#0E0E0E" stroke-width="8" stroke-linejoin="round"/>
  <ellipse cx="540" cy="470" rx="210" ry="34" fill="#E9F7EF" stroke="#0E0E0E" stroke-width="8"/>
  <text x="540" y="690" text-anchor="middle" font-family="Poppins" font-weight="800" font-size="${bl.length>16?26:bl.length>12?30:36}" fill="#0E0E0E">${bl.replace(/&/g,'&amp;')}</text>
  <g fill="#D8362F"><circle cx="352" cy="720" r="10"/><path d="M330 760 q-12 26 0 40 q12 -14 0 -40z"/><circle cx="728" cy="760" r="10"/><path d="M750 800 q-12 26 0 40 q12 -14 0 -40z"/><circle cx="540" cy="975" r="10"/><path d="M540 1010 q-14 30 0 46 q14 -16 0 -46z"/></g>
 </svg>
 <div class="lk" style="left:60px;top:830px">${leaks[0]}</div><div class="lk" style="right:60px;top:870px">${leaks[1]}</div><div class="lk" style="left:50%;transform:translateX(-50%);top:1075px;white-space:nowrap">${leaks[2]}</div>
 ${bar}</body></html>`);
 // L3 phone alert
 const [ah,at,ad]=e.a;
 fs.writeFileSync(`out2/${k}-A.html`, head('',`body{background:#0E0E0E;position:relative;color:#fff}.top{position:absolute;left:72px;right:72px;top:64px}.top .h{color:#fff}
 .ph{position:absolute;left:300px;top:370px;width:480px;height:780px;background:#1c1c1c;border-radius:64px;padding:22px;box-shadow:0 0 0 3px #333}
 .sc{background:#F6F8F7;border-radius:46px;height:100%;padding:70px 30px 0;color:#0E0E0E;position:relative}
 .nt{position:absolute;left:50%;top:14px;transform:translateX(-50%);width:150px;height:34px;background:#1c1c1c;border-radius:20px}
 .sc img{height:34px;display:block;margin-bottom:28px}.sc h4{font:800 30px Poppins;margin-bottom:20px}
 .cd{background:#fff;border-radius:20px;padding:22px 22px 22px 30px;margin-bottom:18px;border-left:10px solid #ccc;font:500 24px/1.3 Montserrat;color:#555}
 .cd b{display:block;font:700 28px Montserrat;color:#0E0E0E;margin-bottom:6px}
 .cd.r{border-color:#D8362F;box-shadow:0 18px 40px rgba(216,54,47,.25);transform:scale(1.04)}.cd.r b{color:#D8362F}.cd.g{border-color:#167A45;opacity:.55}
 .sample{right:84px;top:1175px;color:rgba(255,255,255,.5)}
 .tag{position:absolute;left:0;right:0;bottom:60px;text-align:center;font:600 32px Montserrat}.tag b{color:#84E3A8}.cd.a{border-color:#E0A100;opacity:.7}`)+
 `<div class="top"><div class="h" style="font-size:${hs(ah)-6}px">${ah}</div></div>
 <div class="ph"><div class="sc"><div class="nt"></div><img src="logo.png" alt=""><h4>What we found</h4>
 <div class="cd r"><b>${at}</b>${ad}</div><div class="cd g"><b>Working: keep it</b>Your product photos are strong.</div><div class="cd a"><b>Missing</b>No email after the first order.</div></div></div>
 <div class="sample">Sample</div><div class="tag">Find your biggest leak. <b>$47 · Instant</b></div></body></html>`);
 // F3 before/after
 const [bah,bef,aft]=e.ba;
 fs.writeFileSync(`out2/${k}-BA.html`, head('',`body{background:#0E0E0E;position:relative}.top{position:absolute;left:72px;right:72px;top:64px}.top .h{color:#fff}
 .half{position:absolute;top:400px;height:520px;width:468px;border-radius:28px;padding:48px 40px}
 .l{left:56px;background:#2B2F2D;color:#AEB7B2}.r{right:56px;background:#84E3A8;color:#0E0E0E}
 .half span{font:800 30px Poppins;letter-spacing:3px;display:block;margin-bottom:40px}
 .half p{font:800 64px/1.08 Poppins;letter-spacing:-1px}
 .ar{position:absolute;left:50%;top:660px;transform:translate(-50%,-50%);width:96px;height:96px;border-radius:50%;background:#fff;color:#0E0E0E;font:800 50px Poppins;display:flex;align-items:center;justify-content:center;z-index:2}
 .sig{position:absolute;left:72px;right:72px;bottom:56px;display:flex;justify-content:space-between;align-items:center;color:#fff;font:600 30px Montserrat}.sig img{height:44px}`)+
 `<div class="top"><div class="h" style="font-size:${hs(bah)}px">${bah}</div></div>
 <div class="half l"><span>BEFORE</span><p>${bef}</p></div><div class="ar">→</div><div class="half r"><span>AFTER</span><p>${aft}</p></div>
 <div class="sig"><span>The exact order I'd follow. <b style="color:#84E3A8">$47</b></span><img src="logo-white.png" alt=""></div></body></html>`);
 // P1 product mockup
 fs.writeFileSync(`out2/${k}-M.html`, head('<link rel="stylesheet" href="funnel.css">',`body{background:#0E0E0E;position:relative;width:1080px;height:1350px;overflow:hidden}.top{position:absolute;left:72px;right:72px;top:64px}.top .h{color:#fff}
 .stage{position:absolute;left:60px;top:400px;width:620px;transform:scale(1.55);transform-origin:top left}
 .stage .lt{margin:0;padding-right:64px}
 .pt{position:absolute;right:64px;bottom:200px;background:#84E3A8;color:#0E0E0E;border-radius:24px;padding:22px 34px;font:800 80px/1 Poppins;transform:rotate(-4deg)}
 .pt small{display:block;font:700 26px Montserrat;margin-top:8px}
 .sample{left:72px;bottom:150px;color:rgba(255,255,255,.5)}
 .tag{position:absolute;left:72px;bottom:64px;color:#fff;font:600 32px Montserrat}`)+
 `<div class="top"><div class="h" style="font-size:${e.m.replace(/<[^>]+>/g,'').length>34?70:hs(e.m)}px">${e.m}</div></div>
 <div class="stage">${lt}</div><div class="pt">$47<small>Instant 90-day plan</small></div>
 <div class="sample">Sample</div><div class="tag">Your Growth Blueprint · <span style="color:#84E3A8">bCommerce360</span></div></body></html>`);
 // P3 badge
 fs.writeFileSync(`out2/${k}-G.html`, head('',`body{background:#0E0E0E;position:relative;color:#fff}.logo{position:absolute;left:72px;top:64px;height:50px}
 .top{position:absolute;left:72px;right:72px;top:170px;text-align:center}.top .h{color:#fff}
 .bd{position:absolute;left:50%;top:430px;transform:translateX(-50%);width:640px;height:640px;border-radius:50%;border:14px solid #84E3A8;box-shadow:0 0 0 18px #0E0E0E,0 0 0 24px #167A45;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
 .bd .k{font:700 26px Montserrat;letter-spacing:2px;color:#84E3A8}.bd .big{font:800 150px/1 Poppins;letter-spacing:-4px;margin:16px 0 6px}.bd .p{font:800 70px Poppins;color:#84E3A8}
 .ft{position:absolute;left:72px;right:72px;bottom:64px;text-align:center;font:600 32px/1.4 Montserrat;color:#AEB7B2}.ft b{color:#fff}`)+
 `<img class="logo" src="logo-white.png" alt=""><div class="top"><div class="h" style="font-size:${hs(e.g)-10}px">${e.g}</div></div>
 <div class="bd"><div class="k">PROFIT LEAK GUARANTEE</div><div class="big">$47</div><div class="k" style="color:#fff">BACK</div><div class="p">+ $100</div></div>
 <div class="ft"><b>Growth Blueprint · $47</b><br>Instant 90-day plan for your store</div></body></html>`);
}

import fs from 'node:fs'; import {C} from './data3.mjs';
const css=`@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Montserrat:wght@500;600;700;800&display=swap');
*{box-sizing:border-box;margin:0;padding:0}html,body{width:1080px;height:1350px;overflow:hidden}
body{background:#fff;font-family:Montserrat,sans-serif;color:#0E0E0E;position:relative;-webkit-font-smoothing:antialiased}
.tag{position:absolute;left:64px;top:56px;background:#0E0E0E;color:#84E3A8;font:800 30px Montserrat;letter-spacing:1px;text-transform:uppercase;padding:14px 26px;border-radius:999px}
.logo{position:absolute;right:64px;top:66px;height:40px}
.h{position:absolute;left:64px;right:64px;top:150px;font:800 var(--hs)/1.03 Poppins;letter-spacing:-2px}
.red{color:#D8362F}
.body{position:absolute;left:64px;width:520px;top:var(--wt)}.what{font:700 38px/1.25 Montserrat}
.what b{background:#84E3A8;padding:0 6px;border-radius:6px}
.get{margin-top:34px;list-style:none}
.get li{display:flex;gap:18px;align-items:flex-start;font:800 40px/1.15 Montserrat;margin-bottom:30px}
.get i{flex:0 0 46px;height:46px;border-radius:50%;background:#167A45;position:relative;margin-top:-2px}
.get i:after{content:"";position:absolute;left:16px;top:9px;width:11px;height:21px;border:solid #fff;border-width:0 6px 6px 0;transform:rotate(45deg)}
.ph{position:absolute;right:56px;top:calc(var(--wt) - 10px);width:400px;height:640px;background:#0E0E0E;border-radius:58px;padding:16px;box-shadow:0 30px 70px rgba(0,0,0,.25);transform:rotate(3deg)}
.sc{background:#F4F7F5;border-radius:44px;height:100%;padding:56px 24px 0;position:relative;overflow:hidden}
.nt{position:absolute;left:50%;top:12px;transform:translateX(-50%);width:120px;height:28px;background:#0E0E0E;border-radius:20px}
.sc img{height:26px;display:block;margin-bottom:16px}
.sc .t{font:800 22px Poppins;margin-bottom:12px}
.score{display:flex;gap:16px;align-items:center;background:#fff;border-radius:18px;padding:14px 16px;margin-bottom:12px}
.ring{width:84px;height:84px;border-radius:50%;background:conic-gradient(#E0A100 0 62%,#E6ECE8 0);display:grid;place-items:center;flex:0 0 84px}
.ring b{width:64px;height:64px;border-radius:50%;background:#fff;display:grid;place-items:center;font:800 28px Poppins}
.score p{font:600 17px/1.3 Montserrat;color:#555}.score p b{display:block;font:800 19px Montserrat;color:#0E0E0E}
.lk{background:#fff;border-left:9px solid #D8362F;border-radius:16px;padding:14px 16px;margin-bottom:12px;box-shadow:0 12px 30px rgba(216,54,47,.22)}
.lk span{font:800 15px Montserrat;letter-spacing:1.5px;color:#D8362F}.lk b{display:block;font:800 21px/1.2 Montserrat;margin:4px 0}.lk p{font:600 16px Montserrat;color:#666}
.now{background:#fff;border-radius:16px;padding:14px 16px}.now span{display:inline-block;background:#0E0E0E;color:#84E3A8;font:800 14px Montserrat;padding:4px 10px;border-radius:999px;margin-bottom:8px}
.now li{font:600 17px/1.35 Montserrat;margin-left:20px;color:#333}
.smp{position:absolute;right:70px;top:calc(var(--wt) + 650px);font:700 18px Montserrat;letter-spacing:2px;color:#9aa;text-transform:uppercase}
.bar{position:absolute;left:0;right:0;bottom:0;height:210px;background:#0E0E0E;display:flex;align-items:center;justify-content:space-between;padding:0 56px 0 64px;color:#fff}
.pr{font:800 92px/1 Poppins;letter-spacing:-3px}.pr small{display:block;font:700 24px/1.35 Montserrat;letter-spacing:0;color:#AEB7B2;margin-top:8px}.pr small b{color:#84E3A8}
.btn{background:#84E3A8;color:#0E0E0E;font:800 40px Poppins;padding:30px 40px;border-radius:20px;white-space:nowrap}`;
const plain=t=>t.replace(/<[^>]+>/g,'');
for(const [k,c] of Object.entries(C)) c.hooks.forEach((hk,i)=>{
 const n=plain(hk).length, hs=n>40?84:n>28?96:112, lines=n>40?3:2, wt=150+Math.round(hs*1.03*(n>28?Math.ceil(n/(n>40?18:15)):2))+40;
 const W=Math.min(Math.max(wt,420),520);
 fs.writeFileSync(`out3/${k}-C${i+1}.html`,`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body style="--hs:${hs}px;--wt:${W}px">
<div class="tag">For ${c.tag}</div><img class="logo" src="../logo.png" alt="">
<div class="h">${hk}</div>
<div class="body"><p class="what">Answer a few questions about your ${c.store.length>14?'store':c.store}. <b>Instantly</b> get:</p>
<ul class="get"><li><i></i>Your store score</li><li><i></i>Your #1 profit leak</li><li><i></i>Your 90-day fix plan</li></ul></div>
<div class="ph"><div class="sc"><div class="nt"></div><img src="../logo.png" alt=""><div class="t">Your Growth Blueprint</div>
<div class="score"><div class="ring"><b>62</b></div><p><b>Store score</b>3 fixes will help sales most</p></div>
<div class="lk"><span>#1 PROFIT LEAK</span><b>${c.leak[0]}</b><p>${c.leak[1]}</p></div>
<div class="now"><span>NOW</span><ol><li>Fix this first</li><li>Cut costs you don't need</li><li>Then grow</li></ol></div></div></div>
<div class="smp">Sample</div>
<div class="bar"><div class="pr">$47<small>One time · Instant<br><b>No leak found? $47 back + $100</b></small></div><div class="btn">Get My Blueprint →</div></div>
</body></html>`);
});

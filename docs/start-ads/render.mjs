import fs from 'node:fs';
const CSS = `*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1350px;overflow:hidden}
body{font-family:Inter,'Noto Color Emoji',sans-serif;color:#0E0E0E;-webkit-font-smoothing:antialiased;position:relative}
em{font-style:normal;color:#167A45}.dark em{color:#84E3A8}
.pill{position:absolute;top:56px;left:64px;background:#0E0E0E;color:#fff;font:800 24px Inter;letter-spacing:1.5px;padding:14px 24px;border-radius:999px;text-transform:uppercase}
.dark .pill{background:#84E3A8;color:#0E0E0E}
.bar{position:absolute;left:0;right:0;bottom:0;height:200px;background:#0E0E0E;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 56px}
.bar .t{font:800 36px Inter;line-height:1.15;padding-right:30px}.bar .t small{display:block;font:600 23px Inter;color:#B9C2BD;margin-top:8px}
.bar .b{background:#84E3A8;color:#0E0E0E;font:900 34px Inter;padding:28px 34px;border-radius:18px;white-space:nowrap}
.h{position:absolute;left:64px;right:64px;font-weight:900;letter-spacing:-3px;line-height:1.0}
.card{background:#fff;border-radius:28px;box-shadow:0 20px 60px rgba(0,0,0,.18)}`;
const BAR = `<div class="bar"><div class="t">bCommerce · $1/month<small>First 12 months, then $39.99/mo · Cancel anytime</small></div><div class="b">Start for $1 →</div></div>`;
const PILL = `<div class="pill">For online store owners</div>`;
const wrap = (body, dark, bg) => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body class="${dark?'dark':''}" style="background:${bg};color:${dark?'#fff':'#0E0E0E'}">${body}${BAR}</body></html>`;
const tick = (t, dark) => `<div style="display:flex;gap:20px;align-items:center;font:700 40px Inter;margin:16px 0"><span style="width:52px;height:52px;border-radius:50%;background:${dark?'#84E3A8':'#167A45'};color:${dark?'#0E0E0E':'#fff'};display:grid;place-items:center;font:900 30px Inter;flex:none">✓</span>${t}</div>`;

// A: the app bill (receipt) vs $1
const A = wrap(`${PILL}<div class="h" style="top:150px;font-size:104px">Still paying for <em>6 apps</em> to run one store?</div>
<div style="position:absolute;left:64px;width:520px;top:520px;background:#fff;padding:36px 40px;font-family:'DejaVu Sans Mono',monospace;box-shadow:0 20px 50px rgba(0,0,0,.15);transform:rotate(-2deg)">
<div style="text-align:center;font:700 28px 'DejaVu Sans Mono';margin-bottom:16px">YOUR MONTHLY STACK</div>
${[['Store plan','$39'],['Email app','$45'],['Reviews app','$15'],['Shipping app','$20'],['Inventory app','$30'],['Upsell app','$25']].map(([a,b])=>`<div style="display:flex;justify-content:space-between;font:400 27px 'DejaVu Sans Mono';margin:8px 0"><span>${a}</span><span>${b}</span></div>`).join('')}
<div style="border-top:3px dashed #000;margin:16px 0"></div><div style="display:flex;justify-content:space-between;font:700 32px 'DejaVu Sans Mono'"><span>TOTAL</span><span style="color:#D8362F">$174/mo</span></div>
<div style="text-align:center;font:400 18px 'DejaVu Sans Mono';color:#6B7280;margin-top:12px">EXAMPLE · YOUR APPS MAY DIFFER</div></div>
<div style="position:absolute;right:64px;width:370px;top:600px;text-align:center"><div style="font:800 34px Inter;color:#374151">One system:</div><div style="font:900 190px Inter;letter-spacing:-8px;color:#167A45;line-height:1">$1</div><div style="font:800 36px Inter">a month</div><div style="font:600 26px Inter;color:#6B7280;margin-top:10px">for your first 12 months</div></div>`, false, '#F3F4F6');

// B: the clean promise
const B = wrap(`${PILL}<div class="h" style="top:150px;font-size:118px">Your whole online business. <em>One login.</em></div>
<div style="position:absolute;left:64px;right:64px;top:560px">${['Store + inventory','Payments, cheaper than PayPal & Stripe','Shipping + tracking','Sell on Amazon, Walmart & eBay'].map(t=>tick(t,true)).join('')}</div>
<div style="position:absolute;right:64px;top:930px;background:#84E3A8;color:#0E0E0E;border-radius:26px;padding:18px 30px;font:900 64px Inter;transform:rotate(-4deg)">$1/mo</div>`, true, '#0E0E0E');

// C: meme (two buttons)
const btn = (t, col) => `<div style="width:400px;background:${col};color:#fff;border-radius:30px;padding:40px 30px;text-align:center;font:800 40px Inter;line-height:1.15;box-shadow:0 14px 0 rgba(0,0,0,.35)">${t}</div>`;
const C = wrap(`<div class="h" style="top:80px;font-size:84px;text-align:center">Online store owners every month:</div>
<div style="position:absolute;left:64px;right:64px;top:330px;display:flex;justify-content:space-between;transform:rotate(-2deg)">${btn('Pay for 6 apps that don’t talk to each other','#D8362F')}${btn('Run it all from one place for $1','#167A45')}</div>
<div style="position:absolute;left:0;right:0;top:700px;text-align:center;font-size:230px;line-height:1">😰</div>
<div style="position:absolute;left:64px;right:64px;top:960px;text-align:center;font:800 44px Inter;color:#374151">Easy choice.</div>`, false, '#FFF8E1');

for (const [k, v] of Object.entries({ A, B, C })) fs.writeFileSync(`html/${k}.html`, v);

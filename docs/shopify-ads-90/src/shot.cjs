const {chromium}=require('playwright'); const fs=require('fs');
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1080,height:1350}}); fs.mkdirSync('png',{recursive:true});
const only=process.argv[2]; for(const f of fs.readdirSync('html').filter(f=>!only||f.startsWith(only))){ await p.goto('file://'+process.cwd()+'/html/'+f); await p.waitForTimeout(80);
 const over=await p.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>1081||r.bottom>1351}).length);
 if(over) console.log('OVERFLOW',f,over); await p.screenshot({path:'png/'+f.replace('.html','.png')}); }
await b.close();})();

import fs from 'node:fs'; import {AVATARS,targeting} from './avatars.mjs'; import {COPY4} from './copy4.mjs'; import {post,get,A} from './g2.mjs';
const S='state4.json'; const st=fs.existsSync(S)?JSON.parse(fs.readFileSync(S)):{img:{},adsets:{},ads:{}}; const save=()=>fs.writeFileSync(S,JSON.stringify(st,null,1));
const die=(w,j)=>{console.error('FAIL',w,JSON.stringify(j.error?{m:j.error.message,t:j.error.error_user_title,d:j.error.error_user_msg}:j));save();process.exit(1);};
const PAGE='145081702017283', IG='17841462375441056', LINK='https://slo.bcommerce360.com/blueprint', DIR='/home/user/bcommerce-slo-funnel/docs/statics/clear';
const TAGS='utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}';
const STATE={1:'Problem-aware',2:'Symptom-aware',3:'Solution-aware'};
// 1. images
const files=fs.readdirSync(DIR).filter(f=>f.endsWith('.png')&&!st.img[f.replace('.png','')]);
for(let i=0;i<files.length;i+=10){ const ch=files.slice(i,i+10), fm={}; ch.forEach((f,j)=>fm[`file${j}`]=`${DIR}/${f}`);
 const j=post(`${A}/adimages`,{},fm); if(!j.images) die('upload',j);
 for(const [n,v] of Object.entries(j.images)){ const idx=Number(n.replace('file','')); const key=Number.isNaN(idx)?n.replace('.png',''):ch[idx].replace('.png',''); st.img[key]=v.hash; } save(); console.log('images',Object.keys(st.img).length); }
// 2. campaign (paused until everything is built)
if(!st.campaign){ const j=post(`${A}/campaigns`,{name:'Bcommerce SLO | $47 Blueprint | 3-sec statics | 10 avatars x 3 buyer states | Purchase',objective:'OUTCOME_SALES',status:'PAUSED',special_ad_categories:[],buying_type:'AUCTION',is_adset_budget_sharing_enabled:false}); if(!j.id) die('campaign',j); st.campaign=j.id; save(); console.log('campaign',j.id); }
// 3. ad sets $10/day + 3 ads each
AVATARS.forEach((a,n)=>{
 if(!st.adsets[a.key]){ const j=post(`${A}/adsets`,{name:`C${n+1} ${a.label} | 3-sec statics | US CA UK AU | 25-65`,campaign_id:st.campaign,daily_budget:'1000',billing_event:'IMPRESSIONS',optimization_goal:'OFFSITE_CONVERSIONS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',promoted_object:{pixel_id:'2918238891901998',custom_event_type:'PURCHASE'},attribution_spec:[{event_type:'CLICK_THROUGH',window_days:7},{event_type:'VIEW_THROUGH',window_days:1}],targeting:targeting(a),status:'PAUSED'}); if(!j.id) die('adset '+a.key,j); st.adsets[a.key]=j.id; save(); console.log('adset',a.key,j.id); }
 COPY4[a.key].forEach((c,i)=>{ const k=`${a.key}-C${i+1}`; if(st.ads[k]) return; const hash=st.img[k]; if(!hash) die('no image '+k,{});
  const cr=post(`${A}/adcreatives`,{name:`SLO 3sec ${k}`,object_story_spec:{page_id:PAGE,instagram_user_id:IG,link_data:{link:LINK,message:c.t,name:c.h,description:'$47 one time · Instant · Profit Leak Guarantee',image_hash:hash,call_to_action:{type:'SHOP_NOW',value:{link:LINK}}}},url_tags:TAGS}); if(!cr.id) die('creative '+k,cr);
  const ad=post(`${A}/ads`,{name:`C${n+1} ${a.key} | ${STATE[i+1]} | 3-sec static`,adset_id:st.adsets[a.key],creative:{creative_id:cr.id},status:'ACTIVE'}); if(!ad.id) die('ad '+k,ad);
  st.ads[k]={creative:cr.id,ad:ad.id}; save(); console.log('ad',k,ad.id); });
});
// 4. turn on
if(process.env.GO){ for(const id of Object.values(st.adsets)){ const j=post(id,{status:'ACTIVE'}); if(!j.success) die('on adset '+id,j); } const j=post(st.campaign,{status:'ACTIVE'}); if(!j.success) die('on campaign',j); st.on=new Date().toISOString(); save(); console.log('ON'); }
console.log('DONE',Object.keys(st.adsets).length,'adsets',Object.keys(st.ads).length,'ads');

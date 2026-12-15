import fs from 'node:fs'; import {ADS} from './copy.mjs'; import {post,get,A} from '../meta/g2.mjs';
const st=JSON.parse(fs.readFileSync('state.json')); st.v2=st.v2||{adsets:{},ads:{}}; const save=()=>fs.writeFileSync('state.json',JSON.stringify(st,null,1));
const die=(w,j)=>{console.error('FAIL',w,JSON.stringify(j.error?{m:j.error.message,t:j.error.error_user_title,d:j.error.error_user_msg}:j));save();process.exit(1);};
const byN=n=>ADS.find(a=>a.n===n);
const SETS=[
 {k:'dr', name:'G1 Direct response', ads:[8,14,1,4,7,15].map(n=>({label:`S${String(n).padStart(2,'0')} ${byN(n).fmtLabel} | ${byN(n).angle}`, creative:st.ads[byN(n).id].creative}))},
 {k:'pm', name:'G2 Proof + Meme', ads:[76,75,63,62,64,77].map(n=>({label:`S${String(n).padStart(2,'0')} ${byN(n).fmtLabel} | ${byN(n).angle}`, creative:st.ads[byN(n).id].creative}))},
 {k:'video', name:'G3 Video', ads:[['founder','V1 Video | Founder'],['plan','V2 Video | 90-day plan'],['leak','V3 Video | Profit leak']].map(([k,l])=>({label:l, creative:st.video.ads[k].creative}))},
];
const targeting={age_min:25,age_max:65,geo_locations:{countries:['US'],location_types:['home','recent']},targeting_automation:{advantage_audience:1},publisher_platforms:['facebook','instagram'],facebook_positions:['feed','story','facebook_reels'],instagram_positions:['stream','story','reels'],flexible_spec:[{interests:[{id:'6003230166788',name:'Shopify (software)'}]}]};
for(const s of SETS){
 if(!st.v2.adsets[s.k]){ const j=post(`${A}/adsets`,{name:`${s.name} | Shopify interest + Advantage+ audience | US | IC-optimised`,campaign_id:st.campaign,daily_budget:'2000',billing_event:'IMPRESSIONS',optimization_goal:'OFFSITE_CONVERSIONS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',promoted_object:{pixel_id:'2918238891901998',custom_event_type:'INITIATED_CHECKOUT'},attribution_spec:[{event_type:'CLICK_THROUGH',window_days:7},{event_type:'VIEW_THROUGH',window_days:1}],targeting,status:'ACTIVE'}); if(!j.id) die('adset '+s.k,j); st.v2.adsets[s.k]=j.id; save(); console.log('adset',s.k,j.id); }
 for(const a of s.ads){ const key=s.k+'|'+a.label; if(st.v2.ads[key]) continue; const ad=post(`${A}/ads`,{name:a.label,adset_id:st.v2.adsets[s.k],creative:{creative_id:a.creative},status:'ACTIVE'}); if(!ad.id) die('ad '+key,ad); st.v2.ads[key]=ad.id; save(); console.log('ad',key,ad.id); }
}
// pause the old 7 ad sets
for(const id of [...Object.values(st.adsets), st.video.adset]){ const j=post(id,{status:'PAUSED'}); if(!j.success) die('pause '+id,j); }
const c=get(st.campaign,{fields:'effective_status'}); console.log('campaign',c.effective_status);
const sets=get(st.campaign+'/adsets',{fields:'name,effective_status,daily_budget',limit:50}); sets.data.forEach(x=>console.log(x.effective_status,x.daily_budget,x.name));

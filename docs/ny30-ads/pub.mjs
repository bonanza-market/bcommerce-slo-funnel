import fs from 'node:fs'; import {ADS} from './copy.mjs'; import {SETS} from './concepts.mjs'; import {post,get,A} from '../meta/g2.mjs';
const S='state.json'; const st=fs.existsSync(S)?JSON.parse(fs.readFileSync(S)):{img:{},adsets:{},ads:{}}; const save=()=>fs.writeFileSync(S,JSON.stringify(st,null,1));
const die=(w,j)=>{console.error('FAIL',w,JSON.stringify(j.error?{m:j.error.message,t:j.error.error_user_title,d:j.error.error_user_msg}:j).slice(0,600));save();process.exit(1);};
const PAGE='145081702017283', IG='17841462375441056', LINK='https://slo.bcommerce360.com/start';
const TAGS='utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}';
const DIR=process.cwd()+'/png';
const todo=ADS.filter(a=>!st.img[a.id]);
for(let i=0;i<todo.length;i+=10){ const ch=todo.slice(i,i+10), fm={}; ch.forEach((a,j)=>fm[`file${j}`]=`${DIR}/${a.id}.png`);
 const j=post(`${A}/adimages`,{},fm); if(!j.images) die('upload',j);
 for(const [n,v] of Object.entries(j.images)){ const idx=Number(n.replace('file','')); const key=Number.isNaN(idx)||!ch[idx]?n.replace('.png',''):ch[idx].id; st.img[key]=v.hash; } save(); console.log('images',Object.keys(st.img).length); }
if(!st.campaign){ const j=post(`${A}/campaigns`,{name:'Bcommerce SLO | $1 front end | New Year 2027 | 10 identities x 3 | Purchase',objective:'OUTCOME_SALES',status:'PAUSED',special_ad_categories:[],buying_type:'AUCTION',daily_budget:'10000',bid_strategy:'LOWEST_COST_WITHOUT_CAP'}); if(!j.id) die('campaign',j); st.campaign=j.id; save(); console.log('campaign',j.id); }
SETS.forEach((s,si)=>{ if(st.adsets[s.key]) return;
 const j=post(`${A}/adsets`,{name:`NY${String(si+1).padStart(2,'0')} ${s.label} | US | Advantage+`,campaign_id:st.campaign,billing_event:'IMPRESSIONS',optimization_goal:'OFFSITE_CONVERSIONS',
  promoted_object:{pixel_id:'2918238891901998',custom_event_type:'PURCHASE'},attribution_spec:[{event_type:'CLICK_THROUGH',window_days:7},{event_type:'VIEW_THROUGH',window_days:1}],
  targeting:{age_min:25,age_max:65,geo_locations:{countries:['US'],location_types:['home','recent']},targeting_automation:{advantage_audience:1},flexible_spec:[{interests:s.interests.map(([id,name])=>({id,name}))}],
   publisher_platforms:['facebook','instagram'],facebook_positions:['feed','story','facebook_reels'],instagram_positions:['stream','story','reels']},status:'ACTIVE'});
 if(!j.id) die('adset '+s.key,j); st.adsets[s.key]=j.id; save(); console.log('adset',s.key,j.id); });
for(const a of ADS){ if(st.ads[a.id]) continue;
 const cr=post(`${A}/adcreatives`,{name:`SLO ny30 ${a.id}`,object_story_spec:{page_id:PAGE,instagram_user_id:IG,link_data:{link:LINK,message:a.text,name:a.headline,description:a.desc,image_hash:st.img[a.id],call_to_action:{type:'LEARN_MORE',value:{link:LINK}}}},url_tags:TAGS}); if(!cr.id) die('creative '+a.id,cr);
 const ad=post(`${A}/ads`,{name:a.name,adset_id:st.adsets[a.set],creative:{creative_id:cr.id},status:'ACTIVE'}); if(!ad.id) die('ad '+a.id,ad);
 st.ads[a.id]={creative:cr.id,ad:ad.id}; save(); console.log('ad',a.id); }
const c=get(st.campaign,{fields:'effective_status,daily_budget'}); console.log('DONE campaign',c.effective_status,c.daily_budget,'| adsets',Object.keys(st.adsets).length,'ads',Object.keys(st.ads).length);

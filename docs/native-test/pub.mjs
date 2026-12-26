import fs from 'node:fs'; import {C,FAMILIES} from './concepts.mjs'; import {post,get,A} from '../meta/g2.mjs';
const S='state.json'; const st=fs.existsSync(S)?JSON.parse(fs.readFileSync(S)):{img:{},adsets:{},ads:{}}; const save=()=>fs.writeFileSync(S,JSON.stringify(st,null,1));
const die=(w,j)=>{console.error('FAIL',w,JSON.stringify(j.error?{m:j.error.message,t:j.error.error_user_title,d:j.error.error_user_msg}:j).slice(0,600));save();process.exit(1);};
const PAGE='145081702017283', IG='17841462375441056', LINK='https://slo.bcommerce360.com/start';
const TAGS='utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}';
const text = c => `${c.p1}

bCommerce puts your store, payments, shipping and inventory in one system.

✅ One login instead of a pile of apps
✅ Payments cheaper than PayPal & Stripe
✅ Sell on Amazon, Walmart & eBay too

💲 $1/month for your first 12 months. Then $39.99/month. Cancel anytime.

👉 Tap "Learn more" to start for $1.`;
const todo=C.filter(c=>!st.img[c.id]);
for(let i=0;i<todo.length;i+=10){ const ch=todo.slice(i,i+10), fm={}; ch.forEach((c,j)=>fm[`file${j}`]=`${process.cwd()}/png/${c.id}.png`);
 const j=post(`${A}/adimages`,{},fm); if(!j.images) die('upload',j);
 for(const [n,v] of Object.entries(j.images)){ const idx=Number(n.replace('file','')); const key=Number.isNaN(idx)||!ch[idx]?n.replace('.png',''):ch[idx].id; st.img[key]=v.hash; } save(); console.log('images',Object.keys(st.img).length); }
if(!st.campaign){ const j=post(`${A}/campaigns`,{name:'Bcommerce SLO | $1 front end | Native creative test | 3 families x 10 | Purchase',objective:'OUTCOME_SALES',status:'PAUSED',special_ad_categories:[],buying_type:'AUCTION',daily_budget:'6000',bid_strategy:'LOWEST_COST_WITHOUT_CAP'}); if(!j.id) die('campaign',j); st.campaign=j.id; save(); console.log('campaign',j.id); }
for(const [k,label] of Object.entries(FAMILIES)){ if(st.adsets[k]) continue;
 const j=post(`${A}/adsets`,{name:`NAT-${k} ${label.split(':')[0]} | US broad`,campaign_id:st.campaign,billing_event:'IMPRESSIONS',optimization_goal:'OFFSITE_CONVERSIONS',
  promoted_object:{pixel_id:'2918238891901998',custom_event_type:'PURCHASE'},attribution_spec:[{event_type:'CLICK_THROUGH',window_days:7},{event_type:'VIEW_THROUGH',window_days:1}],
  targeting:{age_min:25,age_max:65,geo_locations:{countries:['US'],location_types:['home','recent']},targeting_automation:{advantage_audience:1},publisher_platforms:['facebook','instagram'],facebook_positions:['feed','story','facebook_reels'],instagram_positions:['stream','story','reels']},status:'ACTIVE'});
 if(!j.id) die('adset '+k,j); st.adsets[k]=j.id; save(); console.log('adset',k,j.id); }
for(const c of C){ if(st.ads[c.id]) continue;
 const cr=post(`${A}/adcreatives`,{name:`SLO native ${c.id}`,object_story_spec:{page_id:PAGE,instagram_user_id:IG,link_data:{link:LINK,message:text(c),name:c.head,description:'12 months at $1/mo. Then $39.99. Cancel anytime.',image_hash:st.img[c.id],call_to_action:{type:'LEARN_MORE',value:{link:LINK}}}},url_tags:TAGS}); if(!cr.id) die('creative '+c.id,cr);
 const ad=post(`${A}/ads`,{name:`${c.id} ${c.angle}`,adset_id:st.adsets[c.fam],creative:{creative_id:cr.id},status:'ACTIVE'}); if(!ad.id) die('ad '+c.id,ad);
 st.ads[c.id]={creative:cr.id,ad:ad.id}; save(); console.log('ad',c.id); }
const cc=get(st.campaign,{fields:'effective_status,daily_budget'}); console.log('DONE',cc.effective_status,cc.daily_budget,Object.keys(st.adsets).length,Object.keys(st.ads).length);

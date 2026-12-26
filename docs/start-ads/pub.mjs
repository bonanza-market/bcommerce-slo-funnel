import fs from 'node:fs'; import {get,post,A} from '../meta/g2.mjs';
const S='state.json'; const st=fs.existsSync(S)?JSON.parse(fs.readFileSync(S)):{img:{},ads:{}}; const save=()=>fs.writeFileSync(S,JSON.stringify(st,null,1));
const die=(w,j)=>{console.error('FAIL',w,JSON.stringify(j.error?{m:j.error.message,t:j.error.error_user_title,d:j.error.error_user_msg}:j).slice(0,500));save();process.exit(1);};
const PAGE='145081702017283', IG='17841462375441056', LINK='https://slo.bcommerce360.com/start';
const TAGS='utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}';
const BODY = (hook) => `${hook}

bCommerce puts your store, inventory, payments, shipping and tracking in one system, and lets you sell on Amazon, Walmart and eBay from the same inventory.

✅ Keep your products and suppliers
✅ bPayments: cheaper than PayPal and Stripe
✅ One login instead of a stack of apps and bills

$1 a month for your first 12 months, then $39.99/month. Cancel anytime.

Tap "Learn more" to start for $1.`;
const ADS = [
 {k:'A', name:'S1 App bill vs $1', headline:'Run your whole store for $1/mo', hook:'Still paying for 6 apps that don’t talk to each other?'},
 {k:'B', name:'S2 One login', headline:'One login. $1/mo for 12 months.', hook:'Your store, payments, shipping and inventory. One place.'},
 {k:'C', name:'S3 Meme two buttons', headline:'Start bCommerce for $1', hook:'Every month you pick: pay for 6 apps again, or run it all from one place.'},
];
if(!st.img.A){ const j=post(`${A}/adimages`,{},{fileA:process.cwd()+'/A.png',fileB:process.cwd()+'/B.png',fileC:process.cwd()+'/C.png'}); if(!j.images) die('upload',j);
 for(const [n,v] of Object.entries(j.images)) st.img[n.replace('file','').replace('.png','')]=v.hash; save(); console.log('images',JSON.stringify(Object.keys(st.img))); }
if(!st.campaign){ const j=post(`${A}/campaigns`,{name:'Bcommerce SLO | $1 bCommerce front end (/start) | 3 statics | Purchase',objective:'OUTCOME_SALES',status:'PAUSED',special_ad_categories:[],buying_type:'AUCTION',is_adset_budget_sharing_enabled:false}); if(!j.id) die('campaign',j); st.campaign=j.id; save(); console.log('campaign',j.id); }
if(!st.adset){ const g=get('120257783134950583',{fields:'targeting,attribution_spec'});
 const t=g.targeting; console.log('targeting from G1:',JSON.stringify(t).slice(0,400));
 const j=post(`${A}/adsets`,{name:'$1 front end | 3 statics | US | Purchase',campaign_id:st.campaign,daily_budget:'1000',billing_event:'IMPRESSIONS',optimization_goal:'OFFSITE_CONVERSIONS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',
  promoted_object:{pixel_id:'2918238891901998',custom_event_type:'PURCHASE'},attribution_spec:g.attribution_spec||[{event_type:'CLICK_THROUGH',window_days:7},{event_type:'VIEW_THROUGH',window_days:1}],targeting:t,status:'PAUSED'});
 if(!j.id) die('adset',j); st.adset=j.id; save(); console.log('adset',j.id); }
for(const a of ADS){ if(st.ads[a.k]) continue;
 const cr=post(`${A}/adcreatives`,{name:`SLO start1 ${a.k}`,object_story_spec:{page_id:PAGE,instagram_user_id:IG,link_data:{link:LINK,message:BODY(a.hook),name:a.headline,description:'$1/mo for 12 months, then $39.99/mo. Cancel anytime.',image_hash:st.img[a.k],call_to_action:{type:'LEARN_MORE',value:{link:LINK}}}},url_tags:TAGS}); if(!cr.id) die('creative '+a.k,cr);
 const ad=post(`${A}/ads`,{name:a.name,adset_id:st.adset,creative:{creative_id:cr.id},status:'ACTIVE'}); if(!ad.id) die('ad '+a.k,ad);
 st.ads[a.k]={creative:cr.id,ad:ad.id}; save(); console.log('ad',a.k,ad.id); }
const s=get(st.campaign,{fields:'effective_status'}); const as=get(st.adset,{fields:'effective_status,daily_budget'});
console.log('campaign',s.effective_status,'| adset',as.effective_status,as.daily_budget);

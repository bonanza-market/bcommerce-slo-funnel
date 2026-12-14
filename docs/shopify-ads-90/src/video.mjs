import fs from 'node:fs'; import {ANGLES,OFFER,DESC} from './angles.mjs'; import {BIZ} from '../meta/avatars.mjs'; import {post,get,A} from '../meta/g2.mjs';
const st=JSON.parse(fs.readFileSync('state.json')); st.video=st.video||{ads:{}}; const save=()=>fs.writeFileSync('state.json',JSON.stringify(st,null,1));
const die=(w,j)=>{console.error('FAIL',w,JSON.stringify(j.error?{m:j.error.message,t:j.error.error_user_title,d:j.error.error_user_msg}:j));save();process.exit(1);};
const PAGE='145081702017283', IG='17841462375441056', LINK='https://slo.bcommerce360.com/shopify', VIDEO='2866833380383918', THUMB='d79f14b69baf0a386493c8361c32fbbd';
const TAGS='utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}';
const ADS=[
 {k:'founder', name:'Founder', h:'The order we\'d fix your store in', o:'If we started a Shopify store over today, we wouldn\'t spend another dollar on apps or ads first.', b:ANGLES.bonanza.b},
 {k:'plan', name:'90-day plan', h:'Your 90-day plan + a live expert review', o:'Stop guessing which app or ad will fix your sales.', b:ANGLES.plateau.b},
 {k:'leak', name:'Profit leak', h:'Find the #1 leak in your store', o:'Your store gets visits. So why don\'t sales grow?', b:ANGLES.convert.b},
];
if(!st.video.adset){ const j=post(`${A}/adsets`,{name:'F7 Video | Shopify store owners | US | 25-60',campaign_id:st.campaign,daily_budget:'500',billing_event:'IMPRESSIONS',optimization_goal:'OFFSITE_CONVERSIONS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',promoted_object:{pixel_id:'2918238891901998',custom_event_type:'PURCHASE'},attribution_spec:[{event_type:'CLICK_THROUGH',window_days:7},{event_type:'VIEW_THROUGH',window_days:1}],
 targeting:{age_min:25,age_max:60,geo_locations:{countries:['US'],location_types:['home','recent']},targeting_automation:{advantage_audience:0},publisher_platforms:['facebook','instagram'],facebook_positions:['feed','story','facebook_reels'],instagram_positions:['stream','story','reels'],flexible_spec:[{interests:[{id:'6003230166788',name:'Shopify (software)'}]},{behaviors:BIZ}]},status:'ACTIVE'}); if(!j.id) die('adset',j); st.video.adset=j.id; save(); console.log('adset',j.id); }
for(const a of ADS){ if(st.video.ads[a.k]) continue;
 const cr=post(`${A}/adcreatives`,{name:`SLO shopify video ${a.k}`,object_story_spec:{page_id:PAGE,instagram_user_id:IG,video_data:{video_id:VIDEO,image_hash:THUMB,title:a.h,message:`${a.o}\n\n${a.b}\n\n${OFFER}`,link_description:DESC,call_to_action:{type:'LEARN_MORE',value:{link:LINK}}}},url_tags:TAGS}); if(!cr.id) die('creative '+a.k,cr);
 const ad=post(`${A}/ads`,{name:`V${ADS.indexOf(a)+1} Video | ${a.name}`,adset_id:st.video.adset,creative:{creative_id:cr.id},status:'ACTIVE'}); if(!ad.id) die('ad '+a.k,ad);
 st.video.ads[a.k]={creative:cr.id,ad:ad.id}; save(); console.log('ad',a.k,ad.id); }
const s=get(st.video.adset,{fields:'effective_status,daily_budget'}); console.log('adset',s.effective_status,s.daily_budget);
const ads=get(st.video.adset+'/ads',{fields:'name,effective_status'}); ads.data.forEach(x=>console.log(x.effective_status,x.name));

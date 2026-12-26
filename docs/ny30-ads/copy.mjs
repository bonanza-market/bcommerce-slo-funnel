import {SETS} from './concepts.mjs';
const BEN = {
 shopify:['One system instead of 6 apps','Payments cheaper than PayPal & Stripe','Sell on Amazon, Walmart & eBay too'],
 etsy:['Your own store, your own customers','Payments cheaper than PayPal & Stripe','Keep your Etsy shop too'],
 amazon:['Amazon, Walmart & eBay from one place','One inventory for every channel','Your own store too'],
 ebay:['List once, sell on eBay, Amazon & Walmart','One inventory for every channel','Shipping built in'],
 wix:['A real store, built to sell','Payments + shipping built in','Sell on Amazon, Walmart & eBay'],
 woo:['No more plugin pile','Payments + shipping built in','One login for everything'],
 social:['A store link that takes payment','Shipping built in','No more “how do I pay?” DMs'],
 dropship:['One system instead of 5 apps','Payments cheaper than PayPal & Stripe','Orders and products in one place'],
 starter:['Store, payments & shipping in one place','Sell on Amazon, Walmart & eBay','Cancel anytime'],
 smallbiz:['One login, one small bill','Payments cheaper than PayPal & Stripe','Store, shipping & inventory together'],
};
export const ADS = [];
SETS.forEach((s,si)=>s.ads.forEach((a,ai)=>{
 const id=`${String(si+1).padStart(2,'0')}${'abc'[ai]}-${s.key}-${a.fmt}`;
 const text = `${a.p1}

bCommerce puts your store, payments, shipping and inventory in one place. 🎉

${BEN[s.key].map(b=>'✅ '+b).join('\n')}

💲 $1/month for your first 12 months. Then $39.99/month. Cancel anytime.

👉 Tap "Learn more" and start for $1 today.`;
 ADS.push({ id, set:s.key, n:si+1, fmt:a.fmt, name:`${String(si+1).padStart(2,'0')}${'abc'[ai]} ${s.label} | ${a.fmt}`, headline:a.head, desc:'12 months at $1/mo. Then $39.99. Cancel anytime.', text });
}));

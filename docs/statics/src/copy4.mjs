// Direct-response copy for the 3-second statics. One per buyer state:
// C1 problem-aware (knows sales are stuck) · C2 symptom-aware (sees the symptom, not the cause) · C3 solution-aware (wants the fix).
const D = {
 shopify:{who:'Shopify store owners', want:'more orders without paying for another app or more ads', pains:'Traffic comes in. Add-to-carts happen. Then shoppers leave at checkout, and your app bill keeps growing.', symptom:'You pay for apps every month', cause:'half of them are not bringing a single sale, and your checkout is losing phone shoppers before they pay', store:'Shopify store'},
 amazon:{who:'Amazon sellers', want:'more profit from the sales you already make', pains:'Revenue looks fine. Then FBA fees, PPC, returns and storage take it, and the payout is a fraction of what you sold.', symptom:'Your sales go up but your payout does not', cause:'your price after fees, your ACoS and your returns are quietly eating the margin on many of your listings', store:'Amazon business'},
 etsy:{who:'Etsy sellers', want:'to be paid properly for what you make', pains:'You spend hours making, photographing and listing. Views come in, sales are slow, and after fees and shipping there is little left for your time.', symptom:'You make great things, but your shop is stuck', cause:'your price after Etsy fees, your photos and your listings are holding back sales you should already be getting', store:'Etsy shop'},
 resell:{who:'eBay and Poshmark resellers', want:'more cash from every flip and less stock sitting around', pains:'You source, list and ship all week. Fees and shipping cut your profit, and boxes of old stock tie up your cash.', symptom:'You list all day, but the profit is thin', cause:'fees, shipping and stock older than 90 days are taking the money you work for', store:'reselling business'},
 woo:{who:'WooCommerce store owners', want:'a fast store that sells, without another plugin', pains:'A plugin for every problem. A slower site with each one. Phone shoppers wait, then leave before checkout.', symptom:'Your WooCommerce store has a plugin for everything, and sales are still flat', cause:'too many plugins slow your pages and your checkout on phones, where most of your shoppers are', store:'WooCommerce store'},
 builder:{who:'Wix, Squarespace and website store owners', want:'a website that turns visitors into buyers', pains:'Your site looks good. People visit, look around, then leave. You think about another redesign, but that never fixed it before.', symptom:'Visitors come to your website, look, and leave', cause:'there is no clear path to buy and no follow-up when they leave, and a new design will not fix that', store:'website'},
 dropship:{who:'Dropshippers', want:'a store that makes money on every sale, not just sales', pains:'You found a product that sells. Then ad costs, thin margins and slow shipping eat the profit, so you test another product. Again.', symptom:'Your ads bring sales, but your bank account does not grow', cause:'your cost per sale is higher than your profit on many orders, and a new product will not fix that', store:'store'},
 pod:{who:'Print-on-demand sellers', want:'more profit from the designs you already sell', pains:'You upload more designs every week. Print costs, platform fees and ads take most of each sale, so more designs mean more work, not more money.', symptom:'Even your best seller barely pays you', cause:'your price after print cost and fees is too low, and your top designs are not doing the heavy lifting they could', store:'POD store'},
 social:{who:'Instagram and TikTok sellers', want:'followers who buy, not just like', pains:'People love your posts. They comment and share. Then they never buy, because getting from your post to your checkout takes too many steps.', symptom:'Your posts get likes and comments, but few sales', cause:'too many steps from post to checkout, and no follow-up when someone is interested but not ready', store:'shop'},
 new:{who:'New online store owners', want:'your first steady sales without wasting money', pains:'Everyone says run ads. So you spend, and the money is gone before your store, checkout and follow-up are ready to turn clicks into buyers.', symptom:'You are about to spend money on ads for a new store', cause:'most new stores lose that money because the basics are not set up in the right order first', store:'new store'},
};
const GET = (s)=>`Answer a few questions about your ${s}. The moment you finish, you get:
✅ Your store score across 10 parts
✅ Your #1 profit leak, named
✅ A 90-day plan: what to fix NOW, NEXT and LATER
✅ The apps and costs to cut first`;
const OFFER = `$47 one time. Instant. No subscription.
Profit Leak Guarantee: if your Blueprint does not find at least one profit leak, you get your $47 back plus $100.`;
const PROOF = `We used this same order at Bonanza to take our own store from $0 to $1.6M in 6 months.`;
export const COPY4 = {};
for (const [k,d] of Object.entries(D)) COPY4[k] = [
 { // C1 problem-aware: PAS
  h:'Find your #1 profit leak · $47',
  t:`${d.who}: sales stuck?

You want ${d.want}. But here is what happens: ${d.pains}

More ads, more apps or a new design will not fix it. You need to know what to fix first.

The Growth Blueprint checks your ${d.store} in 10 parts and tells you exactly that.

${GET(d.store)}

${PROOF}

${OFFER}

👉 Tap "Shop now" and get your Blueprint in minutes.` },
 { // C2 symptom-aware: symptom → hidden cause → fix
  h:'See what is really costing you sales',
  t:`${d.symptom}?

That is the symptom, not the problem. Often, ${d.cause}.

You cannot fix what you cannot see. So we built a check that shows it to you.

${GET(d.store)}

No call. No sales pitch. You see it on your phone in minutes.

${OFFER}

👉 Tap "Shop now" to find your leak today.` },
 { // C3 solution-aware: want-led offer stack
  h:'Your 90-day plan, instantly · $47',
  t:`${d.who}: want ${d.want}?

Get the exact plan for your ${d.store}: what to fix first, what can wait, and what to stop paying for.

${GET(d.store)}

Why it works: fixing things in the right order beats doing more. ${PROOF}

${OFFER}

👉 Tap "Shop now". Your plan is ready the moment you finish.` },
];

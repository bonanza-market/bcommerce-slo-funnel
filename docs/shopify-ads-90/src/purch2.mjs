import fs from 'node:fs'; import {get,post,A} from '../meta/g2.mjs';
const st = JSON.parse(fs.readFileSync('state.json'));
const save = () => fs.writeFileSync('state.json', JSON.stringify(st, null, 1));
// remove the 3 empty paused copies made a moment ago (no ads in them)
for (const junk of ['120257783127600583', '120257783128600583', '120257783130780583']) {
  const ads = get(junk + '/ads', { fields: 'id', limit: 5 });
  if ((ads.data || []).length === 0) { const r = post(junk, { status: 'DELETED' }); console.log('removed empty copy', junk, JSON.stringify(r)); }
}
st.v3 = { adsets: {}, ads: {} }; save();
const F = 'name,campaign_id,daily_budget,billing_event,bid_strategy,optimization_goal,targeting,attribution_spec,destination_type,promoted_object';
for (const [key, id] of Object.entries(st.v2.adsets)) {
  const o = get(id, { fields: F });
  const body = {
    name: o.name.replace('IC-optimised', 'Purchase-optimised'), campaign_id: o.campaign_id, daily_budget: o.daily_budget,
    billing_event: o.billing_event, bid_strategy: o.bid_strategy, optimization_goal: 'OFFSITE_CONVERSIONS',
    promoted_object: JSON.stringify({ pixel_id: '2918238891901998', custom_event_type: 'PURCHASE' }),
    targeting: JSON.stringify(o.targeting), status: 'PAUSED'
  };
  if (o.attribution_spec) body.attribution_spec = JSON.stringify(o.attribution_spec);
  if (o.destination_type) body.destination_type = o.destination_type;
  const r = post(A + '/adsets', body);
  if (r.error) { console.log(key, 'CREATE ERR', JSON.stringify(r.error).slice(0, 400)); continue; }
  st.v3.adsets[key] = r.id; save(); console.log(key, 'new ad set', r.id);
  const ads = get(id + '/ads', { fields: 'name', limit: 50 });
  for (const a of ads.data) {
    const c = post(a.id + '/copies', { adset_id: r.id, status_option: 'ACTIVE' });
    if (c.error) { console.log('  ad ERR', a.name, JSON.stringify(c.error).slice(0, 250)); continue; }
    st.v3.ads[a.id] = c.copied_ad_id; save(); console.log('  ad', a.name, '->', c.copied_ad_id);
  }
}

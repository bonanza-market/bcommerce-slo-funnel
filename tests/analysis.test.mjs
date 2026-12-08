// The "More analysis" maths (public/assets/more-analysis.js metrics()) on the sample-data fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window: {}, document: { readyState: 'complete', getElementById: () => null }, Intl, Date, Math, JSON, isFinite, Set, String, Number, Object, Array };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../public/assets/more-analysis.js', import.meta.url), 'utf8'), ctx);
const MA = ctx.window.MA;
const load = (k, since = '2026-11-25', until = '2026-12-08', priorSince = '2026-11-11') =>
  ({ ...JSON.parse(readFileSync(new URL(`./fixtures/analysis-${k}.json`, import.meta.url), 'utf8')), since, until, priorSince });

test('empty data: nothing judged, no fixes, typical planner figures', () => {
  const m = MA.metrics(load('empty'));
  assert.equal(m.people, 0);
  assert.ok(m.steps.every((s) => s.status === 'none'));
  assert.equal(m.fixes.length, 0);
  assert.equal(m.judgeable, false);
  assert.ok(m.rolling.every((p) => p.liq === null));
  assert.equal(m.plan.budget.v, 50);
  assert.equal(m.plan.front.v, 0.03);
});

test('under 30 people: every funnel step says Too few and nothing is ranked', () => {
  const m = MA.metrics(load('few'));
  assert.ok(m.people > 0 && m.people < 100);
  for (const s of m.steps.filter((x) => x.id !== 'ctr')) assert.ok(['few', 'none'].includes(s.status), s.id + ' ' + s.status);
  assert.equal(m.fixes.length, 0);
  assert.equal(m.plan.front.from, 'few');
  assert.equal(m.plan.cpc.from, 'history');     // too few own clicks: whole ad account history is used
});

test('enough traffic: targets judged, leaks ranked by dollars, ads decided, bumps told apart from upsells', () => {
  const m = MA.metrics(load('big'));
  const st = Object.fromEntries(m.steps.map((s) => [s.id, s.status]));
  assert.equal(st.pay, 'good');
  assert.equal(st.bump1, 'leak');
  assert.ok(m.fixes.length > 0 && m.fixes.length <= 4);
  assert.ok(m.fixes.every((f, i) => i === 0 || m.fixes[i - 1].gain >= f.gain));
  assert.ok(m.ads.some((a) => a.decision === 'Scale'));
  assert.ok(m.ads.some((a) => a.decision === 'Kill'));
  assert.ok(m.ads.some((a) => a.campaign === 'Not from a tagged ad'));
  const slots = Object.fromEntries(m.mix.map((x) => [x.slot, x.sold]));
  assert.ok(slots['bump:bcommerce'] > 0 && slots['upsell:bcommerce'] > 0);
  // Net = paid - refunds - estimated fees, and liquidation uses new orders only.
  const o = m.cur.orders;
  const net = o.filter((x) => x.slot !== 'renewal').reduce((a, x) => a + x.amount - x.refunded - (x.amount * 0.029 + 0.3), 0);
  assert.ok(Math.abs(net - m.newNet) < 1e-6);
  assert.ok(Math.abs(m.liquidation - m.newNet / m.spend) < 1e-9);
  assert.equal(m.latest.length, 25);
});

test('traffic filter: a source without ads hides ad rows and ad spend', () => {
  const m = MA.metrics(load('big'), 'bonanza');
  assert.equal(m.paid, false);
  assert.equal(m.spend, 0);
  assert.ok(!m.steps.some((s) => s.id === 'ctr' || s.id === 'load'));
  assert.ok(m.sources.every((s) => s.name === 'bonanza'));
});

test('planner maths', () => {
  const info = [{ key: 'bcommerce', net: 1 - 0.329 }, { key: 'setup', net: 297 - (297 * 0.029 + 0.3) }];
  const o = MA.planOut({ budget: 100, cpc: 1, load: 0.8, front: 0.05, addon: [0.3, 0.1], refund: 0, stay: 0.5 }, info);
  assert.ok(Math.abs(o.buyers - 4) < 1e-9);                 // 100 clicks x 80% x 5%
  assert.equal(o.cpb, 25);
  const npb = (47 - (47 * 0.029 + 0.3)) + 0.3 * info[0].net + 0.1 * info[1].net;
  assert.ok(Math.abs(o.npb - npb) < 1e-9);
  assert.ok(Math.abs(o.liq - npb / 25) < 1e-9);
  assert.ok(Math.abs(o.subIntro - 4 * 30 * 0.3 * 1) < 1e-9);
});

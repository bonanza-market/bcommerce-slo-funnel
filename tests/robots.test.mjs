import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMetaNetwork } from '../api/_lib/robots.js';

test('Meta network addresses are recognised, ordinary shoppers are not', () => {
  for (const ip of ['173.252.107.2', '69.171.249.10', '66.220.149.25', '31.13.115.4', '157.240.1.35', '2a03:2880:20ff:b::face:b00c', '::ffff:173.252.83.1'])
    assert.equal(isMetaNetwork(ip), true, ip);
  for (const ip of ['8.8.8.8', '73.15.200.4', '174.252.1.1', '2600:1700:1:2::3', '', null, 'garbage'])
    assert.equal(isMetaNetwork(ip), false, String(ip));
});

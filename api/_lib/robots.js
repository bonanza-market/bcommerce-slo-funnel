// Visits from Meta's own servers (ad review, link checks, crawlers) are not people. Meta publishes these
// address blocks for its network (AS32934); real shoppers never browse from them.
const V4 = ['31.13.24.0/21', '31.13.64.0/18', '45.64.40.0/22', '57.141.0.0/16', '57.142.0.0/15', '57.144.0.0/14', '66.220.144.0/20',
  '69.63.176.0/20', '69.171.224.0/19', '74.119.76.0/22', '102.132.96.0/20', '103.4.96.0/22', '129.134.0.0/16', '147.75.208.0/20',
  '157.240.0.0/16', '163.70.128.0/17', '163.77.128.0/17', '173.252.64.0/18', '179.60.192.0/22', '185.60.216.0/22', '185.89.216.0/22',
  '199.201.64.0/22', '204.15.20.0/22'];
const V6 = ['2a03:2880:', '2a03:83e0:', '2620:0:1c00:', '2620:10d:c'];

const toInt = (ip) => ip.split('.').reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;
const BLOCKS = V4.map((c) => { const [ip, bits] = c.split('/'); const mask = bits === '0' ? 0 : (~0 << (32 - Number(bits))) >>> 0; return [(toInt(ip) & mask) >>> 0, mask]; });

export function isMetaNetwork(ip) {
  if (!ip) return false;
  ip = ip.trim().toLowerCase().replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) { const n = toInt(ip); return BLOCKS.some(([net, mask]) => ((n & mask) >>> 0) === net); }
  return V6.some((p) => ip.startsWith(p));
}

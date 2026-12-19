'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const api = {};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../desktop/host.js'), 'utf8'),
  { window: { ElainaWallpaper: api } });
const cases = [
  [5,59,'night',6], [6,0,'day',17], [16,59,'day',17],
  [17,0,'dusk',20], [19,59,'dusk',20], [20,0,'night',30], [23,59,'night',30]
];
for (const [h, m, scene, boundary] of cases) {
  const now = new Date(2026, 11, 31, h, m, m ? 59 : 0, m ? 999 : 0);
  const result = api.clockAt(now);
  assert.equal(result.scene, scene);
  assert.equal(now.getTime()+result.delay, new Date(2026,11,31,boundary).getTime());
  assert(result.delay > 0);
}
process.env.TZ = 'America/New_York';
for (const [month, day, hours] of [[2,7,9], [9,31,11]]) {
  const evening = new Date(2026, month, day, 20);
  const morning = new Date(2026, month, day + 1, 6);
  const { delay } = api.clockAt(evening);
  assert.equal(delay, morning-evening);
  if (morning.getTimezoneOffset() !== evening.getTimezoneOffset()) assert.equal(delay, hours*3600000);
}
console.log('PASS local boundaries, midnight, new year and daylight saving changes');

const assert = require('assert');
const I = require('../islamic.js');
function same(g, exp) { assert.deepStrictEqual(g, exp); }
// Dates de référence (calendrier tabulaire)
same(I.fromGregorian(2000, 1, 1, 0), [1420, 9, 24]);
same(I.fromGregorian(2024, 3, 11, 0), [1445, 9, 1]);
same(I.fromGregorian(2024, 4, 10, 0), [1445, 10, 1]);
same(I.fromGregorian(2025, 3, 1, 0), [1446, 9, 1]);
same(I.fromGregorian(2026, 12, 16, 0), [1448, 7, 6]);
// Correction d'observation
same(I.fromGregorian(2026, 12, 16, 1), [1448, 7, 7]);
same(I.fromGregorian(2026, 12, 16, -1), [1448, 7, 5]);
// Aller-retour
for (const s of [[2024,3,11],[2024,4,10],[2025,3,1],[2026,12,16],[2026,1,1]]) {
  const h = I.fromGregorian(s[0], s[1], s[2], 0);
  same(I.toGregorian(h[0], h[1], h[2], 0), [s[0], s[1], s[2]]);
}
// Formats arabes / français
assert.ok(I.hijriAr([1448,7,6]).includes('رجب'));
assert.ok(I.hijriAr([1448,7,6]).includes('١٤٤٨'));
assert.strictEqual(I.hijriFr([1448,7,6]), '6 Rajab 1448 H');
assert.ok(I.gregorianAr(2026,12,16).startsWith('الأربعاء'));
assert.ok(I.gregorianFr(2026,12,16).startsWith('Mercredi'));
// Ramadan
const r = I.ramadanInfo(0, new Date(Date.UTC(2024,2,11)));
assert.strictEqual(r.active, true); assert.strictEqual(r.day, 1); assert.strictEqual(r.left, 29);
const r2 = I.ramadanInfo(0, new Date(Date.UTC(2026,11,16)));
assert.strictEqual(r2.active, false); assert.strictEqual(r2.year, 1448); assert.deepStrictEqual(r2.start, [2027,2,8]);
// Événements triés et futurs
const ev = I.upcomingEvents(0, 5, new Date(Date.UTC(2026,11,16)));
assert.strictEqual(ev.length, 5);
assert.ok(ev[0].nameFr === "Isra et Mi'raj");
assert.ok(ev[0].days >= 0);
for (let i=1;i<ev.length;i++) assert.ok(ev[i].epochDay >= ev[i-1].epochDay);
console.log('islamic.test.js: ALL OK');

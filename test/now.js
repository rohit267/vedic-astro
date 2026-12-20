// Vedic day, hora, panchang checks. Run: node test/now.js
global.Astronomy = require('../vendor/astronomy.browser.min.js');
['ephemeris', 'panchang', 'now'].forEach((m) => require('../js/' + m + '.js'));
const VA = globalThis.VA, A = global.Astronomy, assert = require('assert');
const ist = (ms) => new Date(ms).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });

// New Delhi, Sunday 20 Dec 2026, 14:00 IST. Sunrise 07:09, sunset 17:28 (published panchangs)
const ms = Date.parse('2026-12-20T08:30:00Z'), d = VA.vedicDay(ms, 28.6139, 77.209);
assert.strictEqual(d.weekday, 'Sunday');
assert.ok(Math.abs(Date.parse('2026-12-20T01:39:00Z') - d.sunrise) < 120000, 'sunrise ' + ist(d.sunrise));
assert.ok(Math.abs(Date.parse('2026-12-20T11:58:00Z') - d.sunset) < 120000, 'sunset ' + ist(d.sunset));
assert.strictEqual(d.horas[0].lord, 'Sun');                      // a day's first hora is its own lord
assert.deepStrictEqual(d.horas.slice(1, 4).map((h) => h.lord), ['Venus', 'Mercury', 'Moon']);
assert.strictEqual(VA.CHALDEAN[(VA.CHALDEAN.indexOf('Sun') + 24) % 7], 'Moon');   // 25th hora opens Monday
assert.strictEqual(d.horas[23].end, d.nextSunrise);
assert.strictEqual(Math.round(d.rahu[1]), Math.round(d.sunset));  // Sunday's Rahu Kaal is the last eighth

// Before sunrise it is still the previous Vedic day
assert.strictEqual(VA.vedicDay(Date.parse('2026-12-21T00:30:00Z'), 28.6139, 77.209).weekday, 'Sunday');
// Tokyo: sunrise is the previous evening in UTC, weekday must still be local
assert.strictEqual(VA.vedicDay(Date.parse('2026-12-21T03:00:00Z'), 35.68, 139.69).weekday, 'Monday');
// Polar night falls back to 6:00 / 18:00 local mean time
assert.ok(VA.vedicDay(ms, 78.2, 15.6).polar);
// Near the poles (and as polar night or midnight sun ends) the day must still hold the moment: every half hour of 2026
for (const [la, lo] of [[78.22, 15.65], [69.65, 18.96], [66.0, 25.0], [-77.85, 166.67]]) {
  for (let x = Date.UTC(2026, 0, 1); x < Date.UTC(2027, 0, 1); x += 1.75 * 3600000) {
    const dd = VA.vedicDay(x, la, lo);
    assert.ok(dd.sunrise <= x && x < dd.nextSunrise && dd.horas.some((h) => x >= h.start && x < h.end) && dd.chog.some((c) => x >= c.start && x < c.end), `day misses ${new Date(x).toISOString()} at ${la}`);
  }
}

// At a new moon the tithi turns from Amavasya to Pratipada, and the computed end lands on it
const nm = A.SearchMoonPhase(0, A.MakeTime(new Date(ms)), 40).date.getTime();
assert.strictEqual(VA.panchangAt(nm - 600000).tithi.name, 'Amavasya');
const p = VA.panchangAt(nm + 600000);
assert.strictEqual(p.tithi.name, 'Pratipada');
assert.strictEqual(p.karana.name, 'Kimstughna');
assert.ok(Math.abs(VA.panchangAt(nm - 3 * 3600000).tithi.endMs - nm) < 120000, 'tithi end off by > 2 min (ayanamsa-free elongation)');
const q = VA.panchangAt(ms);
assert.ok(q.nakshatra.endMs > ms && q.nakshatra.endMs - ms < 1.3 * 86400000);
assert.ok(VA.panchangAt(q.nakshatra.endMs + 60000).nakshatra.idx === (q.nakshatra.idx + 1) % 27);

const g = VA.ghatiOf(d.sunrise + 24 * 60000 * 21 + 24000 * 34 + 400 * 12, d.sunrise);
assert.deepStrictEqual(g, { ghati: 21, pala: 34, vipala: 12 });

// Choghadiya: Sunday's day and Monday's night run in their published orders
assert.deepStrictEqual(d.chog.slice(0, 8).map((c) => c.name), ['Udveg', 'Char', 'Labh', 'Amrit', 'Kaal', 'Shubh', 'Rog', 'Udveg']);
assert.deepStrictEqual(d.chog.slice(8).map((c) => c.name), ['Shubh', 'Amrit', 'Char', 'Rog', 'Kaal', 'Labh', 'Udveg', 'Shubh']);
const mon = VA.vedicDay(Date.parse('2026-12-21T08:30:00Z'), 28.6139, 77.209);
assert.deepStrictEqual(mon.chog.slice(8).map((c) => c.name), ['Char', 'Rog', 'Kaal', 'Labh', 'Udveg', 'Shubh', 'Amrit', 'Char']);
// Monday Delhi: Dur Muhurtam about 12:39-13:20 and 14:43-15:24 (9th and 12th muhurta), Nishita near midnight
const near = (ms, hhmm) => Math.abs(ms - Date.parse(`2026-12-21T${hhmm}:00+05:30`)) < 90000;
assert.ok(near(mon.dur[0][0], '12:39') && near(mon.dur[0][1], '13:20') && near(mon.dur[1][0], '14:43') && near(mon.dur[1][1], '15:24'), 'dur muhurtam');
assert.ok(ist(mon.nishita[0]).startsWith('23:5'), 'nishita ' + ist(mon.nishita[0]));
assert.strictEqual(mon.brahma[1], mon.nextSunrise - (mon.nextSunrise - mon.sunset) / 15);
// Good windows never overlap a bad period; the moment reading finds Rahu Kaal
const bad = [mon.rahu, mon.yama, mon.gulika, ...mon.dur];
VA.goodWindows(mon).forEach((w) => bad.forEach(([a, b]) => assert.ok(w.end <= a || w.start >= b, 'window overlaps a bad period')));
assert.strictEqual(VA.momentAt(mon, (mon.rahu[0] + mon.rahu[1]) / 2).bad.name, 'Rahu Kaal');

// Planet details: the Sun-Moon sky angle is the elongation; Jupiter sees its 5th, 7th and 9th signs only
const pd = VA.planetDetails(ms, 28.6139, 77.209, 'Jupiter'), sunMoon = VA.planetDetails(ms, 28.6139, 77.209, 'Sun').rows.find((x) => x.name === 'Moon');
assert.ok(Math.abs(sunMoon.sep - A.AngleFromSun(A.Body.Moon, A.MakeTime(new Date(ms)))) < 0.2, 'sun-moon angle');
pd.rows.forEach((x) => assert.strictEqual(x.sees, [5, 7, 9].includes(x.house)));
assert.ok(pd.dist > 3.9 && pd.dist < 6.5 && pd.rows.length === 8);
assert.ok(VA.planetDetails(ms, 28.6139, 77.209, 'Rahu').retro);

// Calendars: 20 Dec 2026 is Margashirsha Shukla (Mokshada Ekadashi), VS 2083, Shaka 1948 Parabhava
const vd = VA.vedicDate(ms);
assert.deepStrictEqual([vd.masa, vd.paksha, vd.vikram, vd.shaka, vd.samvatsara, vd.ritu, vd.ayana], ['Margashirsha', 'Shukla', 2083, 1948, 'Parabhava', 'Hemanta', 'Dakshinayana']);
// the new year (Chaitra) began 19 Mar 2026: a week before it is still Phalguna of VS 2082
assert.deepStrictEqual([VA.vedicDate(Date.parse('2026-03-12T06:00:00Z')).masa, VA.vedicDate(Date.parse('2026-03-12T06:00:00Z')).vikram], ['Phalguna', 2082]);
assert.deepStrictEqual([VA.vedicDate(Date.parse('2026-03-25T06:00:00Z')).masa, VA.vedicDate(Date.parse('2026-03-25T06:00:00Z')).vikram], ['Chaitra', 2083]);
// 2026 has an adhika Jyeshtha (17 May to 15 Jun)
assert.ok(VA.vedicDate(Date.parse('2026-06-01T06:00:00Z')).adhika, 'adhika jyeshtha 2026');
assert.ok(Math.abs(VA.julianDay(ms) - (2451545 + A.MakeTime(new Date(ms)).ut)) < 1e-6);
assert.deepStrictEqual(VA.julianCalendar(VA.julianDay(ms)), { year: 2026, month: 12, day: 7 });   // 13 days behind
assert.deepStrictEqual(VA.julianCalendar(VA.julianDay(Date.UTC(1582, 9, 15, 12))), { year: 1582, month: 10, day: 5 });

// Eclipses: 2 Aug 2027 is total on Earth and partial (about 8% of the Sun) from Delhi
const ec = VA.eclipsesFrom(Date.parse('2027-07-01T00:00:00Z'), 28.6139, 77.209);
assert.ok(ec.global.kind === 'total' && new Date(ec.global.peak).toISOString().startsWith('2027-08-02T10'), 'global eclipse');
assert.ok(ec.local.kind === 'partial' && Math.abs(ec.local.obscuration - 0.08) < 0.02, 'local eclipse ' + ec.local.obscuration);
assert.ok(ec.lunar.peak > Date.parse('2027-07-01T00:00:00Z') && ec.lunar.penumbral[0] < ec.lunar.peak);

const s = VA.skyAt(ms, 28.6139, 77.209);
assert.strictEqual(s.planets.length, 9);
assert.ok(s.sunAlt > 0 && s.sunAlt < 45);
console.log('now.js OK: sunrise', ist(d.sunrise), 'sunset', ist(d.sunset), '|', q.tithi.paksha, q.tithi.name, '|', q.nakshatra.name, '|', q.yoga.name, '|', q.karana.name);

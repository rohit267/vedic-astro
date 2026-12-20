// Eclipse search vs NASA (Espenak, eclipse.gsfc.nasa.gov decade tables 2021-2030). Run: node test/eclipses.js
global.Astronomy = require('../vendor/astronomy.browser.min.js');
const A = global.Astronomy, assert = require('assert');
// [date, greatest eclipse in TD (TT), type]; UT = TD - deltaT (about 69-70 s in these years)
const SOLAR = [['2024-04-08', '18:18:29', 'total'], ['2024-10-02', '18:46:13', 'annular'], ['2025-03-29', '10:48:36', 'partial'],
  ['2025-09-21', '19:43:04', 'partial'], ['2026-02-17', '12:13:05', 'annular'], ['2026-08-12', '17:47:05', 'total'],
  ['2027-02-06', '16:00:47', 'annular'], ['2027-08-02', '10:07:49', 'total'], ['2028-01-26', '15:08:58', 'annular'],
  ['2028-07-22', '02:56:39', 'total'], ['2029-01-14', '17:13:47', 'partial'], ['2029-06-12', '04:06:13', 'partial'],
  ['2029-07-11', '15:37:18', 'partial'], ['2029-12-05', '15:03:57', 'partial'], ['2030-06-01', '06:29:13', 'annular'],
  ['2030-11-25', '06:51:37', 'total']];
const LUNAR = [['2024-03-25', '07:13:59', 'penumbral'], ['2024-09-18', '02:45:25', 'partial'], ['2025-03-14', '06:59:56', 'total'],
  ['2025-09-07', '18:12:58', 'total'], ['2026-03-03', '11:34:52', 'total'], ['2026-08-28', '04:14:04', 'partial'],
  ['2027-02-20', '23:14:06', 'penumbral'], ['2027-07-18', '16:04:09', 'penumbral'], ['2027-08-17', '07:14:59', 'penumbral'],
  ['2028-01-12', '04:14:13', 'partial'], ['2028-07-06', '18:20:57', 'partial'], ['2028-12-31', '16:53:15', 'total'],
  ['2029-06-26', '03:23:22', 'total'], ['2029-12-20', '22:43:12', 'total'], ['2030-06-15', '18:34:34', 'partial'],
  ['2030-12-09', '22:28:51', 'penumbral']];
const DT = 70000;
const ut = ([d, td]) => Date.parse(`${d}T${td}Z`) - DT;

let worst = 0;
function check(name, list, first, next) {
  let e = first(A.MakeTime(new Date('2024-01-01T00:00:00Z')));
  for (const row of list) {
    const off = Math.abs(e.peak.date.getTime() - ut(row)) / 60000;
    assert.strictEqual(e.kind, row[2], `${name} ${row[0]}: ${e.kind} vs NASA ${row[2]}`);
    assert.ok(off < 2, `${name} ${row[0]}: peak off by ${off.toFixed(1)} min`);
    worst = Math.max(worst, off);
    e = next(e.peak);
  }
}
check('solar', SOLAR, A.SearchGlobalSolarEclipse, A.NextGlobalSolarEclipse);
check('lunar', LUNAR, A.SearchLunarEclipse, A.NextLunarEclipse);
// The shadow on the ground: NASA puts 2 Aug 2027's greatest eclipse at 25.5 N, 33.2 E (near Luxor)
['ephemeris', 'panchang', 'now'].forEach((m) => require('../js/' + m + '.js'));
const g27 = A.SearchGlobalSolarEclipse(A.MakeTime(new Date('2027-07-01T00:00:00Z'))), sh = globalThis.VA.moonShadow(g27.peak.date.getTime());
assert.ok(Math.abs(sh.hit.lat - 25.5) < 0.5 && Math.abs(sh.hit.lon - 33.2) < 0.5, `shadow at ${sh.hit.lat.toFixed(2)}, ${sh.hit.lon.toFixed(2)}`);
assert.ok(sh.gamma < 0.2, 'gamma ' + sh.gamma);   // NASA: gamma 0.142
const track = globalThis.VA.shadowTrack(g27.peak.date.getTime());
assert.ok(track.length > 60 && track[0].lon < -20 && track[track.length - 1].lon > 50, 'track runs Atlantic to Indian Ocean');
// Grahan from Delhi on 2 Aug 2027: partial, Sun up, Sutak 12 h before first contact; and it blocks good windows
const VA = globalThis.VA, ec27 = VA.eclipsesFrom(Date.parse('2027-08-01T00:00:00Z'), 28.6139, 77.209), gr = VA.grahanList(ec27).find((x) => x.what === 'solar eclipse');
assert.ok(gr && gr.start < gr.peak && gr.peak < gr.end && gr.end - gr.start < 3 * 3600000 && gr.start - gr.sutak === 12 * 3600000, 'surya grahan');
const day27 = VA.vedicDay(gr.peak, 28.6139, 77.209), extra = [['Surya grahan', [gr.start, gr.end]], ['Sutak', [gr.sutak, gr.start]]];
assert.strictEqual(VA.momentAt(day27, gr.peak, extra).bad.name, 'Surya grahan');
VA.goodWindows(day27, extra.map((x) => x[1])).forEach((w) => assert.ok(w.end <= gr.sutak || w.start >= gr.end, 'good window inside grahan or sutak'));
// 31 Dec 2028 total lunar eclipse is seen from India (Moon up in the evening)
const ec28 = VA.eclipsesFrom(Date.parse('2028-12-30T00:00:00Z'), 28.6139, 77.209);
assert.ok(ec28.lunar.kind === 'total' && ec28.lunar.visible, 'chandra grahan 2028 visible from Delhi');
// Under the midnight sun the eclipse is not cut at a stand-in sunset: Longyearbyen, 12 Aug 2026, 16:28 to 18:19 UT
const lyr = VA.eclipsesFrom(Date.parse('2026-08-11T00:00:00Z'), 78.22, 15.65);
assert.ok(lyr.local.visible && lyr.local.visible[1] - Date.parse('2026-08-12T18:15:00Z') > 0, 'midnight-sun eclipse cut short');
console.log(`shadow OK: 2 Aug 2027 centre at ${sh.hit.lat.toFixed(2)} N, ${sh.hit.lon.toFixed(2)} E, gamma ${sh.gamma.toFixed(3)}, track ${track.length} points`);
console.log(`eclipses OK: all ${SOLAR.length} solar and ${LUNAR.length} lunar eclipses 2024-2030 match NASA in type, none missed, peaks within ${worst.toFixed(1)} min`);

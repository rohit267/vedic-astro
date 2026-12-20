// The 3D sphere puts the Sun, Moon and planets where the real sky has them. Run: node test/sky3d.mjs
import { createRequire } from 'module';
import assert from 'assert';
const require = createRequire(import.meta.url);
globalThis.Astronomy = require('../vendor/astronomy.browser.min.js');
['ephemeris', 'panchang', 'now'].forEach((m) => require('../js/' + m + '.js'));
const { Group, Vector3 } = await import('../vendor/three.min.js');
const { orient, ecl, equ } = await import('../js/sky3d.js');
const VA = globalThis.VA, A = globalThis.Astronomy, D2R = Math.PI / 180;

const f = { equator: new Group(), celestial: new Group(), ecliptic: new Group(), sidereal: new Group() };
f.equator.add(f.celestial); f.celestial.add(f.ecliptic); f.ecliptic.add(f.sidereal);
let worst = 0;
for (const [lat, lon] of [[28.61, 77.21], [23.80, 86.43], [51.5, -0.13], [-33.9, 151.2], [64.1, -21.9]]) {
  const obs = new A.Observer(lat, lon, 0);
  for (let k = 0; k < 40; k++) {
    const ms = Date.UTC(2026, 0, 1) + k * 9.37 * 86400000 + k * 3.1 * 3600000, t = VA.timeOf(new Date(ms));
    orient(f, t, { lat, lon });
    f.equator.updateMatrixWorld(true);
    for (const body of ['Sun', 'Moon', 'Mars', 'Jupiter', 'Saturn']) {
      const elat = body === 'Sun' ? 0 : body === 'Moon' ? A.EclipticGeoMoon(t).lat : A.Ecliptic(A.GeoVector(A.Body[body], t, true)).elat;
      const w = ecl(VA.siderealLon(body, t), elat, 1).applyMatrix4(f.sidereal.matrixWorld).normalize();
      const eq = A.Equator(A.Body[body], t, obs, true, true), hz = A.Horizon(t, obs, eq.ra, eq.dec, null);
      const az = hz.azimuth * D2R, alt = hz.altitude * D2R;   // azimuth from north toward east; x east, z south
      const want = new Vector3(Math.cos(alt) * Math.sin(az), Math.sin(alt), -Math.cos(alt) * Math.cos(az));
      // the Moon is topocentric in Horizon but geocentric on the sphere: allow its 1 degree parallax
      const err = w.angleTo(want) / D2R;
      if (body !== 'Moon') worst = Math.max(worst, err);
      assert.ok(err < (body === 'Moon' ? 1.1 : 0.02), `${body} at ${lat},${lon} off by ${err.toFixed(3)} deg`);
    }
    // the hora ring (hour angle and declination in the equator frame) passes through the Sun
    const eq = A.Equator(A.Body.Sun, t, obs, true, true), h = (A.SiderealTime(t) + lon / 15 - eq.ra) * 15 * D2R;
    const ring = equ(h, eq.dec * D2R, 1).applyMatrix4(f.equator.matrixWorld);
    const sun = ecl(VA.siderealLon('Sun', t), 0, 1).applyMatrix4(f.sidereal.matrixWorld);
    assert.ok(ring.angleTo(sun) / D2R < 0.02, 'hora ring misses the Sun');
  }
}
console.log(`sky3d OK: planets within ${(worst * 3600).toFixed(1)}" of the real sky at 5 places x 40 moments`);

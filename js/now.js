/* now.js: Vedic time at a place: the day from sunrise to sunrise, its 24 horas
 * (planetary hours), ghati / pala / vipala, the panchang, Rahu Kaal and friends,
 * and where the planets stand. Depends on ephemeris.js + panchang.js. */
(function (root) {
  const VA = (root.VA = root.VA || {});
  const AE = () => (typeof window !== 'undefined' ? window : root).Astronomy;
  const H = 3600000, DAY = 24 * H, GHATI = 24 * 60000, PALA = 24000, VIPALA = 400;

  const VARA = ['Ravivara', 'Somavara', 'Mangalavara', 'Budhavara', 'Guruvara', 'Shukravara', 'Shanivara'];
  const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const VARA_LORD = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
  // Chaldean order, slowest to fastest; each hora's lord is the next one down the list
  const CHALDEAN = ['Saturn', 'Jupiter', 'Mars', 'Sun', 'Venus', 'Mercury', 'Moon'];
  // Which eighth of the daytime each period takes, Sunday to Saturday
  const KAAL = { rahu: [8, 2, 7, 5, 6, 4, 3], yama: [5, 4, 3, 2, 1, 7, 6], gulika: [7, 6, 5, 4, 3, 2, 1] };
  // Choghadiya: one per planet in hora order (Sun, Venus, Mercury, Moon, Saturn, Jupiter, Mars)
  const CHOG = ['Udveg', 'Char', 'Labh', 'Amrit', 'Kaal', 'Shubh', 'Rog'];
  const CHOG_TONE = { Amrit: 'good', Shubh: 'good', Labh: 'good', Char: 'fair', Udveg: 'bad', Kaal: 'bad', Rog: 'bad' };
  const CHOG_USE = { Amrit: 'the best of all, good for anything', Shubh: 'auspicious, good for ceremonies and new work',
    Labh: 'gain, good for business and study', Char: 'moving, good for travel', Udveg: 'anxiety, avoid new work',
    Kaal: 'loss, avoid new work', Rog: 'illness and disputes, avoid new work' };
  // Dur Muhurtam: which of the 15 day muhurtas (and, on Tuesday, the 7th of the night) to avoid, Sunday to Saturday
  const DUR = [[14], [9, 12], [4, 'n7'], [8], [6, 12], [4, 9], [1, 2]];
  const DEVA = { Sun: 'सूर्य', Moon: 'चन्द्र', Mars: 'मंगल', Mercury: 'बुध', Jupiter: 'गुरु', Venus: 'शुक्र', Saturn: 'शनि', Rahu: 'राहु', Ketu: 'केतु' };
  // Navaratna: each planet's gemstone colour (ruby, pearl, coral, emerald, yellow sapphire, diamond, blue sapphire, hessonite, cat's eye)
  const GEM = { Sun: '#d8343f', Moon: '#ece4d2', Mars: '#f2714f', Mercury: '#2fa56c', Jupiter: '#f2c64a',
    Venus: '#f4f6fb', Saturn: '#4561d6', Rahu: '#c97a3b', Ketu: '#b9b27c' };
  const SIGN_DEVA = ['मेष', 'वृषभ', 'मिथुन', 'कर्क', 'सिंह', 'कन्या', 'तुला', 'वृश्चिक', 'धनु', 'मकर', 'कुम्भ', 'मीन'];
  // What each hora is traditionally used for
  const HORA_USE = {
    Sun: 'meeting officials, asking for recognition, matters of health and father',
    Moon: 'travel, dealing with the public, home and mother, anything that should grow',
    Mars: 'physical work, sport, property, settling disputes; keep the temper down',
    Mercury: 'study, writing, trade, contracts and messages',
    Jupiter: 'learning, advice, ceremonies, money and any good new start',
    Venus: 'love, art, buying clothes or jewellery, pleasure and comfort',
    Saturn: 'hard routine work, repairs, old debts; a poor time to begin something new',
  };
  const TITHI = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami',
    'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Purnima'];
  const YOGA = ['Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma', 'Dhriti', 'Shula',
    'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra', 'Siddhi', 'Vyatipata', 'Variyana', 'Parigha',
    'Shiva', 'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti'];
  const KARANA = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti'];

  /* The Vedic day holding `ms`: last sunrise, sunset, next sunrise, weekday, 24 horas and
   * the daytime periods. Where the Sun does not rise or set (polar), 6:00 and 18:00
   * local mean time stand in and `polar` is set. */
  function vedicDay(ms, lat, lon) {
    const A = AE(), obs = new A.Observer(lat, lon, 0);
    const find = (from, dir) => { const t = A.SearchRiseSet(A.Body.Sun, obs, dir, A.MakeTime(new Date(from)), 1.5); return t && t.date.getTime(); };
    let sr = find(ms - 1.2 * DAY, +1), next = sr && find(sr + 60000, +1);
    while (next && next <= ms) { sr = next; next = find(sr + 60000, +1); }
    let ss = sr && find(sr, -1), polar = false;
    if (!sr || sr > ms || !next || !ss || ss > next || next - sr > 1.5 * DAY) {   // no ordinary sunrise and sunset around ms
      const lmt = lon / 15 * H, six = Math.floor((ms + lmt - 6 * H) / DAY) * DAY + 6 * H - lmt;
      sr = six; ss = six + 12 * H; next = six + DAY; polar = true;
    }
    const vara = new Date(sr + lon / 15 * H).getUTCDay();   // weekday of the sunrise, local mean time
    const dayLen = ss - sr, nightLen = next - ss, first = CHALDEAN.indexOf(VARA_LORD[vara]);
    const horas = Array.from({ length: 24 }, (_, i) => {
      const day = i < 12, k = day ? i : i - 12, base = day ? sr : ss, len = (day ? dayLen : nightLen) / 12;
      return { lord: CHALDEAN[(first + i) % 7], start: base + k * len, end: base + (k + 1) * len, day };
    });
    const eighth = (n) => [sr + (n - 1) * dayLen / 8, sr + n * dayLen / 8];
    const muhurta = dayLen / 15, nm = nightLen / 15, c0 = [0, 3, 6, 2, 5, 1, 4][vara];
    // day choghadiyas step +1 through the list, night ones +5, the night starting 5 on from the day
    const chog = Array.from({ length: 16 }, (_, i) => {
      const day = i < 8, k = day ? i : i - 8, len = (day ? dayLen : nightLen) / 8, base = day ? sr : ss;
      const name = CHOG[(day ? c0 + k : c0 + 5 + 5 * k) % 7];
      return { name, tone: CHOG_TONE[name], start: base + k * len, end: base + (k + 1) * len, day };
    });
    const dur = DUR[vara].map((n) => typeof n === 'number' ? [sr + (n - 1) * muhurta, sr + n * muhurta] : [ss + 6 * nm, ss + 7 * nm]);
    if (vara === 6) dur.splice(0, 2, [dur[0][0], dur[1][1]]);   // Saturday's two are back to back
    return {
      sunrise: sr, sunset: ss, nextSunrise: next, polar, vara, varaName: VARA[vara], weekday: WEEKDAY[vara],
      horas, chog, dur, rahu: eighth(KAAL.rahu[vara]), yama: eighth(KAAL.yama[vara]), gulika: eighth(KAAL.gulika[vara]),
      abhijit: vara === 3 ? null : [sr + 7 * muhurta, sr + 8 * muhurta],   // not counted on Wednesdays
      brahma: [next - 2 * nm, next - nm], nishita: [ss + 7 * nm, ss + 8 * nm],
    };
  }

  /* Good windows of the day: an Amrit, Shubh or Labh choghadiya with no Rahu Kaal, Yamaganda,
   * Gulika or Dur Muhurtam inside it. Each window keeps its choghadiya's name. */
  function goodWindows(day, extra = []) {
    const bad = [day.rahu, day.yama, day.gulika, ...day.dur, ...extra];
    const out = [];
    day.chog.filter((c) => c.tone === 'good').forEach((c) => {
      let parts = [[c.start, c.end]];
      bad.forEach(([a, b]) => { parts = parts.flatMap(([x, y]) => b <= x || a >= y ? [[x, y]] : [[x, a], [b, y]].filter(([p, q]) => q - p > 60000)); });
      parts.forEach(([start, end]) => out.push({ start, end, name: c.name }));
    });
    return out.sort((a, b) => a.start - b.start);
  }

  // What the moment is like: the first bad period it falls in (an eclipse or its Sutak first), else its choghadiya
  function momentAt(day, ms, extra = []) {
    const inside = (x) => x && ms >= x[0] && ms < x[1];
    const named = [...extra, ['Rahu Kaal', day.rahu], ['Yamaganda', day.yama], ['Gulika Kaal', day.gulika], ...day.dur.map((d) => ['Dur Muhurtam', d])];
    const hit = named.find(([, x]) => inside(x));
    const chog = day.chog.find((c) => ms >= c.start && ms < c.end);
    const next = goodWindows(day, extra.map((x) => x[1])).find((w) => w.end > ms) || null;   // may be the one running now
    return { bad: hit ? { name: hit[0], end: hit[1][1] } : null, chog, next, abhijit: inside(day.abhijit), brahma: inside(day.brahma) };
  }

  // Ghati (24 min), pala (24 s) and vipala (0.4 s) since sunrise
  function ghatiOf(ms, sunrise) {
    const e = Math.max(0, ms - sunrise);
    return { ghati: Math.floor(e / GHATI), pala: Math.floor((e % GHATI) / PALA), vipala: Math.floor((e % PALA) / VIPALA) };
  }

  const sid = (body, ms) => VA.siderealLon(body, VA.timeOf(new Date(ms)));
  const moon = (ms) => sid('Moon', ms);
  const elong = (ms) => VA.norm360(moon(ms) - sid('Sun', ms));
  const sum = (ms) => VA.norm360(moon(ms) + sid('Sun', ms));
  // When the ever-growing angle f next reaches target: Newton steps on a one-hour slope
  function reach(f, target, ms) {
    for (let i = 0; i < 8; i++) {
      const d = (((target - f(ms)) % 360) + 540) % 360 - 180;
      if (Math.abs(d) < 1e-5) break;
      ms += d / (VA.norm360(f(ms + H) - f(ms)) / H);
    }
    return ms;
  }

  // Tithi, Moon's nakshatra, yoga and karana at ms, each with the moment it ends
  function panchangAt(ms) {
    const e = elong(ms), m = moon(ms), y = sum(ms);
    const ti = Math.floor(e / 12), ni = Math.floor(m / VA.NAK_LEN), yi = Math.floor(y / VA.NAK_LEN), ki = Math.floor(e / 6);
    const kname = ki === 0 ? 'Kimstughna' : ki >= 57 ? ['Shakuni', 'Chatushpada', 'Naga'][ki - 57] : KARANA[(ki - 1) % 7];
    return {
      tithi: { idx: ti, name: ti === 29 ? 'Amavasya' : TITHI[ti % 15], paksha: ti < 15 ? 'Shukla' : 'Krishna', endMs: reach(elong, (ti + 1) * 12, ms) },
      nakshatra: { idx: ni, name: VA.NAKSHATRAS[ni], pada: Math.floor((m % VA.NAK_LEN) / VA.PADA_LEN) + 1, endMs: reach(moon, (ni + 1) * VA.NAK_LEN, ms) },
      yoga: { idx: yi, name: YOGA[yi], endMs: reach(sum, (yi + 1) * VA.NAK_LEN, ms) },
      karana: { idx: ki, name: kname, endMs: reach(elong, (ki + 1) * 6, ms) },
    };
  }

  // Sidereal positions of the nine planets, the rising sign and the Sun's altitude
  function skyAt(ms, lat, lon) {
    const A = AE(), t = VA.timeOf(new Date(ms)), rk = VA.rahuKetu(t), obs = new A.Observer(lat, lon, 0);
    const planets = VA.PLANETS.map((p) => {
      const l = p === 'Rahu' ? rk.rahu : p === 'Ketu' ? rk.ketu : VA.siderealLon(p, t);
      return { ...VA.decompose(l), name: p, retro: p === 'Rahu' || p === 'Ketu' || VA.isRetro(p, t) };
    });
    const eq = A.Equator(A.Body.Sun, t, obs, true, true);
    return { planets, asc: VA.ascendant(t, lat, lon), sunAlt: A.Horizon(t, obs, eq.ra, eq.dec, 'normal').altitude };
  }

  // Graha drishti, counted in signs from the planet: all see the 7th; Mars, Jupiter, Saturn and (one common view) the nodes see more
  const DRISHTI = { Mars: [4, 7, 8], Jupiter: [5, 7, 9], Saturn: [3, 7, 10], Rahu: [5, 7, 9], Ketu: [5, 7, 9] };
  const sees = (p, n) => (DRISHTI[p] || [7]).includes(n);
  const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

  /* One planet at a moment, seen from a place: where it is, how fast it moves, how far, how high,
   * and for every other planet the gap in longitude, the true angle on the sky and the aspects. */
  function planetDetails(ms, lat, lon, name) {
    const A = AE(), t = VA.timeOf(new Date(ms)), obs = new A.Observer(lat, lon, 0);
    const lonAt = (p, tt) => p === 'Rahu' ? VA.rahuKetu(tt).rahu : p === 'Ketu' ? VA.rahuKetu(tt).ketu : VA.siderealLon(p, tt);
    const node = (p) => p === 'Rahu' || p === 'Ketu';
    const all = VA.PLANETS.map((p) => ({
      ...VA.decompose(lonAt(p, t)), name: p,
      lat: node(p) || p === 'Sun' ? 0 : p === 'Moon' ? A.EclipticGeoMoon(t).lat : A.Ecliptic(A.GeoVector(A.Body[p], t, true)).elat,
    }));
    const me = all.find((x) => x.name === name), sun = all[0], r = Math.PI / 180;
    const speed = (((lonAt(name, VA.timeOf(new Date(ms + 43200000))) - lonAt(name, VA.timeOf(new Date(ms - 43200000)))) % 360) + 540) % 360 - 180;
    let dist = null, alt = null, az = null;
    if (!node(name)) {
      dist = name === 'Moon' ? A.GeoMoon(t).Length() : A.GeoVector(A.Body[name], t, true).Length();
      const eq = A.Equator(A.Body[name], t, obs, true, true), hz = A.Horizon(t, obs, eq.ra, eq.dec, 'normal');
      alt = hz.altitude; az = hz.azimuth;
    }
    const sep = (a, b) => Math.acos(Math.max(-1, Math.min(1, Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lon - b.lon) * r)))) / r;
    const rows = all.filter((x) => x !== me).map((x) => {
      const house = ((x.signIdx - me.signIdx + 12) % 12) + 1, back = ((me.signIdx - x.signIdx + 12) % 12) + 1;
      return { name: x.name, gap: Math.abs((((x.lon - me.lon) % 360) + 540) % 360 - 180), sep: sep(me, x), house, sees: sees(name, house), seenBy: sees(x.name, back) };
    });
    const retro = node(name) || speed < 0;
    return {
      ...me, speed, retro, dist, alt, az, where: az == null ? '' : COMPASS[Math.round(az / 45) % 8],
      dignity: node(name) ? '' : VA.dignity(name, me.signIdx),
      combust: !node(name) && name !== 'Sun' && VA.isCombust(name, me.lon, sun.lon, retro), rows,
    };
  }

  const MASA = ['Chaitra', 'Vaishakha', 'Jyeshtha', 'Ashadha', 'Shravana', 'Bhadrapada', 'Ashwin', 'Kartika',
    'Margashirsha', 'Pausha', 'Magha', 'Phalguna'];
  const RITU = ['Vasanta', 'Grishma', 'Varsha', 'Sharad', 'Hemanta', 'Shishira'];
  const SAMVATSARA = ['Prabhava', 'Vibhava', 'Shukla', 'Pramoda', 'Prajapati', 'Angirasa', 'Shrimukha', 'Bhava', 'Yuva',
    'Dhatri', 'Ishvara', 'Bahudhanya', 'Pramathi', 'Vikrama', 'Vrisha', 'Chitrabhanu', 'Svabhanu', 'Tarana', 'Parthiva',
    'Vyaya', 'Sarvajit', 'Sarvadhari', 'Virodhi', 'Vikriti', 'Khara', 'Nandana', 'Vijaya', 'Jaya', 'Manmatha', 'Durmukhi',
    'Hevilambi', 'Vilambi', 'Vikari', 'Sharvari', 'Plava', 'Shubhakrit', 'Shobhakrit', 'Krodhi', 'Vishvavasu', 'Parabhava',
    'Plavanga', 'Kilaka', 'Saumya', 'Sadharana', 'Virodhikrit', 'Paridhavi', 'Pramadi', 'Ananda', 'Rakshasa', 'Nala',
    'Pingala', 'Kalayukti', 'Siddharthi', 'Raudra', 'Durmati', 'Dundubhi', 'Rudhirodgari', 'Raktakshi', 'Krodhana', 'Akshaya'];

  /* The Hindu lunisolar date of a moment. An Amanta month runs new moon to new moon and is named
   * for the sign the Sun is in when it starts (Sun in Pisces: Chaitra); with no sankranti inside
   * it (the Sun in the same sign at both new moons) it is an adhika (extra) month. Purnimanta
   * months start at full moon, so their Krishna half takes the next month's name. */
  function vedicDate(ms) {
    const A = AE(), day = 86400000, sunSign = (t) => Math.floor(VA.siderealLon('Sun', t) / 30);
    let prev = A.SearchMoonPhase(0, A.MakeTime(new Date(ms - 31 * day)), 31);
    for (let n = prev && A.SearchMoonPhase(0, A.MakeTime(new Date(prev.date.getTime() + day)), 31); n && n.date.getTime() <= ms;
      prev = n, n = A.SearchMoonPhase(0, A.MakeTime(new Date(n.date.getTime() + day)), 31));
    const next = A.SearchMoonPhase(0, A.MakeTime(new Date(prev.date.getTime() + day)), 31);
    const s0 = sunSign(prev), m = (s0 + 1) % 12, adhika = s0 === sunSign(next);
    const pan = panchangAt(ms), krishna = pan.tithi.paksha === 'Krishna';
    const g = new Date(ms + 5.5 * 3600000), gy = g.getUTCFullYear(), gm = g.getUTCMonth() + 1;   // Indian civil date
    const start = m >= 9 && gm <= 4 ? gy - 1 : gy;   // the lunar year began at the last Chaitra new moon
    const shaka = start - 78, sun = VA.siderealLon('Sun', VA.timeOf(new Date(ms)));
    return {
      masa: MASA[m], adhika, purnimanta: MASA[krishna && !adhika ? (m + 1) % 12 : m], paksha: pan.tithi.paksha, tithi: pan.tithi.name,
      vikram: start + 57, shaka, kali: start + 3101, samvatsara: SAMVATSARA[((shaka + 11) % 60 + 60) % 60],
      ritu: RITU[Math.floor(m / 2)], ayana: sun >= 270 || sun < 90 ? 'Uttarayana' : 'Dakshinayana', solar: VA.SIGNS[Math.floor(sun / 30)],
    };
  }

  // Julian Day (UT) of a moment, and the date in the Julian calendar for a Julian Day (Meeus, ch. 7)
  const julianDay = (ms) => ms / 86400000 + 2440587.5;
  function julianCalendar(jd) {
    const z = Math.floor(jd + 0.5), b = z + 1524, c = Math.floor((b - 122.1) / 365.25);
    const e = Math.floor((b - Math.floor(365.25 * c)) / 30.6001), d = b - Math.floor(365.25 * c) - Math.floor(30.6001 * e);
    const month = e < 14 ? e - 1 : e - 13;
    return { year: month > 2 ? c - 4716 : c - 4715, month, day: d };
  }

  /* The eclipses running at a moment or coming next: the solar one anywhere on Earth, the solar one
   * seen from this place (with the share of the Sun covered at its peak), and the lunar one. */
  function eclipsesFrom(ms, lat, lon) {
    const A = AE(), from = A.MakeTime(new Date(ms - 3 * 86400000)), obs = new A.Observer(lat, lon, 0), t = (x) => x.date.getTime();
    let g = A.SearchGlobalSolarEclipse(from);
    while (t(g.peak) + 3 * 3600000 < ms) g = A.NextGlobalSolarEclipse(g.peak);
    let l = A.SearchLocalSolarEclipse(from, obs);
    while (t(l.partial_end.time) < ms) l = A.NextLocalSolarEclipse(l.peak.time, obs);
    let m = A.SearchLunarEclipse(from);
    while (t(m.peak) + m.sd_penum * 60000 < ms) m = A.NextLunarEclipse(m.peak);
    const span = (sd) => sd ? [t(m.peak) - sd * 60000, t(m.peak) + sd * 60000] : null;
    // what can be seen from here: the solar one while the Sun is up, the lunar shadow phase while the Moon is up
    // the stretch of [a, b] with the body above the horizon, sampled every 2 minutes
    const upSpan = (body, a, b) => {
      let v = null;
      for (let x = a; x <= b; x += 120000) {
        const tt = A.MakeTime(new Date(x)), eq = A.Equator(body, tt, obs, true, true);
        if (A.Horizon(tt, obs, eq.ra, eq.dec, 'normal').altitude > 0) v = v ? [v[0], x] : [x, x];
      }
      return v && v[1] > v[0] ? v : null;
    };
    const sv = upSpan(A.Body.Sun, t(l.partial_begin.time), t(l.partial_end.time));
    const ph = span(m.sd_partial), lv = ph && upSpan(A.Body.Moon, ph[0], ph[1]);
    return {
      global: { kind: g.kind, peak: t(g.peak), lat: g.latitude, lon: g.longitude },
      local: { kind: l.kind, obscuration: l.obscuration, start: t(l.partial_begin.time), peak: t(l.peak.time), end: t(l.partial_end.time), visible: sv },
      lunar: { kind: m.kind, peak: t(m.peak), penumbral: span(m.sd_penum), partial: ph, total: span(m.sd_total), visible: lv },
    };
  }

  /* The Moon's shadow at a moment, in the equatorial frame of date (x to the equinox, z to the pole):
   * axis = its direction (from the Sun through the Moon), off = where the axis passes the Earth's centre,
   * in Earth radii and square to the axis (|off| is the eclipse's gamma), and hit = the point under the
   * axis on the ground, if it touches. */
  const AU_KM = 149597870.7, EARTH_KM = 6378.137;
  function moonShadow(ms) {
    const A = AE(), t = A.MakeTime(new Date(ms)), rot = A.Rotation_EQJ_EQD(t);
    const v = (x) => { const r = A.RotateVector(rot, x); return [r.x, r.y, r.z]; };
    const m = v(A.GeoMoon(t)), sn = v(A.GeoVector(A.Body.Sun, t, false));
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    let d = m.map((x, i) => x - sn[i]); const dl = Math.sqrt(dot(d, d)); d = d.map((x) => x / dl);
    const R = EARTH_KM / AU_KM, b = dot(m, d), closest = m.map((x, i) => x - b * d[i]);   // axis point nearest the Earth's centre
    const off = closest.map((x) => x / R), disc = b * b - (dot(m, m) - R * R);
    let hit = null;
    if (disc >= 0) {
      const k = -b - Math.sqrt(disc), g = m.map((x, i) => x + k * d[i]);
      hit = { lat: Math.atan2(g[2], Math.hypot(g[0], g[1])) * 180 / Math.PI,
        lon: ((Math.atan2(g[1], g[0]) * 180 / Math.PI - A.SiderealTime(t) * 15) % 360 + 540) % 360 - 180 };
    }
    return { axis: d, off, gamma: Math.sqrt(dot(off, off)), hit };
  }
  /* Eclipses as muhurta sees them (grahan): only the part seen from the place counts, from sparsha (first
   * contact) to moksha (release); Sutak, when nothing new is begun, starts 12 hours before a solar one and
   * 9 before a lunar one. A penumbral-only lunar eclipse is not counted. */
  function grahanList(ec) {
    const out = [];
    if (ec.local.visible) out.push({ name: 'Surya grahan', what: 'solar eclipse', kind: ec.local.kind, start: ec.local.visible[0], peak: ec.local.peak, end: ec.local.visible[1], sutak: ec.local.visible[0] - 12 * H, cover: ec.local.obscuration });
    if (ec.lunar.visible) out.push({ name: 'Chandra grahan', what: 'lunar eclipse', kind: ec.lunar.kind, start: ec.lunar.visible[0], peak: ec.lunar.peak, end: ec.lunar.visible[1], sutak: ec.lunar.visible[0] - 9 * H });
    return out;
  }

  // Where the centre of the shadow runs over the ground during a solar eclipse (the path of totality or annularity)
  function shadowTrack(peak) {
    const out = [];
    for (let k = -240; k <= 240; k += 2) { const h = moonShadow(peak + k * 60000).hit; if (h) out.push(h); }
    return out;
  }

  Object.assign(VA, { grahanList, moonShadow, shadowTrack, eclipsesFrom, vedicDate, julianDay, julianCalendar, planetDetails, vedicDay, ghatiOf, panchangAt, skyAt, goodWindows, momentAt, HORA_USE, CHOG_USE, DEVA, SIGN_DEVA, CHALDEAN, GEM });
  root.VA = VA;
})(typeof globalThis !== 'undefined' ? globalThis : this);

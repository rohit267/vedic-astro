/* yantra.js: the 2D view of the sky now, built like a flat astrolabe.
 * Fixed outer dial = the Vedic day: sunrise at the east (left), noon at the top, sunset
 * at the west (right); 24 horas, 16 choghadiyas and the muhurtas run round it.
 * Turning inner wheel = the sidereal zodiac, rotated so the rising degree sits on the east. */
(function (root) {
  const VA = (root.VA = root.VA || {});
  const C = 500, D2R = Math.PI / 180;
  const R = { rim: 492, scale: 462, hora: 398, chogOut: 396, chogIn: 386, kaalOut: 384, kaalIn: 375, face: 373,
    nakOut: 370, nakIn: 310, rasOut: 308, rasIn: 244, med: 100 };
  const DARK_GEM = { Sun: 1, Mercury: 1, Saturn: 1 };

  const f = (n) => Math.round(n * 10) / 10;
  const pt = (r, a) => [f(C + r * Math.cos(a * D2R)), f(C - r * Math.sin(a * D2R))];   // a: degrees, counter-clockwise from east
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function sector(r1, r2, a1, a2) {   // ring slice from a1 to a2 (a2 > a1)
    const [x1, y1] = pt(r2, a1), [x2, y2] = pt(r2, a2), [x3, y3] = pt(r1, a2), [x4, y4] = pt(r1, a1), big = a2 - a1 > 180 ? 1 : 0;
    return `M${x1} ${y1}A${r2} ${r2} 0 ${big} 0 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 ${big} 1 ${x4} ${y4}Z`;
  }
  const tick = (r1, r2, a, cls) => { const [x1, y1] = pt(r1, a), [x2, y2] = pt(r2, a); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`; };
  // Text set along the ring, turned so it never reads upside down
  function arcText(r, a, text, cls) {
    const [x, y] = pt(r, a);
    let rot = 90 - a;
    if (Math.sin(a * D2R) < -0.01) rot += 180;
    return `<text x="${x}" y="${y}" transform="rotate(${f(rot)} ${x} ${y})" class="${cls}" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>`;
  }

  /* s: { day (VA.vedicDay), sky (VA.skyAt), now (ms), fmt (ms -> 'HH:MM') } */
  function yantraSVG(s) {
    const { day, sky, now } = s;
    const timeAngle = (t) => t <= day.sunset
      ? 180 - 180 * (t - day.sunrise) / (day.sunset - day.sunrise)
      : -180 * (t - day.sunset) / (day.nextSunrise - day.sunset);
    const lonAngle = (lon) => 180 + lon - sky.asc;
    const band = (span, r1, r2, cls, title) => span ? `<path d="${sector(r1, r2, timeAngle(span[1]), timeAngle(span[0]))}" class="${cls}"><title>${title}, ${s.fmt(span[0])} to ${s.fmt(span[1])}</title></path>` : '';
    let o = '';

    // face: night sky above the horizon, earth below
    o += `<circle cx="${C}" cy="${C}" r="${R.rim}" class="y-rim"/>`;
    o += `<path d="M${C - R.face} ${C}A${R.face} ${R.face} 0 0 1 ${C + R.face} ${C}Z" class="y-sky"/>`;
    o += `<path d="M${C - R.face} ${C}A${R.face} ${R.face} 0 0 0 ${C + R.face} ${C}Z" class="y-earth"/>`;

    // ghati scale: one tick per 24 minutes from sunrise, a number every 5
    for (let g = 0, t = day.sunrise; t < day.nextSunrise - 60000; g++, t += 24 * 60000) {
      const a = timeAngle(t), major = g % 5 === 0;
      o += tick(R.scale, R.scale + (major ? 12 : 6), a, major ? 'y-tick y-major' : 'y-tick');
      if (major) o += arcText(R.scale + 21, a, g, 'y-gnum');
    }
    o += `<circle cx="${C}" cy="${C}" r="${R.scale}" class="y-ring"/><circle cx="${C}" cy="${C}" r="${R.hora}" class="y-ring"/>`;

    // the 24 horas
    day.horas.forEach((h) => {
      const a1 = timeAngle(h.end), a2 = timeAngle(h.start), mid = (a1 + a2) / 2, cur = now >= h.start && now < h.end;
      o += `<path d="${sector(R.hora, R.scale, a1, a2)}" class="y-hora${h.day ? ' y-day' : ''}${cur ? ' y-cur' : ''}"><title>Hora of ${h.lord}, ${s.fmt(h.start)} to ${s.fmt(h.end)}</title></path>`;
      o += arcText(R.hora + 39, mid, VA.DEVA[h.lord], 'y-hdeva' + (cur ? ' y-curtext' : ''));
      o += arcText(R.hora + 15, mid, h.lord, 'y-hname' + (cur ? ' y-curtext' : ''));
    });
    // the 16 choghadiyas, then the muhurtas: red to avoid, green and blue to use
    day.chog.forEach((c) => { o += band([c.start, c.end], R.chogIn, R.chogOut, `y-chog y-${c.tone}${now >= c.start && now < c.end ? ' y-chognow' : ''}`, `${c.name} choghadiya`); });
    o += band(day.rahu, R.kaalIn, R.kaalOut, 'y-rahu', 'Rahu Kaal') + band(day.yama, R.kaalIn, R.kaalOut, 'y-yama', 'Yamaganda')
      + band(day.gulika, R.kaalIn, R.kaalOut, 'y-gulika', 'Gulika Kaal') + day.dur.map((d) => band(d, R.kaalIn, R.kaalOut, 'y-dur', 'Dur Muhurtam')).join('')
      + band(day.abhijit, R.kaalIn, R.kaalOut, 'y-abhijit', 'Abhijit muhurta') + band(day.brahma, R.kaalIn, R.kaalOut, 'y-brahma', 'Brahma muhurta')
      + band(day.nishita, R.kaalIn, R.kaalOut, 'y-nishita', 'Nishita muhurta');
    o += tick(R.kaalIn, R.rim, 180, 'y-horizon') + tick(R.kaalIn, R.rim, 0, 'y-horizon');
    o += `<line x1="${C - R.face}" y1="${C}" x2="${C + R.face}" y2="${C}" class="y-hline"/>`;

    // the turning zodiac (rete)
    let rete = '';
    const moonNak = sky.planets[1].nakIdx;
    for (let n = 0; n < 27; n++) {
      const a1 = lonAngle(n * VA.NAK_LEN), a2 = a1 + VA.NAK_LEN, mid = a1 + VA.NAK_LEN / 2;
      rete += `<path d="${sector(R.nakIn, R.nakOut, a1, a2)}" class="y-nak${n % 2 ? ' y-alt' : ''}${n === moonNak ? ' y-moonnak' : ''}"><title>${VA.NAKSHATRAS[n]}, ruled by ${VA.nakLord(n)}</title></path>`;
      const words = VA.NAKSHATRAS[n].split(' '), flip = Math.sin(mid * D2R) < -0.01 ? -1 : 1, rm = (R.nakIn + R.nakOut) / 2;
      rete += words.length === 1 ? arcText(rm, mid, words[0], 'y-nname')
        : arcText(rm + 9 * flip, mid, words[0], 'y-nname') + arcText(rm - 9 * flip, mid, words[1], 'y-nname');
      for (let p = 1; p < 4; p++) rete += tick(R.nakOut, R.nakOut - 6, a1 + p * VA.PADA_LEN, 'y-tick');
    }
    for (let sgn = 0; sgn < 12; sgn++) {
      const a1 = lonAngle(sgn * 30), mid = a1 + 15;
      rete += `<path d="${sector(R.rasIn, R.rasOut, a1, a1 + 30)}" class="y-rasi${sgn % 2 ? ' y-alt' : ''}"/>`;
      rete += arcText(R.rasOut - 26, mid, VA.SIGNS[sgn], 'y-sname') + arcText(R.rasIn + 18, mid, VA.SIGN_DEVA[sgn], 'y-sdeva');
      for (let d = 1; d < 30; d++) rete += tick(R.rasOut, R.rasOut - (d % 5 ? 4 : 9), a1 + d, 'y-tick');
    }
    rete += `<circle cx="${C}" cy="${C}" r="${R.rasIn}" class="y-ring"/><circle cx="${C}" cy="${C}" r="${R.nakIn - 1}" class="y-ring"/><circle cx="${C}" cy="${C}" r="${R.nakOut}" class="y-ring"/>`;

    // planets as gem discs; close ones step inward so none overlap
    const placed = [], LEVELS = [216, 180, 144];
    [...sky.planets].sort((a, b) => a.lon - b.lon).forEach((p) => {
      const a = lonAngle(p.lon);
      let lv = 0;
      while (lv < LEVELS.length - 1 && placed.some((q) => q.lv === lv && Math.abs(((q.a - a) % 360 + 540) % 360 - 180) < 9.5)) lv++;
      placed.push({ a, lv });
      const r = LEVELS[lv], [x, y] = pt(r, a);
      rete += tick(R.rasIn, r + 17, a, 'y-pointer');
      rete += `<g class="y-planet" data-p="${p.name}">${s.selected === p.name ? `<circle cx="${x}" cy="${y}" r="28" class="y-sel"/>` : ''}<title>${p.name} in ${p.sign} ${Math.floor(p.signDeg)}°, ${p.nakshatra} pada ${p.pada}${p.retro ? ', retrograde' : ''}</title>
        <circle cx="${x}" cy="${y}" r="17" fill="${VA.GEM[p.name]}" class="y-gem"/>${p.retro ? `<circle cx="${x}" cy="${y}" r="22" class="y-retroring"/>` : ''}
        <text x="${x}" y="${y}" class="y-pname${DARK_GEM[p.name] ? ' y-light' : ''}" text-anchor="middle" dominant-baseline="central">${VA.PLANET_SHORT[p.name]}</text></g>`;
    });
    o += `<g class="rete">${rete}</g>`;

    // the rising degree (Lagna) on the eastern horizon, and a needle for now on the day dial
    o += tick(R.rasIn - 6, R.face, 180, 'y-lagna') + `<path d="M${C - R.face - 1} ${C}l-14 -9v18z" class="y-lagnamark"/>`;
    const an = timeAngle(now), [nx, ny] = pt(R.rim + 2, an);
    o += `<g class="needle">${tick(R.kaalIn - 4, R.rim, an, 'y-needle')}<circle cx="${nx}" cy="${ny}" r="7" class="y-nowdot"/></g>`;

    // centre medallion: the hora running now and the Vedic clock
    const hora = day.horas.find((h) => now >= h.start && now < h.end) || day.horas[0];
    o += `<circle cx="${C}" cy="${C}" r="${R.med}" class="y-med"/><circle cx="${C}" cy="${C}" r="${R.med - 7}" class="y-ring"/>
      <text x="${C}" y="${C - 28}" class="y-mdeva" text-anchor="middle" dominant-baseline="central">${VA.DEVA[hora.lord]}</text>
      <text x="${C}" y="${C + 16}" class="y-mname" text-anchor="middle">${hora.lord} hora</text>
      <text x="${C}" y="${C + 48}" class="y-mclock" text-anchor="middle" id="y-clock"></text>`;

    return `<svg viewBox="0 0 1000 1000" class="yantra" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="The sky now: ${hora.lord} hora, ${VA.SIGNS[Math.floor(sky.asc / 30)]} rising">${o}</svg>`;
  }

  /* The whole Vedic day as a strip, sunrise to sunrise: choghadiyas, horas, muhurtas and the
   * good windows in lanes, clock hours on top, a needle (#tl-now) the app moves. off: zone offset, hours. */
  const MUH = [['rahu', 'Rahu'], ['yama', 'Yama'], ['gulika', 'Gulika'], ['abhijit', 'Abhijit'], ['brahma', 'Brahma'], ['nishita', 'Nishita']];
  function timelineSVG(day, fmt, off, grahan = []) {
    const X0 = 104, W = 984, span = day.nextSunrise - day.sunrise, x = (t) => f(X0 + W * (t - day.sunrise) / span);
    const block = (a, b, y, h, cls, text, title) => {
      const w = x(b) - x(a);
      return `<g class="${cls}"><title>${title}, ${fmt(a)} to ${fmt(b)}</title><rect x="${x(a)}" y="${y}" width="${f(Math.max(w - 1, 1))}" height="${h}" rx="2"/>`
        + (w > text.length * 7.2 + 6 ? `<text x="${f(x(a) + w / 2)}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>` : '') + '</g>';
    };
    let o = `<rect x="${X0}" y="26" width="${f(x(day.sunset) - X0)}" height="178" class="tl-day"/><rect x="${x(day.sunset)}" y="26" width="${f(X0 + W - x(day.sunset))}" height="178" class="tl-night"/>`;
    // clock hours, numbered every three
    const H = 3600000, o0 = off * H;
    for (let t = Math.ceil((day.sunrise + o0) / H) * H - o0; t < day.nextSunrise; t += H) {
      const hr = Math.round((((t + o0) / H) % 24 + 24) % 24);
      o += `<line x1="${x(t)}" x2="${x(t)}" y1="${hr % 3 ? 22 : 16}" y2="204" class="tl-hour${hr % 3 ? '' : ' tl-major'}"/>`;
      if (hr % 3 === 0) o += `<text x="${x(t)}" y="10" class="tl-clock" text-anchor="middle">${String(hr).padStart(2, '0')}:00</text>`;
    }
    [['sunrise', day.sunrise, 'start'], ['sunset', day.sunset, 'middle'], ['next sunrise', day.nextSunrise, 'end']].forEach(([n, t, anc]) => {
      o += `<text x="${x(t)}" y="218" class="tl-sun" text-anchor="${anc}">${n} ${fmt(t)}</text>`;
    });
    [['Choghadiya', 48], ['Hora', 92], ['Muhurtas', 133], ['Best times', 170], ['Eclipse', 192]].forEach(([n, y]) => { o += `<text x="${X0 - 10}" y="${y}" class="tl-lane" text-anchor="end" dominant-baseline="central">${n}</text>`; });
    day.chog.forEach((c) => { o += block(c.start, c.end, 30, 36, `tl-chog tl-${c.tone}`, c.name, `${c.name} choghadiya`); });
    day.horas.forEach((h) => { o += block(h.start, h.end, 76, 32, 'tl-hora', VA.PLANET_SHORT[h.lord], `${h.lord} hora`).replace('<rect', `<rect style="fill:${VA.GEM[h.lord]}"`); });
    // the three eighths on the upper row; Dur Muhurtam, Abhijit, Brahma and Nishita, which can overlap them, below
    MUH.forEach(([k, n], i) => { if (day[k]) o += block(day[k][0], day[k][1], i < 3 ? 116 : 134, 16, `tl-muh tl-${k}`, n, n === 'Yama' ? 'Yamaganda' : n); });
    day.dur.forEach((d) => { o += block(d[0], d[1], 134, 16, 'tl-muh tl-dur', 'Dur', 'Dur Muhurtam'); });
    VA.goodWindows(day, grahan.flatMap((g) => [[g.sutak, g.start], [g.start, g.end]])).forEach((w) => { o += block(w.start, w.end, 160, 20, 'tl-best', '', `Good window (${w.name})`); });
    // an eclipse seen from here, and the Sutak before it, clipped to this day
    const clip = (a, b) => [Math.max(a, day.sunrise), Math.min(b, day.nextSunrise)];
    grahan.forEach((g) => {
      const [s0, s1] = clip(g.sutak, g.start), [e0, e1] = clip(g.start, g.end);
      if (s1 > s0) o += block(s0, s1, 184, 16, 'tl-sutak', 'Sutak', `Sutak before the ${g.what}`);
      if (e1 > e0) o += block(e0, e1, 184, 16, 'tl-grahan', g.name, `${g.name}, ${g.what}`);
    });
    if (!grahan.length) o += `<text x="${X0 + 6}" y="192" class="tl-none" dominant-baseline="central">none today</text>`;
    o += `<g id="tl-now" class="tl-now"><line x1="0" x2="0" y1="20" y2="206"/><path d="M-6 16h12l-6 8z"/></g>`;
    return `<svg viewBox="0 0 1100 228" class="timeline" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Today's choghadiyas, horas and muhurtas">${o}</svg>`;
  }
  // where the needle sits for a moment, in the strip's coordinates
  const timelineX = (day, t) => f(104 + 984 * (t - day.sunrise) / (day.nextSunrise - day.sunrise));

  Object.assign(VA, { yantraSVG, timelineSVG, timelineX });
  root.VA = VA;
})(typeof globalThis !== 'undefined' ? globalThis : this);

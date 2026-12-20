/* app.js: UI wiring: forms, tabs, rendering, matching, saved profiles. */
(function () {
  const VA = window.VA;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const mdBold = (s) => String(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const fmtMY = (ms) => new Date(ms).toLocaleDateString('en-IN', { year: 'numeric', month: 'short' });
  const fmtDeg = (d) => `${Math.floor(d)}°${String(Math.floor((d % 1) * 60)).padStart(2, '0')}'`;

  const pct = (x) => Math.round(x) + '%';
  let chart1 = null, dasha1 = null, sections1 = [];
  let curVarga = 'ALL', curStyle = 'north';
  const NOW = new Date();

  /* ---------- input ---------- */
  function readPerson(pre) {
    const [y, mo, d] = $(pre + '-date').value.split('-').map(Number);
    const [hh, mm, ss = 0] = $(pre + '-time').value.split(':').map(Number);
    return {
      name: $(pre + '-name').value.trim(),
      year: y, month: mo, day: d, hour: hh, minute: mm, second: ss,
      lat: parseFloat($(pre + '-lat').value), lon: parseFloat($(pre + '-lon').value),
      tz: parseFloat($(pre + '-tz').value),
    };
  }
  // For a listed city, fill in the offset its clocks actually kept on that date
  // (daylight saving, India's +6:30 war time, local mean time before standard time).
  function autoTz(pre) {
    const p = readPerson(pre), c = VA.CITIES.find((x) => x.name === $(pre + '-place').value);
    const note = $(pre + '-tz-note');
    note.hidden = true;
    if (!c || !p.year) return;
    const h = isNaN(p.hour) ? 12 : p.hour, m = isNaN(p.minute) ? 0 : p.minute;
    const off = VA.placeOffsetHours(c.zone, c.lon, c.lmtUntil, p.year, p.month, p.day, h, m);
    $(pre + '-tz').value = +off.hours.toFixed(4);
    const until = VA.UNSURE_BEFORE[c.zone];
    note.textContent = p.year < until ? `Clock rules for this place before ${until} aren't reliably known. Check the offset against the birth record.`
      : off.lmt ? 'Before standard time: this is the local mean time of the town.' : '';
    note.hidden = !note.textContent;
  }
  // Search ignores accents and case, and ranks name-start matches first ("par" finds Paris before Parbhani)
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const KEYS = new Map();
  function searchCities(q) {
    q = fold(q.trim());
    if (!q) return [];
    const rank = (c) => {
      let k = KEYS.get(c); if (k === undefined) KEYS.set(c, (k = fold(c.name)));
      return k.startsWith(q) ? 0 : k.includes(' ' + q) ? 1 : k.includes(q) ? 2 : 3;
    };
    return VA.CITIES.map((c) => [rank(c), c]).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([, c]) => c);
  }
  function setupAutocomplete(pre, pick) {
    const input = $(pre + '-place'), list = $(pre + '-place-list');
    let items = [], active = -1;
    const close = () => { list.classList.remove('open'); list.innerHTML = ''; items = []; active = -1; };
    const apply = (c) => { input.value = c.name; pick(c); close(); };
    const paint = () => list.querySelectorAll('.ac-item').forEach((el, i) => el.classList.toggle('active', i === active));
    const render = () => {
      items = searchCities(input.value);
      if (!items.length) return close();
      active = -1;
      list.innerHTML = items.map((c, i) => `<div class="ac-item" data-i="${i}">${c.name}</div>`).join('');
      list.classList.add('open');
      list.querySelectorAll('.ac-item').forEach((el) =>
        el.addEventListener('mousedown', (e) => { e.preventDefault(); apply(items[+el.dataset.i]); }));
    };
    input.addEventListener('input', render);
    input.addEventListener('focus', () => { if (input.value.trim()) render(); });
    input.addEventListener('blur', () => setTimeout(close, 120));
    input.addEventListener('keydown', (e) => {
      if (!list.classList.contains('open')) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, items.length - 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); paint(); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); apply(items[active]); }
      else if (e.key === 'Escape') { close(); }
    });
  }

  /* ---------- SKY NOW: hora, ghati clock and panchang for a place, at live or fast time ---------- */
  const SKY_KEY = 'va-sky-place';
  let sky = null, skyDay = null, skyPan = null, skyHora = null, skyChog = null, skyEcl = null, dayEcl = null, skyDrawn = 0, hm, hms, wd, ymd, dmy, wall;
  let mode = '3d';
  try { if (localStorage.getItem('va-sky-mode') === '2d') mode = '2d'; } catch (e) { /* storage blocked: 3D */ }
  /* the clock the sphere and the panchang read: live, or any speed from a week a second backward
   * to a week a second forward, from some moment (a birth, or wherever the slider left it) */
  const WEEK = 604800, clock = { live: true, speed: 1, base: 0, perf: 0 };
  const skyNow = () => clock.live ? Date.now() : clock.base + (performance.now() - clock.perf) * clock.speed;
  let birthView = null, selected = null;   // birthView: the live place to go back to
  // what the 3D sphere shows: each ring on or off, saved between visits
  const LAYERS = [['labels', 'Names and labels'], ['horizon', 'Horizon and directions'], ['vipala', 'Vipala ticker'],
    ['meridian', 'Meridian ring'], ['equator', 'Celestial equator, axis, pole star'], ['zodiac', 'Zodiac belt and stars'],
    ['moon', "Moon's path"], ['hora', 'Hora ring'], ['muhurta', 'Muhurtas: Rahu Kaal and the rest'], ['chog', 'Choghadiya ring']];
  let layers = {};
  try { layers = JSON.parse(localStorage.getItem('va-sky-layers')) || {}; } catch (e) { /* all on */ }
  VA.sky = { now: skyNow, speed: () => clock.live ? 1 : clock.speed, place: () => sky, eclipse: () => skyEcl, selected: () => selected, select: (p) => selectPlanet(p), layers: () => layers };
  function setupLayers() {
    const list = $('layer-list'), all = $('layer-all'), btn = $('layers-btn'), panel = $('layers');
    list.innerHTML = LAYERS.map(([k, n]) => `<label class="sw-row"><input type="checkbox" role="switch" data-layer="${k}" /> ${n}</label>`).join('');
    const boxes = [...list.querySelectorAll('input')];
    const paint = () => {
      boxes.forEach((b) => { b.checked = layers[b.dataset.layer] !== false; });
      const n = boxes.filter((b) => b.checked).length;
      all.checked = n === boxes.length; all.indeterminate = n > 0 && n < boxes.length;
      try { localStorage.setItem('va-sky-layers', JSON.stringify(layers)); } catch (e) { /* not saved */ }
    };
    boxes.forEach((b) => b.addEventListener('change', () => { layers[b.dataset.layer] = b.checked; paint(); }));
    all.addEventListener('change', () => { LAYERS.forEach(([k]) => { layers[k] = all.checked; }); paint(); });
    const open = (o) => { panel.hidden = !o; btn.setAttribute('aria-expanded', String(o)); };
    btn.onclick = (e) => { e.stopPropagation(); open(panel.hidden); };
    document.addEventListener('click', (e) => { if (!panel.hidden && !panel.contains(e.target)) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
    paint();
  }
  // slider -100..100: 0 pauses, 1 is real time, 100 a week a second, on a log scale; negative runs backward
  const sliderSpeed = (v) => v === 0 ? 0 : Math.sign(v) * Math.round(Math.pow(WEEK, (Math.abs(v) - 1) / 99));
  const sliderValue = (sp) => sp === 0 ? 0 : Math.sign(sp) * (1 + Math.round(99 * Math.log(Math.abs(sp)) / Math.log(WEEK)));
  function speedText() {
    if (clock.live) return 'Live';
    const a = Math.abs(clock.speed);
    if (!a) return 'Paused';
    const u = [[WEEK, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']].find(([x]) => a >= x);
    const n = u && +(a / u[0]).toFixed(a / u[0] < 10 ? 1 : 0);
    return `${u ? `${n} ${u[1]}${n === 1 ? '' : 's'} a second` : a === 1 ? 'Real time' : `${a} times real time`}, ${clock.speed < 0 ? 'backward' : 'forward'}`;
  }
  function setClock(live, speed, base) {
    Object.assign(clock, { live, speed, base, perf: performance.now() });
    $('speed').value = live ? 1 : sliderValue(speed);
    $('speed-read').textContent = speedText();
    skyDay = skyPan = skyHora = skyChog = null; tickSky(true);
  }
  function goLive() {
    if (birthView) { const back = birthView; birthView = null; setSky(back); }
    setClock(true, 1, Date.now());
  }
  // the sky over the birthplace at the moment of birth, held still
  function birthSky() {
    const p = readPerson('p1');
    if (!p.year || isNaN(p.lat) || isNaN(p.lon) || isNaN(p.tz)) return;
    if (!birthView) birthView = sky;
    const ms = Date.UTC(p.year, p.month - 1, p.day, p.hour || 0, p.minute || 0, p.second || 0) - p.tz * 3600000;
    setSky({ name: `${$('p1-place').value || 'Birthplace'} at birth`, lat: p.lat, lon: p.lon, offset: p.tz }, false);
    setClock(false, 0, ms);
    document.querySelector('.cosmos').scrollIntoView({ behavior: 'smooth' });
  }
  function setMode(m) {
    mode = m; try { localStorage.setItem('va-sky-mode', m); } catch (e) { /* not saved */ }
    document.querySelector('.cosmos').classList.toggle('flat', m === '2d');
    $('yantra').hidden = m !== '2d';
    $('mode-seg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
    tickSky(true);
  }
  // name a spot from the app's own city list, offline (the coordinates never leave the device)
  function nearestPlace(lat, lon) {
    const r = Math.PI / 180, km = (c) => 6371 * Math.acos(Math.min(1, Math.sin(lat * r) * Math.sin(c.lat * r) + Math.cos(lat * r) * Math.cos(c.lat * r) * Math.cos((lon - c.lon) * r)));
    let best = null, d = Infinity;
    for (const c of VA.CITIES) { const k = km(c); if (k < d) { d = k; best = c; } }
    return { name: d < 15 ? best.name : `Near ${best.name}`, km: Math.round(d), city: best.name };
  }
  const coordsNote = (p) => `${Math.abs(p.lat).toFixed(2)}° ${p.lat >= 0 ? 'N' : 'S'}, ${Math.abs(p.lon).toFixed(2)}° ${p.lon >= 0 ? 'E' : 'W'}${p.km != null ? `, ${p.km} km from ${p.city}` : ''}`;
  function firstPlace() {
    try {
      const p = JSON.parse(localStorage.getItem(SKY_KEY));
      if (p && isFinite(p.lat) && isFinite(p.lon)) return p.name === 'Your location' ? { ...p, ...nearestPlace(p.lat, p.lon), here: true } : p;
    } catch (e) { /* fall through */ }
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const c = VA.CITIES.find((x) => x.zone === zone && (zone !== 'Asia/Kolkata' || x.name === 'New Delhi'))
      || VA.CITIES.find((x) => x.name === 'New Delhi');
    return { name: c.name, lat: c.lat, lon: c.lon, zone: c.zone };
  }
  function setSky(p, persist = true) {
    sky = p; skyDay = skyHora = skyChog = skyEcl = null;
    if (persist) try { localStorage.setItem(SKY_KEY, JSON.stringify(p)); } catch (e) { /* not saved */ }
    $('now-place').value = p.name;
    $('now-place').title = coordsNote(p);
    const note = $('now-note');   // where "Use my location" put us, in numbers
    note.textContent = p.here ? `Your location: ${coordsNote(p)}` : ''; note.hidden = !p.here;
    // a named zone, or (for a birth entered by hand) a fixed offset from UTC
    const f = (o) => {
      const x = new Intl.DateTimeFormat('en-GB', { timeZone: p.zone || 'UTC', hourCycle: 'h23', ...o }), sh = p.zone ? 0 : p.offset * 3600000;
      return { format: (ms) => x.format(ms + sh) };
    };
    hm = f({ hour: '2-digit', minute: '2-digit' }); hms = f({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
    wd = f({ weekday: 'short' }); ymd = f({ year: 'numeric', month: 'numeric', day: 'numeric' });
    dmy = f({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    wall = f({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });   // dd/mm/yyyy, hh:mm
    tickSky(true);
  }
  function tickSky(force) {
    const now = skyNow();
    if (!skyDay || now >= skyDay.nextSunrise || now < skyDay.sunrise) {
      skyDay = VA.vedicDay(now, sky.lat, sky.lon); force = true;
      dayEcl = VA.eclipsesFrom(skyDay.sunrise, sky.lat, sky.lon);   // so an eclipse earlier today still shows on today's strip
    }
    if (!skyPan || now < skyPan.at || now >= Math.min(skyPan.tithi.endMs, skyPan.nakshatra.endMs, skyPan.yoga.endMs, skyPan.karana.endMs)) { skyPan = { ...VA.panchangAt(now), at: now }; force = true; }
    if (!skyHora || now >= skyHora.end || now < skyHora.start) { skyHora = skyDay.horas.find((h) => now >= h.start && now < h.end); force = true; }
    if (!skyChog || now >= skyChog.end || now < skyChog.start) { skyChog = skyDay.chog.find((c) => now >= c.start && now < c.end); force = true; }
    // eclipses: found again once the shown moment passes the ones found, or runs back before them
    const ecEnd = skyEcl && Math.min(skyEcl.local.end, skyEcl.global.peak + 3 * 3600000, skyEcl.lunar.penumbral[1]);
    if (!skyEcl || now > ecEnd || (now < skyEcl.at && performance.now() - skyEcl.real > 500)) {
      skyEcl = { ...VA.eclipsesFrom(now, sky.lat, sky.lon), at: now, real: performance.now() }; force = true;
    }
    const every = clock.live || !clock.speed ? 30000 : mode === '2d' ? 250 : 1000;
    if (force || performance.now() - skyDrawn > every) { drawSky(now); skyDrawn = performance.now(); }
    const g = VA.ghatiOf(now, skyDay.sunrise);
    const yc = $('y-clock'); if (yc) yc.textContent = `${g.ghati} : ${String(g.pala).padStart(2, '0')} : ${String(g.vipala).padStart(2, '0')}`;
    const needle = $('tl-now'); if (needle) needle.setAttribute('transform', `translate(${VA.timelineX(skyDay, now)} 0)`);
    $('sky-ghati').textContent = `${g.ghati} ghati ${g.pala} pala ${g.vipala} vipala`;
    $('sky-when').textContent = `${birthView ? 'The sky at birth. ' : ''}Since sunrise at ${hm.format(skyDay.sunrise)}. Clock ${hms.format(now)}${clock.live ? '' : `, ${dmy.format(now)}`}`;
  }
  function drawSky(now) {
    const d = skyDay, P = skyPan, s = VA.skyAt(now, sky.lat, sky.lon), h = skyHora;
    const at = (ms) => (ymd.format(ms) === ymd.format(now) ? '' : wd.format(ms) + ' ') + hm.format(ms);
    const next = VA.CHALDEAN[(VA.CHALDEAN.indexOf(h.lord) + 1) % 7];
    const asc = VA.decompose(s.asc);
    const item = (k, v, sub) => `<div><dt>${k}</dt><dd>${v}</dd>${sub ? `<dd class="hint">${sub}</dd>` : ''}</div>`;
    $('now-hora').innerHTML = `<span lang="hi">${VA.DEVA[h.lord]}</span> ${h.lord} hora`;
    $('now-until').textContent = `Until ${hm.format(h.end)}, then ${next}. Good for ${VA.HORA_USE[h.lord]}.`;
    $('pan').innerHTML = `
      ${item('Day', `${d.varaName}, ${d.weekday}`, d.polar ? 'no sunrise here today: 6:00 and 18:00 stand in' : `sunrise ${hm.format(d.sunrise)}, sunset ${hm.format(d.sunset)}, next sunrise ${at(d.nextSunrise)}`)}
      ${item('Tithi', `${P.tithi.paksha} ${P.tithi.name}`, `lunar day, until ${at(P.tithi.endMs)}`)}
      ${item('Nakshatra', `${P.nakshatra.name}, pada ${P.nakshatra.pada}`, `the Moon's, until ${at(P.nakshatra.endMs)}`)}
      ${item('Yoga', P.yoga.name, `until ${at(P.yoga.endMs)}`)}
      ${item('Karana', P.karana.name, `until ${at(P.karana.endMs)}`)}
      ${item('Rising now', `${asc.sign} ${fmtDeg(asc.signDeg)}`, `${asc.nakshatra}, changes sign about every two hours`)}`;
    if (mode === '2d') $('yantra').innerHTML = VA.yantraSVG({ day: d, sky: s, now, fmt: hm.format, selected });
    if (selected) renderCard(now);
    renderCal(now);
    // is now a good time to begin something? one line in the hero, the full answer below
    // an eclipse seen from here within this day or the next 24 hours: grahan and its Sutak are bad periods
    const seen = new Set(), grahan = [...VA.grahanList(dayEcl), ...(skyEcl ? VA.grahanList(skyEcl) : [])]
      .filter((g) => !seen.has(g.start) && seen.add(g.start) && g.end > d.sunrise && g.sutak < Math.max(d.nextSunrise, now + 86400000));
    const extra = grahan.flatMap((g) => [[`${g.name} (${g.what})`, [g.start, g.end]], [`Sutak before the ${g.what}`, [g.sutak, g.start]]]);
    const m = VA.momentAt(d, now, extra), c = m.chog, nx = m.next;
    const nextTxt = nx ? (nx.start <= now ? '' : ` Next good window: ${at(nx.start)} to ${at(nx.end)}, ${nx.name}.`) : ' No good window is left before sunrise.';
    const v = m.bad ? ['bad', 'Avoid starting anything now', `${m.bad.name} until ${at(m.bad.end)}.${nextTxt}`]
      : m.abhijit ? ['good', 'The best time of the day', `Abhijit muhurta until ${at(d.abhijit[1])}, in ${c.name} choghadiya.`]
      : c.tone === 'good' ? ['good', 'A good time to begin', `${c.name} choghadiya until ${at(c.end)}: ${VA.CHOG_USE[c.name]}.`]
      : c.tone === 'fair' ? ['warn', 'A fair time, best for travel', `${c.name} choghadiya until ${at(c.end)}.${nextTxt}`]
      : ['bad', 'Not a good time to begin', `${c.name} choghadiya until ${at(c.end)}: ${VA.CHOG_USE[c.name]}.${nextTxt}`];
    $('now-verdict').className = 'now-verdict ' + v[0];
    $('now-verdict').innerHTML = `<b>${v[1]}.</b> ${v[2]}`;
    $('verdict').className = 'verdict-now ' + v[0];
    $('verdict').innerHTML = `<p class="v-head">${v[1]}</p><p>${v[2]} ${h.lord} hora until ${hm.format(h.end)}.</p>`;
    const off = sky.zone ? VA.zoneOffsetHours(sky.zone, ...ymd.format(d.sunrise).split('/').reverse().map(Number), 12, 0) : sky.offset;
    $('timeline').innerHTML = VA.timelineSVG(d, hm.format, off, grahan);
    const row = (cls, name, x, what, show) => x ? `<li><span class="sw ${cls}"></span><b>${name}</b> <span class="t">${at(x[0])} to ${at(x[1])}</span>${show ? ` <button class="link" data-goto="${show}">show</button>` : ''}<span class="hint">${what}</span></li>` : '';
    const goodC = VA.goodWindows(d, extra.map((x) => x[1])).map((w) => row('best', w.name, [w.start, w.end], VA.CHOG_USE[w.name])).join('');
    const badC = d.chog.filter((x) => x.tone === 'bad').map((x) => row('chogbad', x.name, [x.start, x.end], VA.CHOG_USE[x.name])).join('');
    $('muh-lists').innerHTML = `<div><h3>Use these</h3><ul class="kaal">
        ${row('abhijit', 'Abhijit muhurta', d.abhijit, 'the 8th muhurta of the day, around noon: the best of the day')}
        ${row('brahma', 'Brahma muhurta', d.brahma, 'before dawn: for prayer, study and meditation')}
        ${row('nishita', 'Nishita muhurta', d.nishita, 'midnight: for night worship')}
        ${goodC}</ul></div>
      <div><h3>Avoid these</h3><ul class="kaal">
        ${row('rahu', 'Rahu Kaal', d.rahu, 'the eighth of the day ruled by Rahu: no new starts')}
        ${row('yama', 'Yamaganda', d.yama, 'ruled by Yama: no new starts')}
        ${row('gulika', 'Gulika Kaal', d.gulika, "Saturn's son Gulika: what starts now tends to repeat")}
        ${d.dur.map((x) => row('dur', 'Dur Muhurtam', x, 'an unlucky muhurta for this weekday')).join('')}
        ${grahan.map((g) => row('grahan', `${g.name}, ${g.kind} ${g.what}`, [g.start, g.end], `begins (sparsha) ${at(g.start)}, greatest (madhya) ${at(g.peak)}, ends (moksha) ${at(g.end)}${g.cover ? `, ${Math.round(g.cover * 100)}% of the Sun covered` : ''}: no new starts, no meals`, g.peak)
          + row('sutak', 'Sutak', [g.sutak, g.start], `${g.what === 'solar eclipse' ? '12' : '9'} hours before the eclipse: avoid new work and ceremonies`)).join('')}
        ${badC}</ul></div>`;
    $('grahas').innerHTML = s.planets.map((p) => `<li style="--gem:${VA.GEM[p.name]}"><button data-p="${p.name}" class="g-btn${p.name === selected ? ' on' : ''}" title="Show ${p.name}'s angles to the others">
      <span class="g-deva" lang="hi">${VA.DEVA[p.name]}</span><b>${p.name}</b>
      <span>${p.sign} ${fmtDeg(p.signDeg)}</span><span class="hint">${p.nakshatra} ${p.pada}${p.retro && p.name !== 'Rahu' && p.name !== 'Ketu' ? ', retrograde' : ''}</span></button></li>`).join('');
  }
  /* The moment shown, in every calendar: Hindu lunisolar, Gregorian, Julian, Julian Day */
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // UTC offset of the sky place at a moment: its zone's rule, or the fixed offset of a hand-entered birth
  function placeOffset(ms) {
    if (!sky.zone) return sky.offset;
    const [d, mo, y, h, mi] = wall.format(ms).split(/\D+/).map(Number);
    return VA.zoneOffsetHours(sky.zone, y, mo, d, h, mi);
  }
  function renderCal(now) {
    const v = VA.vedicDate(now), jd = VA.julianDay(now), j = VA.julianCalendar(jd + placeOffset(now) / 24);
    const lunar = `${v.adhika ? 'Adhika ' : ''}${v.masa} ${v.paksha} ${v.tithi}`;
    $('cal').innerHTML = `<p class="cal-vedic">${lunar}</p>
      ${v.purnimanta !== v.masa ? `<p class="hint">${v.purnimanta} ${v.paksha} ${v.tithi} in the Purnimanta (North Indian) count</p>` : ''}
      <p>Vikram Samvat ${v.vikram}, Shaka ${v.shaka}, ${v.samvatsara} samvatsara</p>
      <p>${v.ritu} ritu, ${v.ayana}, Sun in ${v.solar}, Kali year ${v.kali}</p>
      <p class="cal-civil"><span>Gregorian</span> ${dmy.format(now)}, ${hm.format(now)}</p>
      <p class="cal-civil"><span>Julian calendar</span> ${j.day} ${MONTHS[j.month - 1]} ${j.year}, ${hm.format(now)}</p>
      <p class="cal-civil"><span>Julian Day</span> ${jd.toFixed(5)}</p>
      ${eclipseLines(now)}`;
    const g = $('goto');
    if (document.activeElement !== g) {
      const [d, mo, y, h, mi] = wall.format(now).split(/\D+/);
      g.value = `${y.padStart(4, '0')}-${mo}-${d}T${h}:${mi}`;
    }
  }
  // eclipses now or next, each with a button that takes the sky to its peak
  function eclipseLines(now) {
    const e = skyEcl; if (!e) return '';
    const go = (ms) => `<button class="link" data-goto="${ms}">show</button>`;
    const pctTxt = (x) => `${Math.round(x * 100)}% of the Sun covered`;
    const day = (ms) => `${dmy.format(ms)} ${hm.format(ms)}`;
    const inSpan = (s) => s && now >= s[0] && now <= s[1];
    const lines = [];
    const de = dayEcl && skyDay;
    if (de && dayEcl.global.peak < now && dayEcl.global.peak >= skyDay.sunrise - 6 * 3600000 && Math.abs(now - dayEcl.global.peak) >= 4 * 3600000)
    {
      const here = dayEcl.local.visible && Math.abs(dayEcl.local.peak - dayEcl.global.peak) < 86400000;
      lines.push(`Earlier today: a ${dayEcl.global.kind} solar eclipse${here ? `, ${Math.round(dayEcl.local.obscuration * 100)}% here at ${hm.format(dayEcl.local.peak)}` : ', not seen from here'} ${go(here ? dayEcl.local.peak : dayEcl.global.peak)}`);
    }
    const sh = Math.abs(now - e.global.peak) < 4 * 3600000 ? VA.moonShadow(now) : null;
    if (sh && sh.hit) lines.push(`<b>The Moon's shadow</b> is over ${Math.abs(sh.hit.lat).toFixed(1)}° ${sh.hit.lat >= 0 ? 'N' : 'S'}, ${Math.abs(sh.hit.lon).toFixed(1)}° ${sh.hit.lon >= 0 ? 'E' : 'W'} now`);
    if (now >= e.local.start && now <= e.local.end) lines.push(`<b>Solar eclipse here now</b>: ${e.local.kind}, ${pctTxt(e.local.obscuration)} at ${hm.format(e.local.peak)}, ends ${hm.format(e.local.end)}`);
    else if (Math.abs(now - e.global.peak) < 2.5 * 3600000) lines.push(`<b>Solar eclipse on Earth now</b> (${e.global.kind}), not seen from here`);
    const same = Math.abs(e.global.peak - e.local.peak) < 86400000;
    lines.push(`Next solar eclipse: ${day(e.global.peak)}, ${e.global.kind} on Earth${same ? `; from here ${e.local.kind}, ${pctTxt(e.local.obscuration)}` : ''} ${go(e.global.peak)}`);
    if (!same) lines.push(`Next one seen from here: ${day(e.local.peak)}, ${e.local.kind}, ${pctTxt(e.local.obscuration)} ${go(e.local.peak)}`);
    const L = e.lunar;
    lines.push(inSpan(L.penumbral) ? `<b>Lunar eclipse now</b>: ${L.kind}${inSpan(L.total) ? ', the Moon fully in shadow' : inSpan(L.partial) ? ', partly in shadow' : ', faint (penumbral)'}, peak ${hm.format(L.peak)} ${go(L.peak)}`
      : `Next lunar eclipse: ${day(L.peak)}, ${L.kind} ${go(L.peak)}`);
    return `<div class="cal-ecl">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
  }

  // jump the sky to a typed moment, as wall-clock time at the sky place, and hold it there
  function goTo() {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec($('goto').value);
    if (!m) return;
    const [y, mo, d, h, mi] = m.slice(1).map(Number);
    const off = sky.zone ? VA.zoneOffsetHours(sky.zone, y, mo, d, h, mi) : sky.offset;
    setClock(false, 0, Date.UTC(y, mo - 1, d, h, mi) - off * 3600000);
  }

  /* A chosen planet: where it is, how it moves, and its angle and aspect to every other planet */
  function selectPlanet(p) {
    selected = p || null;
    if (!selected) { $('planet-card').hidden = true; } else renderCard(skyNow());
    document.querySelectorAll('.g-btn').forEach((b) => b.classList.toggle('on', b.dataset.p === selected));
    if (mode === '2d') tickSky(true);
  }
  const orbitText = (d) => d < 60 ? `${d.toFixed(1)} days` : `${(d / 365.25).toFixed(d < 700 ? 2 : 1)} years`;
  function renderCard(now) {
    const name = selected, x = VA.planetDetails(now, sky.lat, sky.lon, name), node = name === 'Rahu' || name === 'Ketu';
    const state = [x.retro && !node ? 'moving backward (retrograde)' : '', x.dignity ? x.dignity.toLowerCase() : '', x.combust ? 'combust, too close to the Sun' : ''].filter(Boolean).join(', ');
    const dist = x.dist == null ? "Not a body: where the Moon's path crosses the Sun's"
      : name === 'Moon' ? `${Math.round(x.dist * 149597870.7).toLocaleString('en-IN')} km` : `${x.dist.toFixed(2)} AU, ${Math.round(x.dist * 149.6).toLocaleString('en-IN')} million km`;
    const up = x.alt == null ? '' : x.alt > 0 ? `${Math.round(x.alt)}° above the horizon, ${x.where}` : `${Math.round(-x.alt)}° below the horizon, ${x.where}`;
    const asp = (r) => [r.house === 1 ? 'same sign' : '', r.sees && r.seenBy ? 'both ways' : r.sees ? 'aspects it' : r.seenBy ? 'is aspected' : ''].filter(Boolean).join(', ') || '-';
    const fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    $('planet-card').innerHTML = `<div class="pc-head"><p class="pc-name" style="--gem:${VA.GEM[name]}"><span lang="hi">${VA.DEVA[name]}</span> ${name}</p><button id="pc-close">Close</button></div>
      <p class="pc-where">${x.sign} ${fmtDeg(x.signDeg)}, ${x.nakshatra} pada ${x.pada}, nakshatra lord ${x.nakLord}${state ? `. ${state[0].toUpperCase() + state.slice(1)}` : ''}.</p>
      <dl class="pc-facts">${fact('Moves', `${Math.abs(x.speed).toFixed(Math.abs(x.speed) < 1 ? 3 : 2)}° a day ${x.speed < 0 ? 'backward' : 'forward'}`)}
        ${fact('Distance', dist)}${up ? fact('In the sky', up) : ''}${fact('Off the ecliptic', `${Math.abs(x.lat).toFixed(2)}° ${x.lat >= 0 ? 'north' : 'south'}`)}</dl>
      <div class="scroll"><table class="grid pc-table"><thead><tr><th>To</th><th>Apart</th><th>Sky angle</th><th>Sign from it</th><th>Aspect</th></tr></thead><tbody>
      ${x.rows.map((r) => `<tr><td><b>${r.name}</b></td><td>${r.gap.toFixed(1)}°</td><td>${r.sep.toFixed(1)}°</td><td>${VA.ordinal(r.house)}</td><td>${asp(r)}</td></tr>`).join('')}
      </tbody></table></div>
      ${VA.ORBIT_DAYS ? `<p class="hint">On the sphere: its whole circuit of the zodiac as seen from Earth (${orbitText(VA.ORBIT_DAYS.PERIOD[name])}), dim, with any backward loops, and in bright the next ${VA.ORBIT_DAYS.NEAR[name]} days.</p>` : ''}
      <p class="hint">Aspect: whether ${name} aspects the other, the other aspects ${name}, or both. Apart: the gap along the zodiac. Sky angle: the true angle between the two seen from Earth. Aspects (drishti) count signs from ${name}: every planet aspects the 7th, Mars also the 4th and 8th, Jupiter the 5th and 9th, Saturn the 3rd and 10th, Rahu and Ketu the 5th and 9th.</p>`;
    $('planet-card').hidden = false;
  }
  // pointerdown lands on the node under the finger even if a redraw replaces it before the release;
  // keyboard activation (click with detail 0) still works
  const onPress = (el, fn) => {
    el.addEventListener('pointerdown', (e) => { if (e.button === 0) fn(e); });
    el.addEventListener('click', (e) => { if (e.detail === 0) fn(e); });
  };
  function setupSky() {
    setupAutocomplete('now', (c) => { birthView = null; setSky({ name: c.name, lat: c.lat, lon: c.lon, zone: c.zone }); });
    $('now-place').addEventListener('blur', () => setTimeout(() => { $('now-place').value = sky.name; }, 150));
    const note = $('now-note');
    if (!navigator.geolocation) $('now-locate').hidden = true;
    $('now-locate').onclick = () => navigator.geolocation.getCurrentPosition((g) => {
      note.hidden = true;
      birthView = null;
      const lat = +g.coords.latitude.toFixed(4), lon = +g.coords.longitude.toFixed(4);
      setSky({ ...nearestPlace(lat, lon), lat, lon, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, here: true });
    }, () => { note.textContent = 'Location was not shared. Type a city instead.'; note.hidden = false; });
    $('mode-seg').querySelectorAll('button').forEach((b) => b.onclick = () => setMode(b.dataset.mode));
    $('speed').addEventListener('input', (e) => setClock(false, sliderSpeed(+e.target.value), skyNow()));
    $('live-btn').onclick = goLive;
    $('goto-btn').onclick = goTo;
    const jump = (e) => { const b = e.target.closest('[data-goto]'); if (!b) return; setClock(false, 0, +b.dataset.goto); document.querySelector('.cosmos').scrollIntoView({ behavior: 'smooth' }); };
    onPress($('cal'), jump); onPress($('muh-lists'), jump);
    onPress($('planet-card'), (e) => { if (e.target.closest('#pc-close')) selectPlanet(null); });
    $('goto').addEventListener('keydown', (e) => { if (e.key === 'Enter') goTo(); });
    $('birth-sky-btn').onclick = birthSky;
    // full screen for the sphere; phones without element full screen just don't get the button
    const fs = $('fs-btn');
    if (!document.fullscreenEnabled) fs.hidden = true;
    fs.onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.querySelector('.cosmos').requestFullscreen();
    document.addEventListener('fullscreenchange', () => { fs.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
    setupLayers();
    // pick a planet from the strip or the 2D dial (the 3D sphere calls VA.sky.select itself)
    onPress($('grahas'), (e) => {
      const b = e.target.closest('[data-p]'); if (!b) return;
      selectPlanet(b.dataset.p); document.querySelector('.cosmos').scrollIntoView({ behavior: 'smooth' });
    });
    onPress($('yantra'), (e) => { const g = e.target.closest('[data-p]'); if (g) selectPlanet(g.dataset.p); });
    setSky(firstPlace());
    setMode(mode);
    setInterval(tickSky, 100);
  }

  /* ---------- KUNDALI ---------- */
  function renderKundali() {
    const c = chart1, P = c.planets, S = VA.analyse(c).strength;
    const cur = dasha1.current;
    const fact = (k, v, wide) => `<div class="${wide ? 'wide' : ''}"><dt>${k}</dt><dd>${v}</dd></div>`;
    let html = `<div class="hero"><div id="hero-chart"></div><dl class="facts">
      ${fact('Lagna (rising sign)', `${c.ascendant.sign} ${fmtDeg(c.ascendant.signDeg)}`)}
      ${fact('Sun', `${P.Sun.sign} ${fmtDeg(P.Sun.signDeg)}`)}
      ${fact('Moon sign and nakshatra', `${P.Moon.sign}, ${P.Moon.nakshatra} pada ${P.Moon.pada}`, true)}
      ${fact('Dasha running now', `${cur.md.lord}, then ${cur.ad.lord} until ${fmtMY(cur.ad.endMs)}`, true)}
      ${fact('Lahiri ayanamsa', `${c.ayanamsa.toFixed(4)}°`)}
    </dl></div>`;
    html += `<div class="card scroll"><table class="grid"><thead><tr>
      <th>Planet</th><th>Sign</th><th>Degree</th><th>Nakshatra (Pada)</th><th>House</th><th>Strength</th><th>State</th></tr></thead><tbody>`;
    for (const p of VA.PLANETS) {
      const pl = P[p];
      const tags = [];
      if (pl.dignity === 'Exalted') tags.push('<span class="pill ex">Exalted</span>');
      if (pl.dignity === 'Debilitated') tags.push('<span class="pill de">Debilitated</span>');
      if (pl.dignity === 'Own sign') tags.push('<span class="pill own">Own</span>');
      if (pl.retro) tags.push('<span class="pill retro">Retro</span>');
      if (pl.combust) tags.push('<span class="pill comb">Combust</span>');
      html += `<tr><td><b>${p}</b></td><td>${pl.sign}</td><td>${fmtDeg(pl.signDeg)}</td>
        <td>${pl.nakshatra} (${pl.pada})</td><td>${pl.house}</td>
        <td>${S[p] ? `<span class="pct ${VA.scoreTone('planet', S[p].pct)}">${pct(S[p].pct)}</span>` : '-'}</td><td>${tags.join(' ') || '-'}</td></tr>`;
    }
    html += `</tbody></table></div>`;
    html += strengthPanel(c);
    html += manglikPanel(c);
    $('tab-kundali').innerHTML = html;
    VA.renderChart($('hero-chart'), c, 'LAGNA', curStyle);
  }

  // The raw numbers every percentage is built from
  function strengthPanel(chart) {
    const { strength, av } = VA.analyse(chart), keys = Object.keys(VA.STRENGTH_MAX);
    const total = keys.reduce((a, k) => a + VA.STRENGTH_MAX[k], 0);
    let h = `<details class="card"><summary>Planet strength: seven classical balas, in virupas</summary>
      <div class="scroll"><table class="grid num"><thead><tr><th>Planet</th>${keys.map((k) => `<th>${k}<br/><span class="hint">/${VA.STRENGTH_MAX[k]}</span></th>`).join('')}<th>Total<br/><span class="hint">/${total}</span></th><th>%</th></tr></thead><tbody>`;
    for (const p of VA.SEVEN) {
      h += `<tr><td><b>${p}</b></td>${keys.map((k) => `<td>${strength[p].parts[k].toFixed(1)}</td>`).join('')}
        <td><b>${strength[p].total.toFixed(1)}</b></td><td>${pct(strength[p].pct)}</td></tr>`;
    }
    h += `</tbody></table></div><p class="hint">Uccha = distance from deep debilitation · rasi / navamsa = dignity in D1 / D9 · kendra = angular house · dig = directional · paksha = lunar phase · cheshta = motion. Rahu and Ketu act through the lord of their sign.</p></details>`;
    h += `<details class="card"><summary>Ashtakavarga: bindus per sign</summary>
      <div class="scroll"><table class="grid num"><thead><tr><th></th>${VA.SIGN_SHORT.map((s, i) => `<th>${s}${i === chart.lagnaSign ? '<br/><span class="hint">Lagna</span>' : ''}</th>`).join('')}</tr></thead><tbody>`;
    for (const p of VA.SEVEN) h += `<tr><td><b>${p}</b></td>${av.bav[p].map((b) => `<td class="${b >= 5 ? 'g' : b <= 3 ? 'b' : ''}">${b}</td>`).join('')}</tr>`;
    h += `<tr><td><b>All (SAV)</b></td>${av.sav.map((b) => `<td class="${b >= 30 ? 'g' : b < 25 ? 'b' : ''}"><b>${b}</b></td>`).join('')}</tr>`;
    h += `</tbody></table></div><p class="hint">Each planet scores 0–8 per sign (4+ is favourable for its transit); the total row is out of 56, with 28 the average.</p></details>`;
    return h;
  }

  function manglikPanel(chart) {
    const m = VA.manglik(chart);
    const rows = m.references.map((r) => {
      let st;
      if (r.manglik) st = `<span class="pill de">Manglik · ${VA.ordinal(r.house)}</span>`;
      else if (r.conjunct) st = `Mars conjunct <span class="pill own">1st</span> <span class="hint">(conjunction, not a dosha)</span>`;
      else st = `<span class="pill ex">clear · ${VA.ordinal(r.house)}</span>`;
      return `<tr><td><b>${r.label}</b>${r.primary ? '' : ' <span class="hint">(secondary)</span>'}</td><td>${st}</td></tr>`;
    }).join('');
    const verdict = m.isManglik
      ? `Manglik${m.marsDignity === 'Debilitated' ? ', but Mars is debilitated (weak), so it is mild' : ''}`
      : 'Non-Manglik';
    return `<div class="card"><h3>Mangal (Manglik) status</h3>
      <table class="grid"><thead><tr><th>Reference chart</th><th>Mars position</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="dosha-note" style="border-left:3px solid var(--${m.isManglik ? 'warn' : 'good'})">
      <b>Overall: ${verdict}.</b> The standard verdict is read from Lagna &amp; Chandra (Moon); Shukra (Venus) is a secondary reference, and Mars conjunct Venus is not counted as a dosha.</div></div>`;
  }

  /* ---------- CHARTS (reference + D1–D9) ---------- */
  const CHART_KEYS = ['LAGNA', 'CHANDRA', 'SHUKRA', 'D2', 'D3', 'D4', 'D7', 'D9'];
  const CHART_LABEL = { ALL: 'All', LAGNA: 'Lagna', CHANDRA: 'Chandra', SHUKRA: 'Shukra', D2: 'D2', D3: 'D3', D4: 'D4', D7: 'D7', D9: 'D9' };
  function renderVargaSeg() {
    const seg = $('varga-seg');
    seg.innerHTML = ['ALL', ...CHART_KEYS].map((k) =>
      `<button data-varga="${k}" class="${k === curVarga ? 'active' : ''}">${CHART_LABEL[k] || k}</button>`).join('');
    seg.querySelectorAll('button').forEach((b) => b.onclick = () => { curVarga = b.dataset.varga; renderVargaSeg(); renderCharts(); });
  }
  function chartBox(key) {
    const box = document.createElement('div'); box.className = 'chart-box';
    box.innerHTML = `<h4>${VA.chartName(key)}</h4><div class="cbody"></div>`;
    VA.renderChart(box.querySelector('.cbody'), chart1, key, curStyle);
    return box;
  }
  function renderCharts() {
    const area = $('charts-area'); area.innerHTML = '';
    const keys = curVarga === 'ALL' ? CHART_KEYS : [curVarga];
    keys.forEach((k) => area.appendChild(chartBox(k)));
  }

  /* ---------- DASHA ---------- */
  function dashaRow(p, isNow) {
    return `<div class="dasha-row ${isNow ? 'now' : ''}"><span class="lord">${p.lord}</span>
      <span class="dates">${fmtMY(p.startMs)} → ${fmtMY(p.endMs)}</span>
      <span>${p.years.toFixed(1)} yr${isNow ? ' • now' : ''}</span></div>`;
  }
  function renderDasha() {
    const d = dasha1, cur = d.current;
    let html = `<div class="card"><h3>Where you are now</h3>
      <p>Mahadasha <b>${cur.md.lord}</b> → Antardasha <b>${cur.ad.lord}</b> → Pratyantar <b>${cur.pd.lord}</b><br/>
      <span class="hint">${cur.md.lord} sets the weather until ${fmtMY(cur.md.endMs)}; ${cur.ad.lord} colours these months (until ${fmtMY(cur.ad.endMs)}).</span></p></div>`;
    html += `<div class="card"><h3>Mahadasha timeline</h3><div class="dasha-list">`;
    d.maha.forEach((md) => { html += dashaRow(md, md === cur.md); });
    html += `</div>`;
    html += `<h3 style="margin-top:16px">Antardashas inside ${cur.md.lord}</h3><div class="sub-list">`;
    cur.md.antar.forEach((ad) => { html += dashaRow(ad, ad === cur.ad); });
    html += `</div>`;
    if (cur.ad.pratyantar) {
      html += `<h3 style="margin-top:16px">Pratyantar inside ${cur.ad.lord}</h3><div class="sub-list">`;
      cur.ad.pratyantar.forEach((pd) => { html += dashaRow(pd, pd === cur.pd); });
      html += `</div>`;
    }
    html += `</div>`;
    $('tab-dasha').innerHTML = html;
  }

  /* ---------- TIMING (good / bad) ---------- */
  // General flavour of each lord; whether it is good for THIS chart comes from VA.periodScore
  const TONE = { Jupiter: 'expansive & lucky', Venus: 'sweet & comfortable',
    Mercury: 'busy, clever, communicative', Moon: 'gentle & emotional',
    Sun: 'about identity & recognition', Saturn: 'heavy but strengthening',
    Mars: 'high energy, watch temper', Rahu: 'ambitious & unpredictable',
    Ketu: 'inward, detaching, low worldly gain' };
  function renderTiming() {
    const c = chart1;
    const ss = VA.sadeSati(c, NOW), mang = VA.manglik(c);
    const mdL = dasha1.current.md.lord, adL = dasha1.current.ad.lord, nowScore = VA.periodScore(c, mdL, adL).pct;

    let html = `<div class="card"><h3>Your current season</h3>`;
    html += `<p>You are in a <b>${mdL}</b> Mahadasha (${TONE[mdL]}), with <b>${adL}</b> running inside it (${TONE[adL]}).
      For this chart that scores <span class="pct ${VA.scoreTone('period', nowScore)}">${pct(nowScore)}</span> favourable.</p>`;
    html += `<div class="dosha-note" style="border-left:3px solid var(--${ss.active ? 'warn' : 'good'})">
      <b>Sade Sati:</b> ${ss.active ? `Active: Saturn is in ${VA.SIGNS[ss.sign]}, the ${ss.phase} from your Moon, holding ${ss.bindus} of 8 bindus there: pressure <b>${pct((8 - ss.bindus) / 8 * 100)}</b>. A heavy but maturing ~2.5-year stretch; go steady.` : `Not active right now: Saturn is in ${VA.SIGNS[ss.sign]}, the ${VA.ordinal(ss.fromMoon)} from your Moon.`}</div>`;
    html += `<div class="dosha-note" style="border-left:3px solid var(--${mang.isManglik ? 'warn' : 'good'})">
      <b>Manglik:</b> ${mang.isManglik ? `Yes: flagged from ${mang.flaggedFrom.join(', ')}.${mang.marsDignity === 'Debilitated' ? ' Mars is debilitated (weak), which softens it.' : ''}` : 'No: Mars is clear of the sensitive houses.'}</div>`;
    html += `</div>`;

    // Life-event timing: every period in each event's window, with its share of the chance
    html += `<div class="card"><h3>When things are likely to happen</h3>`;
    VA.LIFE_EVENTS.forEach((e, i) => {
      const r = VA.eventTiming(c, dasha1, e, NOW), best = r.ranked && r.ranked[0];
      if (!best) { html += `<p><b>${e.name}</b>: the usual window (ages ${e.ages[0]} to ${e.ages[1]}) is behind you.</p>`; return; }
      const tone = e.bad ? (best.density >= 0.5 ? 'bad' : 'warn') : VA.scoreTone('area', r.promise);
      if (e.bad && !VA.LIFE_EVENTS[i - 1].bad) html += `<h4 class="event-group">Difficult periods</h4>`;
      html += `<details class="event ${tone}"${i === 0 ? ' open' : ''}><summary><span class="pct ${tone}">${pct(best.share)}</span> <b>${e.name}</b>: most likely ${fmtMY(best.startMs)} to ${fmtMY(best.endMs)}</summary><div class="dasha-list">`;
      r.periods.forEach((p) => {
        html += `<div class="dasha-row${p === best ? ' now' : ''}"><span class="lord">${p.md}–${p.ad}</span>
          <span class="dates">${fmtMY(p.startMs)} → ${fmtMY(p.endMs)}${p.peak ? ` · strongest ${fmtMY(p.peak.from)} to ${fmtMY(p.peak.to)}` : ''}</span>
          <span class="share"><span class="bar"><span style="width:${p.share}%"></span></span>${pct(p.share)}</span></div>`;
      });
      html += `</div></details>`;
    });
    html += `<p class="hint">Each percentage is that period's share of the classical timing signal up to the end of the window (the event's usual ages, at most 20 years ahead): dasha lords tied to the house, Jupiter and Saturn transiting it together (Saturn and Rahu for difficult periods), and how common the event is at that age. Colour: green, amber or red for how strongly the chart supports a good event; amber or red for how strong the signal of a difficult one is. It assumes the event has not happened yet. It is how the rules spread the chance, not a measured probability.</p></div>`;

    // Upcoming antardashas across current + next maha, with tone
    html += `<div class="card"><h3>Periods ahead: how favourable each is for this chart</h3><div class="dasha-list">`;
    const upcoming = [];
    const idx = dasha1.maha.indexOf(dasha1.current.md);
    [dasha1.maha[idx], dasha1.maha[idx + 1]].filter(Boolean).forEach((md) => {
      md.antar.forEach((ad) => { if (ad.endMs > NOW.getTime()) upcoming.push({ md: md.lord, ad }); });
    });
    upcoming.slice(0, 10).forEach(({ md, ad }) => {
      const score = VA.periodScore(c, md, ad.lord).pct, tn = VA.scoreTone('period', score);
      html += `<div class="dasha-row" style="border-left:3px solid var(--${tn})">
        <span class="lord">${md}–${ad.lord}</span>
        <span class="dates">${fmtMY(ad.startMs)} → ${fmtMY(ad.endMs)}</span>
        <span><span class="pct ${tn}">${pct(score)}</span> ${TONE[ad.lord]}</span></div>`;
    });
    html += `</div><p class="hint">The percentage blends each lord's strength, the houses it rules for your Lagna, where it sits, and how the two lords stand to each other. It is a tendency, not a guarantee: a Saturn stretch builds things that last; a Venus stretch is pleasant but you still have to show up.</p></div>`;
    $('tab-timing').innerHTML = html;
  }

  /* ---------- READINGS ---------- */
  function claimHTML(i) {
    // Scored readings lead with the score; plain facts lead with how certain the birth time makes them
    const scored = i.pct != null, n = Math.round(scored ? i.pct : i.stable);
    const two = i.bad != null;   // monthly readings: green "good" number over a red "bad" one
    const head = `<span class="num${two ? ' num1' : ''}">${n}<i>%</i></span><span class="bar${two ? ' good' : ''}"><span style="width:${n}%"></span></span>`
      + (scored ? `<span class="what">${i.label}</span>`
        // a second, "bad" percentage under the main one (monthly readings)
        + (two ? `<span class="num num2 bad">${Math.round(i.bad)}<i>%</i></span><span class="bar bad"><span style="width:${i.bad}%"></span></span><span class="what">bad</span>` : '')
        + (i.stable != null ? `<span class="stable">birth-time stable ${pct(i.stable)}</span>` : '')
        : `<span class="what">certain</span><span class="stable">for this birth time</span>`);
    const notes = (i.notes || []).map((n) => `<p>${mdBold(n)}</p>`).join('');
    const table = !i.factors ? '' : `<table class="grid why"><tbody>${i.factors.map((f) =>
      `<tr><td>${f.label}</td><td>${pct(f.pct)}</td><td class="hint">${f.w ? 'weight ' + f.w : ''}</td></tr>`).join('')}</tbody></table>`;
    const why = !(notes || table) ? '' : `<details><summary>Why ${pct(i.pct)}</summary>${notes}${table}</details>`;
    return `<div class="claim ${i.tone || ''}"><div class="claim-head">${head}</div><div>${i.text.split('\n').map((t) => `<p>${mdBold(t)}</p>`).join('')}${why}</div></div>`;
  }
  // Readings: a row of jump links on top; each is a real deep link (#tab=reading&sec=...)
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const short = (t) => t.split(/[(,]/)[0].trim();
  function renderReading() {
    const nav = `<nav class="jump" aria-label="Sections">${sections1.map((s) =>
      `<a href="${hashFor('reading', slug(s.title))}" data-sec="${slug(s.title)}">${short(s.title)}</a>`).join('')}</nav>`;
    $('tab-reading').innerHTML = nav + sections1.map((s) =>
      `<div class="reading-sec" id="sec-${slug(s.title)}"><h3>${s.title}</h3>${s.items.map(claimHTML).join('')}${s.note ? `<p class="hint">${mdBold(s.note)}</p>` : ''}</div>`).join('');
  }

  /* ---------- MATCHING ---------- */
  function renderMatch() {
    const inp2 = readPerson('p2');
    if (!inp2.year || isNaN(inp2.lat)) { $('match-result').innerHTML = '<p class="empty">Enter the second person\'s details.</p>'; return; }
    const c2 = VA.computeChart(inp2);
    const n1 = esc(readPerson('p1').name || 'Person 1'), n2 = esc(inp2.name || 'Person 2');
    const r = VA.matchReport(chart1, c2, NOW, n1, n2), m = r.guna;
    const tone = r.overall >= 60 ? 'good' : r.overall >= 50 ? 'warn' : 'bad';

    let html = `<div class="verdict card ${tone}">
      <div class="score" style="color:var(--tone)">${pct(r.overall)}<span class="of"> overall match</span></div>
      <p><b>${r.verdict}</b> ${n1} (${chart1.planets.Moon.sign}, ${chart1.planets.Moon.nakshatra}) and ${n2} (${c2.planets.Moon.sign}, ${c2.planets.Moon.nakshatra}) score
        ${m.total} of 36 points${r.effective !== m.total ? `, or ${r.effective} once the cancellable doshas are counted back in` : ''}.
        ${r.manglikPenalty ? `The Manglik mismatch takes off ${r.manglikPenalty} point${r.manglikPenalty === 1 ? '' : 's'} out of 100.` : 'Manglik status costs nothing here.'}
        ${r.extraPenalty ? `Rajju or Vedha takes off another ${r.extraPenalty}.` : ''}</p>
    </div>`;

    // what will work, what needs effort, what will not: one coloured block per area
    const group = (title, level) => {
      const list = r.areas.filter((a) => a.level === level);
      return !list.length ? '' : `<div class="reading-sec"><h3>${title}</h3>${list.map((a) =>
        claimHTML({ pct: a.pct, label: 'likely to go well', tone: a.tone, text: `**${a.name}.** ${a.text}` })).join('')}</div>`;
    };
    html += group('What will work', 'high') + group('What needs effort', 'mid') + group('What will not work easily', 'low');

    const mk = r.manglik;
    html += `<div class="card"><h3>Manglik status of both</h3>
      ${mk.text.slice(0, 2).map((t) => `<p>${t}</p>`).join('')}
      <div class="dosha-note" style="border-left:3px solid var(--${mk.mismatch > 0.35 ? 'bad' : mk.state === 'one' ? 'warn' : 'good'})"><b>${mk.text[2]}</b>
        Mismatch after cancellations: ${pct(mk.mismatch * 100)}.</div></div>`;

    // when: the period both charts favour for marriage
    const E = VA.LIFE_EVENTS[0], t1 = VA.eventTiming(chart1, dasha1, E, NOW), t2 = VA.eventTiming(c2, VA.vimshottari(c2, NOW), E, NOW);
    if (t1.periods.length && t2.periods.length) {
      let best = null;
      for (const p of t1.periods) for (const q of t2.periods) {
        const a = Math.max(p.startMs, q.startMs), b = Math.min(p.endMs, q.endMs);
        if (b - a < 30 * 86400000) continue;
        const score = p.share * q.share;
        if (!best || score > best.score) best = { a, b, score, p, q };
      }
      const own = (name, t) => `${name}: ${fmtMY(t.ranked[0].startMs)} to ${fmtMY(t.ranked[0].endMs)} (${pct(t.ranked[0].share)})`;
      html += `<div class="card"><h3>When</h3>
        <p>Each chart's own most likely marriage window. ${own(n1, t1)}. ${own(n2, t2)}.</p>
        ${best ? `<p><b>Best shared window: ${fmtMY(best.a)} to ${fmtMY(best.b)}.</b> It is the stretch both charts rate highest together (${pct(best.p.share)} for ${n1}, ${pct(best.q.share)} for ${n2}).</p>` : ''}</div>`;
    }

    // all eight kootas in words: who is what, and what that pairing means
    html += `<div class="reading-sec"><h3>The 36 points, koota by koota</h3>${r.kootas.map((k) =>
      claimHTML({ pct: k.pct, label: `${k.got} of ${k.max} points`, tone: k.tone, text: `**${k.name}: ${k.topic.toLowerCase()}.** ${k.text}` })).join('')}
      <p class="hint">Total ${m.total} of 36${r.effective !== m.total ? `, or ${r.effective} with cancelled doshas counted back in` : ''}.</p></div>`;
    html += `<div class="card"><h3>Four further checks</h3>${r.extras.map((x) =>
      `<div class="dosha-note" style="border-left:3px solid var(--${x.bad ? 'bad' : x.good === false ? 'line' : 'good'})"><b>${x.name}.</b> ${x.text}</div>`).join('')}
      <p class="hint">From the ten-point (porutham) tradition, taking ${n1} as the groom and ${n2} as the bride. A Rajju or Vedha flag takes 6 or 4 points off the overall figure.</p></div>`;
    html += `<p class="hint">The overall figure is the 36-point score with cancellable doshas counted back in, minus up to 12 points for a Manglik mismatch and up to 10 for Rajju and Vedha. Each area is its share of the points behind it. These are the classical rules in numbers, not measured odds for a real couple: meeting and talking still decides it.</p>`;
    $('match-result').innerHTML = html;
  }

  /* ---------- profiles: one saved list, loadable as either person ---------- */
  const PKEY = 'va-profiles';
  const profiles = () => { try { return JSON.parse(localStorage.getItem(PKEY) || '[]'); } catch (e) { return []; } };
  function loadProfilesList() {
    const opts = '<option value="">Load saved…</option>' + profiles().map((p, i) => `<option value="${i}">${esc(p.label)}</option>`).join('');
    $('load-profile').innerHTML = opts; $('load-profile-2').innerHTML = opts;
  }
  function saveProfile(pre) {
    const list = profiles(), v = (f) => $(pre + '-' + f).value;
    const label = (v('name').trim() || v('place').trim() || 'Profile') + ' · ' + v('date');
    list.push({ label, name: v('name'), date: v('date'), time: v('time'), place: v('place'), lat: v('lat'), lon: v('lon'), tz: v('tz') });
    try { localStorage.setItem(PKEY, JSON.stringify(list)); } catch (e) { /* storage blocked */ }
    loadProfilesList();
  }
  function applyProfile(pre, i) {
    const p = profiles()[i]; if (!p) return;
    for (const f of ['name', 'date', 'time', 'place', 'lat', 'lon', 'tz']) $(pre + '-' + f).value = p[f] ?? '';
    if (pre === 'p1') calc();
    else { matched = true; renderMatch(); writeUrl(true); }   // the second person: match straight away
  }

  /* ---------- address bar: birth details and the open tab live in the #fragment, so a
   * reload, a bookmark or the back button restores them. The fragment never reaches the server. */
  const FIELDS = ['name', 'date', 'time', 'place', 'lat', 'lon', 'tz'];
  let curTab = 'kundali', curSec = '', matched = false;
  function hashFor(tab, sec) {
    const q = new URLSearchParams({ tab });
    if (sec) q.set('sec', sec);
    for (const f of FIELDS) q.set(f, $('p1-' + f).value);
    q.set('unc', $('p1-unc').value);
    if (matched) for (const f of FIELDS) q.set('m' + f, $('p2-' + f).value);
    return '#' + q.toString();
  }
  function writeUrl(push) {
    const hash = hashFor(curTab, curSec);
    if (hash !== location.hash) history[push ? 'pushState' : 'replaceState'](null, '', hash);
  }
  function goSection(sec) {
    const el = sec && $('sec-' + sec);
    if (el) el.scrollIntoView();
  }
  function readUrl() {
    const q = new URLSearchParams(location.hash.slice(1));
    for (const f of FIELDS) if (q.has(f)) $('p1-' + f).value = q.get(f);
    if (q.has('unc')) $('p1-unc').value = q.get('unc');
    matched = q.has('mdate');
    if (matched) for (const f of FIELDS) if (q.has('m' + f)) $('p2-' + f).value = q.get('m' + f);
    curSec = q.get('sec') || '';
    return q.get('tab') || 'kundali';
  }
  function showTab(tab, push, sec = '') {
    if (!$('tab-' + tab)) tab = 'kundali';
    curTab = tab; curSec = sec;
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach((x) => x.classList.toggle('active', x.id === 'tab-' + tab));
    writeUrl(push);
  }
  function restore() {
    const tab = readUrl();
    const sec = curSec;
    calc(false);
    if (matched) renderMatch(false);
    showTab(tab, false, sec);
    goSection(sec);
  }

  /* ---------- main ---------- */
  function calc(push = true) {
    try {
      const r = VA.readings(readPerson('p1'), NOW, Math.max(0, parseFloat($('p1-unc').value) || 0));
      chart1 = r.chart; dasha1 = r.dasha; sections1 = r.sections;
      renderKundali(); renderCharts(); renderDasha(); renderTiming(); renderReading();
      if (push !== false) writeUrl(true);
    } catch (e) {
      $('tab-kundali').innerHTML = `<p class="empty">Could not compute: ${e.message}. Check the date/time/place.</p>`;
      console.error(e);
    }
  }

  function init() {
    ['p1', 'p2'].forEach((pre) => {
      setupAutocomplete(pre, (c) => { $(pre + '-lat').value = c.lat; $(pre + '-lon').value = c.lon; autoTz(pre); });
      $(pre + '-date').addEventListener('change', () => autoTz(pre));
      $(pre + '-time').addEventListener('change', () => autoTz(pre));
    });
    try { setupSky(); } catch (e) { console.error('sky setup failed', e); }   // never take the chart tools down with it
    renderVargaSeg();
    $('calc-btn').onclick = () => calc();
    $('match-btn').onclick = () => { matched = true; renderMatch(); writeUrl(true); };
    $('save-btn').onclick = () => saveProfile('p1');
    $('save-btn-2').onclick = () => saveProfile('p2');
    $('load-profile').onchange = (e) => { if (e.target.value !== '') applyProfile('p1', +e.target.value); };
    $('load-profile-2').onchange = (e) => { if (e.target.value !== '') applyProfile('p2', +e.target.value); };
    loadProfilesList();
    // tabs: each switch is a history step, so the back button walks back through them
    document.querySelectorAll('#tabs button').forEach((b) => b.onclick = () => showTab(b.dataset.tab, true));
    window.addEventListener('popstate', restore);
    $('tab-reading').addEventListener('click', (e) => {
      const a = e.target.closest('a[data-sec]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;   // let modified clicks open a new tab
      e.preventDefault();
      showTab('reading', true, a.dataset.sec);
      goSection(a.dataset.sec);
    });
    // style seg
    $('style-seg').querySelectorAll('button').forEach((b) => b.onclick = () => {
      $('style-seg').querySelectorAll('button').forEach((x) => x.classList.remove('active'));
      b.classList.add('active'); curStyle = b.dataset.style; renderCharts(); renderKundali();
    });
    restore();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');   // offline + installable
  }
  document.addEventListener('DOMContentLoaded', init);
})();

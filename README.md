# ✦ Vedic Astro

A private, **front-end-only** Vedic (sidereal) astrology calculator. Everything is
computed live in your browser: no backend, no tracking, nothing ever leaves your device.

**Live:** https://rohit267.github.io/vedic-astro/

![The sky now over New Delhi: a 3D armillary sphere with the real Earth, the zodiac belt, the hora and choghadiya rings and every planet in place](docs/screenshot-sky.jpg)

| Choose a planet: its whole orbit, angles and aspects | Good and bad times for the day |
|---|---|
| ![Jupiter chosen, its orbit drawn round the Earth, with a card of its angles to every other planet](docs/screenshot-orbit.jpg) | ![The day strip of choghadiyas, horas and muhurtas with a verdict for now](docs/screenshot-muhurta.jpg) |

## Features

- **Sky now, in 3D or 2D**: a live armillary sphere that fills the window, for any city or your
  location (named from the built-in city list, so your coordinates never leave the device). The real
  Earth (day side lit by the real Sun, city lights at night, N and S at its poles) sits at the centre
  with your town on top; around it the horizon, meridian, celestial equator and the sidereal zodiac
  belt turn with the sky, and every planet is a real textured globe at its true place, turning at its
  real rate (Saturn with its rings at their real tilt, the Moon lit by the Sun and keeping one face to
  Earth, Rahu and Ketu where the Moon's path crosses the belt). The Sun's day circle carries the 24
  horas, the 16 choghadiyas and the muhurtas; a vipala ring ticks every 0.4 s. A 2D brass dial shows
  the same. A slider runs time from a week a second backward to a week a second forward (pause freezes
  everything), a Layers panel switches each ring on or off, and there is a full-screen mode.
- **Birth sky**: "See this sky in 3D" freezes the sphere at the birth moment and place. Click any
  planet for its sign, nakshatra, speed, distance, height in the sky, and its gap, true sky angle,
  sign count and aspect (drishti) to every other planet.
- **Eclipses**: the solar eclipse running now or next (anywhere on Earth, and as seen from your place with
  the share of the Sun covered) and the next lunar eclipse, each with a button that takes the sphere to its
  peak; in 3D the Moon's real shadow falls on the Earth (with the track of totality), the shadow cone and
  sunlight rays line up, and the Moon turns red in the Earth's shadow. On the day strip, an eclipse seen
  from your place shows with its sparsha, madhya and moksha times and its Sutak. Checked against NASA's
  eclipse tables (all 32 eclipses 2024 to 2030, peaks within 12 seconds; the 2027 shadow centre within
  0.35 degrees).
- **Any moment, every calendar**: type a date and time to take the sky there; the panel shows the Hindu
  lunisolar date (Amanta and Purnimanta month, adhika months, Vikram and Shaka years, samvatsara, ritu,
  ayana, Kali year), the Gregorian and Julian calendar dates and the Julian Day. Choose a planet to see its
  whole orbit as seen from Earth (one circuit of the zodiac, retrograde loops included) with the
  stretch it covers next drawn bright.
- **Good and bad times**: a verdict for right now, a day strip from sunrise to sunrise with
  choghadiyas, horas and muhurtas, and lists of what to use (Abhijit, Brahma, Nishita, the good
  choghadiyas clear of Rahu Kaal) and what to avoid (Rahu Kaal, Yamaganda, Gulika, Dur Muhurtam).
  Plus today's panchang: vara, tithi, nakshatra, yoga, karana, each with the moment it ends.
- **Kundali**: full birth chart: every planet's sign, degree, nakshatra + pada, house,
  and state (exalted / debilitated / own / retrograde / combust).
- **Charts D1–D9**: Rashi (D1), Hora (D2), Drekkana (D3), Chaturthamsa (D4),
  Saptamsa (D7) and Navamsa (D9), each drawn in **North / South / East** style (toggle).
- **Dasha**: Vimshottari Mahā → Antar → Pratyantar, with the current period highlighted.
- **Timing**: Sade Sati status, Manglik check, and the flavour of the periods ahead.
- **Matching**: an overall match %, what will work and what will not in plain words, every one of
  the 36-point kootas explained for the pair (Deva, Manushya, Rakshasa and the rest), both people's
  Manglik status with the classical cancellations, Rajju, Vedha, Mahendra, Stree Deergha, and the
  best shared marriage window.
- **Readings**: plain-spoken, honest interpretations, **each with a percentage** and a
  "Why" breakdown. A chart is treated as a *map of tendencies and seasons*, never a verdict.
- **Life areas with timing**: marriage, love, children, home, money and career, each with
  the most likely period, its strongest months and a chance for every period (Timing tab).
- **Difficult periods**: money loss, health worries, worry or loss in the family, with dates.
- **The next 12 months**: one entry per dasha period, a paragraph on work, money, love, home and health, with a good % and a bad %.
- **Shareable links**: birth details, tab and section live in the URL after `#` (never sent to the server), so reload, back/forward and bookmarks work.
- **Strength tables**: seven classical balas per planet (virupas) and full Ashtakavarga.
- **Installable, works offline**: add it to your home screen or desktop. After the first
  visit it runs with no network; online it always loads the latest release.

## How the accuracy works

Raw planetary positions come from **[astronomy-engine](https://github.com/cosinekitty/astronomy)**
(MIT, vendored as a single file). The astrology-specific steps are implemented here and
checked against **Swiss Ephemeris** (Lahiri, 400 random instants 1900–2100, `test/reference.json`):

| Quantity | Worst error | Note |
|---|---|---|
| Lahiri ayanamsa | 0.001″ | J2000 value + IAU 2006 precession |
| Sun | 2″ | |
| Moon | 3″ for dates to 2026 | 14″ by 2100, where ΔT is a forecast |
| Mars, Mercury, Jupiter, Saturn | 10–11″ | limit of the library's truncated VSOP87 |
| Venus | 19″ | same limit, worst near inferior conjunction |
| Mean Rahu / Ketu | 0.3″ | |
| Ascendant, Midheaven | 4″, 2″ | |

What makes the difference: nutation is removed before the ayanamsa is subtracted (the stars
do not nutate), and ΔT uses observed IERS values from 2005 on. For scale, even the
worst-case 20″ puts a planet in the wrong navamsa only about 1 time in 600, and the Moon's 3″ shifts a dasha
date by under half a day. Birth time accepts seconds, and Indian cities get the offset India
actually kept on that date (for example +6:30 war time in 1942–45).

## What the percentages mean

Every reading shows one or both of:

- **A score** (expression / support / strength / favourable): how strongly the classical
  indicators line up in this chart. It is a weighted blend of planet strength (uccha, rasi and
  navamsa dignity, kendra, dig, paksha and cheshta bala, in virupas), Ashtakavarga bindus,
  house lordship, placement, occupants and aspects. "Why" under each reading shows the sum.
  The bala formulas and bindu tables are from Brihat Parashara Hora Shastra; the blend
  weights are this app's own and sit in three small tables at the bottom of `js/strength.js`.
- **Birth-time stable**: the chart is re-cast at 21 times across your "± min" window and
  this is the share that give the same reading. Plain facts (Lagna sign, Sade Sati) show
  only this, as "certain".

Neither number is a measured chance of an event. No such data exists for astrology, and
controlled tests have not found it to predict outcomes. The percentages make the reading
transparent and repeatable; they do not make it a forecast.

```bash
node test/accuracy.js   # positions vs Swiss Ephemeris, with an arc-second budget per body
node test/strength.js   # bala formulas, Ashtakavarga checksums (337), stability
node test/validate.js   # reproduces known charts + guna scores (15 checks)
node test/smoke.js      # full-pipeline integration run
node test/now.js        # sunrise, horas, choghadiyas, muhurtas, tithi ends, planet angles
node test/sky3d.mjs     # the 3D sphere puts every planet within 10" of the real sky
node test/eclipses.js   # eclipse search vs NASA tables, 2024-2030
```

## Birthplace and time zone

Pick a city and the offset from UTC is filled in for that date: daylight saving,
India's +6:30 war time, Ireland's Dublin Mean Time, and the town's own local mean time
before its country adopted standard time (dates from the IANA tz database). Two limits
are flagged under the field when they apply:

- Browsers lack the pre-1970 clock history of 86 zones, among them the Netherlands,
  Norway, Sweden, Denmark, Iceland and much of Africa.
- Indian towns before 1906 kept assorted local times.

In those cases check the offset against the birth record. Anywhere not listed works with
manual latitude, longitude and offset.

City data: [GeoNames](https://www.geonames.org/) (CC BY 4.0). Planet and Earth textures:
[Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0). 3D: [three.js](https://threejs.org/) (MIT).

## Run locally

No build step. Just serve the folder:

```bash
python3 -m http.server 8137
# open http://127.0.0.1:8137/
```

## Project layout

```
index.html              page + tab structure
manifest.webmanifest    app name, colours and icons for installing
sw.js                   offline cache (serve cached, refresh in the background)
icons/                  app icons
styles.css              dark celestial theme, responsive
vendor/astronomy…js     planetary ephemeris (MIT)
vendor/fonts            Eczar and Mukta (SIL Open Font License), self-hosted
js/ephemeris.js         sidereal longitudes, ayanamsa, ascendant, midheaven, nodes, ΔT
js/panchang.js          signs/nakshatras, dignity, combustion, varga rules D1–D9
js/kundali.js           assemble a full chart
js/dasha.js             Vimshottari dasha
js/matching.js          Ashtakoota guna milan + doshas
js/strength.js          planet balas, Ashtakavarga, house and dasha scores
js/timing.js            when life events are likely: dasha ties, double transit, age
js/predictions.js       rule-based readings with percentages + birth-time stability
js/now.js               Vedic time: sunrise day, horas, choghadiyas, muhurtas, panchang, planet details
js/sky3d.js             the 3D armillary sphere (three.js, ES module)
js/yantra.js            the 2D dial and the day strip (SVG)
vendor/three.min.js     three.js r187, only the parts the sphere uses (MIT)
vendor/textures         Sun, Moon, Earth and planet maps (Solar System Scope, CC BY 4.0)
js/charts.js            North / South / East SVG renderers
js/cities.js            birthplaces: hand-made Indian list + 1,227 world cities with time zones
js/app.js               UI wiring
```

## A note

Sidereal · Lahiri ayanamsa · whole-sign houses. This is a tool for reflection and for the
family-side matching process, not a source of destiny. Read it, use the timing, then drive
your own life.

## Licence

© 2026 Rohit Mahto (rohit@champdev.me). All rights reserved.

Licensed under [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/): you may use
and share the app and its unchanged source with credit, for non-commercial purposes only. No
commercial use and no modified versions. For anything else, write to rohit@champdev.me. Third-party
parts (Astronomy Engine, three.js, the fonts, the textures, GeoNames data) keep their own licences;
see [LICENSE](LICENSE).

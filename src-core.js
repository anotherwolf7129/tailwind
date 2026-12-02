// Core model: geometry, wind interpolation, rider physics, route simulation.
// Pure functions so they can be tested outside the browser.
const R_EARTH = 6371000, DEG = Math.PI / 180;

function haversine(a, b) {
  const dLat = (b[1] - a[1]) * DEG, dLon = (b[0] - a[0]) * DEG;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(s));
}
// Bearing of travel in degrees, 0 = north, 90 = east. Points are [lon, lat].
function bearing(a, b) {
  const y = Math.sin((b[0] - a[0]) * DEG) * Math.cos(b[1] * DEG);
  const x = Math.cos(a[1] * DEG) * Math.sin(b[1] * DEG) - Math.sin(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.cos((b[0] - a[0]) * DEG);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}
// Merge a polyline into segments of roughly `step` metres.
function segmentize(coords, step = 150) {
  const segs = [];
  let start = coords[0], len = 0;
  for (let i = 1; i < coords.length; i++) {
    len += haversine(coords[i - 1], coords[i]);
    if (len >= step || i === coords.length - 1) {
      if (len > 0) segs.push({ a: start, b: coords[i], len, mid: [(start[0] + coords[i][0]) / 2, (start[1] + coords[i][1]) / 2], hdg: bearing(start, coords[i]) });
      start = coords[i]; len = 0;
    }
  }
  return segs;
}
// Build a wind field from Open-Meteo multi-location hourly data.
// stations: [{lon, lat, t:[unix s], spd:[m/s], dir:[deg from], gust:[m/s]}]
// Directions are converted to u/v vectors (direction the air moves toward) so interpolation is correct.
function makeWindField(stations) {
  const st = stations.map(s => ({
    lon: s.lon, lat: s.lat, t: s.t,
    u: s.spd.map((w, i) => -w * Math.sin(s.dir[i] * DEG)),
    v: s.spd.map((w, i) => -w * Math.cos(s.dir[i] * DEG)),
    g: s.gust || s.spd
  }));
  function atStation(s, tSec) {
    const t = s.t;
    if (tSec <= t[0]) return [s.u[0], s.v[0], s.g[0]];
    if (tSec >= t[t.length - 1]) { const k = t.length - 1; return [s.u[k], s.v[k], s.g[k]]; }
    let i = 0; while (t[i + 1] < tSec) i++;
    const f = (tSec - t[i]) / (t[i + 1] - t[i]);
    return [s.u[i] + f * (s.u[i + 1] - s.u[i]), s.v[i] + f * (s.v[i + 1] - s.v[i]), s.g[i] + f * (s.g[i + 1] - s.g[i])];
  }
  return function windAt(lon, lat, tSec) {
    let wu = 0, wv = 0, wg = 0, wsum = 0;
    for (const s of st) {
      const d = haversine([lon, lat], [s.lon, s.lat]);
      const [u, v, g] = atStation(s, tSec);
      if (d < 50) return { u, v, gust: g };
      const w = 1 / (d * d);
      wu += w * u; wv += w * v; wg += w * g; wsum += w;
    }
    return { u: wu / wsum, v: wv / wsum, gust: wg / wsum };
  };
}
// Components relative to a heading: head > 0 means wind in your face.
function relWind(w, hdg) {
  const sx = Math.sin(hdg * DEG), cy = Math.cos(hdg * DEG);
  const tail = w.u * sx + w.v * cy;
  return { head: -tail, cross: Math.abs(w.u * cy - w.v * sx) };
}
// Steady speed at constant power against an along-track headwind (m/s) on a grade (rise/run).
function speedForPower(p, head, grade = 0) {
  const m = p.mass, g = 9.81, rho = 1.225, th = Math.atan(grade);
  const R = p.crr * m * g * Math.cos(th) + m * g * Math.sin(th), k = 0.5 * rho * p.cda;
  const need = v => { const va = v + head; return v * (R + k * va * Math.abs(va)); };
  let lo = 0.5, hi = p.vmax;
  if (need(hi) <= p.watts) return hi;      // strong tailwind, rider caps speed
  if (need(lo) >= p.watts) return lo;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; need(mid) < p.watts ? lo = mid : hi = mid; }
  return (lo + hi) / 2;
}
// Ride a route starting at tStart (unix s). Wind evolves with time as you ride.
function simulate(segs, windAt, tStart, p) {
  let t = tStart, dist = 0, climb = 0, headSum = 0, crossSum = 0, maxHead = -99, maxGust = 0;
  const per = [];
  for (const s of segs) {
    const w = windAt(s.mid[0], s.mid[1], t + 0.5 * s.len / 5);
    const r = relWind(w, s.hdg);
    const head = r.head * p.heightFactor;
    const v = speedForPower(p, head, s.grade || 0);
    t += s.len / v; dist += s.len; if (s.dz > 0) climb += s.dz;
    headSum += head * s.len; crossSum += r.cross * p.heightFactor * s.len;
    maxHead = Math.max(maxHead, head); maxGust = Math.max(maxGust, w.gust);
    per.push(head);
  }
  return { time: t - tStart, dist, climb, avgHead: headSum / dist, avgCross: crossSum / dist, maxHead, maxGust, per, avgSpeed: dist / (t - tStart) };
}
// Same route (hills included) with no wind, as a baseline.
function calmTime(segs, p) {
  let t = 0;
  for (const s of segs) t += s.len / speedForPower(p, 0, s.grade || 0);
  return t;
}
// Attach rise and grade to each segment from an elevation lookup (metres).
// A 90 m terrain model is noisy where a road runs along the foot of a slope, and every wobble
// would count as climbing, so the profile is smoothed over about 750 m first. Grades are then
// clamped because the model can't resolve short ramps or bridges either.
function applyElevation(segs, elevAt, half = 2) {
  const pts = [segs[0].a, ...segs.map(s => s.b)];
  let raw = pts.map(c => elevAt(c));
  const known = raw.filter(z => z != null);
  if (!known.length) { for (const s of segs) { s.dz = 0; s.grade = 0; } return segs; }
  let last = known[0];
  raw = raw.map(z => (z == null ? last : (last = z)));
  const z = raw.map((_, i) => { let sum = 0, n = 0; for (let j = Math.max(0, i - half); j <= Math.min(raw.length - 1, i + half); j++) { sum += raw[j]; n++; } return sum / n; });
  segs.forEach((s, i) => { s.za = z[i]; s.zb = z[i + 1]; s.dz = z[i + 1] - z[i]; s.grade = Math.max(-0.12, Math.min(0.12, s.dz / s.len)); });
  return segs;
}
// Point at a distance (m) and bearing (deg) from a [lon, lat] point.
function destPoint(a, brg, d) {
  const dr = d / R_EARTH, b = brg * DEG, la = a[1] * DEG, lo = a[0] * DEG;
  const la2 = Math.asin(Math.sin(la) * Math.cos(dr) + Math.cos(la) * Math.sin(dr) * Math.cos(b));
  const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(dr) * Math.cos(la), Math.cos(dr) - Math.sin(la) * Math.sin(la2));
  return [lo2 / DEG, la2 / DEG];
}
// Two turning points that make a rough triangle of the requested length, heading out at `brg`.
// Roads wind, so the straight-line triangle is shrunk by a typical detour factor of 1.3.
function loopWaypoints(a, lengthM, brg) {
  const side = lengthM / (3 * 1.3);
  return [destPoint(a, brg, side), destPoint(a, brg + 60, side)];
}
// Positive when a closed [lon, lat] ring runs counter-clockwise on the map.
function signedArea(coords) {
  let s = 0;
  for (let i = 0; i < coords.length - 1; i++) s += coords[i][0] * coords[i + 1][1] - coords[i + 1][0] * coords[i][1];
  return s / 2;
}
// Point offset sideways from the A→B midpoint, used to coax out more route options.
function sideVia(a, b, frac) {
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const d = haversine(a, b) * frac;
  const h = (bearing(a, b) + 90) * DEG;
  const dLat = (d * Math.cos(h)) / R_EARTH / DEG;
  const dLon = (d * Math.sin(h)) / (R_EARTH * Math.cos(mid[1] * DEG)) / DEG;
  return [mid[0] + dLon, mid[1] + dLat];
}
// Drop near-duplicate routes and wild detours.
function dedupeRoutes(routes) {
  routes.sort((x, y) => x.distance - y.distance);
  const out = [];
  const shortest = routes.length ? routes[0].distance : 0;
  for (const r of routes) {
    if (r.distance > shortest * 1.6) continue;
    const c = r.coords, m = c[Math.floor(c.length / 2)];
    const dup = out.some(o => Math.abs(o.distance - r.distance) / r.distance < 0.02 &&
      haversine(o.coords[Math.floor(o.coords.length / 2)], m) < 300);
    if (!dup) out.push(r);
  }
  return out.slice(0, 5);
}
if (typeof module !== 'undefined') module.exports = { haversine, bearing, segmentize, makeWindField, relWind, speedForPower, simulate, calmTime, applyElevation, destPoint, loopWaypoints, signedArea, sideVia, dedupeRoutes };

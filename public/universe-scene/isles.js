// Дикие острова вдали: скала, кристаллы и тонкий водопад. Архитектуры на них нет, они держат глубину и масштаб Вселенной.
import * as T from 'three';
import { rnd } from './crystal.js';
import { stone, crystals, falls, boulders, wob, hash, vn } from './base.js';

const V = (x, y, z) => new T.Vector3(x, y, z), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, FOG = .0036, GR = -4; // GR: уровень земли острова

// скала: ровная середина под город, рваный берег, снизу корень
function rock(R, sd, sun, lite) {
  const A = lite ? 56 : 88, Rn = 12, pos = [], edge = a => 1 + .10 * wob(a, sd) + .035 * Math.sin(a * 17 + sd * 3), out = (a, f) => [Math.cos(a) * R * edge(a) * f, Math.sin(a) * R * edge(a) * f];
  const hill = (x, z) => { const r = Math.hypot(x, z) / R; return (vn(x * .35 + sd * 9, z * .35) - .42) * 2.6 * sm(.66, .95, r) + .35 * (vn(x * .9, z * .9 + sd) - .5) * sm(.5, .7, r); };
  const topAt = (i, j) => { const a = (j % A) / A * 6.28318, [x, z] = out(a, i / Rn); return [x, GR + hill(x, z), z]; };
  const P = [[1, 0], [1.01, -.05], [.95, -.14], [.84, -.27], [.70, -.42], [.55, -.60], [.40, -.80], [.26, -1.02], [.13, -1.26], [.03, -1.50], [0, -1.55]];
  const lowAt = (i, j) => { if (!i) return topAt(Rn, j); const a = (j % A) / A * 6.28318, [f, y] = P[i], g = i === P.length - 1 ? 0 : .13 * wob(a + i * .4, i * 1.7 + sd) + .06 * Math.sin(a * 13 + i * 2.3), [x, z] = out(a, f * (1 + g)); return [x, GR + y * R * (1 + (i > 2 ? .16 * wob(a, i + sd) : 0)), z]; };
  const quad = (F, i, j) => { const a = F(i, j), b = F(i, j + 1), c = F(i + 1, j), d = F(i + 1, j + 1); for (const q of (i + j) % 2 ? [a, b, c, b, d, c] : [a, d, c, a, b, d]) pos.push(...q); };
  for (let i = 0; i < Rn; i++) for (let j = 0; j < A; j++) quad(topAt, i, j); for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < A; j++) quad(lowAt, i, j);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('bed', new T.BufferAttribute(new Float32Array(pos.length / 3), 1)); const m = new T.Mesh(g, stone(sun, { fog: FOG })); m.frustumCulled = false; return { m, hill, lowAt, A, edge };
}
// остров целиком: скала, кристаллы по берегу и снизу, водопад, несколько плывущих камней
function isle(R, sd, sun, lite, fl) {
  const G = new T.Group(), k = rock(R, sd, sun, lite), L = []; G.add(k.m);
  for (let c = 0; c < 9; c++) { const a0 = c * 2.4 + sd, r0 = R * (.78 + .13 * hash(c, sd)); if (fl.some(a => Math.abs(Math.atan2(Math.sin(a0 - a), Math.cos(a0 - a))) < .22)) continue; const n = 3 + Math.floor(hash(c, sd + 3) * 4), h0 = 1 + hash(c, sd + 5) * 1.6; for (let i = 0; i < n; i++) { const a = rnd() * 6.28, q = i ? .3 + rnd() * .6 : 0, X = Math.cos(a0) * r0 + Math.cos(a) * q, Z = Math.sin(a0) * r0 + Math.sin(a) * q, t = i ? .25 + rnd() * .5 : .08; L.push([V(X, GR + k.hill(X, Z) - .1, Z), V(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)), h0 * (i ? .5 + rnd() * .5 : 1.25), .66, c % 3 ? 0 : .35]); } }
  for (let i = 0; i < (lite ? 14 : 26); i++) { const q = 2 + rnd() * 6, p = V(...k.lowAt(Math.floor(q), Math.floor(rnd() * k.A))); L.push([p, V(p.x, 0, p.z).normalize().multiplyScalar(.1 + rnd() * .3).add(V(0, -1, 0)).normalize(), R * (.12 + Math.pow(rnd(), 1.6) * .28), .62, 0]); }
  G.add(crystals(L, sun, FOG)); G.add(falls(fl.map(a => [a, R * k.edge(a) * .985, 1.7, GR + .12, R * 2.1]), lite, lite ? 220 : 520, .8));
  G.add(boulders(lite ? 7 : 12, i => { const a = rnd() * 6.28, r = R * (1.12 + rnd() * .5); return [Math.cos(a) * r, GR - 1 - rnd() * R * .9, Math.sin(a) * r, .25 + Math.pow(rnd(), 2.4) * 1.3]; }, sun, { fog: FOG }));
  return G;
}
export const wilds = (list, lite, sun) => { const G = new T.Group(); list.forEach(([x, y, z, R], i) => { const g = isle(R, 1.7 + i * 2.6, sun, lite, i % 2 ? [.9 + i] : [.9 + i, 3.9 + i]); g.position.set(x, y, z); G.add(g); }); return G; };


// Дальние острова: Academy, Community, Media и «Твой мир». Каждый — кусок скалы со своими кристаллами, тонким водопадом
// и маленьким городом в том же стиле, что и главный. С ним они связаны мостами света.
import * as T from 'three';
import { U, rnd, additive, flowLines } from './crystal.js';
import { NT, stone, crystals, falls, boulders, wob, hash, vn } from './base.js';
import { cloud } from './worlds.js';

const V = (x, y, z) => new T.Vector3(x, y, z), PI = Math.PI, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, FOG = .0036, GR = -4; // GR: уровень земли острова
const cool = new T.Color('#D9D3FF'), warm = new T.Color('#FFE0BE'), vio = new T.Color('#7C55F0'), one = { value: 1 }, wake = { value: 1 };
const ring = (r, n = 120, y = 0) => { const p = [], a = []; for (let i = 0; i < n; i++) for (const k of [i, i + 1]) { const x = k / n * 6.28318; p.push(Math.cos(x) * r, y, Math.sin(x) * r); a.push(k / n, .3); } return [p, a]; };
const line = ([p, a], c, b) => { const m = flowLines(p, a, one, b, c, 1); m.material.fragmentShader = 'varying vec2 v;uniform float t,base;uniform vec3 col;void main(){float p=pow(fract(v.x-t*.03+v.y),14.);gl_FragColor=vec4(mix(col,vec3(1.),p*.7)*(.38+p*1.4)*base,1.);}'; m.frustumCulled = false; return m; };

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
export const ISLES = { // сами города приходят отдельной моделью (isles-mesh.js)
  // башня-библиотека: 77 тем светят вокруг неё, 12 уже горят; над шпилем шесть колец по числу направлений
  academy(lite, sun) {
    const g = isle(11, 1.7, sun, lite, [.9, 3.7]), S = []; for (let i = 0; i < 77; i++) { const q = i / 77, a = i * .52, on = i % 13 === 3 || i % 13 === 9, rr = 5.0 - 2.6 * q; S.push({ p: [Math.cos(a) * rr, GR + 2 + q * 14, Math.sin(a) * rr], s: on ? .62 : .17, c: (on ? warm : vio).toArray() }); }
    const st = cloud(S); g.add(st); const rs = []; for (let i = 0; i < 6; i++) { const q = line(ring(1.5 + i * .42), i % 2 ? '#CFC4FF' : '#9B7CFF', .85); q.position.y = GR + 22.5; q.rotation.set(.35 + i * .52, i * .9, .2 * i); g.add(q); rs.push(q); }
    g.userData.top = GR + 26; g.userData.tick = t => { st.rotation.y = t * .035; rs.forEach((q, i) => { q.rotation.y = i * .9 + t * (.06 + .015 * i) * (i % 2 ? -1 : 1); }); }; return g;
  },
  // площадь гильдий: девять домов вокруг общего огня, между ними свет разговоров
  community(lite, sun) {
    const g = isle(11.5, 4.1, sun, lite, [2.2, 5.2]), c = [], p = [], a = []; for (let k = 0; k < 9; k++) { const q = -k / 9 * PI * 2, h = 5.6 + 2.6 * (k * 5 % 9) / 9; c.push(V(Math.cos(q) * 5.5, GR + .35 + h * .97, Math.sin(q) * 5.5)); } c.push(V(0, GR + 7.4, 0));
    for (let i = 0; i < 9; i++) for (const j of [9, (i + 1) % 9, (i + 4) % 9]) for (let m = 0; m < 2; m++) { const mid = c[i].clone().add(c[j]).multiplyScalar(.5); mid.y += 1.4 + m * .5; const cv = new T.QuadraticBezierCurve3(c[i], mid, c[j]).getPoints(24), sd = rnd(); for (let k = 0; k < 24; k++) { p.push(...cv[k].toArray(), ...cv[k + 1].toArray()); a.push(k / 24, sd, (k + 1) / 24, sd); } }
    g.add(line([p, a], '#B7A0FF', .46)); g.userData.top = GR + 12; g.userData.tick = () => {}; return g;
  },
  // амфитеатр: ступени и три больших экрана, по которым текут живые ленты
  media(lite, sun) {
    const g = isle(11.5, 7.3, sun, lite, [.35, 2.8]), y = GR + .35;
    const u = { t: U.t, nt: NT }; for (const [a, w, h, sd] of [[-PI * .5, 3.2, 3.6, .1], [-PI * .80, 2.05, 2.35, .4], [-PI * .20, 2.05, 2.35, .7]]) { const q = new T.CylinderGeometry(9, 9, h * 1.15, 24, 1, true, -w / 9 + PI, w * 2 / 9); const m = new T.Mesh(q, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...u, sd: { value: sd } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `precision highp float;varying vec2 v;uniform float t,sd;uniform highp sampler3D nt;void main(){vec3 c=vec3(.010,.007,.026);for(int i=0;i<4;i++){float f=float(i),n=sin(v.x*(3.1+f*.9)+t*(.22+.05*f)+f*1.7+sd*9.)*.13+sin(v.x*(6.7-f*.8)-t*.17+f*2.9)*.06,y=.5+n+(f-1.5)*.10+(textureLod(nt,vec3(v.x*.05+sd,t*.01,f*.3),0.).r-.5)*.12,d=v.y-y;c+=mix(vec3(.46,.26,1.),mix(vec3(1.,.62,.72),vec3(.36,.74,1.),f*.33),.55)*(exp(-abs(d)*22.)*.42+.0035/(d*d+.004)*.16);}
        vec2 e=min(v,1.-v);float fr=smoothstep(.0,.02,min(e.x,e.y));c*=.35+.65*smoothstep(0.,.10,min(e.x,e.y));c=mix(vec3(.80,.74,1.)*.8,c,fr);c*=.92+.08*sin(v.y*170.);gl_FragColor=vec4(c,1.);}` })); const G2 = new T.Group(); G2.rotation.y = -a - PI / 2; m.position.set(0, y + 1.6 + h * .62, 9 - 5.6); G2.add(m); g.add(G2); }
    g.userData.top = y + 11; g.userData.tick = () => {}; return g;
  },
  // личный остров: дом у воды и сад, где каждый уровень выращивает кристалл
  home(lite, sun) {
    const g = isle(9, 2.9, sun, lite, [4.4]), L = []; for (let i = 0; i < 30; i++) { const a = i * 2.4 + 1, r = 5.6 + (i * 53 % 17) / 17 * 1.6, h = .9 + ((i * 37) % 13) / 13 * 1.9; L.push([V(Math.cos(a) * r, GR + .05, Math.sin(a) * r), V(Math.cos(a) * .16, 1, Math.sin(a) * .16).normalize(), h, .62, .35]); }
    const im = crystals(L, sun, FOG); g.add(im); g.userData.level = n => { im.count = n; }; g.userData.top = GR + 11; g.userData.tick = () => {}; return g;
  },
};

// мосты света от края города к каждому острову
export function bridges(worlds, rim, y) {
  const p = [], a = []; for (const w of worlds) { const d = V(w.v.x, 0, w.v.z).normalize(), s = d.clone().multiplyScalar(rim).setY(y), e = w.v.clone().addScaledVector(d, -9).setY(w.v.y + GR + .3), n = V(-d.z, 0, d.x); for (let i = 0; i < 7; i++) { const q = (i - 3) * .55, m = s.clone().lerp(e, .5); m.y += 13 + Math.abs(q) * 1.2; m.addScaledVector(n, q * 3.2); const c = new T.QuadraticBezierCurve3(s.clone().addScaledVector(n, q), m, e.clone().addScaledVector(n, q * .6)).getPoints(64), sd = hash(i, w.v.x); for (let k = 0; k < 64; k++) { p.push(...c[k].toArray(), ...c[k + 1].toArray()); a.push(k / 64, sd, (k + 1) / 64, sd); } } }
  const m = line([p, a], '#8E6CFF', .55); m.material.fragmentShader = 'varying vec2 v;uniform float t,base;uniform vec3 col;void main(){float p=pow(fract(v.x*1.3-t*(.035+.02*v.y)+v.y*7.),22.);gl_FragColor=vec4(mix(col,vec3(1.),p*.8)*(.16+p*1.7)*base*smoothstep(0.,.06,v.x)*smoothstep(1.,.92,v.x),1.);}'; return m;
}

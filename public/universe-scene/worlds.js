// Космос, галактика, миры, персонаж и искра жителя.
import * as T from 'three';
import { U, H, rnd, flowLines, pointFrag, additive, sizeGL } from './crystal.js';
import { WORLDS } from './data.js';
import { AVATARS } from './avatars.js';
import { buildCandles, trend } from './candles.js';
import { buildPlanet } from './planet.js';
import { buildGate } from './gate.js';

const V = (x, y, z) => new T.Vector3(x, y, z), C = c => new T.Color(c);
const vio = C('#6E47D6'), lav = C('#A38AE6'), star = C('#EDE6FF'), deep = C('#4A2BA6');
const noise = `float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
 float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
 float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;

// Облако точек: [{p,s,c,a}] с общим шейдером
export function cloud(list, extra = {}) {
  const n = list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n * 3);
  list.forEach((d, i) => { p.set(d.p, i * 3); c.set(d.c, i * 3); s.set([d.s, d.r ?? rnd(), d.f ?? 0], i * 3); });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('c', new T.BufferAttribute(c, 3)); g.setAttribute('s', new T.BufferAttribute(s, 3));
  const u = { t: U.t, px: U.px, k: { value: 1 }, ...extra.u };
  const m = new T.Points(g, new T.ShaderMaterial({ uniforms: u, ...additive, fragmentShader: pointFrag,
    vertexShader: `attribute vec3 c,s;uniform float t,k;varying vec3 vC;varying float vA;${sizeGL}${extra.gl || ''}
      void main(){vec3 p=position;float A=1.;${extra.move || ''}vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(s.x,-m.z,f);${extra.near ? `{float mx=${extra.near}.*px/1200.;f*=min(1.,mx/gl_PointSize)*smoothstep(.6,3.,-m.z);gl_PointSize=min(gl_PointSize,mx);}` : ''}
      vC=c;vA=f*k*A*(.7+.3*sin(t*(.4+s.y*1.6)+s.y*50.));}` }));
  m.userData.u = u; return m;
}

// Туманность: считается один раз в текстуру
export function bakeSky(renderer, lite) {
  const w = lite ? 1536 : 3072, rt = new T.WebGLRenderTarget(w, w / 2, { type: T.HalfFloatType, wrapS: T.RepeatWrapping });
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `precision highp float;varying vec2 v;${noise}
      void main(){float a=(v.x-.5)*6.2831853,b=(v.y-.5)*3.1415927;vec3 d=vec3(cos(b)*cos(a),sin(b),cos(b)*sin(a));
        vec3 q=vec3(fb(d*1.7+3.),fb(d*1.7+9.2),fb(d*1.7+5.7));float n=fb(d*2.1+q*2.2),m=fb(d*1.15+q*.9+20.),fi=fb(d*6.+q*3.+2.);
        float k=smoothstep(.47,.86,n)*smoothstep(.40,.66,m),e=smoothstep(.5,.75,m)*(.4+.6*fi);
        float w=smoothstep(.46,.60,fb(d*1.5+q*.9+40.)),r=1.-abs(2.*fb(d*3.3+q*3.4+11.)-1.),cl=smoothstep(.40,.66,fb(d*3.1+q*2.6+60.));
        vec3 c=vec3(.004,.002,.011)+vec3(.022,.013,.125)*cl*w*1.1+mix(vec3(.040,.024,.28),vec3(.27,.17,.82),r*r)*pow(r,3.)*cl*w*(.25+fi)*1.05;
        c+=vec3(.022,.020,.115)*smoothstep(.52,.70,fb(d*2.4-q*1.6+31.))*(.2+fi);
        c=mix(vec3(dot(c,vec3(.33))),c,1.25);gl_FragColor=vec4(max(c,0.)*.34,1.);}` }));
  const s = new T.Scene(), c = new T.Camera(); s.add(q);
  renderer.setRenderTarget(rt); renderer.render(s, c); renderer.setRenderTarget(null);
  U.env.value = rt.texture;
  const dome = new T.Mesh(new T.SphereGeometry(400, 48, 32), new T.ShaderMaterial({ uniforms: { env: U.env }, side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);}`,
    fragmentShader: `varying vec3 d;uniform sampler2D env;void main(){vec3 n=normalize(d);gl_FragColor=texture2D(env,vec2(atan(n.z,n.x)/6.2831853+.5,asin(n.y)/3.1415927+.5),0.);}` }));
  dome.frustumCulled = false; dome.renderOrder = -10; return dome;
}

export function buildSpace(lite) {
  const g = new T.Group(), L = [];
  for (let i = 0; i < (lite ? 2600 : 5200); i++) {
    const d = V(rnd() - .5, rnd() - .5, rnd() - .5).normalize().multiplyScalar(190 + rnd() * 120), b = rnd();
    L.push({ p: d.toArray(), s: b > .985 ? 1.5 : b > .9 ? .75 : .42, c: (rnd() < .6 ? star : lav).toArray() });
  }
  g.add(cloud(L));
  // галактика: Кристалл — её центр
  const G = [], col = new T.Color();
  for (let i = 0; i < (lite ? 20000 : 42000); i++) {
    const r = 5 + Math.pow(rnd(), 1.5) * 62, arm = Math.floor(rnd() * 3) / 3 * Math.PI * 2, sp = Math.log(r / 5) * 2.1;
    const off = (rnd() + rnd() + rnd() - 1.5) * (rnd() < .3 ? 2.4 : .62), a = arm + sp + off;
    const th = (rnd() + rnd() - 1) * (.35 + r * .022);
    col.copy(star).lerp(lav, Math.min(1, r / 18)).lerp(vio, Math.min(1, r / 34)).lerp(deep, Math.max(0, Math.min(1, (r - 30) / 34)));
    const b = rnd();
    G.push({ p: [r, th, a], s: b > .993 ? .24 : b > .93 ? .11 : .058, c: col.toArray() });
  }
  const gal = cloud(G, { near: 5, move: `{float r=position.x,a=position.z+t*.05/sqrt(r);p=vec3(cos(a)*r,position.y,sin(a)*r);A=1.05*smoothstep(4.5,9.,r)*(1.-.6*smoothstep(35.,67.,r));}` });
  gal.frustumCulled = false; gal.position.y = -4.4; g.add(gal); g.userData.gal = gal;
  // космическая пыльца: очень мелкая, собрана в пряди вдоль рукавов
  const F = [];
  for (let i = 0; i < (lite ? 15000 : 46000); i++) {
    const r = 5 + Math.pow(rnd(), 1.25) * 46, arm = Math.floor(rnd() * 5) / 5 * 6.283, a0 = arm + Math.log(r / 5) * 2.1, w = Math.sin(r * .9 + arm * 3) * .16 + Math.sin(r * 2.3 + arm) * .05, e = rnd();
    const g3 = () => rnd() + rnd() + rnd() - 1.5; col.copy(e < .4 ? vio : e < .82 ? lav : star);
    F.push({ p: [r, g3() * (.28 + r * .016) + .25 * Math.sin(r * 1.1 + arm * 2), a0 + w + g3() * .13], s: e > .985 ? .036 : .0145, c: col.toArray() });
  }
  const pol = cloud(F, { near: 4, move: `{float r=position.x,a=position.z+t*.05/sqrt(r);p=vec3(cos(a)*r,position.y+.06*sin(t*.3+s.y*40.),sin(a)*r);A=1.5*smoothstep(4.5,8.,r)*(1.-.7*smoothstep(28.,51.,r));}` });
  pol.frustumCulled = false; pol.position.y = -4.3; g.add(pol);
  // пыль вокруг Кристалла
  const D = [];
  for (let i = 0; i < (lite ? 1300 : 2800); i++) D.push({ p: [1.9 + Math.pow(rnd(), 1.7) * 9, (rnd() - .5) * 7, rnd() * 6.283], s: rnd() > .96 ? .05 : .018, c: (rnd() < .4 ? star : lav).toArray() });
  const dust = cloud(D, { move: `{float r=position.x,a=position.z+t*.09/r;p=vec3(cos(a)*r,position.y+.3*sin(t*.2+s.y*30.),sin(a)*r);A=.75;}` });
  dust.frustumCulled = false; g.add(dust);
  return g;
}

// Нервы света от нижней вершины к мирам
export function buildNerves(lite, wake) {
  const p = [], a = [], n = lite ? 9 : 18, K = 60;
  for (const w of WORLDS) for (let i = 0; i < n; i++) {
    const e = w.v, s = .9, j = () => (rnd() - .5);
    const c = new T.CubicBezierCurve3(V(0, -H * .99, 0), V(j() * .5, -H - 3.4 + j(), j() * .5), V(e.x * .55 + j() * 5, -5.2 + j() * 2.2, e.z * .55 + j() * 5), V(e.x + j() * s, e.y + j() * s, e.z + j() * s)).getPoints(K), sd = rnd();
    for (let k = 0; k < K; k++) { p.push(...c[k].toArray(), ...c[k + 1].toArray()); a.push(k / K, sd, (k + 1) / K, sd); }
  }
  const m = flowLines(p, a, wake, .62, '#9B7CFF', .8); m.frustumCulled = false; return m;
}

// Сияние вокруг планеты
const halo = r => new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ ...additive, uniforms: { r: { value: r } },
    vertexShader: `uniform float r;varying vec2 v;void main(){v=position.xy*3.6;vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);m.xy+=v*r;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec2 v;void main(){float d=length(v);float g=exp(-max(d-1.,0.)*5.5)*smoothstep(.9,1.02,d)*smoothstep(1.8,1.,d);gl_FragColor=vec4(vec3(.34,.20,.90)*g*.24,1.);}` }));
// Тело планеты: тёмное стекло с атмосферой
function body(r, o = {}) {
  const m = new T.Mesh(new T.SphereGeometry(r, 64, 48), new T.ShaderMaterial({ uniforms: { t: U.t, k: { value: o.k ?? 1 }, q: { value: o.q ?? 3 } },
    vertexShader: `varying vec3 n,w,o;void main(){o=position;n=normalize(mat3(modelMatrix)*normal);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `varying vec3 n,w,o;uniform float t,k,q;${noise}void main(){vec3 v=normalize(cameraPosition-w),N=normalize(n);float f=pow(1.-clamp(dot(N,v),0.,.999),2.6),l=max(dot(N,normalize(-w)),0.);
      vec3 d=normalize(o)*q;float s=fb(d+4.),r=clamp(1.-abs(2.*fb(d*1.7+s*2.4+9.)-1.),0.,1.);
      vec3 c=vec3(.007,.003,.026)+vec3(.085,.030,.36)*smoothstep(.36,.72,s)*(.28+1.2*l)+vec3(.42,.26,1.)*l*l*l*.55;
      c+=vec3(.50,.30,1.)*pow(r,9.)*(.55+.45*sin(t*.5+s*14.))*1.15;c+=vec3(.50,.34,1.)*f*(.45+1.4*l)*k;gl_FragColor=vec4(c*.6,1.);}` }));
  const G = new T.Group(); G.add(m, halo(r)); return G;
}
const skin = (r, n, s = .03, f) => { const L = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, a = i * 2.399963, q = Math.sqrt(1 - y * y), d = [Math.cos(a) * q, y, Math.sin(a) * q]; const k = f ? f(d, i) : 1; if (k > 0) L.push({ p: d.map(x => x * r), s: s * (.6 + rnd() * .8) * k, c: (rnd() < .25 ? star : rnd() < .5 ? lav : vio).toArray() }); } return L; };
const ring = (r, n = 200) => { const p = [], a = []; const sd = rnd(); for (let i = 0; i < n; i++) for (const k of [i, i + 1]) { const x = k / n * 6.28318; p.push(Math.cos(x) * r, 0, Math.sin(x) * r); a.push(k / n, sd); } return [p, a]; };
const one = { value: 1 };
const loopLine = (p, a, c, b) => { const m = flowLines(p, a, one, b, c, 1); m.material.fragmentShader = m.material.fragmentShader.replace('*(1.-.75*v.x)*smoothstep(0.,.04,v.x+.02)*mix(1.,pow(clamp(1.-v.x,0.,1.),2.5)*1.5,fade)', '').replace('v.x*.8', 'v.x'); return m; };

const make = {
  trading(lite, renderer) {
    const g = new T.Group(), sp = new T.Group(), axis = new T.Group(), gate = buildGate(1.38, lite), core = buildPlanet(renderer, 1.38, lite, gate); g.add(sp, axis, gate.G); g.userData.gate = gate; axis.add(core, halo(1.38)); axis.rotation.z = -.20; sp.rotation.set(.16, 0, -.13);
    // график идёт по орбите: тренд вверх, вниз, снова вверх. Свечи стоят прямо и всегда смотрят на зрителя
    const N = 44, r = 2.85, pr = trend(N, 2), bars = [], y = v => v * .92 + .08, turn = { value: 0 };
    for (let k = 0; k < N; k++) {
      const o = y(pr[k]), e = y(pr[k + 1]), lo = Math.min(o, e) - .012, hi = Math.max(o, e) + .012;
      bars.push({ c: [-(k + .5) / N * 6.28318, 0, r], a: 0, w: .150, d: .150, lo, hi, L: lo - .06 - rnd() * .19, T: hi + .06 + rnd() * .19 });
    }
    g.add(buildCandles(bars, { lite, bevel: .009, step: .07, face: true, uniforms: { turn, pull: gate.u.pull, pw: gate.u.pw }, place: 'uniform float turn,pull;uniform vec3 pw;vec3 where(vec3 c,inout vec3 s,out float f){f=1.;float a=c.x+turn;vec3 p=vec3(cos(a)*c.z,c.y,sin(a)*c.z);p.y-=p.z*.16+p.x*.13;if(pull>0.){float h=fract(sin(c.x*91.7)*43758.5),e=clamp(pull*2.1-h*1.1,0.,1.);e=e*e*(3.-2.*e);p=mix(p,pw*1.0,e)+cross(pw,p)*sin(e*3.1416)*.42+pw*sin(e*3.1416)*.55;s*=1.-.93*e;}return p;}' }));
    // тонкая линия орбиты
    const [op, oa] = ring(r, 260); for (let i = 0; i < op.length; i += 3) op[i + 1] = -(op[i + 2] * .16 + op[i] * .13); g.add(loopLine(op, oa, '#CFC0FF', .42));
    // пыльца вокруг орбиты
    const D = []; for (let i = 0; i < (lite ? 2600 : 7500); i++) { const r = 1.65 + Math.pow(rnd(), .8) * 3.1, e = rnd(); D.push({ p: [r, (rnd() + rnd() + rnd() - 1.5) * .20 * (r - .9), rnd() * 6.283], s: e > .985 ? .030 : .0115, c: (e < .5 ? vio : e < .85 ? lav : star).toArray() }); }
    sp.add(cloud(D, { move: '{float r=position.x,a=position.z+t*.16/r;p=vec3(cos(a)*r,position.y+.05*sin(a*5.+t*.3+r*3.),sin(a)*r);A=.35+.65*pow(.5+.5*sin(a*3.+r*4.-t*.12),2.);}' }));
    let was = 0; g.userData.tick = t => { const dt = Math.min(.1, Math.max(0, t - was)); was = t; gate.calm += ((gate.G.visible ? 0 : 1) - gate.calm) * Math.min(1, dt * 3); core.rotation.y += dt * .09 * gate.calm; turn.value += dt * (.075 + .5 * gate.u.pull.value); core.userData.over.forEach(o => { o.visible = gate.u.po.value < .05; }); }; return g; // планета вправо, свечи влево
  },
  academy() {
    const g = new T.Group(); g.add(body(.95, { k: 1.4 }), cloud(skin(.98, 900, .028)));
    const rs = [], per = [13, 13, 13, 13, 13, 12];
    per.forEach((n, i) => {
      const r = 1.55 + i * .3, q = new T.Group(); q.rotation.set(.35 + i * .52, i * .9, .2 * i);
      for (const d of [0, .025]) q.add(loopLine(...ring(r + d), '#A38AE6', .85));
      const L = [];
      for (let k = 0; k < n; k++) { const a = k / n * 6.28318, on = (k === 2 || k === 7); L.push({ p: [Math.cos(a) * r, 0, Math.sin(a) * r], s: on ? .34 : .085, c: (on ? star : vio).toArray() }); if (on) L.push({ p: [Math.cos(a) * r, 0, Math.sin(a) * r], s: .95, c: vio.clone().multiplyScalar(.6).toArray() }); }
      q.add(cloud(L)); g.add(q); rs.push(q);
    });
    g.userData.tick = t => rs.forEach((q, i) => { q.rotation.y = i * .9 + t * (.05 + .015 * i) * (i % 2 ? -1 : 1); }); return g;
  },
  community() {
    const g = new T.Group(), sp = new T.Group(), c = []; g.add(sp);
    for (let i = 0; i < 11; i++) { const y = 1 - 2 * (i + .5) / 11, a = i * 2.4, q = Math.sqrt(1 - y * y), r = i === 5 ? .82 : .3 + ((i * 37) % 10) / 26, d = i === 5 ? V(0, 0, 0) : V(Math.cos(a) * q, y * .72, Math.sin(a) * q).multiplyScalar(2.15 + (i % 3) * .3);
      c.push([d, r]); const is = new T.Group(); is.position.copy(d); is.add(body(r, { q: 3 + i % 3, k: 1.3 }), cloud(skin(r * 1.03, 240 + r * 900, .03, v => (Math.sin(v[0] * 5 + i) + Math.sin(v[1] * 6) + Math.sin(v[2] * 5)) > .1 ? 1.2 : 0))); sp.add(is); }
    const p = [], a = [];
    for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) { const D = c[i][0].distanceTo(c[j][0]); if (D > 2.65) continue;
      for (let m = 0; m < 3; m++) { const mid = c[i][0].clone().add(c[j][0]).multiplyScalar(.5); mid.addScaledVector(mid.clone().normalize(), .5 + m * .18); const cv = new T.QuadraticBezierCurve3(c[i][0], mid, c[j][0]).getPoints(30), sd = rnd(); for (let k = 0; k < 30; k++) { p.push(...cv[k].toArray(), ...cv[k + 1].toArray()); a.push(k / 30, sd, (k + 1) / 30, sd); } } }
    sp.add(loopLine(p, a, '#B7A0FF', .95)); g.userData.tick = t => { sp.rotation.y = t * .06; }; return g;
  },
  media() {
    const g = new T.Group(), p = [], a = [], N = 44, K = 150; g.add(body(1.25, { k: 1.2 }));
    for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) for (const q of [k, k + 1]) { p.push(q / K * 6.28318, i / N * 2 - 1, i); a.push(q / K, (i % 9) / 9); }
    const m = loopLine(p, a, '#A88CFF', .75);
    m.material.vertexShader = `attribute vec2 at;varying vec2 v;uniform float t;void main(){v=at;float x=position.x,y=position.y;
      float w=.34*sin(x*2.+t*.35+y*2.6)+.16*sin(x*5.-t*.5+y*5.);float la=y*1.12+w*.55;float r=1.95+.42*sin(x*3.+y*4.+t*.4)*cos(la);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(vec3(cos(x)*cos(la),sin(la),sin(x)*cos(la))*r,1.);}`;
    m.frustumCulled = false; g.add(m, cloud(skin(2.55, 420, .035))); g.userData.tick = t => { m.rotation.y = t * .05; }; return g;
  },
  home() {
    const g = new T.Group(), sp = new T.Group(); g.add(sp);
    const f = d => 1.62 + .22 * (Math.sin(d[0] * 3.1 + 1) * Math.sin(d[1] * 2.7) + Math.sin(d[2] * 4.3 + d[0] * 2)) * .8;
    const geo = new T.IcosahedronGeometry(1, 9), P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const d = [P.getX(i), P.getY(i), P.getZ(i)], r = f(d); P.setXYZ(i, d[0] * r, d[1] * r, d[2] * r); } geo.computeVertexNormals();
    const m = body(1); m.children[0].geometry = geo; m.children[1].material.uniforms.r.value = 1.62; m.children[0].material.uniforms.k.value = .55; sp.add(m);
    const L = skin(1, 2400, .026).map(q => { const l = Math.hypot(...q.p), d = q.p.map(x => x / l), r = f(d) * 1.012; return { ...q, p: d.map(x => x * r) }; }); sp.add(cloud(L));
    const oct = new T.LatheGeometry([[.0001, 1], [.72, .5], [1, -.05], [.8, -.6]].map(q => new T.Vector2(...q)), 6).toNonIndexed(); oct.computeVertexNormals(); const im = new T.InstancedMesh(oct, new T.ShaderMaterial({ uniforms: { t: U.t }, vertexShader: `varying vec3 n,w;varying float y;void main(){y=position.y;vec4 q=modelMatrix*instanceMatrix*vec4(position,1.);w=q.xyz;n=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*q;}`,
      fragmentShader: `varying vec3 n,w;varying float y;void main(){vec3 v=normalize(cameraPosition-w);float f=1.-max(dot(normalize(n),v),0.);gl_FragColor=vec4(mix(vec3(.24,.12,.72),vec3(.85,.76,1.),f*.7+.35*max(y,0.))*(.75+f),1.);}` }), 30), o = new T.Object3D();
    for (let i = 0; i < 30; i++) { const y = 1 - (i + .3) / 30 * 1.25, a = i * 2.4, q = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(a) * q, y, Math.sin(a) * q], D = V(...d), h = i === 0 ? .62 : .2 + ((i * 53) % 17) / 45; o.quaternion.setFromUnitVectors(V(0, 1, 0), D); o.position.copy(D).multiplyScalar(f(d) + h * .42); o.scale.set(h * .27, h, h * .27); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
    sp.add(im); g.userData.level = n => { im.count = n; }; g.userData.tick = t => { sp.rotation.y = t * .06; sp.rotation.z = .12; }; return g;
  },
};
export function buildWorlds(lite, renderer) { return WORLDS.map(w => { const g = make[w.key](lite, renderer); g.position.copy(w.v); g.userData.w = w; return g; }); }

// Персонаж из точек света: тёмная подложка закрывает фон, свет идёт по контуру
export function buildAvatar() {
  const g = new T.Group(), sets = {}, u = { t: U.t, px: U.px, k: { value: 0 }, cam: { value: V(0, 0, 0) } };
  const read = b => Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer;
  for (const key in AVATARS) {
    const q = read(AVATARS[key]), i2 = new Int16Array(q), i1 = new Int8Array(q), n = i2.length / 5, p = new Float32Array(n * 3), m = new Float32Array(n * 3), r = new Float32Array(n);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { p[i * 3 + k] = i2[i * 5 + k] / 32000 * 1.95; m[i * 3 + k] = i1[i * 10 + 6 + k] / 127; } r[i] = rnd(); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(p, 3)); geo.setAttribute('nor', new T.BufferAttribute(m, 3)); geo.setAttribute('r', new T.BufferAttribute(r, 1));
    const vs = (dark) => `attribute vec3 nor;attribute float r;uniform float t,k;uniform vec3 cam;varying vec3 vC;varying float vA;${sizeGL}
      void main(){vec3 p=position${dark ? '-nor*.022' : ''};p.x+=.006*sin(t*.9+p.y*2.)*p.y;vec4 m=modelViewMatrix*vec4(p,1.);${dark ? 'm.z-=.07;' : ''}gl_Position=projectionMatrix*m;float c=dot(nor,normalize(cam-p)),e=pow(clamp(1.-abs(c),0.,1.),2.2),f;
      ${dark ? 'vA=k;f=1.;gl_PointSize=.038*px/-m.z;vC=vec3(0.);' : `gl_PointSize=psize(.0078+.008*step(.965,r),-m.z,f);
      float sq=(p.y-mod(t*.45,2.9)+.3)*9.;float scan=exp(-sq*sq);float l=max(nor.y*.35+nor.x*.5+.25,0.);vC=mix(vec3(.50,.36,1.),vec3(1.,.97,1.),clamp(e+l*.6+scan,0.,1.));
      vA=f*k*(c>0.?.32+e*1.9+l*.75+scan*1.4:0.)*step(r*.9,k)*(.8+.2*sin(t*2.+r*50.));`}}`;
    const s = new T.Group();
    const dark = new T.Points(geo, new T.ShaderMaterial({ uniforms: u, vertexShader: vs(true), transparent: true, depthWrite: true, fragmentShader: `varying float vA;void main(){if(length(gl_PointCoord-.5)>.5||vA<.5)discard;gl_FragColor=vec4(.0035,.002,.010,1.);}` }));
    const lit = new T.Points(geo, new T.ShaderMaterial({ uniforms: u, vertexShader: vs(false), fragmentShader: pointFrag, ...additive }));
    dark.renderOrder = 20; lit.renderOrder = 21; dark.frustumCulled = lit.frustumCulled = false; s.add(dark, lit); s.visible = false; g.add(s); sets[key] = s;
  }
  const base = new T.Group(); [.62, .66, .95, 1.3].forEach((r, i) => { const l = loopLine(...ring(r, 120), i < 2 ? '#EDE6FF' : '#8E6BFF', 0); l.renderOrder = 19; base.add(l); });
  const aura = new T.Group(); for (let i = 0; i < 6; i++) { const l = loopLine(...ring(.78 + i * .055, 140), '#B49CFF', 0); l.position.y = .3 + i * .3; l.renderOrder = 22; aura.add(l); }
  g.add(base, aura);
  let lvl = 7;
  g.userData = { u, sets, show: key => { for (const k in sets) sets[k].visible = k === key; }, level: n => { lvl = n; },
    tick: (t, cam) => { u.cam.value.copy(cam).sub(g.position).applyAxisAngle(V(0, 1, 0), -g.rotation.y); g.visible = u.k.value > .01; base.children.forEach((l, i) => { l.material.uniforms.base.value = u.k.value * [1.6, .9, 1, .7][i]; l.rotation.y = t * (.2 - .1 * i); });
      aura.children.forEach((l, i) => { l.material.uniforms.base.value = u.k.value * Math.max(0, Math.min(1, lvl / 4 - i)) * .7; l.rotation.set(.1 * Math.sin(t * .4 + i), t * (.3 + i * .05), .1 * Math.cos(t * .5 + i)); }); } };
  return g;
}

// Искра жителя: золотая точка с хвостом
export function buildSpark() {
  const n = 46, p = new Float32Array(n * 3), geo = new T.BufferGeometry(), i = new Float32Array(n).map((_, k) => k / n);
  geo.setAttribute('position', new T.BufferAttribute(p, 3)); geo.setAttribute('i', new T.BufferAttribute(i, 1));
  const u = { t: U.t, px: U.px, k: { value: 0 } };
  const m = new T.Points(geo, new T.ShaderMaterial({ uniforms: u, ...additive, fragmentShader: pointFrag, vertexShader: `attribute float i;uniform float t,k;varying vec3 vC;varying float vA;${sizeGL}void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(mix(.34,.07,sqrt(i)),-m.z,f);vC=mix(vec3(1.,.50,.10),vec3(.80,.34,.06),i);vA=f*k*(1.-i)*(i<.01?1.25:.55);}` }));
  m.frustumCulled = false; m.renderOrder = 9;
  m.userData = { u, head: V(0, -3, 0), step: q => { m.userData.head.copy(q); p.copyWithin(3, 0, (n - 1) * 3); p.set(q.toArray(), 0); geo.attributes.position.needsUpdate = true; } };
  return m;
}

// Космос, планета Trading, энергетические связи, персонаж и искра жителя.
import * as T from 'three';
import { U, H, rnd, flowLines, pointFrag, additive, sizeGL } from './crystal.js';
import { WORLDS } from './data.js';
import { buildCandles, trend } from './candles.js';
import { buildPlanet } from './planet.js';
import { buildGate } from './gate.js';
import { ENV } from './arch.js';

const V = (x, y, z) => new T.Vector3(x, y, z), C = c => new T.Color(c), hsh = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const vio = C('#6E47D6'), lav = C('#A38AE6'), star = C('#EDE6FF'), deep = C('#4A2BA6');
const noise = `float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
 float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
 uniform int oc;float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<oc;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;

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
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { oc: { value: 6 } }, // число октав приходит снаружи: шейдер не разворачивается в тысячи строк и собирается во много раз быстрее, картинка та же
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
}

export function buildSpace(lite, K = 1) { // K: во сколько раз Кристалл больше своей модели, пыль вокруг него того же масштаба
  const g = new T.Group(), L = [];
  // космическая пыльца: висит в пространстве вокруг зрителя и плывёт; где бы ни была камера, пыльца рядом
  const B = lite ? 26 : 34, col = new T.Color(), ice = C('#9CCBFF'), rose = C('#E9A8FF');
  for (let i = 0; i < (lite ? 3600 : 10500); i++) { const e = rnd(), b = rnd(); col.copy(e < .34 ? lav : e < .62 ? ice : e < .86 ? star : rose); L.push({ p: [rnd() * B, rnd() * B, rnd() * B], s: b > .985 ? .055 : b > .85 ? .024 : .013, c: col.toArray() }); }
  const mote = cloud(L, { near: 4, u: { eye: { value: V(0, 0, 0) } }, gl: 'uniform vec3 eye;', move: `{vec3 w=position+vec3(t*.10,.35*sin(t*.11+s.y*40.),t*.05+.3*sin(t*.13+s.y*23.));p=eye+mod(w-eye,${B}.)-${B / 2}.;vec3 d=abs(p-eye)/${B / 2}.;A=.95*smoothstep(1.,.62,max(d.x,max(d.y,d.z)))*mix(.55,1.,smoothstep(-6.,-3.6,p.y));}` });
  mote.frustumCulled = false; g.add(mote); g.userData.eye = mote.userData.u.eye.value;
  // пыль вокруг Кристалла
  const D = [];
  for (let i = 0; i < (lite ? 1300 : 2800); i++) D.push({ p: [(1.9 + Math.pow(rnd(), 1.7) * 9) * K, (rnd() - .5) * 7 * K, rnd() * 6.283], s: (rnd() > .96 ? .05 : .018) * K, c: (rnd() < .4 ? star : lav).toArray() });
  const dust = cloud(D, { move: `{float r=position.x,a=position.z+t*${(.09 * K).toFixed(2)}/r;p=vec3(cos(a)*r,position.y+${(.3 * K).toFixed(2)}*sin(t*.2+s.y*30.),sin(a)*r);A=.75;}` });
  dust.frustumCulled = false; dust.position.y = (H + .9) * (K - 1); g.add(dust); g.userData.dust = dust; g.userData.mote = mote;
  return g;
}

// Энергия AYRA. Из нижней вершины свет падает в озеро и расходится по шести каналам (эта линия идёт по воде и не закрывает город)
export function buildNerves(lite, wake, y0) {
  const p = [], a = [], n = lite ? 3 : 5, K = 72;
  for (let z = 0; z < 6; z++) for (let i = 0; i < n; i++) {
    const h = (90 + 60 * z) * Math.PI / 180, d = V(Math.cos(h), 0, Math.sin(h)), sd = V(-d.z, 0, d.x), o = (i / (n - 1) - .5) * 1.7, w = -5.38;
    const c = new T.CatmullRomCurve3([V(0, y0, 0), V(d.x * .5 + sd.x * o * .5, y0 * .45 + w * .55, d.z * .5 + sd.z * o * .5), V(0, w + .5, 0).addScaledVector(d, 3.2).addScaledVector(sd, o * 1.5), V(0, w, 0).addScaledVector(d, 12).addScaledVector(sd, o * 1.2), V(0, w, 0).addScaledVector(d, 22).addScaledVector(sd, o), V(0, w, 0).addScaledVector(d, 45).addScaledVector(sd, o), V(0, w, 0).addScaledVector(d, 67.4).addScaledVector(sd, o)], false, 'centripetal').getSpacedPoints(K), r = rnd();
    for (let k = 0; k < K; k++) { p.push(...c[k].toArray(), ...c[k + 1].toArray()); a.push(k / K, r, (k + 1) / K, r); }
  }
  const m = flowLines(p, a, wake, .50, '#9B7CFF', .35); m.frustumCulled = false; return m;
}
// От края города к мирам идут по три тонкие нити: низкая спокойная дуга, по ней изредка летят искры данных и капсулы
export function buildStreams(routes, lite) {
  const n = routes.length, K = lite ? 40 : 64, M = 3, p = [], q = [], vec = f => ({ value: routes.map(f) }), u = { t: U.t, px: U.px, k: { value: 0 }, A: vec(r => r[0]), B: vec(r => r[1]), C: vec(r => r[2]), D: vec(r => r[3]) };
  for (let r = 0; r < n; r++) for (let m = 0; m < M; m++) for (let k = 0; k < K; k++) for (const e of [k, k + 1]) { p.push(e / K, m, r); q.push(hsh(m, r)); }
  const path = `uniform vec3 A[${n}],B[${n}],C[${n}],D[${n}];uniform float t;vec3 mid(float x,float r){int i=int(r+.5);float y=1.-x;return A[i]*y*y*y+B[i]*3.*x*y*y+C[i]*3.*x*x*y+D[i]*x*x*x;}
    vec3 way(float x,float m,float r){int i=int(r+.5);vec3 f=normalize(vec3(D[i].x-A[i].x,0.,D[i].z-A[i].z)+1e-4),s=vec3(-f.z,0.,f.x);float w=sin(3.14159*x),g=m*2.0944+x*5.+t*.06;return mid(x,r)+(s*cos(g)+vec3(0.,1.,0.)*sin(g))*(.05+.42*w);}`;
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('q', new T.Float32BufferAttribute(q, 1));
  const m = new T.LineSegments(g, new T.ShaderMaterial({ ...additive, uniforms: u, vertexShader: `attribute float q;varying float x,z;${path}void main(){x=position.x;z=q;gl_Position=projectionMatrix*viewMatrix*vec4(way(x,position.y,position.z),1.);}`,
    fragmentShader: 'varying float x,z;uniform float t,k;void main(){float a=pow(fract(x*1.3-t*(.07+.04*z)+z*7.),22.),b=pow(fract(-x-t*(.045+.03*z)+z*3.),30.),e=.45+.55*pow(abs(x*2.-1.),2.);vec3 c=vec3(.40,.28,.92)*.20*e+vec3(.92,.86,1.)*a*.75+vec3(.45,.80,1.)*b*.45;gl_FragColor=vec4(c*k,1.);}' }));
  const N = lite ? 14 : 26, pp = [], ps = []; for (let i = 0; i < N * n; i++) { pp.push(rnd(), Math.floor(rnd() * M), i % n); ps.push(rnd() > .85 ? .42 : .22, rnd(), rnd() > .35 ? 1 : -1); } const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(pp, 3)); pg.setAttribute('s', new T.Float32BufferAttribute(ps, 3));
  const d = new T.Points(pg, new T.ShaderMaterial({ ...additive, uniforms: u, fragmentShader: pointFrag, vertexShader: `attribute vec3 s;uniform float k;varying vec3 vC;varying float vA;${sizeGL}${path}void main(){float x=fract(position.x+t*s.z*(.022+.024*s.y));vec4 e=viewMatrix*vec4(way(x,position.y,position.z),1.);gl_Position=projectionMatrix*e;float f;gl_PointSize=psize(s.x,-e.z,f);vC=s.z>0.?mix(vec3(.70,.58,1.),vec3(1.,.95,1.),s.y):vec3(.55,.84,1.);vA=f*k*.8*smoothstep(0.,.06,x)*smoothstep(1.,.94,x);}` }));
  // челноки: вытянутые капсулы между городом и мирами
  const J = lite ? 2 : 3, a = new Float32Array(J * n * 3), cg = new T.InstancedBufferGeometry().copy(new T.CapsuleGeometry(.34, 1.5, 3, 8)); cg.instanceCount = J * n; for (let i = 0; i < J * n; i++) a.set([(i % J + .37 * hsh(i, 5)) / J, i % n, i % 2 ? 1 : -1], i * 3); cg.setAttribute('q', new T.InstancedBufferAttribute(a, 3));
  const s = new T.Mesh(cg, new T.ShaderMaterial({ uniforms: { ...u, cube: ENV }, vertexShader: `attribute vec3 q;varying vec3 n,w;varying float z;${path}void main(){float x=fract(q.x+t*q.z*.012);x=x*x*(3.-2.*x);vec3 c=mid(x,q.y),f=normalize(mid(min(x+.01,1.),q.y)-mid(max(x-.01,0.),q.y))*q.z,r=normalize(cross(f,vec3(0.,1.,0.))),v=cross(r,f);mat3 M=mat3(r,f,v);z=position.y;n=M*normal;w=c+v*1.0+M*position*smoothstep(0.,.03,x)*smoothstep(1.,.97,x);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: 'varying vec3 n,w;varying float z;uniform samplerCube cube;void main(){vec3 N=normalize(n),V=normalize(cameraPosition-w);vec3 L=textureLod(cube,reflect(-V,N),2.).rgb*.6+vec3(.03);L+=vec3(.95,.95,1.)*smoothstep(.80,1.02,z)*2.+vec3(1.,.30,.45)*smoothstep(.86,1.04,-z)*1.4+vec3(1.,.84,.66)*step(abs(z-.1),.42)*smoothstep(.2,.1,abs(dot(N,vec3(0.,1.,0.))))*.7;gl_FragColor=vec4(L,1.);}' }));
  const G = new T.Group(); for (const o of [m, d, s]) { o.frustumCulled = false; G.add(o); } G.userData = { u }; return G;
}

// Сияние вокруг планеты
const halo = r => new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ ...additive, uniforms: { r: { value: r } },
    vertexShader: `uniform float r;varying vec2 v;void main(){v=position.xy*3.6;vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);m.xy+=v*r*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec2 v;void main(){float d=length(v);float g=exp(-max(d-1.,0.)*5.5)*smoothstep(.9,1.02,d)*smoothstep(1.8,1.,d);gl_FragColor=vec4(vec3(.34,.20,.90)*g*.24,1.);}` }));
// Тело планеты: тёмное стекло с атмосферой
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
};
// Планеты, внутрь которых можно влететь. Они парят над своими мирами (pads.js)
export function buildWorlds(lite, renderer) { return WORLDS.filter(w => w.enter).map(w => { const g = make[w.key](lite, renderer); g.position.copy(w.v); g.userData.w = w; return g; }); }

// Персонаж из точек света: тёмная подложка закрывает фон, свет идёт по контуру
export function buildAvatar() {
  const g = new T.Group(), sets = {}, u = { t: U.t, px: U.px, k: { value: 0 }, cam: { value: V(0, 0, 0) } };
  const read = b => Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer; let want = '', got = null;
  // точки персонажей (1 МБ) нужны только на виде «Персонаж»: их догружаем, когда Вселенная уже на экране
  const fill = AVATARS => { for (const key in AVATARS) {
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
    dark.renderOrder = 20; lit.renderOrder = 21; dark.frustumCulled = lit.frustumCulled = false; s.add(dark, lit); s.visible = key === want; g.add(s); sets[key] = s;
  } };
  const base = new T.Group(); [.62, .66, .95, 1.3].forEach((r, i) => { const l = loopLine(...ring(r, 120), i < 2 ? '#EDE6FF' : '#8E6BFF', 0); l.renderOrder = 19; base.add(l); });
  const aura = new T.Group(); for (let i = 0; i < 6; i++) { const l = loopLine(...ring(.78 + i * .055, 140), '#B49CFF', 0); l.position.y = .3 + i * .3; l.renderOrder = 22; aura.add(l); }
  g.add(base, aura);
  let lvl = 7;
  g.userData = { u, sets, load: () => got ??= import('./avatars.js').then(m => { fill(m.AVATARS); return g; }), show: key => { want = key; for (const k in sets) sets[k].visible = k === key; }, level: n => { lvl = n; },
    tick: (t, cam) => { u.cam.value.copy(cam).sub(g.position).applyAxisAngle(V(0, 1, 0), -g.rotation.y); g.visible = u.k.value > .01; base.children.forEach((l, i) => { l.material.uniforms.base.value = u.k.value * [1.6, .9, 1, .7][i]; l.rotation.y = t * (.2 - .1 * i); });
      aura.children.forEach((l, i) => { l.material.uniforms.base.value = u.k.value * Math.max(0, Math.min(1, lvl / 4 - i)) * .7; l.rotation.set(.1 * Math.sin(t * .4 + i), t * (.3 + i * .05), .1 * Math.cos(t * .5 + i)); }); } };
  return g;
}

// Искра жителя: золотая точка с хвостом
export function buildSpark() {
  const n = 46, p = new Float32Array(n * 3), geo = new T.BufferGeometry(), i = new Float32Array(n).map((_, k) => k / n);
  geo.setAttribute('position', new T.BufferAttribute(p, 3)); geo.setAttribute('i', new T.BufferAttribute(i, 1));
  const u = { t: U.t, px: U.px, k: { value: 0 } };
  const m = new T.Points(geo, new T.ShaderMaterial({ uniforms: u, ...additive, fragmentShader: pointFrag, vertexShader: `attribute float i;uniform float t,k;varying vec3 vC;varying float vA;${sizeGL}void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(mix(.34,.07,sqrt(i))*3.3,-m.z,f);vC=mix(vec3(1.,.50,.10),vec3(.80,.34,.06),i);vA=f*k*(1.-i)*(i<.01?1.25:.55);}` }));
  m.frustumCulled = false; m.renderOrder = 9;
  m.userData = { u, head: V(0, -3, 0), step: q => { m.userData.head.copy(q); p.copyWithin(3, 0, (n - 1) * 3); p.set(q.toArray(), 0); geo.attributes.position.needsUpdate = true; } };
  return m;
}

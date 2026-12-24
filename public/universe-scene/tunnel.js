// Тоннель времени: космическая пыльца, кольца времени и два живых графика из настоящих объёмных свечей.
import * as T from 'three';
import { U, rnd, pointFrag, additive, noise3D } from './crystal.js';
import { buildCandles, candleDust, trend } from './candles.js';

const L = 30, C = c => new T.Color(c), star = C('#EDE6FF'), lav = C('#A38AE6'), vio = C('#6E47D6'), deep = C('#3A1F96'), amber = C('#E09A3C'), pearl = C('#FFE3B0');
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * .87;
// общее для точек и линий: место в тоннеле, плавный изгиб, туман
const place = `uniform float d,sp,turn;
  vec3 bend(vec3 p,float z){vec2 b=vec2(sin(z*.35+t*.5),cos(z*.29+t*.4))*.045*min(z,6.)*.35;return vec3(p.xy-b*z*2.38,-z);}
  vec2 spin(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
  float fog(float z){return exp(-z*.13)*smoothstep(${L}.,${L * .72},z)*smoothstep(.12,.75,z);}`;

// свет складывается, но прозрачность картинки не трогает: ею управляют только свечи
const light = { ...additive, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor };

export function buildTunnel(lite, tall) {
  const P = [], c = new T.Color(), k = lite ? .42 : 1;
  // q: 0 — пыльца, 1…1.5 — пыльца свечи (внутри числа сдвиг вдоль тоннеля), 2 — кольцо времени
  const put = (x, y, z, s, col, b, q) => P.push(x, y, z, col.r * b, col.g * b, col.b * b, s, rnd(), q);
  // пыльца течёт прядями: каждая прядь — своя спираль
  const arms = Array.from({ length: 11 }, () => [rnd() * 6.283, (rnd() < .5 ? -1 : 1) * (1 + Math.floor(rnd() * 2)), .95 + rnd() * .9, .10 + rnd() * .22, rnd()]);
  for (let i = 0; i < 130000 * k; i++) {
    const z = rnd() * L, free = rnd() < .26, m = arms[Math.floor(rnd() * arms.length)], w = z / L * 6.283;
    const a = free ? rnd() * 6.283 : m[0] + w * m[1] + Math.sin(w * 3 + m[4] * 9) * .25 + gauss() * m[3], r = free ? .55 + Math.pow(rnd(), .7) * 2.6 : m[2] + Math.sin(w * 2 + m[4] * 6) * .18 + gauss() * m[3] * .9, e = rnd();
    c.copy(e < .45 ? vio : e < .8 ? lav : star).lerp(deep, free ? .35 : 0);
    put(Math.cos(a) * r, Math.sin(a) * r, z, e > .995 ? .012 : e > .93 ? .0062 : .0036, c, e > .995 ? .9 : .95, 0);
  }
  // график слева и справа, как стены коридора: тренд вверх, вниз и снова вверх
  const X = tall ? .60 : 1.0, bars = [];
  for (const side of [-1, 1]) {
    const N = 54, step = L / N, W = trend(N, 3, .13), y = q => W[(q + (side > 0 ? 9 : 0)) % N] * .95;
    for (let i = 0; i < N; i++) {
      const o = y(i), e = y(i + 1), lo = Math.min(o, e) - .012, hi = Math.max(o, e) + .012;
      bars.push({ c: [side * X, 0, (i + .5) * step], a: side * Math.PI / 2, w: .20, d: .20, lo, hi, L: lo - .06 - rnd() * .24, T: hi + .06 + rnd() * .24 });
      const b = bars.at(-1); candleDust(lite ? 340 : 1050, b, (u, v, h, edge) => { c.copy(amber).lerp(pearl, edge); put(side * X + v, h, b.c[2], edge > .6 ? .0040 : .0036, c, .42 + .62 * edge, 1.25 + u); });
    }
  }
  // кольца времени: 60 делений, каждое двенадцатое длиннее
  for (let j = 0; j < 6; j++) for (let i = 0; i < 1500 * (lite ? .55 : 1); i++) {
    const tick = rnd() < .5, n = Math.floor(rnd() * 60), a = tick ? n / 60 * 6.283 + gauss() * .003 : rnd() * 6.283, r = tick ? 1.42 + rnd() * (n % 5 ? .06 : .15) : 1.40 + gauss() * .008;
    put(Math.cos(a) * r, Math.sin(a) * r, (j + .5) * L / 6, .0052, tick ? star : lav, .5, 2);
  }
  const n = P.length / 9, g = new T.BufferGeometry(), buf = new T.InterleavedBuffer(new Float32Array(P), 9);
  g.setAttribute('position', new T.InterleavedBufferAttribute(buf, 3, 0)); g.setAttribute('c', new T.InterleavedBufferAttribute(buf, 3, 3)); g.setAttribute('s', new T.InterleavedBufferAttribute(buf, 3, 6));
  const u = { t: U.t, d: { value: 0 }, sp: { value: 0 }, turn: { value: 0 }, px: { value: 1 } };
  const dots = new T.Points(g, new T.ShaderMaterial({ uniforms: u, ...light, fragmentShader: pointFrag,
    vertexShader: `attribute vec3 c,s;uniform float px;varying vec3 vC;varying float vA;uniform float t;${place}
      void main(){float z=mod(position.z-d,${L}.);vec3 p=position;
        if(s.z<.5){p.xy=spin(p.xy,turn*4.)+.03*vec2(sin(t*.7+s.y*60.),cos(t*.6+s.y*90.));}
        else if(s.z<1.6){ // свеча собрана из пыльцы; рядом с тобой она рассыпается и уносится мимо
          vec3 h=fract(sin(vec3(s.y*917.,s.y*531.+1.7,s.y*283.+4.1))*vec3(437.5,218.3,691.7))-.5;float g=smoothstep(17.,11.,z),dz=s.z-1.25,r=smoothstep(1.75,.35,z+h.x*.7);p.y*=g;
          vec3 c0=bend(p,z);r*=r;c0+=h*r*vec3(.75,.85,.5)+vec3(sign(p.x)*.10,.16,0.)*r+.05*r*vec3(sin(t*2.+s.y*40.),cos(t*1.7+s.y*70.),0.);c0.z-=dz;
          vec4 m=viewMatrix*vec4(c0,1.);gl_Position=projectionMatrix*m;float zz=max(z+dz,.05),q=s.x*2.7*px/zz,f=min(1.,q*q/5.);gl_PointSize=clamp(q,2.,16.);vC=c;
          vA=max(f,.16)*exp(-max(zz-2.,0.)*.10)*smoothstep(18.,13.,zz)*smoothstep(.12,.7,zz)*mix(.30,1.5,smoothstep(3.2,1.7,zz))*(1.-.45*r)*(.8+.2*sin(t*(1.+s.y*3.)+s.y*50.));return;}
        else p.xy=spin(p.xy,t*.12*(mod(floor(position.z/${(L / 6).toFixed(1)}),2.)*2.-1.));
        vec4 m=viewMatrix*vec4(bend(p,z),1.);gl_Position=projectionMatrix*m;float q=s.x*2.7*px/z,f=min(1.,q*q/5.);gl_PointSize=clamp(q,2.,20.);
        vC=c;vA=max(f,.10)*fog(z)*(1.-.7*smoothstep(12.,20.,z))*(.72+.28*sin(t*(.5+s.y*2.)+s.y*50.))*2.2;}` }));
  // скорость: редкие тонкие нити, а не сплошные полосы
  const Q = [], S2 = []; for (let i = 0; i < 900 * k; i++) { const a = rnd() * 6.283, r = .8 + rnd() * 2.2, z = rnd() * L, e = rnd(); for (const v of [0, 1]) { Q.push(Math.cos(a) * r, Math.sin(a) * r, z); S2.push(v, e); } }
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(Q, 3)); lg.setAttribute('q', new T.Float32BufferAttribute(S2, 2));
  const lines = new T.LineSegments(lg, new T.ShaderMaterial({ uniforms: u, ...light,
    vertexShader: `attribute vec2 q;uniform float t;varying float vA;${place}void main(){float z=mod(position.z-d,${L}.),z2=z+q.x*(.04+sp*(.35+.9*q.y));vec3 p=position;p.xy=spin(p.xy,turn*4.);gl_Position=projectionMatrix*viewMatrix*vec4(bend(p,z2),1.);vA=fog(z2)*smoothstep(11.,4.,z2)*(1.-q.x)*(.10+.35*q.y*q.y)*smoothstep(.1,.8,sp);}`,
    fragmentShader: 'varying float vA;void main(){gl_FragColor=vec4(vec3(.62,.48,1.)*vA,1.);}' }));
  // дымка: мягкие облака пыльцы, сквозь которые пролетаешь
  const Hz = [], Hc = []; for (let i = 0; i < (lite ? 36 : 90); i++) { const m = arms[i % arms.length], z = rnd() * L, w = z / L * 6.283, a = m[0] + w * m[1] + Math.sin(w * 3 + m[4] * 9) * .25, r = m[2] * (1.05 + rnd() * .5); Hz.push(Math.cos(a) * r, Math.sin(a) * r, z); Hc.push(rnd(), .5 + rnd() * .9); }
  const hg = new T.BufferGeometry(); hg.setAttribute('position', new T.Float32BufferAttribute(Hz, 3)); hg.setAttribute('q', new T.Float32BufferAttribute(Hc, 2));
  const haze = new T.Points(hg, new T.ShaderMaterial({ uniforms: { ...u, nt: { value: noise3D() } }, ...light, depthTest: false,
    vertexShader: `attribute vec2 q;uniform float t,px;varying float vA,vS;${place}void main(){float z=mod(position.z-d,${L}.);vec3 p=position;p.xy=spin(p.xy,turn*4.);gl_Position=projectionMatrix*viewMatrix*vec4(bend(p,z),1.);gl_PointSize=min(q.y*1.7*px/z,px*1.3);vA=exp(-z*.10)*smoothstep(${L}.,${(L * .7).toFixed(1)},z)*smoothstep(.7,2.4,z);vS=q.x;}`,
    fragmentShader: `precision highp float;uniform highp sampler3D nt;uniform float t;varying float vA,vS;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;if(r>1.)discard;float n=textureLod(nt,vec3(p*.10+vS,vS*3.+t*.01),0.).r*.6+textureLod(nt,vec3(p*.24+vS,vS*5.),0.).g*.4;
      float a=pow(1.-r*r,2.)*smoothstep(.34,.72,n)*vA;gl_FragColor=vec4(mix(vec3(.050,.016,.26),vec3(.15,.075,.42),n*n)*a*.62,1.);}` }));
  const bs = buildCandles(bars, { lite, bevel: .010, step: .09, melt: true, uniforms: { d: u.d }, eye: 'vec3(0.)',
    place: `uniform float t;${place}vec3 where(vec3 c,inout vec3 s,out float f){float z=mod(c.z-d,${L}.),g=smoothstep(17.,11.,z);s.y*=g;c.y*=g;f=exp(-max(z-2.,0.)*.10)*smoothstep(18.,13.,z);return bend(c,z);}` });
  bs.renderOrder = -1; haze.renderOrder = -2; dots.frustumCulled = lines.frustumCulled = haze.frustumCulled = false;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(2 * Math.atan(.5 / .42) * 180 / Math.PI, 1, .02, 60); scene.add(haze, bs, dots, lines);
  const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
  return { u, rt, count: n, render(renderer, w, h) {
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); u.px.value = h * .42;
    const was = renderer.getRenderTarget(); const a = renderer.getClearAlpha(); renderer.setClearAlpha(0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(was); renderer.setClearAlpha(a);
  } };
}

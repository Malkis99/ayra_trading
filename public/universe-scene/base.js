// Основание: каменный остров, на котором лежит галактика. Порода та же, что у AYRA, поэтому внутри неё идёт свет её корней.
// Вся Вселенная парит: по краю плывут осколки, снизу осыпается светлая пыль, далеко под островом стоит туман.
import * as T from 'three';
import { U, rnd, additive, pointFrag, sizeGL, noise3D } from './crystal.js';

const V = (x, y, z) => new T.Vector3(x, y, z), TOP = -5.75, NT = { value: noise3D() };
const wob = (a, k) => Math.sin(a * 3 + k) * .5 + Math.sin(a * 7 - k * 2.3) * .3 + Math.sin(a * 13 + k * 4.1) * .2;

// камень: грани, тёплый свет солнца, холодный свет тумана снизу и жилы, по которым течёт свет
const stone = (sun, o = {}) => new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: U.t, nt: NT, sun: { value: sun }, k: { value: 1 }, gem: { value: o.gem ? 1 : 0 } },
  vertexShader: `varying vec3 w,o;varying float h;${o.inst ? 'attribute vec4 q;uniform float t;' : ''}void main(){vec4 p=vec4(position,1.);h=${o.inst ? 'position.y' : '0.'};
    ${o.inst ? 'p=instanceMatrix*p;' : ''}${o.drift ? `{vec3 c=instanceMatrix[3].xyz;float a=t*q.x,s=sin(a),g=cos(a);vec3 e=p.xyz-c;e=vec3(e.x*g-e.z*s,e.y,e.x*s+e.z*g);e.yz=mat2(g,-s,s,g)*e.yz;p.xyz=c+e+vec3(0.,q.y*sin(t*q.z+q.w),0.);}` : ''}
    o=p.xyz;w=(modelMatrix*p).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
  fragmentShader: `precision highp float;varying vec3 w,o;varying float h;uniform vec3 sun;uniform float t,k,gem;uniform highp sampler3D nt;
    #define TX(p) textureLod(nt,p,0.)
    void main(){vec3 V=normalize(cameraPosition-w),N=normalize(cross(dFdx(w),dFdy(w)));if(dot(N,V)<0.)N=-N;float D=length(cameraPosition-w);
      vec3 n1=TX(o*.045).rgb,n2=TX(o*.12+n1*.04).rgb,n3=TX(o*.37).rgb;float g=n1.r*.42+n2.r*.36+n3.r*.22;
      vec3 c=mix(vec3(.007,.006,.012),vec3(.040,.031,.056),smoothstep(.28,.76,g));c*=mix(1.,1.5,gem);
      float key=max(dot(N,sun),0.),sky=.5+.5*N.y,under=max(-N.y,0.),fr=pow(1.-max(dot(N,V),0.),3.);
      float rr=length(o.xz),dp=-o.y+${TOP.toFixed(2)},flat_=smoothstep(.86,.99,N.y)*(1.-gem)*step(dp,1.0);vec3 L=c*(vec3(.40,.38,.58)*sky*mix(1.3,.34,flat_)+vec3(1.,.68,.56)*key*mix(5.2,.9,flat_)+vec3(.24,.26,.80)*under*1.5)+vec3(.36,.28,.72)*fr*(.060+.10*gem)*(1.-.93*flat_)+vec3(1.,.62,.52)*fr*key*.16*(1.-flat_);
      // жилы: ярче у сердца острова, свет медленно течёт вниз
      float v1=pow(1.-abs(2.*TX(vec3(o.x,o.y*.42,o.z)*.030+n2*.022).g-1.),26.),v2=pow(1.-abs(2.*TX(vec3(o.x,o.y*.5,o.z)*.062+n3*.012+4.).b-1.),34.);
      float run=.45+.75*pow(TX(vec3(o.x*.02,(o.y+t*.9)*.035,o.z*.02)).r,2.)*2.,heart=exp(-rr*.075)*(.35+.65*exp(-abs(dp-5.)*.09));
      vec3 vein=mix(vec3(.50,.30,1.),vec3(1.,.70,.60),clamp(heart*1.25,0.,1.));L+=vein*(v1*1.7+v2*.6)*run*(.07+1.25*heart)*(1.-gem)*(1.-.94*flat_);
      // кристаллы светятся изнутри, к острию ярче
      L+=gem*mix(vec3(.13,.05,.42),vec3(.62,.44,1.),pow(clamp(h,0.,1.),2.))*(.10+.55*pow(clamp(h,0.,1.),2.5)+.5*fr)*(.8+.2*sin(t*.6+o.x));
      float fog=1.-exp(-max(D-40.,0.)*.010);L=mix(L,vec3(.012,.009,.030),fog*.75);gl_FragColor=vec4(L*k,1.);}` });

export function buildBase(lite, tall, sun) {
  const G = new T.Group(), rx = tall ? 15.5 : 25, rz = tall ? 26 : 25, edge = a => 1 + .035 * wob(a, 1.3) + .02 * Math.sin(a * 23 + 2);
  G.userData = { rx, rz };
  // профиль острова: [доля радиуса, глубина]
  const P = [[0, 0], [.25, 0], [.5, 0], [.75, 0], [.93, 0], [1, -.15], [1.025, -.8], [.985, -1.9], [.92, -3.0], [.83, -4.3], [.735, -5.9], [.63, -7.7], [.53, -9.8], [.43, -12.0], [.335, -14.6], [.25, -17.2], [.17, -20.2], [.095, -23.4], [.035, -26.6], [0, -29]];
  const A = lite ? 72 : 120, pos = [], pt = (i, j) => { const a = (j % A) / A * 6.28318, [f, y] = P[i], s = i / (P.length - 1), jag = i > 5 && i < P.length - 1 ? .10 * wob(a * 1.0 + i * .35, i * 1.9) + .055 * Math.sin(a * 17 + i * 2.7) : 0, r = f * edge(a) * (1 + jag); return V(Math.cos(a) * r * rx, TOP + y * (1 + (i > 6 ? .10 * wob(a, i * .8 + 4) : 0)), Math.sin(a) * r * rz); };
  for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < A; j++) { const a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j), d = pt(i + 1, j + 1); for (const q of (i + j) % 2 ? [a, b, c, b, d, c] : [a, d, c, a, b, d]) pos.push(q.x, q.y, q.z); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); const isle = new T.Mesh(g, stone(sun)); isle.frustumCulled = false; G.add(isle);

  // кристаллы: свисают снизу и кое-где растут по краю
  const oct = new T.LatheGeometry([[.0001, 0], [.16, .02], [.20, .30], [.14, .78], [.0001, 1]].map(q => new T.Vector2(...q)), 6).toNonIndexed(), M = lite ? 90 : 170, ob = new T.Object3D();
  const gems = new T.InstancedMesh(oct, stone(sun, { gem: 1, inst: 1 }), M); oct.setAttribute('q', new T.InstancedBufferAttribute(new Float32Array(M * 4), 4));
  for (let i = 0; i < M; i++) {
    const rim = i < M * .30, a = rnd() * 6.28318, k = rim ? 5 + rnd() * 1.6 : 7 + Math.pow(rnd(), .8) * 11, i0 = Math.floor(k), f = k - i0, j = a / 6.28318 * A, p = pt(i0, Math.round(j) % A).lerp(pt(i0 + 1, Math.round(j) % A), f), out = V(p.x, 0, p.z).normalize();
    const dir = rim ? out.clone().multiplyScalar(.5 + rnd() * .7).add(V((rnd() - .5) * .6, .55 + rnd() * .8, (rnd() - .5) * .6)).normalize() : out.clone().multiplyScalar(.10 + rnd() * .38).add(V((rnd() - .5) * .25, -1, (rnd() - .5) * .25)).normalize();
    const h = rim ? .6 + Math.pow(rnd(), 2) * 1.9 : 1.6 + Math.pow(rnd(), 1.8) * (k > 13 ? 6.5 : 4.2); ob.position.copy(p).addScaledVector(dir, -h * .16); ob.quaternion.setFromUnitVectors(V(0, 1, 0), dir); ob.scale.set(h * (rim ? 1 : .72), h, h * (rim ? 1 : .72)); ob.updateMatrix(); gems.setMatrixAt(i, ob.matrix);
  }
  gems.frustumCulled = false; G.add(gems);

  // осколки вокруг края и под островом
  const roc = new T.IcosahedronGeometry(1, 1), rp = roc.attributes.position; for (let i = 0; i < rp.count; i++) { const h = Math.sin(rp.getX(i) * 12.3 + rp.getY(i) * 7.7 + rp.getZ(i) * 9.1) * .5 + .5; rp.setXYZ(i, rp.getX(i) * (.72 + .36 * h), rp.getY(i) * (.60 + .42 * h), rp.getZ(i) * (.72 + .32 * h)); }
  const R = lite ? 46 : 90, q = new Float32Array(R * 4), rocks = new T.InstancedMesh(roc, stone(sun, { inst: 1, drift: 1 }), R);
  for (let i = 0; i < R; i++) { const a = rnd() * 6.28318, r = 1.05 + Math.pow(rnd(), 1.7) * .42, y = TOP + 1.0 - Math.pow(rnd(), 1.4) * 13, s = .10 + Math.pow(rnd(), 3.2) * 1.05, d = y < TOP - 3 ? (r - (TOP - 3 - y) * .035) : r; ob.position.set(Math.cos(a) * d * rx, y, Math.sin(a) * d * rz); ob.quaternion.setFromEuler(new T.Euler(rnd() * 6, rnd() * 6, rnd() * 6)); ob.scale.setScalar(s); ob.updateMatrix(); rocks.setMatrixAt(i, ob.matrix); q.set([(rnd() - .5) * .16, .12 + rnd() * .30, .22 + rnd() * .35, rnd() * 6.28], i * 4); }
  roc.setAttribute('q', new T.InstancedBufferAttribute(q, 4)); rocks.frustumCulled = false; G.add(rocks);

  // светлая пыль: осыпается с краёв и из-под острова
  const N = lite ? 2600 : 6500, dp = [], ds = [], hue = [[1, .80, .74], [.78, .72, 1], [1, .95, .92]], dc = [];
  for (let i = 0; i < N; i++) { const a = rnd() * 6.28318, rim = rnd() < .62, r = rim ? .96 + rnd() * .10 : Math.sqrt(rnd()) * .8, y0 = rim ? TOP + .6 : TOP - 2 - (1 - r) * 22; dp.push(Math.cos(a) * r * rx, y0, Math.sin(a) * r * rz); ds.push(rnd() > .97 ? .085 : .030, rnd(), 8 + rnd() * 12); dc.push(...hue[Math.floor(rnd() * 3)]); }
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.Float32BufferAttribute(dp, 3)); dg.setAttribute('s', new T.Float32BufferAttribute(ds, 3)); dg.setAttribute('c', new T.Float32BufferAttribute(dc, 3));
  const fall = new T.Points(dg, new T.ShaderMaterial({ uniforms: { t: U.t, px: U.px }, ...additive, fragmentShader: pointFrag, vertexShader: `attribute vec3 s,c;uniform float t;varying vec3 vC;varying float vA;${sizeGL}
    void main(){float f=fract(s.y*7.3+t*(.012+.014*s.y));vec3 p=position;p.y-=f*f*s.z+f*.6;p.xz*=1.+.10*f*sin(s.y*40.);p.x+=.35*sin(t*.21+s.y*50.)*f;p.z+=.35*cos(t*.17+s.y*37.)*f;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float g;gl_PointSize=psize(s.x,-m.z,g);gl_PointSize=min(gl_PointSize,5.*px/1200.);
      vC=c;vA=g*.85*smoothstep(0.,.05,f)*pow(1.-f,1.4);}` })); fall.frustumCulled = false; G.add(fall);

  // туман далеко внизу и мягкий свет под островом
  const mist = new T.Mesh(new T.RingGeometry(1, 620, 64, 4), new T.ShaderMaterial({ uniforms: { t: U.t, nt: NT, sun: { value: sun } }, ...additive, side: T.DoubleSide,
    vertexShader: 'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
    fragmentShader: `precision highp float;varying vec3 w;uniform float t;uniform vec3 sun;uniform highp sampler3D nt;
      void main(){vec3 v=cameraPosition-w;float D=length(v),gr=abs(v.y)/D;vec2 p=w.xz;vec3 a=textureLod(nt,vec3(p*.00062+t*.00022,.2),0.).rgb,b=textureLod(nt,vec3(p*.0019+a.xy*.05-t*.0003,.5),0.).rgb,c=textureLod(nt,vec3(p*.0058+b.xy*.06,.8),0.).rgb;
        float n=a.r*.45+b.r*.35+c.r*.20,f=smoothstep(.36,.74,n),rl=pow(clamp(1.-abs(2.*(b.g*.6+c.g*.4)-1.),0.,1.),4.);vec3 r=-v/D;r.y=-r.y;float gl=max(dot(r,sun),0.);
        vec3 L=mix(vec3(.016,.014,.044),vec3(.062,.046,.125),f)*(f*.85+.10)+vec3(.12,.085,.19)*rl*f*.30+vec3(1.,.58,.50)*(pow(gl,30.)*.20+pow(gl,6.)*.045)*(f+.15);
        L*=smoothstep(.02,.20,gr)*exp(-max(D-120.,0.)*.0042)*(.35+.65*smoothstep(8.,70.,length(p)));gl_FragColor=vec4(L*.62,1.);}` }));
  mist.rotation.x = -Math.PI / 2; mist.position.y = -62; mist.frustumCulled = false; mist.renderOrder = -8.5; G.add(mist);
  const glow = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { t: U.t }, ...additive, vertexShader: `varying vec2 v;void main(){v=position.xy;vec4 m=viewMatrix*vec4(0.,${(TOP - 19).toFixed(1)},0.,1.);m.xy+=v*vec2(34.,30.);gl_Position=projectionMatrix*m;}`,
    fragmentShader: 'varying vec2 v;uniform float t;void main(){float d=length(v);gl_FragColor=vec4(mix(vec3(.30,.20,.85),vec3(1.,.55,.50),exp(-d*5.))*(exp(-d*d*7.)*.055+exp(-d*d*40.)*.030)*(.9+.1*sin(t*.4))*smoothstep(1.,.6,d),1.);}' })); glow.frustumCulled = false; glow.renderOrder = -6; G.add(glow);
  return G;
}

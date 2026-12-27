// Озеро в сердце города: прозрачная вода, под ней настоящее дно, кристаллы и огоньки. AYRA парит над водой, под ней лотос.
// Здесь же общие материалы: камень и кристаллы, вода водопадов, камни-странники.
import * as T from 'three';
import { U, H, rnd, additive, pointFrag, sizeGL, noise3D } from './crystal.js';
import { skyGL } from './sky.js';

export const NT = { value: noise3D() }, EYE = { value: new T.Vector3(0, 0, 60) }; // EYE: где стоит зритель
const V = (x, y, z) => new T.Vector3(x, y, z), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const TOP = -5.9, WATER = TOP + .12, LAKE = 19.5;
export const wob = (a, k) => Math.sin(a * 3 + k) * .5 + Math.sin(a * 7 - k * 2.3) * .3 + Math.sin(a * 13 + k * 4.1) * .2;
export const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
export const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
function height(x, z) { // дно: чаша с уступами
  const n = vn(x * .16, z * .16) - .5, q = 1 - Math.hypot(x, z) / LAKE, m = vn(x * .23 + 9, z * .23) - .5, st = q * 7.5 + n * 1.6;
  return Math.min(-.45, -.75 - 8.2 * sm(-.02, .74, q) + (Math.floor(st) + sm(.25, .95, st - Math.floor(st)) - st) * 1.15 * sm(.03, .2, q) + (n * 2.6 + m * 1.5) * sm(.02, .3, q));
}

export const stone = (sun, o = {}) => new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: U.t, beat: U.beat, nt: NT, sun: { value: sun }, k: { value: 1 }, eye: EYE, fg: { value: o.fog ?? .0085 }, gem: { value: o.gem ? 1 : 0 } },
  vertexShader: `varying vec3 w,o;varying float h,wt;${o.drift ? 'uniform vec3 eye;float clear(vec3 c){vec3 d=-eye;float s=clamp(dot(c-eye,d)/dot(d,d),0.,1.);return smoothstep(7.,15.,length(c-eye-d*s));}' : ''}${o.inst ? 'attribute vec4 q;uniform float t;' : 'attribute float bed;'}void main(){wt=${o.drift ? '0.' : o.inst ? 'q.x' : 'bed'};vec4 p=vec4(position,1.);h=${o.inst ? 'position.y' : '0.'};
    ${o.inst ? 'p=instanceMatrix*p;' : ''}${o.drift ? `{vec3 c=instanceMatrix[3].xyz;${o.orb ? '{float z=t*.0045*(1.+.6*sin(q.w*3.)),s=sin(z),g=cos(z);vec3 d=c;c=vec3(d.x*g-d.z*s,d.y,d.x*s+d.z*g);p.xyz+=c-d;}' : ''}float a=t*q.x,s=sin(a),g=cos(a);vec3 e=p.xyz-c;e=vec3(e.x*g-e.z*s,e.y,e.x*s+e.z*g);e.yz=mat2(g,-s,s,g)*e.yz;e*=clear(c);p.xyz=c+e+vec3(0.,q.y*sin(t*q.z+q.w),0.);}` : ''}
    o=p.xyz;w=(modelMatrix*p).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
  fragmentShader: `precision highp float;varying vec3 w,o;varying float h,wt;uniform vec3 sun;uniform float t,k,gem,beat,fg;uniform highp sampler3D nt;
    #define TX(p) textureLod(nt,p,0.)
    void main(){vec3 V=normalize(cameraPosition-w),N=normalize(cross(dFdx(w),dFdy(w)));if(dot(N,V)<0.)N=-N;float D=length(cameraPosition-w);
      vec3 n1=TX(o*.045).rgb,n2=TX(o*.12+n1*.04).rgb,n3=TX(o*.37).rgb;float g=n1.r*.42+n2.r*.36+n3.r*.22;bool wet=wt>.5&&o.y<${WATER.toFixed(2)};
      {float b=(n2.r*1.2+n3.r*.55/(1.+D*.03))*(1.-gem)*(wt>.5?1.1:.85)/(1.+D*.055);vec3 px=dFdx(w),py=dFdy(w),r1=cross(py,N),r2=cross(N,px);float d=dot(px,r1);vec3 gr=sign(d)*(dFdx(b)*r1+dFdy(b)*r2);N=normalize(abs(d)*N-gr);}
      vec3 c=mix(vec3(.0038,.0052,.0078),vec3(.024,.031,.043),smoothstep(.34,.78,g));vec3 gc=wt>.5?vec3(.008,.030,.058):wt>.2?vec3(.022,.012,.062):vec3(.022,.032,.048);c=mix(c,gc,gem);
      float key=max(dot(N,sun),0.),sky=.5+.5*N.y,under=max(-N.y,0.),fr=pow(1.-max(dot(N,V),0.),3.),rr=length(o.xz),dp=-o.y+${TOP.toFixed(2)},top=smoothstep(.45,.95,N.y)*(1.-gem)*step(dp,2.);
      vec3 L=c*(vec3(.40,.47,.54)*sky*mix(1.3,.80,top)+vec3(1.,.88,.80)*key*mix(5.2,3.6,top)+vec3(.50,.54,.62)*under*1.5)+mix(vec3(.26,.32,.40),vec3(.36,.28,.72),gem*step(.2,wt)*step(wt,.5))*fr*(.040+.12*gem)*(1.-.92*top)+vec3(1.,.62,.52)*fr*key*.14*(1.-top);
      // свет озера ложится на берег, на вершинах тонкий иней звёздной пыли
      L+=c*vec3(.55,.90,1.)*exp(-max(rr-23.,0.)*.13)*.9*(1.-gem*.5);L+=vec3(.70,.76,.80)*smoothstep(4.,14.,-dp)*smoothstep(.30,.75,N.y)*(1.-gem)*step(dp,0.)*(.012+.085*smoothstep(.46,.74,n2.b)*(.4+key));
      // жилы: ярче у сердца острова, свет медленно течёт вниз
      float v1=pow(1.-abs(2.*TX(vec3(o.x,o.y*.42,o.z)*.030+n2*.022).g-1.),26.),v2=pow(1.-abs(2.*TX(vec3(o.x,o.y*.5,o.z)*.062+n3*.012+4.).b-1.),34.);
      float run=.45+.75*pow(TX(vec3(o.x*.02,(o.y+t*.9)*.035,o.z*.02)).r,2.)*2.,heart=exp(-rr*.040)*(.35+.65*exp(-abs(dp-5.)*.07));
      vec3 vein=mix(vec3(.46,.62,.74),vec3(1.,.78,.58),clamp(heart*1.35,0.,1.));L+=vein*(v1*1.7+v2*.6)*run*.16*(.07+1.25*heart)*(1.-gem)*(1.-.90*top);
      vec3 g0=wt>.5?vec3(.01,.09,.22):wt>.2?vec3(.10,.035,.40):vec3(.06,.10,.18),g1=wt>.5?vec3(.22,.62,.88):wt>.2?vec3(.50,.34,1.):vec3(.52,.70,.92);L+=gem*mix(g0,g1,pow(clamp(h,0.,1.),2.))*(.045+.34*pow(clamp(h,0.,1.),3.5)+.42*fr)*(.8+.2*sin(t*.6+o.x));
      if(wet){ // под водой: чем глубже, тем синее; по дну бегут блики, в глубине светится сердце озера
        float H=${WATER.toFixed(2)}-o.y,len=min(D,H/max(V.y,.16)),lit=max(N.y*.75+.25,0.);vec2 cp=o.xz+sun.xz/max(sun.y,.35)*H*.6;
        float c1=1.-abs(2.*TX(vec3(cp*.062+n1.rg*.05,t*.026)).r-1.),c2=1.-abs(2.*TX(vec3(cp.yx*.088+.37,t*.034+.5)).g-1.),ca=pow(c1*c2,7.)*1.5+pow(c1,16.)*.14;
        vec3 bed=mix(vec3(.006,.013,.022),vec3(.040,.074,.098),smoothstep(.34,.74,g))*mix(1.,.6,gem);
        L=mix(L,bed*(lit*1.25+.20)*(.42+.58*exp(-H*.16)),(1.-gem)*.88)+L*gem*(1.6+3.2*pow(clamp(h,0.,1.),2.));
        L+=(bed*3.2+.03)*ca*vec3(.55,.86,1.)*lit*exp(-H*.17)*(1.-gem*.6);
        float hr=exp(-rr*rr*.012);L+=vein*(v1*1.1+v2*.18)*run*(.05+1.1*exp(-rr*.10))*(1.-gem)+bed*vec3(.95,.85,1.)*hr*(4.6+1.4*beat);
        vec3 ab=exp(-len*vec3(.120,.062,.036));float mid=length(o.xz+V.xz*len*.5);
        L=L*ab+vec3(.003,.012,.027)*(1.-ab.g)+mix(vec3(.02,.09,.19),vec3(.16,.27,.52),exp(-mid*.13))*exp(-mid*.12)*(1.-exp(-len*.05))*(.36+.10*beat);
        L+=vec3(.10,.22,.32)*exp(-H*1.3)*.20*(1.-gem);}
      float fog=1.-exp(-max(D-45.,0.)*fg);L=mix(L,vec3(.0085,.0090,.0170)+vec3(.050,.034,.030)*pow(max(dot(-V,sun),0.),4.),fog*.80);gl_FragColor=vec4(L*k,1.);}` });


// кристаллы: [где, куда растёт, высота, толщина, сорт]. Сорт: 0 дымчатый кварц, .35 живой фиолет AYRA, 1 под водой
const ob = new T.Object3D(), up = V(0, 1, 0);
export function crystals(list, sun, fog) {
  const oct = new T.LatheGeometry([[.0001, 0], [.16, .02], [.20, .30], [.14, .78], [.0001, 1]].map(q => new T.Vector2(...q)), 6).toNonIndexed(), q = new Float32Array(list.length * 4), m = new T.InstancedMesh(oct, stone(sun, { gem: 1, inst: 1, fog }), list.length);
  list.forEach(([p, d, h, wd = .8, kind = 0], i) => { ob.position.copy(p).addScaledVector(d, -h * .14); ob.quaternion.setFromUnitVectors(up, d); ob.scale.set(h * wd, h, h * wd); ob.updateMatrix(); m.setMatrixAt(i, ob.matrix); q[i * 4] = kind; });
  oct.setAttribute('q', new T.InstancedBufferAttribute(q, 4)); m.frustumCulled = false; return m;
}

// камни-странники: медленно плывут и поворачиваются. at(i) даёт место и размер
export function boulders(n, at, sun, o = {}) {
  const roc = new T.IcosahedronGeometry(1, 2), rp = roc.attributes.position; for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), h = .5 + .5 * Math.sin(x * 4.3 + y * 3.7 + z * 5.1) * .6 + .2 * Math.sin(x * 12.3 + y * 7.7 + z * 9.1); rp.setXYZ(i, x * (.72 + .36 * h) * 1.25, y * (.60 + .42 * h), z * (.72 + .32 * h)); }
  const q = new Float32Array(n * 4), m = new T.InstancedMesh(roc, stone(sun, { inst: 1, drift: 1, orb: o.orb, fog: o.fog }), n);
  for (let i = 0; i < n; i++) { const [x, y, z, s] = at(i); ob.position.set(x, y, z); ob.quaternion.setFromEuler(new T.Euler(rnd() * 6, rnd() * 6, rnd() * 6)); ob.scale.set(s, s * (.8 + rnd() * .4), s); ob.updateMatrix(); m.setMatrixAt(i, ob.matrix); q.set([(rnd() - .5) * .14, .15 + rnd() * .40, .2 + rnd() * .3, rnd() * 6.28], i * 4); }
  roc.setAttribute('q', new T.InstancedBufferAttribute(q, 4)); m.frustumCulled = false; return m;
}

// водопады: [угол, радиус края, ширина, верх, длина]; вместе с водой летит светлая пыль
export function falls(list, lite, pts, k = 1) {
  const G = new T.Group(), fp = [], fs = [], K = lite ? 16 : 28;
  list.forEach(([a, r, wd, y0, len], n) => { const at = (u, v) => { const b = a + (u - .5) * wd * (1 + v * .45) / r, q = r + Math.sqrt(v) * len * .075; return V(Math.cos(b) * q, y0 - (v * v * .35 + v * .65) * len, Math.sin(b) * q); }; for (let i = 0; i < K; i++) for (let j = 0; j < 4; j++) for (const [m, w] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) { const u = (j + m) / 4, v = i + w, p = at(u, v / K); fp.push(p.x, p.y, p.z); fs.push(u, v / K, n * 1.37); } });
  const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(fp, 3)); fg.setAttribute('s', new T.Float32BufferAttribute(fs, 3));
  const m = new T.Mesh(fg, new T.ShaderMaterial({ uniforms: { t: U.t, nt: NT }, ...additive, side: T.DoubleSide, vertexShader: 'attribute vec3 s;varying vec3 v;void main(){v=s;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `precision highp float;varying vec3 v;uniform float t;uniform highp sampler3D nt;void main(){float y=v.y*3.2-t*.34*(1.+.3*v.y);float a=textureLod(nt,vec3(v.x*.32+v.z,y*.10,v.z),0.).r,b=textureLod(nt,vec3(v.x*.85+v.z+a*.06,y*.22,v.z*2.),0.).g,c=textureLod(nt,vec3(v.x*2.1+v.z,y*.5,v.z*3.),0.).b;
      float e=pow(max(4.*v.x*(1.-v.x),0.),1.5),s=pow(a*.35+b*.4+c*.25,2.4)*3.1,I=e*s*(.95*pow(1.-v.y,1.5)+.05)*smoothstep(1.,.8,v.y);gl_FragColor=vec4(mix(vec3(.84,.96,1.),mix(vec3(.60,.80,.94),vec3(1.,.74,.62),v.y),smoothstep(0.,.30,v.y))*I*.60,1.);}` })); m.material.fragmentShader = m.material.fragmentShader.replace('I*.60', `I*${(.60 * k).toFixed(2)}`); m.frustumCulled = false; G.add(m);
  const dp = [], ds = [], hue = [[1, .84, .74], [.74, .90, 1], [1, .95, .90]], dc = [];
  for (let i = 0; i < pts; i++) { const [a0, r, wd, y0, len] = list[i % list.length], a = a0 + (rnd() - .5) * wd / r; dp.push(Math.cos(a) * r, y0, Math.sin(a) * r); ds.push(rnd() > .97 ? .13 : .046, rnd(), len * .94); dc.push(...hue[Math.floor(rnd() * 3)]); }
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.Float32BufferAttribute(dp, 3)); dg.setAttribute('s', new T.Float32BufferAttribute(ds, 3)); dg.setAttribute('c', new T.Float32BufferAttribute(dc, 3));
  const dust = new T.Points(dg, new T.ShaderMaterial({ uniforms: { t: U.t, px: U.px }, ...additive, fragmentShader: pointFrag, vertexShader: `attribute vec3 s,c;uniform float t;varying vec3 vC;varying float vA;${sizeGL}
    void main(){float f=fract(s.y*7.3+t*(.020+.020*s.y));vec3 p=position;vec2 o=normalize(vec2(p.x,p.z));p.y-=(f*f*.4+f*.6)*s.z;p.xz+=o*(sqrt(f)*3.+f*3.*(s.y-.3))+vec2(o.y,-o.x)*(sin(s.y*90.)*f*3.2+.5*sin(t*.3+s.y*50.)*f);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float g;gl_PointSize=psize(s.x,-m.z,g);gl_PointSize=min(gl_PointSize,5.*px/1200.);
      vC=c;vA=g*.95*smoothstep(0.,.04,f)*pow(1.-f,1.2);}` })); dust.frustumCulled = false; G.add(dust); return G;
}

export function buildLake(lite, tall, sun, dome, worlds) {
  const G = new T.Group();
  // ---- дно
  const A = lite ? 84 : 132, Rn = lite ? 22 : 36, pos = [], P = (i, j) => { const a = (j % A) / A * 6.28318, r = i / Rn * LAKE, k = i && i < Rn ? 1 : 0, x = Math.cos(a) * r + (hash(i, j % A) - .5) * .8 * k, z = Math.sin(a) * r + (hash(j % A, i + 9) - .5) * .8 * k; return [x, TOP + height(x, z), z]; };
  for (let i = 0; i < Rn; i++) for (let j = 0; j < A; j++) { const a = P(i, j), b = P(i, j + 1), c = P(i + 1, j), d = P(i + 1, j + 1); for (const q of (i + j) % 2 ? [a, b, c, b, d, c] : [a, d, c, a, b, d]) pos.push(...q); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('bed', new T.BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1)); const bed = new T.Mesh(g, stone(sun)); bed.frustumCulled = false; G.add(bed);
  // ---- лотос под AYRA и подводный сад
  const L = [], lk = tall ? .70 : .92; for (const [n, r, tilt, h, sh] of [[7, .75, .34, 1.5, .2], [11, 1.45, .74, 2.0, 0], [16, 2.35, 1.10, 2.3, .3]]) for (let i = 0; i < n; i++) { const a = (i + sh) / n * 6.28318; L.push([V(Math.cos(a) * r * lk, WATER - .05, Math.sin(a) * r * lk), V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)), lk * h * (.92 + .16 * hash(i, n)), .74, .35]); }
  for (let c = 0, C = lite ? 34 : 64; c < C; c++) { const a0 = rnd() * 6.28318, r0 = 4.6 + Math.sqrt(rnd()) * 12.6, x = Math.cos(a0) * r0, z = Math.sin(a0) * r0, n = 3 + Math.floor(rnd() * 5), k = .55 + rnd() * .75; for (let i = 0; i < n; i++) { const a = rnd() * 6.28318, q = i ? .35 + rnd() * .8 : 0, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, y = height(X, Z), t = i ? .2 + rnd() * .6 : rnd() * .15; L.push([V(X, TOP + y, Z), V(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)), Math.min((i ? .7 + rnd() * .7 : 1.7) * k * 1.7, -y - .3), .55, 1]); } }
  G.add(crystals(L, sun));

  // ---- озеро-зеркало: отражает небо, солнце, AYRA и миры. Отражение считается формулой, второй раз сцену рисовать не нужно
  const uw = { ...dome, t: U.t, beat: U.beat, nt: NT, sun: { value: sun }, cs: { value: 1 }, wk: { value: 1 }, W: { value: worlds.map(w => new T.Vector4(w.v.x, w.v.y, w.v.z, 1.38)) }, sc: { value: 0 } };
  const lake = new T.Mesh(new T.CircleGeometry(LAKE + .4, 96), new T.ShaderMaterial({ uniforms: uw, transparent: true, depthWrite: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, vertexShader: 'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
    fragmentShader: `precision highp float;varying vec3 w;uniform float t,beat,cs,sc,wk;uniform vec3 sun;uniform vec4 W[${worlds.length}];uniform highp sampler3D nt;${skyGL}
      #define TX(p) textureLod(nt,p,0.)
            void main(){vec3 vd=w-cameraPosition;float D=length(vd);vd/=D;float r=length(w.xz),soft=1./(1.+D*.035);
        // лёгкая рябь и круги от каждого удара сердца AYRA
        vec2 n=(TX(vec3(w.xz*.050+t*.006,t*.020)).rg-.5)*.050+(TX(vec3(w.zx*.170-t*.010,t*.035)).rg-.5)*.040*soft+(TX(vec3(w.xz*.55,t*.05)).rg-.5)*.022*soft*soft;
        float ring=sin(r*2.3-t*2.1)*exp(-r*.17)*.045*smoothstep(1.,3.,r);n+=w.xz/max(r,.1)*ring;for(int i=0;i<${worlds.length};i++){vec2 d=w.xz-W[i].xz;float q=length(d);n+=d/max(q,.1)*sin(q*3.2-t*1.7+float(i))*exp(-q*.75)*.022*sc;}
        vec3 N=normalize(vec3(n.x,1.,n.y)),R=reflect(vd,N);R.y=abs(R.y)+.004;R=normalize(R);float F=.05+.95*pow(1.-max(dot(-vd,N),0.),3.6);
        vec3 S=skyAt(R);S=mix(S,vec3(.55,.85,1.20)*dot(S,vec3(.33)),.6);S+=vec3(1.,.82,.66)*(pow(max(dot(R,sun),0.),900.)*3.+pow(max(dot(R,sun),0.),60.)*.12)+vec3(.95,.52,.56)*pow(max(dot(R,sun),0.),9.)*.018;
        // планеты: свет, край и ореол
        for(int i=0;i<${worlds.length};i++){vec3 c=W[i].xyz-w;float rd=W[i].w*sc,tt=dot(c,R),q=length(c-R*tt)/max(rd,.01);if(tt>0.&&sc>.05){float disk=smoothstep(1.12,.78,q);vec3 k=mix(vec3(.10,.04,.34),vec3(.50,.34,1.),pow(clamp(q,0.,1.),2.4))*(.65+.5*TX(vec3((c-R*tt)*.12+float(i)*.3)).r);S=mix(S,k,disk*.46)+vec3(.30,.18,.85)*exp(-max(q-1.,0.)*3.2)*(1.-disk)*.22*sc;}}
        // сам камень: ромб с сияющей душой
        {vec3 c=vec3(0.,${(H + .9).toFixed(2)}*(cs-1.),0.)-w;vec2 h=normalize(c.xz+1e-4);float tt=dot(c.xz,h)/max(dot(R.xz,h),.02);vec3 p=R*tt-c;float u=dot(p.xz,vec2(-h.y,h.x))/(1.42*cs),y=p.y/(${H.toFixed(2)}*cs),d=abs(u)+abs(y);
          if(tt>0.&&tt<90.){float in_=smoothstep(1.03,.97,d);float fa=smoothstep(.06,.0,abs(abs(u)*1.7+abs(y)-.86))*.5+smoothstep(.05,.0,abs(u))*.18;vec3 k=mix(vec3(.12,.05,.62),vec3(.44,.28,1.),clamp(1.-d+.25*TX(vec3(u*.3,y*.5,t*.02)).r,0.,1.))+vec3(.75,.62,1.)*fa*.55+vec3(1.,.90,.96)*exp(-(u*u*22.+y*y*26.))*1.3;S=mix(S,k*wk,in_*.95)+vec3(.36,.22,1.)*exp(-max(d-1.,0.)*3.4)*(1.-in_)*.20*wk;}}
        vec3 L=S*F;
        // искры на ряби и тонкая светлая кромка у берега
        float gl=TX(vec3(w.xz*.62+t*.016,t*.05)).r*TX(vec3(w.zx*.83-t*.013,t*.06)).g;L+=vec3(.90,.86,1.)*smoothstep(.49,.64,gl)*soft*soft*(.05+1.5*pow(max(dot(R,sun),0.),8.)+.30*exp(-r*.16)*wk);
        float an=atan(w.z,w.x),sh=${LAKE.toFixed(1)},dk=sh+.2-r;if(dk<-1.1)discard;L+=vec3(.55,.80,.90)*(exp(-abs(dk-.2)*3.2)*.10+exp(-abs(dk-.9-.35*sin(t*.5+an*9.))*5.)*.045)*(.4+1.2*TX(vec3(w.xz*.4,t*.04)).b);
        F*=smoothstep(-.6,.5,dk);L*=smoothstep(-1.1,.2,dk);
        gl_FragColor=vec4(max(L,0.),clamp(F,0.,1.));}` }));
  lake.renderOrder = -3; lake.rotation.x = -Math.PI / 2; lake.position.y = WATER; lake.frustumCulled = false; G.add(lake);

  // ---- огоньки в глубине озера: плавают стайками, как жители под водой
  const M = lite ? 260 : 620, mp = [], ms = []; for (let i = 0; i < M; i++) { const sc = Math.floor(rnd() * 16), a = sc * 2.4 + (rnd() - .5) * .9, r = 3 + (sc * 7.3 % 13) + (rnd() - .5) * 3, y = height(Math.cos(a) * r, Math.sin(a) * r); mp.push(a, r, TOP + y * (.12 + .75 * rnd())); ms.push(rnd() > .92 ? .15 : .06, rnd(), (sc % 2 ? 1 : -1) * (.012 + .010 * (sc % 5))); }
  const mg = new T.BufferGeometry(); mg.setAttribute('position', new T.Float32BufferAttribute(mp, 3)); mg.setAttribute('s', new T.Float32BufferAttribute(ms, 3));
  const motes = new T.Points(mg, new T.ShaderMaterial({ uniforms: { t: U.t, px: U.px }, ...additive, fragmentShader: pointFrag, vertexShader: `attribute vec3 s;uniform float t;varying vec3 vC;varying float vA;${sizeGL}
    void main(){float a=position.x+t*s.z+.10*sin(t*.4+s.y*40.),r=position.y+.5*sin(t*.23+s.y*70.);vec3 p=vec3(cos(a)*r,position.z+.25*sin(t*.5+s.y*30.),sin(a)*r);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float g;gl_PointSize=min(psize(s.x,-m.z,g),7.*px/1200.);
      vC=mix(vec3(.50,.95,1.),vec3(1.,.86,.72),step(.6,s.y));vA=g*(.45+.45*sin(t*.9+s.y*60.))*exp(-(${WATER.toFixed(2)}-p.y)*.10);}` })); motes.frustumCulled = false; motes.renderOrder = -3.5; G.add(motes);

  G.userData = { water: uw }; return G;
}

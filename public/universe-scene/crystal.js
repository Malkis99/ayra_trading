// AYRA: огранённый камень с настоящим преломлением, живая душа внутри, орбита-астролябия.
import * as T from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { AGENTS } from './data.js';

export const H = 2.7, R = 1.5;
export const U = { t: { value: 0 }, px: { value: 800 }, env: { value: null }, beat: { value: 0 } }; // общие uniforms
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
export { rnd };
const V = (x, y, z) => new T.Vector3(x, y, z);

// Грани сотрудника: ближайшие к его метке (и к её отражению на обратной стороне)
export const anchorOf = a => { const y = a.at[1] * H, r = (1 - Math.abs(a.at[1])) * R; return V(Math.sin(a.at[0]) * r, y, Math.cos(a.at[0]) * r); };
const ownerOf = c => { let b = 0, m = 1e9; AGENTS.forEach((a, i) => { const p = anchorOf(a); for (const s of [1, -1]) { const d = Math.hypot(c.x - p.x * s, (c.y - p.y) * .8, c.z - p.z * s); if (d < m) { m = d; b = i; } } }); return b; };

// Точка света: чёткое зерно и мягкий ореол
export const pointFrag = `varying vec3 vC;varying float vA;void main(){float d=length(gl_PointCoord-.5)*2.,q=d*d;
  float g=(exp(-q*11.)*1.25+exp(-q*3.2)*.16)*smoothstep(1.,.75,d);if(g<=.002)discard;gl_FragColor=vec4(vC*g*vA,1.);}`;
export const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
export const sizeGL = `uniform float px;float psize(float s,float z,out float f){float q=s*1.35*px/max(z,.1);f=min(1.,q*q/5.);return clamp(q,2.2,90.);}`;

// Объёмный шум: одна маленькая 3D-текстура вместо тяжёлых вычислений в каждом пикселе
export function noise3D() {
  const n = 32, d = new Uint8Array(n ** 3 * 4); for (let i = 0; i < d.length; i++) d[i] = rnd() * 256;
  const t = new T.Data3DTexture(d, n, n, n); t.format = T.RGBAFormat; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.needsUpdate = true; return t;
}
const NT = { value: noise3D() };

// Душа: сердце, вокруг него пламя и три ленты, которые поднимаются и дышат
const TXD = `
#define TX(p) textureLod(nt,p,0.)
`;
const soulGL = `${TXD}uniform highp sampler3D nt;uniform float t,beat;
  vec3 soulAt(vec3 p){
    vec3 w=(TX(p*.050+vec3(0.,-t*.010,0.)).rgb-.5)*1.0+(TX(p*.13+vec3(t*.006,-t*.026,0.)).gbr-.5)*.40;
    float up=smoothstep(-1.4,1.8,p.y);vec3 q=p+w*vec3(.55,.25,.55)*(.25+.65*up);
    float y=q.y,r=length(q.xz),en=smoothstep(2.05,.7,abs(y+.05));
    float body=.60*exp(-(y+.10)*(y+.10)*.80)*(1.+.10*beat)+.03;
    float a=atan(q.z,q.x)+y*1.9-t*.30;
    vec3 tx=TX(vec3(cos(a)*.20,y*.085-t*.030,sin(a)*.20)+.5).rgb;float f1=pow(1.-abs(tx.r*2.-1.),9.),f2=pow(1.-abs(tx.g*2.-1.),14.);
    float veil=exp(-pow(abs(r-body)/(.045+.07*body),2.))*(.10+2.2*f1+2.4*f2)*en;
    float in2=exp(-pow(abs(r-body*.52)/(.05+.05*body),2.))*(2.4*pow(1.-abs(tx.b*2.-1.),10.))*en;
    float mist=exp(-r*r/(body*body*1.1+.01))*en;
    float rb=0.,hot=0.;for(int i=0;i<3;i++){float fi=float(i),f=fi*2.0944+y*1.75+t*.38,R=(.10+.50*exp(-y*y*.62))*(1.+.08*sin(t*.7+fi));vec2 c=vec2(cos(f),sin(f))*R;float d=dot(q.xz-c,q.xz-c);float fl=.35+.65*pow(.5+.5*sin(y*4.-t*1.5+fi*2.1),2.);rb+=exp(-d*560.)*fl;hot+=exp(-d*110.)*fl;}
    float h=dot(p*vec3(1.,.72,1.),p*vec3(1.,.72,1.)),heart=exp(-h*(150.-50.*beat))*(9.+9.*beat)+exp(-h*20.)*(.32+.42*beat);
    return vec3(.36,.16,1.)*(veil*.55+mist*.10)+vec3(.66,.36,1.)*in2*.6+(vec3(1.,.82,1.)*rb*3.6+vec3(.62,.30,1.)*hot*.42)*en+vec3(1.,.80,.92)*heart;}
  vec3 soul(vec3 o,vec3 d,float m,float n,float j){ // свет души вдоль луча; считаем только внутри её эллипсоида
    const vec3 k=vec3(1.05,.50,1.05);vec3 O=o*k,D=d*k;float A=dot(D,D),b=dot(O,D),q=b*b-A*(dot(O,O)-1.);if(q<=0.)return vec3(0.);q=sqrt(q);float a=max((-b-q)/A,0.),e=min((-b+q)/A,m);if(e<=a)return vec3(0.);
    float s=(e-a)/n;vec3 C=vec3(0.);for(float i=0.;i<n;i++)C+=soulAt(o+d*(a+(i+j)*s));return C*s;}`;

export function buildCrystal(lite) {
  const g = new T.Group(), planes = [];
  // --- огранка: семейства граней, как режут настоящий камень
  const cut = (n, off, h, r, both = true) => { for (let i = 0; i < n; i++) { const a = (i + off) / n * Math.PI * 2, l = Math.hypot(h, r); for (const s of both ? [1, -1] : [1]) planes.push(new T.Vector4(Math.sin(a) * h / l, s * r / l, Math.cos(a) * h / l, h * r / l)); } };
  cut(6, 0, H, R); cut(6, .5, H * 1.115, R * .965); cut(12, .5, H * 1.36, R * .925);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; planes.push(new T.Vector4(Math.sin(a), 0, Math.cos(a), R * .905)); }
  const pts = [], X = new T.Matrix3(), rhs = V(0, 0, 0);
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let k = j + 1; k < planes.length; k++) {
    const a = planes[i], b = planes[j], c = planes[k]; X.set(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); if (Math.abs(X.determinant()) < 1e-4) continue;
    rhs.set(a.w, b.w, c.w).applyMatrix3(X.invert()); if (planes.every(p => p.x * rhs.x + p.y * rhs.y + p.z * rhs.z <= p.w + 1e-4) && !pts.some(q => q.distanceTo(rhs) < 1e-3)) pts.push(rhs.clone());
  }
  // грани = многоугольники на своих плоскостях
  const faces = planes.map(p => { const n = V(p.x, p.y, p.z), v = pts.filter(q => Math.abs(q.dot(n) - p.w) < 1e-3); if (v.length < 3) return null;
    const c = v.reduce((a, q) => a.add(q), V(0, 0, 0)).divideScalar(v.length), e = v[0].clone().sub(c).normalize(), f = n.clone().cross(e); v.sort((a, b) => Math.atan2(a.clone().sub(c).dot(f), a.clone().sub(c).dot(e)) - Math.atan2(b.clone().sub(c).dot(f), b.clone().sub(c).dot(e))); return { n, v, c }; }).filter(Boolean);
  const used = faces.map(f => new T.Vector4(f.n.x, f.n.y, f.n.z, f.n.dot(f.v[0])));
  g.userData.faces = faces;

  const u = {
    t: U.t, px: U.px, env: U.env, beat: U.beat, nt: NT, cam: { value: V(0, 0, 9) }, open: { value: 0 }, grow: { value: 1 }, wake: { value: 0 },
    hi: { value: -1 }, hia: { value: 0 }, tones: { value: AGENTS.map(a => new T.Color(a.tone)) }, pl: { value: used }, dim: { value: 1 },
  };
  g.userData.u = u;
  // Студийный свет вокруг камня: от него блики и игра граней
  const lightGL = `uniform sampler2D env;vec3 sky(vec3 d){return textureLod(env,vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5),0.).rgb;}
    float box(vec3 d,vec3 l,vec3 s,vec2 r){float z=dot(d,l);if(z<=0.)return 0.;vec3 e=normalize(cross(s,l)),f=cross(l,e);vec2 q=abs(vec2(dot(d,e),dot(d,f))/z)-r;float k=dot(d,e)/z/r.x*.5+.5,u=dot(d,f)/z/r.y*.5+.5;return smoothstep(.12,-.06,max(q.x,q.y))*(.18+.82*pow(clamp(u*.75+k*.25,0.,1.),1.6));}
    vec3 lights(vec3 d){vec3 c=sky(d)*2.6;
      c+=vec3(1.,.95,1.)*box(d,normalize(vec3(-.75,.55,.62)),vec3(0,1,0),vec2(.16,.62))*2.6;
      c+=vec3(.62,.48,1.)*box(d,normalize(vec3(.92,.18,.40)),vec3(0,1,0),vec2(.12,.9))*2.0;
      c+=vec3(.38,.30,1.)*box(d,normalize(vec3(.1,-.75,.7)),vec3(1,0,0),vec2(.5,.18))*1.3;
      c+=vec3(.80,.66,1.)*box(d,normalize(vec3(-.25,.25,-1.)),vec3(0,1,0),vec2(.42,.10))*1.7;
      c+=vec3(.55,.34,1.)*box(d,normalize(vec3(.7,.75,-.55)),vec3(0,1,0),vec2(.22,.22))*2.2;
      c+=vec3(.10,.05,.30)*(.5+.5*d.y);return c;}`;

  // --- камень
  const geo = new T.BufferGeometry(); { const p = [], n = [], w = []; for (const f of faces) { const o = ownerOf(f.c); for (let i = 1; i < f.v.length - 1; i++) for (const q of [f.v[0], f.v[i], f.v[i + 1]]) { p.push(q.x, q.y, q.z); n.push(f.n.x, f.n.y, f.n.z); w.push(o); } } geo.setAttribute('ow', new T.Float32BufferAttribute(w, 1)); geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); }
  const gem = new T.Mesh(geo, new T.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: true, side: T.FrontSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    defines: { NP: used.length, B: lite ? 3 : 5, S0: lite ? '28.' : '44.', S1: lite ? '8.' : '14.' },
    vertexShader: `attribute float ow;varying float vO;varying vec3 vP;varying vec3 vN;void main(){vP=position;vN=normal;vO=ow;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float;precision highp int;varying float vO;varying vec3 vP;varying vec3 vN;uniform vec4 pl[NP];uniform vec3 cam,tones[6];uniform float open,wake,hi,hia,dim,grow;
      ${lightGL}${soulGL}
      // расстояние до ближайшего ребра и нормаль соседней грани
      float edge(vec3 p,out vec3 n2){float a=9.,b=9.;vec3 na=vec3(0.),nb=na;for(int i=0;i<NP;i++){float d=pl[i].w-dot(pl[i].xyz,p);if(d<a){b=a;nb=na;a=d;na=pl[i].xyz;}else if(d<b){b=d;nb=pl[i].xyz;}}n2=nb;float s=sqrt(max(1.-dot(na,nb)*dot(na,nb),1e-4));return b/s;}
      // внутренние «перья» — тонкие трещинки, как у природного камня
      float feather(vec3 o,vec3 d,float m,vec3 n,float w,float k){float z=dot(n,d);if(abs(z)<.03)return 0.;float s=(w-dot(n,o))/z;if(s<=0.||s>=m)return 0.;vec3 q=o+d*s;
        float a=TX(q*vec3(.09,.05,.09)+k).r,b=TX(q*.33+k*1.7).g,c=TX(q*1.1+k).b;float e=smoothstep(.53,.60,a)*smoothstep(1.35,.5,length(q.xz))*smoothstep(2.3,1.2,abs(q.y));
        float rim=smoothstep(.10,.0,abs(a-.56))*.8;return e*(.10+.75*pow(b*.65+c*.5,3.))*(1.-.5*abs(z))+rim*e*.25;}
      void main(){
        vec3 n=normalize(vN),rd=normalize(vP-cam),n2;float ed=edge(vP,n2),aa=fwidth(ed)+.0015;
        float bev=1.-smoothstep(.0,.020+aa,ed);vec3 nb=normalize(n+n2*bev*.95); // скруглённая фаска
        vec3 mic=(TX(vP*2.3).rgb-.5)*.010+(TX(vP*.35).rgb-.5)*.030;vec3 ns=normalize(nb+mic);
        float c=clamp(dot(-rd,ns),0.,1.),F=.045+.955*pow(1.-c,5.);
        float o=vO,same=abs(o-hi)<.5?1.:0.;vec3 tn=tones[int(o+.5)];
        vec3 refl=lights(reflect(rd,ns))*vec3(.84,.72,1.)*(.12+1.25*F);
        vec3 r=refract(rd,normalize(n+mic),1./1.62),p=vP,acc=vec3(0.),A=vec3(1.);
        float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        for(int b=0;b<B;b++){
          float m=99.;vec3 mn=n;for(int i=0;i<NP;i++){float k=dot(pl[i].xyz,r);if(k>1e-4){float q=(pl[i].w-dot(pl[i].xyz,p))/k;if(q>1e-3&&q<m){m=q;mn=pl[i].xyz;}}}
          if(m>90.)break;
          if(b==0){vec3 rs=normalize(mix(rd,r,.30));acc+=soul(p,rs,99.,S0,j)*1.15*wake*(.6+.55*grow);}else if(b<3)acc+=A*soul(p,r,m,S1,j)*.42*wake;
          if(b<2){float f=feather(p,r,m,normalize(vec3(.8,.35,.5)),.18,.1)+feather(p,r,m,normalize(vec3(-.5,.22,.85)),-.30,.37)+feather(p,r,m,normalize(vec3(.25,-.5,.85)),.42,.71);acc+=A*vec3(.60,.44,1.)*f*.34;}
          A*=exp(-m*vec3(.62,.88,.11)); // цвет камня рождается в толще
          vec3 h=p+r*m,e2;float e=edge(h,e2),w=.012;acc+=A*vec3(.72,.58,1.)*(1.-smoothstep(w*.4,w*2.2,e))*(.16+.28*wake);
          vec3 oR=refract(r,-mn,1.58),oG=refract(r,-mn,1.62),oB=refract(r,-mn,1.68);float ci=dot(r,mn),FR=dot(oG,oG)>.01?.05+.95*pow(1.-clamp(ci,0.,1.),5.):1.;
          vec3 L=vec3(dot(oR,oR)>.01?lights(oR).r:0.,dot(oG,oG)>.01?lights(oG).g:0.,dot(oB,oB)>.01?lights(oB).b:0.);
          L.b=max(L.b,max(L.r,L.g)*.95);L.g=min(L.g,L.r*.95+L.b*.1);acc+=A*L*(1.-FR)*.95;A*=mix(.42,1.,FR);r=reflect(r,-mn);p=h;}
        acc+=A*vec3(.10,.05,.32);
        // область выбранного сотрудника светится его цветом
        float rg=hia*same*(.5+.5*sin(U0(vP)));
        vec3 col=acc*(1.-F)*mix(vec3(1.),mix(vec3(.45),1.1+tn*.35,same),hia)+refl;
        col+=tn*hia*same*(.03+.35*F+.09*TX(vP*.3+t*.02).r+.5*(1.-smoothstep(0.,.05,ed)))+tn*rg*.05;
        col+=vec3(.86,.78,1.)*(1.-smoothstep(0.,.0055+aa,ed))*(.08+.14*wake);
        float k=(1.-smoothstep(.0,.22,open));gl_FragColor=vec4(col*.62*dim*k,.985*k);}`.replace('void main(){\n        vec3 n=', 'float U0(vec3 p){return p.y*9.-t*2.2;}\n      void main(){\n        vec3 n='),
  }));
  gem.renderOrder = 2; g.add(gem); g.userData.gem = gem;

  // --- раскрытый камень: толстые осколки
  { const p = [], n = [], ax = [], rn = []; const push = (q, m, f, r) => { p.push(q.x, q.y, q.z); n.push(m.x, m.y, m.z); ax.push(f.n.x, f.n.y, f.n.z); rn.push(r); };
    for (const f of faces) { const r = rnd(), th = .16 + rnd() * .14, inn = f.v.map(q => q.clone().lerp(f.c, .16).addScaledVector(f.n, -th));
      for (let i = 1; i < f.v.length - 1; i++) { for (const q of [f.v[0], f.v[i], f.v[i + 1]]) push(q, f.n, f, r); const m = f.n.clone().negate(); for (const q of [inn[0], inn[i + 1], inn[i]]) push(q, m, f, r); }
      f.v.forEach((a, i) => { const j = (i + 1) % f.v.length, b = f.v[j], c = inn[j], d = inn[i], m = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); for (const q of [a, d, b, b, d, c]) push(q, m.dot(a.clone().sub(f.c)) < 0 ? m.clone().negate() : m, f, r); }); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(p, 3)); sg.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); sg.setAttribute('ax', new T.Float32BufferAttribute(ax, 3)); sg.setAttribute('rn', new T.Float32BufferAttribute(rn, 1));
    const sh = new T.Mesh(sg, new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, transparent: true, depthWrite: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 ax;attribute float rn;uniform float open,t;varying vec3 vP;varying vec3 vN;void main(){vec3 p=position+ax*open*(1.0+.85*rn+.04*sin(t*.7+rn*20.));vP=p;vN=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `precision highp float;varying vec3 vP;varying vec3 vN;uniform vec3 cam;uniform float open,dim,beat;${TXD}uniform highp sampler3D nt;${lightGL}
        void main(){vec3 rd=normalize(vP-cam),n=normalize(vN);if(dot(n,rd)>0.)n=-n;n=normalize(n+(TX(vP*.4).rgb-.5)*.05);float c=clamp(-dot(rd,n),0.,1.),F=.06+.94*pow(1.-c,4.);
        vec3 col=lights(reflect(rd,n))*(.2+1.1*F)+lights(refract(rd,n,.64))*vec3(.42,.28,.95)*.75;float l=max(dot(n,normalize(-vP)),0.);col+=vec3(.42,.22,1.)*(.06+.55*l*(1.+.6*beat))/(.6+dot(vP,vP)*.25)+vec3(.02,.01,.09);col+=vec3(.75,.62,1.)*pow(1.-c,3.)*.35;
        float k=smoothstep(.0,.16,open);gl_FragColor=vec4(col*.55*k*dim,.58*k);}` }));
    sh.renderOrder = 3; g.add(sh); g.userData.shards = sh; }
  // душа, когда камень раскрыт
  const free = new T.Mesh(new T.SphereGeometry(1.95, 24, 16), new T.ShaderMaterial({ uniforms: u, ...additive, depthTest: false, side: T.BackSide, defines: { S0: lite ? '26.' : '48.' },
    vertexShader: `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float;varying vec3 vP;uniform vec3 cam;uniform float open,dim,wake;${soulGL}void main(){float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));gl_FragColor=vec4(soul(cam,normalize(vP-cam),99.,S0,j)*.62*wake*dim*smoothstep(.05,.5,open),1.);}` }));
  free.renderOrder = 2.5; g.add(free); g.userData.free = free;

  // --- огоньки жителей: живут внутри, кружат вокруг души
  const N = lite ? 1500 : 2600, pos = new Float32Array(N * 3), at = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { const y = (rnd() + rnd() - 1) * H * .88, rm = R * .82 * (1 - Math.abs(y) / H); pos.set([Math.sqrt(rnd()) * rm, y, rnd() * 6.283], i * 3); const b = rnd(); at.set([(b > .97 ? .040 : b > .8 ? .022 : .013) * (.7 + rnd() * .6), rnd(), Math.floor(rnd() * 6), rnd()], i * 4); }
  const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pos, 3)); pg.setAttribute('at', new T.BufferAttribute(at, 4));
  const dots = new T.Points(pg, new T.ShaderMaterial({ uniforms: u, ...additive, depthTest: false, fragmentShader: pointFrag,
    vertexShader: `attribute vec4 at;uniform vec3 tones[6];uniform float t,open,grow,wake,dim;varying vec3 vC;varying float vA;${sizeGL}
      void main(){float a=position.z+t*(.05+.10*at.y)/(.35+position.x),r=position.x*(1.+open*1.6);vec3 p=vec3(cos(a)*r,position.y*(1.+open*.35)+.05*sin(t*.5+at.y*40.),sin(a)*r);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(at.x,-m.z,f);
        float lit=smoothstep(at.w-.02,at.w+.02,grow*1.04)*wake;vC=mix(tones[int(at.z+.5)],vec3(1.,.96,1.),.45);vA=f*(.35+.65*pow(.5+.5*sin(t*(.4+at.y*1.6)+at.w*60.),3.))*lit*dim*(.8+.6*open);}` }));
  dots.frustumCulled = false; dots.renderOrder = 4; g.add(dots); g.userData.count = 46000;

  // --- луч-звезда из логотипа
  const core = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ uniforms: { ...u, sc: { value: 6 } }, ...additive, depthTest: false,
    vertexShader: `uniform float sc;varying vec2 v;void main(){v=position.xy*2.;vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);m.xy+=position.xy*sc;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec2 v;uniform float beat,wake,dim;void main(){float d=length(v);vec2 a=abs(v);float s=exp(-a.x*150.)*exp(-a.y*5.5)*.55+exp(-a.y*170.)*exp(-a.x*7.)*.75;
      float g=.00042/(d*d+.0007)*smoothstep(.8,.1,d)+s*smoothstep(1.,.4,d)*(.55+.6*beat);gl_FragColor=vec4(mix(vec3(.62,.44,1.),vec3(1.,.95,1.),clamp(g,0.,1.))*g*wake*dim,1.);}` }));
  core.renderOrder = 5; g.add(core);
  return g;
}

// Светящиеся линии с бегущими импульсами
export function flowLines(pos, at, wake, base, color, speed = 1) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('at', new T.Float32BufferAttribute(at, 2));
  return new T.LineSegments(g, new T.ShaderMaterial({
    uniforms: { t: U.t, wake, base: { value: base }, sp: { value: speed }, fade: { value: 0 }, col: { value: new T.Color(color) } }, ...additive,
    vertexShader: `attribute vec2 at;varying vec2 v;void main(){v=at;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;uniform float t,wake,base,sp,fade;uniform vec3 col;void main(){float p=fract(v.x*.8-t*.11*sp*(.6+v.y)+v.y*7.);
      float k=pow(p,14.)*1.6+.13;gl_FragColor=vec4(mix(col,vec3(1.),pow(p,20.)*.7)*k*base*wake*(1.-.75*v.x)*smoothstep(0.,.04,v.x+.02)*mix(1.,pow(clamp(1.-v.x,0.,1.),2.5)*1.5,fade),1.);}`,
  }));
}

// Орбита: тонкое кольцо-астролябия с гравировкой и живая планета с луной
export function buildOrbit(lite) {
  const g = new T.Group(), r = 3.75, u = { t: U.t, px: U.px, wake: { value: 0 }, nt: NT, r0: { value: r }, ph: { value: 0 } };
  const seg = 512, p = [], q = [], ix = []; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; for (const s of [-1, 1]) { const k = r + s * .30; p.push(Math.cos(a) * k, 0, Math.sin(a) * k); q.push(i / seg, s); } if (i < seg) { const b = i * 2; ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); } }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setAttribute('q', new T.Float32BufferAttribute(q, 2)); geo.setIndex(ix);
  const band = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: u, ...additive, side: T.DoubleSide,
    vertexShader: `attribute vec2 q;varying vec2 v;varying vec3 w;void main(){v=q;vec4 m=modelMatrix*vec4(position,1.);w=m.xyz;gl_Position=projectionMatrix*viewMatrix*m;}`,
    fragmentShader: `precision highp float;varying vec2 v;varying vec3 w;uniform float t,wake,ph,r0;
      float ln(float x,float c,float h){float a=fwidth(x)*.9+1e-5;return smoothstep(h+a,max(h-a,0.),abs(x-c))*min(1.,h/a*1.4+.25);}
      float tick(float n,float h){float x=fract(v.x*n+.5)-.5;float a=fwidth(v.x*n)*.9+1e-5;return smoothstep(h+a,max(h-a,0.),abs(x))*min(1.,h/a+.15);}
      void main(){float s=v.y,k=fract(v.x-ph),tail=pow(k,3.2),head=pow(k,26.);
        float main=ln(s,0.,.030),in1=ln(s,-.34,.010),out1=ln(s,.40,.010),far=ln(s,.92,.008),near=ln(s,-.92,.006);
        float tk=tick(180.,.045)*step(.40,s)*step(s,.52)+tick(36.,.010)*step(.40,s)*step(s,.62)+tick(12.,.0035)*step(.40,s)*step(s,.92);
        float arc=ln(s,.66,.022)*smoothstep(.0,.02,fract(v.x*3.+t*.006))*step(fract(v.x*3.+t*.006),.22)+ln(s,-.62,.022)*step(fract(v.x*2.-t*.009),.16);
        float dots=ln(s,-.62,.05)*smoothstep(.10,.05,abs(fract(v.x*90.)-.5))*step(.5,fract(v.x*5.+t*.004));
        vec3 c=vec3(.80,.72,1.)*main*(.30+1.5*tail)+vec3(.52,.38,1.)*(in1+out1)*(.22+.8*tail)+vec3(.45,.32,1.)*(far+near)*.22+vec3(.72,.60,1.)*tk*(.16+.75*tail)+vec3(.70,.56,1.)*arc*.55+vec3(.62,.5,1.)*dots*.35;
        c+=vec3(.42,.24,1.)*exp(-s*s*7.)*tail*.16+vec3(1.,.95,1.)*exp(-s*s*60.)*head*.9;
        float lit=.62+.38*smoothstep(-4.,4.,w.z);gl_FragColor=vec4(c*wake*lit*.85,1.);}` }));
  band.renderOrder = 1; g.add(band);
  // искры вдоль хвоста
  { const n = lite ? 260 : 520, P = new Float32Array(n * 3), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { P.set([Math.pow(rnd(), 1.6) * .42, (rnd() - .5) * .22, (rnd() - .5) * .10], i * 3); s.set([(rnd() > .9 ? .035 : .015) * (.6 + rnd()), rnd()], i * 2); }
    const e = new T.BufferGeometry(); e.setAttribute('position', new T.BufferAttribute(P, 3)); e.setAttribute('s', new T.BufferAttribute(s, 2));
    const m = new T.Points(e, new T.ShaderMaterial({ uniforms: u, ...additive, fragmentShader: pointFrag, vertexShader: `attribute vec2 s;uniform float t,wake,ph,r0;varying vec3 vC;varying float vA;${sizeGL}void main(){float a=(ph-position.x)*6.2831853,k=1.+position.x*2.6;float r=r0+position.y*k;vec4 m=modelViewMatrix*vec4(cos(a)*r,position.z*k+.02*sin(t+s.y*30.),sin(a)*r,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(s.x,-m.z,f);vC=vec3(.85,.76,1.);vA=f*wake*(1.-position.x/.42)*(.4+.6*sin(t*2.+s.y*50.)*sin(t*1.3+s.y*9.));}` })); m.frustumCulled = false; g.add(m); }
  // планета
  const pivot = new T.Group(); g.add(pivot);
  const sph = `varying vec3 n;varying vec3 w;varying vec3 o;void main(){o=position;n=normalize(mat3(modelMatrix)*normal);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`;
  const pl = new T.Mesh(new T.SphereGeometry(.21, 64, 48), new T.ShaderMaterial({ uniforms: u, vertexShader: sph,
    fragmentShader: `precision highp float;varying vec3 n;varying vec3 w;varying vec3 o;uniform float t,wake;uniform highp sampler3D nt;${TXD}
      void main(){vec3 N=normalize(n),v=normalize(cameraPosition-w),L=normalize(-w),d=normalize(o);
        float a=TX(d*.10+.3).r*.55+TX(d*.23).g*.28+TX(d*.55).b*.17,b=TX(d*vec3(.12,.5,.12)+vec3(t*.002,0.,a*.25)).r;float land=smoothstep(.49,.54,a),cl=smoothstep(.52,.72,b*.6+TX(d*.4+t*.003).g*.45);
        vec3 c=mix(vec3(.05,.03,.22),mix(vec3(.26,.14,.58),vec3(.62,.46,.92),smoothstep(.54,.68,a)),land);c=mix(c,vec3(.86,.80,1.),cl*.65);
        float l=clamp(max(dot(N,L),dot(N,normalize(vec3(-.6,.55,.6)))*.62)*1.15+.06,0.,1.),h=pow(max(dot(N,normalize(L+v)),0.),50.)*(1.-land)*(1.-cl),f=pow(1.-clamp(dot(N,v),0.,.999),3.);
        c=c*(l*1.5+.10)+vec3(.9,.8,1.)*h*.8+vec3(.52,.36,1.)*f*(.25+1.3*l)+vec3(1.,.72,.42)*(1.-l)*land*smoothstep(.62,.70,TX(d*1.4).r)*.35;gl_FragColor=vec4(c*wake*.72,1.);}` }));
  const halo = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ uniforms: u, ...additive, vertexShader: `varying vec2 v;varying vec2 l;void main(){v=position.xy*2.;vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);l=normalize((viewMatrix*vec4(0.,0.,0.,1.)).xy-m.xy+1e-4);m.xy+=position.xy*.86;gl_Position=projectionMatrix*m;}`,
    fragmentShader: `varying vec2 v;varying vec2 l;uniform float wake;void main(){float d=length(v)/.488;float g=exp(-max(d-1.,0.)*9.)*smoothstep(.96,1.02,d)*smoothstep(2.05,1.3,d)*(.35+.65*smoothstep(-.6,1.,dot(normalize(v+1e-5),l)));gl_FragColor=vec4(vec3(.46,.30,1.)*g*.8*wake,1.);}` }));
  const moon = new T.Mesh(new T.SphereGeometry(.036, 24, 16), new T.ShaderMaterial({ uniforms: u, vertexShader: sph, fragmentShader: `varying vec3 n;varying vec3 w;varying vec3 o;uniform float wake;uniform highp sampler3D nt;${TXD}void main(){float l=clamp(dot(normalize(n),normalize(-w)),0.,1.);gl_FragColor=vec4(vec3(.80,.74,.95)*(.05+l)*(.7+.5*TX(normalize(o)*.3).r)*wake*.7,1.);}` }));
  pivot.add(pl, halo, moon);
  g.rotation.set(.42, 0, .36);
  g.userData = { u, tick: t => { const x = (t * .011 + .06) % 1; u.ph.value = x; const a = x * Math.PI * 2; pivot.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); pl.rotation.set(.3, t * .12, .2); moon.position.set(Math.cos(t * .55) * .40, Math.sin(t * .55) * .10, Math.sin(t * .55) * .40); } };
  return g;
}

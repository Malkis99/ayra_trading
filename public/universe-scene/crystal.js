// AYRA: финальный Кристалл. Душа и разум живут внутри вместе. Модель собрана в Blender (AYRA_Crystal_Final), здесь её живая версия для браузера; рядом орбита-астролябия.
import * as T from 'three';
import { read } from './crystal-model.js';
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

const TXD = `
#define TX(p) textureLod(nt,p,0.)
`;
// Живые движения, общие для души, сети и пыльцы: рост, дыхание, лёгкое смещение к зрителю. Те же формулы, что в проекте Blender
const lifeGL = `${TXD}uniform highp sampler3D nt;uniform float t,beat,breath,open,grow,aware,think,lum,wake;
  float gsz(){return .34+.66*smoothstep(0.,1.,grow);}
  vec3 drift(vec3 p,float a,float s){return p+(TX(p*s*.031+vec3(t*.0022,-t*.0040,.3)).rgb-.5)*a*2.2;}
  vec3 lean;vec3 grown(vec3 p){return lean+p*(.95+breath*.06+open*.32)*gsz();}
  float born(float d,float w){return smoothstep(d*.7,w+d*.7,grow);}`;
// Душа: сердце, вокруг него пламя и три ленты, которые поднимаются и дышат. Растёт вместе с числом жителей
const soulGL = `
  vec3 soulAt(vec3 p0){
    vec3 p=(p0-lean)/((.95+breath*.07+open*.22+aware*.05)*gsz());
    vec3 w=(TX(p*.050+vec3(0.,-t*.010,0.)).rgb-.5)*1.0+(TX(p*.13+vec3(t*.006,-t*.026,0.)).gbr-.5)*.40;
    float up=smoothstep(-1.4,1.8,p.y);vec3 q=p+w*vec3(.55,.25,.55)*(.25+.65*up);
    float y=q.y,r=length(q.xz),en=smoothstep(2.05,.7,abs(y+.05)),g1=smoothstep(.05,.9,grow);
    float body=.60*exp(-(y+.10)*(y+.10)*.80)*(1.+.06*beat)+.03;
    float a=atan(q.z,q.x)+y*1.9-t*.30;
    vec3 tx=TX(vec3(cos(a)*.20,y*.085-t*.030,sin(a)*.20)+.5).rgb;float f1=pow(1.-abs(tx.r*2.-1.),11.),f2=pow(1.-abs(tx.g*2.-1.),15.);
    float veil=exp(-pow(abs(r-body)/(.045+.07*body),2.))*(.05+2.7*f1+2.7*f2)*en;
    float in2=exp(-pow(abs(r-body*.52)/(.05+.05*body),2.))*(2.8*pow(1.-abs(tx.b*2.-1.),11.))*en;
    float rb=0.,hot=0.;for(int i=0;i<3;i++){float fi=float(i),f=fi*2.0944+y*1.75+t*.38,R=(.10+.50*exp(-y*y*.62))*(1.+.08*sin(t*.7+fi));vec2 c=vec2(cos(f),sin(f))*R;float d=dot(q.xz-c,q.xz-c);float fl=(.30+.80*pow(.5+.5*sin(y*4.-t*1.5+fi*2.1),2.))*smoothstep(.12+.22*fi,.38+.22*fi,grow);rb+=exp(-d*480.)*fl;hot+=exp(-d*80.)*fl;}
    vec3 hp=p*vec3(1.,.72,1.);float h=dot(hp,hp),heart=exp(-h*(170.-70.*beat))*(9.+11.*beat)+exp(-h*24.)*(.55+.70*beat),aura=exp(-h*6.)*(.22+.24*beat)+exp(-h*1.5)*.010;
    return (vec3(.30,.10,1.)*(aura+veil*.66*(.85+.35*think)*g1)+vec3(.62,.31,1.)*in2*.62*g1+(mix(vec3(.58,.28,1.),vec3(1.,.88,1.),min(rb,1.))*rb*3.4+vec3(.50,.19,1.)*hot*.42)*en+vec3(1.,.84,.96)*heart)*lum;}
  // тонкая туманность, которая заполняет камень
  vec3 hazeAt(vec3 p){vec3 a=TX(p*vec3(.055,.040,.055)+vec3(t*.0012,-t*.0016,0.)).rgb;float n=smoothstep(.44,.74,a.r*.7+a.g*.3),m=smoothstep(.50,.76,TX(p*.13+a*.05).b);return (vec3(.055,.008,.46)*(.12+n)+vec3(.30,.11,.80)*n*m*.55)*(.35+.65*grow);}
  vec3 soul(vec3 o,vec3 d,float m,int n,float j){ // свет вдоль луча, только внутри эллипсоида души
    const vec3 k=vec3(1.05,.50,1.05);vec3 O=o*k,D=d*k;float A=dot(D,D),b=dot(O,D),q=b*b-A*(dot(O,O)-1.);if(q<=0.)return vec3(0.);q=sqrt(q);float a=max((-b-q)/A,0.),e=min((-b+q)/A,m);if(e<=a)return vec3(0.);
    float s=(e-a)/float(n);vec3 C=vec3(0.);for(int i=0;i<n;i++)C+=soulAt(o+d*(a+(float(i)+j)*s));return C*s;}`;

// Студийный свет вокруг камня: узкие полосы дают чёткие блики на гранях
const lightGL = `uniform sampler2D env;vec3 sky(vec3 d){return textureLod(env,vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5),0.).rgb;}
    float box(vec3 d,vec3 l,vec3 s,vec2 r){float z=dot(d,l);if(z<=0.)return 0.;vec3 e=normalize(cross(s,l)),f=cross(l,e);vec2 q=abs(vec2(dot(d,e),dot(d,f))/z)-r;float k=dot(d,e)/z/r.x*.5+.5,u=dot(d,f)/z/r.y*.5+.5;return smoothstep(.05,-.03,max(q.x,q.y))*(.18+.82*pow(clamp(u*.75+k*.25,0.,1.),1.6));}
    vec3 lights(vec3 d){vec3 e=sky(d),c=mix(vec3(dot(e,vec3(.33)))*vec3(.62,.42,1.),e,.35)*.75;
      c+=vec3(1.,.95,1.)*box(d,normalize(vec3(-.75,.55,.62)),vec3(0,1,0),vec2(.085,.62))*2.3;
      c+=vec3(.80,.68,1.)*box(d,normalize(vec3(-.55,.20,.80)),vec3(0,1,0),vec2(.035,.5))*1.3;
      c+=vec3(.62,.48,1.)*box(d,normalize(vec3(.92,.18,.40)),vec3(0,1,0),vec2(.07,.9))*1.9;
      c+=vec3(1.,.94,1.)*box(d,normalize(vec3(.62,.40,.74)),vec3(0,1,0),vec2(.028,.42))*1.5;
      c+=vec3(.46,.34,1.)*box(d,normalize(vec3(.1,-.75,.7)),vec3(1,0,0),vec2(.6,.06))*1.6;
      c+=vec3(.80,.66,1.)*box(d,normalize(vec3(-.25,.25,-1.)),vec3(0,1,0),vec2(.42,.10))*1.7;
      c+=vec3(.55,.34,1.)*box(d,normalize(vec3(.7,.75,-.55)),vec3(0,1,0),vec2(.22,.22))*2.2;
      c+=vec3(.90,.80,1.)*box(d,normalize(vec3(.68,.70,.20)),vec3(.55,1,.3),vec2(.055,.60))*2.6; // верхние грани: блик справа и слабее слева
      c+=vec3(.62,.48,1.)*box(d,normalize(vec3(-.66,.46,-.58)),vec3(.5,1,.3),vec2(.05,.5))*2.2;
      c+=vec3(.52,.40,1.)*box(d,normalize(vec3(-.64,-.72,.22)),vec3(-.55,1,.3),vec2(.05,.5))*1.6;
      c+=vec3(.06,.03,.18)*(.5+.5*d.y);return c;}`;
// Поверхность: оттенок грани, линия на ребре, энергетические прожилки
const skinGL = `uniform float seam;
  vec3 tint(float q,vec3 p){float v=clamp(q*.95+TX(p*.030+vec3(0.,t*.0009,0.)).r*.42,0.,1.);return mix(vec3(.016,.003,.22),vec3(.16,.045,.80),smoothstep(.30,1.05,v));}
  float g2(float x,float w){x/=w;return exp(-x*x);}
  vec3 veins(vec3 p,float ed,float aa){
    float nz=TX(p*.026).g,run=pow(fract(p.y*.35-t*.16+nz),7.);float w=.0065+aa*.6;vec3 c=mix(vec3(.50,.28,1.),vec3(1.,.92,1.),min(run,1.))*exp(-ed*ed/(w*w))*(.0065/w*.6+.4)*(.34+1.5*run)*2.1;
    vec3 q=p+(TX(p*.060+.37).rgb-.5)*.62;float f=TX(q*.042+vec3(0.,t*.0004,0.)).r-.5,g=TX(q*.090+.21).g-.5,wa=pow(.5+.5*sin(abs(p.y)*3.2+nz*7.-t*1.7),4.),px=length(dFdx(p))+length(dFdy(p))+1e-5,k=.0075+px*.45; // расстояние до середины прожилки в мире, а не в значении шума: толщина ровная, пятен нет
    f=abs(f)/max(length(vec2(dFdx(f),dFdy(f))),1e-6)*px*.6;g=abs(g)/max(length(vec2(dFdx(g),dFdy(g))),1e-6)*px*.6;
    float v=(exp(-f*f/(k*k))+.45*exp(-g*g/(k*k)))*smoothstep(.45,.62,TX(p*.031+.6).b)*(.16+wa*(.9+.7*beat))*min(1.,.0075/k*1.4);
    return (c+mix(vec3(.46,.24,1.),vec3(1.,.90,1.),wa*.5)*v*2.2)*(.10+seam)*(.8+.6*beat);}`;

export function buildCrystal() {
  const g = new T.Group(), attr = (geo, k, a, n) => geo.setAttribute(k, new T.BufferAttribute(a, n));
  // --- геометрия из Blender: плоские грани, у каждой свой центр, ось и характер
  const P = read('body'), I = read('bodyI'), Fi = read('bodyF'), E = read('bodyE'), Dp = read('bodyD'), fC = read('faceC'), fN = read('faceN'), fR = read('faceR'), nf = fR.length;
  const at3 = (a, i) => V(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]), planes = [], faces = []; for (let i = 0; i < nf; i++) { const n = at3(fN, i).normalize(), c = at3(fC, i); planes.push(new T.Vector4(n.x, n.y, n.z, n.dot(c))); faces.push({ n, c, v: [] }); }
  const own = faces.map(f => ownerOf(f.c)); g.userData.faces = faces;
  const u = {
    t: U.t, px: U.px, env: U.env, beat: U.beat, nt: NT, cam: { value: V(0, 0, 9) }, open: { value: 0 }, grow: { value: 1 }, wake: { value: 0 },
    hi: { value: -1 }, hia: { value: 0 }, tones: { value: AGENTS.map(a => new T.Color(a.tone)) }, pl: { value: planes }, dim: { value: 1 },
    breath: { value: .5 }, aware: { value: 0 }, think: { value: .05 }, lum: { value: .85 }, seam: { value: .45 }, to: { value: V(0, 0, 1) }, // состояния: спокойствие, присутствие, размышление, раскрытие
    np: { value: nf }, st: { value: 32 }, bn: { value: 2 }, // точность расчёта: меняется с уровнем графики, вид остаётся тем же
  };
  g.userData.u = u;
  const vary = `uniform vec3 cam,to;`, setLean = `lean=to*aware*.13;`;
  // --- тело: треугольники с собственными нормалями, чтобы грани оставались острыми
  const flat = keep => { const p = [], n = [], f = [], e = [], d = [], fa = [], A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0);
    for (let i = 0; i < I.length; i += 3) { const k = [I[i], I[i + 1], I[i + 2]]; if (!keep(k)) continue; A.copy(at3(P, k[0])).addScaledVector(faces[Fi[k[0]]].n, 0); B.copy(at3(P, k[1])); C.copy(at3(P, k[2])); const m = B.clone().sub(A).cross(C.clone().sub(A)).normalize(), fn = faces[Fi[k[0]]].n, top = k.every(j => Dp[j] < 1e-4); const q = top ? fn : m; // скос и дно считаем по треугольнику
      for (const j of k) { p.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]); n.push(q.x, q.y, q.z); f.push(Fi[j]); e.push(E[j]); d.push(Dp[j]); } }
    const geo = new T.BufferGeometry(), N3 = k => new Float32Array(f.flatMap(i => [k[i].x, k[i].y, k[i].z])); attr(geo, 'position', new Float32Array(p), 3); attr(geo, 'normal', new Float32Array(n), 3); attr(geo, 'ax', N3(faces.map(q => q.n)), 3); attr(geo, 'ce', N3(faces.map(q => q.c)), 3);
    attr(geo, 'q', new Float32Array(f.flatMap((i, j) => [fR[i], e[j], d[j], own[i]])), 4); return geo; };
  const skin = flat(k => k.every(j => Dp[j] < 1e-4)), whole = flat(() => true);
  const gem = new T.Mesh(skin, new T.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: true, side: T.FrontSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, defines: { NP: nf },
    vertexShader: `attribute vec4 q;varying vec4 vQ;varying vec3 vP,vN;void main(){vP=position;vN=normal;vQ=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float;precision highp int;varying vec4 vQ;varying vec3 vP,vN;uniform vec4 pl[NP];uniform vec3 cam,to,tones[6];uniform float hi,hia,dim;uniform int np,st,bn;
      ${lifeGL}${soulGL}${lightGL}${skinGL}
      void main(){${setLean}
        vec3 n=normalize(vN),rd=normalize(vP-cam);float ed=vQ.y,aa=fwidth(ed)+.0008;
        vec3 mic=(TX(vP*2.3).rgb-.5)*.006+(TX(vP*.35).rgb-.5)*.030,ns=normalize(n+mic);
        float c=clamp(dot(-rd,ns),0.,1.),F=.05+.95*pow(1.-c,5.),rim=pow(1.-c,2.0),q=vQ.x;
        float o=vQ.w,same=abs(o-hi)<.5?1.:0.;vec3 tn=tones[int(o+.5)];
        vec3 refl=lights(reflect(rd,ns))*mix(vec3(.72,.54,1.),vec3(.96,.88,1.),rim)*(.10+1.15*F);
        // внутрь: душу видно почти прямо, задние грани и блики в глубине видны через настоящее преломление
        vec3 r=refract(rd,ns,1./1.38),p=vP,A=vec3(1.),acc=vec3(0.),rs=normalize(mix(rd,refract(rd,ns,1./1.62),.16));
        float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        vec3 S=soul(vP,rs,99.,st,j);
        {float L=max(0.,-2.*dot(vP,rs)),k=L/5.;vec3 h=vec3(0.);for(int i=0;i<5;i++)h+=hazeAt(vP+rs*(float(i)+j)*k);S+=h*k*.10;}
        acc+=S*2.0*wake;
        for(int b=0;b<bn;b++){
          float m=99.;int mi=0;for(int i=0;i<np;i++){float k=dot(pl[i].xyz,r);if(k>1e-4){float s=(pl[i].w-dot(pl[i].xyz,p))/k;if(s>1e-3&&s<m){m=s;mi=i;}}}
          if(m>90.)break;vec3 mn=pl[mi].xyz,h=p+r*m;A*=exp(-m*vec3(.80,1.15,.24));
          float d1=9.;for(int i=0;i<np;i++){if(i==mi)continue;float d=pl[i].w-dot(pl[i].xyz,h),s=dot(pl[i].xyz,mn);d1=min(d1,d/sqrt(max(1.-s*s,1e-3)));} // расстояние до ребра задней грани
          acc+=A*vec3(.60,.42,1.)*(1.-smoothstep(.003,.020,d1))*(.10+.24*wake);
          float ci=dot(r,mn);vec3 oG=refract(r,-mn,1.38);float FR=dot(oG,oG)>.01?.05+.95*pow(1.-clamp(ci,0.,1.),5.):1.;
          acc+=A*(dot(oG,oG)>.01?lights(oG):vec3(0.))*vec3(.92,.86,1.)*(1.-FR)*.30;acc+=A*tint(fract(float(mi)*.618),h)*.05;A*=mix(.42,1.,FR);r=reflect(r,-mn);p=h;}
        acc+=A*vec3(.018,.006,.085);acc*=.72+.50*q;
        // сама грань: цвет камня и свет сердца, который ложится на неё изнутри
        float inner=exp(-dot(vP,vP*vec3(1.,.45,1.))*.42)*(.35+.5*beat)*lum*grow*wake;vec3 bod=mix(tint(q,vP),vec3(.46,.24,1.),min(inner*.5,1.))*(.16+.45*rim+.62*inner);
        float al=clamp(.03+q*.055+rim*.40,0.,1.);vec3 col=mix(acc,bod,al)*(1.-F)*mix(vec3(1.),mix(vec3(.45),1.1+tn*.35,same),hia)+refl*1.25;
        col+=veins(vP,ed,aa)*(.35+.65*wake)*1.25;
        col+=tn*hia*same*(.03+.35*F+.09*TX(vP*.3+t*.02).r+.5*(1.-smoothstep(0.,.05,ed))+.025*(1.+sin(vP.y*9.-t*2.2)));
        float k=1.-smoothstep(.02,.24,open),op=mix(.982,.995,rim);gl_FragColor=vec4(col*.70*dim*k,op*k);}`,
  }));
  gem.renderOrder = 2; g.add(gem); g.userData.gem = gem;

  // --- раскрытие: те же грани получают толщину, поворачиваются вокруг своих центров и отходят по своим осям. Одни раньше, другие позже
  const liftGL = `float lift(float rn){return smoothstep(rn*.28,.72+rn*.28,open);}float away(float rn){return lift(rn)*(1.+rn*.85+.05*sin(t*.7+rn*20.));}`;
  const shards = new T.Mesh(whole, new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, transparent: true, depthWrite: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 q;attribute vec3 ax,ce;uniform float open,t,breath;varying vec4 vQ;varying vec3 vP,vN,vO;${liftGL}
      vec3 rot(vec3 v,vec3 a,float w){return v*cos(w)+cross(a,v)*sin(w)+a*dot(a,v)*(1.-cos(w));}
      void main(){float k=lift(q.x),w=k*(q.x-.5)*.5;vec3 p=position+ax*q.z*(1.-(.03+.97*smoothstep(0.,.30,open))),a=normalize(cross(ax,vec3(.13,1.,-.21)));p=ce+rot(p-ce,a,w)+ax*(away(q.x)+breath*.006*open);vO=position;vP=p;vN=rot(normal,a,w);vQ=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `precision highp float;varying vec4 vQ;varying vec3 vP,vN,vO;uniform vec3 cam;uniform float dim;${lifeGL}${lightGL}${skinGL}
      void main(){vec3 rd=normalize(vP-cam),n=normalize(vN);if(dot(n,rd)>0.)n=-n;n=normalize(n+(TX(vO*.4).rgb-.5)*.035);float c=clamp(-dot(rd,n),0.,1.),F=.05+.95*pow(1.-c,4.),rim=pow(1.-c,2.),aa=fwidth(vQ.y)+.0008;
        float l=max(dot(n,normalize(-vP)),0.),near=(.10+.60*l)*(1.+.7*beat)/(.55+dot(vP,vP)*.22)*lum;vec3 b=tint(vQ.x,vO);
        vec3 col=b*(.10+.38*rim)+lights(reflect(rd,n))*mix(vec3(.72,.54,1.),vec3(.96,.88,1.),rim)*(.12+1.1*F)+lights(refract(rd,n,.72))*vec3(.40,.26,.95)*.20+vec3(.40,.18,1.)*near*.62+veins(vO,vQ.y,aa)*1.3;
        float k=smoothstep(.0,.16,open);gl_FragColor=vec4(col*.66*k*dim,(.52+.30*rim)*k);}` }));
  shards.renderOrder = 3; g.add(shards); g.userData.shards = shards;

  // Всё, что внутри камня, рисуется поверх его передней грани, но честно прячется за башнями: глубину сдвигаем к зрителю на толщину камня
  const showGL = `vec4 show(vec4 m){float s=length(modelViewMatrix[0].xyz);vec4 q=projectionMatrix*m,z=projectionMatrix*vec4(m.xy,min(m.z+1.75*s*(1.+open),-.2),1.);q.z=z.z/z.w*q.w;return q;}`, inside = { ...additive };
  const add = (m, o) => { m.renderOrder = o; m.frustumCulled = false; g.add(m); return m; };
  // --- внутренние грани: второй камень вокруг души, видны рёбра и скользящие блики
  { const p = read('core'), geo = new T.BufferGeometry(); attr(geo, 'position', p, 3); attr(geo, 'e', read('coreE'), 1); geo.setIndex(new T.BufferAttribute(new Uint16Array(read('coreI')), 1)); const f = geo.toNonIndexed(); f.computeVertexNormals();
    g.userData.core = add(new T.Mesh(f, new T.ShaderMaterial({ uniforms: u, ...inside, side: T.DoubleSide, vertexShader: `attribute float e;uniform float open;varying float vE;varying vec3 vP,vN;${showGL}void main(){vE=e;vP=position;vN=normal;gl_Position=show(modelViewMatrix*vec4(position,1.));}`,
      fragmentShader: `precision highp float;varying float vE;varying vec3 vP,vN;uniform vec3 cam;uniform float open,dim,wake,beat;${lightGL}void main(){vec3 rd=normalize(vP-cam),n=normalize(vN);float s=dot(n,rd)>0.?-1.:1.;n*=s;float c=clamp(-dot(rd,n),0.,1.),aa=fwidth(vE)+.0008,w=.006+aa*.7;
        float k=(1.-smoothstep(.02,.24,open))*(s>0.?1.:.55);vec3 col=vec3(.46,.27,1.)*exp(-vE*vE/(w*w))*(.006/w*.6+.2)*(.30+.12*beat)*wake+lights(reflect(rd,n))*vec3(.62,.44,1.)*(.010+.30*pow(1.-c,3.5));gl_FragColor=vec4(col*k*dim*.70,1.);}` })), 2.2); }
  // --- душа без камня, когда он раскрыт
  const free = add(new T.Mesh(new T.SphereGeometry(1.95, 24, 16), new T.ShaderMaterial({ uniforms: u, ...inside, side: T.BackSide, vertexShader: `uniform float open;varying vec3 vP;${showGL}void main(){vP=position;gl_Position=show(modelViewMatrix*vec4(position,1.));}`,
    fragmentShader: `precision highp float;precision highp int;varying vec3 vP;uniform vec3 cam,to;uniform float dim;uniform int st;${lifeGL}${soulGL}void main(){${setLean}float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));gl_FragColor=vec4(soul(cam,normalize(vP-cam),99.,st,j)*1.5*wake*dim*smoothstep(.02,.24,open),1.);}` })), 2.5); g.userData.free = free;

  // --- нити света: ленты нужной толщины, по которым бегут импульсы. Тоньше точки экрана нить не становится, вместо этого гаснет
  const strip = (list, names) => { const n = list.reduce((a, l) => a + l.n * 2, 0), A = {}, ix = []; for (const [k, s] of Object.entries(names)) A[k] = new Float32Array(n * s); let v = 0;
    for (const l of list) { for (let i = 0; i < l.n; i++) for (const side of [-1, 1]) { const o = l.at(i, i / (l.n - 1), side); for (const k in names) A[k].set(o[k], v * names[k]); if (side > 0 && i < l.n - 1) ix.push(v - 1, v, v + 1, v + 1, v, v + 2); v++; } }
    const geo = new T.BufferGeometry(); for (const k in names) attr(geo, k, A[k], names[k]); geo.setIndex(new T.BufferAttribute(n > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); return geo; };
  const line = (o, names, path, light) => new T.Mesh(o, new T.ShaderMaterial({ uniforms: u, ...inside, side: T.DoubleSide,
    vertexShader: `attribute vec4 k;${names}uniform vec3 to;uniform float px;varying vec4 vK;varying float vA,vC;${lifeGL}${liftGL}${showGL}${path}
      void main(){${setLean}float w=wide();vec4 a=modelViewMatrix*vec4(path(0.),1.),b=modelViewMatrix*vec4(path(1.),1.);vec2 d=normalize(b.xy/-b.z-a.xy/-a.z+1e-7);float s=length(modelViewMatrix[0].xyz),r=w*s,one=-a.z/px*1.15;vA=min(1.,r/one);vA*=vA<1.?vA:1.;r=max(r,one);if(w<=0.)r=0.;
        vC=smoothstep(.10,.62,length((a.xy/-a.z-(modelViewMatrix*vec4(lean,1.)).xy/-(modelViewMatrix*vec4(lean,1.)).z)*-a.z/s));a.xy+=vec2(-d.y,d.x)*k.z*r;vK=k;gl_Position=show(a);}`,
    fragmentShader: `precision highp float;varying vec4 vK;varying float vA,vC;uniform float t,beat,think,lum,wake,dim,open;void main(){float s=vK.x,sd=vK.y,soft=max(0.,1.-vK.z*vK.z);${light}gl_FragColor=vec4(c*soft*vA*lum*(.82+.45*beat)*wake*dim,1.);}` }));
  const pulse = sp => `float f=fract(s*.9-t*${sp}*(.10+sd*.10)+sd*7.3),p=pow(f,7.);`;
  // разум: 375 нитей в поясе между душой и гранями. Перед самой душой нити тише, поэтому она всегда видна
  { const p = read('net'), n = read('netN'), sd = read('netS'), w = read('netW'), L = []; let s = 0; for (let i = 0; i < n.length; i++) { const b = s, m = n[i]; L.push({ n: m, at: (j, q, side) => { const e = Math.min(j + 1, m - 1), a = b + j, c = e === j ? b + j : b + e, h = e === j ? [2 * p[a * 3] - p[a * 3 - 3], 2 * p[a * 3 + 1] - p[a * 3 - 2], 2 * p[a * 3 + 2] - p[a * 3 - 1]] : p.slice(c * 3, c * 3 + 3); return { position: p.slice(a * 3, a * 3 + 3), nx: h, k: [q, sd[i], side, w[i]] }; } }); s += m; }
    g.userData.net = add(line(strip(L, { position: 3, nx: 3, k: 4 }), 'attribute vec3 nx;', `float wide(){return .0052*k.w*born(k.y,.3);}vec3 path(float h){return grown(drift(h>.5?nx:position,.16,.8));}`,
      `${pulse('2.2')}vec3 c=mix(vec3(.42,.22,1.),vec3(1.,.92,1.),min(p*1.4,1.))*(.42+p*2.2*(.25+think*1.6))*.86*mix(.34,1.,vC)*(1.-.35*open);`), 3.2); }
  // узлы разума: горят на пересечениях нитей
  { const geo = new T.BufferGeometry(), sd = read('nodeS'), w = read('nodeW'); attr(geo, 'position', read('node'), 3); attr(geo, 's', new Float32Array([...sd].flatMap((q, i) => [q, w[i]])), 2);
    g.userData.nodes = add(new T.Points(geo, new T.ShaderMaterial({ uniforms: u, ...inside, fragmentShader: pointFrag, vertexShader: `attribute vec2 s;uniform vec3 to;uniform float dim;varying vec3 vC;varying float vA;${lifeGL}${sizeGL}${showGL}
      void main(){${setLean}vec4 m=modelViewMatrix*vec4(grown(drift(position,.16,.8)),1.);gl_Position=show(m);float f,p=pow(fract(s.x*7.3-t*(.22+s.x*.22)),7.),b=born(s.x,.3);gl_PointSize=psize(s.y*4.4*b,-m.z,f);vC=mix(vec3(.60,.40,1.),vec3(1.,.94,1.),.35+.65*p);vA=f*b*(.55+p*(.6+think*1.5))*lum*wake*dim*.85;}` })), 3.3); }
  // тонкие нити самой души
  { const h = read('hair'), L = []; for (let i = 0; i < h.length; i += 4) L.push({ n: 97, at: (j, q, side) => ({ position: [q, 0, 0], k: [q, h[i + 2], side, h[i + 3]], z: [h[i], h[i + 1]] }) });
    add(line(strip(L, { position: 3, k: 4, z: 2 }), 'attribute vec2 z;', `float wide(){float s=k.x;return .046*k.w*pow(max(sin(s*3.14159),0.),.8)*(.65+1.3*pow(fract(s*1.3-t*.22-k.y),5.))*born(k.y,.25);}
      vec3 path(float h){float s=k.x+h*.01,y=(s-.5)*3.7,f=z.x*2.0944+y*1.75+t*(.38+k.y*.16),r=(.07+exp(-y*y*.62)*z.y)*(1.+.09*sin(t*.7+z.x*1.7));return grown(drift(vec3(cos(f)*r,y,sin(f)*r),.30,1.1));}`,
      `${pulse('1.3')}vec3 c=mix(vec3(.46,.20,1.),vec3(1.,.92,1.),min(p*1.4,1.))*(.75+p*3.6*(.35+think*1.2))*1.25;`), 3.1); }
  // связи: каждая грань соединена с душой, при раскрытии связь видна целиком
  { const fi = read('link'), sd = read('linkS'), w = read('linkW'), L = []; for (let i = 0; i < fi.length; i++) { const f = faces[fi[i]], q = fR[fi[i]]; L.push({ n: 25, at: (j, s, side) => ({ position: f.c.toArray(), ax: f.n.toArray(), rn: [q], k: [s, sd[i], side, w[i]] }) }); }
    g.userData.links = add(line(strip(L, { position: 3, ax: 3, rn: 1, k: 4 }), 'attribute vec3 ax;attribute float rn;', `float wide(){return .0095*k.w*(.03+.97*smoothstep(.02,.35,open));}
      vec3 path(float h){float s=min(k.x+h*.02,1.02),e=s*s*(3.-2.*s);vec3 c=position,p=mix(vec3(0.,c.y*.34,0.),c+ax*(away(rn)-.12),e);return p+(TX((p+vec3(k.y,0.,0.))*.028+vec3(0.,t*.003,k.y*9.)).rgb-.5)*sin(min(s,1.)*3.14159)*.75;}`,
      `${pulse('1.5')}vec3 c=mix(vec3(.46,.20,1.),vec3(1.,.92,1.),min(p*1.4,1.))*(.34+p*2.9*(.25+think*1.3))*.95;`), 3.4); }

  // --- космическая пыльца и огоньки жителей: чем больше выросла душа, тем больше огней
  const Q = read('dust'), qW = read('dustW'), qS = read('dustS'), qB = read('dustB'), nD = qS.length, pos = new Float32Array(nD * 3), at = new Float32Array(nD * 4);
  for (let i = 0; i < nD; i++) { pos.set([Q[i * 3], Q[i * 3 + 2], Q[i * 3 + 1]], i * 3); at.set([qW[i], qS[i], Math.floor(qS[i] * 6 * .9999), qB[i]], i * 4); }
  const pg = new T.BufferGeometry(); attr(pg, 'position', pos, 3); attr(pg, 'at', at, 4);
  const dots = add(new T.Points(pg, new T.ShaderMaterial({ uniforms: u, ...inside, fragmentShader: pointFrag,
    vertexShader: `attribute vec4 at;uniform vec3 to,tones[6];uniform float dim;varying vec3 vC;varying float vA;${lifeGL}${sizeGL}${showGL}
      void main(){float sd=at.y,a=-(position.z+t*(.05+.10*sd)/(.35+position.x)),r=position.x*(1.+open*1.5);vec3 p=vec3(cos(a)*r,position.y*(1.+open*.32)+.05*sin(t*.5+sd*40.),sin(a)*r);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=show(m);float f;gl_PointSize=psize(at.x*4.1,-m.z,f);
        float lit=smoothstep(sd-.04,sd+.02,grow*1.04)*wake;vC=mix(mix(vec3(.56,.38,1.),vec3(1.,.95,1.),fract(sd*57.)),tones[int(at.z+.5)],at.w>1.2?.35:.12);vA=f*min(at.w,1.6)*(.40+.70*pow(.5+.5*sin(t*(.5+sd*1.8)+sd*377.),3.))*lit*dim*(.50+.30*lum)*(1.+.5*open);}` })), 4);
  g.userData.dots = dots; g.userData.count = 46000;

  // --- луч-звезда из логотипа
  add(new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ uniforms: { ...u, sc: { value: 6 } }, ...inside,
    vertexShader: `uniform float sc,open;varying vec2 v;${showGL}void main(){v=position.xy*2.;vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);m.xy+=position.xy*sc*length(modelViewMatrix[0].xyz);gl_Position=show(m);}`,
    fragmentShader: `varying vec2 v;uniform float beat,wake,dim,grow;void main(){float d=length(v);vec2 a=abs(v);float s=exp(-a.x*150.)*exp(-a.y*5.5)*.40+exp(-a.y*170.)*exp(-a.x*7.)*.55;
      float g=.00042/(d*d+.0007)*smoothstep(.8,.1,d)+s*smoothstep(1.,.4,d)*(.55+.6*beat);gl_FragColor=vec4(mix(vec3(.62,.44,1.),vec3(1.,.95,1.),clamp(g,0.,1.))*g*wake*dim*(.35+.65*grow),1.);}` })), 5);

  // --- состояния. near: человек рядом или смотрит сотрудника; busy: AYRA занята делом
  const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt)); let mind = 0, next = 14, last = 0;
  g.userData.tick = (dt, time, near, busy) => {
    u.breath.value = .5 + .5 * Math.sin(time * .9); if (time > next) { mind = 1; next = time + 17 + 9 * Math.abs(Math.sin(time)); } if (mind && time > last) { last = time + 5; mind = mind > .5 ? .5 : 0; } // время от времени она задумывается сама
    const th = busy ? 1.35 : mind ? 1.1 : near ? .25 : .05, op = u.open.value; u.think.value = damp(u.think.value, Math.max(th, op * .7), 1.4, dt); u.aware.value = damp(u.aware.value, near || op > .1 ? 1 : 0, 1.8, dt);
    u.lum.value = damp(u.lum.value, op > .5 ? .72 : op > .02 ? 1.3 : near ? 1.10 : th > 1 ? .95 : .85, 1.8, dt); u.seam.value = damp(u.seam.value, op > .02 && op < .6 ? 1.5 : th > 1 ? .90 : near ? .75 : .45, 1.6, dt); u.to.value.copy(u.cam.value).setY(u.cam.value.y * .3).normalize();
  };
  // --- уровни графики: меняются только шаги расчёта и число частиц, форма, цвет, душа и сеть одинаковы
  const TIER = [[15, 1, .30], [22, 1, .55], [36, 2, .85], [54, 3, 1]];
  g.userData.tier = i => { const [st, bn, d] = TIER[Math.max(0, Math.min(3, i))]; u.st.value = st; u.bn.value = bn; pg.setDrawRange(0, Math.ceil(nD * d)); }; g.userData.tier(2);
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

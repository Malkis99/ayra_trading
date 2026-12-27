// Живое небо: звёзды, солнце, планеты, другие вселенные вдали, созвездия и падающие звёзды.
// Оно всё время обновляется: туманность перетекает в новую, звёзды собираются в новые фигуры.
import * as T from 'three';
import { U, rnd, additive, pointFrag, sizeGL, noise3D } from './crystal.js';
import { L } from './data.js';

const V = (x, y, z) => new T.Vector3(x, y, z), C = c => new T.Color(c), rad = Math.PI / 180, NT = { value: noise3D() }, ZM = { value: 1 }; // ZM: при сильном приближении звёзды остаются точками
export const dirOf = (az, el) => V(Math.sin(az * rad) * Math.cos(el * rad), Math.sin(el * rad), -Math.cos(az * rad) * Math.cos(el * rad));
const over = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
const TX = `uniform highp sampler3D nt;
#define TX(p) textureLod(nt,p,0.)
`;
// полотно, всегда повёрнутое к зрителю и бесконечно далёкое
const far = `uniform vec3 D;uniform float s;varying vec2 v;void main(){v=position.xy;vec3 r=normalize(cross(D,vec3(0.,1.,0.))),u=cross(r,D);gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+(D+(r*v.x+u*v.y)*s)*300.,1.);}`;
const card = (D, s, frag, u = {}, order = -9.5, mode = additive) => { const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { t: U.t, D: { value: D }, s: { value: Math.tan(s * rad) }, nt: NT, k: { value: 1 }, ...u }, ...mode, vertexShader: far, fragmentShader: `precision highp float;varying vec2 v;uniform float t,k;${TX}${frag}` })); m.frustumCulled = false; m.renderOrder = order; return m; };

// ---------- туманность: два слоя сменяют друг друга, каждый раз с новым узором и оттенком
const TINT = [[.52, .34, 1], [.24, .44, 1], [.92, .34, .80], [.20, .62, .86], [.70, .36, 1], [1, .46, .52]].map(c => V(...c));
export const skyGL = `uniform sampler2D env;uniform mat3 A,B;uniform vec3 ca,cb;uniform float w0,up;
      vec3 skyT(vec3 n){return texture2D(env,vec2(atan(n.z,n.x)/6.2831853+.5,asin(clamp(n.y,-1.,1.))/3.1415927+.5)).rgb;}
      vec3 tint(vec3 c,vec3 q,float h){float l=dot(c,vec3(.32,.36,.32));return mix(c,q*l*2.1,.62*h);}
      vec3 skyAt(vec3 n){float h=smoothstep(.04,.42,n.y);vec3 c=mix(tint(skyT(A*n),ca,h),tint(skyT(B*n),cb,h),w0);
        c=mix(vec3(dot(c,vec3(.32,.36,.32))),c,.86)*.64;c*=1.+up*(.30+.70*h); // небо тёмное и спокойное, цвет только в туманностях
        c*=mix(.42,1.,smoothstep(-.35,.02,n.y));                                // внизу космос глубже и темнее
        {float l=dot(c,vec3(.32,.36,.32));c=mix(c,vec3(.40,.30,1.)*l*1.45,.62*(1.-h));}return c+vec3(.0065,.0050,.0190)*exp(-abs(n.y)*8.)*(.8+.7*up);}`;
function dome() {
  const u = { env: U.env, A: { value: new T.Matrix3() }, B: { value: new T.Matrix3() }, ca: { value: TINT[0].clone() }, cb: { value: TINT[1].clone() }, w0: { value: 0 }, up: { value: 0 } };
  const m = new T.Mesh(new T.SphereGeometry(400, 48, 32), new T.ShaderMaterial({ uniforms: u, side: T.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);}',
    fragmentShader: `varying vec3 d;${skyGL}void main(){gl_FragColor=vec4(skyAt(normalize(d)),1.);}` }));
  m.frustumCulled = false; m.renderOrder = -10;
  const spin = M => { const e = new T.Euler((rnd() - .5) * .9, rnd() * 6.283, (rnd() - .5) * .9); M.setFromMatrix4(new T.Matrix4().makeRotationFromEuler(e)); }; let f = 0, n = 1;
  m.userData = { u, tick(dt) { // 55 секунд на один облик, затем слой, который сейчас не виден, получает новый
    const a = f; f = (f + dt / 110) % 1; const w = .5 - .5 * Math.cos(f * 6.28318); u.w0.value = w * w * (3 - 2 * w);
    if (a > f) { spin(u.B.value); u.cb.value.copy(TINT[n = (n + 1) % TINT.length]); } if (a < .5 && f >= .5) { spin(u.A.value); u.ca.value.copy(TINT[n = (n + 1) % TINT.length]); } } };
  spin(u.B.value); return m;
}

// ---------- звёзды: у каждой своя температура, вдоль неба тянется светлая река
function stars(lite) {
  const N = lite ? 5200 : 12500, p = [], c = [], s = [], hue = [C('#CFE0FF'), C('#F3EEFF'), C('#FFE6C4'), C('#C6B2FF'), C('#FFC9DC')], pole = V(.42, .62, .66).normalize(), d = V(0, 0, 0);
  for (let i = 0; i < N; i++) {
    do { d.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < .01); d.normalize();
    if (i < N * .42) { d.addScaledVector(pole, -d.dot(pole) * (.80 + .16 * rnd())).normalize(); }
    const b = rnd(), h = rnd(), q = hue[h < .4 ? 0 : h < .72 ? 1 : h < .84 ? 2 : h < .95 ? 3 : 4], m = b > .9965 ? 1.75 : b > .97 ? 1.0 : b > .82 ? .62 : .40; p.push(d.x, d.y, d.z); c.push(q.r, q.g, q.b); s.push(m, rnd(), b > .9965 ? 1 : 0);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('c', new T.Float32BufferAttribute(c, 3)); g.setAttribute('s', new T.Float32BufferAttribute(s, 3));
  const u = { t: U.t, px: U.px, up: { value: 0 }, zm: ZM }, m = new T.Points(g, new T.ShaderMaterial({ uniforms: u, ...additive,
    vertexShader: `attribute vec3 c,s;uniform float t,up,zm;varying vec3 vC;varying float vA,vS;${sizeGL}
      void main(){float a=t*.0022,q=cos(a),w=sin(a);vec3 d=position;d=vec3(d.x*q-d.z*w,d.y,d.x*w+d.z*q);vec4 m=viewMatrix*vec4(cameraPosition+d*300.,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(s.x*(1.+up*.35)*zm,300.,f)*(1.+s.z*2.6);
        float tw=.72+.28*sin(t*(.5+s.y*2.2)+s.y*60.)*(.6+.4*sin(t*.37+s.y*17.));vC=c;vS=s.z;vA=f*tw*(1.+up*.9)*mix(.55,1.,smoothstep(-.30,.02,d.y));}`,
    fragmentShader: `varying vec3 vC;varying float vA,vS;void main(){vec2 p=gl_PointCoord*2.-1.;float q=dot(p,p),g=(exp(-q*mix(11.,90.,vS))*1.25+exp(-q*3.2)*.10*(1.-vS*.88))*smoothstep(1.,.7,sqrt(q));
      g+=vS*(exp(-abs(p.x)*42.)*exp(-abs(p.y)*4.5)+exp(-abs(p.y)*42.)*exp(-abs(p.x)*4.5))*.30*smoothstep(1.,.5,sqrt(q));if(g<=.002)discard;gl_FragColor=vec4(vC*g*vA,1.);}` }));
  m.frustumCulled = false; m.renderOrder = -9.9; m.userData.u = u; return m;
}

// ---------- другие вселенные: спирали под разными углами, далеко-далеко
const uni = (D, size, tilt, roll, a, b, wind, sd) => card(D, size, `uniform vec3 a,b;uniform vec4 q;void main(){float cs=cos(q.y),sn=sin(q.y);vec2 p=mat2(cs,-sn,sn,cs)*v;float ed=q.x;vec2 g=vec2(p.x,p.y/ed);float r=length(g),h=length(p);
    float an=atan(g.y,g.x)-t*.012-q.z*log(r+.06),n=TX(vec3(cos(an)*.22,sin(an)*.22,log(r+.1)*.45+q.w)).r,m=TX(vec3(g*1.5+q.w,q.w)).g,f=TX(vec3(g*5.+q.w,q.w)).b;
    float arm=pow(.5+.5*cos(2.*an+(n-.5)*2.2),2.6),disk=exp(-r*3.6)*smoothstep(1.,.55,r),lane=smoothstep(.45,.75,m*.6+n*.4);
    float I=disk*(.16+1.25*arm*(.45+.9*f))*(1.-.5*lane*arm);I*=mix(1.,.55,smoothstep(.3,.08,ed)*smoothstep(.05,.0,abs(p.y))*step(.08,r));
    float core=exp(-h*h*190.)*1.1+exp(-length(vec2(p.x,p.y/max(ed,.42)))*13.)*.42;vec3 c=mix(a,b,smoothstep(.04,.55,r))*I*.95+mix(vec3(1.,.93,.86),a,.25)*core;
    float gr=TX(vec3(g*14.+q.w,.5)).r;c+=b*smoothstep(.80,.95,gr)*disk*arm*1.6;gl_FragColor=vec4(c*k,1.);}`, { a: { value: V(...a) }, b: { value: V(...b) }, q: { value: new T.Vector4(tilt, roll, wind, sd) } }, -9.7);

// ---------- Солнце: живая звезда. Поверхность кипит гранулами, темнеют пятна, светятся активные области,
// по краю поднимаются протуберанцы и магнитные петли, время от времени петля рвётся и улетает выбросом
const SM = 2.9; // поле вокруг диска в радиусах
const sunCard = (D, size) => { const far = 430, m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ ...over, uniforms: { t: U.t, nt: NT, k: { value: 1 }, C: { value: D.clone().multiplyScalar(far) }, s: { value: Math.tan(size * rad) * far * SM } },
  vertexShader: `uniform vec3 C;uniform float s;varying vec2 v;void main(){v=position.xy*${SM};vec3 d=normalize(C-cameraPosition),r=normalize(cross(d,vec3(0.,1.,0.))),u=cross(r,d);gl_Position=projectionMatrix*viewMatrix*vec4(C+(r*position.x+u*position.y)*s,1.);}`,
  fragmentShader: `precision highp float;varying vec2 v;uniform float t,k;${TX}
    float h(float n){return fract(sin(n*12.9898)*43758.5453);}
    float fb(vec3 p){return TX(p).r*.50+TX(p*2.13+.31).g*.27+TX(p*4.41+.67).b*.15+TX(p*9.07+.13).r*.08;}
    vec3 fire(float x){return x<.5?mix(vec3(.10,.008,.002),vec3(.86,.17,.018),smoothstep(0.,.5,x)):mix(vec3(.86,.17,.018),mix(vec3(1.,.52,.10),vec3(1.,.90,.66),smoothstep(.80,1.05,x)),smoothstep(.5,.80,x));}
    void main(){float r=length(v),fw=fwidth(r),o=max(r-1.,0.);vec2 e=v/max(r,1e-4);vec3 c=vec3(0.);float al=smoothstep(1.+fw,1.-fw,r);
      if(r<1.+fw){float z=sqrt(max(1.-r*r,0.));vec3 p=vec3(v,z);{float a=.32,s=sin(a),g=cos(a);p.xy=mat2(g,-s,s,g)*p.xy;}float lat=p.y;{float a=t*.012*(1.-.25*lat*lat),s=sin(a),g=cos(a);p.xz=mat2(g,-s,s,g)*p.xz;}
        vec3 w=vec3(TX(p*.30+t*.0016).rg,TX(p*.30+.5).b)-.5,q=p+w*.16;
        float big=fb(q*.15+vec3(0.,t*.0010,0.)),mid=fb(q*.52+w*.10-vec3(t*.0022,0.,0.));
        float gr=1.-abs(2.*TX(q*1.05+w*.25+vec3(0.,0.,t*.006)).r-1.),g2=1.-abs(2.*TX(q*2.3+vec3(t*.009,0.,0.)).g-1.),lod=clamp(1.4-fw*46.,0.,1.);
        float belt=smoothstep(.62,.30,abs(abs(lat)-.33)),act=smoothstep(.52,.70,TX(p*.105+vec3(.21,t*.0006,.4)).g)*belt;
        float sn=TX(p*.46+w*.05+vec3(.6,.1,t*.0009)).r+(TX(p*3.1).r-.5)*.055,sp=smoothstep(.745,.835,sn)*act,pen=smoothstep(.690,.765,sn)*act;
        float x=.52+(big-.5)*1.15+(mid-.5)*.95+(pow(gr,2.2)*.30-.13)*lod+(pow(g2,3.)*.20-.07)*lod;
        float th=pow(1.-abs(2.*TX(q*.21+vec3(.8,0.,t*.0012)).b-1.),16.);x-=th*.26*(1.-act);               // тёмные волокна
        float ve=pow(1.-abs(2.*TX(q*.62+w*.5+vec3(0.,t*.004,.2)).g-1.),7.);x+=act*(.05+.34*ve);           // яркие активные области
        x=mix(x,.30+.30*pow(g2,2.)+.10*gr,pen*.72);x=mix(x,.05+.05*gr,sp);
        // вспышка: раз в несколько секунд одна из активных областей разгорается двумя лентами
        float T=t*.085,F=fract(T),fl=smoothstep(0.,.06,F)*exp(-F*7.),n=floor(T);vec2 fp=vec2(h(n+3.)*1.1-.55,(h(n+7.)-.5)*.75);float fd=length(v-fp+w.xy*.10),rb=exp(-pow((dot(v-fp,vec2(cos(n),sin(n)))+w.x*.12),2.)*2600.)+exp(-pow((dot(v-fp,vec2(cos(n),sin(n)))-.05-.05*F+w.y*.12),2.)*2600.);
        float mu=mix(.40,1.,pow(z,.55));c=fire(clamp(x*mix(.80,1.06,mu),0.,1.05))*(.34+.62*x)*mu+vec3(1.,.90,.72)*fl*(exp(-fd*fd*60.)*.75+rb*exp(-fd*fd*70.)*1.5);
        c+=vec3(1.,.26,.05)*pow(1.-z,4.5)*.62;}
      // спикулы: короткая огненная щетина по краю
      float sh=.010+.034*pow(fb(vec3(e*1.9,t*.012)),2.);c+=vec3(1.,.34,.07)*exp(-o/sh)*step(1.-fw,r)*(1.-al)*1.05;
      if(r>1.-fw&&r<1.75){ // протуберанцы: плазма тянется вверх рваными языками там, где Солнце неспокойно
        float ac=smoothstep(.54,.74,TX(vec3(e*.115+.3,t*.0024)).g),hh=.05+.34*ac;vec3 q=vec3(e*.62,o*.17-t*.0045);q+=(TX(vec3(e*.17,o*.30-t*.005)).rgb-.5)*.10;
        float f=TX(q).r*.52+TX(q*2.2+.3).g*.31+TX(q*4.6).b*.17,de=smoothstep(.40,.74,f+(1.-o/hh)*.13)*exp(-o/hh*1.9)*ac;c+=mix(vec3(1.,.22,.045),vec3(1.,.70,.32),de)*de*1.35;
        for(int i=0;i<5;i++){float fi=float(i),T=t*(.020+.006*fi)+fi*.23,F=fract(T),n=floor(T)*7.1+fi*3.7,a=6.2831853*h(n),gw=smoothstep(0.,.38,F),br=smoothstep(.72,1.,F),R=(.085+.15*h(n+1.))*(1.+br*1.5),S=R*(.7+.9*h(n+2.))*(.25+.75*gw)*(1.+br*1.2);
          vec2 u=vec2(cos(a),sin(a)),p=vec2(dot(v,vec2(-u.y,u.x)),dot(v,u)-1.);p.y+=p.x*p.x*.5;p+=(TX(vec3(p*.42+n*.1,t*.008)).rg-.5)*(.045+.14*br)+(TX(vec3(p*1.6+n*.2,t*.012)).gb-.5)*.010;float an=atan(p.y/S,p.x/R),L=length(vec2(p.x/R,p.y/S)),st=.45+.55*pow(.5+.5*sin((L-1.)*74.+sin(an*2.+n)*2.2+TX(vec3(an*.10,n*.1,t*.004)).r*5.),1.6),fw2=fw/R;
          float ar=(exp(-pow((L-1.)*8.5,2.))*st+exp(-pow((L-.80)*13.,2.))*.35)*(.35+.95*TX(vec3(an*.16-t*.022,L*.9,n*.1)).r*1.4);ar*=smoothstep(-.02,.03,p.y)*smoothstep(0.,.12,F)*(1.-br)*(1.-br*.4);c+=mix(vec3(1.,.30,.07),vec3(1.,.82,.52),ar*.7)*ar*1.25;}
      }
      { // корона: мягкие потоки, без звёздных лучей; изредка в ней летит выброс
        float ry=fb(vec3(e*.20,o*.10-t*.0030)),r2=fb(vec3(e*.48,o*.16-t*.005)),co=exp(-o*5.0)*.30*(.6+.8*ry)+exp(-o*1.7)*.085*pow(ry*1.35,2.)*(.8+.4*r2);
        float T=t*.018+.35,F=fract(T),a=6.2831853*h(floor(T)+11.),R=.15+F*1.9,da=dot(e,vec2(cos(a),sin(a)));co+=exp(-pow((o-R*(.75+.25*da))*(9.-4.*F),2.))*smoothstep(.55,.98,da)*(1.-F)*smoothstep(0.,.1,F)*.15*(.4+r2*1.3);
        co*=smoothstep(${SM},1.7,r)*(1.-al);c+=mix(vec3(1.,.62,.30),vec3(.95,.42,.46),smoothstep(.1,1.4,o))*co;}
      gl_FragColor=vec4(max(c,0.)*k,al);}` })); m.frustumCulled = false; m.renderOrder = -9.6; return m; };

// ---------- планеты: шар с облаками, тень, светящийся край; у большой кольца
const planet = (D, size, l, o) => card(D, size * (o.ring ? 2.5 : 1.45), `uniform vec3 l,c1,c2,c3,at;uniform vec4 q;uniform float R,ring;
    float rg(float r){return smoothstep(1.32,1.40,r)*smoothstep(2.32,2.22,r)*(.35+.65*TX(vec3(r*1.9,.3,.7)).r+.35*(TX(vec3(r*6.7,.1,.2)).g-.5))*(1.-.85*smoothstep(.035,.0,abs(r-1.93)))*(1.-.6*smoothstep(.02,.0,abs(r-1.62)));}
    void main(){vec2 p=v*R;float rr=dot(p,p),r=sqrt(rr),fw=fwidth(r)*1.2,S=smoothstep(1.+fw,1.-fw,r);vec3 N=vec3(p,sqrt(max(1.-rr,0.)));
      float cs=cos(q.x),sn=sin(q.x);mat2 M=mat2(cs,-sn,sn,cs);vec3 n=N;n.xy=M*n.xy;float ct=cos(q.y),st=sin(q.y);n.yz=mat2(ct,-st,st,ct)*n.yz; // ось планеты
      float a=t*q.z;vec3 m=vec3(n.x*cos(a)-n.z*sin(a),n.y,n.x*sin(a)+n.z*cos(a));
      vec3 w=TX(m*vec3(.10,.22,.10)+q.w).rgb-.5,b=TX(vec3(m.x*.10,m.y*(.30+.55*step(.5,ring))+w.x*.05,m.z*.10)+q.w+.3).rgb,f=TX(m*vec3(.24,1.3,.24)+w*.22+q.w).rgb;
      float x=clamp(b.r*.62+f.g*.26+b.g*.12,0.,1.);vec3 c=mix(c1,c2,smoothstep(.22,.60,x));c=mix(c,c3,smoothstep(.42,.86,b.b*.7+f.r*.3)*.8);
      float d=dot(N,l),day=smoothstep(-.10,.62,d),fr=pow(1.-N.z,3.);
      vec3 col=c*(day*day*.95+.006)+at*fr*(smoothstep(-.35,.5,d)*.85)+at*exp(-pow((d+.02)*7.,2.))*.05;float al=S;
      if(ring>.5){vec3 A=vec3(sn*0.,ct,-st);A.xy=vec2(dot(vec2(A.x,A.y),vec2(cs,sn)),dot(vec2(A.x,A.y),vec2(-sn,cs))); // нормаль колец на экране
        float zz=-(p.x*A.x+p.y*A.y)/A.z;vec3 H=vec3(p,zz);float h=length(H),I=rg(h),front=step(0.,zz)+step(1.,r);front=min(front,1.);
        {float tt=-dot(N,A)/dot(l,A);vec3 g=N+l*tt;col*=1.-.62*rg(length(g))*step(0.,tt);} // тень колец на планете
        float along=dot(H,l),sh=smoothstep(1.03,.94,length(H-l*along))*step(along,0.);vec3 rc=mix(c2,vec3(.86,.90,1.),.55)*I*(1.-.93*sh)*.62;
        col=mix(col*S,rc+col*S*(1.-I*.8),front);al=max(S,I*.55*front);}
      else col*=S;
      float o=max(r-1.,0.);col+=at*exp(-o*17.)*(1.-S)*smoothstep(-.55,.8,dot(p/max(r,.01),l.xy)/max(length(l.xy),.01))*.55;
      gl_FragColor=vec4(max(col,0.)*k,al*k);}`, { l: { value: V(...l).normalize() }, c1: { value: V(...o.c[0]) }, c2: { value: V(...o.c[1]) }, c3: { value: V(...o.c[2]) }, at: { value: V(...o.at) }, q: { value: new T.Vector4(o.roll ?? .3, o.lean ?? .3, o.spin ?? .02, rnd()) }, R: { value: o.ring ? 2.5 : 1.45 }, ring: { value: o.ring ? 1 : 0 } }, -9.4, over);

// ---------- созвездия AYRA: [имя, смысл, точки, линии]
const mir = a => a.concat(a.map(([x, y]) => [-x, y]));
const SIGNS = [
  [L('Кристалл', 'The Crystal'), L('Сердце AYRA', 'The heart of AYRA'), [[0, 1], [-.55, .22], [0, .08], [.55, .22], [-.5, -.12], [0, -.26], [.5, -.12], [0, -1]], '01 02 03 12 23 14 25 36 45 56 47 57 67',
    L('Самое яркое созвездие. Говорят, первой на небе зажглась его верхняя звезда, а остальные встали вокруг неё сами, грань за гранью. Так же растёт характер: не сразу, а по одной грани.', 'The brightest constellation. They say its top star was the first to light up, and the others took their places around it, facet by facet. Character grows the same way: one facet at a time.'),
    L('Держись своего центра. Рынок меняется каждый день, а твои правила остаются.', 'Hold on to your centre. The market changes every day, your rules stay.')],
  [L('Бык', 'The Bull'), L('Сила роста', 'The strength of growth'), [...mir([[.98, .86], [.78, .36], [.34, .22], [.70, .02], [.27, -.40], [.15, -.84]]), [0, .10]], '01 12 23 24 45 67 78 89 8a ab 5b 2c 8c',
    L('Бык поднял рога и смотрит вперёд. На рынке так называют время роста: бык бьёт рогами снизу вверх. В созвездии он стоит спокойно, потому что сильному не нужно спешить.', 'The Bull raises its horns and looks ahead. On the market this is the name for a time of growth: a bull strikes upwards with its horns. In the sky it stands calm, because the strong have no need to hurry.'),
    L('Рост любит терпеливых. Не догоняй движение, дождись своего места.', 'Growth loves the patient. Do not chase the move, wait for your place.')],
  [L('Медведь', 'The Bear'), L('Терпение', 'Patience'), [[-1, .06], [-.76, .30], [-.60, .50], [-.30, .40], [.22, .46], [.70, .28], [.88, .10], [.58, -.16], [.70, -.72], [.02, -.10], [-.36, -.14], [-.28, -.72], [-.66, -.02]], '01 12 23 34 45 56 57 78 79 9a ab a3 ac c0',
    L('Медведь идёт медленно и никогда не бежит за добычей. На рынке его именем зовут время падения: медведь бьёт лапой сверху вниз. Зиму он пережидает и весной выходит сильным.', 'The Bear walks slowly and never runs after its prey. On the market it gives its name to a time of decline: a bear strikes downwards with its paw. It waits out the winter and comes back strong in spring.'),
    L('Не торговать тоже решение. Плохое время можно просто переждать.', 'Not trading is a decision too. A bad time can simply be waited out.')],
  [L('Весы', 'The Scales'), L('Риск и награда', 'Risk and reward'), [[0, .84], [-.76, .62], [.76, .42], [-1, -.06], [-.52, -.06], [.52, -.26], [1, -.26], [0, -.70], [-.32, -.82], [.32, -.82]], '01 02 13 14 34 25 26 56 07 78 79',
    L('Одна чаша Весов всегда чуть ниже другой. На ней лежит то, чем ты рискуешь, на второй то, что можешь получить. Пока чаши видны обе, выбор остаётся честным.', 'One pan of the Scales always hangs a little lower. It holds what you risk, the other holds what you may gain. As long as you can see both, the choice stays honest.'),
    L('Сначала посчитай, сколько можешь потерять. Потом решай, стоит ли входить.', 'First count how much you can lose. Then decide whether to enter.')],
  [L('Феникс', 'The Phoenix'), L('Начать заново', 'To begin again'), [...mir([[.32, .22], [.72, .56], [1, .96], [.80, .16], [.42, -.10], [.26, -.82]]), [0, .52], [0, .02], [0, -.44], [0, -1]], 'cd de ef 0d 01 12 23 34 4d 6d 67 78 89 9a ad 5e be',
    L('Феникс сгорает и поднимается из своего пепла. Его крылья раскрыты шире всех на этом небе, потому что он знает, каково падать.', 'The Phoenix burns and rises from its own ashes. Its wings are the widest in this sky, because it knows what it is to fall.'),
    L('Одна неудача не конец пути. Разбери её, запиши урок и начни заново.', 'One failure is not the end of the road. Take it apart, write down the lesson and begin again.')],
  [L('Компас', 'The Compass'), L('Свой план', 'Your own plan'), [[0, 1], [.19, .19], [1, 0], [.19, -.19], [0, -1], [-.19, -.19], [-1, 0], [-.19, .19], [0, 0]], '01 12 23 34 45 56 67 70 18 58',
    L('Четыре луча и одна звезда в середине. Компас не говорит, куда идти. Он показывает, где ты сейчас и туда ли смотришь.', 'Four rays and one star in the middle. The Compass does not tell you where to go. It shows where you are now and whether you look the right way.'),
    L('Открой план до того, как откроешь график. Чужое мнение не заменит твоё направление.', 'Open your plan before you open the chart. Someone else’s opinion cannot replace your direction.')],
  [L('Путь', 'The Path'), L('Шаг за шагом', 'Step by step'), [[-1, -.74], [-.62, -.16], [-.36, -.42], [.08, .26], [.34, -.02], [.88, .76], [.50, .74], [.90, .36]], '01 12 23 34 45 56 57',
    L('Линия идёт вверх, падает и снова поднимается. Издалека Путь похож на график, а вблизи на лестницу: у каждого спуска есть следующая ступень.', 'The line goes up, falls and rises again. From afar the Path looks like a chart, up close like a staircase: after every way down there is a next step.'),
    L('Смотри на весь путь, а не на один день. Важен следующий верный шаг.', 'Look at the whole path, not at one day. What matters is the next right step.')],
  [L('Ключ', 'The Key'), L('Знание', 'Knowledge'), [[-.28, .02], [-.45, .32], [-.79, .32], [-.96, .02], [-.79, -.28], [-.45, -.28], [.30, .02], [.62, .02], [.96, .02], [.62, -.32], [.96, -.38]], '01 12 23 34 45 50 06 67 78 79 8a',
    L('Ключ висит низко, его легко пропустить. Старые звездочёты считали, что он подходит к любой двери, но поворачивается только в руке того, кто учится.', 'The Key hangs low and is easy to miss. Old stargazers believed it fits every door, but turns only in the hand of the one who learns.'),
    L('Одна разобранная сделка учит больше, чем десять случайных.', 'One reviewed trade teaches more than ten random ones.')],
];
const M = 34, busy = new Set();
function figure(D, size, first, delay, hold) {
  const G = new T.Group(), A = new Float32Array(M * 2), B = new Float32Array(M * 2), S = new Float32Array(M * 3), u = { t: U.t, px: U.px, D: { value: D }, s: { value: Math.tan(size * rad) }, m: { value: 1 }, on: { value: 0 }, dr: { value: 0 }, up: { value: 0 }, zm: ZM };
  const base = 'uniform vec3 D;uniform float s;vec3 at(vec2 q){vec3 r=normalize(cross(D,vec3(0.,1.,0.))),u=cross(r,D);return cameraPosition+normalize(D+(r*q.x+u*q.y)*s)*298.;}';
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(M * 3), 3)); g.setAttribute('a', new T.BufferAttribute(A, 2)); g.setAttribute('b', new T.BufferAttribute(B, 2)); g.setAttribute('w', new T.BufferAttribute(S, 3));
  const pts = new T.Points(g, new T.ShaderMaterial({ uniforms: u, ...additive, fragmentShader: pointFrag, vertexShader: `attribute vec2 a,b;attribute vec3 w;uniform float t,m,up,zm;varying vec3 vC;varying float vA;${sizeGL}${base}
    void main(){float k=clamp(m*1.35-w.z*.35,0.,1.);k=k*k*(3.-2.*k);vec2 e=b-a,q=mix(a,b,k)+vec2(-e.y,e.x)*sin(k*3.1416)*.22;vec4 p=viewMatrix*vec4(at(q),1.);gl_Position=projectionMatrix*p;float f,z=mix(w.x,w.y,k);gl_PointSize=psize(z*zm,300.,f)*1.5;
      vC=mix(vec3(.72,.80,1.),vec3(1.,.96,.94),z*.5);vA=f*(.45+.75*up)*(.85+.15*sin(t*1.3+w.z*40.));}` }));
  const E = 20, lp = new Float32Array(E * 4), lq = new Float32Array(E * 2), lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(new Float32Array(E * 6), 3)); lg.setAttribute('a', new T.BufferAttribute(lp, 2)); lg.setAttribute('q', new T.BufferAttribute(lq, 1));
  const lin = new T.LineSegments(lg, new T.ShaderMaterial({ uniforms: u, ...additive, vertexShader: `attribute vec2 a;attribute float q;varying float x;${base}void main(){x=q;gl_Position=projectionMatrix*viewMatrix*vec4(at(a),1.);}`,
    fragmentShader: 'varying float x;uniform float dr,on,up,t;void main(){float a=smoothstep(dr,dr-.06,x)*on;gl_FragColor=vec4(vec3(.52,.60,1.)*a*(.11+.40*up)*(1.+3.*exp(-pow((x-dr)*22.,2.))*step(dr,1.02)),1.);}' }));
  pts.frustumCulled = lin.frustumCulled = false; pts.renderOrder = lin.renderOrder = -9.3; G.add(lin, pts);
  let n = first, clock = -delay, sign = null;
  const load = (i, now) => { // звёзды прежней фигуры перелетают в новую; лишние тускнеют и ждут рядом
    sign = SIGNS[i]; const P = sign[2], ix = c => parseInt(c, 16), ed = sign[3].split(' ');
    for (let j = 0; j < M; j++) { A[j * 2] = now ? (rnd() - .5) * 3 : B[j * 2]; A[j * 2 + 1] = now ? (rnd() - .5) * 2.4 : B[j * 2 + 1]; const on = j < P.length; B[j * 2] = on ? P[j][0] : (rnd() - .5) * 2.8; B[j * 2 + 1] = on ? P[j][1] : (rnd() - .5) * 2.4; S[j * 3] = now ? .3 : S[j * 3 + 1]; S[j * 3 + 1] = on ? (rnd() > .7 ? 1.75 : 1.15) : .34; S[j * 3 + 2] = rnd(); }
    lp.fill(0); lq.fill(9); ed.forEach((e, k) => { const a = P[ix(e[0])], b = P[ix(e[1])], x = b[0] - a[0], y = b[1] - a[1], q = Math.min(.3, .075 / Math.hypot(x, y)); lp.set([a[0] + x * q, a[1] + y * q, b[0] - x * q, b[1] - y * q], k * 4); lq.set([k / ed.length, (k + 1) / ed.length], k * 2); }); // линия не касается звезды
    for (const q of [g.attributes.a, g.attributes.b, g.attributes.w, lg.attributes.a, lg.attributes.q]) q.needsUpdate = true; u.m.value = 0; u.dr.value = 0;
  };
  busy.add(n); load(n, true); const c01 = x => Math.max(0, Math.min(1, x));
  G.userData = { u, D, size, get name() { return sign; }, shown: 0, hold: false, tick(dt, step) {
    clock = G.userData.hold ? Math.min(clock + dt, 6.8 + hold) : clock + dt; const c = clock; u.m.value = c01(c / 4.2); u.dr.value = c01((c - 3.4) / 3.2) * 1.08; const out = c01((c - 7 - hold) / 1.8); u.on.value = 1 - out; G.userData.shown = c01((c - 5) / 1.5) * (1 - out);
    if (c > 8.8 + hold) { busy.delete(n); do n = (n + step) % SIGNS.length; while (busy.has(n)); busy.add(n); load(n); clock = 0; } } };
  return G;
}

// ---------- падающие звёзды
function meteors() {
  const K = 8, n = 120, id = [], g = new T.BufferGeometry(), a = [], b = [], q = new Float32Array(K).fill(2), w = new Float32Array(K); for (let i = 0; i < K; i++) { a.push(V(0, 1, 0)); b.push(V(0, 1, 0)); for (let j = 0; j < n; j++) id.push(i, j / n, rnd()); }
  g.setAttribute('position', new T.Float32BufferAttribute(id, 3)); const u = { px: U.px, a: { value: a }, b: { value: b }, q: { value: q }, w: { value: w } };
  const m = new T.Points(g, new T.ShaderMaterial({ uniforms: u, ...additive, fragmentShader: pointFrag, vertexShader: `uniform vec3 a[${K}],b[${K}];uniform float q[${K}],w[${K}];varying vec3 vC;varying float vA;${sizeGL}
    void main(){int i=int(position.x+.5);float h=q[i],x=h-position.y*.34*smoothstep(0.,.3,h);vec3 d=normalize(mix(a[i],b[i],x));gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+d*296.,1.);float f,k=1.-position.y;gl_PointSize=psize(mix(.5,2.6,k*k)*w[i],300.,f);
      vC=mix(vec3(.50,.52,1.),vec3(1.,.97,.93),k*k);vA=f*k*k*smoothstep(0.,.10,h)*smoothstep(1.15,.72,h)*step(h,1.2)*1.25*w[i];}` }));
  m.frustumCulled = false; m.renderOrder = -9.2; let wait = 4, rain = 38, left = 0, from = V(0, 1, 0), s = 0;
  const fire = (c, burst) => { const i = s++ % K, o = burst ? from : c, A = o.clone().add(V(rnd() - .5, rnd() * .5, rnd() - .5).multiplyScalar(burst ? .55 : 1.0)).normalize(); A.y = Math.max(A.y, .30); A.normalize(); const side = V(0, 1, 0).cross(A).normalize(); const B = A.clone().addScaledVector(side, (rnd() < .5 ? -1 : 1) * (.22 + rnd() * .4)).add(V(0, -.16 - rnd() * .28, 0)).normalize(); B.y = Math.max(B.y, .03); a[i].copy(A); b[i].copy(B.normalize()); q[i] = 0; w[i] = .65 + rnd() * .75; };
  m.userData = { fire, tick(dt, look, sky) { for (let i = 0; i < K; i++) q[i] += dt / (.75 + w[i] * .5); wait -= dt; rain -= dt; if (wait < 0) { fire(look); wait = sky ? 1.6 + rnd() * 4.2 : 6 + rnd() * 9; } if (rain < 0 && sky) { left = 7; from.copy(look); from.y = Math.max(from.y, .5); rain = 45 + rnd() * 25; } if (left > 0 && rnd() < dt * 3.2) { fire(look, true); left--; } } };
  return m;
}

// ---------- северное сияние: тонкие занавеси у горизонта, то разгораются, то почти гаснут
function aurora(from, to, base, high, sd) {
  const g = new T.PlaneGeometry(1, 1, 150, 1), m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { t: U.t, nt: NT, k: { value: 0 }, z: { value: new T.Vector4(from, to, base, high) }, sd: { value: sd } }, ...additive, side: T.DoubleSide,
    vertexShader: `uniform float t,sd;uniform vec4 z;varying vec2 v;void main(){v=uv;float u=uv.x,a=mix(z.x,z.y,u)+4.6*sin(u*7.+t*.10+sd)+1.9*sin(u*17.-t*.16+sd*2.),e=z.z+2.2*sin(u*5.+t*.08+sd*3.)+uv.y*z.w*(.72+.28*sin(u*9.-t*.07+sd));
      vec2 r=vec2(a,e)*.0174533;vec3 d=vec3(sin(r.x)*cos(r.y),sin(r.y),-cos(r.x)*cos(r.y));gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+d*299.,1.);}`,
    fragmentShader: `precision highp float;varying vec2 v;uniform float t,k,sd;${TX}void main(){float u=v.x+sd,a=TX(vec3(u*1.1,t*.006,sd)).r,b=TX(vec3(u*3.4+a*.2,t*.011,sd+.4)).g,ray=TX(vec3(u*7.5+b*.10,t*.020,sd+.7)).b;
      float I=smoothstep(.0,.10,v.y)*(exp(-v.y*2.5)*.85+.15)*smoothstep(1.,.35,v.y)*(.25+.95*smoothstep(.35,.7,a))*(.45+.55*b+.65*pow(ray,2.2));I*=smoothstep(0.,.22,v.x)*smoothstep(1.,.74,v.x);
      vec3 c=mix(vec3(.10,.92,.62),vec3(.24,.48,1.),smoothstep(.05,.42,v.y));c=mix(c,vec3(.62,.26,.95),smoothstep(.32,.85,v.y));c+=vec3(.75,.20,.55)*exp(-v.y*26.)*.35;gl_FragColor=vec4(c*I*k,1.);}` }));
  m.frustumCulled = false; m.renderOrder = -9.65; return m;
}
const comet = D => card(D, 13, `void main(){vec2 p=v-vec2(-.70,-.34);float cs=.894,sn=.447;p=mat2(cs,-sn,sn,cs)*p;float x=max(p.x,0.),n=TX(vec3(p.x*.30-t*.012,p.y*1.6,.2)).r,w=.010+x*.085;
    float ion=exp(-abs(p.y)/(.005+x*.016))*exp(-x*2.1)*step(0.,p.x)*.75,dust=exp(-pow((p.y+x*x*.20)/w,2.))*exp(-x*2.7)*step(0.,p.x)*(.55+.8*n)*.55,h=length(p);
    vec3 c=vec3(.42,.66,1.)*ion+vec3(1.,.88,.74)*dust+vec3(.86,.95,1.)*(exp(-h*h*9000.)*2.4+exp(-h*34.)*.6);gl_FragColor=vec4(c*k*smoothstep(1.,.75,max(abs(v.x),abs(v.y))),1.);}`, {}, -9.6);
const cluster = (D, size) => card(D, size, `float h(float n){return fract(sin(n)*43758.5453);}void main(){vec3 c=vec3(0.);float mist=0.;for(int i=0;i<16;i++){float f=float(i);vec2 q=vec2(h(f*3.1+1.)+h(f*7.7)-1.,h(f*5.3+2.)+h(f*2.9)-1.)*.72;float d=length(v-q),b=.35+pow(h(f*9.1),3.)*1.3;c+=mix(vec3(.60,.76,1.),vec3(1.,.90,.82),step(.78,h(f*4.4)))*b*(exp(-d*d*5200.)*1.9+exp(-d*26.)*.22)*(.85+.15*sin(t*(.5+h(f)*1.5)+f));mist+=b*exp(-d*7.);}
    c+=vec3(.20,.34,.95)*mist*.085*(.5+TX(vec3(v*.5,.3)).r);gl_FragColor=vec4(c*k*smoothstep(1.,.7,length(v)),1.);}`, {}, -9.7);
const nebula = (D, size) => card(D, size, `void main(){vec2 p=v*vec2(1.,1.18);float r=length(p),a=atan(p.y,p.x),n=TX(vec3(cos(a)*.30,sin(a)*.30,r*.5+t*.002)).r,f=TX(vec3(p*1.6,.4)).g;float R=.50+(n-.5)*.10;
    float ring=exp(-pow((r-R)/(.105+.05*f),2.)),in2=smoothstep(R,.05,r)*.32,out2=exp(-pow((r-R-.17)/.13,2.))*.38*f;vec3 c=vec3(1.,.42,.40)*out2+mix(vec3(.22,.95,.86),vec3(1.,.70,.46),smoothstep(R-.10,R+.12,r))*ring*(.45+.7*f)+vec3(.24,.52,1.)*in2+vec3(1.)*exp(-r*r*2600.)*1.4;gl_FragColor=vec4(c*k*.85*smoothstep(1.,.8,r),1.);}`, {}, -9.7);
// глубокое поле: горсть совсем далёких вселенных
const deep = (D, size) => card(D, size, `float h(float n){return fract(sin(n)*43758.5453);}void main(){vec3 c=vec3(0.);for(int i=0;i<18;i++){float f=float(i)+3.;vec2 q=(vec2(h(f*3.7),h(f*8.3))*2.-1.)*.84,p=v-q;float a=h(f*5.1)*3.14,s=.018+.045*pow(h(f*6.6),2.),e=.22+.75*h(f*2.2);p=mat2(cos(a),-sin(a),sin(a),cos(a))*p;p.y/=e;float d=length(p)/s,u=h(f*1.7);
    vec3 b=u<.34?vec3(1.,.74,.54):u<.67?vec3(.62,.76,1.):vec3(.82,.64,1.);c+=b*(exp(-d*1.5)*.42+exp(-d*d*9.)*.8);}gl_FragColor=vec4(c*k*smoothstep(1.,.8,length(v)),1.);}`, {}, -9.7);

// Всё небо. mid — куда смотрит камера в режиме неба; на высоком экране предметы стоят друг над другом
export function buildSky(lite, tall, mid) {
  const G = new T.Group(), at = (a, e, ta = a, te = e) => (tall ? dirOf(mid + ta, te) : dirOf(mid + a, e)), sun = at(24, 9.5, 8, 10), D = dome(), S = stars(lite), Me = meteors();
  const ice = [.55, .78, 1], pearl = [.92, .86, 1], rose = [1, .62, .78], teal = [.34, .82, .92], peach = [1, .76, .58], vio = [.58, .40, 1];
  const uns = [uni(at(12, 39, 9, 55), 7, .52, .5, pearl, ice, 2.3, .13), uni(at(-49, 46, -34, 60), 4.6, .13, -.5, peach, rose, 2, .37), uni(at(78, 33, 58, 34), 6, .78, 1.2, rose, vio, 2.8, .61),
    uni(at(-118, 34), 9, .62, -.35, pearl, teal, 2.4, .83), uni(at(150, 47), 4, .30, .9, peach, vio, 2.1, .29), uni(at(-160, 24), 3, .9, 0, ice, pearl, 2.6, .47), uni(at(32, 57, 24, 50), 1.7, .22, .7, ice, vio, 2.2, .19), uni(at(128, 20), 2.2, .55, -.8, rose, peach, 2.4, .91), uni(at(172, 33), 2.6, .74, .3, teal, ice, 2.7, .57), uni(dirOf(tall ? -6 : -10, tall ? 10.5 : 13.6), 1.5, .4, .4, pearl, ice, 2.2, .71)];
  const pls = [planet(at(-26, 26, -6, 41), tall ? 4.6 : 6.2, [.80, -.10, .42], { ring: 1, roll: -.42, lean: .34, spin: .016, c: [[.40, .13, .30], [.98, .56, .50], [1, .86, .76]], at: [1, .55, .62] }),
    planet(at(1, 46, 11, 34), 1.5, [.85, -.42, .05], { roll: .2, lean: .2, spin: .01, c: [[.36, .38, .50], [.70, .72, .84], [.93, .93, 1]], at: [.55, .66, 1] }),
    planet(at(104, 38), 4.2, [-.72, -.05, .5], { roll: .5, lean: .35, spin: .02, c: [[.03, .16, .34], [.10, .52, .66], [.86, .97, 1]], at: [.34, .80, 1] }),
    planet(at(-150, 42), 2.8, [.62, -.30, .35], { roll: -.2, lean: .5, spin: .024, c: [[.16, .06, .36], [.44, .22, .86], [.90, .74, 1]], at: [.62, .46, 1] })];
  const figs = [figure(at(2, 23, 1, 24), tall ? 7.2 : 7.8, 0, 0, 24), figure(at(43, 30, 40, 44), 7.6, 1, 6, 27), figure(at(-72, 29, -44, 28), 7.8, 2, 11, 25), figure(at(135, 30), 8.4, 3, 3, 28), figure(at(-128, 56), 8, 5, 9, 26)];
  pls.push(planet(at(-12, 17, -13, 32), .62, [.80, -.10, .42], { roll: .1, lean: .1, spin: .01, c: [[.44, .30, .26], [.80, .62, .54], [1, .90, .82]], at: [1, .70, .62] }));
  const rare = [comet(at(-97, 21, 31, 17)), cluster(at(-88, 40, -26, 66), 5.2), nebula(at(116, 57, 110, 52), 2.4), deep(at(-6, 63, -2, 73), 9)], lights = [aurora(mid - 82, mid + 4, 3.5, 17, .2), aurora(mid - 74, mid - 6, 6, 21, 1.7), aurora(mid + 128, mid + 214, 4, 20, 3.1)]; let glow = 0;
  const Su = sunCard(sun, tall ? 3.4 : 5.2); G.add(D, S, ...uns, ...rare, ...lights, Su, ...pls, ...figs, Me); let up = 0;
  G.userData = { sun, figs, dome: D.userData.u, zoom: ZM, meteor: Me.userData.fire, tick(dt, look, sky) { up += ((sky ? 1 : 0) - up) * (1 - Math.exp(-1.6 * dt)); D.userData.u.up.value = S.userData.u.up.value = up; D.userData.tick(dt); Me.userData.tick(dt, look, sky); figs.forEach(f => { f.userData.u.up.value = up; f.userData.tick(dt, 3); }); [...uns, ...rare].forEach(m => { m.material.uniforms.k.value = .55 + .45 * up; });
    glow += dt; lights.forEach((m, i) => { const w = .5 + .5 * Math.sin(glow * .055 + 1.1 + i * 1.9); m.material.uniforms.k.value = (.10 + .34 * w * w) * (.45 + .55 * up); }); } };
  return G;
}

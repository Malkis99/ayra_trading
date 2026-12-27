// Горизонт: чёрная дыра вдали от миров. Свет за ней огибает её, поэтому дальний край диска поднимается над тенью.
// Один и тот же закон изгиба считается и для газа (в каждом пикселе), и для каждой частицы, поэтому они совпадают.
import * as T from 'three';
import { U, rnd, additive, pointFrag, sizeGL, noise3D } from './crystal.js';

const V = (x, y, z) => new T.Vector3(x, y, z), C = c => new T.Color(c), star = C('#DCCBFF'), lav = C('#A488FF'), vio = C('#7A4FEA'), ice = C('#B4C0FF'), gold = C('#FFC66B');
const K = .92, IN = 1.55, OUT = 9.4, FALL = 150, SPIN = 1.15; // изгиб, края диска (в радиусах тени), сколько секунд частица падает, скорость вращения

const lens = `uniform vec3 O;uniform mat3 B;uniform float R;
  vec3 lens(vec3 P,float side,out float ok){vec3 c=(cameraPosition-O)/R;float D=length(c);vec3 w=-c/D;float z=dot(P,w);vec3 q=P-w*z;ok=1.;
    if(z<=0.){if(side<0.)ok=0.;return P;}
    float m=D/(D+z),l=length(q),be=l*m,s=sqrt(be*be+4.*${K}*z*m),b=side>0.?(be+s)*.5:(s-be)*.5;vec3 e=q/max(l,1e-4);
    ok=smoothstep(1.,1.05,b)*(side>0.?1.:.55*smoothstep(3.,1.1,b));return e*side*b;}
  // орбита сужается: q=1 внешний край, q=0 горизонт
  vec3 path(float q,float a0,float y,out float r){r=${IN * .86}+${(OUT - IN * .86).toFixed(3)}*q;float a=a0+${(2 * FALL * SPIN / (OUT - IN * .86)).toFixed(3)}/sqrt(r);return vec3(cos(a)*r,y,sin(a)*r);}
  float band(float r){return .10+.90*smoothstep(-.25,.85,sin(r*2.35+.6)+.55*sin(r*5.3+1.)+.35*sin(r*11.7));}`;
const beam = `float beam(vec3 v,vec3 view){return pow(1./(1.-.40*dot(v,view)),2.6);}`; // сторона, летящая к нам, ярче

export function buildHole(lite, pos, R, face) {
  const G = new T.Group(), k = { value: 0 }, flash = { value: 0 }, go = { value: 2 }, O = { value: pos.clone() };
  // диск наклонён к AYRA и немного по крену
  const toward = V(-pos.x, 0, -pos.z).normalize(), n = V(0, 1, 0).applyAxisAngle(V(0, 1, 0).cross(toward).normalize(), face).applyAxisAngle(toward, -.13).normalize(), x = V(1, 0, 0).addScaledVector(n, -n.x).normalize(), z = x.clone().cross(n);
  const B = { value: new T.Matrix3().set(x.x, n.x, z.x, x.y, n.y, z.y, x.z, n.z, z.z) }, base = { t: U.t, px: U.px, k, O, B, R: { value: R } };

  // тень, искривлённое небо, газ и кольцо света
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { ...base, env: U.env, nt: { value: noise3D() }, flash }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `uniform vec3 O;uniform float R;varying vec3 w;void main(){vec3 f=normalize(cameraPosition-O),r=normalize(cross(vec3(0.,1.,0.),f)),u=cross(f,r);w=O+(r*position.x+u*position.y)*R*11.5;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `precision highp float;varying vec3 w;uniform vec3 O;uniform mat3 B;uniform float R,t,k,flash;uniform sampler2D env;uniform highp sampler3D nt;
      #define TX(p) textureLod(nt,p,0.)
      ${beam}
      float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      vec3 swirl(float r,float a,float sh){ // течение закручивается и втягивается внутрь; две фазы сменяют друг друга без рывка
        vec3 s=vec3(0.);for(int i=0;i<2;i++){float f=fract(t*.045+float(i)*.5),g=1.-abs(2.*f-1.),an=a-(f-.5)*22.*${SPIN}*pow(r,-1.5)-t*.05+float(i)*2.1,l=log(r)+f*.16;vec2 e=vec2(cos(an+l*2.6),sin(an+l*2.6));
          vec3 A=TX(vec3(e*.20,l*.85)).rgb,b=TX(vec3(e*.42+A.xy*.05,l*2.6)).rgb${lite ? ',c=b.gbr' : ',c=TX(vec3(e*.95+b.xy*.05,l*7.)).rgb'};s+=(A*.42+b*.35+c*.23)*g;}return s;}
      float dens;vec3 gas(vec3 H,vec3 d){dens=0.;float r=length(H);if(r>${OUT + 1.2}||r<1.2)return vec3(0.);vec3 q=H*B;float a=atan(q.z,q.x);vec3 s=swirl(r,a,0.);
        float fil=pow(clamp(1.-abs(2.*s.r-1.),0.,1.),5.),cl=smoothstep(.36,.68,s.g),ed=smoothstep(${IN * .84},${IN * 1.25},r)*smoothstep(${OUT + 1.},${OUT * .5},r);
        float I=ed*(.62*pow(r/1.9,-1.9)+.055)*(.25+1.0*cl+1.3*fil)*(.55+.45*smoothstep(-.4,.8,sin(r*2.35+.6)+.5*sin(r*5.3+1.)));
        vec3 c=mix(vec3(.76,.58,1.),vec3(.48,.30,1.),smoothstep(1.6,3.,r));c=mix(c,vec3(.30,.15,.92),smoothstep(2.6,6.2,r));
        vec3 v=normalize(cross(B[1],H))*-1.;dens=clamp(I*2.2,0.,1.);return c*I*.44*beam(v*pow(r/1.6,-.5),-d);}
      void main(){vec3 c=(cameraPosition-O)/R,d=normalize(w-cameraPosition);float t0=-dot(c,d);vec3 b3=c+d*t0;float b=length(b3);
        vec3 d2=d-b3/b*${K}/b;float fw=fwidth(b),S=smoothstep(1.-fw,1.+fw*1.5,b);vec3 L=vec3(0.),Fr=vec3(0.);float cov=0.;
        float dn=dot(d,B[1]),tp=-dot(c,B[1])/dn;if(tp>0.&&tp<t0){Fr=gas(c+d*tp,d);cov=dens;}
        float tq=-dot(b3,B[1])/dot(d2,B[1]);if(tq>0.)L+=gas(b3+d2*tq,d)*S;
        // кольцо фотонов и мягкое сияние
        float e=max(b-1.,0.);L+=(vec3(.93,.88,1.)*(exp(-pow((b-1.045)/(.018+fw),2.))*1.1+exp(-pow((b-1.13)/.05,2.))*.12)+vec3(.46,.28,1.)*(.16*exp(-e*2.6)+.045*exp(-e*.75)))*S*(1.+2.6*flash);
        // небо и звёзды за дырой растянуты вокруг неё
        vec3 q=normalize(d2);vec3 sky=texture2D(env,vec2(atan(q.z,q.x)/6.2831853+.5,asin(clamp(q.y,-1.,1.))/3.1415927+.5)).rgb;
        vec2 sp=vec2(atan(q.z,q.x),asin(clamp(q.y,-1.,1.)))*46.,id=floor(sp),fr=fract(sp)-.5;float h=h2(id);if(h>.90){vec2 o=(vec2(h2(id+7.),h2(id+3.))-.5)*.6;sky+=vec3(.85,.78,1.)*exp(-dot(fr-o,fr-o)*260.)*(h-.90)*9.;}
        L=L*(1.-cov*.88)+Fr;sky*=1.-cov;
        float m=smoothstep(3.6,1.15,b)*S,edge=smoothstep(11.4,8.,b);
        gl_FragColor=vec4(max((L*edge+sky*m)*k,0.),max(m,1.-S)*k);}` }));
  quad.frustumCulled = false; quad.renderOrder = -5; G.add(quad);

  // частицы диска: главное изображение и второе, обогнувшее дыру снизу
  const N = lite ? 21000 : 62000, p = new Float32Array(N * 4), c = new Float32Array(N * 3), s = new Float32Array(N * 2), col = new T.Color(), n3 = () => rnd() + rnd() + rnd() - 1.5;
  for (let i = 0; i < N; i++) { const e = rnd(), b = rnd(); p.set([rnd(), rnd() * 6.283, n3(), rnd()], i * 4); col.copy(e < .45 ? star : e < .72 ? lav : e < .84 ? ice : vio); col.toArray(c, i * 3); s.set([b > .9965 ? .105 : b > .95 ? .044 : .0205, rnd()], i * 2); }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute('q', new T.BufferAttribute(p, 4)); geo.setAttribute('c', new T.BufferAttribute(c, 3)); geo.setAttribute('s', new T.BufferAttribute(s, 2));
  const dots = side => { const m = new T.Points(geo, new T.ShaderMaterial({ uniforms: { ...base, side: { value: side } }, ...additive, fragmentShader: pointFrag,
    vertexShader: `attribute vec4 q;attribute vec3 c;attribute vec2 s;uniform float t,k,side;varying vec3 vC;varying float vA;${sizeGL}${lens}${beam}
      void main(){float f=fract(q.x-t/${FALL}.),r,ok;vec3 l=path(f,q.y,q.z*(.012+.020*f*f*${OUT}),r);float bd=band(r);
        vec3 P=B*l,v=normalize(cross(B[1],P))*-1.,o=lens(P,side,ok);vec3 W=O+o*R;vec4 m=viewMatrix*vec4(W,1.);gl_Position=projectionMatrix*m;
        float g;gl_PointSize=psize(s.x*R,-m.z,g);float mx=6.*px/1200.;gl_PointSize=min(gl_PointSize,mx);
        vC=mix(c,vec3(.80,.63,1.),smoothstep(3.,1.6,r)*.7);
        vA=ok*g*k*step(q.w,.10+.90*bd)*(.35+.65*bd)*(.42+.55*pow(r/1.7,-1.25))*smoothstep(0.,.03,f)*smoothstep(1.,.86,f)*beam(v*pow(r/1.6,-.5),normalize(cameraPosition-W))*(.8+.2*sin(t*(.6+s.y*2.)+s.y*50.));}` }));
    m.frustumCulled = false; m.renderOrder = -4; return m; };
  G.add(dots(1), dots(-1));

  // тонкие линии орбит
  const M = lite ? 34 : 74, Q = lite ? 170 : 260, lp = [], la = [];
  for (let i = 0; i < M; i++) { const r = IN * 1.12 + (OUT * .97 - IN) * Math.pow((i + rnd()) / M, .9), a = rnd() * 6.283, l = 1.6 + rnd() * 4.4, h = rnd(), y = n3() * .02 * r; for (let j = 0; j < Q; j++) for (const u of [j, j + 1]) { lp.push(r, a + u / Q * l, y); la.push(u / Q, h); } }
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3)); lg.setAttribute('s', new T.Float32BufferAttribute(la, 2));
  const lines = new T.LineSegments(lg, new T.ShaderMaterial({ uniforms: base, ...additive, fragmentShader: 'varying vec4 v;void main(){gl_FragColor=vec4(v.rgb*v.a,1.);}',
    vertexShader: `attribute vec2 s;uniform float t,k;varying vec4 v;${lens}${beam}
      void main(){float r=position.x*(1.-.07*s.x),a=position.y+t*${SPIN}*pow(position.x,-1.5),ok;vec3 P=B*vec3(cos(a)*r,position.z,sin(a)*r);vec3 V=normalize(cross(B[1],P))*-1.;vec3 W=O+lens(P,1.,ok)*R;gl_Position=projectionMatrix*viewMatrix*vec4(W,1.);
        v=vec4(mix(vec3(.80,.68,1.),vec3(.45,.28,1.),smoothstep(2.,7.,r)),ok*k*.46*(.35+.65*s.y)*sin(3.1416*s.x)*pow(r/1.7,-.55)*beam(V*pow(r/1.6,-.5),normalize(cameraPosition-W)));}` }));
  lines.frustumCulled = false; lines.renderOrder = -4; G.add(lines);

  // то, что отпустил житель: золотая горсть света уходит по спирали внутрь
  const E = 1500, ep = new Float32Array(E * 3), es = new Float32Array(E * 2); for (let i = 0; i < E; i++) { ep.set([rnd(), n3() * .10, n3() * .05], i * 3); es.set([rnd() > .97 ? .10 : .034, rnd()], i * 2); }
  const eg = new T.BufferGeometry(); eg.setAttribute('position', new T.BufferAttribute(ep, 3)); eg.setAttribute('s', new T.BufferAttribute(es, 2));
  const gift = new T.Points(eg, new T.ShaderMaterial({ uniforms: { ...base, go, a0: { value: 0 } }, ...additive, fragmentShader: pointFrag,
    vertexShader: `attribute vec2 s;uniform float t,k,go,a0;varying vec3 vC;varying float vA;${sizeGL}${lens}
      void main(){float u=clamp(go*1.35-position.x*.35,0.,1.),q=1.-u*u*(1.6-.6*u),r=1.2+6.2*q,ok;float a=a0+position.y*(.5+q)-9.*(1.-sqrt(q+.02));vec3 P=B*vec3(cos(a)*r,position.z*r*.5,sin(a)*r);vec3 W=O+lens(P,1.,ok)*R;vec4 m=viewMatrix*vec4(W,1.);gl_Position=projectionMatrix*m;float g;gl_PointSize=min(psize(s.x*R,-m.z,g),9.*px/1200.);
        vC=mix(vec3(1.,.97,1.),vec3(${gold.r.toFixed(3)},${gold.g.toFixed(3)},${gold.b.toFixed(3)}),smoothstep(1.4,4.,r));vA=ok*g*k*1.5*smoothstep(0.,.06,u)*smoothstep(1.,.95,u);}` }));
  gift.frustumCulled = false; gift.renderOrder = -4; gift.visible = false; G.add(gift);

  G.userData = { k, go, pos, R, n,
    give: cam => { const d = cam.clone().sub(pos).applyMatrix3(B.value.clone().transpose()); gift.material.uniforms.a0.value = Math.atan2(d.z, d.x) + 1.1; go.value = 0; gift.visible = true; },
    tick: dt => { if (go.value < 1.2) { go.value += dt / 6.5; if (go.value > .62 && go.value < 1) flash.value += (1 - flash.value) * Math.min(1, dt * 1.6); if (go.value >= 1.2) gift.visible = false; } if (go.value >= 1) flash.value *= Math.exp(-dt * 1.1); } };
  return G;
}

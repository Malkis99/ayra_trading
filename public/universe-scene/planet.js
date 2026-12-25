// Планета AYRA Trading: материки сложены из ценовых уровней, как карта ликвидности.
// Золотые огни — города-биржи, дуги между ними — сделки, которые идут без остановки.
import * as T from 'three';
import { edgeGL } from './gate.js';
import { U, rnd, flowLines, pointFrag, additive, sizeGL } from './crystal.js';

const V = (x, y, z) => new T.Vector3(x, y, z), HUBS = 13;
const noise = `float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
 float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
 float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<7;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;

// Поверхность считается один раз: r высота, g огни городов, b мелкий рельеф, a плотность города
function bake(renderer, hubs, w) {
  const rt = new T.WebGLRenderTarget(w, w / 2, { type: T.HalfFloatType, wrapS: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, depthBuffer: false });
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { hub: { value: hubs } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `precision highp float;varying vec2 v;uniform vec3 hub[${HUBS}];${noise}
      void main(){float a=(v.x-.5)*6.2831853,b=(v.y-.5)*3.1415927;vec3 d=vec3(cos(b)*cos(a),sin(b),cos(b)*sin(a));
        vec3 q=vec3(fb(d*1.6+3.),fb(d*1.6+9.2),fb(d*1.6+5.7));float h=fb(d*2.1+q*1.5+4.),fine=fb(d*11.+q*4.),near=0.,wide=0.;
        for(int i=0;i<${HUBS};i++){float k=1.-dot(d,hub[i]);near+=exp(-k*420.);wide+=exp(-k*46.);h+=.085*exp(-k*20.);}
        h+=(fine-.5)*.07;float den=clamp(near*1.1+wide*.42*smoothstep(.42,.62,fine)+.10*smoothstep(.60,.72,fb(d*5.+31.)),0.,1.)*smoothstep(.555,.585,h);
        // огни: точки на мелкой сетке, гуще к центру города
        float L=0.;for(int s=0;s<2;s++){float S=s==0?95.:52.;vec3 x=d*S,c=floor(x);float m=9.,id=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){vec3 g=c+vec3(i,j,k);vec3 o=vec3(h3(g+1.3),h3(g+7.7),h3(g+13.1));vec3 e=normalize(g+.15+o*.7)*S-x;float l=dot(e,e);if(l<m){m=l;id=h3(g+21.);}}
          L+=exp(-m*(s==0?26.:42.))*step(id,den*(s==0?1.15:.55))*(s==0?1.:1.5);}
        gl_FragColor=vec4(h,L,fine,den);}` }));
  const s = new T.Scene(); s.add(q); const was = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(s, new T.Camera()); renderer.setRenderTarget(was); q.geometry.dispose(); q.material.dispose(); return rt.texture;
}

export function buildPlanet(renderer, R, lite, gate) {
  // города разнесены по шару
  const hubs = []; for (let i = 0; i < HUBS; i++) { const y = .78 - 1.45 * (i + .5) / HUBS, a = i * 2.399963 + rnd() * .5, q = Math.sqrt(1 - y * y); hubs.push(V(Math.cos(a) * q, y, Math.sin(a) * q)); }
  const g = new T.Group(), tex = bake(renderer, hubs, lite ? 2048 : 4096);
  const surf = new T.Mesh(new T.SphereGeometry(R, lite ? 128 : 224, lite ? 80 : 144), new T.ShaderMaterial({ uniforms: { t: U.t, m: { value: tex }, env: U.env, ...gate.u },
    vertexShader: `varying vec3 o,w;varying mat3 M;uniform sampler2D m;uniform float R;
      void main(){o=normalize(position);float h=textureLod(m,vec2(atan(o.z,o.x)/6.2831853+.5,asin(clamp(o.y,-1.,1.))/3.1415927+.5),3.).r;vec4 q=modelMatrix*vec4(o*R*(1.+.16*clamp(h-.56,0.,.22)),1.);w=q.xyz;M=mat3(modelMatrix);gl_Position=projectionMatrix*viewMatrix*q;}`,
    fragmentShader: `precision highp float;varying vec3 o,w;varying mat3 M;uniform sampler2D m,env;uniform float t,wave;${edgeGL}
      const float SEA=.56,LV=30.;
      vec2 uvOf(vec3 d){return vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5);}
      vec4 at(vec3 d,vec2 a,vec2 b){return textureGrad(m,uvOf(d),a,b);}
      float ter(float h){float x=max(h-SEA,0.)*LV;return (floor(x)+smoothstep(.62,1.,fract(x))+fract(x)*.25)/LV;} // террасы — уровни цены
      float ln(float x,float h,float a){return smoothstep(h+a,max(h-a,0.),abs(x))*min(1.,2.*h/a);}
      vec3 sky(vec3 d){return textureLod(env,uvOf(d),0.).rgb*3.;}
      void main(){vec3 d=normalize(o),v=normalize(cameraPosition-w),s0=normalize(M*d);float ga=acos(clamp(dot(s0,pw),-1.,1.)),gk=ga-edge(atan(dot(s0,e2),dot(s0,e1)));if(po>.001&&gk<0.)discard;vec2 u=uvOf(d),a=dFdx(u),b=dFdy(u);a.x=fract(a.x+.5)-.5;b.x=fract(b.x+.5)-.5;
        vec4 q=at(d,a,b);float px=length(fwidth(d))+1e-5,e=max(.0035,px*1.2);vec3 T=normalize(cross(vec3(0.,1.,.001),d)),B=cross(d,T);
        float h=q.r,land=smoothstep(SEA-.002,SEA+.002,h),hT=at(normalize(d+T*e),a,b).r,hB=at(normalize(d+B*e),a,b).r,h0=ter(h);
        vec3 N=normalize(d-(T*(ter(hT)-h0)+B*(ter(hB)-h0))/e*.62*land),n=normalize(M*N),s=normalize(M*d);
        vec3 l=normalize(-w+vec3(0.,1.2,0.)),f=normalize(vec3(v.x,.9,v.z)+cross(vec3(0.,1.,0.),v)*-.9);
        float df=max(dot(n,l),0.),fl=max(dot(n,f),0.),day=smoothstep(-.35,.7,dot(s,l)),co=clamp(dot(s,v),0.,1.),fr=pow(1.-co,4.);
        // океан: чёрное зеркало с сеткой графика
        vec3 r=reflect(-v,s);vec3 C=vec3(.004,.0025,.016)+vec3(.010,.005,.050)*(.3+day)+sky(r)*(.10+.9*fr)+vec3(.62,.48,1.)*(pow(max(dot(r,f),0.),90.)*.9+pow(max(dot(r,l),0.),24.)*.35);
        {vec2 k=vec2(atan(d.z,d.x),asin(clamp(d.y,-1.,1.)))/6.2831853*vec2(36.,36.);vec2 w1=vec2(length(vec2(a.x,b.x))*36.,length(vec2(a.y,b.y))*18.)*1.1+1e-5;vec2 z=fract(k+.5)-.5;
          float gr=max(ln(z.x,.010,w1.x)*smoothstep(.12,.3,1.-abs(d.y)),ln(z.y,.010,w1.y));C+=vec3(.26,.16,.72)*gr*.22;}
        // мелководье и берег
        float sh=exp(-max(SEA-h,0.)*58.);C+=vec3(.10,.045,.42)*sh*.22;
        // суша: чем выше уровень, тем светлее
        float x=(h-SEA)*LV,lv=clamp(x/7.,0.,1.),ax=fwidth(h)*LV+1e-4,id=floor(x+.5);
        vec3 L=mix(vec3(.030,.012,.120),vec3(.30,.19,.72),lv*lv)*(.10+1.15*df+.75*fl)*(.75+.6*q.b);
        L+=vec3(.70,.58,1.)*pow(max(dot(reflect(-l,n),v),0.),18.)*.22;
        float big=step(abs(mod(id,4.)),.5),c=ln(x-id,.030+.03*big,ax)*smoothstep(2.2,.5,ax);L+=mix(vec3(.30,.17,.95),vec3(.72,.58,1.),big)*c*(.26+.34*big)*(.7+.3*sin(h*70.-t*1.3));
        C=mix(C,L,land);C+=vec3(.66,.48,1.)*ln((h-SEA)*LV,.05,ax)*.55; // светящийся берег
        // города
        float tw=.82+.18*sin(t*2.+q.b*90.);C+=vec3(1.,.66,.27)*q.g*1.5*tw*(1.15-.45*day)+vec3(1.,.52,.18)*q.a*q.a*.16;
        // атмосфера
        C+=vec3(.36,.20,1.)*pow(1.-co,2.6)*(.22+1.25*day)+vec3(.74,.62,1.)*pow(1.-co,9.)*(.25+1.2*day);
        // волна пробуждает города, кора у разлома трескается и светится
        if(wave>0.){float wv=exp(-(ga-wave*3.)*(ga-wave*3.)*30.)*smoothstep(1.,.55,wave);C=C*(1.+2.2*wv)+vec3(.30,.16,.95)*wv*(.10+.5*c*land);}
        if(po>.001){float op=smoothstep(0.,.12,po),cr=smoothstep(.022,.0,abs(q.b-.5))+smoothstep(.016,.0,abs(q.b-.42));
          C+=mix(vec3(.38,.18,1.),vec3(1.,.93,1.),exp(-gk*70.))*(exp(-gk*70.)*.75+exp(-gk*10.)*.10)*op+vec3(.72,.52,1.)*cr*exp(-gk*6.)*op*.8;}
        gl_FragColor=vec4(C,1.);}` }));
  g.add(surf);
  // сделки: дуги между городами и столбы света на биржах
  const p = [], at = [], seg = 40, pairs = new Set();
  hubs.forEach((h, i) => [...hubs.keys()].filter(j => j !== i).sort((a, b) => h.distanceTo(hubs[a]) - h.distanceTo(hubs[b])).slice(0, 3).forEach(j => pairs.add(i < j ? i + '_' + j : j + '_' + i)));
  for (const k of pairs) {
    const [i, j] = k.split('_').map(Number), A = rnd() < .5 ? hubs[i] : hubs[j], B = A === hubs[i] ? hubs[j] : hubs[i], an = A.angleTo(B), sd = rnd(), up = .05 + an * .16;
    const pt = s => A.clone().multiplyScalar(Math.sin((1 - s) * an)).addScaledVector(B, Math.sin(s * an)).normalize().multiplyScalar(R * (1.035 + up * Math.sin(s * Math.PI)));
    for (let n = 0; n < seg; n++) { p.push(...pt(n / seg).toArray(), ...pt((n + 1) / seg).toArray()); at.push(n / seg, sd, (n + 1) / seg, sd); }
  }
  const arcs = flowLines(p, at, { value: 1 }, 1.1, '#FFC46B', 1.5);
  arcs.material.fragmentShader = `varying vec2 v;uniform float t;void main(){float q=fract(v.x-t*(.16+.10*v.y)+v.y*7.),k=pow(q,16.)*1.5+.085;gl_FragColor=vec4(mix(vec3(1.,.62,.26),vec3(1.,.93,.78),pow(q,24.))*k*smoothstep(0.,.06,v.x)*smoothstep(1.,.94,v.x),1.);}`;
  g.add(arcs); g.userData.over = [arcs]; // поверхностные линии гаснут, когда кора открывается
  const bp = [], bc = []; hubs.forEach(h => { for (const [r, s] of [[1.035, 1], [1.17, 0]]) { bp.push(...h.clone().multiplyScalar(R * r).toArray()); bc.push(s); } });
  const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(bp, 3)); bg.setAttribute('q', new T.Float32BufferAttribute(bc, 1));
  const beams = new T.LineSegments(bg, new T.ShaderMaterial({ ...additive, vertexShader: 'attribute float q;varying float k;void main(){k=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float k;void main(){gl_FragColor=vec4(vec3(1.,.76,.42)*k*k*.9,1.);}' })); g.add(beams); g.userData.over.push(beams);
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.Float32BufferAttribute(hubs.flatMap(h => h.clone().multiplyScalar(R * 1.04).toArray()), 3));
  g.add(new T.Points(dg, new T.ShaderMaterial({ ...additive, uniforms: { t: U.t, px: U.px }, fragmentShader: pointFrag, vertexShader: `uniform float t;varying vec3 vC;varying float vA;${sizeGL}void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(.10,-m.z,f);vC=vec3(1.,.72,.36);vA=f*(.55+.25*sin(t*1.4+position.x*9.));}` })));
  return g;
}

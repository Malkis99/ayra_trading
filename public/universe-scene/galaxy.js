// Пол Вселенной: спиральная галактика до самого горизонта. AYRA растёт из её ядра.
// Рукава — логарифмическая спираль: сколько ни удаляйся, узор остаётся таким же подробным, поэтому у пола нет края.
import * as T from 'three';
import { U, rnd, additive, pointFrag, sizeGL, noise3D } from './crystal.js';

const C = c => new T.Color(c), PAL = {
  // [у ядра, на краю]: тепло там, где растёт AYRA, к краям холодное лунное серебро
  base: ['#2A1322', '#0D0F20'], body: ['#BC6F84', '#64678F'], lit: ['#FFE1D3', '#D3D6F3'], dust: ['#EC96A2', '#979AC9'] };
const G2 = k => PAL[k].map(C);
// она лежит далеко под островом: сюда стекает свет AYRA
export const DEEP = { x: 0, y: -52, z: -20, s: 3.4 };
const TURN = .011, WIND = 2.75; // скорость вращения и закрутка рукавов

// общий изгиб рукавов: по нему идут и свет, и звёзды
const bend = `uniform highp sampler3D nt;
#define TX(p) textureLod(nt,p,0.)
float bend(float ph,float lr){vec2 e=vec2(cos(ph),sin(ph));return (TX(vec3(e*.10,lr*.060)).r-.5)*.62+(TX(vec3(e*.27,lr*.16)+.3).g-.5)*.26;}`;

export function buildGalaxy(lite, sun) {
  const rim = new T.Vector2(130, 130);
  const g = new T.Group(), k = { value: 1 }, nt = { value: noise3D() }; g.position.set(DEEP.x, DEEP.y, DEEP.z); g.userData.k = k;
  const floor = new T.Mesh(new T.RingGeometry(.02, 460, 96, 6), new T.ShaderMaterial({ uniforms: { t: U.t, k, nt, sun: { value: sun }, rim: { value: rim }, p0: { value: G2('base') }, p1: { value: G2('body') }, p2: { value: G2('lit') }, p3: { value: G2('dust') } }, ...additive, side: T.DoubleSide,
    vertexShader: 'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
    fragmentShader: `precision highp float;varying vec3 w;uniform float t,k;uniform vec2 rim;uniform vec3 sun,p0[2],p1[2],p2[2],p3[2];${bend}
      float rg(float x){return 1.-abs(2.*x-1.);}
      void main(){vec2 p=(w.xz-vec2(${DEEP.x}.,${DEEP.z}.))/${DEEP.s};float r=length(p),lr=log(r+.7),a=atan(p.y,p.x)+t*${TURN},ph=a-lr*${WIND};
        vec3 view=cameraPosition-w;float D=length(view),gr=abs(view.y)/D;
        vec2 e=vec2(cos(ph),sin(ph)),o=vec2(cos(a),sin(a));
        // облака тянутся вдоль рукавов, чем дальше — тем они крупнее; мелкое гаснет там, где пиксель крупнее детали
        float px=D*.0016/${DEEP.s}/max(gr,.02)/max(r,1.);
        vec3 n1=TX(vec3(e*.30,lr*.16)).rgb,n2=TX(vec3(e*.72+n1.xy*.10,lr*.42)).rgb,n3=TX(vec3(o*1.55+n2.xy*.16,lr*1.2)).rgb${lite ? ',n4=n3' : ',n4=TX(vec3(o*3.6+n3.xy*.2,lr*3.1)).rgb'};
        float f3=smoothstep(.05,.012,px),f4=smoothstep(.022,.005,px);n3=mix(vec3(.5),n3,f3);n4=mix(vec3(.5),n4,f4);
        float fb=n1.r*.36+n2.r*.30+n3.r*.22+n4.r*.12,wisp=pow(clamp(rg(n2.g*.55+n3.g*.30+n4.g*.15),0.,1.),5.);
        float x=ph+bend(ph,lr)+(n3.b-.5)*.10,s=.5+.5*cos(2.*x),s2=.5-.5*cos(2.*x+.35);
        float body=pow(s,3.2),spine=pow(s,15.)*(.45+1.2*fb),side=pow(s2,7.);
        float lane=smoothstep(.52,.80,n2.b*.5+n3.b*.35+n4.b*.15)*smoothstep(.15,.65,.5+.5*cos(2.*x-.75)); // тёмная пыль по внутреннему краю
        float cloudy=smoothstep(.30,.78,fb);
        float d=body*(.12+1.25*cloudy)*(1.-.72*lane)+spine*1.15*(1.-.45*lane)+side*cloudy*cloudy*.34+wisp*(.10+.55*body);
        float core=exp(-r*r*.10)*.9+exp(-r*.36)*.75,fall=1./(1.+r*.020)*smoothstep(460.,150.,r);
        float cold=smoothstep(4.,46.,r+(n1.g-.5)*16.);vec3 c=mix(mix(p0[0],p0[1],cold),mix(p1[0],p1[1],cold),clamp(body*.9+wisp*.4,0.,1.));c=mix(c,mix(p2[0],p2[1],cold),clamp(spine*.75+core*.8,0.,1.));
        c+=mix(p3[0],p3[1],cold)*smoothstep(.62,.84,n2.r)*body*.42;                              // светлые области, где рождаются звёзды
        d=pow(d,1.55);vec3 L=c*d*.205*fall+p2[0]*core*.13;
        L+=mix(p0[0],p0[1],cold)*.55*pow(cloudy,2.)*.16*fall;                               // дымка между рукавами
        L*=smoothstep(.002,.085,gr)*exp(-max(D-110.,0.)*.0040);               // к горизонту растворяется
        
        vec3 rf=-view/D;rf.y=-rf.y;float gl=max(dot(rf,sun),0.);L+=(vec3(1.,.80,.68)*pow(gl,320.)*.8+vec3(.92,.56,.56)*pow(gl,36.)*.19)*(.35+1.3*cloudy+spine)*exp(-D*.006); // солнечная дорожка
        {float q=length(p/rim);L*=smoothstep(1.03,.90,q)+.30*smoothstep(1.75,1.,q)*smoothstep(.95,1.05,q)*clamp(spine+wisp*body*.6,0.,1.);} // за краем острова остаются только пряди звёздной пыли
        gl_FragColor=vec4(max(L,0.)*k,1.);}` }));
  floor.rotation.x = -Math.PI / 2; floor.frustumCulled = false; floor.renderOrder = -8; g.add(floor);

  // звёзды: россыпь в рукавах, шёлковые нити, скопления и редкий фон
  const n3 = () => (rnd() + rnd() + rnd() + rnd() - 2) * .866, P = [], col = new T.Color(), N = lite ? 40000 : 104000, r0 = Math.log(2.2), r1 = Math.log(rim.y * 2);
  const [li, lo] = G2('lit'), [di, dn] = G2('dust'), [bi, bo] = G2('body'), c2 = new T.Color(), white = C('#FFFFFF');
  const add = (lr, ph, y, s, b) => { const r = Math.exp(lr), e = rnd(), q = Math.max(0, Math.min(1, (r - 4 + (rnd() - .5) * 14) / 42)), k = q * q * (3 - 2 * q); if (e < .56) col.copy(li).lerp(c2.copy(lo), k).lerp(white, .25); else if (e < .84) col.copy(di).lerp(c2.copy(dn), k); else col.copy(bi).lerp(c2.copy(bo), k); P.push(lr, ph, y * (.035 + r * .011), col.r * b, col.g * b, col.b * b, s * (1 + r * .020), rnd()); };
  const pick = (q = 1.12) => r0 + (r1 - r0) * Math.pow(rnd(), q), arm = () => (rnd() < .5 ? 0 : Math.PI);
  for (let i = 0; i < N * .46; i++) { const b = rnd(), w = rnd() < .55 ? .085 : .24; add(pick(), arm() + n3() * w + (rnd() < .2 ? rnd() * .35 : 0), n3(), b > .994 ? .21 : b > .94 ? .090 : .042, b > .94 ? 1.1 : .85); }
  for (let i = 0; i < N * .10; i++) add(pick(), arm() + Math.PI / 2 + n3() * .26, n3(), rnd() > .96 ? .08 : .038, .6);
  for (let i = 0; i < N * .16; i++) add(pick(1.05), rnd() * 6.283, n3() * 1.5, rnd() > .985 ? .11 : .036, .5);
  // пыльца над рукавами: лёгкая дымка, которая поднимается над полом
  for (let i = 0; i < N * .16; i++) { const l = pick(1.35), e = rnd(); add(l, arm() + n3() * .34, 0, e > .98 ? .07 : .026, .62); P[P.length - 6] = Math.pow(rnd(), 2.2) * (.5 + Math.exp(l) * .055); }
  // нити: отрываются от рукава и тянутся за ним
  for (let j = 0, m = lite ? 150 : 330; j < m; j++) { const l = r0 + (r1 - r0) * (.05 + .8 * Math.pow(rnd(), 1.1)), a = arm() + .03 + rnd() * .16, len = .35 + rnd() * .75, off = (rnd() - .25) * .55, n = Math.floor(N * .23 / m), y = n3() * .5; for (let i = 0; i < n; i++) { const q = i / n; add(l + q * len, a + off * q * q + n3() * .004, y + n3() * .08, .034, (.95 - .6 * q)); } }
  for (let j = 0; j < 90; j++) { const l = pick(.95), a = arm() + n3() * .12, n = Math.floor(N * .05 / 90); for (let i = 0; i < n; i++) { const q = Math.pow(rnd(), 1.6) * .05, f = rnd() * 6.283; add(l + Math.cos(f) * q, a + Math.sin(f) * q, n3(), i ? .040 : .30, i ? 1 : 1.2); } }
  const buf = new T.InterleavedBuffer(new Float32Array(P), 8), geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.InterleavedBufferAttribute(buf, 3, 0)); geo.setAttribute('c', new T.InterleavedBufferAttribute(buf, 3, 3)); geo.setAttribute('s', new T.InterleavedBufferAttribute(buf, 2, 6));
  const pts = new T.Points(geo, new T.ShaderMaterial({ uniforms: { t: U.t, px: U.px, k, nt, rim: { value: rim } }, ...additive, fragmentShader: pointFrag,
    vertexShader: `attribute vec3 c;attribute vec2 s;uniform vec2 rim;uniform float t,k;varying vec3 vC;varying float vA;${sizeGL}${bend}
      void main(){float lr=position.x,r=exp(lr)-.7,ph=position.y;ph-=bend(ph,lr);float a=ph+lr*${WIND}-t*${TURN};
        vec3 p=vec3(cos(a)*r,position.z+.03*sin(t*.3+s.y*40.),sin(a)*r)*${DEEP.s};vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float gz=smoothstep(.002,.075,abs(cameraPosition.y-p.y-(${DEEP.y}.))/length(m.xyz));
        float f;gl_PointSize=psize(s.x*${DEEP.s}*.8,-m.z,f);float mx=5.5*px/1200.;f*=min(1.,mx/gl_PointSize)*smoothstep(.6,3.5,-m.z);gl_PointSize=min(gl_PointSize,mx);
        vC=c;vA=f*k*gz*1.15*(.72+.28*sin(t*(.4+s.y*1.6)+s.y*50.))*exp(-max(-m.z-110.,0.)*.0040);{float q=length(p.xz/rim/${DEEP.s});vA*=q<1.?1.:.62*smoothstep(1.85,1.,q);}}` }));
  pts.frustumCulled = false; pts.renderOrder = -7; g.add(pts); return g;
}

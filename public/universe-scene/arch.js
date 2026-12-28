// Архитектура AYRA: столица вокруг Кристалла и корпуса пяти миров. Модели сделаны в Blender (blender_lab), сюда приходят как GLB
// с заранее рассчитанным светом: сколько неба видит каждая точка и сколько света к ней приходит от Кристалла, окон и линий.
// Поэтому город выглядит как рендер, а телефону остаётся только показать готовое. Размеры и места зданий от камеры не зависят.
import * as T from 'three';
import { U, additive, pointFrag, sizeGL } from './crystal.js';
import { NT, TOP } from './base.js';
import { skyGL } from './sky.js';

export const FLOOR = TOP + .35, RISE = { value: 0 }, DIM = { value: 1 }, AWAY = { value: 0 }; // RISE: огни транспорта; DIM: рядом с камнем город чуть темнее; AWAY: дымка отступает вместе с камерой

// ---------- модели приходят одним сжатым модулем: числа записаны разностями по байтовым слоям, здесь они собираются обратно
async function unpack(b64) { const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
const TYPE = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5125: Uint32Array }, NAME = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv', _LIT: 'lit', _ID: 'id' }, rest = (() => { const c = new MessageChannel(), q = []; c.port1.onmessage = () => q.shift()?.(); return () => new Promise(r => { q.push(r); c.port2.postMessage(0); }); })(); // отдать кадр без задержки таймера
export async function load(mod) {
  let was = performance.now(); const air = async () => { if (performance.now() - was > 6) { await rest(); was = performance.now(); } }, STEP = 1 << 16; // считаем кусками по несколько миллисекунд: смена уровня графики не останавливает кадр
  const B = await unpack(mod.DATA), n = new DataView(B.buffer).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(B.subarray(4, 4 + n))), out = {}; let o = 4 + n;
  for (const m of H) { const g = new T.BufferGeometry(); g.userData = m.x;
    for (const [k, ty, st, w, c, norm, mode] of m.a) { const C = TYPE[ty], A = new C(st * c), by = C.BYTES_PER_ELEMENT;
      for (let j = 0; j < w; j++) { let v = 0, top = 0; const L = []; for (let e = 0; e < by; e++) L.push(B.subarray(o, o += c)); const [a, b, d, f] = L;
        for (let z = 0; z < c; z += STEP, await air()) { const e = Math.min(c, z + STEP);
        if (mode === 2) for (let i = z; i < e; i++) { v = top - (a[i] | b[i] << 8 | d[i] << 16 | f[i] << 24); A[i] = v; if (v >= top) top = v + 1; }
        else if (by === 2) for (let i = z, p = j + z * st; i < e; i++, p += st) { v = (mode ? v : 0) + (a[i] | b[i] << 8); A[p] = v; }
        else for (let i = z, p = j + z * st; i < e; i++, p += st) { v = (mode ? v : 0) + a[i]; A[p] = v; } } }
      if (k === '_LIT') for (let i = 0; i < A.length; i++) A[i] = A[i] << 2 | A[i] >> 4;
      if (k === 'INDEX') g.setIndex(new T.BufferAttribute(A, 1)); else g.setAttribute(NAME[k], new T.BufferAttribute(A, st, !!norm)); }
    g.boundingSphere = new T.Sphere(new T.Vector3(), 1.8); out[m.name] = g; await rest(); } // между моделями отдаём кадр, чтобы ничего не замирало
  return out;
}

// ---------- отражения: небо сцены и четыре мягкие световые панели, которые висят в мире на своих местах. Куб с уровнями размытия считается один раз
export const ENV = { value: null };
export async function bakeEnv(renderer, sun, dome, size = 256) {
  const rt = new T.WebGLCubeRenderTarget(size, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), sc = new T.Scene(), c = new T.CubeCamera(.1, 10, rt);
  const m = new T.Mesh(new T.SphereGeometry(5, 64, 48), new T.ShaderMaterial({ side: T.BackSide, uniforms: { ...dome, sun: { value: sun } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `precision highp float;varying vec3 d;uniform vec3 sun;${skyGL}
    float box(vec3 d,vec3 n,vec2 h,float s){vec3 r=normalize(cross(vec3(0.,1.,0.),n)),u=cross(n,r);float z=dot(d,n);if(z<.05)return 0.;vec2 q=abs(vec2(dot(d,r),dot(d,u))/z)-h;return smoothstep(s,-s,q.x)*smoothstep(s,-s,q.y);}
    void main(){vec3 n=normalize(d),L=skyAt(n)*1.5;L+=mix(vec3(.004,.004,.009),vec3(.040,.040,.078),exp(-abs(n.y-.03)*7.));
      L+=vec3(.95,.98,1.12)*box(n,normalize(vec3(-.62,.42,.66)),vec2(.26,.70),.07)*2.9; // ключ: большая холодная панель спереди слева
      L+=vec3(.62,.46,1.10)*box(n,normalize(vec3(.86,.22,-.46)),vec2(.17,.90),.08)*2.2; // фиолетовый контур справа сзади
      L+=vec3(.70,.78,1.05)*box(n,normalize(vec3(.42,.34,.84)),vec2(.055,1.1),.035)*2.6;  // узкая полоса: длинный блик на вертикалях
      L+=vec3(.80,.86,1.05)*box(n,normalize(vec3(-.55,.30,-.78)),vec2(.15,.85),.07)*1.9;
      L+=vec3(.80,.84,1.05)*smoothstep(.72,1.,n.y)*.26+vec3(1.,.74,.52)*pow(max(dot(n,sun),0.),24.)*1.8;gl_FragColor=vec4(L,1.);}` })); sc.add(m); renderer.setRenderTarget(rt); const ready = renderer.compileAsync(sc, c.children[0]).catch(() => {}); renderer.setRenderTarget(null); await ready; c.update(renderer, sc); m.geometry.dispose(); m.material.dispose(); ENV.value?.dispose?.(); ENV.value = rt.texture; return rt;
}

// ---------- материал: тёмный титан, графит и стекло. Здания стоят на местах и не меняются от взгляда: движутся только блики, как в жизни
// Q — уровень графики: 0 простое стекло, 1 панели и разное стекло, 2 глубина окон (на ULTRA то же самое, но кадр чётче и миры вдали не упрощаются)
const QL = { value: 2 }; export const setTier = q => { QL.value = q; }; // общий для всех фасадов: при смене уровня ничего не пересобирается
function facade(sun, o = {}) {
  return new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { Q: QL, t: U.t, beat: U.beat, nt: NT, cube: ENV, away: AWAY, dim: o.city ? DIM : { value: 1 }, sun: { value: sun }, S: { value: o.S }, fl: { value: o.city ? FLOOR : -400 }, fg: { value: o.city ? .0022 : .0016 } },
    vertexShader: `precision highp float;precision highp int;attribute vec4 lit,id;uniform float S;varying vec3 w,o,g,n;varying vec2 q;varying float ao;flat varying vec3 k;
      void main(){vec3 p=position*S;o=p;g=lit.rgb*lit.rgb*6.;ao=lit.a*lit.a;k=id.xyz/vec3(1.,1.,255.);q=uv*128.;n=mat3(modelMatrix)*normal;vec4 m=modelMatrix*vec4(p,1.);w=m.xyz;gl_Position=projectionMatrix*viewMatrix*m;}`,
    fragmentShader: `precision highp float;varying vec3 w,o,g,n;varying vec2 q;varying float ao;flat varying vec3 k;uniform vec3 sun;uniform float t,beat,fl,fg,dim,away,Q;uniform highp sampler3D nt;uniform samplerCube cube;
      float h2(vec2 p){p=fract(p*vec2(.1031,.1030)+.07);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      float bar(float x,float a,float fw){float c=fract(x),d=min(c,1.-c)*2.;return fw>1.?a:mix(smoothstep(a+fw,a-fw*.2,d),a,smoothstep(.45,1.,fw));} // линия сетки, которая вдали переходит в ровный тон
      void main(){vec3 d=cameraPosition-w;float D=length(d);vec3 V=d/D,N=normalize(n);if(dot(N,V)<0.)N=-N;vec3 L;float m=k.x+.5;
        if(m>2.&&m<3.){float wide=${o.city ? 'step(66.,length(o.xz))*step(o.y,-.4)*step(-1.6,o.y)' : '0.'},p=pow(fract(q.y*.055-t*.06+k.z*7.),12.);L=mix(vec3(.50,.32,1.),vec3(1.,.97,1.),.80+.2*p)*(1.05+.85*p);
          if(wide>.5){float s=bar(q.x/1.6,.05,fwidth(q.x)/1.6);L=mix(vec3(.26,.14,.80),vec3(.66,.52,1.),.5+.5*sin(q.x*.13-t*.5))*(.40+.10*beat)*(1.-.75*s);}}
        else if(m>5.&&m<6.)L=vec3(1.,.70,.44)*1.05;else if(m>6.&&m<7.)L=vec3(.25,.82,1.)*1.2;
        ${o.city ? '' : `else if(m>8.&&m<9.){ // страницы из света: строки, рисунок шести направлений и строка, которую сейчас пишет свет
          float y=o.y-4.75,vv=(-o.z*.8660+y*.5)/6.5+.5,uu=abs(o.x)/4.7,r=vv*34.,wr=fwidth(r),row=floor(r),sd=o.x<0.?3.:7.,wd=h2(vec2(floor(uu*26.+h2(vec2(row,sd))*4.),row+sd)),M=step(.10,uu)*step(uu,.91-.22*step(.8,h2(vec2(row,sd+1.))))*step(.08,vv)*step(vv,.92),pic=o.x<0.?smoothstep(.40,.41,vv):0.;
          float tx=smoothstep(.24+wr,.13,abs(fract(r)-.5))*step(.16,wd)*M*(1.-pic)*clamp(1.5-wr*1.5,0.,1.)+.30*M*(1.-pic)*clamp(wr*1.5-.5,0.,1.);
          vec2 z=vec2(uu*4.7-2.45,(vv-.67)*6.5);float fq=fwidth(z.x)+fwidth(z.y),dr=0.;for(int i=0;i<6;i++){float a=float(i)*1.0472+t*.05;vec2 c=vec2(cos(a),sin(a))*.95;dr=max(dr,max(smoothstep(.035+fq,.0,abs(length(z-c)-.42)),smoothstep(.13+fq,.10,length(z-c))));}dr=max(dr,smoothstep(.035+fq,.0,abs(length(z)-.95)))*pic;
          float now=step(abs(row-floor(31.-mod(t*.7,28.))),.1)*(o.x>0.?1.:0.);vec3 pg=mix(vec3(.17,.14,.30),vec3(.30,.27,.44),clamp(ao*1.6,0.,1.))+g*.03;L=mix(pg,vec3(.030,.014,.12),clamp(tx+dr*.9,0.,1.)*.85);L+=vec3(1.,.80,.56)*tx*now*1.5*step(uu,.1+.85*fract(t*.7));}`}
        else{
          vec2 fz=fwidth(q)+1e-5;float cup=0.,gk=.46,dry=1.,occ=smoothstep(0.,.50,ao),glass=0.,lit=0.,rough=.35,met=1.;vec3 al,win=vec3(0.);
          if(m<1.||m>7.&&m<8.){ // стекло: этажи, импосты, окна горят полосами
            bool b=m>7.;vec2 c=(b?vec2(1.5,.42):vec2(.82,.42))*${o.city ? '1.' : '.52'},u=q/c,i=floor(u),fu=fz/c,f=fract(u);float far=smoothstep(.45,1.4,max(fu.x,fu.y)),z=h2(i+k.z*37.),sl=bar(u.y,b?.16:.09,fu.y),mu=bar(u.x,.045,fu.x),fr=max(sl,mu);
            // этаж за стеклом: край плиты сверху, под ним тень, дальше комната
            vec3 tn=normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-4,0.,0.));float vz=max(dot(V,N),.16);
            float run=h2(vec2(floor(i.x/(b?2.:3.)+floor(i.y*.5)*.7),i.y)+k.z*91.),den=b?.30:.08+.09*k.z,on=mix(step(1.-den,run)*step(.22,z)*smoothstep(.05,.09,f.x)*smoothstep(.95,.91,f.x)*smoothstep(b?.17:.12,b?.21:.18,f.y)*smoothstep(.90,.84,f.y),den*.62,far);
            vec3 hue=mix(vec3(.86,.88,1.),vec3(1.,.77,.52),step(.74,h2(vec2(floor(i.x/3.),i.y)+k.z*13.)));float room=1.;
            if(Q>1.5){vec2 r=(f-.5)*c-vec2(dot(V,tn),V.y)/vz*.34;float in_=1.-far;vec2 e=abs(r)/(c*.5);float wall=smoothstep(1.25,.75,e.x)*smoothstep(1.35,.6,e.y),lamp=exp(-pow((r.y/c.y-.18)*5.,2.))*smoothstep(1.,.2,e.x);room=mix(1.,.32+.55*wall+1.5*lamp,in_);}
            al=mix(vec3(.003,.004,.009),mix(vec3(.020,.021,.027),vec3(.008,.009,.013),mu*(1.-sl)),fr);glass=1.-fr;rough=mix(.06+.10*z,.38,fr);met=fr*.9;
            if(Q>.5)N=normalize(N+(vec3(z,h2(i+3.1),h2(i+7.7))-.5)*.034*glass*(1.-far)); // стёкла стоят чуть по-разному, поэтому и блестят по-разному
            cup=glass*smoothstep(.55,.88,f.y)*(1.-far)*.7;win=hue*on*glass*room*(b?.55:.82)*(.45+1.*z);}
          else if(m>12.&&m<13.){ // тёмный титан: крупные панели, тонкий шов, шлифовка вдоль высоты
            vec2 u=q/(vec2(1.7,1.2)*${o.city ? '1.' : '.6'});float se=max(bar(u.x,.016,fz.x/${o.city ? '1.7' : '1.02'}),bar(u.y,.020,fz.y/${o.city ? '1.2' : '.72'})),z=h2(floor(u)+k.z*11.);al=vec3(.036,.037,.046)*(.60+.62*z);
            rough=.32;if(Q>.5){float br=textureLod(nt,vec3(q.x*1.9,q.y*.05,k.z*9.),0.).r-.5;al*=1.+br*.35*clamp(1.4-fz.x*9.,0.,1.);rough=.27+.16*z+br*.12;}
            al=mix(al,vec3(.020),se*.65);cup=se*.4;}
          else if(m>13.){vec3 z=textureLod(nt,o*.16,0.).rgb,y=textureLod(nt,o*.6,0.).rgb;al=mix(vec3(.022,.021,.032),vec3(.105,.098,.135),smoothstep(.30,.72,z.r*.6+y.g*.4));rough=.62;met=0.;N=normalize(N+(y-.5)*.55);} // скала
          else if(m<2.){vec2 u=q/vec2(2.3,1.9);float se=max(bar(u.x,.012,fz.x/2.3),bar(u.y,.014,fz.y/1.9)),z=h2(floor(u)+k.z*11.),big=${o.city ? 'step(62.6,length(o.xz))' : 'step(7.4,length(o.xz))*step(o.y,.3)'};al=mix(vec3(.118,.123,.152)*(.78+.34*z)*(1.-.60*big),vec3(.05),se*.5);rough=.22+.14*z;}
          else if(m<4.){vec2 u=q/vec2(1.6,1.3);float se=max(bar(u.x,.02,fz.x/1.6),bar(u.y,.02,fz.y/1.3)),z=h2(floor(u)+5.);al=vec3(.050,.052,.072)*(.7+.6*z)*(1.-.6*se);rough=.45;}
          else if(m<5.){{float z=textureLod(nt,o*.35,0.).r;al=vec3(.018,.019,.027)*(.7+.6*z);rough=.60+.24*z;}met=.34;gk=.20;
            float r=length(o.xz),a=atan(o.z,o.x),fr=fwidth(r)+.003,ln=0.;
            ${o.city ? `float s=r*.0349,ja=abs(fract(a/6.2831853*180.)-.5)*s,jr=(.5-abs(fract(r/1.35)-.5))*1.35;ja=s*.5-ja;al*=1.-.45*clamp(1.3-fr*3.,0.,1.)*max(smoothstep(.03+fr,0.,ja),smoothstep(.03+fr,0.,jr));
            for(int i=0;i<4;i++){float z=i==0?24.2:i==1?30.2:i==2?38.0:44.6;ln+=smoothstep(.035+fr,.0,abs(r-z))*min(1.,.035/fr+.2);}float sp=(.5-abs(fract(a/6.2831853*24.)-.5))*6.2831853*r/24.;ln+=smoothstep(.028+fr,0.,sp)*.8*min(1.,.03/fr+.2)*step(22.8,r)*step(r,46.);
            win=vec3(.42,.28,1.)*ln*.34;for(int i=0;i<2;i++){float f=float(i),z=a/6.2831853*72.+(i==0?1.:-1.)*t*.07,x=(fract(z)-.5)*6.2831853*r/72.;win+=(i==0?vec3(1.,.90,.80):vec3(.80,.50,1.))*step(.5,h2(vec2(floor(z),f)))*exp(-x*x*4.)*smoothstep(.06+fr,.0,abs(r-45.0-f*.9))*.9;}` : `for(int i=0;i<3;i++)ln+=smoothstep(.022+fr,0.,abs(r-(i==0?4.5:i==1?5.6:7.2)))*min(1.,.03/fr+.2);float sp=(.5-abs(fract(a/6.2831853*18.)-.5))*6.2831853*r/18.;ln+=smoothstep(.02+fr,0.,sp)*step(4.5,r)*step(r,7.2)*.6*min(1.,.03/fr+.2);win=vec3(.42,.28,1.)*ln*.32;`}}
          else if(m<10.){float z=textureLod(nt,w*.10,0.).r*.6+textureLod(nt,w*.45,0.).g*.4;al=mix(vec3(.008,.040,.036),vec3(.030,.115,.080),smoothstep(.34,.68,z));rough=.8;met=0.;dry=.22;vec2 u=o.xz/.17,i=floor(u);float h=h2(i);win=mix(vec3(.55,.38,1.),vec3(1.,.70,.84),step(.5,fract(h*53.)))*step(.93,h)*smoothstep(.34,.06,length(fract(u)-.5+(vec2(fract(h*91.),fract(h*37.))-.5)*.4))*.5*step(.7,N.y)*min(1.,.4/max(fwidth(u.x),.01));}
          else{al=vec3(.05,.05,.07);}
          // рассеянный свет из того же куба, что и отражения; свет города запечён в вершинах; от земли по фасадам поднимается подсветка
          vec3 g2=g/(1.+.7*dot(g,vec3(.33)));g2=mix(vec3(dot(g2,vec3(.33))),g2,.42)*vec3(1.,1.02,.96)*gk;
          vec3 amb=textureLod(cube,N,5.5).rgb;
          float up=0.;${o.city ? 'if(k.y>.5)up=exp(-max(o.y-.8,0.)*.105)*(1.-abs(N.y))*smoothstep(.0,.8,o.y);' : 'up=exp(-max(o.y,0.)*.55)*(1.-abs(N.y))*step(0.,o.y)*.6;'}
          vec3 lamp=mix(vec3(.50,.36,1.),vec3(1.,.90,.86),.42+.30*sin(k.y*2.4+k.z*6.))*up*(.62+.10*beat);
          L=al*(amb*(.06+.94*occ)*.62+g2*.50+lamp*1.35+vec3(1.,.80,.62)*max(dot(N,sun),0.)*occ*1.1*dry);
          ${o.city ? 'vec3 cd=vec3(0.,11.,0.)-w;float cl=length(cd);cd/=cl;L+=al*vec3(.50,.30,1.)*max(dot(N,cd),0.)*occ*(620./(cl*cl+260.))*(.9+.2*beat);' : ''}
          vec3 R=reflect(-V,N);float vn=max(dot(N,V),0.),fr5=pow(1.-vn,5.);vec3 E=textureLod(cube,R,rough*6.2).rgb;
          vec3 F=mix(vec3(.085)+.88*fr5,clamp(al*4.6,0.,.92)+.34*fr5,met);F*=dry;float so=clamp(pow(vn+occ,.6+rough)-1.+occ,0.,1.); // отражение гаснет в нишах, поэтому видна глубина
          L+=E*F*(.06+.94*so)*(1.-cup)+(g2*.7+lamp*.8)*F*.22+win*(.55+.45*occ);
          L*=1.-cup*.45;
          }
        // дымка между башнями: чем дальше и ниже, тем гуще. Она отделяет планы друг от друга
        float y=max(w.y-fl,0.),hz=exp(-y*.075)*(1.-exp(-max(D-46.-away,0.)*.0085))*step(fl-.6,w.y);L=mix(L,vec3(.034,.030,.078)*(.9+.12*beat),hz*${o.city ? '.34' : '0.'});
        L=mix(L,vec3(.012,.010,.028),(1.-exp(-max(D-110.-away,0.)*fg))*.75);gl_FragColor=vec4(max(L*dim,0.),1.);}` });
}
// часть большой модели: те же вершины, свой отрезок треугольников и своя сфера, чтобы видеокарта не считала то, что за кадром
const part = (geo, [at, n, x, y, z, r]) => { const g = new T.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.setDrawRange(at, n); g.boundingSphere = new T.Sphere(new T.Vector3(x, y, z), r); return g; };

// ---------- столица
export function buildCapital(geo, sun) { const G = new T.Group(), x = geo.userData, mat = facade(sun, { S: x.S, city: 1 }); for (const s of x.SEC) { const m = new T.Mesh(part(geo, s), mat); m.matrixAutoUpdate = false; G.add(m); } G.position.y = FLOOR; G.userData.geo = geo; G.userData.free = () => { for (const m of G.children) m.geometry.dispose(); mat.dispose(); }; return G; }
// транспорт: капсулы едут по двум кольцевым дорогам, редкие огни идут по воздушным коридорам между башнями
export function buildTraffic(lite) {
  const G = new T.Group(), h = (i, k) => { const z = Math.sin(i * 91.7 + k * 47.3) * 43758.5; return z - Math.floor(z); }, n = lite ? 46 : 84, a = new Float32Array(n * 4), body = new T.CapsuleGeometry(.17, .78, 3, 8); body.rotateX(Math.PI / 2);
  const g = new T.InstancedBufferGeometry().copy(body); g.instanceCount = n; for (let i = 0; i < n; i++) { const o = i % 5 < 3, dir = i % 2 ? 1 : -1; a.set([(o ? 46.6 : 60.4) + dir * (o ? .34 : .28), o ? 4.30 : 5.80, h(i, 3) * 6.2832, dir * (o ? .030 : .021) * (.85 + .3 * h(i, 4))], i * 4); } g.setAttribute('q', new T.InstancedBufferAttribute(a, 4));
  const cap = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { t: U.t, cube: ENV, dim: DIM }, vertexShader: 'attribute vec4 q;uniform float t;varying vec3 n,w,o;varying float d;void main(){float a=q.z+t*q.w,c=cos(a),s=sin(a);d=sign(q.w);vec3 p=position;o=p;mat3 M=mat3(vec3(c,0.,s),vec3(0.,1.,0.),vec3(-s,0.,c));n=M*normal;w=(modelMatrix*vec4(M*p+vec3(c*q.x,q.y,s*q.x),1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: 'varying vec3 n,w,o;varying float d;uniform samplerCube cube;uniform float dim;void main(){vec3 N=normalize(n),V=normalize(cameraPosition-w);float z=o.z*d,b=smoothstep(.05,.02,abs(o.y-.03))*step(abs(o.z),.42);vec3 L=textureLod(cube,reflect(-V,N),2.).rgb*.55+vec3(.03);L=mix(L,vec3(1.,.86,.68)*1.1,b);L+=vec3(.95,.96,1.)*smoothstep(.42,.52,z)*2.2+vec3(1.,.26,.42)*smoothstep(.44,.54,-z)*1.5;gl_FragColor=vec4(L*dim,1.);}' })); cap.frustumCulled = false; G.add(cap);
  const m = lite ? 60 : 130, p = [], s = [], c = []; for (let i = 0; i < m; i++) { const l = i % 3, R = [44.2, 48.6, 70.5][l], y = [13.5, 21, 7][l], dir = l % 2 ? -1 : 1; p.push(R + (h(i, 1) - .5) * 1.8, y + (h(i, 2) - .5) * 1.6, h(i, 3) * 6.2832); s.push(.22, dir * (.014 + .010 * h(i, 4)), h(i, 5)); c.push(...(h(i, 6) > .5 ? [1, .86, .72] : [.74, .62, 1])); }
  const e = new T.BufferGeometry(); e.setAttribute('position', new T.Float32BufferAttribute(p, 3)); e.setAttribute('s', new T.Float32BufferAttribute(s, 3)); e.setAttribute('c', new T.Float32BufferAttribute(c, 3));
  const air = new T.Points(e, new T.ShaderMaterial({ ...additive, uniforms: { t: U.t, px: U.px, rise: RISE }, fragmentShader: pointFrag, vertexShader: `attribute vec3 s,c;uniform float t,rise;varying vec3 vC;varying float vA;${sizeGL}void main(){float a=position.z+t*s.y;vec4 m=modelViewMatrix*vec4(cos(a)*position.x,position.y+.4*sin(a*7.+s.z*9.),sin(a)*position.x,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=psize(s.x,-m.z,f);vC=c;vA=f*rise*.85;}` })); air.frustumCulled = false; G.add(air); G.position.y = FLOOR; return G;
}
// ---------- пять миров: у каждого своя модель целиком, вдали её сменяет облегчённая
// Возвращает новые части и функцию, которая ставит их на место старых: сначала видеокарта готовит модель, потом она появляется
export function dressWorlds(pads, d, sun) {
  const mk = x => { const m = new T.Mesh(x, facade(sun, { S: x.userData.S })); m.frustumCulled = false; return m; }, L = pads.map(g => { const k = g.userData.w.key; return { g, near: mk(d[k]), dist: d[k + '~'] ? mk(d[k + '~']) : null, tips: d[k].userData.TIPS }; });
  return { parts: L.flatMap(l => [l.near, l.dist]).filter(Boolean), swap() { for (const l of L) { const u = l.g.userData; for (const m of [u.near, u.dist]) if (m) { l.g.remove(m); m.geometry.dispose(); m.material.dispose(); } u.near = l.near; u.dist = l.dist; l.g.add(l.near); if (l.dist) { l.g.add(l.dist); l.dist.visible = false; } if (l.tips && !u.grown) { u.grown = 1; u.grow?.(l.tips); } } } };
}

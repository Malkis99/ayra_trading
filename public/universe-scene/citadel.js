// Цитадель AYRA. Детальная модель квартала собрана заранее вместе со светом: сколько неба видит каждая точка и сколько света
// приходит от Кристалла, улиц и окон. Поэтому город выглядит как рендер, а телефону остаётся только показать готовое.
// Кварталов шесть, они одинаковы и повёрнуты вокруг озера. Башни между зрителем и камнем плавно уходят вниз.
import * as T from 'three';
import { U } from './crystal.js';
import { NT, EYE, TOP } from './base.js';
import { skyGL } from './sky.js';

export const FLOOR = TOP + .35, RISE = { value: 0 }, DIM = { value: 1 }; // DIM: рядом с камнем город уходит в тень, чтобы не спорить с ним
const read = ({ N, S, DATA }) => { const s = atob(DATA), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
  const V = N * 4, pos = new Int16Array(b.buffer, 0, V * 3), lit = new Uint8Array(b.buffer, V * 6, V * 4), per = new Uint8Array(b.buffer, V * 10, N * 3), id = new Uint8Array(V * 4), ix = new Uint32Array(N * 6);
  for (let i = 0; i < N; i++) { for (let j = 0; j < 4; j++) id.set([per[i * 3], per[i * 3 + 1], per[i * 3 + 2], 0], (i * 4 + j) * 4); const v = i * 4; ix.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6); }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3, true)); g.setAttribute('lit', new T.BufferAttribute(lit, 4, true)); g.setAttribute('id', new T.BufferAttribute(id, 4)); g.setIndex(new T.BufferAttribute(ix, 1)); g.userData.S = S; return g; };

export function metal(sun, dome, o = {}) {
  return new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...dome, t: U.t, beat: U.beat, nt: NT, eye: EYE, rise: o.wave ? RISE : { value: 1 }, dim: o.wave ? DIM : { value: 1 }, sun: { value: sun }, S: { value: o.S || 1 }, tw: { value: o.tw || null }, mist: { value: o.mist ?? 1 }, fl: { value: o.floor ?? FLOOR }, fg: { value: o.fog ?? .0032 } },
    vertexShader: `precision highp float;precision highp int;attribute vec4 lit,id;attribute float turn;uniform highp sampler2D tw;uniform float S,rise,fl;uniform vec3 eye;varying vec3 w,o,g;varying float ao,h;flat varying vec3 k;
      void main(){vec3 p=position*S;o=p;g=lit.rgb*lit.rgb*6.;ao=lit.a*lit.a;k=vec3(id.y,id.z/255.,id.x);h=p.y;
        ${o.wave ? `vec4 q=texelFetch(tw,ivec2(int(id.x+.5),0),0);float c=cos(turn),s=sin(turn);
        if(id.x>.5&&q.w>q.z){vec2 b=vec2(q.x*c+q.y*s,-q.x*s+q.y*c),e=normalize(eye.xz);float r=length(b),f=dot(b/r,e),H=q.w-q.z;
          // волна: за камнем башни в полный рост, перед ним город становится ниже линии взгляда
          vec2 d=-eye.xz;float a=clamp(dot(b-eye.xz,d)/max(dot(d,d),.01),0.,1.),line=mix(eye.y,-3.2,a)-fl-1.2,la=length(b-eye.xz-d*a),wd=mix(8.,17.,a),open=1.-smoothstep(wd,wd+13.,la);
          float top=H*rise*mix(1.,.62,smoothstep(-.55,.75,f));top=mix(top,min(top,max(line,1.1)),open);float down=q.w-top;p.y=max(p.y-down,-.06);}
        p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);` : ''}
        vec4 m=modelMatrix*vec4(p,1.);w=m.xyz;gl_Position=projectionMatrix*viewMatrix*m;}`,
    fragmentShader: `precision highp float;varying vec3 w,o,g;varying float ao,h;flat varying vec3 k;uniform vec3 sun;uniform float t,beat,mist,fl,fg,dim;uniform highp sampler3D nt;${skyGL}
      float h2(vec2 p){p=fract(p*vec2(.1031,.1030)+.07);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      void main(){vec3 d=cameraPosition-w;float D=length(d);vec3 V=d/D,N=normalize(cross(dFdx(w),dFdy(w)));if(dot(N,V)<0.)N=-N;vec3 L,g2;float kind=k.x;
        if(kind>1.5&&kind<2.5){float rr=length(o.xz),p=rr>47.4?pow(.5+.5*sin(atan(o.z,o.x)*9.-t*.5),6.)*.45:pow(fract(o.y*.05-t*.05+k.y*7.),10.);L=mix(vec3(.46,.24,1.),vec3(1.,.88,1.),.16+.6*p)*(.62+1.0*p);}
        else if(kind>4.5)L=vec3(1.,.66,.40)*1.5;
        else{
          float edge=kind>.5&&kind<1.5?1.:0.,ns=textureLod(nt,o*.21,0.).r*.6+textureLod(nt,o*.83,0.).g*.4;
          vec3 n0=normalize(cross(dFdx(o),dFdy(o)));float u=abs(n0.y)>.7?o.x:dot(o.xz,normalize(vec2(-n0.z,n0.x)+1e-5)),v=o.y,fu=fwidth(u),fv=fwidth(v);
          // плиты обшивки: разный тон и лёгкий наклон каждой, поэтому металл живо отражает
          vec2 pc=vec2(floor(u/.55),floor(v/.95+h2(vec2(floor(u/.55),k.y))));float pl=h2(pc+k.y*9.),fine=clamp(1.3-max(fu,fv)*2.2,0.,1.);N=normalize(N+(vec3(pl,h2(pc+3.1),h2(pc+7.7))-.5)*.07*fine*(1.-edge));
          vec3 al=mix(vec3(.026,.028,.037),vec3(.066,.069,.084),mix(.5,ns*.5+pl*.5,fine));al=mix(al,vec3(.118,.124,.150),edge*.85);if(kind>3.5)al*=.55;
          float fr=pow(1.-max(dot(N,V),0.),5.),occ=smoothstep(0.,.55,ao);
          g2=g*vec3(1.05,.86,1.)/(1.+.55*dot(g,vec3(.33)));vec3 fw=normalize(vec3(-V.x,0.,-V.z)),rt=vec3(-fw.z,0.,fw.x),ky=normalize(-rt*.80+vec3(0.,.42,0.)-fw*.30);float k1=max(dot(N,ky),0.);L=al*(vec3(.30,.36,.56)*ao*.70+g2*vec3(.84,.70,1.)*(.14+1.05*exp(-max(o.y,0.)*.15))+vec3(.84,.89,1.06)*k1*k1*k1*occ*5.6+vec3(1.,.80,.62)*max(dot(N,sun),0.)*occ*1.25);
          // отражения: настоящее небо сцены, светлая дымка у горизонта и блеск от света города
          vec3 R=reflect(-V,N);vec3 E=skyAt(R)*1.6+vec3(.105,.100,.20)*exp(-abs(R.y+.02)*3.6)+vec3(1.,.70,.48)*(pow(max(dot(R,sun),0.),42.)*.9+pow(max(dot(R,sun),0.),7.)*.05);
          float F=mix(.20,.42,edge)+.55*fr;L+=E*F*(.15+.85*occ)*.85+g2*(.004+.045*edge+.16*fr)*(.35+.9*exp(-max(o.y,0.)*.12))+vec3(.80,.84,1.)*pow(max(dot(R,ky),0.),9.)*occ*(.05+.24*edge);
          // огни: крошечные окна, горстями; тёплых больше у улиц
          if(kind<.5&&abs(N.y)<.5){vec2 q=vec2(u/.105,v/.17),i=floor(q),f=fract(q)-.5;float a=max(fu/.105,fv/.17),cl=h2(floor(i/vec2(5.,9.))+k.y*31.),de=.012+.20*cl*cl*cl*cl,on=step(1.-de,h2(i+k.y*17.)),m=smoothstep(.36+a*.5,.36-a*.5,abs(f.x))*smoothstep(.30+a*.5,.30-a*.5,abs(f.y));
            L+=mix(vec3(1.,.74,.50),vec3(.80,.70,1.),step(.42+.02*v,h2(i*1.3+2.)))*mix(on*m,de*.34,smoothstep(.7,2.2,a))*1.5;}
          if(kind>3.5&&N.y>.8&&length(o.xz)>24.){ // мостовая: плиты, тонкие линии света и редкие огни
            float r=length(o.xz),a=atan(o.z,o.x),fr3=fwidth(r)+.004,s=r*.0327,ja=abs(fract(a/6.2831853*180.)-.5)*r*.0349,jr=abs(fract(r/1.35)-.5)*1.35;ja=r*.01745-ja;jr=.675-jr;L*=1.-.5*fine*max(smoothstep(.03+fr3,0.,ja),smoothstep(.03+fr3,0.,jr));
            float ln=0.;for(int i=0;i<4;i++){float q=i==0?31.4:i==1?35.0:i==2?39.8:43.4;ln+=smoothstep(.030+fr3,.0,abs(r-q))*min(1.,.03/fr3*2.+.2);}float sp=abs(fract(a/6.2831853*36.)-.5)*6.2831853*r/36.;ln+=smoothstep(.022+fr3,0.,3.14159*r/36.-sp)*.7*min(1.,.03/fr3*2.+.2);
            vec2 q=vec2(floor(a/6.2831853*720.),floor(r/.45));float de=h2(q+5.);L+=vec3(.52,.34,1.)*ln*.42+mix(vec3(1.,.70,.44),vec3(.70,.55,1.),step(.5,fract(de*77.)))*step(.985,de)*smoothstep(.10+fr3,.01,length(vec2((fract(a/6.2831853*720.)-.5)*r*.0087,(fract(r/.45)-.5)*.45)))*min(1.,.06/fr3)*1.2;}
          if(kind>3.5&&N.y>.8){ // улицы: огни машин по двум кольцам
            float r=length(o.xz),a=atan(w.z,w.x),fr2=fwidth(r);for(int i=0;i<2;i++){float f=float(i),q=a/6.2831853*52.+(i==0?1.:-1.)*t*.05,x=(fract(q)-.5)*6.2831853*r/52.,c=h2(vec2(floor(q),f));L+=(i==0?vec3(1.,.86,.74):vec3(.72,.52,1.))*step(.45,c)*exp(-x*x*3.4)*smoothstep(.05+fr2,.0,abs(r-22.35-f*.95))*1.1;}}
        }
        // светлая дымка между башнями: чем дальше и ниже, тем гуще. Она отделяет планы друг от друга
        float y=max(w.y-fl,0.),up=step(fl-.6,w.y),far=1.-exp(-max(D-34.,0.)*.0105),hz=exp(-y*.13)*far*up*mist;L=mix(L,vec3(.090,.060,.205)*(.85+.15*beat),hz*.42);
        L=mix(L,vec3(.012,.010,.028),(1.-exp(-max(D-90.,0.)*fg))*.8);gl_FragColor=vec4(max(L*dim,0.),1.);}` });
}

// город дальнего острова: одна модель, без волны
export function buildTown(data, sun, dome, floor) { const g = read(data); g.instanceCount = 1; const m = new T.Mesh(g, metal(sun, dome, { S: g.userData.S, floor, mist: .45, fog: .0030 })); m.frustumCulled = false; return m; }

export function buildCitadel(data, sun, dome) {
  const g = read(data), n = data.TW.length, W = new Float32Array(256 * 4); data.TW.forEach((w, i) => W.set(w, i * 4)); const tw = new T.DataTexture(W, 256, 1, T.RGBAFormat, T.FloatType); tw.needsUpdate = true;
  g.instanceCount = 6; g.setAttribute('turn', new T.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4, 5].map(k => (60 * k + 120) * Math.PI / 180)), 1));
  const m = new T.Mesh(g, metal(sun, dome, { S: g.userData.S, tw, wave: 1 })); m.position.y = FLOOR; m.frustumCulled = false; return m;
}

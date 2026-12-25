// Японские свечи: объёмное стекло цвета лунного жемчуга, чёткие грани, нить света внутри и тонкая гравировка.
// Все свечи одного цвета, тело и тень из одного материала: направление читается по форме графика.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { U, rnd, noise3D } from './crystal.js';

// Ряд цен, замкнутый в круг: тренд вверх, вниз, снова вверх, с откатами внутри каждого движения. Возвращает N+1 цен в −1…1
export function trend(N, waves, rough = .16) {
  const y = []; for (let i = 0; i <= N; i++) { const x = i / N * waves, f = x % 1, up = f < .58 ? f / .58 : 1 - (f - .58) / .42, e = up * up * (3 - 2 * up), h = 1 - .22 * (Math.floor(x) % 2); y.push((up * .45 + e * .55) * 2 * h - 1); }
  for (let i = 1; i < N; i++) y[i] += (i % 4 === 3 ? -1 : .4) * rough * (y[i + 1] > y[i - 1] ? 1 : -1) * (.6 + rnd() * .8);
  return y;
}

// list: {c:[x,y,z], a: поворот, w, d, lo, hi, L, T}; place — свой GLSL: vec3 where(vec3 центр, inout vec3 размер, out float туман)
export function buildCandles(list, { lite, bevel, step, place = '', face = false, melt = false, uniforms = {}, eye = '(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz' }) {
  const P = [], D = [], K = [], add = (q, y, w, h, d, kind) => { P.push(q.c[0], q.c[1] + y, q.c[2], q.a); D.push(w, h, d); K.push(1, q.seed, kind); };
  list.forEach((q, i) => {
    q.seed = (i * .618034) % 1; const { w, d, lo, hi } = q, rod = w * .10;
    add(q, (lo + hi) / 2, w, hi - lo, d, 0); // тело
    if (q.T - hi > .004) add(q, (hi + q.T) / 2, rod, q.T - hi, rod, 2); if (lo - q.L > .004) add(q, (lo + q.L) / 2, rod, lo - q.L, rod, 3); // фитили
  });
  const base = new RoundedBoxGeometry(1, 1, 1, lite ? 1 : 3, .25), g = new T.InstancedBufferGeometry(); g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal);
  g.setAttribute('iP', new T.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('iD', new T.InstancedBufferAttribute(new Float32Array(D), 3)); g.setAttribute('iK', new T.InstancedBufferAttribute(new Float32Array(K), 3)); g.instanceCount = K.length / 3;
  const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { t: U.t, env: U.env, bev: { value: bevel }, st: { value: step }, ...(melt ? { nt: { value: noise3D() } } : {}), ...uniforms }, defines: melt ? { MELT: 1 } : {}, transparent: melt, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 iP;attribute vec3 iD,iK;uniform float bev;varying vec3 vP,vN,vD,vE,vK;varying float vF,vZ;varying mat3 vM;${place || 'vec3 where(vec3 c,inout vec3 s,out float f){f=1.;return c;}'}
      void main(){vec3 s=iD;vec3 c=where(iP.xyz,s,vF);vZ=-c.z;float a=iP.w;${face ? `{vec3 e=${eye}-c;a=atan(e.x,e.z);}` : ''}mat3 R=mat3(cos(a),0.,-sin(a),0.,1.,0.,sin(a),0.,cos(a));vD=max(s*.5,vec3(1e-5));float r=min(bev,min(vD.x,min(vD.y,vD.z))*.96);
        vP=sign(position)*(vD-r)+normal*r;vN=normal;vK=iK;vE=transpose(R)*(${eye}-c);vM=mat3(modelMatrix)*R;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(c+R*vP,1.);}`,
    fragmentShader: `precision highp float;varying vec3 vP,vN,vD,vE,vK;varying float vF,vZ;varying mat3 vM;uniform sampler2D env;
      #ifdef MELT
      uniform highp sampler3D nt;
      #endif
      uniform float t,bev,st;
      // небо сцены и три студийных полосы света: они и дают стеклу чистые блики
      vec3 sky(vec3 d){vec3 c=textureLod(env,vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5),0.).rgb*3.2;float a=atan(d.z,d.x),h=smoothstep(-.35,.15,d.y)*smoothstep(.98,.6,d.y);
        vec3 w=abs(fract((a-vec3(.5,2.7,-1.7))/6.2831853+.5)-.5)*6.2831853;c+=vec3(.86,.78,1.)*(smoothstep(.20,.10,w.x)*1.25+smoothstep(.09,.04,w.y)*1.5+smoothstep(.34,.12,w.z)*.55)*h;c+=vec3(.30,.18,.75)*smoothstep(.55,1.,d.y)*.7;return c;}
      float ln(float x,float h){float a=fwidth(x)+1e-6;return smoothstep(h+a,max(h-a,0.),abs(x))*min(1.,2.*h/a);}
      void main(){if(vF<.004||vD.y<1e-4)discard;float burn=0.;
        #ifdef MELT
        {float q=clamp((textureLod(nt,vP*1.3+vK.y*3.,0.).r*.55+textureLod(nt,vP*4.+vK.y,0.).g*.45-.22)/.56,0.,1.),m=smoothstep(2.9,.95,vZ)*1.08;if(q<m)discard;burn=smoothstep(.16,.0,q-m)*step(.001,m);} // тело сгорает, остаётся пыльца
        #endif
        vec3 n=normalize(vN),v=normalize(vP-vE);float kd=vK.z,co=clamp(-dot(n,v),0.,1.),F=.05+.95*pow(1.-co,5.);
        float gy=clamp(vP.y/max(vD.y,1e-4)*.5+.5,0.,1.);vec3 tint=mix(vec3(.30,.13,1.),vec3(.56,.42,1.),gy),hot=vec3(.90,.83,1.),rl=sky(normalize(vM*reflect(v,n)));vec3 an=abs(n);float bv=smoothstep(.015,.22,1.-max(an.x,max(an.y,an.z)));vec3 C;
        if(kd<.5){
          vec3 rd=refract(v,n,.70),ir=1./(sign(rd)*max(abs(rd),vec3(1e-4)));vec3 q=(sign(rd)*vD-vP)*ir;float te=min(q.x,min(q.y,q.z));vec3 E=vP+rd*te,g=vD-abs(E);
          float hi=max(g.x,max(g.y,g.z)),lo=min(g.x,min(g.y,g.z)),md=g.x+g.y+g.z-hi-lo,back=exp(-md/bev*.9),depth=te/(vD.x*2.); // дальние рёбра видны сквозь стекло
          float l2=dot(rd.xz,rd.xz)+1e-5,tc=clamp(-dot(vP.xz,rd.xz)/l2,0.,te);vec3 M=vP+rd*tc;float ax=length(M.xz)/vD.x,ends=smoothstep(vD.y,vD.y-vD.x*.5,abs(M.y));
          float pulse=.72+.28*sin(M.y/st*1.1-t*2.2+vK.y*40.),core=exp(-ax*ax*9.)*.42+exp(-ax*ax*260.)*1.5; // нить света
          C=sky(normalize(vM*rd))*tint*.42+tint*(.085+.10*exp(-depth*1.5))+hot*core*ends*pulse+tint*back*.55;
          C+=mix(vec3(.20,.07,.95),vec3(.72,.58,1.),gy*gy)*(.16+.50*gy)*(.55+.45*exp(-ax*.8)); // к цене закрытия светлее
          // гравировка на боковых гранях: рамка и ценовые деления
          if(an.y<.5&&bv<.6){float side=an.x>an.z?0.:1.,W=mix(vD.z,vD.x,side),x=mix(vP.z,vP.x,side),in1=W*.24,dx=W-abs(x),dy=vD.y-abs(vP.y),fr=0.;
            if(vD.y>W*.55){float dd=min(dx,dy)-in1;fr=ln(dd,W*.016)*.55;float k=vP.y/st,id=floor(k+.5),big=step(abs(mod(id,5.)),.5),len=mix(.16,.34,big)*W,xx=x+W-in1;float tk=ln(k-id,W*.013/st)*smoothstep(len+W*.02,len,xx)*step(0.,xx)*step(in1*1.25,dy);fr=max(fr,tk*(.55+.45*big));}
            C=mix(C,C*.55+hot*.75,fr);C+=hot*.05*ln(dx-W*.10,W*.01);}
          C+=rl*F*.8+rl*.03+hot*bv*(.55+.6*dot(rl,vec3(.33)));
        }else{ // тень свечи: то же стекло, внутри та же нить света
          float y=vP.y/vD.y*(kd>2.5?-1.:1.);C=sky(normalize(vM*refract(v,n,.70)))*tint*.42+tint*.10+hot*pow(co,3.)*(.34+.30*smoothstep(-1.,-.4,-y))+rl*F*1.15+rl*.06+hot*smoothstep(.86,1.,y)*.35;
        }
        C+=hot*burn*1.6;gl_FragColor=vec4(C*vF,vF);}` }));
  m.frustumCulled = false; return m;
}

// Та же свеча пыльцой: точки на рёбрах, гранях и тени. put(вдоль времени, вглубь, высота, близость к ребру)
export function candleDust(n, { w, d, lo, hi, L, T }, put) {
  const h = hi - lo, ew = w * 4, ed = d * 4, eh = h * 4, es = ew + ed + eh, fw = w * h, fd = d * h, fs = 2 * (fw + fd) + 2 * w * d, rod = w * .05, side = () => rnd() < .5 ? -.5 : .5;
  for (let i = 0; i < n; i++) {
    const z = rnd(), u = rnd() - .5, any = lo + rnd() * h, end = rnd() < .5 ? lo : hi;
    if (z < .14) { const len = (lo - L) + (T - hi), q = rnd() * len; put(u * 2 * rod, side() * 2 * rod, q < lo - L ? L + q : hi + q - (lo - L), .9); continue; }
    if (z < .52) { const q = rnd() * es; q < ew ? put(u * w, side() * d, end, 1) : q < ew + ed ? put(side() * w, u * d, end, 1) : put(side() * w, side() * d, any, 1); continue; }
    const q = rnd() * fs, k = .12 + .4 * Math.pow((any - lo) / h, 1.6);
    q < 2 * fw ? put(u * w, side() * d, any, k) : q < 2 * (fw + fd) ? put(side() * w, u * d, any, k) : put(u * w, (rnd() - .5) * d, end, .5);
  }
}

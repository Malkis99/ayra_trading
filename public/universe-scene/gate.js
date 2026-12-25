// Портал рождается из самой планеты: кора расходится террасами, внутри видна глубина и тоннель,
// а огни, пыльцу и свечи этого мира затягивает внутрь.
import * as T from 'three';
import { U, rnd, pointFrag, additive, sizeGL, noise3D } from './crystal.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
// край разлома: один и тот же для коры планеты, стен и пыльцы
export const edgeGL = `uniform float po;uniform vec3 pw,e1,e2;float edge(float a){return po*(1.+.045*sin(a*2.+.6)+.05*sin(a*5.+4.2)+.05*sin(a*9.+2.)+.028*sin(a*23.)+.018*sin(a*41.+1.));}
 vec3 onGate(float a,float g){return cos(g)*pw+sin(g)*(cos(a)*e1+sin(a)*e2);}`;

export function buildGate(R, lite) {
  const u = { t: U.t, nt: { value: noise3D() }, R: { value: R }, po: { value: 0 }, wave: { value: 0 }, pull: { value: 0 }, pw: { value: V(0, 0, 1) }, e1: { value: V(1, 0, 0) }, e2: { value: V(0, 1, 0) }, tp: { value: null }, c: { value: [.5, .5] }, res: { value: [1, 1] } };
  const G = new T.Group(), add = m => { m.frustumCulled = false; G.add(m); return m; }; G.visible = false;
  const vs = body => `uniform float R;varying vec2 q;varying vec3 w;${edgeGL}void main(){q=uv;float a=uv.x*6.2831853,s=uv.y,E=edge(a);vec3 p;${body}vec4 m=modelMatrix*vec4(p,1.);w=m.xyz;gl_Position=projectionMatrix*viewMatrix*m;}`;
  // стены разлома: слои породы лесенкой уходят вглубь
  add(new T.Mesh(new T.PlaneGeometry(1, 1, lite ? 160 : 320, 56), new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide,
    vertexShader: vs('float k=s*7.,st=(floor(k)+smoothstep(.55,1.,fract(k)))/7.,dp=(floor(k)+smoothstep(0.,.55,fract(k)))/7.;p=onGate(a,E*(1.05-.40*st)*(1.+.05*sin(a*17.+floor(k)*2.1)*s))*R*(1.034-.52*dp);'),
    fragmentShader: `precision highp float;varying vec2 q;varying vec3 w;uniform highp sampler3D nt;uniform float t,po;
      void main(){vec3 nn=cross(dFdx(w),dFdy(w)),n=nn/max(length(nn),1e-9),v=normalize(cameraPosition-w);if(dot(n,v)<0.)n=-n;float qy=clamp(q.y,0.,1.),k=qy*7.,f=fract(k),a=q.x*6.2831853;
        float r1=textureLod(nt,w*.55,0.).r,r2=textureLod(nt,w*2.1,0.).g,rock=.45+.75*r1+.5*(r2-.5);
        float led=smoothstep(.10,.0,f)+smoothstep(.92,1.,f),in1=pow(qy,1.4),top=exp(-qy*16.);
        vec3 C=mix(vec3(.030,.013,.115),vec3(.16,.085,.46),r1)*rock*(.10+.42*max(dot(n,v),0.));
        C+=vec3(.34,.17,1.)*in1*in1*rock*(.55+.45*sin(a*5.+t*1.4+r1*6.)*.5)*.85; // свет идёт из глубины
        C+=mix(vec3(.45,.24,1.),vec3(.95,.86,1.),in1)*led*(.05+.62*in1)*(.5+.8*r2)+vec3(.80,.64,1.)*top*.45;
        float vein=smoothstep(.030,.0,abs(r1-.5))*smoothstep(.2,.6,r2);C+=vec3(1.,.66,.30)*vein*.45*(1.-in1);
        gl_FragColor=vec4(C*.68,1.);}` })));
  // дно: окно в тоннель времени
  add(new T.Mesh(new T.PlaneGeometry(1, 1, lite ? 96 : 160, 1), new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide,
    vertexShader: vs('p=onGate(a,E*.70*s)*R*.520;'),
    fragmentShader: `precision highp float;varying vec2 q;varying vec3 w;uniform sampler2D tp;uniform highp sampler3D nt;uniform float t,po;uniform vec2 c,res;void main(){vec2 p=gl_FragCoord.xy/res-c;vec4 d=texture2D(tp,p+.5);vec3 C=vec3(.0014,.0008,.007)*(1.-min(d.a,1.))+min(max(d.rgb,0.),8.);p.x*=res.x/res.y;
        C+=vec3(.42,.26,1.)*.0006/(dot(p,p)+.004)+mix(vec3(.30,.15,1.),vec3(.8,.66,1.),smoothstep(.8,1.,q.y))*pow(clamp(q.y,0.,1.),9.)*.40;
        // вихрь света в глубине: он и освещает стены
        {float r=clamp(q.y,0.,1.),a=q.x*6.2831853+log(r+.08)*2.2-t*.7,e=1.-smoothstep(.52,.86,po);vec2 z=vec2(cos(a),sin(a));float n=textureLod(nt,vec3(z*(.16+r*.22),r*.5-t*.12),0.).r,m=textureLod(nt,vec3(z*(.5+r*.5),r*.9-t*.2),0.).g;float arm=smoothstep(.40,.74,n*.7+m*.3);
          C+=(mix(vec3(.30,.13,1.),vec3(.82,.68,1.),arm)*arm*(.55*exp(-r*1.3))+vec3(.90,.82,1.)*exp(-r*r*26.)*1.3)*e;}gl_FragColor=vec4(C,1.);}` })));
  // сияние над разломом
  add(new T.Mesh(new T.PlaneGeometry(1, 1, 96, 12), new T.ShaderMaterial({ uniforms: u, ...additive, side: T.DoubleSide,
    vertexShader: vs('p=onGate(a,E*(.55+1.5*s))*R*(1.03+.10*s);'),
    fragmentShader: `precision highp float;varying vec2 q;uniform highp sampler3D nt;uniform float t,po;void main(){float a=q.x*6.2831853,r=.55+1.5*q.y,n=textureLod(nt,vec3(cos(a)*.35,sin(a)*.35,r*.35-t*.05),0.).r;
        float k=exp(-abs(r-1.)*5.)*smoothstep(0.,.25,q.y)*smoothstep(1.,.5,q.y);gl_FragColor=vec4(mix(vec3(.36,.17,1.),vec3(.8,.62,1.),k)*k*(.10+.55*smoothstep(.42,.75,n))*min(po*2.5,1.)*.30,1.);}` })));
  // пыльца и огни городов стекают по спирали к краю и уходят внутрь
  const n = lite ? 2200 : 6500, s = new Float32Array(n * 4).map(() => rnd()), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('s', new T.BufferAttribute(s, 4));
  add(new T.Points(g, new T.ShaderMaterial({ uniforms: { ...u, px: U.px }, ...additive, fragmentShader: pointFrag,
    vertexShader: `attribute vec4 s;uniform float t,R;varying vec3 vC;varying float vA;${sizeGL}${edgeGL}
      void main(){float q=fract(s.x+t*(.16+.20*s.y)),i=min(q/.7,1.),k=max(q-.7,0.)/.3,a=s.w*6.2831853+4.6*q*q+1.2*k,E=edge(a),g=mix(1.05+1.1*s.z,E*(1.02-.02*s.y),1.-pow(1.-i,1.7));g=mix(g,E*.62,k);
        float r=R*(1.022+(.03+.26*s.y*s.y)*sin(min(i,1.)*3.1416)-.34*k*k);vec4 m=modelViewMatrix*vec4(onGate(a,g)*r,1.);gl_Position=projectionMatrix*m;float f;gl_PointSize=min(psize(.0105+.012*step(.97,s.y),-m.z,f),14.);
        vC=s.z>.76?vec3(1.,.70,.34):mix(vec3(.45,.27,1.),vec3(.93,.88,1.),i*i);vA=f*smoothstep(0.,.14,q)*smoothstep(1.,.86,q)*min(1.,po*3.)*(.25+.55*i);}` })));
  // открыть портал в сторону dir
  const aim = dir => { u.pw.value.copy(dir).normalize(); u.e1.value.crossVectors(V(0, 1, 0), u.pw.value).normalize(); u.e2.value.crossVectors(u.pw.value, u.e1.value); };
  const reset = () => { u.po.value = u.wave.value = u.pull.value = 0; G.visible = false; };
  return { G, u, R, aim, reset, calm: 1 };
}

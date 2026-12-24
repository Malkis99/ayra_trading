// Переход в мир: портал, тоннель времени и выход, сквозь который виден сайт.
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { noise3D } from './crystal.js';
// Сами частицы (пыльца, кольца времени) и свечи — в tunnel.js, сюда они приходят картинкой tp

// Портал и тоннель рисуются поверх сцены одним проходом
export function buildWarp(uTime) {
  const pass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, nt: { value: noise3D() }, t: uTime, c: { value: [.5, .5] }, asp: { value: 1 }, py: { value: .001 }, r: { value: 0 }, d: { value: 0 }, s: { value: 0 }, light: { value: 0 }, me: { value: 0 }, turn: { value: 0 }, tp: { value: null } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `precision highp float;varying vec2 v;uniform sampler2D tDiffuse,tp;uniform highp sampler3D nt;uniform vec2 c;uniform float t,asp,py,r,d,s,light,me,turn;
      #define TX(p) textureLod(nt,p,0.)
      #define TAU 6.2831853
      vec3 tunnel(vec2 p){vec4 dots=texture2D(tp,p/vec2(asp,1.)+.5);dots=vec4(dots.r>=0.?min(dots.r,8.):0.,dots.g>=0.?min(dots.g,8.):0.,dots.b>=0.?min(dots.b,8.):0.,dots.a>=0.?min(dots.a,1.):0.);vec2 p0=p;
        float z0=.42/(length(p)+.015);p+=vec2(sin(z0*.35+t*.5),cos(z0*.29+t*.4))*.045*min(z0,6.)*.35; // тоннель изгибается
        float R=length(p),z=.42/(R+.015),u=z+d,dz=.42/((R+.015)*(R+.015))*py,a=fract(atan(p.y,p.x)/TAU+z*.020*(1.+.7*s)+turn);
        float near=smoothstep(9.,1.2,z),fog=exp(-z*.16);vec3 C=vec3(0.);
        // стены: тихая туманность, чтобы частицы читались
        vec2 q=vec2(cos(a*TAU),sin(a*TAU));vec3 n=TX(vec3(q*.17,u*.028)).rgb,m=TX(vec3(q*.42+n.xy*.12,u*.045)).rgb;
        float f=pow(1.-abs(n.r*.6+m.g*.4-.5)*2.,6.);C+=(vec3(.0014,.0008,.007)+vec3(.0016,.0007,.009)*f)*fog*smoothstep(9.,4.,z)*(1.+.6*light);
        // искра жителя летит впереди
        {vec2 k=vec2(cos(t*1.7),sin(t*2.3))*.075;float e=length(p0-k);C+=vec3(1.,.62,.22)*(.00012/(e*e+.0002)+.012*exp(-e*22.))*me;}
        // свет в конце
        {float R=length(p0);C+=vec3(.42,.26,1.)*(.0006*(1.+5.*light)/(R*R+.004))+vec3(.60,.44,1.)*light*.06*exp(-R*4.);}C=C*(1.-dots.a)+dots.rgb;
        return C;}
      void main(){
        vec2 p=(v-c)*vec2(asp,1.);float R=length(p),a=atan(p.y,p.x);vec2 q=vec2(cos(a),sin(a));
        float wob=(TX(vec3(q*.10,t*.05)).r-.5)*.16+(TX(vec3(q*.30,t*.11)).g-.5)*.05,E=r*(1.+wob),k=R-E,w=py*1.5;
        float in1=r>0.?smoothstep(w,-w,k):0.;
        vec3 C=vec3(0.);if(in1<1.){float L=r>0.?.10*r*r/(R*R+.004):0.;vec2 o=q/vec2(asp,1.)*min(L,.12)*.6;float sw=L*2.2;C=texture2D(tDiffuse,v-o+vec2(-q.y/asp,q.x)*sw*.05).rgb*(1.-.65*smoothstep(.3,1.1,r));} // пространство изгибается у края
        if(in1>0.)C=mix(C,tunnel(p),in1);
        if(r>0.){float g=r/(abs(k)*(k>0.?30.:26.)+.012*r+.0015)*.0075,sp=pow(TX(vec3(q*1.4+t*.02,R*1.1-t*.35)).b,5.)*9.;
          C+=(mix(vec3(.42,.18,1.),vec3(1.,.93,1.),clamp(g*.55,0.,1.))*g*(1.+.8*wob*6.)+vec3(.80,.60,1.)*sp*exp(-abs(k)/r*7.)*.22)*smoothstep(2.4,1.2,r);}
        gl_FragColor=vec4(C,1.);}`,
  });
  pass.enabled = false; return pass;
}

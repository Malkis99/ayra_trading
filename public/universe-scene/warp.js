// Полёт в мир: падение в портал планеты (сам портал в gate.js) и тоннель времени.
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { noise3D } from './crystal.js';
// Сами частицы (пыльца, кольца времени) и свечи — в tunnel.js, сюда они приходят картинкой tp

export function buildWarp(uTime) {
  const pass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, nt: { value: noise3D() }, t: uTime, c: { value: [.5, .5] }, asp: { value: 1 }, py: { value: .001 }, mx: { value: 0 }, dash: { value: 0 }, d: { value: 0 }, s: { value: 0 }, light: { value: 0 }, me: { value: 0 }, turn: { value: 0 }, tp: { value: null } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `precision highp float;varying vec2 v;uniform sampler2D tDiffuse,tp;uniform highp sampler3D nt;uniform vec2 c;uniform float t,asp,py,mx,dash,d,s,light,me,turn;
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
      void main(){vec2 p=(v-c)*vec2(asp,1.);vec3 C=vec3(0.);
        // падение внутрь: лёгкий смаз к центру портала, затем только тоннель
        if(mx<1.){float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);if(dash>0.){for(int i=0;i<7;i++)C+=texture2D(tDiffuse,v-(v-c)*dash*(float(i)+j)/7.).rgb;C/=7.;}else C=texture2D(tDiffuse,v).rgb;}
        if(mx>0.)C=mix(C,tunnel(p),mx);
        gl_FragColor=vec4(C,1.);}`,
  });
  pass.enabled = false; return pass;
}

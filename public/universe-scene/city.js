// Вокруг цитадели (citadel.js): шесть каналов из озера, водопады с края, сияние в сердце города и луч сквозь камень.
import * as T from 'three';
import { U, additive } from './crystal.js';
import { NT, TOP, LAKE, falls } from './base.js';

const RAD = Math.PI / 180;
export const RIM = 47.6, CANAL = [0, 1, 2, 3, 4, 5].map(k => (90 + 60 * k) * RAD);

// ---------- каналы: из озера к краю, дальше вода падает вниз
function canals(sun) {
  const p = [], s = []; CANAL.forEach((a, k) => { const c = Math.cos(a), n = Math.sin(a), N = 12, at = (u, v) => { const r = LAKE - .2 + v * (RIM - LAKE + .35), x = (u - .5) * 3.5; return [c * r - n * x, TOP + .40, n * r + c * x]; }; for (let i = 0; i < N; i++) for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) { p.push(...at(u, (i + v) / N)); s.push(u, (i + v) / N, k); } });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('s', new T.Float32BufferAttribute(s, 3));
  const m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: U.t, nt: NT, sun: { value: sun } }, vertexShader: 'attribute vec3 s;varying vec3 q,w;void main(){q=s;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `precision highp float;varying vec3 q,w;uniform vec3 sun;uniform float t;uniform highp sampler3D nt;void main(){vec3 V=normalize(cameraPosition-w);float y=q.y*21.8-t*.55,a=textureLod(nt,vec3(q.x*.13+q.z*.3,y*.045,t*.02),0.).r,b=textureLod(nt,vec3(q.x*.42+q.z*.3,y*.10,t*.04),0.).g,e=1.-abs(q.x*2.-1.);
      vec3 N=normalize(vec3((a-.5)*.16,1.,(b-.5)*.16)),R=reflect(-V,N);float F=.04+.96*pow(1.-max(dot(N,V),0.),4.),sl=max(dot(R,sun),0.);
      vec3 L=mix(vec3(.003,.014,.028),vec3(.012,.058,.105),pow(a*.6+b*.4,2.)*1.8);L+=vec3(.55,.86,1.)*pow(a*.45+b*.55,7.)*4.*(.25+.75*q.y*q.y);L=mix(L,vec3(.070,.080,.17)*exp(-R.y*3.)+vec3(1.,.74,.52)*pow(sl,60.)*.35,F);
      L+=vec3(.42,.80,1.)*(smoothstep(.055,.02,e)*.42+exp(-e*9.)*.05);gl_FragColor=vec4(L,1.);}` })); m.frustumCulled = false; return m;
}

// сияние в сердце города, луч сквозь камень и облака под платформой
function aura(lite) {
  const G = new T.Group(), face = 'varying vec2 v;uniform vec2 s;uniform float y0;varying float nr;void main(){nr=smoothstep(26.,70.,length(cameraPosition.xz));v=position.xy*2.;vec3 e=normalize(vec3(cameraPosition.x,0.,cameraPosition.z)),r=vec3(e.z,0.,-e.x);gl_Position=projectionMatrix*viewMatrix*vec4(r*position.x*2.*s.x+vec3(0.,y0+position.y*2.*s.y,0.),1.);}';
  const card = (w, h, y, frag, o = 1) => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ ...additive, uniforms: { t: U.t, beat: U.beat, nt: NT, s: { value: new T.Vector2(w, h) }, y0: { value: y } }, vertexShader: face, fragmentShader: 'precision highp float;varying vec2 v;varying float nr;uniform float t,beat;uniform highp sampler3D nt;' + frag })); m.frustumCulled = false; m.renderOrder = o; G.add(m); };
  card(27, 27, 20, 'void main(){float r=length(v*vec2(1.,.92)),n=textureLod(nt,vec3(v*.16,t*.01),0.).r,e=smoothstep(1.,.35,abs(v.x));float I=(exp(-r*r*5.5)*.13+exp(-length((v+vec2(0.,.62))*vec2(1.,2.))*4.)*.26)*e*smoothstep(1.,.62,abs(v.y))*(.75+.5*n)*(.92+.12*beat)*nr;gl_FragColor=vec4(mix(vec3(.42,.22,1.),vec3(1.,.72,.98),exp(-r*4.))*I,1.);}', -1);
  card(3.2, 92, 12, 'void main(){float x=abs(v.x),y=v.y,up=smoothstep(1.,.15,y)*smoothstep(-1.,-.55,y),p=.75+.25*textureLod(nt,vec3(.3,y*1.4-t*.05,.2),0.).r*2.;gl_FragColor=vec4((vec3(1.,.90,1.)*exp(-x*42.)*.85+vec3(.58,.34,1.)*(exp(-x*9.)*.20+exp(-x*3.2)*.045))*up*p*(.85+.2*beat)*(.25+.75*nr),1.);}', 1);
  return G;
}

export function buildCity(lite, tall, sun) {
  const G = new T.Group(); G.add(canals(sun), aura(lite));
  G.add(falls(CANAL.map(a => [a, RIM + .3, 3.4, TOP + .40, 47]), lite, lite ? 2200 : 5200, .9)); return G;
}

// AYRA Universe: сцена, камера, интерфейс. Сборка не нужна, three.js 0.170 грузится с CDN.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { U, H, buildCrystal, buildOrbit, anchorOf, noise3D } from './crystal.js';
import { bakeSky, buildSpace, buildNerves, buildStreams, buildWorlds, buildAvatar, buildSpark } from './worlds.js';
import { buildGalaxy } from './galaxy.js';
import { buildSky, dirOf } from './sky.js';
import { buildLake, boulders, EYE, TOP } from './base.js';
import { buildCity } from './city.js';
import { load, bakeEnv, buildCapital, buildTraffic, dressWorlds, setTier, RISE, DIM, AWAY } from './arch.js';
import { createQuality, isWeak } from './quality.js';
import { buildPads, PAD } from './pads.js';
import { wilds } from './isles.js';
import { buildHole } from './hole.js';
import { buildWarp } from './warp.js';
import { buildTunnel } from './tunnel.js';
import { createSound } from './sound.js';
import { AGENTS, OWNER, WORLDS, HOLE, STATS, titleFor, xpNext, EN, L } from './data.js';

// Сцена живёт сама по себе или внутри сайта AYRA Trading (?host=1): тогда вход и персонаж приходят от сайта.
// Пароль сцена не видит никогда: форму показывает сайт, сюда приходят только имя, уровень и характеристики.
const HOST = new URLSearchParams(location.search).get('host') === '1' && window.parent !== window;
const BACK = new URLSearchParams(location.search).get('back') === '1'; // вернулись с сайта
let quiet = false; // примерка панелей под снимком: сайту и камере о ней знать не нужно
const tell = type => { if (HOST && !quiet) window.parent.postMessage({ ayra: type }, location.origin); };

const $ = i => document.getElementById(i), V = (x, y, z) => new T.Vector3(x, y, z);
const small = () => innerWidth <= 820, esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const lite = matchMedia('(pointer:coarse)').matches || small();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), ease = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;

// подписи страницы на языке зрителя
document.documentElement.lang = EN ? 'en' : 'ru';
if (EN) { for (const [i, t] of [['grow', 'Growth'], ['open', 'Open'], ['exit', 'To the site']]) $(i).textContent = t; $('go').placeholder = 'Where to?'; $('go').ariaLabel = 'Where to?'; $('x').ariaLabel = 'Close'; $('logo').ariaLabel = 'AYRA'; $('team').ariaLabel = 'AYRA team'; $('tabs').ariaLabel = 'Places of the Universe'; $('gl').ariaLabel = 'The three-dimensional AYRA Universe. Drag to turn, scroll or pinch to zoom.'; $('there').firstElementChild.textContent = 'This is how the site unfolds. Here it is a picture of the page, the real one opens on the site.'; $('home').textContent = 'Back to the Universe'; $('live').textContent = 'Open the test version'; $('fail').firstChild.textContent = '3D could not start on this device. Try the latest Chrome or Safari.'; }
if (HOST) { document.body.classList.add('host'); $('exit').hidden = false; $('exit').onclick = () => tell('exit'); }

// ---------- память одного зрителя
const save = { name: 'MALKIS', body: 'liora', lvl: 7 };
try { Object.assign(save, JSON.parse(localStorage.getItem('ayra_universe') || '{}')); } catch {}
const keep = () => { try { localStorage.setItem('ayra_universe', JSON.stringify(save)); } catch {} };

// ---------- сцена
let renderer;
try { renderer = new T.WebGLRenderer({ canvas: $('gl'), antialias: false, alpha: true, powerPreference: 'high-performance' }); } catch (e) { $('fail').style.display = 'grid'; throw e; }
renderer.autoClear = true; renderer.setClearColor(0x000000);
const tall = innerWidth / innerHeight < .8; // узкий экран телефона
const FOV = tall ? 56 : 40, scene = new T.Scene(), cam = new T.PerspectiveCamera(FOV, 1, .1, 900);
// Размеры постоянны: Кристалл в CS раз больше своей модели (в V1.2 было 4; на узком экране чуть меньше, чтобы не закрывать подписи сотрудников) и всегда один и тот же, где бы ни была камера. PS: масштаб планет, в которые можно войти
const CS = tall ? 4.4 : 4.8, CY = (H + .9) * (CS - 1), PS = 3.3;
// Миры парят вокруг столицы на своих местах и сами никуда не двигаются. На узком экране у них своя расстановка: ближе и на разных высотах
const HOVER = 13.4;
for (const w of WORLDS) { w.base = V(...(tall ? w.posTall : w.pos)); w.dir = V(w.base.x, 0, w.base.z).normalize(); w.out = V(Math.sin(w.face), 0, Math.cos(w.face)); w.v = w.base.clone().add(V(0, w.enter ? HOVER : w.eye, 0)); w.at = w.v.clone(); }

const mark = (m => k => { m[k] = Math.round(performance.now()); })(window.__marks = {}); mark('gl');
// тяжёлые картинки (туманность для граней, поверхность планеты) видеокарта считает в фоне: шейдеры собираются параллельно, страница не замирает
const bakes = [], later = { rt: null, getRenderTarget: () => null, setRenderTarget(r) { this.rt = r; }, render(s, c) { bakes.push([s, c, this.rt]); } };
// тяжёлые разовые шейдеры: число шагов отдаём числом снаружи. Сборка в несколько раз короче, результат до пикселя тот же
const quick = m => { const f = m.fragmentShader, g = f.replace(/for\(int i=0;i<(\d);i\+\+\)\{s\+=a\*ns/, (q, n) => { m.uniforms.oc = { value: +n }; return 'for(int i=0;i<oc;i++){s+=a*ns'; }); if (g !== f) { m.fragmentShader = g.replace('float fb(', 'uniform int oc;float fb('); m.needsUpdate = true; } };
const develop = async ([s, c, rt]) => { s.traverse(o => { if (o.material?.fragmentShader && !o.material.uniforms.oc) quick(o.material); }); renderer.setRenderTarget(rt); const ok = renderer.compileAsync(s, c).catch(() => {}); renderer.setRenderTarget(null); await ok; renderer.setRenderTarget(rt); renderer.render(s, c); renderer.setRenderTarget(null); };
bakeSky(later, lite); const skyReady = develop(bakes.pop());
const space = buildSpace(lite, CS), cry = buildCrystal(), cu = cry.userData.u, orbit = buildOrbit(lite);
mark('crystal'); const wake2 = { value: 0 }, nerves = buildNerves(lite, wake2, CY - H * CS + .1), hero = buildAvatar(), spark = buildSpark();
mark('hero'); hero.position.set(0, 7, 30); // персонаж парит над главной аллеей, Кристалл у него за спиной
cry.scale.setScalar(CS); cry.position.y = CY; orbit.scale.setScalar(CS); orbit.position.y = CY;
// точки света внутри камня и на его орбите растут вместе с ним, поэтому вблизи он выглядит как прежде
const PXC = { value: 1 }; for (const g of [cry, orbit]) g.traverse(o => { if (o.material?.uniforms?.px === U.px) o.material.uniforms.px = PXC; });
// пол-галактика и чёрная дыра: далеко за планетами, её диск не достаёт ни до одной орбиты
const SK = { az: 0, el: 0, z: 1, zt: 1, va: 0, ve: 0, to: null, idle: 0, x: 0, y: 0 }; // взгляд на небо
const SKY = { az: tall ? -29 : -67, el: tall ? 25 : 17.5, p: V(-8, 214, -4) }, sky = buildSky(lite, tall, SKY.az), sun = sky.userData.sun, worlds = buildWorlds(lite, later), pads = buildPads(WORLDS, lite, sun);
mark('sky+worlds'); pads.forEach(g => { const w = g.userData.w; g.position.copy(w.base); g.rotation.y = w.face; });
worlds.forEach(g => g.scale.setScalar(PS));
const envReady = Promise.all([bakeEnv(renderer, sun, sky.userData.dome, lite ? 128 : 256), ...bakes.map(develop)]);
// от каждого мира к ближайшему каналу: низкая дуга, которая не поднимается над городом
const busy = new Set(), routes = WORLDS.map(w => { const at = Math.atan2(w.base.z, w.base.x), k = [0, 1, 2, 3, 4, 5].map(k => (90 + 60 * k) * Math.PI / 180).filter(k => !busy.has(k)).sort((a, b) => Math.abs(Math.atan2(Math.sin(a - at), Math.cos(a - at))) - Math.abs(Math.atan2(Math.sin(b - at), Math.cos(b - at))))[0]; busy.add(k); const A = V(Math.cos(k) * 67.6, -5.3, Math.sin(k) * 67.6), D = w.base.clone().addScaledVector(w.dir, -PAD.R * PAD.K * 1.04).add(V(0, -.6, 0)), L = A.distanceTo(D); return [A, A.clone().add(V(Math.cos(k), .10, Math.sin(k)).multiplyScalar(L * .38)), D.clone().addScaledVector(w.dir, -L * .34).add(V(0, L * .05, 0)), D]; }), streams = buildStreams(routes, lite);
const lake = buildLake(lite, tall, sun, sky.userData.dome, WORLDS.filter(w => w.enter)), city = buildCity(lite, tall, sun), galaxy = buildGalaxy(lite, sun), hole = buildHole(lite, HOLE.v = tall ? V(27, 48, -205) : V(114, 27, -204), tall ? 6.3 : 6.1, .30), PLACES = [...WORLDS, HOLE]; mark('lake+galaxy');
// камни-странники: два редких пояса вокруг города и несколько больших глыб вдали
const drift = boulders(lite ? 46 : 90, i => { const h = k => { const x = Math.sin(i * 91.7 + k * 47.3) * 43758.5; return x - Math.floor(x); }, a = h(1) * 6.283, q = h(2); return i % 3 === 0 ? [Math.cos(a) * (165 + q * 80), 4 + (h(3) - .5) * 80, Math.sin(a) * (165 + q * 80), .9 + h(4) ** 3 * 4.2] : [Math.cos(a) * (72 + q * 18), TOP - 6 - h(3) * 40, Math.sin(a) * (72 + q * 18), .25 + h(4) ** 3 * 2.0]; }, sun, { orb: 1, fog: .0040 });
// модель города большая, поэтому приходит отдельно. full для HIGH и ULTRA, lite для остальных; при смене уровня новая модель заменяет старую
let firstTown = null, built = 0, capital = null, kit = ''; const dome = sky.userData.dome, traffic = buildTraffic(lite), loadMs = { model: 0, shown: 0 }; city.add(traffic);
async function models(k) {
  if (kit === k) return; const was = kit; kit = k; const t0 = performance.now();
  try {
    const d = await import(k === 'full' ? './models-full.js' : './models-lite.js').then(load); if (kit !== k) return; const c = buildCapital(d.city, sun), w = dressWorlds(pads, d, sun), box = new T.Group(); box.add(c, ...w.parts); box.position.y = city.position.y;
    await envReady; await prepare([box]); const reveal = await firstTown; if (kit !== k) return; if (capital) { city.remove(capital); capital.userData.free(); } city.add(capital = c); w.swap(); await prepare(pads); loadMs.model = Math.round(performance.now() - t0); loadMs.kit = k; built = 1; reveal();
  } catch (e) { console.error(e); kit = was; built = 1; (await firstTown)?.(); }
}
// Видеокарта собирает шейдеры и забирает модели заранее, по одной детали на крошечном кадре. Поэтому первый прилёт в любой мир идёт без рывка
const tiny = new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, samples: 4 }), eyeW = new T.PerspectiveCamera(90, 1, .1, 5000); eyeW.position.z = 400; eyeW.layers.set(9);
const leaves = L => { const out = []; for (const r of L) r.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine) && !o.userData.warm) out.push(o); }); return out; };
const build = roots => { renderer.setRenderTarget(tiny); const p = Promise.all(roots.map(r => renderer.compileAsync(r, cam, scene).catch(() => {}))); renderer.setRenderTarget(null); return p; }, warmed = new Set();
async function prepare(roots, ok = build(roots)) {
  let step = 0; if (tiny.samples !== comp.renderTarget1.samples) { tiny.samples = comp.renderTarget1.samples; tiny.dispose(); }  const gl = renderer.getContext(), L = leaves(roots); await ok; const own = o => o.material.vertexShader + o.material.fragmentShader + o.type + Object.keys(o.geometry.attributes); // одинаковые шейдеры ждать второй раз незачем
  for (const o of L) {
    o.userData.warm = 1; const up = [], f = o.frustumCulled; let top = o; for (let p = o; p; p = p.parent) { up.push([p, p.visible]); p.visible = true; top = p; } const m = o.layers.mask; o.layers.set(9); o.frustumCulled = false;
    const sc = top.isScene ? top : Object.assign(new T.Scene(), { children: [top] }), n = renderer.info.autoReset; renderer.info.autoReset = false; renderer.setRenderTarget(tiny); renderer.render(sc, eyeW); renderer.setRenderTarget(null); renderer.info.autoReset = n; o.layers.mask = m; o.frustumCulled = f; for (const [p, v] of up) p.visible = v;
    const k = own(o), big = (o.geometry.attributes.position?.count || 0) > 30000; if (warmed.has(k) && !big) continue; warmed.add(k); if (++step % 3 && !big) continue; // по три шейдера за раз
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); await tick(); for (let i = 0; i < 300 && gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await tick(); gl.deleteSync(s);
  }
}
// тоннель времени собираем при запуске, пока мир ещё появляется, а не после прилёта в Trading
async function readyTunnel() {
  if (calm || tunnel) return; const c = {}, spy = { getRenderTarget: () => null, getClearAlpha: () => 0, setClearAlpha() {}, setRenderTarget() {}, clear() {}, render(a, b) { c.s = a; c.c = b; } }; const q = buildTunnel(lite, tall); q.render(spy, 64, 64);
  renderer.setRenderTarget(q.rt); const ok = renderer.compileAsync(c.s, c.c).catch(() => {}); renderer.setRenderTarget(null); await ok; if (!tunnel) { tunnel = q; warp.uniforms.tp.value = q.rt.texture; tube(); }
}
const tick = (() => { const c = new MessageChannel(), q = []; c.port1.onmessage = () => q.shift()?.(); return () => new Promise(r => { q.push(r); setTimeout(() => c.port2.postMessage(0), 1); }); })();
const wild = wilds(tall ? [[-120, -40, -210, 9], [150, 30, -240, 11], [-170, 30, 130, 9]] : [[-230, 30, -130, 11], [196, -46, -196, 9], [226, 10, 96, 8], [-176, -44, 176, 9]], lite, sun);
scene.add(sky, space, lake, city, ...pads, streams, wild, drift, galaxy, hole, cry, orbit, nerves, ...worlds, hero, spark);

mark('scene'); const comp = new EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 0 }));
const bloom = new UnrealBloomPass(new T.Vector2(4, 4), tall ? .22 : .26, .72, .34);
bloom.bloomTintColors = [[.96, .92, 1], [.87, .81, 1], [.76, .68, 1], [.69, .59, 1], [.64, .54, 1]].map(c => new T.Vector3(...c));
const DV = { value: new T.Vector2(1, 1) }, DM = { value: new T.Vector2(1, 1) }; // какая часть буфера занята кадром: чёткость меняется без перевыделения памяти
const last = new ShaderPass({ uniforms: { tDiffuse: { value: null }, bl: { value: null }, dv: DV, dm: DM, tx: { value: new T.Vector2() }, sh: { value: 0 }, t: U.t, as: { value: 1 }, py: { value: .001 }, ex: { value: 0 }, rv: { value: 9 }, rc: { value: [.5, .5] }, nt: { value: noise3D() } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse,bl;uniform vec2 dv,dm,tx;uniform float t,as,py,ex,rv,sh;vec3 px(vec2 u){vec3 c=texture2D(tDiffuse,min(u,dm)).rgb;return vec3(c.r>=0.?min(c.r,40.):0.,c.g>=0.?min(c.g,40.):0.,c.b>=0.?min(c.b,40.):0.);}uniform vec2 rc;uniform highp sampler3D nt;void main(){vec2 q=v-.5;float r=dot(q,q);
    vec2 w=v*dv;vec3 c=px(w);
    if(sh>0.){vec3 a=px(w+vec2(tx.x,0.)),b=px(max(w-vec2(tx.x,0.),0.)),d=px(w+vec2(0.,tx.y)),e=px(max(w-vec2(0.,tx.y),0.)),lo=min(c,min(min(a,b),min(d,e))),hi=max(c,max(max(a,b),max(d,e)));c=clamp(c+(c-(a+b+d+e)*.25)*sh,lo,hi);} // кадр меньше экрана: возвращаем чёткость граней без ореолов
    c+=texture2D(bl,v).rgb;
    if(rv<8.){float d=length((v-rc)*vec2(as,1.));c=c*smoothstep(rv,rv*.35,d)+vec3(.42,.26,1.)*exp(-pow(abs(d-rv*.8)*7.,2.))*.05*smoothstep(1.3,.2,rv);} // мир открывается от огонька
    c*=1.-r*1.05;c*=1.5;float L=max(c.r,max(c.g,c.b))+1e-5,M=1.-exp(-L);c=mix(c/L*M,1.-exp(-c),smoothstep(.55,1.6,L));{float l=dot(c,vec3(.3,.55,.15));c=max(mix(vec3(l),c,1.+.75*exp(-l*3.5)),0.);}c=pow(c,vec3(1./2.2));c=max(c-.02,0.)*1.02;
    c+=(fract(sin(dot(gl_FragCoord.xy+fract(t)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.016;
    // выход из тоннеля: дыра, за которой уже открыт сайт, и сияющий край
    float al=1.;if(ex>0.){vec2 p=q*vec2(as,1.);float R=length(p),a=atan(p.y,p.x);vec2 e=vec2(cos(a),sin(a));float E=ex*(1.+(textureLod(nt,vec3(e*.10,t*.06),0.).r-.5)*.10+(textureLod(nt,vec3(e*.24,t*.14),0.).g-.5)*.04),k=R-E;
      al=smoothstep(-py*1.5,py*1.5,k);float g=1./(1.+abs(k)*(k>0.?16.:34.)/(.35+ex)),f=pow(g,5.)*.38+pow(1./(1.+abs(k)*210.),2.)*.7;f*=smoothstep(1.7,.9,ex);c=c*al+mix(vec3(.45,.22,1.),vec3(1.,.95,1.),clamp(pow(1./(1.+abs(k)*90.),2.)*1.3,0.,1.))*f;al=max(al,min(f,1.)*.55);}
    gl_FragColor=vec4(c,al);}` });
// защита: один битый пиксель на чужой видеокарте не должен гасить весь кадр. Проверка стоит прямо в свечении и в последнем проходе
{ const m = bloom.materialHighPassFilter, k = 'vec4 texel = texture2D( tDiffuse, vUv );'; if (!m.fragmentShader.includes(k)) throw new Error('bloom'); m.uniforms.dv = DV; m.uniforms.dm = DM; m.fragmentShader = 'uniform vec2 dv,dm;' + m.fragmentShader.replace(k, k.replace('vUv', 'min(vUv*dv,dm)') + ' texel.r=texel.r>=0.?min(texel.r,12.):0.;texel.g=texel.g>=0.?min(texel.g,12.):0.;texel.b=texel.b>=0.?min(texel.b,12.):0.;texel.a=1.;'); m.needsUpdate = true; }
// свечение считаем как прежде, но складываем с кадром в последнем проходе. Раньше ради этого большой кадр со сглаживанием собирался дважды
{ const blend = bloom.fsQuad.render.bind(bloom.fsQuad); bloom.fsQuad.render = r => { if (bloom.fsQuad.material !== bloom.blendMaterial) blend(r); }; last.uniforms.bl.value = bloom.renderTargetsHorizontal[0].texture; }
const seen = new RenderPass(scene, cam), warp = buildWarp(U.t); let tunnel = null;
{ const m = warp.material; m.uniforms.dv = DV; m.uniforms.dm = DM; m.fragmentShader = m.fragmentShader.replaceAll('texture2D(tDiffuse,', 'SC(').replace('uniform sampler2D tDiffuse,tp;', 'uniform sampler2D tDiffuse,tp;uniform vec2 dv,dm;vec4 SC(vec2 u){return texture2D(tDiffuse,min(u*dv,dm));}'); }
const glow = bloom.strength, tube = () => { const u = warp.uniforms; if (!tunnel) { tunnel = buildTunnel(lite, tall); u.tp.value = tunnel.rt.texture; } const v = tunnel.u; v.d.value = u.d.value; v.sp.value = u.s.value; v.turn.value = u.turn.value; const k = res * DV.value.y * Math.min(1, Math.sqrt(2.8e6 / (W * Hh * res * res))); tunnel.render(renderer, Math.round(W * k), Math.round(Hh * k)); };
comp.addPass(seen); comp.addPass(warp); comp.addPass(bloom); comp.addPass(last);
let dpr = 1, res = 1, W = 1, Hh = 1; // dpr: чёткость холста, res: чёткость самой картинки. Их задаёт quality.js; холст при подстройке не трогаем, поэтому нет заминки
function size() { W = innerWidth; Hh = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(W, Hh, false); cam.aspect = W / Hh; cam.updateProjectionMatrix(); warp.uniforms.asp.value = last.uniforms.as.value = W / Hh; last.uniforms.py.value = 1 / (Hh * dpr); grain(); if (S.view) S.fit = pose(S.view); }
let FW = 1, FH = 1, RH = 1, part_ = 1; // FW×FH: буфер кадра, RH: сколько строк в нём занято сейчас
function grain() { FW = Math.max(2, Math.round(W * res)); FH = Math.max(2, Math.round(Hh * res)); comp._pixelRatio = 1; comp.setSize(FW, FH); bloom.setSize(FW * Q.bloom, FH * Q.bloom); last.uniforms.bl.value = bloom.renderTargetsHorizontal[0].texture; crop(part_); }
function crop(k) {
  part_ = k; const w = Math.max(2, Math.round(FW * k)), h = RH = Math.max(2, Math.round(FH * k)); for (const r of [comp.renderTarget1, comp.renderTarget2]) { r.viewport.set(0, 0, w, h); r.scissor.set(0, 0, w, h); }
  DV.value.set(w / FW, h / FH); DM.value.set((w - .5) / FW, (h - .5) / FH); last.uniforms.tx.value.set(1 / FW, 1 / FH); const up = Hh * dpr / h; last.uniforms.sh.value = up > 1.04 ? Math.min(.85, .30 + (up - 1) * 1.1) : 0;
  warp.uniforms.py.value = 1 / h; U.px.value = h / (2 * Math.tan(FOV * Math.PI / 360)); PXC.value = U.px.value * CS;
}

// ---------- виды: {p: камера, l: куда смотрит}
const holeY = HOLE.v.y, S = { acc: null, view: '', fit: null, from: null, k: 1, dur: 1, yaw: 0, pit: 0, zoom: 1, vy: 0, vp: 0, off: [0, 0], open: 0, hi: -1, entered: false, drag: 0, wake: 0, grow: -1 };
const tanH = Math.tan(FOV * Math.PI / 360);
function pose(v) {
  const a = W / Hh, fitD = (w, h) => Math.max(h / tanH, w / (tanH * a));
  if (v === 'core') return { l: V(0, CY - .28 * CS, 0), p: V(0, CY + .3 * CS, Math.min(45, fitD(tall ? 3.0 : 2.45, 4.0) * CS)) };
  if (v === 'all') { const d = tall ? 366 : Math.max(232, fitD(160, 80)), a = tall ? .05 : .07; return { l: V(0, tall ? 0 : 2, 0), p: V(Math.sin(a) * d, d * (tall ? .27 : .235) + (tall ? 0 : 3), Math.cos(a) * d) }; }
  if (v === 'me') { const d = small() ? (tall ? 5.6 : 8) : 5.2, h = hero.position; return { l: h.clone().add(V(0, small() ? 1.1 : 1.35, 0)), p: h.clone().add(V(0, 1.23, d)) }; }
  if (v === 'sky') return { p: SKY.p.clone(), l: SKY.p.clone().addScaledVector(dirOf(SKY.az, SKY.el), 20) };
  if (v === 'horizon') { const h = V(HOLE.v.x, holeY, HOLE.v.z), d = fitD(hole.userData.R * (tall ? 5.2 : 8.6), hole.userData.R * 4.6), o = V(-HOLE.v.x, 0, -HOLE.v.z).normalize().applyAxisAngle(V(0, 1, 0), tall ? -.68 : .12); return { l: h.clone().add(V(0, hole.userData.R * .35, 0)), p: h.clone().addScaledVector(o, d).add(V(0, d * .03, 0)) }; }
  const w = WORLDS.find(w => w.key === v), o = w.out, d = w.enter ? fitD(5.5, 6.3) * PS : fitD(20, 23) * (w.far || 1);
  if (!w.enter) return { l: w.v.clone(), p: w.v.clone().addScaledVector(o, d).add(V(0, d * .22, 0)) }; // платформа, а за ней вдали город и AYRA
  return { l: w.v.clone().add(V(0, -2.3, 0)), p: w.v.clone().addScaledVector(o, d * .97).add(V(0, d * .24, 0)) }; // сверху видно и планету, и биржу под ней
}
// Маршрут камеры: настоящий полёт в настоящем пространстве. Из сердца города камера сначала поднимается над башнями, между мирами идёт по широкой дуге
function route(a, b, sky) {
  const ra = Math.hypot(a.x, a.z), rb = Math.hypot(b.x, b.z), A = Math.atan2(a.x, a.z), dA = Math.atan2(Math.sin(Math.atan2(b.x, b.z) - A), Math.cos(Math.atan2(b.x, b.z) - A)), at = (k, r, y) => V(Math.sin(A + dA * k) * r, y, Math.cos(A + dA * k) * r), ia = ra < 60 && a.y < 80, ib = rb < 60 && b.y < 80, n = [];
  if (!sky) {
    if (ia && ib) { if (Math.abs(dA) > .4) n.push(at(.33, ra + (rb - ra) * .33, Math.max(a.y, b.y) + 3), at(.67, ra + (rb - ra) * .67, Math.max(a.y, b.y) + 3)); }
    else if (ia) n.push(at(.10, Math.min(ra, 43), 66), at(.36, 82, Math.max(86, b.y * .6)));
    else if (ib) n.push(at(.64, 82, Math.max(86, a.y * .6)), at(.90, Math.min(rb, 43), 66));
    else if (Math.abs(dA) > .35) { const h = 14 + 26 * Math.abs(dA) / Math.PI; for (const k of [.33, .67]) n.push(at(k, Math.max(ra + (rb - ra) * k, 168), a.y + (b.y - a.y) * k + h)); }
  }
  const curve = () => new T.CatmullRomCurve3([a.clone(), ...n, b.clone()], false, 'centripetal'), P = V(0, 0, 0); let c = curve();
  if (n.length) for (let i = 0; i < 8; i++) { let hit = 0; for (let j = 2; j < 39 && !hit; j++) { c.getPoint(j / 40, P); P.y -= 6; if (WORLDS.some(w => w.base.distanceTo(P) < 30)) hit = 1; } if (!hit) break; for (const q of n) q.y += 11; c = curve(); } // мир на пути: берём выше
  return c;
}
function shift() { // сдвиг кадра, чтобы панель не закрывала объект
  const on = $('panel').classList.contains('on'); if (!on || quiet) return [0, 0];
  return small() ? [0, Hh * (S.view === 'core' ? .13 : .21)] : [Math.min(200, W * .15), 0];
}
function go(v) {
  if (v === S.view || S.warp) return;
  if (v === 'me' && HOST && !S.acc) return tell('login');
  S.from = { p: cam.position.clone(), l: S.look ? S.look.clone() : V(0, 0, 0), f: cam.fov }; const first = !S.view; S.turn = true; S.lift0 = S.lift; if (v === 'sky') { S.was = S.view; Object.assign(SK, { az: SKY.az, el: SKY.el, z: 1, zt: 1, va: 0, ve: 0, to: null, idle: 0 }); }
  S.view = v; S.fit = pose(v); S.k = first || calm ? 1 : 0; S.path = route(S.from.p, S.fit.p, v === 'sky' || S.was2 === 'sky'); S.was2 = v; S.dur = Math.max(2.2, Math.min(4.4, 2 + S.path.getLength() / 140));
  S.vy = S.vp = 0; S.hi = -1; if (!first) quality.flight(v);
  if (v !== 'core' && S.open) toggleOpen(); if (!first) unveil(); if (v === 'me') body();
  document.querySelectorAll('#tabs button').forEach(b => { const on = b.dataset.v === v; b.setAttribute('aria-current', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'auto' : 'smooth' }); });
  if (v === 'me') passport(); else if (PLACES.some(w => w.key === v)) worldPanel(v); else hide();
  if (!calm && !tunnel && WORLDS.some(w => w.key === v && w.enter)) setTimeout(tube, first ? 600 : S.dur * 1000 + 200); // если запуск ещё не успел подготовить тоннель
  document.body.dataset.v = v; $('enter').classList.toggle('off', v !== 'core'); $('enter').textContent = enterText();
  document.body.classList.toggle('far', v === 'horizon'); $('open').style.display = $('grow').style.display = v === 'core' ? '' : 'none'; team(); chime(v);
  document.body.classList.toggle('sky', v === 'sky'); $('sky').setAttribute('aria-pressed', v === 'sky'); $('sky').setAttribute('aria-label', v === 'sky' ? L('Вернуться с неба', 'Back from the sky') : L('Смотреть на небо', 'Look at the sky')); $('sky').title = $('sky').ariaLabel;
}

// ---------- интерфейс
const tabs = [['core', 'AYRA'], ['all', L('Вселенная', 'Universe')], ...PLACES.map(w => [w.key, w.name]), ['me', L('Персонаж', 'Character')]];
$('tabs').innerHTML = tabs.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('');
$('places').innerHTML = tabs.map(([, n]) => `<option value="${n}">`).join('');
$('team').innerHTML = `<li><button data-a="owner" aria-pressed="false"><i style="background:#F2C46B;box-shadow:0 0 8px #F2C46B"></i>${OWNER.name}<span>CEO</span></button></li>` + AGENTS.map((a, i) => `<li><button data-a="${i}" aria-pressed="false"><i style="background:${a.tone};box-shadow:0 0 8px ${a.tone}"></i>${a.name}<span>${a.id.slice(5)}</span></button></li>`).join('');
const fmt = n => n.toLocaleString(EN ? 'en-US' : 'ru-RU').replace(/,/g, ' '), total = cry.userData.count;
const note = n => { $('note').innerHTML = n == null ? L('Внутри живёт душа AYRA. Огоньки вокруг неё — жители. <b>Золотой — твой.</b>', 'The soul of AYRA lives inside. The lights around it are residents. <b>The gold one is you.</b>') : L(`Жителей: ${fmt(n)}<br>Так душа AYRA разгорается с каждым новым человеком.`, `Residents: ${fmt(n)}<br>The soul of AYRA grows brighter with every new person.`); };
note();
const unread = () => { if (S.sign) S.sign.f.hold = false; S.sign = null; };
const show = (h, id) => { unread(); $('body').innerHTML = h; $('panel').scrollTop = 0; $('panel').classList.toggle('doc', !!id); $('panel').classList.add('on'); tell('card'); }, hide = () => { $('panel').classList.remove('on'); unread(); tell('nocard'); };
function team() { document.querySelectorAll('#team button').forEach((b, i) => b.setAttribute('aria-pressed', i - 1 === S.hi && S.hi >= 0)); }
// паспорт сотрудника: портрет, номер, роль и статус, ниже то, за что он отвечает
const MARK = '<svg viewBox="0 0 40 24" aria-hidden="true"><path d="M2 23 L20 1 L38 23 L32.4 23 L20 7.6 L7.6 23 Z" fill="currentColor"/></svg>', ICON = { id: 'M3 5h18v14H3zM7 9.5h4v5H7zM14 10h4M14 14h4', role: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16', st: 'M2 12h5l2.5-6 4 12 2.5-6H22' };
const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
const FACE = a => a.face || a.name.slice(5).toLowerCase(), boss = a => (a === OWNER ? null : a.boss == null ? OWNER : AGENTS[a.boss]), key = a => (a === OWNER ? 'owner' : AGENTS.indexOf(a));
function staff(a) {
  const b = boss(a), code = `AYRA&lt;&lt;${FACE(a).toUpperCase()}&lt;&lt;${a.id.replace('AYRA-', '')}`;
  show(`<section class="pass${a === OWNER ? ' gold' : ''}"><div><div class="hd">${MARK}<span>${a === OWNER ? L('Паспорт основателя AYRA', 'AYRA Founder Passport') : L('Паспорт сотрудника AYRA', 'AYRA Employee Passport')}</span></div><div class="who"><img src="./face-${FACE(a)}.jpg" width="420" height="496" alt="${L('Портрет', 'Portrait of')} ${a.name}"><div><h1>${a.name}</h1><p>${icon('id')}<span><small>ID</small>${a.id}</span></p><p>${icon('role')}<span><small>${L('Роль', 'Role')}</small>${a.role}</span></p><p>${icon('st')}<span class="ok">${L('Активен', 'Active')}</span></p></div></div><div class="mz" aria-hidden="true">${code}${'&lt;'.repeat(60)}</div></div></section>
    <p class="lead">${a.text}</p><dl>${a === OWNER ? '' : `<div><dt>${L('Отдел', 'Department')}</dt><dd>${a.dep}</dd></div>`}${b ? `<div><dt>${L('Руководитель', 'Reports to')}</dt><dd><button data-a="${key(b)}">${b.name}</button></dd></div>` : ''}${a.now ? `<div><dt>${L('Режим', 'Mode')}</dt><dd>${a.now}</dd></div>` : ''}</dl><h2>${L('За что отвечает', 'Responsible for')}</h2><ul class="duty">${a.duty.map(([h, d]) => `<li><b>${h}</b>${d}</li>`).join('')}</ul><h2>${L('Границы', 'Limits')}</h2><p>${a.limit}</p>${a.next ? `<h2>${L('Что дальше', 'What is next')}</h2><p>${a.next}</p>` : ''}<h2>${L('Работает вместе с', 'Works with')}</h2><div class="row mates">${a.with.map(k => `<button class="btn" data-a="${k}">${AGENTS[k].name}</button>`).join('')}</div>`, 1);
}
function owner() { if (S.view !== 'core') go('core'); S.hi = -1; team(); staff(OWNER); document.querySelector('[data-a=owner]')?.setAttribute('aria-pressed', 'true'); $('enter').classList.add('off'); }
function agent(i) {
  if (S.view !== 'core') go('core'); if (S.hi === i) { S.hi = -1; hide(); return team(); }
  S.hi = i; team(); const a = AGENTS[i]; { const b = S.yaw - a.at[0] * .8; S.aim = b + Math.PI * Math.round((cry.rotation.y - b) / Math.PI); }
  staff(a);
  $('enter').classList.add('off');
}
function worldPanel(k) {
  const i = PLACES.findIndex(w => w.key === k), w = PLACES[i], n = PLACES[(i + 1) % PLACES.length];
  show(`<h1>${w.key === 'home' || w === HOLE ? w.name : 'AYRA ' + w.name}</h1><div class="sub"><span>${w.title}</span><span class="st ${w.live ? 'live' : ''}">${w.status}</span></div><p>${w.text}</p>${w.enter ? `<div class="row in"><button class="main" data-in="${w.key}">${L('Войти', 'Enter')}</button></div>` : ''}${w === HOLE ? `<form id="let"><input id="lt" maxlength="60" autocomplete="off" placeholder="${L('Что отпускаешь?', 'What do you let go?')}" aria-label="${L('Что отпускаешь?', 'What do you let go?')}"><button class="main">${L('Отпустить', 'Let go')}</button></form><p class="demo" id="ltm" role="status">${L('Слова нигде не сохраняются и никому не видны.', 'The words are not saved anywhere and nobody sees them.')}</p>` : ''}<h2>${L('Что здесь делает житель', 'What a resident does here')}</h2><ul>${w.does.map(d => `<li>${d}</li>`).join('')}</ul><h2>${L('Что растёт у персонажа', 'What grows in the character')}</h2><p style="margin:0">${w.grows}</p><div class="row"><button class="btn" data-v="${n.key}">${L('Дальше', 'Next')}: ${n.name}</button><button class="btn" data-v="all">${L('Ко всем мирам', 'All worlds')}</button></div>`);
}
const stat = (i, l) => Math.min(99, Math.round(8 + l * 2.6 + [9, 14, 5, 7, 2, 11, 4, 8][i] * Math.min(1, l / 6)));
function enterText() { return HOST && !S.acc ? L('Войти с аккаунтом AYRA', 'Sign in with AYRA') : S.entered ? L('К персонажу', 'To the character') : L('Войти персонажем', 'Enter as a character'); }
const picker = () => `<div class="pick"><button class="btn" data-b="liora" aria-pressed="${save.body === 'liora'}">LIORA</button><button class="btn" data-b="base" aria-pressed="${save.body === 'base'}">${L('Базовое тело', 'Base body')}</button></div>`;
const enterRow = `<div class="row go"><button class="main" data-v="all" data-enter="1">${L('Войти во Вселенную', 'Enter the Universe')}</button></div>`;
function passport() {
  const top = S.acc ? `<h1>${esc(S.acc.name)}</h1>` : `<input id="nm" maxlength="24" aria-label="${L('Имя персонажа', 'Character name')}" value="${esc(save.name)}">`;
  const slider = S.acc ? '<div class="xp"><u></u></div>' : `<input type="range" id="lvl" min="1" max="30" value="${save.lvl}" aria-label="${L('Уровень персонажа', 'Character level')}">`;
  const foot = S.acc ? L('Данные твоего аккаунта AYRA Trading. Облик пока выбирается здесь: 3D-персонаж из профиля ещё в работе.', 'Data of your AYRA Trading account. The look is chosen here for now: the 3D character of the profile is still in progress.')
    : L('Это пример. Со своим аккаунтом AYRA Trading здесь будут твои имя, уровень и характеристики.', 'This is an example. With your AYRA Trading account your own name, level and stats appear here.');
  show(`${top}${picker()}<div class="lv"><b><strong id="lvn"></strong> <span id="ttl"></span></b><span id="xp"></span></div>${slider}<div class="bars" id="bars"></div><div class="fig" id="fig"></div><p class="demo">${foot}</p>${enterRow}`);
  level();
}
function level() {
  const a = S.acc, l = a ? a.level : save.lvl, need = a ? a.xpNext : xpNext(l), xp = a ? a.xp : Math.round(need * .62);
  if ($('lvn')) {
    $('lvn').textContent = L('Уровень ', 'Level ') + l; $('ttl').textContent = a?.title || titleFor(l); $('xp').textContent = `${xp} ${L('из', 'of')} ${need} XP`;
    const bar = document.querySelector('.xp u'); if (bar) bar.style.width = Math.min(100, xp / need * 100) + '%';
    $('bars').innerHTML = STATS.map((s, i) => { const q = a ? a.stats[i] : null, v = q ? L('ур. ', 'lv. ') + q.level : stat(i, l), w = q ? Math.round(q.part * 100) : stat(i, l); return `<div>${s}<span>${v}</span><u style="--v:${w}%"></u></div>`; }).join('');
    const f = a ? a.figures : [l * 11 + 4, l * 17 + 3, Math.min(l * 2 + 1, 60)];
    $('fig').innerHTML = [L('сделок', 'trades'), L('заданий', 'quests'), L('дней серия', 'day streak')].map((n, i) => `<div><b>${fmt(f[i])}</b><span>${n}</span></div>`).join('');
  }
  hero.userData.level(l); pads.find(w => w.userData.w.key === 'home').userData.level(Math.min(30, l));
}
// Сообщения от сайта: проверяем и отправителя, и каждое поле
const num = (v, d = 0) => (Number.isFinite(+v) ? Math.max(0, Math.floor(+v)) : d);
function setAccount(q) {
  const was = !!S.acc;
  S.acc = q && typeof q.name === 'string' ? { name: q.name.slice(0, 40), title: typeof q.title === 'string' ? q.title.slice(0, 40) : '', level: Math.max(1, num(q.level, 1)), xp: num(q.xp), xpNext: Math.max(1, num(q.xpNext, 1)),
    stats: STATS.map((_, i) => ({ level: Math.max(1, num(q.stats?.[i]?.level, 1)), part: Math.max(0, Math.min(1, +q.stats?.[i]?.part || 0)) })), figures: [0, 1, 2].map(i => num(q.figures?.[i])) } : null;
  if (!S.acc && was) { S.entered = false; if (S.view !== 'core') go('core'); }
  $('enter').textContent = enterText(); level();
  if (S.view === 'me') S.acc || !HOST ? passport() : go('core');
}
if (HOST) addEventListener('message', e => {
  if (e.origin !== location.origin || e.source !== window.parent || !e.data) return;
  if (e.data.ayra === 'reveal' && S.warp) { if (S.warp.calm) arrive(); else S.warp.ready = true; }
  if (e.data.ayra === 'account') { setAccount(e.data.account); if (S.acc && e.data.appear) go('me'); }
});
hero.userData.show(save.body === 'base' ? 'base' : 'liora'); level();
function toggleOpen() { unveil(); S.open = S.open ? 0 : 1; $('open').textContent = S.open ? L('Собрать', 'Close') : L('Раскрыть', 'Open'); $('open').setAttribute('aria-pressed', !!S.open); }

document.addEventListener('click', e => {
  const b = e.target.closest('[data-v],[data-a],[data-b],[data-in]'); if (!b) return; unveil();
  if (b.dataset.in) return enterWorld(b.dataset.in);
  if (b.dataset.enter && !S.entered) { S.entered = true; spark.userData.head.copy(hero.position).add(V(0, 1, 0)); }
  if (b.dataset.v) go(b.dataset.v); else if (b.dataset.a) b.dataset.a === 'owner' ? owner() : agent(+b.dataset.a);
  else { save.body = b.dataset.b; keep(); hero.userData.show(save.body); hero.userData.u.k.value = .02; document.querySelectorAll('[data-b]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
});
document.addEventListener('input', e => { if (e.target.id === 'nm') { save.name = e.target.value; keep(); } if (e.target.id === 'lvl') { save.lvl = +e.target.value; keep(); level(); } });
// отпустить: слова улетают в дыру и исчезают. Их не сохраняем и никуда не отправляем
document.addEventListener('submit', e => {
  if (e.target.id !== 'let') return; e.preventDefault(); const f = $('lt'), q = f.value.trim(); if (!q || hole.userData.go.value < 1) return; f.value = ''; f.blur();
  const b = f.getBoundingClientRect(), [x, y] = scr(HOLE.v), w = document.createElement('div'); w.className = 'gone'; w.textContent = q; w.setAttribute('aria-hidden', 'true'); document.body.append(w); const r = w.getBoundingClientRect(), X = b.left + 14, Y = b.top + 8;
  w.animate([{ transform: `translate(${X}px,${Y}px)`, opacity: 1 }, { transform: `translate(${(X + x - r.width / 2) / 2}px,${Math.min(Y, y) - 40}px) scale(.8)`, opacity: .95, offset: .45 }, { transform: `translate(${x - r.width / 2}px,${y - r.height / 2}px) scale(0) rotate(38deg)`, opacity: 0 }], { duration: calm ? 1 : 3600, easing: 'cubic-bezier(.45,0,.75,.6)' }).onfinish = () => w.remove();
  if (!calm) hole.userData.give(cam.position); sound.fall(); $('ltm').textContent = L('Отпускаем…', 'Letting go…'); setTimeout(() => { if ($('ltm')) $('ltm').textContent = L('Ушло за горизонт. Урок остаётся с тобой.', 'Gone beyond the horizon. The lesson stays with you.'); }, calm ? 0 : 5600);
});
$('logo').onclick = () => go('core'); $('enter').onclick = () => (HOST && !S.acc ? tell('login') : go('me')); $('open').onclick = toggleOpen;
$('sky').onclick = () => go(S.view === 'sky' ? S.was || 'core' : 'sky');
$('grow').onclick = () => { S.grow = 0; };
$('x').onclick = () => { hide(); if (S.view === 'core') { S.hi = -1; team(); $('enter').classList.remove('off'); } else if (S.view === 'me') go('core'); };
$('f').onsubmit = e => {
  e.preventDefault(); const q = $('go').value.trim().toLowerCase(); if (!q) return;
  const key = { 'рын': 'trading', 'трейд': 'trading', 'журнал': 'trading', 'акад': 'academy', 'знан': 'academy', 'уч': 'academy', 'люд': 'community', 'сообщ': 'community', 'гильд': 'community', 'истор': 'media', 'меди': 'media', 'дом': 'home', 'мой': 'home', 'перс': 'me', 'неб': 'sky', 'звезд': 'sky', 'звёзд': 'sky', 'созвезд': 'sky', 'солнц': 'sky', 'sky': 'sky', 'star': 'sky', 'дыр': 'horizon', 'отпус': 'horizon', 'hole': 'horizon', 'let go': 'horizon', 'вселен': 'all', 'крист': 'core', 'айра': 'core', 'market': 'trading', 'learn': 'academy', 'people': 'community', 'guild': 'community', 'stor': 'media' };
  const t = tabs.find(([v, n]) => n.toLowerCase().startsWith(q) || v === q), a = AGENTS.findIndex(a => a.name.toLowerCase().startsWith(q)), k = Object.keys(key).find(k => q.includes(k));
  if (t) go(t[0]); else if (a >= 0) agent(a); else if (k) go(key[k]);
  $('msg').textContent = t || a >= 0 || k ? '' : L('Такого места пока нет. Попробуй название мира или сотрудника.', 'No such place yet. Try the name of a world or an agent.'); if (t || a >= 0 || k) $('go').value = '';
};
addEventListener('keydown', e => { if (S.warp) return; if (e.key === 'Escape') S.view === 'sky' ? $('sky').click() : $('x').click(); if (document.activeElement !== $('gl')) return; const i = tabs.findIndex(t => t[0] === S.view); if (e.key === 'ArrowRight') go(tabs[(i + 1) % tabs.length][0]); if (e.key === 'ArrowLeft') go(tabs[(i + tabs.length - 1) % tabs.length][0]); });

// ---------- вращение и масштаб
const pts = new Map(); let pinch = null, moved = 0, two = false;
const cv = $('gl');
// палец, который лёг на подпись, тоже участвует в жесте; если это было движение, а не нажатие, подпись не открывается
const HAND = '#gl,.tag,.con,#lines circle', onHand = e => e.target instanceof Element && e.target.closest(HAND);
addEventListener('pointerdown', e => {
  if (!onHand(e)) return; if (e.target === cv) cv.setPointerCapture(e.pointerId); if (e.isPrimary) pts.clear(); if (!pts.size) { moved = 0; two = false; } pts.set(e.pointerId, [e.clientX, e.clientY]);
  unveil(); S.vy = S.vp = SK.va = SK.ve = 0; SK.to = null; SK.zt = SK.z; if (pts.size > 1) { two = true; pinch = span(); } // второй палец останавливает вращение: дальше только масштаб
});
const span = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
addEventListener('pointermove', e => {
  const o = pts.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  if (pts.size === 2) { const n = span(); if (S.view === 'sky') skyGrab(pinch.x, pinch.y, n.x, n.y, SK.z * pinch.d / n.d); else zoom(pinch.d / n.d); pinch = n; return; }
  if (two || pts.size > 1) return; // после щипка оставшийся палец ничего не крутит
  if (S.view === 'sky') { const a = SK.az, b = SK.el, dt = Math.max(.008, (e.timeStamp - (SK.ts || 0)) / 1000); skyGrab(o[0], o[1], e.clientX, e.clientY, SK.z); SK.ts = e.timeStamp; if (dt < .1) { SK.va += ((SK.az - a) / dt - SK.va) * .35; SK.ve += ((SK.el - b) / dt - SK.ve) * .35; } return; }
  S.vy = -dx * .0052; S.vp = dy * .0038; S.yaw += S.vy; S.pit += S.vp; S.aim = null;
});
const up = e => { if (!pts.delete(e.pointerId)) return; if (two || e.timeStamp - (SK.ts || 0) > 90) SK.va = SK.ve = 0; if (two) S.vy = S.vp = 0; if (moved < 7 && !two && !pts.size && e.type === 'pointerup' && e.target === cv) pick(e.clientX, e.clientY); };
addEventListener('pointerup', up); addEventListener('pointercancel', up);
addEventListener('click', e => { if (e.detail && onHand(e) && (moved >= 7 || two)) { e.stopPropagation(); e.preventDefault(); } }, true);
cv.addEventListener('wheel', e => { e.preventDefault(); const f = Math.exp(e.deltaY * .0011); if (S.view === 'sky') { if (S.k >= 1) { SK.zt = zlim(SK.zt * f); SK.x = e.clientX; SK.y = e.clientY; SK.to = null; } } else zoom(f); }, { passive: false });
function zoom(f) {
  unveil();  if (S.k < 1 || S.warp) return; S.zoom *= f;
  if (S.view === 'core' && S.zoom > 1.32) { S.zoom = 1.32; go('all'); } else if (S.view === 'all' && S.zoom < .55) go(S.near || 'core');
  S.zoom = Math.max(.5, Math.min(S.view === 'all' ? 1.45 : S.view === 'core' ? 1.32 : 1.6, S.zoom)); // на общем виде можно отлететь и увидеть острова вокруг города
}
// Небо держится за палец: точка под пальцем или под курсором остаётся на месте и при повороте, и при приближении
const zlim = z => Math.max(.22, Math.min(1.2, z)), wrap = a => ((a + 540) % 360 + 360) % 360 - 180, ry = V(0, 0, 0);
function skyRay(x, y) { // направление на небо в точке экрана: [азимут, высота] в градусах
  cam.fov = skyFov() * SK.z; cam.updateProjectionMatrix(); ry.set(x / W * 2 - 1, 1 - y / Hh * 2, .5).applyMatrix4(cam.projectionMatrixInverse).normalize();
  const f = dirOf(SK.az, SK.el), a = f.clone().cross(tmp.set(0, 1, 0)).normalize(), b = a.clone().cross(f), d = f.multiplyScalar(-ry.z).addScaledVector(a, ry.x).addScaledVector(b, ry.y).normalize();
  return [Math.atan2(d.x, -d.z) * 57.29578, Math.asin(d.y) * 57.29578];
}
function skyGrab(x0, y0, x1, y1, z) {
  if (S.k < 1 || S.warp) return; const [ta, te] = skyRay(x0, y0); SK.z = SK.zt = zlim(z); SK.idle = 0;
  for (let i = 0; i < 5; i++) { const [a, e] = skyRay(x1, y1); SK.az += Math.max(-25, Math.min(25, wrap(ta - a))); SK.el = Math.max(-3, Math.min(78, SK.el + te - e)); }
}
const scr = (p, o = V(0, 0, 0)) => { o.copy(p).project(cam); return [(o.x * .5 + .5) * W, (-o.y * .5 + .5) * Hh, o.z]; };
function pick(x, y) {
  let best = null, m = 1e9; const test = (v, p, r) => { const [a, b, z] = scr(p), d = Math.hypot(a - x, b - y); if (z < 1 && d < r && d < m) { m = d; best = v; } };
  if (S.view === 'sky') { for (const c of cons) if (c.f.shown > .4) test(c, q1.copy(cam.position).addScaledVector(c.f.D, 100), Hh * Math.tan(c.f.size * 1.1 * Math.PI / 180) / (2 * Math.tan(cam.fov * Math.PI / 360))); if (best) read(best); return; }
  if (S.view === 'core' || S.view === 'me' || S.warp) return;
  test('core', V(0, CY, 0), 60); for (const w of WORLDS) if (w.key !== S.view) test(w.key, w.at, 70); if (S.view !== 'horizon') test('horizon', HOLE.v, 60); if (best) go(best);
}

// ---------- подписи
const mk = (h, c, at) => { const b = document.createElement('button'); b.className = 'tag ' + c; b.innerHTML = h; for (const k in at) b.dataset[k] = at[k]; $('tags').append(b); return { el: b, a: 0, x: 0, y: 0, init: 0 }; };
const aT = AGENTS.map((a, i) => { const t = mk(`<b><i>AYRA<u> · ${a.id.slice(5)}</u></i> ${a.name.slice(5)}</b><em>${a.id}</em>`, 'a', { a: i }); t.path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); t.dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); t.dot.setAttribute('r', 5); t.dot.dataset.a = i; t.el.title = a.role; t.m = 1; t.s = a.at[0] < 0 ? 'l' : 'r'; $('lines').append(t.path, t.dot); return t; });
const wT = PLACES.map(w => { const t = mk(`<b>${w.name}</b><em>${w.title}</em>`, 'w', { v: w.key }); t.p = w.v.clone(); if (w === HOLE) t.p.y -= hole.userData.R * (tall ? 5 : 3.2); t.w = w; return t; });
const cT = mk('<b>AYRA</b>', 'w', { v: 'core' }); cT.p = V(0, CY + (H + .3) * CS, 0); const mT = mk('<b></b>', 'w me', { v: 'me' });
const anchor = AGENTS.map(a => anchorOf(a).multiplyScalar(1.02));
const place = (t, x, y, a, dt) => { if (!a && t.a < .004 && t.off) return; t.off = !a && t.a < .004; if (t.el.classList.contains('w')) x = Math.max(6, Math.min(W - t.el.offsetWidth - 6, x)); t.a = damp(t.a, a, 6, dt); if (!t.init) { t.x = x; t.y = y; t.init = 1; } t.el.style.opacity = t.a.toFixed(3); t.el.classList.toggle('on', t.a > .04); t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; };
const tmp = V(0, 0, 0), q1 = V(0, 0, 0);
function labels(dt) {
  const core = S.view === 'core' && S.k > .8 && S.wake > .8 && !S.open, sm = small(), tw = sm ? 92 : 142;
  const [cx, cy] = scr(q1.set(0, CY, 0)), hw = Math.abs(scr(q1.set(0, CY + H * CS, 0))[1] - cy), eye = q1.copy(cam.position).setY(0).normalize().clone();
  // у каждого агента две одинаковые зоны на противоположных гранях: подпись держится за ту, что смотрит на зрителя, поэтому видна с любой стороны
  // вдали от Кристалла подписи сотрудников и линии к ним не считаем: раньше браузер перерисовывал их в каждом кадре полёта
  const busyA = core || aT.some(t => t.a > .004); if (busyA !== S.lines) { S.lines = busyA; $('lines').style.display = busyA ? '' : 'none'; if (!busyA) aT.forEach(t => place(t, t.x, t.y, 0, 9)); }
  if (busyA) {
  aT.forEach((t, i) => {
    const f = q1.copy(anchor[i]).setY(0).normalize().applyAxisAngle(V(0, 1, 0), cry.rotation.y).dot(eye); t.nm = f * t.m < -.10 ? -t.m : t.m;
    tmp.copy(anchor[i]); tmp.x *= t.nm; tmp.z *= t.nm; t.nx = scr(tmp.applyMatrix4(cry.matrixWorld))[0]; tmp.copy(anchor[i]); tmp.x *= t.m; tmp.z *= t.m; [t.ax, t.ay] = scr(tmp.applyMatrix4(cry.matrixWorld));
  });
  // три подписи слева, три справа; сторону меняем только с запасом, чтобы ничего не мигало
  [...aT].sort((a, b) => a.nx + (a.s === 'l' ? -34 : 34) - b.nx - (b.s === 'l' ? -34 : 34)).forEach((t, n) => { t.ns = n < 3 ? 'l' : 'r'; });
  aT.forEach((t, i) => { const move = t.nm !== t.m || t.ns !== t.s; if (move && t.a < .05) { t.m = t.nm; t.s = t.ns; t.init = 0; } t.vis = core && !move && (S.hi === i || (S.hi < 0 && (quiet || !$('panel').classList.contains('on')))) ? 1 : 0; });
  // подписи стоят ровно: три общих ряда, слева и справа на одной высоте, и не качаются вместе с камнем
  const lh = sm ? 37 : 24, top = sm ? 120 : 66, low = Hh - (sm ? 178 : 166), left = !sm && S.hi < 0 && W > 1100 ? 286 : 12, mid = Math.max(top + lh + 74, Math.min(low - 74, cy)), step = Math.max(74, Math.min(hw * .47, mid - lh - top, low - mid));
  for (const s of ['l', 'r']) aT.filter(t => t.s === s).sort((a, b) => a.ay - b.ay).forEach((t, n) => { t.ty = Math.round(S.hi >= 0 ? Math.max(top, t.ay - lh) : mid + (n - 1) * step - lh); });
  aT.forEach(t => {
    const sg = t.s === 'l' ? -1 : 1, tx = Math.round(sm ? (sg < 0 ? 12 : W - 12 - tw) : Math.max(left, Math.min(W - 12 - tw - (S.hi >= 0 ? Math.min(372, W * .42) + 24 : 0), cx + sg * (hw * .72 + 26) - (sg < 0 ? tw : 0))));
    if (!t.init) { t.x = tx; t.y = t.ty; } t.x = damp(t.x, tx, 7, dt); t.y = damp(t.y, t.ty, 7, dt); if (Math.abs(t.x - tx) < .6) t.x = tx; if (Math.abs(t.y - t.ty) < .6) t.y = t.ty; t.el.classList.toggle('l', sg < 0); place(t, t.x, t.y, t.vis, dt);
    // выноска: ровная черта под именем и один излом под 45° прямо к точке на камне
    const ly = Math.round(t.y + lh) + .5, near = sg < 0 ? t.x + tw : t.x, far = sg < 0 ? t.x : t.x + tw, dx = t.ax - near, dy = t.ay - ly, dr = Math.sign(dx) || 1, bx = t.ax - dr * Math.min(Math.abs(dx), Math.abs(dy)), vx = t.ax - bx, L = Math.hypot(vx, dy) || 1, R = sm ? 3.5 : 4.5;
    t.path.setAttribute('d', `M${far} ${ly}H${near}` + (Math.abs(dy) < 1 ? `H${t.ax - dr * R}` : `H${bx}L${t.ax - vx / L * R} ${t.ay - dy / L * R}`)); t.path.style.opacity = t.a * .65; t.dot.setAttribute('r', R); t.dot.setAttribute('cx', t.ax); t.dot.setAttribute('cy', t.ay); t.dot.style.opacity = t.a * .85;
  }); }
  const all = S.view === 'all' && S.k > .7;
  // подписи миров не ложатся друг на друга: если место занято, подпись отходит в сторону, и только потом прячется
  if (all) { const taken = [[W - (small() ? 70 : 190), 0, W, small() ? 108 : 66]], here = [...wT, cT].filter(t => { const [x, , z] = scr(t.p); t.out = z > 1 || x < -30 || x > W + 30; if (t.out) t.free = false; return !t.out; }); const gem = scr(q1.set(0, cry.position.y, 0)), gh = Math.abs(scr(q1.set(0, CY + H * CS, 0))[1] - gem[1]);
    // сам камень и его имя неприкосновенны: чужие подписи обходят их
    { const [x, y] = scr(cT.p), w = cT.el.offsetWidth / 2, h = cT.el.offsetHeight; cT.free = !cT.out; cT.gx = cT.gy = 0; taken.push([gem[0] - gh * .56, gem[1] - gh, gem[0] + gh * .56, gem[1] + gh * .9], [x - w - 3, y - 58, x + w + 3, y - 58 + h]); }
    here.map(t => ({ t, d: cam.position.distanceTo(t.p) - (t.free ? 5 : 0) })).sort((a, b) => a.d - b.d).forEach(({ t }, i) => {
    if (t === cT) return;
    const [x, y] = scr(t.p), w = t.el.offsetWidth / 2, h = t.el.offsetHeight, side = small() ? 40 : 46, c = [[0, 0], [-w - side, 34], [w + side, 34], [-w * .8, -12], [w * .8, -12], [0, -56], [-w - side, 78], [w + side, 78], [0, 122]], at = k => { const X = Math.max(6, Math.min(W - 2 * w - 6, x - w + c[k][0])), Y = y - (t === cT ? 34 : t.dn ? 2 : 46) + c[k][1]; return [X - 3, Y, X + 2 * w + 3, Y + h - 2]; }, ok = k => { const b = at(k); return ![...taken, ...here.filter(q => q !== t && q !== cT).map(q => { const [X, Y] = scr(q.p); return [X - 15, Y - 4, X + 15, Y + 30]; })].some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]); };
    const n = ok(0) ? 0 : t.c && ok(t.c) ? t.c : t === cT ? -1 : (i ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 1, 2, 3, 4, 5, 6, 7]).find(ok) ?? -1; // у ближнего мира подпись уходит под планету
    t.free = n >= 0; if (t.free) { t.c = n; [t.gx, t.gy] = c[n]; taken.push(at(n)); } }); }
  [...wT, cT].forEach(t => { const [x, y, z] = scr(t.p); if (z > 1) return place(t, t.x, t.y, 0, 9); if (t.a < .05) { t.ox = t.gx || 0; t.oy = t.gy || 0; } t.ox = damp(t.ox || 0, t.gx || 0, 6, dt); t.oy = damp(t.oy || 0, t.gy || 0, 6, dt); place(t, x - t.el.offsetWidth / 2 + t.ox, y - (t === cT ? 58 : t.dn ? 2 : 46) + t.oy, all && t.free ? 1 : 0, dt); });
  const mine = all && S.entered; if (mine) mT.el.firstChild.textContent = (S.acc ? S.acc.name : save.name) || L('Ты', 'You');
  { const [x, y] = scr(spark.userData.head); place(mT, x - mT.el.offsetWidth / 2, y + 8, mine ? 1 : 0, dt); }
}

// имена созвездий видны только когда смотришь на небо
const cons = sky.userData.figs.map(f => { const b = document.createElement('button'); b.className = 'con'; b.innerHTML = '<b></b><em></em>'; $('tags').append(b); const c = { f: f.userData, el: b, n: null }; b.onclick = () => read(c); return c; });
// история созвездия: оно остаётся на небе, пока о нём читают
function read(c) {
  const [name, sense, , , tale, lesson] = c.f.name;
  show(`<h1>${name}</h1><div class="sub"><span>${L('Созвездие AYRA', 'Constellation of AYRA')}</span><span class="st live">${sense}</span></div><p>${tale}</p><h2>${L('О чём напоминает', 'What it reminds you of')}</h2><p>${lesson}</p><div class="row"><button class="btn" id="nextsign">${L('Другое созвездие', 'Another constellation')}</button></div>`);
  c.f.hold = true; S.sign = c; SK.va = SK.ve = 0; const d = c.f.D; SK.to = [Math.atan2(d.x, -d.z) * 57.29578, Math.asin(d.y) * 57.29578 - 1, Math.min(1, SK.z)]; if (W / Hh < .8) SK.to[2] = Math.max(.72, SK.to[2]);
  $('nextsign').onclick = () => { const i = cons.indexOf(c), n = [1, 2, 3, 4].map(k => cons[(i + k) % cons.length]).find(x => x.f.shown > .4); if (n) read(n); };
}
function names() {
  const on = S.view === 'sky' && S.k > .75;
  cons.forEach(c => { const u = c.f, o = on && S.sign !== c ? u.shown : 0; if (o < .01) { if (c.o !== 0) { c.el.style.opacity = c.o = 0; c.el.style.visibility = 'hidden'; } return; }
    if (c.n !== u.name) { c.n = u.name; c.el.firstChild.textContent = c.n[0]; c.el.lastChild.textContent = c.n[1]; }
    const [x, y, z] = scr(q1.copy(cam.position).addScaledVector(tmp.copy(u.D).applyAxisAngle(dA.set(-u.D.z, 0, u.D.x).normalize(), -(u.size * 1.18) * Math.PI / 180), 100)); c.o = z < 1 ? o : 0; c.el.style.opacity = c.o; c.el.style.visibility = c.o > .3 ? 'visible' : 'hidden'; c.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateX(-50%)`; });
}

// ---------- звук: включён всегда, значок выключает (sound.js)
const sound = createSound($('snd'), { on: L('Включить звук', 'Turn the sound on'), off: L('Выключить звук', 'Turn the sound off') });
function chime(v) { sound.chime(tabs.findIndex(t => t[0] === v)); }

// ---------- переход в мир: портал → тоннель времени → сайт раскрывается
const clamp01 = x => Math.max(0, Math.min(1, x)), back = x => { const q = clamp01(x) - 1; return 1 + 2.4 * q ** 3 + 1.4 * q ** 2; };
function enterWorld(key) {
  const w = WORLDS.find(w => w.key === key); if (!w || S.warp || S.view !== key) return;
  if (calm) { // без движения: сразу сайт
    S.warp = { w, calm: true }; hide(); document.body.classList.add('warp'); tell('enter'); if (!HOST) { prepareSite(); openSite(); arrive(); } return;
  }
  if (S.k < 1) S.k = 1; hide(); tell('warp'); sound.flight(); document.body.classList.add('warp');
  const g = worlds.find(o => o.userData.w === w).userData.gate, r = g.R * PS, a = cam.position.clone().sub(w.v), len = a.length(); a.normalize();
  const b = a.clone().applyAxisAngle(V(0, 1, 0), .62).add(V(0, .20, 0)).normalize(); g.aim(b); g.G.visible = true;
  S.warp = { w, g, r, a, b, len, l: S.look.clone(), t: 0, d: 0, s: 0, full: 0, out: 0, ready: false }; warp.enabled = true; S.vy = S.vp = 0;
  if (!HOST) prepareSite();
}
function warpFrame(dt) {
  const q = S.warp, u = warp.uniforms, g = q.g.u; q.t += dt; const t = q.t; tube(); bloom.strength = damp(bloom.strength, glow * .75, 2, dt);
  const near = ease(clamp01(t / 2.3)), fly = clamp01((t - 1.95) / 1.65), f = fly ** 1.7;
  if (!q.full) {
    // волна по планете → кора расходится → свечи затягивает → камера влетает внутрь
    g.wave.value = clamp01(t / 1.5); g.po.value = t < .5 ? 0 : .50 * back((t - .5) / 1.3) + .34 * f; g.pull.value = clamp01((t - .7) / 2.1); g.tp.value = u.tp.value; g.res.value = [FW * DV.value.x, RH];
    const len = (q.len * (1 - .34 * near)) ** (1 - f) * (q.r * .62) ** f, // равномерное приближение: внутри разлома камера не проскакивает стены
      dir = q.a.clone().lerp(q.b, .45 * near + .55 * ease(clamp01((t - 1.5) / 1.6))).normalize(), sh = .012 * PS * fly * (1 - fly * .5);
    cam.position.copy(q.w.v).addScaledVector(dir, len); cam.position.x += Math.sin(t * 47) * sh; cam.position.y += Math.cos(t * 53) * sh; cam.lookAt(tmp.copy(q.l).lerp(q.w.v, near));
    cam.fov = FOV + 40 * f; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const [x, y] = scr(tmp.copy(q.w.v).addScaledVector(q.b, q.r * .3)); u.c.value = g.c.value = [x / W * (1 - f) + .5 * f, (1 - y / Hh) * (1 - f) + .5 * f];
    u.dash.value = .10 * f * (1 - f * .3); u.mx.value = ease(clamp01((q.r * 1.0 - len) / (q.r * .32)));
  }
  u.me.value = damp(u.me.value, S.entered ? 1 : 0, 3, dt); q.s = damp(q.s, q.out > .35 ? .25 : fly > .3 ? 1 : .15, q.out ? 2.2 : 1.5, dt); q.d += (1.2 + 11 * q.s) * dt; u.s.value = q.s; u.d.value = q.d; u.turn.value += dt * .05 * q.s;
  if (fly >= 1 && !q.full) { q.full = t; u.mx.value = 1; u.dash.value = 0; seen.enabled = false; tell('enter'); }
  const min = calm ? .2 : 3.1; // столько летим; если сайт ещё грузится — летим дольше
  if (q.full && !q.go && t - q.full > min - .7 && (q.ready || t - q.full > 14)) q.go = t;
  if (q.go) { u.light.value = damp(u.light.value, 1, 1.6, dt); if (t - q.go > .7) { if (!q.out) { document.body.classList.add('through'); tell('opening'); sound.fade(); if (!HOST) openSite(); } q.out += dt / 1.75; const e = q.out; last.uniforms.ex.value = .012 + 1.75 * (.12 * e + .88 * e ** 2.7); if (e >= 1) arrive(); } }
}
function arrive() { S.warp.done = true; document.body.classList.add('there'); tell('done'); }
// Возвращение с сайта: он свернулся в огонёк, огонёк стал душой камня, и от него во все стороны открывается Вселенная
function kindle() { if (calm) { S.wake = 1; return; } S.wake = .32; S.rv = 0; S.off = [0, 0]; cam.setViewOffset(W, Hh, 0, 0, W, Hh); cam.lookAt(S.fit.l); cam.updateMatrixWorld(); last.uniforms.rv.value = 0; }
function backHome() { // только в примере: сайт — это снимок, поэтому сворачиваем его здесь же
  document.body.classList.add('fold'); setTimeout(() => {
    S.warp?.g?.reset(); S.warp = null; bloom.strength = glow; warp.enabled = false; seen.enabled = true; last.uniforms.ex.value = 0; warp.uniforms.mx.value = warp.uniforms.dash.value = warp.uniforms.light.value = 0; cam.fov = FOV; cam.updateProjectionMatrix();
    document.body.classList.remove('warp', 'through', 'there', 'fold'); document.body.classList.add('lit'); setTimeout(() => document.body.classList.remove('lit'), 1000); $('site').hidden = true; sound.back(); S.view = ''; S.from = null; S.yaw = S.pit = 0; S.zoom = 1; go('core'); cam.position.copy(S.fit.p); kindle(); lastT = performance.now(); requestAnimationFrame(loop);
  }, calm ? 0 : 680);
}
// Пример без сайта: в конце тоннеля раскрывается снимок настоящей страницы
function prepareSite() {
  const wide = W / Hh > .9, img = new Image(); $('site').classList.toggle('wide', wide); const k = wide ? Math.max(W / 1440, Hh / 900) : Math.max(W / 390, Hh / 844); for (const [n, v] of [['--h', 56], ['--s', wide ? 220 : 0], ['--b', wide ? 0 : 54]]) $('site').style.setProperty(n, v * k + 'px'); img.onload = img.onerror = () => { if (S.warp) S.warp.ready = true; }; img.src = wide ? './site-desktop.jpg' : './site-mobile.jpg';
  document.querySelectorAll('#site i').forEach(i => { i.style.backgroundImage = `url(${img.src})`; });
}
function openSite() { $('site').hidden = false; }
// ---------- первый кадр: пока видеокарта собирает сцену, на экране её же снимок в том же ракурсе (poster-*.jpg), затем он плавно уступает место живой сцене
cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { S.mx = e.clientX; S.my = e.clientY; } }, { passive: true }); cv.addEventListener('pointerleave', () => { S.mx = null; }); // AYRA чувствует, что на неё смотрят
let time = 0; const poster = $('poster'); let veiled = !!poster && !BACK && !calm && (!location.hash || location.hash === '#core'), t0 = 0;
if (!veiled) poster?.remove(); else S.wake = 1;
const step = k => poster?.style.setProperty('--p', k);
function unveil() { if (!veiled) return; veiled = false; undress(); t0 = time; loadMs.live = Math.round(performance.now()); poster.classList.add('off'); setTimeout(() => poster.remove(), 1000); }
const body = () => hero.userData.load().then(g => prepare([g])).catch(console.error); // персонажи
// Браузер тоже готовит свою работу один раз: панели, паспорт и подписи примеряются почти прозрачными под снимком, пока собираются шейдеры
function undress() { if (!quiet) return; quiet = false; document.body.classList.remove('try'); $('panel').setAttribute('aria-live', 'polite'); $('panel').classList.remove('on', 'doc'); $('body').innerHTML = ''; }
async function dress() {
  if (!veiled) return; const wait = ms => new Promise(r => setTimeout(r, ms)); quiet = true; $('panel').setAttribute('aria-live', 'off'); document.body.classList.add('try');
  for (const f of [() => worldPanel('trading'), () => staff(AGENTS[0]), passport, () => worldPanel('horizon'), hide]) { if (!veiled) return; f(); await wait(f === hide ? 520 : 170); } undress();
}
// ---------- репетиция: под снимком сцена по разу показывается со всех мест в настоящем размере. Видеокарта делает всю первую работу здесь, а не в первом перелёте
async function rehearse() {
  const gl = renderer.getContext(), way = ['all', ...WORLDS.map(w => w.key), 'horizon', 'sky'];
  const full = part_; try { for (const v of way) {
    if (!veiled || S.view !== 'core') return;
    const P = pose(v), keep = [cam.position.clone(), cam.quaternion.clone()], on = [], see = (o, q) => { on.push([o, o.visible]); o.visible = q; };
    for (const o of [city, lake, cry, orbit, nerves, streams, drift, wild, ...pads, ...worlds, space.userData.dust]) see(o, v !== 'sky'); for (const g of pads) { const u = g.userData, near = u.w.key === v; if (u.dist) { see(u.near, near); see(u.dist, !near); } }
    cam.position.copy(P.p); cam.lookAt(P.l); cam.updateMatrixWorld(); EYE.value.copy(P.p); space.userData.eye.copy(P.p); renderer.info.reset(); crop(Math.min(full, .4)); comp.render(); crop(full);
    for (const [o, q] of on.reverse()) o.visible = q; cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.updateMatrixWorld();
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let k = 0; k < 400 && gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED; k++) await tick(); gl.deleteSync(s);
  } } finally { crop(full); }
}
// ---------- кадр
S.look = V(0, 0, 0);
// Небо: камера стоит на месте и поворачивается, как взгляд. Перелёт туда и обратно поворачивает её плавно, без рывка через себя
const q2 = new T.Quaternion(), dA = V(0, 0, 0), dB = V(0, 0, 0), skyFov = () => (W / Hh < .8 ? 66 : 58);
function skyward(e, dt) {
  const on = S.view === 'sky', f = on ? skyFov() * SK.z : FOV;
  if (S.turn) {
    if (on) {
      SK.idle += dt; if (pts.size) SK.idle = 0;
      if (S.k >= 1) {
        if (SK.to) { SK.az += wrap(SK.to[0] - SK.az) * (1 - Math.exp(-2.6 * dt)); SK.el = damp(SK.el, SK.to[1], 2.6, dt); SK.z = SK.zt = damp(SK.z, SK.to[2], 2.6, dt); }
        else { if (!pts.size) { SK.az += SK.va * dt; SK.el = Math.max(-3, Math.min(78, SK.el + SK.ve * dt)); SK.va *= Math.exp(-5.5 * dt); SK.ve *= Math.exp(-5.5 * dt); } if (Math.abs(SK.zt - SK.z) > 1e-4) { const t = SK.zt; skyGrab(SK.x, SK.y, SK.x, SK.y, damp(SK.z, t, 11, dt)); SK.zt = t; } if (SK.idle > 5 && !calm) SK.az += dt * .22 * Math.min(1, (SK.idle - 5) / 4) * SK.z; } // если не трогать, небо само медленно плывёт
      }
      dB.copy(dirOf(SK.az, SK.el)); cam.position.copy(S.k < 1 ? S.path.getPointAt(e, tmp) : S.fit.p);
    }
    else dB.copy(S.look).sub(cam.position).normalize();
    if (S.k < 1) { dA.copy(S.from.l).sub(S.from.p).normalize(); q2.setFromUnitVectors(dA, dB); dA.applyQuaternion(new T.Quaternion().slerp(q2, e)); } else { dA.copy(dB); if (!on) S.turn = false; }
    const far = on ? 20 : S.look.distanceTo(cam.position); S.look.copy(cam.position).addScaledVector(dA, far); cam.lookAt(S.look);
  }
  if (!S.warp) { const w = S.k < 1 ? S.from.f + (f - S.from.f) * e : on ? f : FOV; sky.userData.zoom.value = on ? (Math.tan(f * Math.PI / 360) / Math.tan(skyFov() * Math.PI / 360)) ** .62 : 1; if (Math.abs(w - cam.fov) > 1e-4 || S.px !== w || S.rh !== RH) { S.px = cam.fov = w; S.rh = RH; U.px.value = RH / (2 * Math.tan(w * Math.PI / 360)); PXC.value = U.px.value * CS; } }
}
function frame(dt) {
  time += calm ? dt * .15 : dt; U.t.value = time;
  S.wake = calm ? 1 : Math.min(1, S.wake + dt / (S.rv == null ? 3.4 : 2.2)); if (S.rv != null) { S.rv = Math.min(1, S.rv + dt / 1.7); const k = 1 - (1 - S.rv) ** 2.2, [x, y] = scr(V(0, CY, 0)); last.uniforms.rc.value = [x / W, 1 - y / Hh]; last.uniforms.rv.value = S.rv < 1 ? .015 + 1.75 * k * k : 9; if (S.rv >= 1) S.rv = null; } const wk = ease(S.wake); cu.wake.value = wk; orbit.userData.u.wake.value = Math.max(0, wk * 1.6 - .6); wake2.value = Math.max(0, wk * 1.8 - .8) * (S.view === 'me' ? .5 : 1);
  if (S.k < 1) { S.k = Math.min(1, S.k + dt / S.dur); S.yaw = S.pit = 0; S.zoom = 1; } // поворот и масштаб уже учтены в точке вылета S.from
  else if (!pts.size) { S.yaw += S.vy; S.pit += S.vp; S.vy *= Math.exp(-3.5 * dt); S.vp *= Math.exp(-3.5 * dt); }
  if (S.view !== 'sky') S.pit = Math.max(S.view === 'all' ? -.10 : -.42, Math.min(S.view === 'all' ? .55 : .8, S.pit)); // на общем виде камера не уходит под платформу: камень всегда на виду
  if (S.view === 'me') { S.pit = Math.max(-.06, Math.min(.25, S.pit)); }
  const e = ease(S.k), F = S.fit, l = S.k < 1 ? S.from.l.clone().lerp(F.l, e) : F.l.clone(), p = S.k < 1 && S.path ? S.path.getPointAt(e, V(0, 0, 0)) : F.p.clone();
  const d = p.sub(l), len = d.length() * S.zoom, sph = new T.Spherical().setFromVector3(d), sway = calm || veiled ? 0 : Math.sin((time - t0) * .16) * (S.view === 'me' ? .05 : .1) * (S.k < 1 ? e : 1);
  const hr = S.view === 'me' ? 1 : 0; hero.rotation.y = damp(hero.rotation.y, hr ? -S.yaw : 0, 9, dt); // персонажа вращаем, а не камеру
  sph.theta += (hr ? 0 : S.yaw) + sway; if (S.k >= 1) sph.phi = Math.max(.25, Math.min(2.2, sph.phi - S.pit)); sph.radius = len * (1 + (S.view === 'core' ? .10 : 0) * cu.open.value); if (S.view === 'core' && S.k >= 1) { const r = Math.min(47, sph.radius); sph.radius = r; const lo = (r * Math.sin(sph.phi) < 23 ? -3.2 : r * Math.sin(sph.phi) < 37 ? 1.8 : 8.2) - l.y; S.lo = damp(S.lo ?? lo, lo, 5, dt); sph.phi = Math.min(sph.phi, Math.acos(Math.max(-1, S.lo / r))); } // внутри города камера не опускается в дома и не доходит до башен
  cam.position.setFromSpherical(sph).add(l); S.look.copy(l); cam.lookAt(l); skyward(e, dt);
  const [ox, oy] = shift(); S.off[0] = damp(S.off[0], ox, 4, dt); S.off[1] = damp(S.off[1], oy, 4, dt); cam.setViewOffset(W, Hh, S.off[0], S.off[1], W, Hh); if (S.warp && !S.warp.calm) warpFrame(dt); cam.updateMatrixWorld();

  const aim = S.hi >= 0 && S.aim != null ? S.aim : veiled ? 0 : Math.sin((time - t0) * .19) * .3; cry.rotation.y = damp(cry.rotation.y, S.view === 'core' ? aim : time * .05 % 6.283, S.view === 'core' ? 2 : .8, dt); cry.updateMatrixWorld();
  EYE.value.copy(cam.position); RISE.value = damp(RISE.value, built, 1.2, dt); DIM.value = damp(DIM.value, built * (S.view === 'core' ? .74 : S.view === 'me' ? .55 : 1), 1.4, dt); AWAY.value = Math.max(0, cam.position.length() - 120);
  cu.cam.value.copy(cam.position).applyMatrix4(tmpM.copy(cry.matrixWorld).invert());
  { const w = S.open ? 2.5 : 3.1, n = Math.max(1, Math.ceil(dt * 90)), h = dt / n; for (let i = 0; i < n; i++) { S.ov = (S.ov || 0) + ((S.open - cu.open.value) * w * w - 2 * w * (S.ov || 0)) * h; cu.open.value += S.ov * h; } if (Math.abs(S.open - cu.open.value) < 4e-4 && Math.abs(S.ov) < 1e-3) { cu.open.value = S.open; S.ov = 0; } cu.open.value = Math.max(0, Math.min(1, cu.open.value)); } // раскрывается и закрывается с мягким началом и мягкой остановкой cu.hi.value = S.hi >= 0 ? S.hi : cu.hi.value; cu.hia.value = damp(cu.hia.value, S.hi >= 0 ? 1 : 0, 5, dt);
  cu.dim.value = damp(cu.dim.value, S.view === 'me' ? .5 : 1, 2, dt); { const h = (time * .92) % 1; U.beat.value = calm ? .2 : Math.exp(-((h - .12) ** 2) * 160) + .55 * Math.exp(-((h - .34) ** 2) * 140); } { const o = cu.open.value, c = cry.userData; c.gem.visible = c.core.visible = o < .25; c.shards.visible = c.free.visible = o > .004; c.links.visible = o > .004;
    let near = S.hi >= 0; if (!near && S.view === 'core' && S.mx != null) { const [x, y] = scr(q1.set(0, CY, 0)), h = Math.abs(scr(q1.set(0, CY + H * CS, 0))[1] - y); near = Math.abs(S.mx - x) / (h * .60) + Math.abs(S.my - y) / h < 1; } c.tick(dt, time, near, S.grow >= 0 || document.activeElement === $('go')); }
  if (S.grow >= 0) { S.grow = Math.min(1, S.grow + dt / 8); const g = S.grow ** 2.2; cu.grow.value = g; note(Math.max(1, Math.round(g * total))); if (S.grow >= 1) { S.grow = -1; setTimeout(() => S.grow < 0 && note(), 1800); } }
  nerves.material.uniforms.fade.value = damp(nerves.material.uniforms.fade.value, S.view === 'core' || S.view === 'me' ? .6 : 0, 2, dt); { const g = galaxy.userData.k, h = hole.userData.k; g.value = damp(g.value, S.view === 'all' ? .95 : S.view === 'me' ? .4 : S.view === 'horizon' ? .8 : S.view === 'sky' ? 1.2 : 1, 2, dt); h.value = damp(h.value, (S.view === 'horizon' ? 1 : S.view === 'me' ? .35 : .85) * wk, 2, dt); hole.userData.tick(dt); space.userData.eye.copy(cam.position); sky.userData.tick(calm ? dt * .15 : dt, dA2.copy(S.look).sub(cam.position).normalize(), S.view === 'sky'); hole.visible = h.value > .01 && fr.setFromProjectionMatrix(tmpM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).intersectsSphere(reach); } orbit.userData.tick(time);
  // небо поднимается вместе с камерой: солнце и чёрная дыра далеко, поэтому с высоты они видны там же, где и снизу
  { const up = SKY.p.y - 4.6, k = S.view === 'sky' ? (S.k < 1 ? S.lift0 + (1 - S.lift0) * e : 1) : S.k < 1 ? S.lift0 * (1 - e) : 0; if (k !== S.lift) { S.lift = k; for (const q of high) q.o.value.y = q.y + up * k; HOLE.v.y = holeY + up * k; } }
  // то, чего в кадре нет, не считаем совсем: на небе не нужны город и миры, вдали миру хватает облегчённой модели
  const calmSky = S.view === 'sky' && S.k >= 1; for (const o of [city, lake, cry, orbit, nerves, streams, drift, wild, spark]) o.visible = !calmSky; orbit.visible &&= orbit.userData.u.wake.value > .001; space.userData.dust.visible = !calmSky;
  fr.setFromProjectionMatrix(tmpM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  pads.forEach(g => { const u = g.userData, w = u.w; g.position.y = w.base.y + .4 * Math.sin(time * .35 + w.base.x); w.at.copy(g.position); w.at.y += w.v.y - w.base.y; const D = cam.position.distanceTo(g.position); g.visible = !calmSky && fr.intersectsSphere(isleS.set(g.position, 44)); if (u.dist) { const far = D > Q.lod; u.near.visible = !far; u.dist.visible = far; } if (g.visible) u.tick(time); });
  worlds.forEach(g => { const u = g.userData, w = u.w; g.position.copy(pads[WORLDS.indexOf(w)].position); g.position.y += HOVER; w.at.copy(g.position); g.visible = !calmSky && fr.intersectsSphere(isleS.set(g.position, 5 * PS)); if (g.visible) u.tick(time); });
  wT.forEach(t => { if (t.w !== HOLE) { const g = pads[WORLDS.indexOf(t.w)]; t.p.copy(t.w.at); t.dn = tall && t.w.base.y < -14; t.p.y = g.position.y + (t.dn ? -LOW[t.w.key] : g.userData.top) * PAD.K + (t.dn ? -1.5 : 1.5); } else t.p.y = HOLE.v.y - hole.userData.R * (tall ? 5 : 3.2); });
  { const u = streams.userData.u; u.k.value = damp(u.k.value, built * wk * (S.view === 'me' ? .25 : S.view === 'core' ? .5 : 1), 2, dt); }
  hero.userData.u.k.value = damp(hero.userData.u.k.value, S.view === 'me' ? 1 : 0, S.view === 'me' ? 1.5 : 5, dt); hero.userData.tick(time, cam.position);
  // искра: кружит вокруг души, после входа летит за жителем
  const su = spark.userData, w = WORLDS.find(w => w.key === S.view);
  spark.material.depthTest = S.entered; if (!S.entered) { const a = time * .5; tmp.set(Math.cos(a) * .72, .30 + .22 * Math.sin(a * .7), Math.sin(a) * .72).multiplyScalar(CS); tmp.y += CY; } else if (S.warp) tmp.copy(S.warp.w.v).addScaledVector(S.warp.b || V(0, 0, 0), 1.2); else if (w) { const a = time * .55; const q = w.enter ? 3.7 * PS : 13; tmp.set(Math.cos(a) * q, 1 + .5 * Math.sin(a * 1.3), Math.sin(a) * q).add(w.v); } else { const a = time * .22; tmp.set(Math.cos(a) * 17, CY - 3.6 + 1.6 * Math.sin(a * 2), Math.sin(a) * 17); }
  const h = su.head; S.entered ? h.lerp(tmp, 1 - Math.exp(-1.7 * dt)) : h.copy(tmp); su.step(h); su.u.k.value = damp(su.u.k.value, S.view === 'me' || S.warp?.t > .9 ? 0 : S.entered ? 1 : .55 * wk, 3, dt);
  { const u = lake.userData.water; u.sc.value = 0; u.cs.value = CS; u.wk.value = wk; } labels(dt); names();
}
// где кончается основание каждого мира (для подписи снизу) и что поднимается вместе с небом
const LOW = { trading: 13.5, academy: 13, community: 14.5, media: 13, home: 12.8 }, high = []; for (const [g, n] of [[sky, 'C'], [hole, 'O']]) g.traverse(o => { const v = o.material?.uniforms?.[n]; if (v?.value?.isVector3 && !high.some(q => q.o === v)) high.push({ o: v, y: v.value.y }); }); S.lift = 0;
const isleS = new T.Sphere(), dA2 = V(0, 0, 0), tmpM = new T.Matrix4(), fr = new T.Frustum(), reach = new T.Sphere(HOLE.v, hole.userData.R * 12);
// ---------- уровни графики: что именно меняется, описано в quality.js
const Q = { bloom: .5, lod: 130 }, quality = createQuality({ lite, tall, renderer, comp, bloom, base: glow, note: L, Q, set: q => { if (q.name) { setTier(q.mat); models(q.kit); cry.userData.tier(q.mat); } dpr = q.canvas; res = q.res; part_ = q.scale; size(); }, scale: crop, ready: () => !!built && S.wake >= 1, dust: { mote: space.userData.mote, ring: space.userData.dust, falls: city, galaxy, hole, traffic, pads, worlds }, info: () => ({ tris: renderer.info.render.triangles, calls: renderer.info.render.calls, W, H: Hh, dpr: res, load: loadMs }), fly: v => go(v), busy: () => S.k < 1 || !built || veiled, view: () => S.view, panel: hide });
addEventListener('resize', () => quality.refit()); go(tabs.some(t => '#' + t[0] === location.hash) ? location.hash.slice(1) : 'core'); cam.position.copy(S.fit.p);
if (S.view === 'all') S.wake = 1;
if (BACK) kindle();

let lastT = 0;
function loop(now) {
  if (S.warp?.done) return; if (!window.__stop) requestAnimationFrame(loop); if (document.hidden) { lastT = now; quality.skip(); return; }
  if (quality.skipFrame(now, lastT)) return; const raw = (now - lastT) / 1000; lastT = now; const t0 = performance.now(); quality.begin(); frame(Math.min(.05, Math.max(.001, raw))); comp.render(); quality.end(raw, performance.now() - t0, !!S.warp);
}
window.__ayra = { get veiled() { return veiled; }, unveil, SK, sky, cam, sound, enterWorld, S, go, frame, comp, agent, toggleOpen, renderer, quality, WORLDS, loadMs, pads, city };
// шейдеры готовятся в фоне, чтобы интерфейс не замирал
// Запуск по шагам: сразу небо, за ним Кристалл с озером, потом галактика, а город с мирами появляется целиком, когда готов
const start = () => { if (lastT) return; lastT = performance.now(); loadMs.shown = Math.round(lastT); step(.35); requestAnimationFrame(loop); requestAnimationFrame(() => tell('shown')); dress().catch(console.error); };
loadMs.code = Math.round(performance.now());
{ const first = [sky, space], heart = [cry, orbit, spark, lake], town = [city, ...pads, ...worlds, streams, nerves], rest = scene.children.filter(o => ![...first, ...heart, ...town].includes(o)), mask = L => { for (const o of leaves(L)) { o.userData.mask = o.layers.mask; o.layers.mask = 0; } }, show = L => { for (const r of L) r.traverse(o => { if (o.userData.mask !== undefined) { o.layers.mask = o.userData.mask; delete o.userData.mask; } }); }, limit = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]).catch(console.error);
  mask(heart); mask(town); mask(rest); // пока деталь не готова, её не рисуем
  const c1 = build(first), c2 = build(heart), c3 = build(rest), c4 = build(town), gem = Promise.all([skyReady, prepare(heart, c2)]); prepare(first, c1).finally(start); setTimeout(start, 8000); limit(gem, 9000).then(() => { show(heart); step(.6); loadMs.gem = Math.round(performance.now()); });
  const all = limit(gem.then(() => prepare(rest, c3)).then(() => { step(.75); loadMs.far = Math.round(performance.now()); }), 12000).then(() => show(rest)); firstTown = envReady.then(() => all).then(() => limit(prepare(town, c4).then(readyTunnel), 9000)).then(() => () => { show(town); if (loadMs.ready) return; loadMs.ready = Math.round(performance.now()); if (veiled) { step(1); RISE.value = 1; DIM.value = .74; nerves.material.uniforms.fade.value = .6; (isWeak(renderer) ? Promise.resolve() : rehearse().catch(console.error)).then(() => setTimeout(unveil, 250)); } setTimeout(body, 1500); }); }
tell('ready');
$('home').onclick = backHome;

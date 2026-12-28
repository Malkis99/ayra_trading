// Уровни графики LOW, MEDIUM, HIGH, ULTRA и AUTO, счётчик кадров и тест скорости.
// AUTO следит за ровностью: успевает ли каждый кадр к своему времени, а не каково среднее. Сначала плавно меняет чёткость картинки,
// и только если этого мало — уровень. Слабой карте даёт ровные 30 кадров вместо скачков.
import * as T from 'three';
export const TIERS = [
  // dpr: предел чёткости; over: кадр чётче экрана, тонкие линии не дрожат; px: предел точек в кадре, миллионы (большой экран на слабой карте не должен её душить); min: ниже этой доли чёткость не опускаем; aa: сглаживание; bloom: размер буфера свечения; dust: доля частиц; mat: сложность фасадов; lod: с какого расстояния мир заменяет облегчённая модель; kit: набор моделей
  { name: 'LOW', dpr: 1, px: 1.35, min: .60, aa: 0, bloom: .22, glow: .85, dust: .28, mat: 0, lod: 55, kit: 'lite' },
  { name: 'MEDIUM', dpr: 1.35, px: 1.9, min: .72, aa: 2, bloom: .32, glow: 1, dust: .6, mat: 1, lod: 95, kit: 'lite' },
  { name: 'HIGH', dpr: 1.7, px: 4.2, min: .74, aa: 4, bloom: .5, glow: 1, dust: 1, mat: 2, lod: 150, kit: 'full' },
  { name: 'ULTRA', dpr: 2, over: 1.35, px: 8.4, min: .80, aa: 4, bloom: .5, glow: 1, dust: 1, mat: 3, lod: 500, kit: 'full' },
];
// во сколько раз место тяжелее обычного вида: по этому числу чёткость готова ещё до прилёта. Измерено на Intel UHD и RTX 2050
const HEAVY = { core: 1.3, me: 1.3, sky: .4, horizon: .65, media: .65, community: .8 }, heavy = v => HEAVY[v] || 1;
// слабая встроенная графика: для неё Кристалл сразу берёт свой облегчённый расчёт, который и раньше работал на телефонах
export const isWeak = r => { const g = r.getContext(), d = g.getExtension('WEBGL_debug_renderer_info'); return /swiftshader|llvmpipe|basic render|intel(?!.*(iris|arc))/i.test(String(g.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : g.RENDERER))); };
const UP = [2.4, 1.5, 1.6, 9]; // во сколько раз следующий уровень тяжелее: поднимаемся, только если он уместится и в самом тяжёлом месте
const at = (a, k) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))] : 0;
export function createQuality(o) {
  const { renderer, comp, bloom, note: L, Q, lite } = o, gl = renderer.getContext(), ask = new URLSearchParams(location.search), ratio = () => devicePixelRatio || 1;
  renderer.info.autoReset = false;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let mode = 'AUTO'; try { mode = localStorage.getItem('ayra_gfx') || 'AUTO'; } catch {} { const q = (ask.get('q') || '').toUpperCase(); if (q === 'AUTO' || TIERS.some(t => t.name === q)) mode = q; }
  // первая догадка, пока нет измерений
  const guess = isWeak(renderer) ? 0 : lite || /intel|mali-[4t]|adreno.{0,6}[3-5]\d\d|powervr/i.test(gpu) || (navigator.hardwareConcurrency || 8) <= 4 ? 1 : 2;
  let cur = -1, scale = 1, top = lite ? 2 : 3, kit = null, half = false; // half: ровный шаг 30 кадров для слабых карт. Ровные 30 смотрятся спокойнее, чем скачки между 25 и 60
  const full = () => { const t = TIERS[cur]; return Math.max(.45, Math.min(Math.max(ratio(), t.over || 0), t.dpr, Math.sqrt(t.px * 1e6 / (innerWidth * innerHeight)))); }, sharp = () => full() * scale;
  const parts = []; // частицы: на слабых уровнях рисуем только часть
  for (const g of [o.dust.mote, o.dust.ring, o.dust.falls, o.dust.galaxy, o.dust.traffic, ...o.dust.worlds]) g.traverse(m => { if (m.isPoints && !parts.some(p => p.m === m)) parts.push({ m, n: m.geometry.attributes.position?.count || 0 }); });
  function apply(i) {
    const t = TIERS[i], was = cur; cur = i; if (mode !== 'AUTO') kit = t.kit; else if (!kit) kit = lite ? 'lite' : t.kit; else if (i === 0) kit = 'lite'; else if (t.kit === 'full' && !lite) kit = 'full';
    Q.bloom = t.bloom; Q.lod = t.lod; bloom.strength = o.base * t.glow; for (const p of parts) p.m.geometry.setDrawRange(0, Math.ceil(p.n * t.dust));
    if (was < 0 || TIERS[was].aa !== t.aa) for (const r of [comp.renderTarget1, comp.renderTarget2]) { r.samples = t.aa; r.dispose(); }
    memo = {}; fresh(); o.set({ ...t, kit, canvas: Math.min(ratio(), full()), res: full(), scale }); mark();
  }
  // ---------- измерения: смотрим не на среднее, а на то, успевает ли каждый кадр
  let q = null, wait = [], gpuMs = 0, log = null, stat = 0, hold = 0, memo = {}, view = '', tick = 0, over = 0, calm = 0, floor = 0, spare = 0, per = 16.7, failed = 0, tierAt = 0, lateAll = 0; const now = () => performance.now();
  let rafAt = 0, rafN = 0; const raf = [], ring = [], gms = [], shown = []; // последние кадры: сколько ждали, сколько считала видеокарта
  const fresh = () => { ring.length = gms.length = 0; tick = over = calm = floor = spare = lateAll = 0; };
  const goal = () => (half ? Math.ceil(26 / per - .05) * per : Math.max(16.7, per)), // 60 Гц: каждый второй кадр монитора, 144 Гц: каждый четвёртый
    put = (a, v, n) => { a.push(v); if (a.length > n) a.shift(); };
  const turn = s => { s = Math.max(TIERS[cur].min, Math.min(1, s)); if (Math.abs(s - scale) < .008) return; scale = s; o.scale(s); }; // только размер окна внутри готового буфера: память не перевыделяется, заминки нет
  let halfAt = 0, triedAt = -1e9, again = 15000, topAt = 0, back = 60000; // временная нагрузка (другая программа, прогрев) не должна навсегда оставить слабый режим: пробуем вернуться, при неудаче ждём вдвое дольше
  const pace = on => { if (half === on) return; if (on) { halfAt = now(); again = now() - triedAt < 12000 ? Math.min(again * 2, 240000) : 15000; } else triedAt = now(); half = on; memo = {}; fresh(); hold = now() + 800; };
  function judge() { // раз в 12 кадров
    const T = goal(), g = tq ? at(gms.slice(-12), .75) : 0, last = ring.slice(-12), late = last.filter(x => x > T * 1.45).length, B = T * .80; lateAll = ring.length > 60 ? ring.filter(x => x > T * 1.45).length / ring.length : 0;
    const bad = tq ? (g > (half ? T * .86 : B) && (half || late || g > T * .95)) || (late >= 4 && g > B * .75) : late >= 3;
    if (bad) { calm = 0; over++; if (over > 1 || late > 3) { if (mode === 'AUTO') turn(scale * (tq ? Math.max(.80, Math.min(.96, Math.sqrt(B * .88 / g))) : .92)); memo[view] = scale; } }
    else { over = 0; calm++; if (mode === 'AUTO' && scale < 1 && calm > (tq ? 1 : 8) && (!tq || g < B * .80)) turn(scale * (tq ? Math.min(1.05, Math.sqrt(B * .90 / Math.max(g, .1))) : 1.04)); if (calm > 4) memo[view] = scale; }
    // чёткость уже на нижней границе, а кадры всё равно опаздывают: уровень ниже, а на LOW ровные 30
    floor = bad && (mode !== 'AUTO' || scale <= TIERS[cur].min + .01) ? floor + 1 : Math.max(0, floor - 1);
    if (floor > 6 && !half && (mode !== 'AUTO' || cur === 0)) return pace(true);
    if (floor > 6 && mode === 'AUTO' && cur > 0 && !o.busy()) { if (now() - tierAt < 25000) { failed++; back = Math.min(back * 2, 600000); } top = cur - 1; topAt = now(); scale = 1; tierAt = now(); hold = now() + 1500; return apply(cur - 1); }
    if (half && guess > 0 && !late && lateAll < .02 && ring.length > 60 && now() - halfAt > again && (!tq || g < 16.7 * .9) && !o.busy()) return pace(false);
    if (mode === 'AUTO' && !half && top < (lite ? 2 : 3) && lateAll < .01 && topAt && now() - topAt > back) { top++; failed = 0; topAt = now(); }
    // запас большой и держится долго: можно красивее. Меняем только на стоянке, чтобы переход не попал в перелёт
    if (half && tq && scale >= 1 && g < 16.7 * .55 / (HEAVY.core / heavy(view)) && late === 0) { if (++spare > 25) { spare = 0; return pace(false); } return; }
    if (mode === 'AUTO' && !half && scale >= 1 && cur < top && failed < 1 && !late && (tq ? g * HEAVY.core / heavy(view) * UP[cur] < B * .85 : lateAll < .01)) { if (++spare > (tq ? 14 : 50) && !o.busy() && now() - tierAt > 6000) { tierAt = now(); hold = now() + 2500; apply(cur + 1); } } else spare = Math.max(0, spare - 2);
  }
  const api = {
    // слабой карте даём ровный шаг: пропускаем лишний кадр монитора, а не ждём случайно
    skipFrame(now, was) { put(raf, now - rafAt, 90); rafAt = now; if (++rafN % 45 === 0 && raf.length > 60) per = Math.max(4, at(raf, .15)); return half && now - was < goal() - per * .4; },
    begin() { renderer.info.reset(); if (tq && wait.length < 6) { q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); } },
    end(raw, cpu, warp) {
      if (q) { gl.endQuery(tq.TIME_ELAPSED_EXT); wait.push(q); q = null; } while (wait.length && gl.getQueryParameter(wait[0], gl.QUERY_RESULT_AVAILABLE)) { const w = wait.shift(); if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { const v = gl.getQueryParameter(w, gl.QUERY_RESULT) / 1e6; gpuMs += (v - gpuMs) * .12; put(gms, v, 24); if (log) log.gpu.push(v); } gl.deleteQuery(w); }
      const ms = raw * 1000; if (log && raw < 2) log.push([ms, cpu, comp.renderTarget1.viewport.w * comp.renderTarget1.viewport.z]); if (raw > .5) { fresh(); return; }
      put(shown, ms, 180); if (now() - stat > 500) { stat = now(); if (meter.isConnected) { const m = shown.reduce((x, y) => x + y, 0) / shown.length; meter.textContent = `${Math.round(1000 / m)} FPS · P99 ${at(shown, .99).toFixed(0)} ${L('мс', 'ms')}${tq ? ` · GPU ${gpuMs.toFixed(1)}` : ''} · ${TIERS[cur].name} ×${sharp().toFixed(2)}${half ? ' · 30' : ''}`; } }
      if (warp || log?.still || now() < hold || !o.ready()) return; put(ring, ms, 120); if (++tick >= 12) { tick = 0; judge(); }
    },
    // перелёт: место назначения известно, поэтому чёткость готовим по пути, а не после прилёта с рывками
    flight(v) { const w = view; view = v; if (mode !== 'AUTO' || !w) return; const k = memo[v] ?? Math.min(1, scale * Math.sqrt(heavy(w) / heavy(v))); if (k < scale) turn(k); over = calm = floor = spare = 0; },
    skip() { fresh(); }, refit() { o.set({ canvas: Math.min(ratio(), full()), res: full(), scale }); }, get tier() { return TIERS[cur].name; }, get mode() { return mode; }, get gpu() { return gpu; }, get fps() { return 1000 / (shown.reduce((x, y) => x + y, 0) / (shown.length || 1)); }, get gpuMs() { return tq ? gpuMs : null; }, get scale() { return scale; }, get half() { return half; }, get period() { return per; },
    choose(m) { mode = m; try { localStorage.setItem('ayra_gfx', m); } catch {} scale = 1; failed = 0; again = 15000; back = 60000; topAt = 0; half = m === 'AUTO' && guess === 0; hold = now() + 1500; if (m === 'AUTO') { top = lite ? 2 : 3; kit = null; } apply(m === 'AUTO' ? guess : TIERS.findIndex(t => t.name === m)); },
    // сколько видеопамяти занимают модели, текстуры и буферы кадра. Это расчёт по размерам, а не показание драйвера
    memory() {
      const seen = new Set(); let geo = 0, tex = 0; const add = a => { if (a && !seen.has(a.array || a)) { seen.add(a.array || a); geo += (a.array || a).byteLength; } }, tx = t => { if (!t?.isTexture || seen.has(t.uuid)) return; seen.add(t.uuid); const i = t.image || {}, w = i.width || 0, h = i.height || 0, d = (i.depth || 1) * (t.isCubeTexture ? 6 : 1); tex += w * h * d * (t.type === T.HalfFloatType ? 8 : t.type === T.FloatType ? 16 : t.format === T.RedFormat ? 1 : 4) * (t.generateMipmaps ? 1.33 : 1); };
      comp.passes[0].scene.traverse(m => { const g = m.geometry; if (g) { for (const k in g.attributes) add(g.attributes[k].isInterleavedBufferAttribute ? g.attributes[k].data : g.attributes[k]); add(g.index); } for (const u of Object.values(m.material?.uniforms || {})) tx(u?.value); });
      const [w, h] = [comp.renderTarget1.width, comp.renderTarget1.height], fb = w * h * (8 + TIERS[cur].aa * (8 + 4) + 4) + bloom.resolution.x * bloom.resolution.y * 8 * 2.7; return { geometry: Math.round(geo / 1e6), textures: Math.round(tex / 1e6), buffers: Math.round(fb / 1e6) };
    },
    // тест: облёт всех мест, на каждом полёт и две секунды стоянки. AUTO при этом работает как обычно
    async bench(views = ['core', 'all', 'trading', 'academy', 'community', 'media', 'home', 'horizon', 'sky', 'core'], stay = 2000) {
      const out = { gpu, mode, tier: TIERS[cur].name, agent: navigator.userAgent, screen: `${innerWidth}×${innerHeight}`, ratio: ratio(), views: {} }, sleep = t => new Promise(r => setTimeout(r, t)), all = []; const take = () => { const l = log; log = Object.assign([], { gpu: [] }); return l; };
      const sums = l => { const a = l.map(x => x[0]), m = a.reduce((x, y) => x + y, 0) / (a.length || 1), T = goal(), g = l.gpu.length ? l.gpu.reduce((x, y) => x + y, 0) / l.gpu.length : null, px = l.reduce((x, y) => x + y[2], 0) / (l.length || 1); return { fps: +(1000 / m).toFixed(1), ms: +m.toFixed(2), p95: +at(a, .95).toFixed(1), p99: +at(a, .99).toFixed(1), max: +Math.max(0, ...a).toFixed(1), late: +(100 * a.filter(x => x > T * 1.45).length / (a.length || 1)).toFixed(1), cpu: +(l.reduce((x, y) => x + y[1], 0) / (l.length || 1)).toFixed(2), gpu: g && +g.toFixed(2), mpx: +(px / 1e6).toFixed(2), n: a.length }; };
      const go = async v => { o.fly(v); await sleep(120); while (o.busy()) await sleep(60); }; if (o.view() === views[0]) { await go('all'); } await go(views[0]); await sleep(900); take();
      for (const [i, v] of views.entries()) { if (i) { take(); await go(v); const f = take(); all.push(...f); out.views[v + (i === views.length - 1 ? ' 2' : '')] = { flight: sums(f) }; await sleep(500); take(); } await sleep(stay); const s = take(); all.push(...s); const k = v + (i && i === views.length - 1 ? ' 2' : ''); out.views[k] = { ...out.views[k], stay: sums(s), tris: o.info().tris, calls: o.info().calls }; api.said?.(i + 1, views.length); }
      log = null; const a = Object.assign(all, { gpu: [] }); out.total = sums(a); out.end = { tier: TIERS[cur].name, scale: +scale.toFixed(2), half, pixels: `${comp.renderTarget1.viewport.z}×${comp.renderTarget1.viewport.w}` }; out.memory = api.memory(); out.load = o.info().load; if (performance.memory) out.heap = Math.round(performance.memory.usedJSHeapSize / 1e6); return out;
    },
  };
  // ---------- меню
  const st = document.createElement('style'); st.textContent = `#gfx{position:relative}#gfxm{position:fixed;z-index:6;right:28px;top:72px;width:268px;padding:14px;border:1px solid var(--line);border-radius:14px;background:rgba(9,6,20,.94);font-size:14px}#gfxm h2{margin:0 0 10px;font-size:15px;font-weight:600}#gfxm .set{display:grid;gap:6px}#gfxm .set button{display:flex;align-items:center;justify-content:space-between;min-height:42px;padding:0 12px;border:1px solid var(--line);border-radius:9px;font-weight:600}#gfxm .set button span{font-weight:400;font-size:13px;color:var(--mute)}#gfxm .set [aria-checked=true]{border-color:var(--lav);background:rgba(74,43,166,.45)}#gfxm .row{display:flex;gap:8px;margin-top:10px}#gfxm .row .btn{flex:1;text-align:center;padding:0 8px;height:42px}#gfxm pre{margin:10px 0 0;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;max-height:190px;overflow:auto;color:var(--star);user-select:text;-webkit-user-select:text}#fps{position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:6;padding:3px 9px;border-radius:7px;background:rgba(9,6,20,.8);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none}.warp #gfxm{display:none}@media(max-width:820px){#gfx{position:fixed!important;right:16px;top:110px;width:40px;height:40px;padding:0!important;display:grid;place-items:center}#gfxm{right:12px;left:12px;width:auto;top:158px}}`; document.head.append(st);
  const btn = document.createElement('button'), menu = document.createElement('div'), meter = document.createElement('div'); meter.id = 'fps'; btn.className = 'btn'; btn.id = 'gfx'; btn.setAttribute('aria-label', L('Графика', 'Graphics')); btn.title = L('Графика', 'Graphics'); btn.setAttribute('aria-expanded', 'false'); btn.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M18 7h2M4 12h2M11 12h9M4 17h7M16 17h4"/><circle cx="15.5" cy="7" r="2.2"/><circle cx="8.5" cy="12" r="2.2"/><circle cx="13.5" cy="17" r="2.2"/></svg>';
  menu.id = 'gfxm'; menu.hidden = true; const hint = { AUTO: L('подбирается сама', 'chosen by itself'), LOW: L('для слабых устройств', 'for weak devices'), MEDIUM: L('для телефонов', 'for phones'), HIGH: L('для видеокарты', 'for a video card'), ULTRA: L('всё на максимум', 'everything at maximum') };
  menu.innerHTML = `<h2>${L('Графика', 'Graphics')}</h2><div class="set" role="radiogroup" aria-label="${L('Уровень графики', 'Graphics level')}">${['AUTO', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA'].map(k => `<button role="radio" data-q="${k}">${k}<span>${hint[k]}</span></button>`).join('')}</div><div class="row"><button class="btn" data-f="fps" aria-pressed="false">${L('Счётчик FPS', 'FPS counter')}</button><button class="btn" data-f="test">${L('Тест скорости', 'Speed test')}</button></div><pre hidden tabindex="0"></pre><div class="row" hidden><button class="btn" data-f="copy">${L('Скопировать результат', 'Copy the result')}</button></div>`;
  document.getElementById('top').insertBefore(btn, document.getElementById('sky')); document.body.append(menu); const pre = menu.querySelector('pre'), copy = menu.lastElementChild;
  const mark = () => menu.querySelectorAll('[data-q]').forEach(b => { const on = b.dataset.q === mode; b.setAttribute('aria-checked', on); if (b.dataset.q === 'AUTO') b.lastChild.textContent = mode === 'AUTO' && cur >= 0 ? L('сейчас ', 'now ') + TIERS[cur].name : hint.AUTO; });
  const shut = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }; btn.onclick = () => { menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', !menu.hidden); mark(); };
  addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) shut(); }); addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
  const count = on => { if (on) document.body.append(meter); else meter.remove(); menu.querySelector('[data-f=fps]').setAttribute('aria-pressed', on); };
  const text = r => [`GPU: ${r.gpu}`, `${L('Экран', 'Screen')}: ${r.screen} ×${r.ratio}, ${L('кадр', 'frame')} ${r.end.pixels}`, `${L('Уровень', 'Level')}: ${r.mode}${r.mode === 'AUTO' ? ' → ' + r.end.tier : ''}`, `${L('Всего', 'Total')}: ${r.total.fps} FPS, P95 ${r.total.p95}, P99 ${r.total.p99} ${L('мс', 'ms')}`, ...Object.entries(r.views).map(([k, v]) => `${k}: ${v.stay.fps} FPS, P99 ${v.stay.p99}${v.stay.gpu ? `, GPU ${v.stay.gpu}` : ''}, ${v.stay.mpx} ${L('Мпикс', 'MP')}${v.flight ? `, ${L('перелёт', 'flight')} ${v.flight.fps}, P99 ${v.flight.p99}, max ${v.flight.max}` : ''}`), `${L('Память (расчёт)', 'Memory (estimate)')}: ${r.memory.geometry} + ${r.memory.textures} + ${r.memory.buffers} MB`, `${L('Модели', 'Models')}: ${r.load.model} ${L('мс', 'ms')}`].join('\n');
  menu.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.q) api.choose(b.dataset.q); else if (b.dataset.f === 'fps') count(!meter.isConnected); else if (b.dataset.f === 'copy') { try { await navigator.clipboard.writeText(pre.textContent); b.textContent = L('Скопировано', 'Copied'); } catch { getSelection().selectAllChildren(pre); } }
    else if (!log) { b.disabled = true; shut(); count(true); o.panel(); const r = api.last = await api.bench(); b.disabled = false; pre.textContent = text(r); pre.hidden = copy.hidden = false; menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); } };
  if (ask.has('fps')) count(true);
  half = mode === 'AUTO' && guess === 0; apply(mode === 'AUTO' ? guess : TIERS.findIndex(t => t.name === mode)); hold = now() + 1500; return api;
}

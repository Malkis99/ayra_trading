// Звук Вселенной: мягкий аккорд, космический ветер и редкие звёздные колокольчики.
// Основа лежит в средних частотах: динамик телефона не воспроизводит низкий гул.
// Звук включён всегда. Браузер разрешает его только после первого касания, поэтому он начинается с ним сам.
const KEY = 'ayra-universe-sound', CHORD = [[110, .15], [164.81, .15], [220, .15], [246.94, .10], [329.63, .13], [440, .075], [493.88, .045], [659.26, .035]], BELLS = [659.26, 739.99, 987.77, 1108.73, 1318.51, 1479.98];
const rand = (a, b) => a + Math.random() * (b - a);

// Собирает звук в любом контексте: в живом и в том, где его проверяют тестом
export function buildSpace(ac) {
  const out = ac.createGain(), dry = ac.createGain(), wet = ac.createGain(), rev = ac.createConvolver(), lim = ac.createDynamicsCompressor(), low = ac.createBiquadFilter();
  const n = Math.floor(ac.sampleRate * 4.5), ir = ac.createBuffer(2, n, ac.sampleRate); // большой мягкий зал
  for (const c of [0, 1]) { const d = ir.getChannelData(c); let s = 0; for (let i = 0; i < n; i++) { const k = i / n, a = .75 - .55 * k; s += (Math.random() * 2 - 1 - s) * a; d[i] = s * (1 - k) ** 2.6 * Math.min(1, i / 900); } }
  rev.buffer = ir; low.type = 'highpass'; low.frequency.value = 90; lim.threshold.value = -14; lim.ratio.value = 5; lim.attack.value = .01; lim.release.value = .4; wet.gain.value = 1.0; dry.gain.value = .8;
  dry.connect(low); rev.connect(wet).connect(low); low.connect(lim).connect(out);
  const bus = ac.createGain(); bus.connect(dry); bus.connect(rev);
  const bed = ac.createGain(); bed.gain.value = .5; bed.connect(bus); // фон тише событий: колокольчиков и полёта
  // аккорд: у каждой ноты два чуть расстроенных голоса и своё медленное дыхание
  const warm = ac.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 1500; warm.Q.value = .4; warm.connect(bed);
  const lfo = (f, amp, param) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.value = amp; o.connect(g).connect(param); o.start(); };
  lfo(.031, 600, warm.frequency);
  CHORD.forEach(([f, a], i) => { const g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null; g.gain.value = a * .62; lfo(.037 + i * .017, a * .34, g.gain); if (p) { p.pan.value = (i % 2 ? 1 : -1) * (.12 + i * .07); g.connect(p).connect(warm); } else g.connect(warm);
    for (const d of [-3.5, 3.5]) { const o = ac.createOscillator(); o.type = i < 5 ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = d + rand(-1, 1); o.connect(g); o.start(); } });
  // ветер: шум, который медленно плывёт по высоте
  const nb = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; for (let i = 0, m = ac.sampleRate; i < m; i++) { const k = i / m; d[i] = d[i] * Math.sqrt(k) + d[d.length - m + i] * Math.sqrt(1 - k); }
  const w = ac.createBufferSource(), bp = ac.createBiquadFilter(), wg = ac.createGain(); w.buffer = nb; w.loop = true; w.loopEnd = 5; bp.type = 'bandpass'; bp.frequency.value = 950; bp.Q.value = .9; wg.gain.value = .030; lfo(.043, 480, bp.frequency); lfo(.071, .016, wg.gain); w.connect(bp).connect(wg).connect(bed); w.start();
  const note = (f, t, vol, len) => [[1, 1], [2.01, .35], [3.02, .12]].forEach(([m, a]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol * a, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + len / m ** .4); o.connect(g).connect(bus); o.start(t); o.stop(t + len); });
  // полёт сквозь портал: порыв ветра и нарастающий тон, слышный и на телефоне
  const flight = t => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; s.loop = true; f.type = 'bandpass'; f.Q.value = 1; f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(2800, t + 4.2); f.frequency.exponentialRampToValueAtTime(420, t + 8.6);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.30, t + 3.4); g.gain.setValueAtTime(.30, t + 6); g.gain.exponentialRampToValueAtTime(.0001, t + 9); s.connect(f).connect(g).connect(bus); s.start(t); s.stop(t + 9.1);
    for (const [a, b, v] of [[82, 220, .16], [164, 440, .09], [247, 660, .05]]) { const o = ac.createOscillator(), h = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + 4); o.frequency.exponentialRampToValueAtTime(a, t + 8.8); h.gain.setValueAtTime(.0001, t); h.gain.exponentialRampToValueAtTime(v, t + 3.4); h.gain.exponentialRampToValueAtTime(.0001, t + 9); o.connect(h).connect(bus); o.start(t); o.stop(t + 9.1); }
  };
  return { out, note, flight };
}

export function createSound(button, labels) {
  let ac = null, space = null, on = true, bell = 0;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* хранилище закрыто: звук просто включён */ }
  const show = () => { button.setAttribute('aria-pressed', on); button.setAttribute('aria-label', on ? labels.off : labels.on); button.title = on ? labels.off : labels.on; };
  const live = () => !!ac && ac.state === 'running';
  const level = (v, s) => { if (space) space.out.gain.setTargetAtTime(v, ac.currentTime, s); };
  const ring = () => { clearTimeout(bell); bell = setTimeout(() => { if (on && live() && !document.hidden) space.note(BELLS[Math.floor(Math.random() * BELLS.length)], ac.currentTime + .05, rand(.012, .026), rand(3, 5)); ring(); }, rand(3500, 9000)); };
  // iPhone: иначе переключатель «без звука» глушит звук страницы целиком; когда звук выключен, телефон снова живёт по своим правилам
  const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* старый браузер */ } };
  let rest = 0;
  const play = () => { if (!on || !live()) return; if (!space) { space = buildSpace(ac); space.out.gain.value = 0; space.out.connect(ac.destination); ring(); } level(.9, 1.2); };
  const start = () => {
    if (!on) return;
    clearTimeout(rest); session('playback');
    if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); ac.onstatechange = play; } catch { ac = null; return; }
    if (live()) play(); else ac.resume().then(play).catch(() => { /* ждём касания */ });
  };
  const set = v => { on = v; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* без памяти */ } show(); if (on) start(); else { level(0, .15); clearTimeout(rest); rest = setTimeout(() => { if (!on && ac) ac.suspend(); session('auto'); }, 900); } };
  // любое касание запускает звук; кнопка отвечает за себя сама
  const wake = e => { if (on && !live() && !(e.target instanceof Element && button.contains(e.target))) start(); };
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, wake, { capture: true, passive: true });
  let heard = false; button.addEventListener('pointerdown', () => { heard = live(); });
  button.addEventListener('click', e => { if (e.detail === 0) heard = live(); if (on && !heard) { start(); heard = true; } else set(!on); }); // пока браузер молчит, первое нажатие включает, а не выключает
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else if (on) ac.resume().catch(() => { /* ждём касания */ }); });
  show(); start();
  return {
    chime(i) { if (on && live() && space) space.note(330 * 2 ** ([0, 7, 3, 5, 10, 12, 8, 15][Math.max(0, i)] / 12), ac.currentTime, .07, 2.8); },
    flight() { if (on && live() && space) space.flight(ac.currentTime); },
    fade() { level(0, .55); }, back() { if (on) start(); },
    get state() { return { on, ctx: ac ? ac.state : null }; },
  };
}

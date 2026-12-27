// Звук Вселенной: тихий низкий гул, звон при переходах и порыв при полёте. Музыки и файлов нет.
// Звук включён всегда. Браузер разрешает его только после первого касания, поэтому он начинается с ним сам.
const KEY = 'ayra-universe-sound', HUM = [55, 82.4, 110.3, 164.6];

// Собирает звук в любом контексте: в живом и в том, где его проверяют тестом.
// phone: динамик телефона не воспроизводит такие низкие ноты, поэтому те же ноты тихо повторяются двумя октавами выше
export function buildSpace(ac, phone) {
  const out = ac.createGain(), hum = ac.createGain(), lp = ac.createBiquadFilter(); hum.gain.value = .5; lp.type = 'lowpass'; lp.frequency.value = 420; lp.connect(hum).connect(out);
  const voice = (f, i, v, to) => { const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = f; g.gain.value = v * .11 / (i + 1); l.frequency.value = .05 + i * .03; lg.gain.value = v * .05 / (i + 1); l.connect(lg).connect(g.gain); o.connect(g).connect(to); o.start(); l.start(); };
  HUM.forEach((f, i) => { voice(f, i, 1, lp); if (phone) voice(f * 4, i, .55, hum); });
  const tone = (a, b, t, len, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(a, t); if (b !== a) o.frequency.exponentialRampToValueAtTime(b, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.4, len * .02)); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + .1); };
  const chime = (n, t) => [1, 2.01, 3].forEach((m, i) => tone(n * m, n * m, t, 2.6, .05 / (i + 1)));
  const fall = t => [1, 1.5, 2.01].forEach((m, i) => tone(494 * m, 82 * m, t + i * .12, 5.6, .06 / (i + 1))); // отпущенное уходит за горизонт
  const flight = t => {
    const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0), f = ac.createBiquadFilter(), g = ac.createGain(), o = ac.createOscillator(), og = ac.createGain();
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; n.buffer = b; n.loop = true; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(140, t); f.frequency.exponentialRampToValueAtTime(2600, t + 3.4); f.frequency.exponentialRampToValueAtTime(300, t + 7.4);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.32, t + 2.4); g.gain.setValueAtTime(.32, t + 5); g.gain.exponentialRampToValueAtTime(.0001, t + 7.6); n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 7.7);
    o.frequency.setValueAtTime(38, t); o.frequency.exponentialRampToValueAtTime(120, t + 3.2); o.frequency.exponentialRampToValueAtTime(34, t + 7.4); og.gain.setValueAtTime(.0001, t); og.gain.exponentialRampToValueAtTime(.35, t + 2.6); og.gain.exponentialRampToValueAtTime(.0001, t + 7.6); o.connect(og).connect(out); o.start(t); o.stop(t + 7.7);
  };
  return { out, chime, fall, flight };
}

export function createSound(button, labels) {
  let ac = null, space = null, on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* хранилище закрыто: звук просто включён */ }
  const show = () => { button.setAttribute('aria-pressed', on); button.setAttribute('aria-label', on ? labels.off : labels.on); button.title = on ? labels.off : labels.on; };
  const live = () => !!ac && ac.state === 'running';
  const level = (v, s) => { if (space) space.out.gain.setTargetAtTime(v, ac.currentTime, s); };
  // iPhone: иначе переключатель «без звука» глушит звук страницы целиком; когда звук выключен, телефон снова живёт по своим правилам
  const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* старый браузер */ } };
  let rest = 0;
  const play = () => { if (!on || !live()) return; if (!space) { space = buildSpace(ac, matchMedia('(pointer:coarse)').matches); space.out.gain.value = 0; space.out.connect(ac.destination); } level(1, .8); };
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
    chime(i) { if (on && live() && space) space.chime(330 * 2 ** ([0, 7, 3, 5, 10, 12, 8, 15, 14][Math.max(0, i)] / 12), ac.currentTime); },
    flight() { if (on && live() && space) space.flight(ac.currentTime); },
    fall() { if (on && live() && space) space.fall(ac.currentTime); },
    fade() { level(0, .55); }, back() { if (on) start(); },
    get state() { return { on, ctx: ac ? ac.state : null }; },
  };
}

/** The browser's own voice (no service, no cost). Silent when the browser has no voice of the language. */
export function speak(text: string, lang: string): void {
  const synth = typeof window === "undefined" ? undefined : window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
  try {
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
    if (synth.getVoices().length && !voice) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === "ru" ? "ru-RU" : "en-US";
    if (voice) u.voice = voice;
    synth.cancel();
    synth.speak(u);
  } catch {
    // no voice: the text stays on the screen
  }
}
export function hush(): void {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    // nothing is being said
  }
}

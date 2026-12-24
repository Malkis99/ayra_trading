/** A soft bell made by the browser itself; silent when the page was never pressed (browsers ask for that). */
let ctx: AudioContext | null = null;
export function chime(): void {
  try {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    ctx ??= new Audio();
    if (ctx.state === "suspended") void ctx.resume();
    [880, 1174.7, 1568].forEach((hz, i) => {
      const at = ctx!.currentTime + i * 0.16, tone = ctx!.createOscillator(), loud = ctx!.createGain();
      tone.frequency.value = hz;
      loud.gain.setValueAtTime(0, at);
      loud.gain.linearRampToValueAtTime(0.16, at + 0.02);
      loud.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
      tone.connect(loud).connect(ctx!.destination);
      tone.start(at);
      tone.stop(at + 0.75);
    });
  } catch {
    // no sound: the card stays on the screen
  }
}

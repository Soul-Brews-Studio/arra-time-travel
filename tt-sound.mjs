// tt-sound.mjs: the Web Audio layer, as thin as it can be: it plays the chords tt-sound-map.mjs describes. No files, no
// dependency. The AudioContext is made on the first play after a user gesture (the toggle, Play, a key step) and resumed;
// every note goes through a master gain (at most 0.2) and a compressor. stop() fades whatever is sounding out in 30 ms.
import { ATTACK_MS, MASTER_GAIN, NOTE_MS, RELEASE_MS } from './tt-sound-map.mjs';

export function createSound() {
  let ctx = null, master = null;
  const live = new Set();   // { osc, gain } of every note that has not ended

  function ensure() {
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return false;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = MASTER_GAIN;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume?.();
    return true;
  }
  function note(wave, freq, gain, ms) {
    const t0 = ctx.currentTime, a = ATTACK_MS / 1000, end = t0 + ms / 1000;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = wave; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + a);
    g.gain.setValueAtTime(gain, Math.max(t0 + a, end - RELEASE_MS / 1000));
    g.gain.linearRampToValueAtTime(0, end);
    osc.connect(g); g.connect(master);
    const n = { osc, g };
    live.add(n);
    osc.onended = () => { live.delete(n); g.disconnect(); };
    osc.start(t0); osc.stop(end + 0.02);
  }

  return {
    /** Make and resume the context (call it from a click or a key press). False when the browser has no Web Audio. */
    enable: ensure,
    /** Play a chord: { voices: [{ wave, freq, gain }], ping: { freq, ms, gain } | null } from chordFor(). */
    play(chord) {
      if (!chord?.voices?.length || globalThis.document?.hidden || !ensure()) return;
      for (const v of chord.voices) note(v.wave, v.freq, v.gain, NOTE_MS);
      if (chord.ping) note('sine', chord.ping.freq, chord.ping.gain, chord.ping.ms);
    },
    /** Silence everything now (a 30 ms fade, so no click). */
    stop() {
      if (!ctx) return;
      const t = ctx.currentTime;
      for (const { osc, g } of live) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.03); osc.stop(t + 0.05); }
    },
    /** The tab was hidden or shown: stop, and let the context sleep. */
    hidden(isHidden) { this.stop(); if (ctx) (isHidden ? ctx.suspend?.() : ctx.resume?.()); },
    dispose() { this.stop(); live.clear(); ctx?.close?.(); ctx = null; master = null; },
    get live() { return live.size; },
  };
}

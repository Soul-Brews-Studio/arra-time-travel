// tt-sound-map.mjs: what a day sounds like. Pure functions, no Web Audio: tt-sound.mjs plays what these return.
// A day is a short chord. Its pitch comes from how many documents arrived (log scale over all days, mapped onto the
// C major pentatonic, C3 to C6, so any sequence of days is musical and busier days sound higher); one voice per type present,
// each with its own timbre and a gain by that type's share of the day. An empty day is silence, and silence is information.
import { UNDATED } from './tt-core.mjs';

const midi = (n) => 440 * 2 ** ((n - 69) / 12);
/** C major pentatonic over three octaves, C3 (130.8 Hz) to C6 (1046.5 Hz): C D E G A, three times, and the top C. */
export const SCALE = [...[48, 60, 72].flatMap((c) => [0, 2, 4, 7, 9].map((d) => c + d)), 84].map(midi);

export const MASTER_GAIN = 0.18;        // at most 0.2; the voices and the ping share it (their gains add up to 1 at most)
export const VOICE_BUDGET = 0.85;       // the voices' share of the master; the ping has the rest
export const NOTE_MS = 420;             // 300 to 450 ms: ends before the next 600 ms step of Play
export const ATTACK_MS = 10, RELEASE_MS = 250;   // no clicks: the note ramps in and out
export const PING = { freq: SCALE.at(-1), ms: 80, gain: 1 - VOICE_BUDGET };   // a soft C6 on a day that holds a search hit

/** Waveform and relative level per type; the square and the sawtooth are bright, so they sit low. 'other' is a sine an octave lower. */
export const TIMBRE = {
  learning: { wave: 'sine', level: 1, octave: 1 },
  retro: { wave: 'triangle', level: 1, octave: 1 },
  principle: { wave: 'square', level: 0.3, octave: 1 },
  pattern: { wave: 'sawtooth', level: 0.25, octave: 1 },
  other: { wave: 'sine', level: 1, octave: 0.5 },
};

/** Frequency on SCALE for a day of `count` documents among days of `min`..`max`: log scale, lowest at the quietest, highest at
 *  the busiest, never decreasing with count. A range of one value sits in the middle of the scale. */
export function noteFor(count, min, max) {
  return SCALE[noteIndex(count, min, max)];
}
export function noteIndex(count, min, max) {
  const top = SCALE.length - 1, lo = Math.max(1, min), hi = Math.max(1, max);
  if (!(hi > lo)) return Math.round(top / 2);
  const c = Number.isNaN(Number(count)) ? lo : Number(count);   // not a number: the quietest note
  const t = (Math.log(Math.max(1, Math.min(hi, c))) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
  return Math.round(Math.min(1, Math.max(0, t)) * top);
}

/** { min, max } of the day totals: the range the pitch is spread over. */
export function rangeOf(days) {
  let min = Infinity, max = 0;
  for (const d of days) if (d.total > 0) { min = Math.min(min, d.total); max = Math.max(max, d.total); }
  return Number.isFinite(min) ? { min, max } : { min: 1, max: 1 };
}

/** [{ type, wave, freq, gain }] for a day ({ total, types }): one voice per type present, the biggest share first and on the
 *  root; each next voice two scale steps higher (back down an octave past the top), so the chord is always in the scale.
 *  Gains are the type's share of the day times its level, and add up to at most VOICE_BUDGET. An empty day: none. */
export function voicesFor(day, range) {
  const total = Object.values(day?.types ?? {}).reduce((a, n) => a + (n > 0 ? n : 0), 0);
  if (!(total > 0)) return [];
  const root = noteIndex(day.total > 0 ? day.total : total, range?.min ?? 1, range?.max ?? 1), top = SCALE.length - 1;
  return Object.entries(day.types).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([type, n], k) => {
    const t = TIMBRE[type] ?? TIMBRE.other;
    let i = root + 2 * k;
    while (i > top) i -= 5;   // five scale steps are an octave
    return { type, wave: t.wave, freq: SCALE[i] * t.octave, gain: (n / total) * t.level * VOICE_BUDGET };
  });
}

/** What to play for a day: { voices, ping }. The undated list and a day with no documents play nothing; a day that holds a
 *  search hit adds the ping. `row` is that day's { total, types } from /days (undefined when there is none). */
export function chordFor(dayName, row, range, hasHit = false) {
  const voices = dayName === UNDATED || !row ? [] : voicesFor(row, range);
  return { voices, ping: voices.length && hasHit ? PING : null };
}

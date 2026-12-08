// The Web Audio layer against a fake AudioContext: it is made lazily, resumed, wired through a compressor, quiet, and stops.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { MASTER_GAIN, NOTE_MS, chordFor } from '../tt-sound-map.mjs';
import { createSound } from '../tt-sound.mjs';

let made: FakeCtx[] = [];
class Param { value = 0; calls: Array<[string, number, number?]> = []; setValueAtTime(v: number, t: number) { this.calls.push(['set', v, t]); } linearRampToValueAtTime(v: number, t: number) { this.calls.push(['ramp', v, t]); } cancelScheduledValues() { this.calls.push(['cancel', 0]); } }
class Node { to: Node[] = []; connect(n: Node) { this.to.push(n); return n; } disconnect() {} }
class Gain extends Node { gain = new Param(); }
class Osc extends Node { type = ''; frequency = { value: 0 }; started: number | null = null; stopped: number | null = null; onended: (() => void) | null = null; start(t: number) { this.started = t; } stop(t: number) { this.stopped = t; } }
class Comp extends Node {}
class FakeCtx {
  state = 'suspended'; currentTime = 10; destination = new Node(); gains: Gain[] = []; oscs: Osc[] = []; comps: Comp[] = []; resumed = 0; suspended = 0; closed = false;
  constructor() { made.push(this); }
  createGain() { const g = new Gain(); this.gains.push(g); return g; }
  createOscillator() { const o = new Osc(); this.oscs.push(o); return o; }
  createDynamicsCompressor() { const c = new Comp(); this.comps.push(c); return c; }
  resume() { this.resumed++; this.state = 'running'; } suspend() { this.suspended++; } close() { this.closed = true; }
}
const chord = chordFor('2026-03-01', { total: 100, types: { learning: 60, retro: 30, principle: 10 } }, { min: 1, max: 6356 }, true);

beforeEach(() => { made = []; (globalThis as any).AudioContext = FakeCtx; });
afterEach(() => { delete (globalThis as any).AudioContext; });

describe('createSound', () => {
  test('makes no AudioContext until it is used, then one only, and resumes it (a user gesture has happened)', () => {
    const s = createSound();
    expect(made.length).toBe(0);
    expect(s.enable()).toBe(true);
    s.play(chord); s.play(chord);
    expect(made.length).toBe(1);
    expect(made[0].resumed).toBeGreaterThanOrEqual(1);
  });
  test('the master bus: master gain <= 0.2 into a DynamicsCompressor into the speakers', () => {
    createSound().enable();
    const c = made[0], master = c.gains[0], comp = c.comps[0];
    expect(master.gain.value).toBe(MASTER_GAIN);
    expect(master.gain.value).toBeLessThanOrEqual(0.2);
    expect(master.to).toContain(comp);
    expect(comp.to).toContain(c.destination);
  });
  test('a chord is one oscillator per voice (and the ping), each with its wave and pitch, ramped in and out, all ending within the note', () => {
    const s = createSound(); s.play(chord);
    const c = made[0];
    expect(c.oscs.map((o) => o.type)).toEqual(['sine', 'triangle', 'square', 'sine']);   // three voices and the ping
    expect(c.oscs.map((o) => Math.round(o.frequency.value))).toEqual([...chord.voices.map((v) => Math.round(v.freq)), Math.round(chord.ping!.freq)]);
    const voiceGains = c.gains.slice(1);
    for (const g of voiceGains) {
      const [first, attack, , release] = g.gain.calls;
      expect(first).toEqual(['set', 0, 10]);                       // starts silent: no click
      expect(attack[1]).toBeGreaterThan(0); expect(attack[2]).toBeCloseTo(10.01, 6);
      expect(release[1]).toBe(0);                                   // ends silent
    }
    for (const o of c.oscs.slice(0, 3)) expect(o.stopped! - o.started!).toBeLessThan(NOTE_MS / 1000 + 0.05);
    expect(c.oscs[3].stopped! - c.oscs[3].started!).toBeLessThan(0.11);   // the ping is 80 ms
    expect(s.live).toBe(4);
    c.oscs.forEach((o) => o.onended?.());
    expect(s.live).toBe(0);
  });
  test('the sum of the voices\' peak gains times the master stays under 0.2', () => {
    createSound().play(chord);
    const peak = made[0].gains.slice(1).reduce((a, g) => a + (g.gain.calls[1][1] as number), 0);
    expect(peak * MASTER_GAIN).toBeLessThanOrEqual(0.2);
  });
  test('silence plays nothing and makes no context: an empty chord, the undated list, a hidden tab', () => {
    const s = createSound();
    s.play({ voices: [], ping: null }); s.play(chordFor('undated', { total: 5, types: { learning: 5 } }, { min: 1, max: 5 }, true)); s.play(undefined as any);
    expect(made.length).toBe(0);
    (globalThis as any).document = { hidden: true };
    try { s.play(chord); expect(made.length).toBe(0); } finally { delete (globalThis as any).document; }
  });
  test('stop() fades every sounding note to zero in 30 ms and ends its oscillator', () => {
    const s = createSound(); s.play(chord); s.stop();
    for (const g of made[0].gains.slice(1)) { const last = g.gain.calls.at(-1)!; expect([last[0], last[1]]).toEqual(['ramp', 0]); expect(last[2]).toBeCloseTo(10.03, 6); }
    for (const o of made[0].oscs) expect(o.stopped).toBeCloseTo(10.05, 6);
  });
  test('a hidden tab stops and suspends; a visible one resumes; dispose stops and closes; stop before any play is harmless', () => {
    const s = createSound();
    s.stop(); s.hidden(true); s.dispose();   // no context yet
    expect(made.length).toBe(0);
    s.play(chord);
    s.hidden(true);
    expect(made[0].suspended).toBe(1);
    expect(made[0].oscs.every((o) => o.stopped !== null && o.stopped! < 10.1)).toBe(true);
    const before = made[0].resumed;
    s.hidden(false);
    expect(made[0].resumed).toBe(before + 1);
    s.dispose();
    expect(made[0].closed).toBe(true);
  });
  test('a browser without Web Audio: enable() says no and nothing throws', () => {
    delete (globalThis as any).AudioContext;
    const s = createSound();
    expect(s.enable()).toBe(false);
    expect(() => { s.play(chord); s.stop(); s.dispose(); }).not.toThrow();
  });
});

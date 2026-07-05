/* audio.js — synthesized sound effects, no external assets. */
"use strict";

const SFX = {
  enabled: true,
  ctx: null,

  ac() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { this.enabled = false; }
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  },

  noiseBuffer(ac, dur) {
    const buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  },

  play(kind) {
    if (!this.enabled) return;
    const ac = this.ac();
    if (!ac) return;
    const t = ac.currentTime;
    const out = ac.createGain();
    out.connect(ac.destination);

    if (kind === "click") {
      const o = ac.createOscillator();
      o.type = "square"; o.frequency.value = 880;
      out.gain.setValueAtTime(0.05, t);
      out.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      o.connect(out); o.start(t); o.stop(t + 0.07);
    } else if (kind === "shot") {
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuffer(ac, 0.15);
      const f = ac.createBiquadFilter();
      f.type = "bandpass"; f.frequency.value = 1600; f.Q.value = 0.8;
      out.gain.setValueAtTime(0.14, t);
      out.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(f); f.connect(out); src.start(t);
    } else if (kind === "boom") {
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuffer(ac, 0.7);
      const f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(900, t);
      f.frequency.exponentialRampToValueAtTime(80, t + 0.6);
      out.gain.setValueAtTime(0.25, t);
      out.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      src.connect(f); f.connect(out); src.start(t);
      const o = ac.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.5);
      const g2 = ac.createGain();
      g2.gain.setValueAtTime(0.18, t);
      g2.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g2); g2.connect(ac.destination);
      o.start(t); o.stop(t + 0.55);
    } else if (kind === "turn") {
      [523, 659, 784].forEach((fq, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = "sine"; o.frequency.value = fq;
        g.gain.setValueAtTime(0.001, t + i * 0.09);
        g.gain.linearRampToValueAtTime(0.06, t + i * 0.09 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.25);
        o.connect(g); g.connect(ac.destination);
        o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.3);
      });
    } else if (kind === "alert") {
      const o = ac.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(440, t);
      o.frequency.setValueAtTime(330, t + 0.12);
      out.gain.setValueAtTime(0.06, t);
      out.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(out); o.start(t); o.stop(t + 0.32);
    } else if (kind === "victory") {
      [392, 523, 659, 784].forEach((fq, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = "triangle"; o.frequency.value = fq;
        g.gain.setValueAtTime(0.001, t + i * 0.14);
        g.gain.linearRampToValueAtTime(0.09, t + i * 0.14 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.14 + 0.5);
        o.connect(g); g.connect(ac.destination);
        o.start(t + i * 0.14); o.stop(t + i * 0.14 + 0.55);
      });
    }
  },
};

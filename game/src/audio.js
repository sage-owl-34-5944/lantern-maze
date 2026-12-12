// Lantern Maze — tiny WebAudio sound effects.
//
// Every sound is a synthesized oscillator tone, so the game ships no
// audio files at all. The audio context is created lazily on the first
// player gesture (browsers forbid sound before one), and every call is
// guarded so a headless run without audio simply stays silent.

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  /** Create (or resume) the context. Call from a user gesture. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  /** One short tone: frequency, seconds, wave shape and loudness. */
  tone(freq, seconds, type = 'sine', volume = 0.12, when = 0) {
    if (this.muted || !this.ctx) return;
    try {
      const t0 = this.ctx.currentTime + when;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.05);
    } catch {
      // Sound is garnish; a failure here must never break the game.
    }
  }

  /** A soft footstep tick. */
  step() {
    this.tone(190, 0.07, 'triangle', 0.05);
  }

  /** A wall bump: a dull low thud. */
  bump() {
    this.tone(90, 0.09, 'square', 0.05);
  }

  /** A coin chime: two rising notes. */
  coin() {
    this.tone(880, 0.1, 'sine', 0.1);
    this.tone(1318, 0.16, 'sine', 0.1, 0.07);
  }

  /** Finding the key: a little three-note arpeggio. */
  key() {
    this.tone(523, 0.12, 'triangle', 0.11);
    this.tone(659, 0.12, 'triangle', 0.11, 0.09);
    this.tone(784, 0.22, 'triangle', 0.11, 0.18);
  }

  /** A trap snap: a harsh falling buzz. */
  trap() {
    this.tone(220, 0.25, 'sawtooth', 0.09);
    this.tone(110, 0.3, 'sawtooth', 0.08, 0.05);
  }

  /** The exit portal opening: a warm rising chord. */
  portal() {
    this.tone(392, 0.25, 'sine', 0.1);
    this.tone(523, 0.25, 'sine', 0.1, 0.08);
    this.tone(659, 0.4, 'sine', 0.1, 0.16);
  }

  /** Clearing a level: a bright four-note climb. */
  clear() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.1, i * 0.09));
  }

  /** Winning the whole run: a longer fanfare. */
  win() {
    [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.11, i * 0.13));
  }

  /** A button click. */
  click() {
    this.tone(660, 0.06, 'sine', 0.08);
  }
}

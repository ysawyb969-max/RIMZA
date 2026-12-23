export class AudioEngine {
  constructor(settings = {}) {
    this.context = null;
    this.master = null;
    this.muted = settings.soundEnabled === false;
    this.volume = typeof settings.volume === 'number' ? settings.volume : 0.6;
  }

  async unlock() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.connect(this.context.destination);
      this.applyVolume();
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }

  applyVolume() {
    if (!this.master || !this.context) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.context.currentTime, 0.02);
  }

  setEnabled(enabled) {
    this.muted = !enabled;
    this.applyVolume();
  }

  setVolume(volume) {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyVolume();
  }

  tone(frequency, delay, duration, type = 'sine', gain = 0.08, endFrequency = null) {
    if (!this.context || !this.master || this.muted) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
  }

  noise(delay, duration, gain = 0.05, frequency = 1400) {
    if (!this.context || !this.master || this.muted) return;
    const start = this.context.currentTime + delay;
    const length = Math.max(1, Math.floor(this.context.sampleRate * duration));
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const envelope = this.context.createGain();
    source.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 0.7;
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(this.master);
    source.start(start);
  }

  play(name) {
    if (!this.context || this.muted) return;
    switch (name) {
      case 'deal':
        this.noise(0, 0.09, 0.055, 1800);
        this.tone(170, 0, 0.07, 'triangle', 0.035, 120);
        break;
      case 'throw':
        this.noise(0, 0.13, 0.045, 1100);
        this.tone(260, 0, 0.11, 'sine', 0.025, 180);
        break;
      case 'capture':
        this.noise(0, 0.07, 0.07, 2200);
        this.tone(440, 0.03, 0.12, 'triangle', 0.06);
        this.tone(660, 0.10, 0.16, 'triangle', 0.05);
        break;
      case 'basira':
        this.tone(523, 0, 0.16, 'sine', 0.07);
        this.tone(659, 0.10, 0.18, 'sine', 0.07);
        this.tone(784, 0.20, 0.24, 'sine', 0.08);
        break;
      case 'alert':
        this.tone(190, 0, 0.13, 'square', 0.045);
        this.tone(150, 0.16, 0.18, 'square', 0.045);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((frequency, index) => this.tone(frequency, index * 0.13, 0.28, 'triangle', 0.075));
        break;
      case 'lose':
        [330, 277, 220].forEach((frequency, index) => this.tone(frequency, index * 0.16, 0.30, 'sine', 0.065));
        break;
      default:
        this.tone(620, 0, 0.045, 'sine', 0.025);
    }
  }
}

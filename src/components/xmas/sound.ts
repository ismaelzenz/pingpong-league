'use client'

// Christmas sound effects for the TV (ticks, beeps, chimes), made in the browser with the Web
// Audio API. There's no background music any more: the recordings were removed to keep the repo
// small.
//
// Browsers only allow sound after a click on the page, so nothing plays until `unlock()` is called
// from a click handler.

const SFX_VOLUME = 0.6

/** [MIDI note, length in seconds]. 60 = middle C. */
type Note = [number, number]

const C5 = 72, E5 = 76, G4 = 67, G5 = 79
const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

class XmasSound {
  private ctx: AudioContext | null = null
  private sfxBus: GainNode | null = null
  private noise: AudioBuffer | null = null

  /** Call from a click handler. Safe to call again. */
  async unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new Ctx()
      this.sfxBus = this.ctx.createGain()
      this.sfxBus.gain.value = SFX_VOLUME
      this.sfxBus.connect(this.ctx.destination)
      const len = this.ctx.sampleRate
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state !== 'running') await this.ctx.resume()
  }

  // ── Sound effects ──────────────────────────────────────────────────────────

  private get now() { return this.ctx!.currentTime }

  private tone(type: OscillatorType, hz: number, at: number, dur: number, vol: number, release = 0.08) {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(hz, at)
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(vol, at + 0.01)
    g.gain.setTargetAtTime(vol * 0.6, at + 0.02, dur / 3)
    g.gain.setTargetAtTime(0, at + Math.max(0.03, dur - release), release / 3)
    osc.connect(g).connect(this.sfxBus!)
    osc.start(at)
    osc.stop(at + dur + release)
    return osc
  }

  /** A sleigh-bell shake: a short burst of high-passed noise. */
  private bell(at: number, vol: number) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 7000
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol * 0.5, at)
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.12)
    src.connect(hp).connect(g).connect(this.sfxBus!)
    src.start(at, Math.random() * 0.5)
    src.stop(at + 0.15)
  }

  /** Clock tick while a question is open; `urgent` for the last 5 seconds. */
  tick(urgent = false) {
    if (!this.ctx) return
    this.tone(urgent ? 'square' : 'sine', urgent ? 1320 : 990, this.now, 0.05, urgent ? 0.25 : 0.3, 0.03)
  }

  /** The countdown before a question (or before an automatic reveal). */
  countBeep() {
    if (!this.ctx) return
    this.tone('triangle', 660, this.now, 0.16, 0.5)
  }

  /** The question appears. */
  go() {
    if (!this.ctx) return
    this.tone('triangle', 1320, this.now, 0.35, 0.5)
    this.tone('sine', 660, this.now, 0.35, 0.3)
  }

  timeUp() {
    if (!this.ctx) return
    const osc = this.tone('sawtooth', 220, this.now, 0.5, 0.22)
    osc.frequency.exponentialRampToValueAtTime(110, this.now + 0.5)
  }

  /** Memory tray: the tray disappears and the phones' turn starts. */
  whoosh() {
    if (!this.ctx) return
    const osc = this.tone('sine', 1200, this.now, 0.4, 0.3)
    osc.frequency.exponentialRampToValueAtTime(200, this.now + 0.4)
  }

  /** The answer is shown. */
  reveal() {
    if (!this.ctx) return
    ;[C5, C5 + 4, C5 + 7, C5 + 12].forEach((m, i) => {
      this.tone('triangle', freq(m), this.now + i * 0.08, 0.5 - i * 0.05, 0.4)
    })
    this.bell(this.now + 0.3, 0.8)
  }

  /** A team is frozen (penalty): a falling, icy shimmer. */
  freeze() {
    if (!this.ctx) return
    ;[C5 + 19, C5 + 16, C5 + 12, C5 + 7, C5 + 4].forEach((m, i) => {
      this.tone('sine', freq(m), this.now + i * 0.07, 0.4, 0.3)
      this.bell(this.now + i * 0.07, 0.4)
    })
  }

  /** Someone joined in the lobby. */
  pop() {
    if (!this.ctx) return
    const osc = this.tone('sine', 500, this.now, 0.12, 0.35, 0.05)
    osc.frequency.exponentialRampToValueAtTime(1000, this.now + 0.1)
  }

  /** The winners screen. */
  fanfare() {
    if (!this.ctx) return
    const notes: Note[] = [[G4, 0.18], [C5, 0.18], [E5, 0.18], [G5, 0.5], [E5, 0.18], [G5, 1.2]]
    let t = this.now
    for (const [m, d] of notes) {
      this.tone('square', freq(m), t, d, 0.18)
      this.tone('triangle', freq(m - 12), t, d, 0.3)
      t += d
    }
  }
}

/** One engine for the page. */
export const xmasSound = typeof window === 'undefined' ? null : new XmasSound()

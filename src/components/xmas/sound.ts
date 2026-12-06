'use client'

// Christmas music and sound effects for the TV.
//  - Music: real recordings in public/xmas/music/, played as a shuffled playlist that pauses and
//    resumes where it left off. All by Kevin MacLeod (incompetech.com), CC BY 4.0: the credit is
//    on the TV lobby and in public/xmas/music/CREDITS.txt.
//  - Sound effects (ticks, beeps, chimes): made in the browser with the Web Audio API.
//
// Browsers only allow sound after a click on the page, so nothing plays until `unlock()` is called
// from a click handler.

const TRACKS = [
  'jingle-bells',
  'we-wish-you',
  'deck-the-halls',
  'up-on-a-housetop',
  'holiday-weasel',
  'sugar-plum-fairy',
  'christmas-rap',
] as const

export type Track = (typeof TRACKS)[number]

const MUSIC_VOLUME = 0.6
const SFX_VOLUME = 0.6
const FADE_MS = 700

/** [MIDI note, length in seconds]. 60 = middle C. */
type Note = [number, number]

const C5 = 72, E5 = 76, G4 = 67, G5 = 79
const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

function shuffled<T>(items: readonly T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

class XmasSound {
  private ctx: AudioContext | null = null
  private sfxBus: GainNode | null = null
  private noise: AudioBuffer | null = null

  // ── Music ──
  private audio: HTMLAudioElement | null = null
  /** Jingle Bells first, then the rest in a random order; reshuffled each time round. */
  private queue: Track[] = ['jingle-bells', ...shuffled(TRACKS.filter(t => t !== 'jingle-bells'))]
  private pos = 0
  private wanted = false
  private fade: ReturnType<typeof setInterval> | null = null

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
    if (!this.audio) {
      this.audio = new Audio()
      this.audio.preload = 'auto'
      this.audio.volume = 0
      this.audio.addEventListener('ended', () => this.next())
      // A file that won't load shouldn't stop the music: skip it.
      this.audio.addEventListener('error', () => { if (this.wanted) setTimeout(() => this.next(), 500) })
      this.load()
      // Starting playback inside the click is what tells the browser sound is allowed.
      this.audio.play().then(() => { if (!this.wanted) this.audio?.pause() }).catch(() => {})
    }
  }

  /** Music on (resumes where it paused, fading in) or off (fades out and pauses). */
  music(on: boolean) {
    if (on === this.wanted || !this.audio) return
    this.wanted = on
    const audio = this.audio
    if (on) void audio.play().catch(() => {})
    this.fadeTo(on ? MUSIC_VOLUME : 0, () => { if (!this.wanted) audio.pause() })
  }

  /** Jump to a track (it starts from the beginning if the music is on). */
  playTrack(track: Track) {
    if (!this.audio) return
    const i = this.queue.indexOf(track)
    this.pos = i >= 0 ? i : 0
    this.load()
    if (this.wanted) void this.audio.play().catch(() => {})
  }

  private next() {
    this.pos++
    if (this.pos >= this.queue.length) {
      this.queue = shuffled(TRACKS)
      this.pos = 0
    }
    this.load()
    if (this.wanted) void this.audio!.play().catch(() => {})
  }

  private load() {
    this.audio!.src = `/xmas/music/${this.queue[this.pos]}.mp3`
  }

  private fadeTo(target: number, done?: () => void) {
    if (this.fade) clearInterval(this.fade)
    const audio = this.audio!
    const from = audio.volume
    const start = performance.now()
    this.fade = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / FADE_MS)
      audio.volume = from + (target - from) * t
      if (t >= 1) {
        clearInterval(this.fade!)
        this.fade = null
        done?.()
      }
    }, 30)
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

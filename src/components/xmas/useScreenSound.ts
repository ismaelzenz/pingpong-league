'use client'

import { useEffect, useRef } from 'react'
import { xmasSound } from './sound'
import { GAME_INFO } from '@/lib/xmas/gameInfo'
import { countdownStep, freezeLeft, timerElapsed } from '@/lib/xmas/types'
import type { XmasState } from '@/lib/xmas/types'

/**
 * Plays sound effects on the TV to match what's on screen: 3-2-1 beeps, a clock tick each second
 * (sharper in the last 5), a buzzer at time's up, a chime when an answer is revealed, and a
 * fanfare on the final screen.
 */
export function useScreenSound(state: XmasState | null, clockOffset: number, on: boolean) {
  const latest = useRef({ state, clockOffset })
  useEffect(() => { latest.current = { state, clockOffset } })

  useEffect(() => {
    const sound = xmasSound
    if (!on || !sound) return
    // What has already been played, so each beep or chime sounds once.
    const last = { second: '', stage: '', phase: '', players: -1, timer: '', freeze: '' }

    const step = () => {
      const { state: s, clockOffset: offset } = latest.current
      if (!s) return
      const quiz = s.phase === 'game' ? s.quiz : null

      // ── Final screen: a fanfare ──
      if (s.phase !== last.phase && s.phase === 'final') sound.fanfare()

      // ── Lobby: a pop for each new player ──
      if (s.phase === 'lobby' && last.players >= 0 && s.players.length > last.players) sound.pop()
      last.players = s.players.length
      last.phase = s.phase

      // ── Physical-game countdown: 3-2-1, go, ticks in the last 10 seconds, buzzer ──
      const timedGame = s.phase === 'game' ? s.games.find(g => g.id === s.currentGameId) : undefined
      const timerSeconds = timedGame ? GAME_INFO[timedGame.slug]?.timer?.seconds : undefined
      if (timerSeconds && s.timer?.startedAt) {
        const serverNow = Date.now() + offset
        const elapsed = timerElapsed(s.timer, serverNow)!
        const left = Math.ceil((timerSeconds * 1000 - elapsed) / 1000)
        // Resuming moves startedAt, so the run is the team plus where its clock stands.
        const run = `${s.timer.teamId ?? 'all'}`
        // A new freeze (or an extra 7 s on one): the icy sound, once per press.
        const freezeKey = s.timer.freezeUntil ? `${s.timer.teamId}:${s.timer.freezeUntil}` : ''
        if (freezeKey && freezeKey !== last.freeze && freezeLeft(s.timer, serverNow) > 0) sound.freeze()
        last.freeze = freezeKey
        const key = s.timer.pausedAt ? `${run}:paused:${s.timer.pausedAt}`
          : elapsed < 0 ? `${run}:ready:${countdownStep(-elapsed)}`
          : left > 10 ? `${run}:running`
          : left > 0 ? `${run}:left:${left}`
          : `${run}:done`
        if (key !== last.timer) {
          // Opening the TV page mid-turn sets the baseline without a sound.
          if (last.timer !== '' || elapsed < 400) {
            if (s.timer.pausedAt) { /* silent while paused */ }
            else if (elapsed < 0) { if (countdownStep(-elapsed) !== 'lead') sound.countBeep() }
            else if (elapsed < 400) sound.go()
            else if (left <= 0) { if (elapsed - timerSeconds * 1000 < 1500) sound.timeUp() }
            else if (left <= 10) sound.tick(left <= 5)
          }
          last.timer = key
        }
      } else {
        last.timer = ''
        last.freeze = ''
      }

      // ── Quiz ──
      if (!quiz?.question) {
        last.stage = quiz ? `${quiz.gameId}:${quiz.stage}` : ''
        return
      }
      const qid = quiz.question.id
      const stageKey = `${qid}:${quiz.stage}`
      if (stageKey !== last.stage) {
        // Only on a change seen live, not when the TV page is opened mid-reveal.
        if (quiz.stage === 'reveal' && last.stage === `${qid}:question`) sound.reveal()
        last.stage = stageKey
      }
      if (quiz.stage !== 'question' || quiz.startedAt === null) return

      const now = Date.now() + offset
      const elapsed = now - quiz.startedAt
      let key: string
      let play: () => void
      if (quiz.revealAt !== null) {
        // Everyone answered: the countdown to the automatic reveal (a beep per number, not the lead-in).
        const step = countdownStep(quiz.revealAt - now)
        if (step === null) return
        key = `${qid}:auto:${step}`
        play = () => { if (step !== 'lead') sound.countBeep() }
      } else if (elapsed < 0) {
        const step = countdownStep(-elapsed)
        key = `${qid}:ready:${step}`
        play = () => { if (step !== 'lead') sound.countBeep() }
      } else {
        const total = quiz.seconds * 1000
        const study = (quiz.studySeconds ?? 0) * 1000
        const left = Math.ceil((total - elapsed) / 1000)
        const inStudy = elapsed < study
        const phaseLeft = inStudy ? Math.ceil((study - elapsed) / 1000) : left
        key = `${qid}:${inStudy ? 'study' : 'open'}:${phaseLeft}`
        if (elapsed < 400) play = () => sound.go()
        else if (study > 0 && !inStudy && elapsed - study < 400) play = () => sound.whoosh()
        else if (left <= 0) {
          key = `${qid}:timeup`
          // Not if the TV only just opened long after time ran out.
          play = () => { if (elapsed - total < 1500) sound.timeUp() }
        } else play = () => sound.tick(phaseLeft <= 5)
      }
      if (key !== last.second) {
        // The first look at a question (page just opened) sets the baseline without a sound.
        if (last.second !== '' || elapsed < 400) play()
        last.second = key
      }
    }

    step()
    const id = setInterval(step, 100)
    return () => clearInterval(id)
  }, [on])
}

import { describe, expect, it } from 'vitest'
import { TOTAL_TURNS, turnOf } from './data/calendar'
import { CAMP_FEE, CAMP_TURN, campNote, createGame, doStage, endEvents, quietWeek, resolveStory, runWeek, sanitizeSave } from './engine'
import { STORIES } from './events'
import type { GameState } from './types'

const start = (seed: number, background = 'fresh') => createGame({ name: '山田太郎', callName: 'ヤマダ', background, origin: 'tokyo', role: 'boke', style: 'manzai', hairColor: '#333', outfit: 'parka', seed })

// 出来事を先頭の選択肢で片づける。only：その出来事が来たら止める
function drain(s: GameState, stopAt?: string): GameState {
  let guard = 0
  while (s.pending.length && guard++ < 50) {
    const ev = s.pending[0]
    if (ev.type === 'stage') s = doStage(s)
    else {
      if (ev.key === stopAt) return s
      const view = STORIES[ev.key].view(s, ev.params ?? {})
      s = resolveStory(s, 0, view.input ? 'テストコンビ' : undefined)
    }
  }
  return s
}

describe('2周目の直し', () => {
  it('同期の人数は増えない。門出の予選のあとは動かない', () => {
    for (const seed of [1, 22, 333]) {
      let s = endEvents(drain(start(seed)))
      let last = s.classmates
      let fixed: number | null = null
      for (let i = 0; i < 100 && s.phase !== 'result'; i++) {
        s = runWeek(s, i % 2 ? { type: 'neta' } : { type: 'baito', kind: 'izakaya' }, { type: 'sleep' })
        s = drain(endEvents(drain(s)))
        expect(s.classmates).toBeLessThanOrEqual(last)
        last = s.classmates
        if (s.turn > turnOf(2, 2) + 1) {
          if (fixed === null) fixed = s.classmates
          expect(s.classmates).toBe(fixed)
        }
      }
      expect(s.turn).toBe(TOTAL_TURNS)
      expect(last).toBeGreaterThanOrEqual(90)
    }
  })

  it('合宿の週の朝、財布に4万円あれば行ける（家賃は合宿のあとに払う）', () => {
    let s = endEvents(drain(start(7)))
    for (let i = 0; s.turn < CAMP_TURN && i < 60; i++) {
      s = runWeek(s, { type: 'baito', kind: 'izakaya' }, { type: 'sleep' })
      s = drain(endEvents(drain(s)))
    }
    expect(s.turn).toBe(CAMP_TURN)
    s.money = CAMP_FEE
    expect(campNote(s)?.ok).toBe(true)
    s = drain(runWeek(s, { type: 'rest' }, { type: 'sleep' }), 'gasshuku')
    expect(s.pending[0]).toMatchObject({ type: 'story', key: 'gasshuku' })
    const view = STORIES.gasshuku.view(s, {})
    expect(view.choices[0].locked).toBeUndefined()
    s = resolveStory(s, 0)
    expect(s.flags.gasshuku_went).toBe(true)
    // 参加費のあとに家賃と食費を払う。足りないぶんは0円で止まる（マイナスにしない）か、待ってもらう
    expect(s.counters.rent_due ?? 0).toBe(0)
  })

  it('山場の週（12月4週、2月2〜4週）は静かな週', () => {
    const quiet = Array.from({ length: TOTAL_TURNS }, (_, t) => t).filter(quietWeek)
    expect(quiet).toEqual([turnOf(12, 4), turnOf(2, 2), turnOf(2, 3), turnOf(2, 4)])
  })

  it('見せ場の途中経過は、形が合うものだけセーブから戻す', () => {
    const s = endEvents(drain(start(5)))
    const raw = (showcase: unknown) => JSON.parse(JSON.stringify({ ...s, resume: { popup: null, stageShown: false, showcase } }))
    const ok = sanitizeSave(raw({ at: '3/1/netamise', picks: [{ grade: 'great', said: 'あ' }], conte: { beats: [{ grade: 'good', label: 'い' }] } }))
    expect(ok?.view?.showcase).toEqual({ at: '3/1/netamise', picks: [{ grade: 'great', said: 'あ' }], conte: { beats: [{ grade: 'good', label: 'い' }] } })
    expect(sanitizeSave(raw({ at: '3/1/netamise', picks: [{ grade: 'perfect' }] }))?.view?.showcase).toBeNull()
    expect(sanitizeSave(raw({ at: 3, picks: [] }))?.view?.showcase).toBeNull()
    expect(sanitizeSave(raw('x'))?.view?.showcase).toBeNull()
  })
})

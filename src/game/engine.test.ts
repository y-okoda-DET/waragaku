import { describe, expect, it } from 'vitest'
import { BACKGROUNDS } from './data/backgrounds'
import { TOTAL_TURNS, turnOf, weekInfo } from './data/calendar'
import { createGame, doStage, endEvents, resolveStory, runWeek, type DayAction, type NightAction } from './engine'
import { tie } from './bonds'
import { buildEpilogue } from './epilogue'
import { STORIES } from './events'
import { TSUKKOMI_SCENES, gradeTsukkomi, gradeWord, pickScenes, playerLean, tsukkomiZones } from './showcase'
import { SITE_URL } from './site'
import type { GameState } from './types'

// 簡単なボット。ネタ作り・ネタ合わせ・バイトを状況に応じて回す
function botWeek(s: GameState, i: number): [DayAction, NightAction] {
  let day: DayAction
  if (s.money < 20000) day = { type: 'baito', kind: 'izakaya' }
  else if (s.condition < 35) day = { type: 'rest' }
  else day = ([{ type: 'neta' }, { type: 'awase', place: 'family' }, { type: 'jishuren', kind: 'hassei' }, { type: 'jishulive' }] as DayAction[])[i % 4]
  const night: NightAction = s.condition < 45 ? { type: 'sleep' } : i % 3 === 0 ? { type: 'nomi', senior: 'nakaji' } : { type: 'netacho' }
  return [day, night]
}

// grades：本番の見せ場の出来。渡さなければ見せ場なし（加点0）
function drainEvents(s: GameState, grades?: ('great' | 'good' | 'miss')[]): GameState {
  let guard = 0
  while (s.pending.length && guard++ < 50) {
    const ev = s.pending[0]
    if (ev.type === 'stage') s = doStage(s, grades)
    else {
      const view = STORIES[ev.key].view(s, ev.params ?? {})
      s = resolveStory(s, 0, view.input ? 'テストコンビ' : undefined)
    }
  }
  return s
}

function playThrough(background: string, seed: number, grades?: ('great' | 'good' | 'miss')[]): GameState {
  let s = createGame({ name: '山田太郎', callName: 'ヤマダ', background, origin: 'tokyo', role: 'boke', style: 'manzai', hairColor: '#333', outfit: 'parka', seed })
  s = drainEvents(s, grades)
  s = endEvents(s)
  let i = 0
  while (s.phase !== 'result' && i < 100) {
    const [d, n] = botWeek(s, i++)
    s = runWeek(s, d, n)
    s = drainEvents(s, grades)
    s = endEvents(s)
    s = drainEvents(s, grades)
  }
  return s
}

describe('カレンダー', () => {
  it('4月第3週から2月第4週まで42ターン', () => {
    expect(weekInfo(0)).toEqual({ month: 4, week: 3 })
    expect(weekInfo(TOTAL_TURNS - 1)).toEqual({ month: 2, week: 4 })
    expect(turnOf(9, 2)).toBe(2 + 4 * 4 + 1)
  })
})

describe('通しプレイ', () => {
  it.each(BACKGROUNDS.map((b) => b.id))('%s で卒業までたどり着ける', (bg) => {
    const s = playThrough(bg, 1234)
    expect(s.phase).toBe('result')
    expect(s.turn).toBe(TOTAL_TURNS)
    expect(s.partner).not.toBeNull()
    expect(s.comboName.length).toBeGreaterThan(0)
    expect(s.gradRank).not.toBeNull()
    expect(s.classmates).toBeLessThan(140)
    const ep = buildEpilogue(s)
    expect(ep.months.length).toBeGreaterThanOrEqual(7)
    expect(ep.shareText).toContain('称号：')
    // Xの文字数（全角は2、URLは23として280まで）に収まり、遊べる場所のURLで終わる
    expect(ep.shareText.endsWith(SITE_URL)).toBe(true)
    const body = ep.shareText.slice(0, -SITE_URL.length)
    const weight = [...body].reduce((n, c) => n + (c.charCodeAt(0) > 0x10ff ? 2 : 1), 23)
    expect(weight).toBeLessThanOrEqual(280)
  })

  it('名前が長くてもシェアの文はXの上限に収まる', () => {
    const s = playThrough('highschool', 1234)
    s.player.name = '寿限無寿限無五劫の擦り切れ海砂利水'
    s.comboName = 'ジュゲムジュゲムゴコウノ'
    const text = buildEpilogue(s).shareText
    const body = text.slice(0, -SITE_URL.length)
    expect([...body].reduce((n, c) => n + (c.charCodeAt(0) > 0x10ff ? 2 : 1), 23)).toBeLessThanOrEqual(280)
    expect(text).toContain('称号：')
  })

  it('同じシードなら同じ結果になる', () => {
    const a = playThrough('fresh', 42)
    const b = playThrough('fresh', 42)
    expect(a.stats).toEqual(b.stats)
    expect(a.gradRank).toBe(b.gradRank)
  })

  it('人脈：仲が良いだけでは秘蔵っ子にならない', () => {
    let s = createGame({ name: 'a', callName: 'a', background: 'salaryman', origin: 'local', role: 'boke', style: 'manzai', hairColor: '#000', outfit: 'suit', seed: 7 })
    s = endEvents(drainEvents(s))
    s.seniors[0].like = 90
    s.seniors[0].respect = 10
    s = runWeek(s, { type: 'rest' }, { type: 'sleep' })
    s = endEvents(drainEvents(s))
    expect(s.skills).not.toContain('kumi')
    // 認めが少し高いだけでも届かない（極みは取りづらく）
    s.seniors[0].respect = 75
    s = runWeek(s, { type: 'rest' }, { type: 'sleep' })
    s = endEvents(drainEvents(s))
    expect(s.skills).not.toContain('kumi')
    s.seniors[0].respect = 95
    s = runWeek(s, { type: 'rest' }, { type: 'sleep' })
    s = endEvents(drainEvents(s))
    expect(s.skills).toContain('kumi')
  })
})

describe('バランスの目安', () => {
  it('結果がばらける（全員が同じランクにならない）', () => {
    const ranks = new Set<string>()
    const grads: number[] = []
    let entries = 0
    let passes = 0
    for (let seed = 1; seed <= 30; seed++) {
      const bg = BACKGROUNDS[seed % BACKGROUNDS.length].id
      const s = playThrough(bg, seed)
      ranks.add(buildEpilogue(s).rank)
      grads.push(s.gradRank ?? 99)
      entries += s.contestResults.length
      passes += s.contestResults.filter((c) => c.result.includes('通過')).length
    }
    // 在学中の予選は大半が1回戦敗退。ただし通過する組もいる【research/03】
    expect(passes).toBeGreaterThan(0)
    expect(passes / entries).toBeLessThan(0.5)
    expect(ranks.size).toBeGreaterThanOrEqual(2)
    // 総代は簡単には取れない
    expect(grads.filter((g) => g === 1).length).toBeLessThan(10)
  })

  it('見せ場をまずまずでこなすボットでも、賞レースの1回戦を通るのは半分くらいまで', () => {
    let entries = 0
    let passes = 0
    for (let seed = 1; seed <= 30; seed++) {
      const s = playThrough(BACKGROUNDS[seed % BACKGROUNDS.length].id, seed, ['good'])
      entries += s.contestResults.length
      passes += s.contestResults.filter((c) => c.result.includes('通過')).length
    }
    expect(passes / entries).toBeLessThan(0.6)
  })
})

describe('10月からの発展イベント', () => {
  it('行事が毎週あっても、仲の良い相手の3段目まで届く', () => {
    let reached = 0
    // 20周で見る（10周だと、数値を合わせ直すたびに乱数の並びで4〜6周の間を揺れる。60周で数えると半分強が届く）
    for (let seed = 1; seed <= 20; seed++) {
      let s = createGame({ name: 'a', callName: 'a', role: 'boke', style: 'manzai', seed })
      tie(s, 'tsujido', 80)
      s = endEvents(drainEvents(s))
      for (let i = 0; s.phase !== 'result' && i < 100; i++) {
        const [d, n] = botWeek(s, i)
        s = drainEvents(runWeek(s, d, n))
        s = drainEvents(endEvents(s))
      }
      if ((s.counters.dev_tsujido ?? 0) >= 3) reached++
    }
    expect(reached).toBeGreaterThanOrEqual(8)
  })
})

describe('ネタ見せの見せ場', () => {
  const base = () => {
    let s = createGame({ name: 'a', callName: 'a', background: 'salaryman', origin: 'local', role: 'boke', style: 'manzai', hairColor: '#000', outfit: 'suit', seed: 3 })
    s = endEvents(drainEvents(s))
    return { ...s, phase: 'event' as const, pending: [{ type: 'stage' as const, kind: 'netamise' as const }] }
  }

  it('見せ場の出来が点数と結果文に効く', () => {
    const s = base()
    const great = doStage(s, ['great']).lastStage!
    const miss = doStage(s, ['miss']).lastStage!
    expect(great.score).toBeGreaterThan(miss.score)
    expect(great.showcase).toEqual(['great'])
    expect(great.summary).toMatch(/笑い\d+回/)
    expect(great.tally).toBeDefined()
  })

  it('見せ場の出来で舞台のあとの伸びが変わる', () => {
    const s = base()
    const great = doStage(s, ['great'])
    const miss = doStage(s, ['miss'])
    expect(great.stats.idea).toBeGreaterThan(miss.stats.idea)
    expect(great.lastStage!.lines.some((l) => l.startsWith('見せ場の手ごたえ'))).toBe(true)
  })

  it('ボケ担当はワード選び、普段の舞台は見せ場1つ', () => {
    const scenes = pickScenes(base(), 'netamise')
    expect(scenes).toHaveLength(1)
    expect(scenes[0].kind).toBe('word')
  })

  it('ボケの評価は、客の好み・芸風・展開の札の型で変わる', () => {
    const s = base()
    // 芸風は王道（発想力と表現力がつり合う）、展開の札はベタ（あるある）、対応力は低い
    s.skills = []
    s.stats = { ...s.stats, idea: 50, expr: 50, adlib: 10 }
    s.cards = [...s.cards, 'k_wordsen']
    s.neta = { ...s.neta, cards: { ...s.neta.cards, tenkai: 'k_aruaru' } }
    expect(playerLean(s)).toBe('oudou')
    // 講師は王道好み。芸風が王道なのでドッ。ベタは札の型どおりでクスッ、シュールはどこにも掛からずシーン
    expect([gradeWord(s, 'netamise', 'oudou'), gradeWord(s, 'netamise', 'beta'), gradeWord(s, 'netamise', 'shuru')]).toEqual(['great', 'good', 'miss'])
    // 審査員はシュール好み。芸風も札も違い、対応力も足りない日は、客に合わせてもクスッまで
    expect(gradeWord(s, 'contest_manzai', 'shuru')).toBe('good')
    // 展開をシュールの札に組み替えると、同じ返しがドッになる
    s.neta = { ...s.neta, cards: { ...s.neta.cards, tenkai: 'k_wordsen' } }
    expect(gradeWord(s, 'contest_manzai', 'shuru')).toBe('great')
    // 一般のお客さんはベタ好み。「平凡」だった3つ目の返しが、いちばんの答えになる日がある
    s.neta = { ...s.neta, cards: { ...s.neta.cards, tenkai: 'k_aruaru' } }
    expect([gradeWord(s, 'sankou', 'beta'), gradeWord(s, 'sankou', 'oudou'), gradeWord(s, 'sankou', 'shuru')]).toEqual(['great', 'good', 'miss'])
  })

  it('ツッコミの間はボケごとに位置が違い、大舞台ほど狭い', () => {
    const s = base()
    const [a, b] = TSUKKOMI_SCENES
    const za = tsukkomiZones(s, a, 'netamise')
    expect(za.great.to - za.great.from).toBeLessThan(za.good.to - za.good.from)
    expect(tsukkomiZones(s, b, 'netamise').great.from).not.toBe(za.great.from)
    const zf = tsukkomiZones(s, a, 'grad_final')
    expect(zf.great.to - zf.great.from).toBeLessThan(za.great.to - za.great.from)
    expect(gradeTsukkomi(s, a, 'netamise', (za.great.from + za.great.to) / 2).grade).toBe('great')
    expect(gradeTsukkomi(s, a, 'netamise', (za.good.from + za.great.from) / 2).grade).toBe('good')
    expect(gradeTsukkomi(s, a, 'netamise', 0).grade).toBe('miss')
    expect(gradeTsukkomi(s, a, 'netamise', null).label).toBe('ツッコミ忘れ')
  })
})

describe('主人公の設定', () => {
  it('経歴は高校卒業、上京して一人暮らし、見た目は性別で決まる', () => {
    const s = createGame({ name: 'a', callName: 'a', gender: 'female', role: 'tsukkomi', style: 'conte', seed: 1 })
    expect(s.player.background).toBe('fresh')
    expect(s.player.origin).toBe('tokyo')
    expect(s.player.gender).toBe('female')
    expect(s.partner).toBeNull()
    const m = createGame({ name: 'b', callName: 'b', role: 'boke', style: 'manzai', seed: 1 })
    expect(m.player.gender).toBe('male')
    expect(m.player.hairColor).not.toBe(s.player.hairColor)
  })
})

describe('話と仕組みのずれ（点検で見つかった分）', () => {
  const base = () => endEvents(drainEvents(createGame({ name: 'a', callName: 'a', role: 'boke', style: 'manzai', seed: 5 })))

  it('ネタ見せで順番が回ってこなかった回は、スベった扱いにしない', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s0 = { ...base(), rng: seed, queueChoice: 'last' as const, phase: 'event' as const, pending: [{ type: 'stage' as const, kind: 'netamise' as const }] }
      const s = doStage(s0)
      if (!s.lastStage?.unseen) continue
      expect(s.counters.suberi ?? 0).toBe(s0.counters.suberi ?? 0)
      expect(s.motivation).toBe(s0.motivation)
      return
    }
    throw new Error('見てもらえない回が一度も出なかった')
  })

  it('居候させてくれるのは、仲と認めの両方が足りる先輩だけ', () => {
    const run = (respect: number) => {
      const s = base()
      s.seniors = s.seniors.map((x) => (x.id === 'haibara' ? { ...x, like: 60, respect } : { ...x, like: 0, respect: 0 }))
      s.pending = [{ type: 'story', key: 'debt' }]
      s.phase = 'event'
      return resolveStory(s, 0)
    }
    expect(run(10).flags.isourou).toBeFalsy()
    expect(run(40).flags.isourou).toBe(true)
  })

  it('三校対抗戦に選ばれたら、舞台がある', () => {
    const s = base()
    s.flags.tokushin = true
    s.pending = [{ type: 'story', key: 'sankou' }]
    s.phase = 'event'
    const t = resolveStory(s, 0)
    expect(t.pending.some((e) => e.type === 'stage' && e.kind === 'sankou')).toBe(true)
  })
})

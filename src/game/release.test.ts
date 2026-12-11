// リリース直前レビュー（1周目）で直した仕組みの確認
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOTAL_TURNS, turnOf, weekInfo, weekLabel } from './data/calendar'
import { cloneState, createGame, doStage, endEvents, load, loadView, nextStageLabel, nextStageOf, resolveStory, runWeek, sanitizeSave, save, type DayAction, type NightAction } from './engine'
import { loadAlbum, recordRun, ROUTES, sanitizeAlbum } from './album'
import { MOCK_ALL_OPEN, openCareers } from './careers'
import { ATTENDANCE_PENALTY, buildEpilogue, scoreParts, totalScore } from './epilogue'
import { STORIES } from './events'
import { AUDIENCE_TASTE, adlibLine, canGreatWord, gradeWord, leanNote, playerLean } from './showcase'
import { STAGES, conditionEffect, gradFinalLine } from './stage'
import { Rng } from './rng'
import { performStage } from './stage'
import type { GameState, StageKind } from './types'

type G = 'great' | 'good' | 'miss'

function drain(s: GameState, grades: G[] = ['good'], seen?: string[]): GameState {
  for (let guard = 0; s.pending.length && guard < 60; guard++) {
    const ev = s.pending[0]
    if (ev.type === 'stage') s = doStage(s, STAGES[ev.kind].big ? [...grades, ...grades].slice(0, 2) : grades.slice(0, 1))
    else {
      seen?.push(ev.key)
      const view = STORIES[ev.key].view(s, ev.params ?? {})
      s = resolveStory(s, 0, view.input ? 'テストコンビ' : undefined)
    }
  }
  return s
}

const plan = (s: GameState, i: number): [DayAction, NightAction] => [
  s.money < 20000 ? { type: 'baito' } : s.condition < 35 ? { type: 'rest' } : ([{ type: 'neta' }, { type: 'awase', place: 'family' }, { type: 'jishuren', kind: 'hassei' }, { type: 'kangeki' }] as DayAction[])[i % 4],
  s.condition < 50 ? { type: 'sleep' } : { type: 'netacho' },
]

// 画面と同じ順で1年を進める。weeks には、予定を決めた週の名前が入る
function playYear(seed: number, opt: { background?: string; role?: 'boke' | 'tsukkomi'; style?: 'manzai' | 'conte'; grades?: G[]; day?: DayAction } = {}) {
  const weeks: string[] = []
  const seen: string[] = []
  let s = createGame({ name: '山田太郎', callName: 'ヤマダ', background: opt.background ?? 'fresh', role: opt.role ?? 'boke', style: opt.style ?? 'manzai', seed })
  s = endEvents(drain(s, opt.grades, seen))
  for (let i = 0; s.phase !== 'result' && i < 120; i++) {
    expect(s.phase).toBe('week')
    weeks.push(weekLabel(s.turn))
    const [d, n] = plan(s, i)
    s = drain(runWeek(s, opt.day && s.money >= 20000 ? opt.day : d, n), opt.grades, seen)
    s = drain(endEvents(s), opt.grades, seen)
    // 週をまたいだあとの出来事（クラス替え）を読み終えたら、次の週の予定へ
    if (s.phase === 'event') s = endEvents(s)
  }
  return { s, weeks, seen }
}

const fresh = (over: Partial<Parameters<typeof createGame>[0]> = {}) => endEvents(drain(createGame({ name: '山田太郎', callName: 'ヤマダ', role: 'boke', style: 'manzai', seed: 7, ...over })))

// localStorage の代わり
function fakeStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
}

describe('Q-02 週が飛ばない', () => {
  it('42週すべてで予定を決められ、10月第3週の「特進クラス」が起きる', () => {
    for (const seed of [1, 2, 3]) {
      const { s, weeks, seen } = playYear(seed)
      expect(s.phase).toBe('result')
      expect(weeks).toHaveLength(TOTAL_TURNS)
      expect(new Set(weeks).size).toBe(TOTAL_TURNS)
      expect(weeks).toContain('10月 第3週')
      expect(seen).toContain('class_change')
      expect(seen).toContain('tokushin')
    }
  })

  it('クラス替えを読み終えても、週はもう一度進まない', () => {
    let s = fresh()
    s.turn = turnOf(10, 2)
    s.pending = []
    s.phase = 'event'
    s = endEvents(s)
    expect(weekInfo(s.turn)).toEqual({ month: 10, week: 3 })
    expect(s.pending[0]).toMatchObject({ key: 'class_change' })
    expect(s.flags.between).toBe(true)
    s = endEvents(drain(s))
    expect(weekInfo(s.turn)).toEqual({ month: 10, week: 3 })
    expect(s.phase).toBe('week')
    expect(s.flags.between).toBe(false)
  })
})

describe('Q-01・Q-03 セーブと再開', () => {
  let store: ReturnType<typeof fakeStorage>
  beforeEach(() => {
    store = fakeStorage()
    vi.stubGlobal('localStorage', store)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('読んでいた結果の画面（会話・舞台の結果）がセーブに残り、開き直すと同じ画面になる', () => {
    const s = runWeek(fresh(), { type: 'neta' }, { type: 'sleep' })
    expect(s.phase).toBe('event')
    save(s, { popup: { title: 'ネタ作り／早く寝る', lines: s.weekLog, dayLines: s.dayLines }, stageShown: false })
    expect(load()).toEqual(s) // 画面の印は、状態には混ざらない
    expect(loadView()).toEqual({ popup: { title: 'ネタ作り／早く寝る', lines: s.weekLog, dayLines: s.dayLines }, stageShown: false, showcase: null })

    // 舞台の結果のあとに出来事が続く場合も、結果の画面から
    let t = fresh()
    t.pending = [{ type: 'stage', kind: 'netamise' }, { type: 'story', key: 'taichou' }]
    t.phase = 'event'
    t = doStage(t, ['good'])
    expect(t.pending).toHaveLength(1)
    save(t, { popup: null, stageShown: true })
    expect(loadView()).toEqual({ popup: null, stageShown: true, showcase: null })
    // 結果を閉じたあとは、印なし（次の出来事から）
    save(t, { popup: null, stageShown: false })
    expect(loadView()).toEqual({ popup: null, stageShown: false, showcase: null })
    // 週のできごとを読み終えて出来事に進んだあとは、週のできごとを出し直さない
    const u = runWeek(fresh(), { type: 'neta' }, { type: 'sleep' })
    u.pending = [{ type: 'story', key: 'taichou' }]
    save(u, { popup: null, stageShown: false })
    expect(loadView()?.popup).toBeNull()
  })

  it('印のない古いセーブでも、行き止まりにならない画面を選ぶ', () => {
    const s = runWeek(fresh(), { type: 'neta' }, { type: 'sleep' })
    save({ ...s, pending: [] })
    expect(loadView()?.popup?.lines).toEqual(s.weekLog)
    let t = fresh()
    t.pending = [{ type: 'stage', kind: 'netamise' }]
    t.phase = 'event'
    t = doStage(t, ['good'])
    save(t)
    expect(loadView()).toEqual({ stageShown: true })
  })

  it('形の合わないセーブは開かない（題名画面で落ちない）', () => {
    const ok = JSON.parse(JSON.stringify(fresh()))
    expect(sanitizeSave(ok)).not.toBeNull()
    for (const broken of [null, 3, 'x', [], {}, { version: 3 }, { version: 2 }, { ...ok, player: undefined }, { ...ok, player: { name: 'a' } }, { ...ok, stats: undefined }, { ...ok, stats: { ...ok.stats, idea: null } }, { ...ok, neta: undefined }, { ...ok, seniors: undefined }, { ...ok, skills: 'x' }, { ...ok, phase: 'nazo' }, { ...ok, turn: 999 }, { ...ok, money: null }, { ...ok, partner: { name: 1 } }])
      expect(sanitizeSave(broken)).toBeNull()
    store.setItem('lough-academy-save-v2', '{こわれた')
    expect(load()).toBeNull()
    store.setItem('lough-academy-save-v2', JSON.stringify({ version: 3 }))
    expect(load()).toBeNull()
  })

  it('知らない出来事・舞台・札は捨てて、続きを遊べる', () => {
    const ok = JSON.parse(JSON.stringify(fresh()))
    const r = sanitizeSave({
      ...ok,
      phase: 'event',
      pending: [{ type: 'story', key: 'mou_nai_dekigoto' }, { type: 'stage', kind: 'nazo_butai' }, { type: 'story', key: 'taichou' }, 'ごみ', { type: 'story', key: 'toString' }],
      neta: { ...ok.neta, cards: { ...ok.neta.cards, ochi: 'kieta_fuda' } },
      cards: [...ok.cards, 'kieta_fuda'],
      lastStage: { kind: 'nazo_butai' },
      weekLog: undefined,
      stageHistory: undefined,
      resume: { popup: { title: 1 }, stageShown: true },
    })!
    expect(r.state.pending).toEqual([{ type: 'story', key: 'taichou' }])
    // 今の版にない札が組んであったら、入学のときの札に戻す（枠を空けたままにしない）
    expect(r.state.neta.cards.ochi).toBe('o_kimetsukkomi')
    expect(r.state.cards).not.toContain('kieta_fuda')
    expect(r.state.lastStage).toBeNull()
    expect(r.state.weekLog).toEqual([])
    expect(r.state.stageHistory).toEqual([])
    expect(r.view).toEqual({ popup: null, stageShown: false, showcase: null })
    // 整えた状態で、そのまま進められる
    const next = endEvents(drain(r.state))
    expect(next.phase).toBe('week')
    // 出来事が全部捨てられても、次へ進める
    const empty = sanitizeSave({ ...ok, phase: 'event', pending: [{ type: 'story', key: 'mou_nai_dekigoto' }] })!
    expect(empty.state.pending).toEqual([])
    expect(['week', 'event']).toContain(endEvents(empty.state).phase)
  })

  it('アルバムの記録が壊れていても、空で補って開ける', () => {
    expect(sanitizeAlbum({ runs: 2, skills: 'x', routes: [1, '地道ルート'], bestRank: 'Z' })).toMatchObject({ runs: 2, skills: [], routes: ['地道ルート'], rivals: [], careers: [], keys: [] })
    expect(sanitizeAlbum(null).runs).toBe(0)
    store.setItem('lough-academy-album-v1', JSON.stringify({ runs: 1, skills: {} }))
    expect(loadAlbum().skills).toEqual([])
  })

  it('Q-17 卒業で増えた記録は、開き直しても同じ行が出る', () => {
    const { s } = playYear(4)
    const first = recordRun(s)
    expect(first.fresh.length).toBeGreaterThan(0)
    expect(first.album.runs).toBe(1)
    const again = recordRun(s) // リロード後と同じ（起動中のメモは使わない）
    expect(again.fresh).toEqual(first.fresh)
    expect(again.album.runs).toBe(1)
  })

  it('Q-15 structuredClone がなくても、同じ結果で進む', () => {
    const a = runWeek(fresh(), { type: 'neta' }, { type: 'netacho' })
    vi.stubGlobal('structuredClone', undefined)
    const b = runWeek(fresh(), { type: 'neta' }, { type: 'netacho' })
    expect(b).toEqual(a)
    expect(cloneState(a)).toEqual(a)
    expect(cloneState(a)).not.toBe(a)
  })
})

describe('D-02 漫才ボケの3択と対応力', () => {
  const shuru = (adlib: number) => {
    const s = fresh()
    s.stats.idea = 70
    s.stats.expr = 40
    s.stats.adlib = adlib
    return s
  }
  // 展開の札を、その舞台の客の好みと違う型にしておく（札の後押しが無い日）
  const offCard = (s: GameState, kind: StageKind) => {
    s.neta.cards.tenkai = AUDIENCE_TASTE[STAGES[kind].audience].lean === 'oudou' ? 'k_aruaru' : 'k_shabekuri'
    return s
  }
  it('芸風も札の型も客の好みと違っても、対応力が線を越えれば客に合わせたボケでドッ', () => {
    const kinds: StageKind[] = ['netamise', 'sankou', 'tozai', 'grad_prelim', 'grad_final']
    expect(kinds.map(adlibLine)).toEqual([30, 40, 48, 48, 52])
    expect(kinds.map((k) => AUDIENCE_TASTE[STAGES[k].audience].lean)).toEqual(['oudou', 'beta', 'beta', 'beta', 'beta'])
    for (const kind of kinds) {
      const line = adlibLine(kind)
      const crowd = AUDIENCE_TASTE[STAGES[kind].audience].lean
      const low = offCard(shuru(line - 1), kind)
      expect(playerLean(low)).toBe('shuru')
      // 届かなければ、どれを選んでも最高でクスッ
      for (const f of ['shuru', 'oudou', 'beta'] as const) expect(gradeWord(low, kind, f)).toBe('good')
      expect(canGreatWord(low, kind)).toBe(false)
      expect(leanNote(low, kind)).toContain(`対応力${line}`)
      expect(leanNote(low, kind)).toContain(`今${line - 1}`)
      const high = offCard(shuru(line), kind)
      for (const f of ['shuru', 'oudou', 'beta'] as const) expect(gradeWord(high, kind, f)).toBe(f === crowd ? 'great' : 'good')
      expect(canGreatWord(high, kind)).toBe(true)
    }
  })
  it('対応力が足りなくても、展開の札の型を客に合わせて組めばドッが出せる', () => {
    const s = shuru(10)
    // 門出の客はベタ好み。あるある（ベタ）を組んでいればドッ、しゃべくり（王道）ならクスッまで
    s.neta.cards.tenkai = 'k_aruaru'
    expect(gradeWord(s, 'grad_prelim', 'beta')).toBe('great')
    expect(leanNote(s, 'grad_prelim')).toBe('客とは違うが、札の型が客に合う')
    s.neta.cards.tenkai = 'k_shabekuri'
    expect(gradeWord(s, 'grad_prelim', 'beta')).toBe('good')
  })
  it('芸風と客の好みが合う日は、芸風のボケがドッ。どこにも掛からない返しはシーン', () => {
    const s = shuru(10)
    s.neta.cards.tenkai = 'k_aruaru'
    expect([gradeWord(s, 'live', 'shuru'), gradeWord(s, 'live', 'beta'), gradeWord(s, 'live', 'oudou')]).toEqual(['great', 'good', 'miss'])
    expect(leanNote(s, 'live')).toBe('今日の客と合う')
  })
  it('大学お笑い（学生お笑い臭）でも、対応力を上げるか、札を客に合わせれば門出でドッが出せる', () => {
    const s = endEvents(drain(createGame({ name: '山田太郎', callName: 'ヤマダ', role: 'boke', style: 'manzai', seed: 3, background: 'circle' })))
    expect(playerLean(s)).toBe('shuru')
    s.neta.cards.tenkai = 'k_shabekuri'
    s.stats.adlib = 20
    expect(canGreatWord(s, 'grad_prelim')).toBe(false)
    s.stats.adlib = 60
    expect(canGreatWord(s, 'grad_prelim')).toBe(true)
    expect(canGreatWord(s, 'grad_final')).toBe(true)
    s.stats.adlib = 20
    s.neta.cards.tenkai = 'k_aruaru'
    expect(canGreatWord(s, 'grad_prelim')).toBe(true)
  })
})

describe('D-04 卒業後の1年は評価で分かれる', () => {
  const graduate = (v: number, over: (s: GameState) => void = () => {}) => {
    const s = fresh()
    for (const k of Object.keys(s.stats) as (keyof GameState['stats'])[]) s.stats[k] = v
    s.skills = []
    s.fans = 0
    s.gradRank = 30
    s.turn = TOTAL_TURNS
    over(s)
    return s
  }
  it('点の低い卒業は地道ルート・1回戦敗退、高い卒業はテレビか総代', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const low = buildEpilogue(graduate(55, (s) => (s.rng = seed)))
      expect(['E', 'F', 'G']).toContain(low.rank)
      expect(low.route.startsWith('地道ルート')).toBe(true)
      expect(low.months.find((m) => m.label === '9月')?.text).toContain('1回戦敗退')
      const high = buildEpilogue(
        graduate(95, (s) => {
          s.rng = seed
          s.gradRank = 2
          s.fans = 60
          s.staffEval = 80
          s.skills = ['honban', 'tsukami', 'battle', 'hayakuchi', 'aikata', 'kamanai', 'bakushou', 'kumi']
        }),
      )
      expect(['S', 'A']).toContain(high.rank)
      expect(high.route).toBe('テレビルート')
      expect(high.months.find((m) => m.label === '9月')?.text).toMatch(/3回戦敗退|準々決勝敗退/)
    }
    expect(buildEpilogue(graduate(60, (s) => (s.gradRank = 1))).route).toBe('総代ルート')
  })
  it('真ん中の評価では、テレビ以外の道（秘蔵っ子・SNS・つぼみ組・地道）に分かれる', () => {
    const routes = new Set<string>()
    for (let seed = 1; seed <= 200; seed++) {
      const mid = graduate(70 + (seed % 12), (s) => {
        s.rng = seed * 7919
        s.fans = seed % 3 ? 50 : 10
        if (seed % 4 === 0) s.flags.patron_nakaji = true
        if (seed % 5 === 0) s.skills = ['kaonajimi', 'honban']
      })
      routes.add(buildEpilogue(mid).route)
    }
    for (const r of ROUTES.filter((x) => x !== '総代ルート' && x !== 'テレビルート')) expect(routes).toContain(r)
  })
})

describe('D-05 門出の予選：順位・笑いの段階・文が食い違わない', () => {
  it('爆笑なら決勝の線の近く、スベりなら下位。内訳に決勝の線が出る', () => {
    let checked = 0
    for (let seed = 1; seed <= 12; seed++)
      for (const grades of [['great'], ['good'], ['miss']] as G[][])
        for (const day of [undefined, { type: 'kangeki' } as DayAction]) {
          const { s } = playYear(seed, { grades, day, role: seed % 2 ? 'boke' : 'tsukkomi' })
          const r = s.stageHistory.find((x) => x.kind === 'grad_prelim')!
          const groups = Number(r.verdict!.head.match(/(\d+)組中/)![1])
          expect(r.why![r.why!.length - 1].text).toContain(`決勝に残るには、およそ${gradFinalLine(groups)}点`)
          const text = r.lines.join('')
          if (r.level === 3) expect(r.rank!).toBeLessThanOrEqual(12)
          if (r.level >= 2) {
            expect(r.rank!).toBeLessThanOrEqual(groups / 2)
            expect(text).not.toContain('空気が戻らなかった')
            expect(text).not.toContain('取り戻せなかった')
          }
          if (r.level === 0) expect(r.rank!).toBeGreaterThan(groups / 2)
          if (r.level <= 1) expect(text).not.toContain('笑い声で次のセリフが聞こえない')
          // 見せ場でドッが1つもない回に「笑い声で聞こえない」は出さない
          if (!r.showcase!.includes('great')) expect(text).not.toContain('笑い声で次のセリフが聞こえない')
          if (r.rank! > 8) expect(r.comment).toMatch(/^辻堂「/)
          checked++
        }
    expect(checked).toBe(72)
  })
  it('見せ場を外しても地力で爆笑になった回は、そう書く', () => {
    const s = fresh()
    for (const k of Object.keys(s.stats) as (keyof GameState['stats'])[]) s.stats[k] = 95
    s.neta.polish = 100
    const r = performStage(s, 'netamise', new Rng(5), ['miss'])
    expect(r.level).toBe(3)
    const text = r.lines.join('')
    expect(text).toContain('そこで一度、客席の空気が止まった。')
    expect(text).toContain('見せ場は外した。それでもネタの地力で、笑いは最後まで続いた。')
    expect(text).not.toContain('笑い声で次のセリフが聞こえない')
  })
})

describe('D-07 次の舞台', () => {
  it('次の舞台の名前と、あと何週かを返す', () => {
    const s = fresh()
    expect(weekInfo(s.turn)).toEqual({ month: 4, week: 3 })
    expect(nextStageOf(s)).toMatchObject({ kind: 'netamise', weeks: 3, when: 'あと3週' })
    s.turn = turnOf(5, 1)
    expect(nextStageLabel(s)).toBe('次：ネタ見せ（来週）')
    s.turn = turnOf(5, 2)
    expect(nextStageLabel(s)).toBe('次：ネタ見せ（今週）')
    s.turn = turnOf(6, 3)
    expect(nextStageOf(s)).toMatchObject({ kind: 'live', when: '来週' })
    s.turn = turnOf(8, 3)
    expect(nextStageOf(s)).toMatchObject({ kind: 'contest_manzai', when: '今週' })
    // 選抜の舞台は、選ばれる見込みのときだけ
    s.turn = turnOf(11, 3)
    expect(nextStageOf(s)?.kind).toBe('live')
    s.classRank = 'matsu'
    expect(nextStageOf(s)?.kind).toBe('sankou')
    s.turn = turnOf(2, 1)
    expect(nextStageLabel(s)).toBe('次：門出（来週）')
    s.turn = turnOf(2, 3)
    expect(nextStageOf(s)).toBeNull()
    expect(nextStageLabel(s)).toBe('')
  })
  it('1年を通して、実際に立った舞台と食い違わない', () => {
    let s = fresh()
    for (let i = 0; s.phase !== 'result' && i < 60; i++) {
      const next = nextStageOf(s)
      const before = s.stageHistory.length
      const turn = s.turn
      const [d, n] = plan(s, i)
      s = drain(runWeek(s, d, n))
      const stood = s.stageHistory.slice(before).map((r) => r.kind)
      // 「今週」と出た週は、その舞台に立つ（賞レースはエントリーすれば）。ネタ見せは順番が回らないこともあるが、記録には残る
      if (next?.weeks === 0) expect(stood).toContain(next.kind)
      else expect(stood.filter((k) => k !== 'gasshuku' && k !== 'grad_final'), `${weekLabel(turn)}`).toEqual([])
      s = drain(endEvents(s))
      if (s.phase === 'event') s = endEvents(s)
    }
    expect(s.phase).toBe('result')
  })
})

describe('D-11 ネタ見せの順番', () => {
  it('4択は最初の2回だけ。あとは前回と同じ並び方が既定になる', () => {
    const { seen, s } = playYear(2)
    expect(s.stageHistory.filter((r) => r.kind === 'netamise')).toHaveLength(9)
    // 出来事として出るのは、最初の2回と節目（10月・1月）、体調が悪くて早く並ぶのが危ない週だけ
    const asked = seen.filter((k) => k === 'queue').length
    expect(asked).toBeGreaterThanOrEqual(4)
    expect(asked).toBeLessThan(9)
    expect(s.counters.queue_n).toBe(9)
  })
  it('「いつもどおり」は前回の並び方、「変える」は4択を開く', () => {
    let s = fresh()
    s.counters.queue_n = 2
    s.counters.queue_last = 1
    s.turn = turnOf(10, 2)
    s = runWeek(s, { type: 'rest' }, { type: 'sleep' })
    const i = s.pending.findIndex((e) => e.type === 'story' && e.key === 'queue')
    s.pending = s.pending.slice(i)
    const view = STORIES.queue.view(s, s.pending[0].type === 'story' ? (s.pending[0].params ?? {}) : {})
    expect(view.choices.map((c) => c.label)).toEqual(['いつもどおり、1時間前に並ぶ', '並び方を変える'])
    const same = resolveStory(s, 0)
    expect(same.queueChoice).toBe('early1')
    expect(same.pending[0]).toEqual({ type: 'stage', kind: 'netamise' })
    const change = resolveStory(s, 1)
    expect(change.queueChoice).toBeNull()
    expect(change.pending[0]).toMatchObject({ type: 'story', key: 'queue', params: { full: 1 } })
    expect(STORIES.queue.view(change, { full: 1 }).choices).toHaveLength(4)
    expect(resolveStory(change, 3).queueChoice).toBe('last')
    // 節目でない月は、聞かずに同じ並び方で並ぶ
    let t = fresh()
    t.counters.queue_n = 2
    t.counters.queue_last = 2
    t.turn = turnOf(7, 2)
    t = runWeek(t, { type: 'rest' }, { type: 'sleep' })
    expect(t.pending.some((e) => e.type === 'story' && e.key === 'queue')).toBe(false)
    expect(t.queueChoice).toBe('late')
    expect(t.weekLog.join('')).toContain('いつもどおりギリギリに行った')
  })
})

describe('D-12 出席不足', () => {
  it('休むを8回選ぶと、通信簿で減点される', () => {
    const s = fresh()
    const base = totalScore(s)
    expect(scoreParts(s).some((p) => p.label === '出席不足')).toBe(false)
    s.counters.rest = 8
    expect(scoreParts(s).find((p) => p.label === '出席不足')?.value).toBe(ATTENDANCE_PENALTY)
    expect(totalScore(s)).toBe(base - 30)
  })
})

describe('家計と夜の選択（D-01・D-06）', () => {
  it('バイト1回で、2週ぶんの家賃と食費がまかなえる', () => {
    const s = fresh()
    const before = s.money
    const t = runWeek(s, { type: 'baito' }, { type: 'sleep' })
    expect(t.money - before).toBe(30000 + 2500 - 15000)
    expect(t.money - before).toBeGreaterThan(15000)
  })
  it('エゴサはファンが増えることがあり、同期と飲むのは2,000円', () => {
    let fans = 0
    for (let seed = 1; seed <= 40; seed++) {
      const s = fresh({ seed })
      s.fans = 5
      fans += runWeek(s, { type: 'rest' }, { type: 'egosa' }).fans - 5
    }
    expect(fans).toBeGreaterThan(8)
    expect(fans).toBeLessThan(32)
    const s = fresh()
    const a = runWeek(s, { type: 'rest' }, { type: 'sleep' })
    const b = runWeek(s, { type: 'rest' }, { type: 'douki' })
    expect(a.money - b.money).toBe(2000)
  })
  it('体調の線の意味を返す', () => {
    expect(conditionEffect(80).level).toBe('ok')
    expect(conditionEffect(44)).toMatchObject({ level: 'low', label: '噛みやすい' })
    expect(conditionEffect(29)).toMatchObject({ level: 'bad', label: '伸び半分' })
  })
})

describe('D-13 公開版の経歴', () => {
  it('最初は高校卒業だけ。卒業するたびに1つずつ開く', () => {
    expect(MOCK_ALL_OPEN).toBe(false)
    expect(openCareers(0)).toEqual(['fresh'])
    expect(openCareers(1)).toEqual(['fresh', 'circle'])
    expect(openCareers(2)).toEqual(['fresh', 'circle', 'salaryman'])
  })
})

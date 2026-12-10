import { describe, expect, it } from 'vitest'
import { DEV_STORIES, scheduleBondEvent, tie } from './bonds'
import { turnOf, weekInfo } from './data/calendar'
import { CIRCLE_PARTNER, PARTNER_CANDIDATES } from './data/people'
import { createGame, doStage, endEvents, resolveStory, runWeek } from './engine'
import { STORIES } from './events'
import { makePartner } from './partner'
import { partnerNo, tooshiLines } from './partnerLines'
import { Rng } from './rng'
import { pickScenes } from './showcase'
import type { GameState } from './types'

// リリース前レビュー1周目（シナリオ）で足した場面：門出の決着・最後の通し・合宿に行かなかった夜・季節外れ止め
// 全相方・全経歴・漫才／コント・ボケ／ツッコミで、台本の形が壊れないことを確かめる

const FACES = ['ふつう', '笑い', '爆笑', '驚き', '落ち込み', '怒り', '考え中', '照れ', '素顔']
const LINE = /^(ナレーション：.+|[^（）「」]+（([^）]+)）「.+」)$/
const BGS = ['fresh', 'circle', 'salaryman'] as const
const STYLES = ['manzai', 'conte'] as const
const ROLES = ['boke', 'tsukkomi'] as const
const PARTNERS = [...PARTNER_CANDIDATES, CIRCLE_PARTNER]
const ME = 'ヤマダ'

function make(bg: (typeof BGS)[number], style: (typeof STYLES)[number], role: (typeof ROLES)[number], partner?: string, gender: 'male' | 'female' = 'male'): GameState {
  const s = createGame({ name: '山田', callName: ME, role, style, background: bg, gender, seed: 3 })
  s.comboName = 'テスト'
  s.pending = []
  const base = PARTNERS.find((p) => p.name === partner)
  s.partner = base ? makePartner(base, s, 50) : null
  return s
}

function checkLines(lines: string[], label: string, style: 'manzai' | 'conte') {
  const other = style === 'manzai' ? '真壁' : '御堂'
  for (const l of lines) {
    const m = l.match(LINE)
    expect(m, `${label}: ${l}`).not.toBeNull()
    if (m?.[2]) expect(FACES, `${label}: ${l}`).toContain(m[2])
    expect(l, label).not.toMatch(/undefined|null|NaN|\$\{/)
    // その年のライバルでないほうは、出てこない
    expect(l.includes(other), `${label}: ${l}`).toBe(false)
    // 主人公は性別を決めない。自分のセリフに一人称を置かない
    if (l.startsWith(`${ME}（`)) expect(l, label).not.toMatch(/俺|僕|私|わたし|あたし/)
    // 「LINE」は使わない
    expect(l, label).not.toContain('LINE')
  }
}
const all = (v: { lines: string[]; choices: { reply?: string | string[] }[] }) => [...v.lines, ...v.choices.flatMap((c) => (Array.isArray(c.reply) ? c.reply : c.reply ? [c.reply] : []))]

describe('最後の通し（門出の前の晩）', () => {
  it('相方5人×経歴×漫才/コント×担当：台本の形で、10〜16行に収まる', () => {
    let n = 0
    for (const bg of BGS)
      for (const style of STYLES)
        for (const role of ROLES)
          for (const p of PARTNERS)
            for (const same of [true, false]) {
              const s = make(bg, style, role, p.name)
              if (same) {
                s.counters.jiko = 1
                s.counters.jiko_partner = partnerNo(s)
              }
              const v = STORIES.saigo_no_tooshi.view(s, {})
              expect(v.choices).toEqual([])
              expect(v.lines.length, `${p.name} ${style} ${role}`).toBeGreaterThanOrEqual(10)
              expect(v.lines.length, `${p.name} ${style} ${role}`).toBeLessThanOrEqual(16)
              checkLines(v.lines, `通し ${p.name} ${style} ${role}`, style)
              // 12月に同じ相方と飛んだ周だけ「12月は、ここで止まった」と言う
              expect(v.lines.some((l) => l.includes('12月は、ここで止まった'))).toBe(same)
              // 相方と自分の両方がしゃべる
              expect(v.lines.some((l) => l.startsWith(`${p.name}（`))).toBe(true)
              expect(v.lines.some((l) => l.startsWith(`${ME}（`))).toBe(true)
              n++
            }
    expect(n).toBe(3 * 2 * 2 * 5 * 2)
  })

  it('12月に飛んだあとで相方が替わったら、「12月は」とは言わない', () => {
    const s = make('fresh', 'manzai', 'tsukkomi', '向井')
    s.counters.jiko = 1
    s.counters.jiko_partner = partnerNo(s)
    s.partner = makePartner(PARTNERS.find((p) => p.name === '堂島')!, s, 45)
    expect(tooshiLines(s).join('')).not.toContain('12月は、ここで止まった')
  })

  it('読むだけの場面。数字は動かさず、印を1つ付けるだけ', () => {
    const s = make('fresh', 'manzai', 'boke', '向井')
    const before = JSON.stringify({ ...s, flags: {} })
    STORIES.saigo_no_tooshi.resolve?.(s, 0, new Rng(1), {})
    expect(s.flags.tooshi).toBe(true)
    expect(JSON.stringify({ ...s, flags: {} })).toBe(before)
  })
})

describe('12月「セリフが飛んだ」', () => {
  it('拾えたときは拾った一言が、拾えなかったときは届かなかった一言が出る', () => {
    for (const style of STYLES)
      for (const p of PARTNERS)
        for (const adlib of [100, 0]) {
          const s = make(p === CIRCLE_PARTNER ? 'circle' : 'fresh', style, 'tsukkomi', p.name)
          s.stats.adlib = adlib
          const v = STORIES.jiko.view(s, {})
          checkLines(all(v), `jiko ${p.name}`, style)
          STORIES.jiko.resolve?.(s, 0, new Rng(1), {})
          expect(s.counters.jiko_partner).toBe(partnerNo(s))
          const said = s.weekLog.filter((l) => l.startsWith(`${ME}（`))
          expect(said.length, `${p.name} ${style} ${adlib}`).toBe(1)
          if (adlib) expect(s.weekLog.some((l) => l.startsWith(`${p.name}（`))).toBe(true)
          else expect(s.weekLog).toContain('誰も笑わなかった。')
          checkLines(s.weekLog.filter((l) => /（.+）「/.test(l)), `jiko log ${p.name}`, style)
        }
  })
})

describe('門出の決着', () => {
  const flagSets: Record<string, boolean>[] = [{}, { mido_warai: true }, { mido_promise: true }, { mido_tsutae: true }, { makabe_sugao: true, nyugaku_ohayo: true }, { makabe_promise: true }]
  it('ライバルの出番：袖からも客席からも、全経歴・全フラグで台本の形', () => {
    for (const bg of BGS)
      for (const style of STYLES)
        for (const from of ['sode', 'seki'])
          for (const flags of flagSets)
            for (const partner of ['向井', undefined]) {
              const s = make(bg, style, 'boke', partner)
              Object.assign(s.flags, flags)
              const v = STORIES.kadode_rival.view(s, { from })
              expect(v.choices).toEqual([])
              checkLines(v.lines, `kadode_rival ${bg} ${style} ${from}`, style)
              const text = v.lines.join('')
              // 人物の筋：真壁は「おはようございます」、御堂は0.5秒
              expect(text).toContain(style === 'conte' ? '真壁（ふつう）「……おはようございます」' : '0.5秒')
              if (style === 'manzai') expect(text.includes('高1のノート')).toBe(!!flags.mido_warai)
              // 客席から観た周に、袖でのやりとりは出ない
              if (from === 'seki') expect(text).not.toContain('袖に戻ってきた')
            }
  })

  it('結果発表：1位〜8位のどの順位でも台本の形で、順位の数字が合う', () => {
    for (const bg of BGS)
      for (const style of STYLES)
        for (const flags of flagSets)
          for (const partner of ['岸辺', undefined])
            for (let rank = 1; rank <= 8; rank++) {
              const s = make(bg, style, 'boke', partner)
              Object.assign(s.flags, flags)
              s.gradRank = rank
              const v = STORIES.kadode_kekka.view(s, {})
              checkLines(v.lines, `kadode_kekka ${style} ${rank}`, style)
              const text = v.lines.join('')
              if (rank === 1) expect(text).toContain('総代や。……おもんなくは、なかった')
              else {
                expect(text).toContain(`${rank}位`)
                expect(text).not.toContain('総代')
              }
            }
  })

  // 1年を通して遊ぶ。choose で選択肢を決める
  function play(opt: { seed: number; style: 'manzai' | 'conte'; bg: (typeof BGS)[number]; role: 'boke' | 'tsukkomi'; grades?: ('great' | 'good' | 'miss')[]; pick?: (key: string, n: number) => number }) {
    const seen: { key: string; turn: number; s: GameState }[] = []
    const stages: GameState[] = []
    const drain = (s: GameState) => {
      let g = 0
      while (s.pending.length && g++ < 80) {
        const ev = s.pending[0]
        if (ev.type === 'stage') {
          s = doStage(s, opt.grades ?? [])
          stages.push(s)
        } else {
          seen.push({ key: ev.key, turn: s.turn, s })
          const v = STORIES[ev.key].view(s, ev.params ?? {})
          checkLines(
            all(v).filter(() => ev.key === 'kadode_rival' || ev.key === 'kadode_kekka' || ev.key === 'saigo_no_tooshi' || ev.key === 'gasshuku_rusu'),
            ev.key,
            opt.style,
          )
          s = resolveStory(s, v.choices.length ? (opt.pick?.(ev.key, v.choices.length) ?? 0) : 0, v.input ? 'テスト' : undefined)
        }
      }
      return s
    }
    let s = endEvents(drain(createGame({ name: '山田', callName: ME, role: opt.role, style: opt.style, background: opt.bg, seed: opt.seed })))
    for (let i = 0; s.phase !== 'result' && i < 100; i++) {
      s = runWeek(s, s.money < 20000 ? { type: 'baito', kind: 'izakaya' } : { type: 'awase', place: 'family' }, { type: 'douki' })
      s = drain(endEvents(drain(s)))
    }
    return { s, seen, stages }
  }

  it('1年を通すと：通し → 説明 → 袖 → 予選（→ ライバルの出番 → 決勝 → 結果発表）の順に並ぶ', () => {
    let finals = 0
    let outs = 0
    for (const bg of BGS)
      for (const style of STYLES)
        for (const grades of [['great', 'great'], ['miss', 'miss']] as ('great' | 'miss')[][])
          for (const seed of [2, 5]) {
            const { s, seen, stages } = play({ seed, style, bg, role: seed % 2 ? 'boke' : 'tsukkomi', grades })
            expect(s.phase).toBe('result')
            const keys = seen.map((x) => x.key)
            const prelim = s.stageHistory.find((x) => x.kind === 'grad_prelim')!
            const hadPartner = keys.includes('aikata_yama')
            // 門出の週の並び
            const week = seen.filter((x) => x.turn === turnOf(2, 2)).map((x) => x.key)
            const expectWeek = [...(hadPartner ? ['saigo_no_tooshi'] : []), 'grad_intro', ...(hadPartner ? ['aikata_yama'] : []), 'kadode_rival', ...(prelim.rank! <= 8 ? ['kadode_kekka'] : [])]
            expect(week, `${bg} ${style} ${grades[0]} ${seed}`).toEqual(expectWeek)
            // 賭けに乗った周は、結果カードの前の場面がある（結果の文には混ぜない）
            if (s.flags.aikata_yama) {
              expect(prelim.prelude?.lines.length).toBeGreaterThanOrEqual(3)
              checkLines(prelim.prelude!.lines, 'prelude', style)
            } else expect(prelim.prelude).toBeUndefined()
            // ライバルの出番は、決勝に残ったら袖から、残れなかったら客席から
            const rivalAt = seen.find((x) => x.key === 'kadode_rival')!
            const ev = rivalAt.s.pending[0]
            expect(ev.type === 'story' && ev.params?.from).toBe(prelim.rank! <= 8 ? 'sode' : 'seki')
            if (prelim.rank! <= 8) {
              finals++
              // 結果発表は決勝の舞台のあと。順位が決まっている
              const kekka = seen.find((x) => x.key === 'kadode_kekka')!
              expect(kekka.s.gradRank).toBe(s.stageHistory.find((x) => x.kind === 'grad_final')!.rank)
              expect(stages.some((st) => st.lastStage?.kind === 'grad_final')).toBe(true)
            } else {
              outs++
              expect(keys).not.toContain('kadode_kekka')
              expect(prelim.comment).toMatch(/^辻堂「/)
              expect(prelim.comment).not.toContain('50組')
            }
          }
    // 決勝に残る周と残れない周の両方を通っている
    expect(finals).toBeGreaterThan(0)
    expect(outs).toBeGreaterThan(0)
  })

  it('季節外れに出ない：時期の決まった場面は、その時期にだけ起きる', () => {
    for (const bg of BGS)
      for (const style of STYLES)
        for (const seed of [1, 2, 3, 4, 5, 6]) {
          const { seen } = play({ seed, style, bg, role: 'boke', grades: ['good'], pick: (key, n) => (key === 'contest_entry' ? 0 : seed % n) })
          for (const { key, turn } of seen) {
            const label = `${bg} ${style} ${seed} ${key} ${weekInfo(turn).month}月${weekInfo(turn).week}週`
            if (key === 'dev_mido_0') expect(turn, label).toBeLessThan(turnOf(11, 1))
            if (key === 'dev_mido_1') expect(turn, label).toBe(turnOf(8, 3))
            if (key === 'dev_mido_2') {
              expect(turn, label).toBeGreaterThanOrEqual(turnOf(10, 3))
              expect(turn, label).toBeLessThan(turnOf(2, 1))
            }
            if (key === 'dev_makabe_2') expect(turn, label).toBeLessThan(turnOf(2, 2))
            if (key === 'saigo_no_tooshi') expect(turn, label).toBe(turnOf(2, 2))
            if (key === 'gasshuku_rusu') expect(turn, label).toBe(turnOf(9, 2))
            // 門出の週に、別の人の発展イベントは挟まらない
            if (turn === turnOf(2, 2)) expect(key.startsWith('dev_'), label).toBe(false)
          }
          // 同じ場面を2回見ない
          for (const k of ['dev_mido_0', 'dev_mido_1', 'dev_mido_2', 'saigo_no_tooshi', 'kadode_rival', 'kadode_kekka', 'gasshuku_rusu']) expect(seen.filter((x) => x.key === k).length, `${bg} ${style} ${seed} ${k}`).toBeLessThanOrEqual(1)
        }
  })
})

describe('時期の決まった発展イベント', () => {
  const ready = (turn: number, step: number) => {
    const s = make('fresh', 'manzai', 'boke', '向井')
    s.turn = turn
    for (const id of ['mukai', 'dojima', 'kishibe', 'hayase', 'tsujido', 'miyake', 'makabe', 'tencho', 'shihainin']) s.counters[`dev_${id}`] = 9
    s.counters.dev_mido = step
    tie(s, 'mido', 90)
    return s
  }
  it('「仕上がってる新人」は11月1週を過ぎたら飛ばす', () => {
    const early = ready(turnOf(7, 1), 0)
    expect(scheduleBondEvent(early, new Rng(1))).toBe(true)
    expect(early.pending[early.pending.length - 1]).toMatchObject({ key: 'dev_mido_0' })
    const late = ready(turnOf(11, 2), 0)
    scheduleBondEvent(late, new Rng(1))
    expect(late.pending.map((p) => (p.type === 'story' ? p.key : ''))).not.toContain('dev_mido_0')
    expect(late.pending.map((p) => (p.type === 'story' ? p.key : ''))).not.toContain('dev_mido_1')
  })
  it('「隣の番号シール」は友好度では起きず、1回戦にエントリーした週だけ出る', () => {
    const wait = ready(turnOf(7, 1), 1)
    expect(scheduleBondEvent(wait, new Rng(1))).toBe(false)
    const s = ready(turnOf(8, 3), 1)
    s.money = 5000
    STORIES.contest_entry.resolve?.(s, 0, new Rng(1), { kind: 'contest_manzai' })
    expect(s.pending.map((p) => (p.type === 'story' ? p.key : p.kind))).toEqual(['dev_mido_1', 'contest_manzai'])
    expect(s.counters.dev_mido).toBe(2)
    // 見送った周は出ない
    const skip = ready(turnOf(8, 3), 1)
    STORIES.contest_entry.resolve?.(skip, 1, new Rng(1), { kind: 'contest_manzai' })
    expect(skip.pending).toEqual([])
    // コントの年（真壁がライバル）には出ない
    const conte = make('fresh', 'conte', 'boke', '向井')
    conte.money = 5000
    STORIES.contest_entry.resolve?.(conte, 0, new Rng(1), { kind: 'contest_conte' })
    expect(conte.pending.map((p) => (p.type === 'story' ? p.key : p.kind))).toEqual(['contest_conte'])
  })
  it('「向井の誘い」は7月から、入学1か月の文を使わない', () => {
    const s = make('fresh', 'manzai', 'boke', '堂島')
    s.turn = turnOf(5, 2)
    expect(DEV_STORIES.dev_mukai_0.view(s, {}).lines.join('')).toContain('入学して1か月')
    s.turn = turnOf(11, 4)
    expect(DEV_STORIES.dev_mukai_0.view(s, {}).lines.join('')).not.toContain('入学して1か月')
  })
  it('先輩の3段目をやり直すときは、短い入りに替わる', () => {
    for (const id of ['haibara', 'ookouchi', 'nakaji']) {
      const s = make('fresh', 'manzai', 'boke', '向井')
      const first = DEV_STORIES[`dev_${id}_2`].view(s, {}).lines
      s.flags[`retry_${id}`] = true
      const again = DEV_STORIES[`dev_${id}_2`].view(s, {}).lines
      expect(again[0]).not.toBe(first[0])
      expect(again.length).toBeLessThanOrEqual(first.length)
      checkLines(again, `retry ${id}`, 'manzai')
    }
  })
})

describe('合宿に行かなかった夜・別れ・口調', () => {
  it('合宿に行けない周も行かない周も、灰原の動画の場面になる。止められるのはその年のライバル', () => {
    for (const bg of BGS)
      for (const style of STYLES)
        for (const money of [1500, 90000])
          for (const baito of [0, 3]) {
            const s = make(bg, style, 'boke', '向井')
            s.money = money
            s.counters.baito = baito
            const g = STORIES.gasshuku.view(s, {})
            expect(g.choices[1].label).toBe(money >= 40000 ? '今年は行かない' : 'お金がないので行かない')
            STORIES.gasshuku.resolve?.(s, 1, new Rng(1), {})
            expect(s.pending[s.pending.length - 1]).toMatchObject({ key: 'gasshuku_rusu' })
            expect(s.money).toBe(money)
            const v = STORIES.gasshuku_rusu.view(s, {})
            checkLines(all(v), `rusu ${bg} ${style}`, style)
            expect(v.lines.join('')).toContain(style === 'manzai' ? '御堂のコンビ' : '真壁のコンビ')
            expect(v.lines[0].includes('バイト先')).toBe(baito > 0)
            expect(v.choices.length).toBe(2)
          }
  })

  it('2月にこちらからピンを切り出すと、相方ごとの別れがあり、卒業式で元の相方は別の列にいる', () => {
    for (const p of PARTNERS) {
      const s = make(p === CIRCLE_PARTNER ? 'circle' : 'fresh', 'manzai', 'boke', p.name)
      s.partner!.bond = 70
      STORIES.ketsudan.resolve?.(s, 1, new Rng(1), {})
      expect(s.partner).toBeNull()
      expect(s.flags.pin).toBe(true)
      expect(s.weekLog.some((l) => l.includes(p.name)), p.name).toBe(true)
      checkLines(s.weekLog.filter((l) => /（.+）「/.test(l)), `別れ ${p.name}`, 'manzai')
      const grad = STORIES.sotsugyo.view(s, {}).lines
      expect(grad.some((l) => l.includes('2つ向こうの列で') && l.includes(p.name)), p.name).toBe(true)
      // 元の相方が、左隣にも座っていることにはならない
      expect(grad.some((l) => l.includes(`左隣には${p.name}`))).toBe(false)
      expect(grad.join('')).toContain('辻堂（ふつう）「おもんない」')
    }
    // 相方のほうから離れた周は、これまでどおり空席
    const s = make('fresh', 'manzai', 'boke', '向井')
    s.partner!.bond = 10
    STORIES.ketsudan.resolve?.(s, 2, new Rng(1), {})
    expect(STORIES.sotsugyo.view(s, {}).lines.join('')).toContain('右隣の席は、空いていた')
  })

  it('岸辺が相方のとき、共通の場面と舞台で関西弁・「僕」にならない', () => {
    const s = make('fresh', 'conte', 'tsukkomi', '岸辺')
    for (const key of ['combo_name', 'gakuensai', 'late_partner']) {
      const said = all(STORIES[key].view(s, {})).filter((l) => l.startsWith('岸辺（'))
      expect(said.length).toBeGreaterThan(0)
      for (const l of said) expect(l, key).not.toMatch(/やろ|へん|ほんま|ますね|ますか/)
    }
    for (const style of STYLES)
      for (const kind of ['netamise', 'grad_prelim', 'grad_final'] as const) {
        const k = make('fresh', style, 'tsukkomi', '岸辺')
        for (let n = 0; n < 30; n++) {
          k.stageHistory.length = 0
          k.counters.showcase = n
          expect(JSON.stringify(pickScenes(k, kind))).not.toContain('僕')
        }
      }
    // 女性の主人公でも、自分で選ぶコントの入りに「僕は」が出ない
    const f = make('fresh', 'conte', 'boke', '向井', 'female')
    for (const sc of pickScenes(f, 'grad_final')) if ('open' in sc) for (const o of sc.open) expect(o.text).not.toMatch(/僕|私は/)
  })

  it('入学式：鮫島が名乗り、灰原が門出を予告し、その年のライバルだけが1行出る', () => {
    for (const bg of BGS)
      for (const style of STYLES) {
        const s = make(bg, style, 'boke', bg === 'circle' ? '佐倉' : undefined)
        const v = STORIES.nyugaku.view(s, {})
        const text = v.lines.join('')
        expect(text).toContain('鮫島（笑い）')
        expect(text).toContain('門出')
        expect(text.includes('キャップ')).toBe(style === 'conte')
        expect(v.lines.length).toBeLessThanOrEqual(13)
        checkLines(all(v), `nyugaku ${bg} ${style}`, style)
      }
  })
})

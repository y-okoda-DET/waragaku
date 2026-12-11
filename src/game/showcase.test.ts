import { describe, expect, it } from 'vitest'
import { CARDS, CARD_BY_ID, FIRST_NETA, cardTopic, usable } from './data/cards'
import { createGame, doStage, drawCard, endEvents, sanitizeSave, setNetaCard } from './engine'
import { NETA, SLOTS, bandEdge, swapCost, crowdKata, isBored, isOhako, neriLabel, netaPoints, showcaseEdge, topicCard } from './neta'
import { Rng } from './rng'
import { CONTE_SCENES, KISHIBE_FURI, KISHIBE_REACT, TSUKKOMI_SCENES, WORD_SCENES, gradeConte, gradeRole, gradeWord, hintLine, pickScenes, rememberPicks, scenePool, scenePreview, showcaseCount, tsukkomiZones, wordHint, type ConteScene, type Scene, type TsukkomiScene, type WordScene } from './showcase'
import { STAGES, accidentRate, conditionWarning, performStage } from './stage'
import type { GameState, Role, StageKind, Style } from './types'

function base(role: Role = 'boke', style: Style = 'manzai'): GameState {
  const s = endEvents(createGame({ name: 'a', callName: 'a', background: 'salaryman', origin: 'local', role, style, hairColor: '#000', outfit: 'suit', seed: 3 }))
  return { ...s, pending: [], phase: 'event' }
}

describe('見せ場の中身', () => {
  it('どの山も24本以上あり、選択肢は シュール・王道・ベタ が1つずつ', () => {
    for (const pool of [WORD_SCENES, TSUKKOMI_SCENES, CONTE_SCENES]) expect(pool.length).toBeGreaterThanOrEqual(24)
    for (const sc of WORD_SCENES) expect(sc.options.map((o) => o.flavor).sort()).toEqual(['beta', 'oudou', 'shuru'])
    for (const sc of CONTE_SCENES) expect(sc.open.map((o) => o.flavor).sort()).toEqual(['beta', 'oudou', 'shuru'])
    for (const sc of [...WORD_SCENES, ...TSUKKOMI_SCENES]) expect(sc.conte).toBeUndefined()
  })

  it('同じ文の見せ場が2つ無く、自分のセリフに一人称を置いていない（相方が岸辺のときの言い換えのため）', () => {
    const keys = [...WORD_SCENES.map((s) => s.furi), ...TSUKKOMI_SCENES.map((s) => s.boke), ...CONTE_SCENES.map((s) => s.role)]
    expect(new Set(keys).size).toBe(keys.length)
    const mine = [...WORD_SCENES.flatMap((s) => s.options.map((o) => o.text)), ...TSUKKOMI_SCENES.map((s) => s.tsukkomi), ...CONTE_SCENES.flatMap((s) => [s.uke, ...s.open.map((o) => o.text)])]
    for (const line of mine) expect(line).not.toMatch(/僕|俺|わたし|あたし/)
    // 結果文やシェア文で「」に入れて引くので、見せ場の台詞の中のかぎかっこは『』にしてある
    for (const line of [...mine, ...WORD_SCENES.map((s) => s.furi), ...TSUKKOMI_SCENES.map((s) => s.boke), ...CONTE_SCENES.flatMap((s) => [s.role, s.ochi])]) expect(line).not.toMatch(/[「」]/)
  })

  it('相方が岸辺のとき、3択のフリと返しは標準語になる（関西弁のままの返しが1本も無い）', () => {
    // 返しは全部、読み替えの表にある。表に、今は無い文が残っていない
    const reacts = WORD_SCENES.flatMap((sc) => sc.options.map((o) => o.react.slice(1, -1)))
    for (const r of reacts) expect(KISHIBE_REACT[r], r).toBeTruthy()
    for (const k of Object.keys(KISHIBE_REACT)) expect(reacts, k).toContain(k)
    const furis = WORD_SCENES.map((sc) => sc.furi)
    for (const k of Object.keys(KISHIBE_FURI)) expect(furis, k).toContain(k)
    const kansai = /やねん|やろ|やん|へん|ええ|オカン|お前|すな|ねん|やないか|ほな|とる|や！|せえ|んかい|ちゃう|[うる]な！|[けれろえめ]！|わ！|(?<!です|ます)か！/
    for (const text of [...Object.values(KISHIBE_FURI), ...Object.values(KISHIBE_REACT)]) expect(text).not.toMatch(kansai)
    // 表に無いフリは、元の文のままで標準語として通る
    for (const f of furis.filter((x) => !KISHIBE_FURI[x])) expect(f).not.toMatch(/やった|してるん|るん？|やろ|らしいで|なあ$|たって$|ある？$/)
    // 舞台に出る見せ場に当たっている。相方の「僕」は「わたし」
    const kishibe = (s: GameState): GameState => ({ ...s, partner: { name: '岸辺', role: 'tsukkomi', blurb: '', stats: { ...s.stats }, skills: [], bond: 50 } })
    const sc = pickScenes(kishibe({ ...withTenkai(base('boke'), 'k_tendon'), netaShown: { k_tendon: 1 } }), 'netamise')[0] as WordScene
    expect(sc.furi).toBe('最近、何か買いました？')
    expect(sc.options.map((o) => o.react)).toEqual(['「どうやって買うんですか！」', '「干す前に、1回ぶら下がってください！」', '「いい子ですか！ ……お母さん、お好きですね！」'])
    expect(sc.options.map((o) => o.text)).toContain('オカンに、エプロン')
    for (const t of pickScenes(kishibe(withTenkai(base('tsukkomi'), 'k_noritsukkomi')), 'grad_final') as TsukkomiScene[]) expect(t.boke).not.toMatch(/僕/)
  })

  it('相方が早瀬のとき、3択のフリと返しから読点が抜ける', () => {
    const hayase = (s: GameState): GameState => ({ ...s, partner: { name: '早瀬', role: 'tsukkomi', blurb: '', stats: { ...s.stats }, skills: [], bond: 50 } })
    const sc = pickScenes(hayase(withTenkai(base('boke'), 'k_tendon')), 'grad_final') as WordScene[]
    for (const w of sc) for (const line of [w.furi, ...w.options.map((o) => o.react)]) expect(line).not.toMatch(/、/)
    // 自分のボケはそのまま
    expect(sc[1].options.map((o) => o.text)).toContain('オカンに、エプロン')
  })

  it('天丼の札は、誰が組んでも上から順に出る（初めての舞台は「好きな食べ物は？」「毎朝ジョギング」から）', () => {
    for (const name of ['a', 'たろう', '森']) {
      const b = base('boke')
      const t = base('tsukkomi')
      const named = (s: GameState): GameState => ({ ...withTenkai(s, 'k_tendon'), player: { ...s.player, name } })
      expect((pickScenes(named(b), 'netamise')[0] as WordScene).furi).toBe('好きな食べ物は？')
      expect((pickScenes({ ...named(b), netaShown: { k_tendon: 2 } }, 'netamise')[0] as WordScene).options[2].react).toBe('「ええ子か！ ……頼むからボケてくれ！」')
      expect((pickScenes(named(t), 'netamise')[0] as TsukkomiScene).boke).toMatch(/ジョギング/)
    }
    // どの回から見ても成り立つ文（「また」「も」「あと、」で前の回に寄りかからない）
    for (const sc of scenePool('k_tendon', 'word', 'manzai') as WordScene[]) for (const o of sc.options) expect(o.react).not.toMatch(/また/)
    for (const sc of scenePool('k_tendon', 'tsukkomi', 'manzai') as TsukkomiScene[]) expect(sc.boke).not.toMatch(/^あと、|山登りも/)
  })

  it('コントの主人公には、担当によらずコントの見せ場（入り・役・暗転）が出る', () => {
    expect(pickScenes(base('boke', 'conte'), 'netamise')[0]).toMatchObject({ kind: 'conte' })
    expect(pickScenes(base('tsukkomi', 'conte'), 'netamise')[0]).toMatchObject({ kind: 'conte' })
    expect(pickScenes(base('boke', 'manzai'), 'netamise')[0].conte).toBeUndefined()
  })
})

const STYLES = ['manzai', 'conte'] as const
const ROLES = ['boke', 'tsukkomi'] as const
const KINDS = Object.keys(STAGES) as StageKind[]
const tenkaiOf = (style: Style) => CARDS.filter((c) => c.slot === 'tenkai' && usable(c, style))
// 展開の札を持たせて、ネタ帳に組む
const withTenkai = (s: GameState, id: string): GameState => ({ ...s, cards: [...new Set([...s.cards, id])], neta: { ...s.neta, cards: { ...s.neta.cards, tenkai: id } } })
const onStage = (s: GameState, kind: StageKind): GameState => ({ ...s, phase: 'event', pending: [{ type: 'stage', kind }] })

describe('ネタ帳の札と見せ場', () => {
  it('どの札にも型と一言があり、展開の札には題材と、芸風ごとに3本以上の見せ場がある', () => {
    for (const c of CARDS) {
      expect(['oudou', 'shuru', 'beta']).toContain(c.kata)
      expect(c.blurb.length).toBeGreaterThan(5)
      expect('power' in c).toBe(false)
    }
    for (const style of STYLES) {
      // 漫才用・コント用に、展開の札が10枚ずつ。型は3つともある
      expect(tenkaiOf(style)).toHaveLength(10)
      expect(new Set(tenkaiOf(style).map((c) => c.kata)).size).toBe(3)
      for (const c of tenkaiOf(style)) {
        expect(cardTopic(c, style)).not.toBe(c.name)
        for (const kind of style === 'conte' ? (['conte'] as const) : (['word', 'tsukkomi'] as const)) expect(scenePool(c.id, kind, style).length).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('全部の展開の札 × 漫才・コント × ボケ・ツッコミ × 全部の舞台で、見せ場が作れる', () => {
    for (const style of STYLES)
      for (const role of ROLES)
        for (const c of tenkaiOf(style))
          for (const kind of KINDS) {
            const s = withTenkai(base(role, style), c.id)
            const want = style === 'conte' ? 'conte' : role === 'boke' ? 'word' : 'tsukkomi'
            const scenes = pickScenes(s, kind)
            expect(scenes).toHaveLength(showcaseCount(kind))
            for (const sc of scenes) {
              expect(sc.kind).toBe(want)
              // その札の見せ場から出ている
              expect(scenePool(c.id, want, style)).toContainEqual(sc)
            }
            if (scenes.length === 2) expect(scenes[0]).not.toEqual(scenes[1])
            expect(scenePreview(s, kind).length).toBeGreaterThan(5)
            // 点の計算と結果文まで通る
            const r = performStage(s, kind, new Rng(1), scenes.map(() => 'good' as const))
            expect(r.lines.some((l) => l.startsWith('見せ場'))).toBe(true)
            expect(r.neta?.tenkai).toBe(c.id)
          }
  })

  it('展開の札を替えると、見せ場のお題が替わる', () => {
    for (const style of STYLES)
      for (const role of ROLES) {
        const previews = new Set(tenkaiOf(style).map((c) => scenePreview(withTenkai(base(role, style), c.id), 'netamise')))
        expect(previews.size).toBe(10)
      }
    // コンビニ店員コントを組めば店、面接コントを組めば面接と会社
    const conte = base('boke', 'conte')
    expect((pickScenes(withTenkai(conte, 'k_konbini'), 'live')[0] as ConteScene).conte.place).toMatch(/コンビニ|カラオケ|試着室/)
    expect((pickScenes(withTenkai(conte, 'k_mensetsu'), 'live')[0] as ConteScene).conte.place).toMatch(/面接|会社|取調室/)
  })

  it('同じ札を舞台にかけ続けると、その札の見せ場が順に出る（一周するまで同じものは出ない）', () => {
    for (const style of STYLES)
      for (const role of ROLES) {
        let s = base(role, style)
        const id = s.neta.cards.tenkai!
        const len = scenePool(id, style === 'conte' ? 'conte' : role === 'boke' ? 'word' : 'tsukkomi', style).length
        const seen: Scene[] = []
        for (let i = 0; i < len; i++) {
          s = onStage(s, 'netamise')
          seen.push(pickScenes(s, 'netamise')[0])
          s = doStage(s, ['good'])
        }
        expect(new Set(seen).size).toBe(len)
        expect(s.netaUses?.[id]).toBe(len)
      }
  })

  it('自分の芸風で使えない札は、持てない・組めない・引かない', () => {
    for (const style of STYLES) {
      const s = base('boke', style)
      for (const id of s.cards) expect(usable(CARD_BY_ID[id], style)).toBe(true)
      const other = CARDS.find((c) => c.slot === 'tenkai' && c.style !== 'both' && c.style !== style)!
      // 持っていても組めない
      const t = { ...s, cards: [...s.cards, other.id] }
      expect(setNetaCard(t, 'tenkai', other.id)).toBe(t)
      // 枠の違う札も組めない
      expect(setNetaCard(s, 'tsukami', s.neta.cards.ochi!)).toBe(s)
      // 万一組まれていても、入学のときの札の題材でしのぐ（落ちない）
      const forced = { ...t, neta: { ...t.neta, cards: { ...t.neta.cards, tenkai: other.id } } }
      expect(topicCard(forced).id).toBe(FIRST_NETA[style].tenkai)
      expect(pickScenes(forced, 'grad_final')).toHaveLength(2)
      // ネタ作りで引く札は、使える札だけ。引き切ったら null
      const d = { ...s, cards: [...s.cards] }
      const rng = new Rng(5)
      for (let i = 0; i < 60; i++) {
        const c = drawCard(d, rng)
        if (!c) break
        expect(usable(c, style)).toBe(true)
      }
      expect(drawCard(d, rng)).toBeNull()
      expect(d.cards.length).toBe(CARDS.filter((c) => usable(c, style)).length)
    }
  })

  it('入学のときの札は、各枠にベタと王道が1枚ずつ。どの札も素点は同じ', () => {
    for (const style of STYLES) {
      const s = base('boke', style)
      for (const slot of SLOTS) {
        const katas = s.cards.map((id) => CARD_BY_ID[id]).filter((c) => c.slot === slot).map((c) => c.kata)
        expect(katas).toContain('beta')
        expect(katas).toContain('oudou')
      }
      expect(netaPoints(s, 'netamise').base).toBe(NETA.base * 3)
    }
  })
})

describe('札の型と客、練りと飽き', () => {
  it('客の好みに合う型の札は、1枚ごとに相性の点が付く', () => {
    const s = base()
    // 入学のときのネタは、3枚とも王道。講師（王道）には3枚、一般のお客さん（ベタ）には0枚合う
    expect(crowdKata('netamise')).toBe('oudou')
    expect(crowdKata('live')).toBe('shuru')
    expect(crowdKata('contest_manzai')).toBe('shuru')
    for (const k of ['sankou', 'tozai', 'grad_prelim', 'grad_final'] as const) expect(crowdKata(k)).toBe('beta')
    expect(FIRST_NETA.manzai).toEqual({ tsukami: 't_aisatsu', tenkai: 'k_shabekuri', ochi: 'o_kimetsukkomi' })
    expect(FIRST_NETA.conte).toEqual({ tsukami: 't_settei', tenkai: 'k_mensetsu', ochi: 'o_hanten' })
    // 展開の札は見せ場の題材そのものなので、合ったときの点が重い（展開＋6、ツカミ・オチ＋3）
    expect(netaPoints(s, 'netamise').fit).toBe(NETA.fitTenkai + NETA.fit * 2)
    expect(netaPoints(s, 'tozai').fit).toBe(0)
    const t = setNetaCard(s, 'tenkai', 'k_aruaru')
    expect(netaPoints(t, 'netamise').fit).toBe(NETA.fit * 2)
    expect(netaPoints(t, 'tozai').fit).toBe(NETA.fitTenkai)
    // 札を替えると完成度が下がる。題材（展開）を替えると−3、ツカミとオチは−1
    expect(t.neta.polish).toBe(s.neta.polish - NETA.swap)
    const u = setNetaCard(setNetaCard(t, 'tsukami', 't_jikoshoukai'), 'ochi', 'o_mouee')
    expect(u.neta.polish).toBe(t.neta.polish - NETA.swapSide * 2)
    expect([swapCost('tsukami'), swapCost('tenkai'), swapCost('ochi')]).toEqual([1, 3, 1])
    expect(netaPoints(u, 'tozai').fit).toBe(NETA.fitTenkai + NETA.fit * 2)
  })

  it('展開の札は舞台にかけるたびに練れて、3回で十八番。学院の中で続けてかけると飽きられる', () => {
    let s = base()
    const id = s.neta.cards.tenkai!
    expect(neriLabel(s, id)).toBe('おろしたて')
    expect(isBored(s, 'netamise')).toBe(false)
    s = doStage(onStage(s, 'netamise'), ['good'])
    expect(s.lastStage?.neta?.tenkai).toBe(id)
    expect(neriLabel(s, id)).toBe('練り1回')
    expect(netaPoints(s, 'tozai').neri).toBe(NETA.neri)
    // 直前の授業と同じ題材を、授業・寄席にかけると飽きられる。学院の外の舞台は飽きない
    expect(isBored(s, 'netamise')).toBe(true)
    expect(isBored(s, 'live')).toBe(true)
    expect(isBored(s, 'tozai')).toBe(false)
    expect(netaPoints(s, 'live').bored).toBe(-NETA.bored)
    const bored = performStage(s, 'live', new Rng(1), ['good'])
    expect(bored.lines.some((l) => l.includes('もうこのネタを知っている'))).toBe(true)
    expect(bored.why?.some((w) => w.label === 'ネタ帳' && w.text.includes('飽き'))).toBe(true)
    // 別の題材をはさめば、また掛けられる
    s = doStage(onStage(setNetaCard(s, 'tenkai', 'k_aruaru'), 'live'), ['good'])
    expect(isBored(setNetaCard(s, 'tenkai', id), 'netamise')).toBe(false)
    s = doStage(onStage(setNetaCard(s, 'tenkai', id), 'netamise'), ['good'])
    s = doStage(onStage(s, 'tozai'), ['good', 'good'])
    expect(isOhako(s, id)).toBe(true)
    expect(neriLabel(s, id)).toBe('十八番')
    expect(netaPoints(s, 'tozai').neri).toBe(NETA.neri * NETA.neriMax)
  })

  it('門出の決勝で、予選と同じ題材をかけると飽きられる', () => {
    let s = base()
    s = doStage(onStage(s, 'grad_prelim'), ['good', 'good'])
    expect(isBored(s, 'grad_final')).toBe(true)
    expect(netaPoints(s, 'grad_final').bored).toBeLessThan(-NETA.bored)
    expect(isBored(setNetaCard(s, 'tenkai', 'k_aruaru'), 'grad_final')).toBe(false)
  })

  it('極み「ネタの泉」があれば、おろしたての札でも十八番で、飽きられない', () => {
    let s = base()
    s = doStage(onStage(s, 'netamise'), ['good'])
    const izumi = { ...s, skills: [...s.skills, 'izumi'] }
    expect(isBored(izumi, 'netamise')).toBe(false)
    expect(isOhako(izumi, 'k_shabekuri')).toBe(true)
    expect(netaPoints(izumi, 'netamise').neri).toBe(NETA.neri * NETA.neriMax)
  })

  it('「ピンときた」は、発想力が高くても、その見せ場に効く札（ツカミ・オチ）が客に合う日だけ', () => {
    const t = { ...base(), stats: { ...base().stats, idea: 99 } }
    // 入学のときのツカミとオチは王道。講師（王道）の日は、最初の見せ場で光る
    expect(wordHint(t, 'netamise', showcaseEdge(t, 'netamise', 0, 1))).toBe(true)
    // ツカミとオチをベタの札にすると、講師の日は光らない
    const s = setNetaCard(setNetaCard(t, 'tsukami', 't_jikoshoukai'), 'ochi', 'o_mouee')
    expect(wordHint(s, 'netamise', showcaseEdge(s, 'netamise', 0, 1))).toBe(false)
    // 発想力が線に届かなければ、札が合っていても光らない
    expect(wordHint({ ...t, stats: { ...t.stats, idea: hintLine('netamise') - 1 } }, 'netamise', showcaseEdge(t, 'netamise', 0, 1))).toBe(false)
    // 大舞台：ツカミは1つ目、オチは2つ目の見せ場にだけ効く
    const e0 = showcaseEdge(s, 'tozai', 0, 2)
    const e1 = showcaseEdge(s, 'tozai', 1, 2)
    expect([e0.tsukami, e0.ochi, e1.tsukami, e1.ochi]).toEqual([true, false, false, true])
    // 手がかりが出るのは稽古の場（授業・寄席・合宿）だけ。外の本番は、札が合っていても光らない
    for (const k of ['sankou', 'tozai', 'grad_prelim', 'grad_final', 'contest_manzai'] as const) for (const i of [0, 1]) expect(wordHint(s, k, showcaseEdge(s, k, i, 2))).toBe(false)
    expect(wordHint(t, 'gasshuku', showcaseEdge(t, 'gasshuku', 0, 1))).toBe(true)
    // 札が合う日は、間・役・暗転の帯が広がり、飽きられた日は狭まる
    expect(bandEdge(e0)).toBeGreaterThan(1)
    expect(bandEdge({ tsukami: false, ochi: false, ohako: false, bored: true })).toBeLessThan(1)
    const sc = pickScenes(base('tsukkomi'), 'tozai')[0] as TsukkomiScene
    const z1 = tsukkomiZones(s, sc, 'tozai')
    const z2 = tsukkomiZones(s, sc, 'tozai', bandEdge(e0))
    expect(z2.great.to - z2.great.from).toBeGreaterThan(z1.great.to - z1.great.from)
  })
})

describe('古いセーブのネタ帳', () => {
  // 札に数字があった頃のセーブ：練りの記録が無く、芸風で使えない札も混じっている
  const old = (style: Style, cards: string[], neta: Record<string, string | null>) => {
    const raw = JSON.parse(JSON.stringify(base('boke', style))) as Record<string, unknown>
    delete raw.netaUses
    delete raw.netaShown
    delete raw.netaLast
    raw.cards = cards
    raw.neta = { cards: neta, polish: 40 }
    raw.stageHistory = [{ kind: 'netamise', score: 60, level: 2, lines: ['a'], showcase: ['good'] }]
    return raw
  }

  it('使えない札は代わりの札に替え、組んであった札が使えなければ入学のときの札に戻す', () => {
    // コントの主人公が、漫才向きの札（しゃべくり・「もうええわ」）を持ち、組んでいた
    const r = sanitizeSave(old('conte', ['t_jikoshoukai', 'k_shabekuri', 'o_mouee', 'k_konbini', 'o_hanten', 'k_intelli', 'kieta_fuda'], { tsukami: 't_jikoshoukai', tenkai: 'k_shabekuri', ochi: 'o_mouee' }))!.state
    for (const id of r.cards) expect(usable(CARD_BY_ID[id], 'conte')).toBe(true)
    expect(r.cards).toEqual(expect.arrayContaining(['k_konbini', 'k_mensetsu', 'o_shitsurei', 'o_hanten', 't_settei', 'k_kyousei']))
    expect(r.neta.cards).toEqual({ tsukami: 't_jikoshoukai', tenkai: 'k_mensetsu', ochi: 'o_hanten' })
    expect(r.netaUses).toEqual({})
    expect(r.netaLast).toBeNull()
    // そのまま舞台に立てて、札の記録も付く
    const next = doStage(onStage(r, 'grad_final'), ['great', 'good'])
    expect(next.lastStage?.neta?.tenkai).toBe('k_mensetsu')
    expect(next.netaUses).toEqual({ k_mensetsu: 1 })
    // 古い舞台の記録（札の欄なし）が混じっていても、門出の決勝の飽きの判定で落ちない
    expect(isBored(r, 'grad_final')).toBe(false)
  })

  it('組んであった札が今も使えるなら、そのまま残す。壊れた練りの記録は捨てる', () => {
    const raw = old('manzai', ['t_jikoshoukai', 'k_aruaru', 'o_mouee', 'k_wordsen', 'o_meta'], { tsukami: 't_jikoshoukai', tenkai: 'k_wordsen', ochi: 'o_meta' })
    raw.netaUses = { k_wordsen: 2, kieta_fuda: 3, k_aruaru: -1, __proto__x: 1, k_tendon: 'x' }
    raw.netaShown = 'x'
    raw.netaLast = 'kieta_fuda'
    const r = sanitizeSave(raw)!.state
    expect(r.neta.cards).toEqual({ tsukami: 't_jikoshoukai', tenkai: 'k_wordsen', ochi: 'o_meta' })
    expect(r.netaUses).toEqual({ k_wordsen: 2 })
    expect(r.netaShown).toEqual({})
    expect(r.netaLast).toBeNull()
    expect(pickScenes(r, 'netamise')[0].kind).toBe('word')
  })
})

describe('見せ場と結果のつながり', () => {
  const stage = (s: GameState, grades: ('great' | 'good' | 'miss')[], seed: number) => performStage(s, 'netamise', new Rng(seed), grades)

  it('ドッとシーンで、結果が平均1段階以上変わる', () => {
    // 能力と仕上がりの違う3人で比べる。札は客（講師）に合わない組み方にして、見せ場だけの差を見る
    // （3枚とも合う札だと、能力70の人は4月の授業ではシーンでもウケてしまい、差が詰まる）
    const cards = { tsukami: 't_jikoshoukai', tenkai: 'k_aruaru', ochi: 'o_mouee' }
    for (const v of [40, 55, 70]) {
      const s = { ...base(), neta: { cards, polish: v }, stats: { ...base().stats, word: v, idea: v, adlib: v, guts: v } }
      let diff = 0
      for (let seed = 1; seed <= 200; seed++) diff += stage(s, ['great'], seed).level - stage(s, ['miss'], seed).level
      expect(diff / 200).toBeGreaterThan(1)
    }
  })

  it('結果文で、見せ場で言った言葉を引用する', () => {
    const s = base()
    const scene = pickScenes(s, 'netamise')[0] as WordScene
    const best = scene.options.find((o) => gradeWord(s, 'netamise', o.flavor) === 'great')!
    rememberPicks(s, 'netamise', [{ grade: 'great', said: best.text }])
    const r = stage(s, ['great'], 1)
    expect(r.lines.some((l) => l.includes(`「${best.text}」`) && l.includes('客席が揺れた'))).toBe(true)
    // 覚えていなくても、見せ場の行は出る
    const m = stage(s, ['miss'], 1)
    expect(m.lines.some((l) => l.startsWith('見せ場'))).toBe(true)
  })

  it('ツッコミが遅れたら、遅れたと書かれる', () => {
    const s = base('tsukkomi')
    rememberPicks(s, 'netamise', [{ grade: 'miss', label: '間延び' }])
    const r = stage(s, ['miss'], 1)
    expect(r.lines.some((l) => l.includes('遅れて、笑いが死んだ'))).toBe(true)
  })

  it('doStage 経由でも見せ場の行が結果に残る', () => {
    const s = { ...base(), pending: [{ type: 'stage' as const, kind: 'netamise' as const }] }
    const r = doStage(s, ['great']).lastStage!
    expect(r.lines.some((l) => l.startsWith('見せ場'))).toBe(true)
  })
})

describe('体調と本番の事故', () => {
  it('体調が悪いほど事故が起きやすく、注意書きが出る', () => {
    const s = base()
    const good = { ...s, condition: 80 }
    const meh = { ...s, condition: 40 }
    const bad = { ...s, condition: 20 }
    expect(accidentRate(meh)).toBeGreaterThan(accidentRate(good))
    expect(accidentRate(bad)).toBeGreaterThan(accidentRate(meh))
    expect(conditionWarning(good)).toBeNull()
    expect(conditionWarning(meh)).toContain('体調')
    expect(conditionWarning(bad)).toContain('セリフが飛び')
  })

  it('体調のせいの事故は、結果文にそう書かれる', () => {
    const bad = { ...base(), condition: 20 }
    let hit = 0
    for (let seed = 1; seed <= 100; seed++) if (performStage(bad, 'netamise', new Rng(seed)).lines.some((l) => l.startsWith('体調の悪さがたたった'))) hit++
    expect(hit).toBeGreaterThan(10)
  })
})

describe('コントの見せ場', () => {
  it('入り・役・暗転の3つの山を合わせて出来が決まる', () => {
    expect(gradeConte(['great', 'great', 'good'])).toBe('great')
    expect(gradeConte(['great', 'miss', 'good'])).toBe('good')
    expect(gradeConte(['miss', 'good', 'miss'])).toBe('miss')
  })

  it('役のゲージは、外れた向きで「素が出た」か「やりすぎた」かが変わる', () => {
    expect(gradeRole(0.8, 0.1, 0.1).grade).toBe('great')
    expect(gradeRole(0.5, 0.4, 0.1).label).toBe('少し素が出た')
    expect(gradeRole(0.2, 0.1, 0.7).label).toBe('やりすぎた')
  })
})

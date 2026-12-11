import { describe, expect, it } from 'vitest'
import { TOTAL_TURNS, turnOf } from './data/calendar'
import { sanitizeAlbum, type Album } from './album'
import { bestLine, bestLineHead, bestLineText, momentOf, withMoments } from './bestLine'
import { createGame, doStage, endEvents, resolveStory, runWeek, sanitizeSave } from './engine'
import { buildEpilogue, fitForX, nextGoal, PIN_NOTE, shareWeight, totalScore } from './epilogue'
import { STORIES } from './events'
import { INVITE, nextInvite } from './invite'
import { namedSeats, ROSTER_SIZE, rosterView } from './roster'
import type { Scene } from './showcase'
import type { GameState, StageKind, StageMoment, StageResult } from './types'

type Opt = { background?: string; style?: 'manzai' | 'conte'; role?: 'boke' | 'tsukkomi' }
const start = (seed: number, o: Opt = {}) => createGame({ name: '山田太郎', callName: 'ヤマダ', background: o.background ?? 'fresh', origin: 'tokyo', role: o.role ?? 'boke', style: o.style ?? 'manzai', hairColor: '#333', outfit: 'parka', seed })

function drain(s: GameState, choice = 0): GameState {
  let guard = 0
  while (s.pending.length && guard++ < 60) {
    const ev = s.pending[0]
    if (ev.type === 'stage') s = doStage(s, ['good'])
    else {
      const view = STORIES[ev.key].view(s, ev.params ?? {})
      const n = view.choices?.length ?? 0
      s = resolveStory(s, n ? Math.min(choice, n - 1) : 0, view.input ? 'テストコンビ' : undefined)
    }
  }
  return s
}
const step = (s: GameState, i: number, choice = 0) => drain(endEvents(drain(runWeek(s, i % 3 === 0 ? { type: 'baito', kind: 'izakaya' } : { type: 'neta' }, { type: 'sleep' }), choice)), choice)
const outSet = (s: GameState) => new Set(rosterView(s).cells.filter((c) => c.out).map((c) => c.no))

describe('同期の名簿', () => {
  it('線の数は、どの週でも在籍数と合う。引いた線は消えない。自分には引かれない', () => {
    const runs: [number, Opt, number][] = [
      [1, {}, 0],
      [22, { style: 'conte', role: 'tsukkomi' }, 1],
      [333, { background: 'circle' }, 1],
      [4444, { background: 'salaryman', style: 'conte' }, 2],
      [55, { background: 'circle', style: 'conte' }, 0],
    ]
    for (const [seed, opt, choice] of runs) {
      let s = endEvents(drain(start(seed, opt)))
      let before = outSet(s)
      expect(before.size).toBe(0)
      for (let i = 0; i < 100 && s.phase !== 'result' && s.turn < TOTAL_TURNS; i++) {
        s = step(s, i, choice)
        const v = rosterView(s)
        expect(v.gone, `seed ${seed} turn ${s.turn}`).toBe(ROSTER_SIZE - s.classmates)
        expect(v.left).toBe(s.classmates)
        expect(v.cells.filter((c) => c.out).length).toBe(v.gone)
        // セーブに残っている線の数も同じ（画面の側で埋め合わせていない）
        expect(s.roster?.out.length).toBe(ROSTER_SIZE - s.classmates)
        const now = outSet(s)
        for (const no of before) expect(now.has(no), `線が消えた ${no}`).toBe(true)
        expect(now.has(v.me)).toBe(false)
        before = now
      }
      expect(s.turn).toBe(TOTAL_TURNS)
      expect(rosterView(s).left).toBe(s.classmates)
    }
  })

  it('読み込み直しても同じ名簿。同じ種なら同じ線', () => {
    let a = endEvents(drain(start(77)))
    let b = endEvents(drain(start(77)))
    for (let i = 0; i < 20; i++) {
      a = step(a, i)
      // b は毎週セーブを通す（JSON にして読み直す）
      b = step(sanitizeSave(JSON.parse(JSON.stringify(b)))!.state, i)
    }
    expect(rosterView(b)).toEqual(rosterView(a))
    expect(rosterView(JSON.parse(JSON.stringify(a)))).toEqual(rosterView(a))
    // 種が違えば、自分の番号か線の並びが変わる
    let c = endEvents(drain(start(78)))
    for (let i = 0; i < 20; i++) c = step(c, i)
    expect(JSON.stringify(rosterView(c).cells)).not.toBe(JSON.stringify(rosterView(a).cells))
  })

  it('入学式の両隣：右隣の鮫島は6月第3週のあと、左隣は8月の終わりに線が引かれる', () => {
    let s = endEvents(drain(start(9)))
    const seats = namedSeats(s)
    const me = seats.find((x) => x.id === 'me')!.no
    expect(seats.find((x) => x.id === 'samejima')!.no).toBe(me + 1)
    expect(seats.find((x) => x.id === 'tonari')!.no).toBe(me - 1)
    // 両隣は、同じ並びにいる（列の端をまたがない）
    expect(Math.floor((me - 2) / 20)).toBe(Math.floor(me / 20))
    for (let i = 0; i < 100 && s.turn < TOTAL_TURNS; i++) {
      const was = s.turn
      s = step(s, i)
      const v = rosterView(s)
      const same = v.named.find((x) => x.id === 'samejima')!
      const left = v.named.find((x) => x.id === 'tonari')!
      expect(same.out, `鮫島 turn ${was}→${s.turn}`).toBe(s.turn > turnOf(6, 3))
      expect(left.out).toBe(s.turn > turnOf(8, 4))
      if (same.out) expect(same.when).toBe('6月 第3週に辞めた')
      if (left.out) expect(left.when).toBe('8月 第4週に辞めた')
      // 相方候補とライバルには線が引かれない
      for (const x of v.named) if (!['samejima', 'tonari'].includes(x.id)) expect(x.out, x.name).toBe(false)
    }
    // 卒業のとき、両隣には線が引かれている（灰原の「両隣おらんようになる」）
    const end = rosterView(s)
    expect(end.cells[me - 2].out && end.cells[me].out).toBe(true)
  })

  it('大学お笑い：左隣が鮫島、右隣は佐倉。コントなら真壁、漫才なら御堂だけが名簿にいる', () => {
    const c = namedSeats(endEvents(drain(start(5, { background: 'circle' }))))
    const me = c.find((x) => x.id === 'me')!.no
    expect(c.find((x) => x.id === 'samejima')!.no).toBe(me - 1)
    expect(c.find((x) => x.id === 'sakura')!.no).toBe(me + 1)
    expect(c.some((x) => x.id === 'mido')).toBe(true)
    expect(c.some((x) => x.id === 'makabe')).toBe(false)
    const k = namedSeats(start(5, { style: 'conte' }))
    expect(k.some((x) => x.id === 'makabe')).toBe(true)
    expect(k.some((x) => x.id === 'mido')).toBe(false)
    // 番号は重ならない
    for (const list of [c, k]) expect(new Set(list.map((x) => x.no)).size).toBe(list.length)
  })

  it('古いセーブ（名簿を持たない）でも落ちず、線の数が合う。そのまま続きも遊べる', () => {
    let s = endEvents(drain(start(31)))
    for (let i = 0; i < 18; i++) s = step(s, i)
    const old = JSON.parse(JSON.stringify(s)) as GameState
    delete old.roster
    const loaded = sanitizeSave(old)!.state
    const v = rosterView(loaded)
    expect(v.gone).toBe(ROSTER_SIZE - loaded.classmates)
    expect(v.named.find((x) => x.id === 'samejima')!.out).toBe(true)
    expect(rosterView(loaded)).toEqual(v)
    let t = loaded
    let before = outSet(t)
    for (let i = 0; i < 100 && t.turn < TOTAL_TURNS; i++) {
      t = step(t, i)
      const now = outSet(t)
      expect(now.size).toBe(ROSTER_SIZE - t.classmates)
      for (const no of before) expect(now.has(no)).toBe(true)
      before = now
    }
    // 壊れた名簿（形が違う・番号が重なる）でも落ちない
    for (const bad of [{ seed: 'x', out: 'no' }, { seed: 3, out: [1, 1, 999, -4, 2.5, 7], at: [0] }, null, 5]) {
      const b = { ...JSON.parse(JSON.stringify(s)), roster: bad } as GameState
      expect(rosterView(b).gone).toBe(ROSTER_SIZE - b.classmates)
    }
  })
})

const word: Scene = { kind: 'word', furi: '将来の夢は？', options: [{ text: '定年退職', flavor: 'shuru', react: '「ゴールが早すぎるやろ！」' }, { text: 'お笑い芸人', flavor: 'oudou', react: '「……今なってるやん」' }] } as unknown as Scene
const tsukkomi: Scene = { kind: 'tsukkomi', boke: '玉ねぎを切ります。涙が出たら……それが隠し味です', tsukkomi: '入れるな！', center: 0.5 } as Scene
const conte: Scene = { kind: 'conte', conte: { place: '占いの館', me: '客', you: '占い師' }, open: [{ text: '（水晶玉を、自分で持ってくる）', flavor: 'shuru' }], role: 'あなたの前世は……', uke: 'それ、今世や！', ochi: '以上で鑑定は終わりです' } as unknown as Scene

const stage = (kind: StageKind, level: 0 | 1 | 2 | 3, moments?: StageMoment[]): StageResult => ({ kind, title: kind, score: 80, level, comment: '', lines: [], ...(moments ? { moments } : {}) })
const m = (grade: StageMoment['grade'], text: string): StageMoment => ({ grade, lines: [{ who: 'me', text }, { who: 'partner', text: `${text}かい！` }], partner: '向井' })
const withPartner = (s: GameState): GameState => ({ ...s, partner: { name: '向井', role: 'tsukkomi', blurb: '', stats: { ...s.stats }, skills: [], bond: 50 } })

describe('今年いちばんウケた一言', () => {
  const base = withPartner(start(3))

  it('見せ場の記録：漫才はボケとツッコミの1組、コントは設定と一言。ピンは自分の行だけ', () => {
    expect(momentOf(base, word, { grade: 'great', said: '定年退職' })).toEqual({ grade: 'great', partner: '向井', lines: [{ who: 'me', text: '定年退職' }, { who: 'partner', text: 'ゴールが早すぎるやろ！' }] })
    expect(momentOf(base, tsukkomi, { grade: 'great', label: 'ドンピシャ' })!.lines).toEqual([{ who: 'partner', text: '玉ねぎを切ります。涙が出たら……それが隠し味です' }, { who: 'me', text: '入れるな！' }])
    // コントは、設定と、相方のボケと、自分の受けの3行（ト書きつきの入りの一手は使わない）
    expect(momentOf(base, conte, { grade: 'great', said: '（水晶玉を、自分で持ってくる）', beats: ['great', 'good', 'great'] })!.lines).toEqual([{ who: 'setting', text: '占いの館のコント' }, { who: 'partner', text: 'あなたの前世は……' }, { who: 'me', text: 'それ、今世や！' }])
    // 相方がいない周のコントだけ、設定と一言（入りがドッなら入りの一手、そうでなければ受け）
    expect(momentOf({ ...base, partner: null }, conte, { grade: 'great', said: '（水晶玉を、自分で持ってくる）', beats: ['great', 'good', 'great'] })!.lines).toEqual([{ who: 'setting', text: '占いの館のコント' }, { who: 'me', text: '（水晶玉を、自分で持ってくる）' }])
    expect(momentOf({ ...base, partner: null }, conte, { grade: 'good', said: 'ここは占いの館です', beats: ['miss', 'great', 'great'] })!.lines[1]).toEqual({ who: 'me', text: 'それ、今世や！' })
    // 時間切れ・ツッコミそびれは、言っていないので残さない
    expect(momentOf(base, word, { grade: 'miss' })).toBeNull()
    expect(momentOf(base, tsukkomi, { grade: 'miss', label: 'ツッコミ忘れ' })).toBeNull()
    const pin = { ...base, partner: null }
    const solo = momentOf(pin, word, { grade: 'great', said: '定年退職' })!
    expect(solo.partner).toBeUndefined()
    expect(solo.lines).toEqual([{ who: 'setting', text: '将来の夢は？' }, { who: 'me', text: '定年退職' }])
    expect(momentOf(pin, tsukkomi, { grade: 'great', label: 'ドンピシャ' })!.lines.every((l) => l.who === 'me')).toBe(true)
  })

  it('舞台の記録に書き足す（順番が回ってこなかった舞台には書かない）', () => {
    const s = { ...base, stageHistory: [stage('netamise', 2)], lastStage: stage('netamise', 2) }
    const t = withMoments(s, [m('great', 'A'), null])
    expect(t.stageHistory[0].moments).toEqual([m('great', 'A')])
    expect(t.lastStage?.moments).toEqual([m('great', 'A')])
    expect(s.stageHistory[0].moments).toBeUndefined()
    const u = { ...base, stageHistory: [{ ...stage('netamise', 0), unseen: true }] }
    expect(withMoments(u, [m('great', 'A')])).toBe(u)
  })

  it('決め方：ドッがクスッより上。同じ出来なら 舞台の大きさ×客席の笑い。同点ならあとの舞台', () => {
    const pick = (h: StageResult[]) => bestLine({ ...base, stageHistory: h })
    // 小さい舞台のドッ ＞ 大きい舞台のクスッ
    expect(pick([stage('netamise', 1, [m('great', '小')]), stage('grad_final', 3, [m('good', '大')])])!.lines[0].text).toBe('小')
    // 同じドッなら、大きい舞台
    expect(pick([stage('grad_final', 2, [m('great', '決勝')]), stage('netamise', 3, [m('great', '授業')])])!.lines[0].text).toBe('決勝')
    // 同じ舞台の大きさなら、客席がより笑った回
    expect(pick([stage('live', 3, [m('great', '爆笑')]), stage('live', 1, [m('great', 'まばら')])])!.lines[0].text).toBe('爆笑')
    // 同点なら、あとの舞台
    expect(pick([stage('live', 2, [m('great', '先')]), stage('live', 2, [m('great', '後')])])!.lines[0].text).toBe('後')
    const b = pick([stage('grad_final', 3, [m('great', '決勝')])])!
    expect(b).toMatchObject({ stage: '「門出」決勝', sound: 'ドッカン', great: true, partner: '向井' })
    expect(pick([stage('live', 2, [m('great', 'x')])])!.sound).toBe('ドッ')
    // ドッが1つもない年は、クスッの中から。見出しは「ウケた」と言い切らない
    const good = pick([stage('live', 2, [m('good', 'クス'), m('miss', 'シーン')])])!
    expect(good).toMatchObject({ sound: 'クスッ', great: false })
    expect(bestLineHead(good)).toBe('今年いちばんマシやった一言')
    expect(bestLineHead(b)).toBe('今年いちばんウケた一言')
  })

  it('全部スベった年・記録のない古いセーブ・壊れた記録は、なし（落ちない）', () => {
    const pick = (h: unknown[]) => bestLine({ ...base, stageHistory: h as StageResult[] })
    expect(pick([stage('live', 0, [m('miss', 'a')]), stage('grad_prelim', 0, [m('miss', 'b')])])).toBeNull()
    expect(pick([stage('live', 2), stage('netamise', 3)])).toBeNull()
    expect(pick([])).toBeNull()
    expect(pick([{ ...stage('live', 2), moments: 'x' }, { ...stage('live', 2), moments: [null, { grade: 'great' }, { grade: 'great', lines: [] }, { grade: 'great', lines: [{ who: 'you', text: 'a' }] }] }])).toBeNull()
    const ep = buildEpilogue({ ...base, stageHistory: [stage('live', 0, [m('miss', 'a')])] })
    expect(ep.best).toBeNull()
    expect(ep.shareText).not.toContain('一言')
  })

  it('シェア文：一言が2行目に入る。Xの280字に収まる（長い名前・長い一言でも）', () => {
    const s: GameState = { ...base, comboName: 'ニッチモサッチモ', stageHistory: [stage('grad_final', 3, [{ grade: 'great', partner: '向井', lines: [{ who: 'me', text: '定年退職' }, { who: 'partner', text: 'ゴールが早すぎるやろ！' }] }])] }
    const ep = buildEpilogue(s)
    const lines = ep.shareText.split('\n')
    // 文が長いときは、舞台の名前（「門出」決勝）から落ちる。客席の音は残る
    expect(lines[1]).toBe('いちばんウケた一言：「定年退職」「ゴールが早すぎるやろ！」でドッカン')
    expect(ep.shareText).toContain('講師の寸評')
    expect(lines[lines.length - 2]).toBe('#ワラガク')
    expect(shareWeight(ep.shareText)).toBeLessThanOrEqual(280)
    // 画像にも文にも、URL は最後の1行だけ
    expect(ep.shareText.match(/https?:/g)?.length).toBe(1)

    const longLine: StageMoment = { grade: 'great', partner: '早瀬', lines: [{ who: 'partner', text: '観覧車は1周15分です。途中で降りたい方は……次の1周でお願いします' }, { who: 'me', text: '結局もう1周やないか！' }] }
    for (const name of ['山田', 'あ'.repeat(12), 'あ'.repeat(20)])
      for (const combo of ['', 'い'.repeat(12), 'い'.repeat(24)]) {
        const t: GameState = { ...base, player: { ...base.player, name }, comboName: combo, stageHistory: [stage('contest_manzai', 2, [longLine])] }
        const text = buildEpilogue(t).shareText
        expect(shareWeight(text), `${name}/${combo}`).toBeLessThanOrEqual(280)
        expect(text).toContain('#ワラガク')
      }
  })

  it('落とす順：能力の行 → 一言の舞台名 → 寸評 → 一言を短く → 一言の行（一言を落としたら、寸評と能力の行は入るだけ戻す）', () => {
    const best = { full: `いちばんウケた一言：${'あ'.repeat(40)}（舞台でドッ）`, mid: `いちばんウケた一言：${'あ'.repeat(40)}`, short: 'いちばんウケた一言：「あ」' }
    const head = '【ワラガク！卒業】テスト'
    const make = (pad: number) => fitForX([head, best.full, 'う'.repeat(pad), '講師の寸評「え」', '称号：お｜総合C', '発想B ワードC', '#ワラガク'], '発想B ワードC', best)
    // 文が長くなるにつれて、決めた順に落ちていく（0：全部ある → 4：一言を短く）。
    // 一言がどの形でも入らなくなったら、一言のない並びで詰め直す（5：能力の行つき → 6：寸評つき → 7：どちらもない）
    const withBest = (t: string) => (t.includes('発想B') ? 0 : t.includes(best.full) ? 1 : t.includes('講師の寸評') ? 2 : t.includes(best.mid) ? 3 : 4)
    const stageOf = (t: string) => (t.includes('いちばんウケた一言') ? withBest(t) : t.includes('発想B') ? 5 : t.includes('講師の寸評') ? 6 : 7)
    const seen: number[] = []
    for (let pad = 0; pad <= 110; pad++) {
      const text = make(pad)
      const st = stageOf(text)
      if (seen[seen.length - 1] !== st) seen.push(st)
      if (st < 7) expect(shareWeight(text), `pad ${pad}`).toBeLessThanOrEqual(280)
      expect(text).toContain('#ワラガク')
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 6, 7])
  })

  it('シェア文の1行：コントは設定のあとに、相方のボケと自分の受け', () => {
    const b = bestLine({ ...base, stageHistory: [stage('contest_conte', 3, [{ grade: 'great', partner: '堂島', lines: [{ who: 'setting', text: 'コンビニのコント' }, { who: 'partner', text: 'お箸は何膳おつけしますか？……300膳でよろしいですか？' }, { who: 'me', text: '何人で食うねん！' }] }])] })!
    expect(bestLineText(b).full).toBe('いちばんウケた一言：コンビニのコント「お箸は何膳おつけしますか？……300膳でよろしいですか？」「何人で食うねん！」でドッカン（コント頂）')
    expect(bestLineText(b).short).toBe('いちばんウケた一言：「何人で食うねん！」でドッカン')
  })

  it('シェア文の1行：相方のいないコントは「◯◯のコントで」', () => {
    const b = bestLine({ ...base, stageHistory: [stage('contest_conte', 2, [{ grade: 'great', partner: '岸辺', lines: [{ who: 'setting', text: '占いの館のコント' }, { who: 'me', text: '（水晶玉を、自分で持ってくる）' }] }])] })!
    expect(bestLineText(b).full).toBe('いちばんウケた一言：占いの館のコント（水晶玉を、自分で持ってくる）でドッ（コント頂）')
    expect(bestLineText(b).mid).toBe('いちばんウケた一言：占いの館のコント（水晶玉を、自分で持ってくる）でドッ')
    expect(bestLineText(b).short).toBe('いちばんウケた一言：（水晶玉を、自分で持ってくる）でドッ')
  })

  it('ピンで卒業した年は、次の目標に1行足す（点の計算は変えない）', () => {
    const s = { ...base, partner: null, flags: { ...base.flags, pin: true } }
    expect(nextGoal(s, totalScore(s))?.note).toBe(PIN_NOTE)
    expect(nextGoal(base, totalScore(base))?.note).toBeUndefined()
    expect(totalScore(s)).toBe(totalScore(base))
  })
})

describe('次の入学への誘い', () => {
  const album = (a: Partial<Album>): Album => ({ ...sanitizeAlbum({}), ...a })
  const fresh = withPartner(start(3))
  const all: Album = album({
    runs: 9,
    careers: ['fresh', 'circle', 'salaryman'],
    styles: ['manzai', 'conte'],
    partners: ['向井', '堂島', '岸辺', '早瀬', '佐倉', 'pin'],
    rivals: ['mido_promise', 'mido_warai', 'mido_win', 'makabe_sugao', 'makabe_promise', 'makabe_win'],
    skills: ['bakushou', 'kumi', 'izumi', 'tatakiage', 'meikonbi'],
  })

  it('はじめての卒業（漫才）：開いた経歴の1行と、コントの1行', () => {
    expect(nextInvite(album({ runs: 1, careers: ['fresh'], styles: ['manzai'], partners: ['向井'] }), fresh)).toEqual([INVITE.circle, INVITE.conte])
  })
  it('2回目の卒業で開いた経歴は、その経歴の1行が先', () => {
    const got = nextInvite(album({ runs: 2, careers: ['fresh', 'circle'], styles: ['manzai', 'conte'], partners: ['向井', '佐倉'] }), fresh)
    expect(got[0]).toBe(INVITE.salaryman)
    expect(got).toHaveLength(2)
  })
  it('コントで卒業したら、漫才の誘い。両方卒業したら出ない', () => {
    const conte = withPartner(start(3, { style: 'conte' }))
    expect(nextInvite(album({ runs: 3, careers: ['fresh', 'circle', 'salaryman'], styles: ['conte'], partners: ['向井'] }), conte)[0]).toBe(INVITE.manzai)
    const both = nextInvite(album({ runs: 3, careers: ['fresh', 'circle', 'salaryman'], styles: ['conte', 'manzai'], partners: ['向井'] }), conte)
    expect(both).not.toContain(INVITE.manzai)
    expect(both).not.toContain(INVITE.conte)
    expect(both[0]).toBe(INVITE.partner)
  })
  it('ピンで卒業した周は「次は、右隣に誰かを座らせる。」', () => {
    const pin = { ...fresh, partner: null }
    expect(nextInvite(album({ runs: 3, careers: ['fresh', 'circle', 'salaryman'], styles: ['conte', 'manzai'], partners: ['pin'] }), pin)[0]).toBe(INVITE.pin)
    // はじめての卒業がピンでも、1行目は右隣の話。2行目に開いた経歴
    expect(nextInvite(album({ runs: 1, careers: ['fresh'], styles: ['manzai'], partners: ['pin'] }), pin)).toEqual([INVITE.pin, INVITE.circle])
    // 相方と卒業した周には出ない
    expect(nextInvite(album({ runs: 3, careers: ['fresh', 'circle', 'salaryman'], styles: ['conte', 'manzai'], partners: ['pin', '向井'] }), fresh)).not.toContain(INVITE.pin)
  })
  it('古い記録（芸風・相方を持たない）でも落ちない。この周のぶんと、見た結末から補う', () => {
    const old = sanitizeAlbum({ runs: 4, careers: ['fresh', 'circle', 'salaryman'], rivals: ['makabe_sugao'], skills: [], routes: [] })
    expect(old.styles).toEqual([])
    expect(old.partners).toEqual([])
    const got = nextInvite(old, fresh)
    // 漫才は今回、コントは真壁の結末から、卒業済みと分かる
    expect(got).not.toContain(INVITE.conte)
    expect(got).not.toContain(INVITE.manzai)
    expect(got[0]).toBe(INVITE.partner)
    expect(nextInvite(sanitizeAlbum(null), fresh).length).toBeGreaterThan(0)
  })
  it('結末・極みが残っていれば、その数を言う。全部見た人には別の一言', () => {
    const left = nextInvite({ ...all, rivals: ['mido_promise'], skills: [] }, fresh)
    expect(left).toEqual([INVITE.rival('御堂', 2), INVITE.rival('真壁', 3)])
    expect(nextInvite({ ...all, skills: ['bakushou'] }, fresh)).toEqual([INVITE.kiwami(4)])
    expect(nextInvite(all, fresh)).toEqual([INVITE.done])
  })
  it('どの行も短い（2行で、1行は全角40字まで）', () => {
    for (const l of [INVITE.circle, INVITE.salaryman, INVITE.conte, INVITE.manzai, INVITE.pin, INVITE.partner, INVITE.solo, INVITE.rival('真壁', 3), INVITE.kiwami(5), INVITE.done]) expect(l.length).toBeLessThanOrEqual(40)
  })
})

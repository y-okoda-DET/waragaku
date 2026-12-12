// 自動で1年を何十回も遊ばせて、総合評価の分かれ方を見る（バランス調整用）
//   npx vite-node scripts/balance.ts [回数]            遊び方ごとの評価の分布（BG=circle|salaryman で経歴、POL=うまい,ふつう で遊び方を絞る）
//   npx vite-node scripts/balance.ts 80 q               点の分位
//   npx vite-node scripts/balance.ts 80 kiwami          極みの条件に使う数の分布
//   npx vite-node scripts/balance.ts 150 roles          担当・芸風ごとの点と、漫才ボケでドッが出せない舞台の数
//   npx vite-node scripts/balance.ts 80 extra           決め打ちの遊び方（観劇だけ・ネタ一筋・休みがち・札の入れ替え など）
//   npx vite-node scripts/balance.ts 100 routes         評価ごとの「卒業後1年」のルートと賞レースの結果
// 表の「バイトしかない」は、所持金が来週の家賃と食費に届かず、昼がバイトに固定される週の数。
// 見せ場の出来は乱数で決めるが、漫才ボケの3択だけはゲームと同じ上限（芸風と客が合わず、対応力も足りない舞台はドッなし）を掛ける
// 遊び方は3通り。「ふつう」は、体調とお金を見ながら満遍なくやる人のつもり
import { CARD_BY_ID, usable } from '../src/game/data/cards'
import { NETA, bandEdge, crowdKata, inHouse, isBored, netaPoints, showcaseEdge, usesOf } from '../src/game/neta'
import { KUMI, MEIKONBI, createGame, doStage, endEvents, resolveStory, runWeek, setNetaCard, weeklyNeed, type DayAction, type NightAction } from '../src/game/engine'
import { buildEpilogue, scoreParts } from '../src/game/epilogue'
import { STORIES } from '../src/game/events'
import { canGreatWord, showcaseCount, showcaseKind, wordHint } from '../src/game/showcase'
import { TUNING, gainWatch } from '../src/game/core'
import { GRAD_FINAL_RANK, GRAD_PRELIM_RANK, STAGES } from '../src/game/stage'
import { STAT_KEYS, STAT_LABEL, type CardSlot, type GameState, type StageKind } from '../src/game/types'

type Grade = 'great' | 'good' | 'miss'
type Policy = (s: GameState, week: number, r: () => number) => [DayAction, NightAction]

function contact(s: GameState): string | null {
  const c = s.seniors.filter((x) => s.flags[`contact_${x.id}`])
  return c.length ? c[s.turn % c.length].id : null
}

const night = (s: GameState, r: () => number): NightAction => {
  if (s.condition < 45) return { type: 'sleep' }
  if (s.motivation < 40) return { type: 'jikka' }
  const x = r()
  const sr = contact(s)
  if (x < 0.25 && sr) return { type: 'nomi', senior: sr }
  if (x < 0.45 && s.money > 8000) return { type: 'douki' }
  if (x < 0.65) return { type: 'netacho' }
  if (x < 0.75) return { type: 'egosa' }
  return { type: 'sleep' }
}

// 行事の選択肢の選び方。うまい人は、いちばん低い能力が上がる選択肢を選ぶ
type Chooser = (s: GameState, labels: string[], r: () => number) => number
const anyChoice: Chooser = (_s, labels, r) => Math.floor(r() * labels.length)
const lowFirst: Chooser = (s, labels, r) => {
  // 合宿は、払えるなら行く（うまい人は合宿費を貯めている）
  if (labels[0].startsWith('払って行く')) return s.money >= 40000 ? 0 : 1
  const order = [...STAT_KEYS].sort((a, b) => s.stats[a] - s.stats[b]).map((k) => STAT_LABEL[k])
  for (const name of order) {
    const i = labels.findIndex((h) => h.includes(name))
    if (i >= 0) return i
  }
  return anyChoice(s, labels, r)
}

// 低い能力を伸ばす昼の行動
const TRAIN: Record<string, DayAction['type']> = { idea: 'neta', word: 'kangeki', expr: 'jishuren', guts: 'jishulive', adlib: 'jishulive', stamina: 'jishuren' }

// 札選びの上手な人は、賞レースと寄席の客（シュール好み）に合う展開の札が無いうちは、ネタ作りで札を増やす
const wantCard = (s: GameState) => s.turn < 22 && (s.counters.neta ?? 0) < 6 && !s.cards.some((id) => CARD_BY_ID[id]?.slot === 'tenkai' && CARD_BY_ID[id].kata === 'shuru' && usable(CARD_BY_ID[id], s.player.style))
const cardDay = (s: GameState): DayAction => {
  const d = smartDay(s)
  return d.type !== 'rest' && d.type !== 'baito' && d.type !== 'awase' && wantCard(s) ? { type: 'neta' } : d
}
const smartDay = (s: GameState): DayAction => {
  if (s.condition < 35 && (s.counters.rest ?? 0) < 6) return { type: 'rest' }
  if (s.money < 15000 || (s.turn >= 8 && s.turn < 20 && s.money < 42000)) return { type: 'baito' }
  if (s.neta.polish < 55) return { type: 'awase' }
  const low = [...STAT_KEYS].sort((a, b) => s.stats[a] - s.stats[b])[0]
  return { type: TRAIN[low] } as DayAction
}
const smartNight = (s: GameState, w: number): NightAction => {
  if (s.condition < 65) return { type: 'sleep' }
  if (s.motivation < 65) return { type: 'jikka' }
  const sr = contact(s)
  if (sr && w % 2) return { type: 'nomi', senior: sr }
  return { type: 'netacho' }
}

// 本番前のネタ帳の組み方（札選びの上手・下手）
//   0：なんとなく。3回に1回、どこか1枚を適当に替える
//   1：入学のときの札のまま。たまに（3回に1回）展開だけ客に合わせる
//   2：ツカミ・展開・オチを客の好みに合わせる。飽きは半分くらい気づく
//   3：客との相性・練り・飽きを全部見る。門出に向けて、ベタの題材を授業と寄席で練っておく
type Deck = 0 | 1 | 2 | 3
const SLOT3: CardSlot[] = ['tsukami', 'tenkai', 'ochi']
const ownedOf = (s: GameState, slot: CardSlot) => s.cards.map((id) => CARD_BY_ID[id]).filter((c) => usable(c, s.player.style) && c.slot === slot)
function arrange(s: GameState, kind: StageKind, deck: Deck, r: () => number): GameState {
  const want = crowdKata(kind)
  if (deck === 0) {
    if (r() < 0.33) {
      const slot = SLOT3[Math.floor(r() * 3)]
      const own = ownedOf(s, slot)
      s = setNetaCard(s, slot, own[Math.floor(r() * own.length)].id)
    }
    return s
  }
  if (deck === 1) {
    if (r() < 0.33) {
      const fit = ownedOf(s, 'tenkai').find((c) => c.kata === want)
      if (fit) s = setNetaCard(s, 'tenkai', fit.id)
    }
    return s
  }
  // ツカミとオチ：客に合う札があれば入れる
  for (const slot of ['tsukami', 'ochi'] as const) {
    if (CARD_BY_ID[s.neta.cards[slot] ?? '']?.kata === want) continue
    const fit = ownedOf(s, slot).find((c) => c.kata === want)
    if (fit) s = setNetaCard(s, slot, fit.id)
  }
  // 展開：候補ごとに、札の点・3択でドッが出せるか・替える手間・（上手な人は）門出に向けた練りを見る
  const careful = deck === 3 || r() < 0.5
  const value = (id: string) => {
    const t = setNetaCard(s, 'tenkai', id)
    const pts = netaPoints(t, kind)
    let v = pts.base + pts.fit + pts.neri + (careful ? pts.bored : 0)
    if (showcaseKind(t) !== 'tsukkomi' && canGreatWord(t, kind) && (careful || !isBored(t, kind))) v += 5
    if (id !== s.neta.cards.tenkai) v -= 1
    // 一般のお客さん（三校・東西・門出）はベタ好み。学院の中の舞台で、ベタの題材を十八番まで練っておく
    if (deck === 3 && inHouse(kind) && CARD_BY_ID[id].kata === 'beta' && usesOf(t, id) <= NETA.ohako && !isBored(t, kind)) v += 5
    return v
  }
  const best = ownedOf(s, 'tenkai').map((c) => ({ id: c.id, v: value(c.id) })).sort((a, b) => b.v - a.v)[0]
  if (best) s = setNetaCard(s, 'tenkai', best.id)
  return s
}

// 札の効きを、見せ場の手ごたえに映す。帯が広い日はドッが出やすく、3択は「ピンときた」が出ればほぼ決まり、ドッの道が無い日は出ない
function showcaseGrades(s: GameState, kind: StageKind, r: () => number, hit: number): Grade[] {
  const n = showcaseCount(kind)
  const sk = showcaseKind(s)
  const can = canGreatWord(s, kind)
  return Array.from({ length: n }, (_, i) => {
    const e = showcaseEdge(s, kind, i, n)
    let h = hit
    if (sk === 'tsukkomi') h = Math.min(0.92, hit * bandEdge(e) ** 0.8)
    else if (sk === 'word') h = !can ? 0 : wordHint(s, kind, e) ? Math.max(hit, 0.9) : hit
    // コント：入り（3択）がドッでないと、役と暗転の両方がドッでないと届かない
    else h = Math.min(0.92, hit * (can ? (wordHint(s, kind, e, true) ? 1.15 : 1) : 0.55) * bandEdge(e, 'ochi') ** 0.4 * bandEdge(e, 'role') ** 0.4)
    const x = r()
    return x < h ? 'great' : x < h + 0.45 ? 'good' : 'miss'
  })
}

interface Player {
  plan: Policy
  choose: Chooser
  hit: number // 見せ場で「すごい」を出す割合
  deck: Deck // 札選びの上手さ
}

const POLICIES: Record<string, Player> = {
  // なんとなく選ぶ人
  きまぐれ: {
    plan: (s, _w, r) => {
      const all: DayAction['type'][] = ['neta', 'awase', 'jishuren', 'baito', 'jishulive', 'kangeki', 'tetsudai', 'rest']
      const t = s.money < 3000 ? 'baito' : all[Math.floor(r() * all.length)]
      const nights: NightAction[] = [{ type: 'sleep' }, { type: 'douki' }, { type: 'netacho' }, { type: 'egosa' }, { type: 'jikka' }]
      return [{ type: t } as DayAction, nights[Math.floor(r() * nights.length)]]
    },
    choose: anyChoice,
    hit: 0.2,
    deck: 0,
  },
  // 体調が落ちたら休み、お金が減ったらバイト。あとは満遍なく
  ふつう: {
    plan: (s, _w, r) => {
      let d: DayAction
      if (s.condition < 30) d = { type: 'rest' }
      else if (s.money < 15000) d = { type: 'baito' }
      else {
        const x = r()
        d = x < 0.22 ? { type: 'neta' } : x < 0.44 ? { type: 'awase' } : x < 0.62 ? { type: 'jishuren' } : x < 0.72 ? { type: 'baito' } : x < 0.82 ? { type: 'jishulive' } : x < 0.9 ? { type: 'kangeki' } : { type: 'tetsudai' }
      }
      return [d, night(s, r)]
    },
    choose: anyChoice,
    hit: 0.3,
    deck: 1,
  },
  // ふつうとうまいの間。半分くらいは考えて選ぶ
  まあまあ: {
    plan: (s, w, r) => (r() < 0.5 ? [smartDay(s), smartNight(s, w)] : POLICIES.ふつう.plan(s, w, r)),
    choose: (s, n, r) => (r() < 0.5 ? lowFirst(s, n, r) : anyChoice(s, n, r)),
    hit: 0.38,
    deck: 2,
  },
  // 体調とやる気を保ち、低い能力を狙って伸ばす。合宿費も早めに貯める
  うまい: { plan: (s, w) => [cardDay(s), smartNight(s, w)], choose: lowFirst, hit: 0.45, deck: 3 },
  // うまい人が、見せ場もよく決める
  すごくうまい: { plan: (s, w) => [cardDay(s), smartNight(s, w)], choose: lowFirst, hit: 0.65, deck: 3 },
}

// 直前の1周で数えたもの
let meta = { must: 0, cap: [0, 0], afford: 0 }
// 週ごとに差し込む操作（札の入れ替えなど）
let eachWeek: ((s: GameState) => GameState) | undefined

function play(seed: number, p: Player) {
  const policy = p.plan
  const hit = p.hit
  let x = seed * 9301 + 49297
  const r = () => ((x = (x * 9301 + 49297) % 233280) / 233280)
  const drain = (s: GameState) => {
    for (let g = 0; s.pending.length && g < 60; g++) {
      const ev = s.pending[0]
      if (ev.type === 'stage') {
        // 本番前にネタ帳を組む（札選びの上手さは遊び方ごと）
        s = arrange(s, ev.kind, DECK ?? p.deck, r)
        // 漫才のボケの3択は、客に合う返しを後押しするもの（芸風・札の型・対応力）が無い舞台ではドッが出せない（ゲームと同じ上限）
        const capped = showcaseKind(s) === 'word' && !canGreatWord(s, ev.kind)
        meta.cap[capped ? 1 : 0]++
        s = doStage(s, showcaseGrades(s, ev.kind, r, hit))
      }
      else {
        const v = STORIES[ev.key].view(s, ev.params ?? {})
        // 合宿の受付で、参加費を払えたか（行くかどうかは別）
        if (ev.key === 'gasshuku' && s.money >= 40000) meta.afford = 1
        s = resolveStory(s, v.choices.length ? p.choose(s, v.choices.map((c) => `${c.label}${c.hint ?? ''}`), r) : 0, v.input ? 'テスト' : undefined)
      }
    }
    return s
  }
  let s = endEvents(drain(createGame({ name: '山田', callName: 'ヤマダ', role: seed % 2 ? 'boke' : 'tsukkomi', style: seed % 3 ? 'manzai' : 'conte', seed, background: process.env.BG })))
  meta = { must: 0, cap: [0, 0], afford: 0 }
  for (let w = 0; s.phase !== 'result' && w < 100; w++) {
    // 画面で「今週はバイトしかない」になる週（来週の家賃と食費が払えない）
    if (s.money < weeklyNeed(s)) meta.must++
    if (eachWeek) s = eachWeek(s)
    const [d, n] = policy(s, w, r)
    s = drain(endEvents(drain(runWeek(s, d, n))))
  }
  return s
}

// DECK=0〜3 で、札選びの上手さだけを全員そろえて比べられる
const DECK = process.env.DECK !== undefined ? (Number(process.env.DECK) as Deck) : undefined
for (const k of ['base', 'fit', 'fitTenkai', 'neri', 'bored', 'swap', 'swapSide'] as const) if (process.env[`NETA_${k.toUpperCase()}`]) NETA[k] = Number(process.env[`NETA_${k.toUpperCase()}`])
// GEN=6 で、一般のお客さんの舞台（三校・東西・門出）の難しさと、門出の順位の真ん中の点を、まとめてずらして試せる
if (process.env.GEN) {
  const d = Number(process.env.GEN)
  for (const k of ['sankou', 'tozai', 'grad_prelim', 'grad_final'] as const) STAGES[k].difficulty += d
  GRAD_PRELIM_RANK.center += d
  GRAD_FINAL_RANK.center += d
}
if (process.env.INHOUSE) for (const k of ['netamise', 'live', 'gasshuku'] as const) STAGES[k].difficulty += Number(process.env.INHOUSE)
const pct = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)]
const N = Number(process.argv[2] ?? 40)
for (const k of ['action', 'event', 'bond', 'stage', 'growth'] as const) if (process.env[k.toUpperCase()]) TUNING[k] = Number(process.env[k.toUpperCase()])
// 秘蔵っ子の線も試せる（KUMI_LIKE=90 KUMI_RESPECT=80）
if (process.env.KUMI_LIKE) KUMI.like = Number(process.env.KUMI_LIKE)
if (process.env.KUMI_RESPECT) KUMI.respect = Number(process.env.KUMI_RESPECT)
if (process.env.MK_AWASE) MEIKONBI.awase = Number(process.env.MK_AWASE)
if (process.env.MK_DOKUDAN) MEIKONBI.dokudan = Number(process.env.MK_DOKUDAN)
// POL=うまい,ふつう のように、見る遊び方を絞れる
const ONLY = process.env.POL?.split(',')
for (const [name, player] of Object.entries(POLICIES)) {
  if (ONLY && !ONLY.includes(name)) continue
  {
    const ranks: Record<string, number> = {}
    let total = 0
    const stat: Record<string, number> = {}
    let broke = 0
    let sk = 0
    let bk = 0
    const kw: Record<string, number> = {}
    let fail = 0
    const totals: number[] = []
    const grads: number[] = []
    const sc: Record<string, number[]> = {}
    const lv = [0, 0, 0, 0]
    const pass = [0, 0]
    let baito = 0
    let must = 0
    let camp = 0
    let afford = 0
    let finals = 0
    let wins = 0
    const kl: Record<string, number[]> = {}
    const gr = [0, 0, 0]
    const routes: Record<string, number> = {}
    for (let i = 1; i <= N; i++) {
      const s = play(i, player)
      const ep = buildEpilogue(s)
      baito += (s.counters.baito ?? 0) / N
      must += meta.must / N
      if (s.flags.gasshuku_went) camp++
      afford += meta.afford
      if (s.gradRank && s.gradRank <= 8) finals++
      if (s.gradRank === 1) wins++
      routes[ep.route] = (routes[ep.route] ?? 0) + 1
      ranks[ep.rank] = (ranks[ep.rank] ?? 0) + 1
      total += ep.total
      totals.push(ep.total)
      grads.push(s.gradRank ?? 99)
      for (const h of s.stageHistory) {
        ;(sc[h.kind] ??= []).push(h.score)
        lv[h.level]++
        ;(kl[h.kind] ??= [0, 0, 0, 0])[h.level]++
        for (const g of h.showcase ?? []) gr[g === 'great' ? 0 : g === 'good' ? 1 : 2]++
        if (h.passed !== undefined) (pass[h.passed ? 1 : 0] += 1)
      }
      for (const k of STAT_KEYS) stat[k] = (stat[k] ?? 0) + s.stats[k] / N
      sk += s.skills.length / N
      if (s.skills.includes('bakushou')) bk++
      for (const id of ['izumi', 'tatakiage', 'meikonbi', 'kumi']) if (s.skills.includes(id)) kw[id] = (kw[id] ?? 0) + 1
      if (s.money < 0) broke++
      if (s.flags.kyusai || (s.counters.rest ?? 0) >= 8) fail++
    }
    const order = ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G']
    console.log(
      `${name}: 平均${Math.round(total / N)}点 ｜ ${order.map((k) => `${k}${ranks[k] ?? 0}`).join(' ')} ｜ ` +
        STAT_KEYS.map((k) => `${k}${Math.round(stat[k])}`).join(' ') +
        ` ｜ 特殊能力${sk.toFixed(1)}個 ｜ 爆笑請負人${bk} 秘蔵っ子${kw.kumi ?? 0} 泉${kw.izumi ?? 0} 叩き上げ${kw.tatakiage ?? 0} 名コンビ${kw.meikonbi ?? 0} /${N} ｜ 借金${broke} 出席不足${fail}`,
      `\n   点の幅 ${pct(totals, 0.1)}〜${pct(totals, 0.5)}〜${pct(totals, 0.9)} ｜ 卒業大会の順位 ${pct(grads, 0.1)}〜${pct(grads, 0.5)}〜${pct(grads, 0.9)}位`,
      `\n   舞台の出来 スベり${lv[0]} まばら${lv[1]} ウケ${lv[2]} 爆笑${lv[3]} ｜ 賞レース1回戦通過 ${pass[1]}/${pass[0] + pass[1]}`,
      `\n   舞台の点（真ん中） ` + Object.entries(sc).map(([k, v]) => `${k}${pct(v, 0.5)}`).join(' '),
      `\n   爆笑率 ` + Object.entries(kl).map(([k, v]) => `${k}${Math.round((v[3] / (v[0] + v[1] + v[2] + v[3])) * 100)}%`).join(' ') + ` ｜ 見せ場 ドッ${Math.round((gr[0] / Math.max(1, gr[0] + gr[1] + gr[2])) * 100)}%`,
      `\n   バイト${baito.toFixed(1)}週 ｜ 「バイトしかない」${must.toFixed(1)}週 ｜ 爆笑の割合${Math.round((lv[3] / (lv[0] + lv[1] + lv[2] + lv[3])) * 100)}% ｜ 合宿費を払えた${afford} 行った${camp} 門出の決勝${finals} 優勝${wins} /${N} ｜ 1年目 ` + Object.entries(routes).map(([k, v]) => `${k}${v}`).join(' '),
    )
  }
}

// 点数の内訳（ふつう）
if (process.argv[3] === 'detail') {
  const parts = { stats: 0, skills: 0, grad: 0, fans: 0, staff: 0, nskills: 0 }
  for (let i = 1; i <= N; i++) {
    const s = play(i, POLICIES['ふつう'])
    parts.stats += STAT_KEYS.reduce((a, k) => a + s.stats[k], 0) / N
    const ep = buildEpilogue(s)
    parts.grad += (s.gradRank === 1 ? 40 : s.gradRank && s.gradRank <= 8 ? 20 : s.gradRank && s.gradRank <= 20 ? 8 : 0) / N
    parts.fans += s.fans / 3 / N
    parts.staff += s.staffEval / 4 / N
    parts.nskills += s.skills.length / N
    parts.skills += (ep.total - 0) / N
  }
  parts.skills = parts.skills - parts.stats - parts.grad - parts.fans - parts.staff
  console.log(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v * 10) / 10])))
}

// 能力がどこで伸びたか（ふつう・うまい）。npx vite-node scripts/balance.ts 40 sources
if (process.argv[3] === 'sources') {
  for (const name of ['ふつう', 'うまい'] as const) {
    const by: Record<string, Record<string, number>> = {}
    gainWatch.on = (key, amount) => {
      const frame = (new Error().stack ?? '').split('\n').slice(2).find((l) => !l.includes('core.ts')) ?? ''
      const m = frame.match(/src\/game\/(\w+)\.ts/)
      const fn = frame.match(/at (\w+)/)?.[1] ?? '?'
      const src = m ? `${m[1]}${m[1] === 'engine' ? '.' + fn : ''}` : 'other'
      ;((by[src] ??= {})[key] = (by[src][key] ?? 0) + amount / N)
    }
    for (let i = 1; i <= N; i++) play(i, POLICIES[name])
    gainWatch.on = undefined
    console.log(`\n${name}：伸びた量の出どころ（1周あたり）`)
    for (const [src, v] of Object.entries(by).sort()) console.log(`  ${src.padEnd(22)} ` + STAT_KEYS.map((k) => `${k}${(v[k] ?? 0).toFixed(1).padStart(6)}`).join(' '))
  }
}


// 遊び方ごとの点の分位（区切りを決める用）
if (process.argv[3] === 'q') {
  for (const [name, player] of Object.entries(POLICIES)) {
    const t: number[] = []
    for (let i = 1; i <= N; i++) t.push(buildEpilogue(play(i, player)).total)
    console.log(name, [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => pct(t, q)).join(' / '))
  }
}

// 極みの条件に使う数の分布（取りやすさを決める用）
if (process.argv[3] === 'kiwami') {
  const BIG = ['tozai', 'grad_prelim', 'grad_final']
  for (const [name, player] of Object.entries(POLICIES)) {
    const rows: Record<string, number[]> = {}
    const put = (k: string, v: number) => (rows[k] ??= []).push(v)
    for (let i = 1; i <= N; i++) {
      const s = play(i, player)
      const c = (k: string) => s.counters[k] ?? 0
      put('大舞台の爆笑', s.stageHistory.filter((h) => BIG.includes(h.kind) && h.level === 3).length)
      put('爆笑', c('level3'))
      put('ネタ作り', c('neta'))
      put('ネタ合わせ', c('awase'))
      put('スベり', c('suberi'))
      put('梅組', c('ume'))
      put('松組', s.classRank === 'matsu' ? 1 : 0)
      put('相方', s.partner?.bond ?? 0)
      put('MVP', c('mvp'))
      put('1回戦通過', c('contestPass'))
      const has = (id: string) => s.skills.includes(id)
      put('叩き上げ(梅1)', has('suberikaeshi') && c('ume') >= 1 && s.classRank === 'matsu' && c('bigLevel3') >= 1 ? 1 : 0)
      put('叩き上げ(梅2)', has('suberikaeshi') && c('ume') >= 2 && s.classRank === 'matsu' && c('bigLevel3') >= 1 ? 1 : 0)
      put('名コンビ(合わせ抜き)', has('aikata') && (s.partner?.bond ?? 0) >= 100 && c('mvp') >= 1 ? 1 : 0)
      put('泉(鬼抜き)', has('ryousan') && c('neta') >= 15 ? 1 : 0)
      for (const id of ['ryousan', 'netacho_oni', 'suberikaeshi', 'aikata', 'honban', 'tsukami', 'kumi', 'bakushou']) put(id, s.skills.includes(id) ? 1 : 0)
    }
    console.log(`\n${name}`)
    for (const [k, v] of Object.entries(rows)) console.log(`  ${k.padEnd(12)} 平均${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)} ｜ ${pct(v, 0.1)}〜${pct(v, 0.5)}〜${pct(v, 0.9)}`)
  }
}

// 先輩との仲・認め・飲みの回数（秘蔵っ子の線を決める用）。npx vite-node scripts/balance.ts 80 seniors
if (process.argv[3] === 'seniors') {
  for (const name of ['ふつう', 'うまい', 'すごくうまい']) {
    const like: number[] = []
    const resp: number[] = []
    const nomi: number[] = []
    const sleep: number[] = []
    const pts: Record<string, number> = {}
    const sk: Record<string, number> = {}
    for (let i = 1; i <= N; i++) {
      const s = play(i, POLICIES[name])
      const best = [...s.seniors].sort((a, b) => Math.min(b.like, b.respect + 15) - Math.min(a.like, a.respect + 15))[0]
      like.push(best.like)
      resp.push(best.respect)
      nomi.push(s.counters.nomi ?? 0)
      sleep.push(s.condition)
      for (const p of scoreParts(s)) pts[p.label] = (pts[p.label] ?? 0) + p.value / N
      for (const id of s.skills) sk[id] = (sk[id] ?? 0) + 1
    }
    console.log(name, `仲 ${pct(like, 0.1)}〜${pct(like, 0.5)}〜${pct(like, 0.9)} ｜ 認め ${pct(resp, 0.1)}〜${pct(resp, 0.5)}〜${pct(resp, 0.9)} ｜ 飲み ${pct(nomi, 0.1)}〜${pct(nomi, 0.5)}〜${pct(nomi, 0.9)}回 ｜ 点の内訳 ` + Object.entries(pts).map(([k, v]) => `${k}${Math.round(v)}`).join(' '))
    console.log('   特殊能力 ' + Object.entries(sk).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v}`).join(' '))
  }
}

// 担当・芸風ごとの点（うまい）。見せ場の上限（漫才ボケの3択）が効いていないかを見る。npx vite-node scripts/balance.ts 120 roles
if (process.argv[3] === 'roles') {
  for (const name of ['ふつう', 'うまい', 'すごくうまい']) {
    const by: Record<string, number[]> = {}
    const cap = [0, 0]
    for (let i = 1; i <= N; i++) {
      const s = play(i, POLICIES[name])
      ;(by[`${s.player.style === 'manzai' ? '漫才' : 'コント'}${s.player.role === 'boke' ? 'ボケ' : 'ツッコミ'}`] ??= []).push(buildEpilogue(s).total)
      if (s.player.style === 'manzai' && s.player.role === 'boke') {
        cap[0] += meta.cap[0]
        cap[1] += meta.cap[1]
      }
    }
    console.log(name, Object.entries(by).map(([k, v]) => `${k} 平均${Math.round(v.reduce((a, b) => a + b, 0) / v.length)}（${v.length}周）`).join(' ｜ '), `｜ 漫才ボケでドッが出せない舞台 ${cap[1]}/${cap[0] + cap[1]}`)
  }
}

// 決め打ちの遊び方。極みに届く道があるか、得すぎる・損すぎる予定がないかを見る。npx vite-node scripts/balance.ts 80 extra
if (process.argv[3] === 'extra') {
  const must = (s: GameState) => s.money < weeklyNeed(s)
  const only = (t: DayAction['type']): Policy => (s, w) => [must(s) ? { type: 'baito' } : s.condition < 35 && (s.counters.rest ?? 0) < 6 ? { type: 'rest' } : ({ type: t } as DayAction), smartNight(s, w)]
  const EXTRA: Record<string, Player & { each?: (s: GameState) => GameState }> = {
    'うまい（基準）': POLICIES.うまい,
    'うまい＋札は入学のときのまま': { ...POLICIES.うまい, deck: 1 },
    'うまい＋札は客に合わせるだけ': { ...POLICIES.うまい, deck: 2 },
    // 所持金が2週ぶんの生活費を切ったら、固定される前に自分からバイトに入る人
    'うまい＋早めにバイト（3万円を切ったら）': { ...POLICIES.うまい, plan: (s, w) => [s.money < 30000 && !(s.condition < 35 && (s.counters.rest ?? 0) < 6) ? { type: 'baito' } : smartDay(s), smartNight(s, w)] },
    'うまい＋夜ふかし（体調50で寝る）': {
      ...POLICIES.うまい,
      plan: (s, w) => [smartDay(s), s.condition < 50 ? { type: 'sleep' } : s.motivation < 65 ? { type: 'jikka' } : contact(s) && w % 2 ? { type: 'nomi', senior: contact(s)! } : w % 4 === 0 && s.money > 20000 ? { type: 'douki' } : { type: 'netacho' }],
    },
    'うまい＋エゴサ（寝ない夜の半分）': { ...POLICIES.うまい, plan: (s, w) => [smartDay(s), s.condition < 65 ? { type: 'sleep' } : s.motivation < 65 ? { type: 'jikka' } : w % 2 ? { type: 'egosa' } : { type: 'netacho' }] },
    // ふつうの人が、合宿だけは狙う：8月から、育成画面の「合宿費：あと◯円」が消えるまでバイトを入れる
    'ふつう＋合宿費を貯める（8月から）': { ...POLICIES.ふつう, choose: (s, labels, r) => (labels[0].startsWith('払って行く') ? (s.money >= 40000 ? 0 : 1) : anyChoice(s, labels, r)), plan: (s, w, r) => (s.turn >= 14 && s.turn <= 19 && s.money < 40000 + (s.turn < 19 ? 15000 : 0) && s.condition >= 30 ? [{ type: 'baito' }, night(s, r)] : POLICIES.ふつう.plan(s, w, r)) },
    観劇だけ: { ...POLICIES.うまい, plan: only('kangeki') },
    自主練だけ: { ...POLICIES.うまい, plan: only('jishuren') },
    自主ライブだけ: { ...POLICIES.うまい, plan: only('jishulive') },
    'ネタ一筋（泉ねらい）': {
      ...POLICIES.うまい,
      plan: (s) => [must(s) ? { type: 'baito' } : s.condition < 35 && (s.counters.rest ?? 0) < 6 ? { type: 'rest' } : s.neta.polish < 30 ? { type: 'awase' } : { type: 'neta' }, s.condition < 55 ? { type: 'sleep' } : s.money > 12000 ? { type: 'douki' } : { type: 'netacho' }],
    },
    // 泉を狙いつつ、ほかは上手に遊ぶ人：鍛える週をネタ作りに回し（12回まで）、堂島と仲良くなるまで夜は同期と集まる
    'ネタ多め（泉ねらい・ほかは上手に）': {
      ...POLICIES.うまい,
      plan: (s, w) => {
        const d = smartDay(s)
        const day: DayAction = d.type !== 'rest' && d.type !== 'baito' && d.type !== 'awase' && (s.counters.neta ?? 0) < 12 ? { type: 'neta' } : d
        const n = smartNight(s, w)
        return [day, n.type !== 'sleep' && n.type !== 'jikka' && !s.skills.includes('netacho_oni') && s.money > 20000 ? { type: 'douki' } : n]
      },
    },
    '相方一筋（名コンビねらい）': {
      ...POLICIES.うまい,
      plan: (s, w) => [must(s) ? { type: 'baito' } : s.condition < 35 && (s.counters.rest ?? 0) < 6 ? { type: 'rest' } : (s.counters.awase ?? 0) < MEIKONBI.awase && w % 2 ? { type: 'awase' } : smartDay(s), smartNight(s, w)],
      choose: (s, labels, r) => {
        const i = labels.findIndex((h) => h.includes('相方との関係＋'))
        return i >= 0 ? i : lowFirst(s, labels, r)
      },
    },
    '休みがち（昼の4割を休む）': { ...POLICIES.うまい, plan: (s, w) => [must(s) ? { type: 'baito' } : w % 5 < 2 ? { type: 'rest' } : smartDay(s), s.condition < 45 ? { type: 'sleep' } : w % 2 ? { type: 'netacho' } : { type: 'douki' }] },
    '夜は全部寝る': { ...POLICIES.うまい, plan: (s) => [smartDay(s), { type: 'sleep' }] },
  }
  for (const [name, player] of Object.entries(EXTRA)) {
    // POL=相方,ネタ のように、名前の一部で絞れる
    if (ONLY && !ONLY.some((o) => name.includes(o))) continue
    let wins = 0
    const izumi: number[] = [] // 泉に届いた周の点
    const t: number[] = []
    const kw: Record<string, number> = {}
    let baito = 0
    let rest = 0
    let locked = 0
    let went = 0
    for (let i = 1; i <= N; i++) {
      eachWeek = player.each
      const s = play(i, player)
      eachWeek = undefined
      t.push(buildEpilogue(s).total)
      baito += (s.counters.baito ?? 0) / N
      rest += (s.counters.rest ?? 0) / N
      locked += meta.must / N
      if (s.flags.gasshuku_went) went++
      if (s.gradRank === 1) wins++
      for (const id of ['bakushou', 'kumi', 'izumi', 'tatakiage', 'meikonbi']) if (s.skills.includes(id)) kw[id] = (kw[id] ?? 0) + 1
      if (s.skills.includes('izumi')) izumi.push(t[t.length - 1])
    }
    console.log(`${name}: 平均${Math.round(t.reduce((a, b) => a + b, 0) / N)}点（${pct(t, 0.1)}〜${pct(t, 0.5)}〜${pct(t, 0.9)}）｜ バイト${baito.toFixed(1)} 「バイトしかない」${locked.toFixed(1)} 休む${rest.toFixed(1)} ｜ 爆笑請負人${kw.bakushou ?? 0} 秘蔵っ子${kw.kumi ?? 0} 泉${kw.izumi ?? 0} 叩き上げ${kw.tatakiage ?? 0} 名コンビ${kw.meikonbi ?? 0} ｜ 合宿に行った${went} 優勝${wins} /${N}${izumi.length ? ` ｜ 泉に届いた周の平均${Math.round(izumi.reduce((a, b) => a + b, 0) / izumi.length)}点` : ''}`)
  }
}

// 卒業後1年のルートが、評価ごとにどう分かれるか。npx vite-node scripts/balance.ts 200 routes
if (process.argv[3] === 'routes') {
  const table: Record<string, Record<string, number>> = {}
  const contest: Record<string, Record<string, number>> = {}
  for (const player of Object.values(POLICIES))
    for (let i = 1; i <= N; i++) {
      const ep = buildEpilogue(play(i, player))
      ;((table[ep.rank] ??= {})[ep.route] = (table[ep.rank][ep.route] ?? 0) + 1)
      const c = ep.months.map((m) => m.text.match(/(準々決勝|3回戦|2回戦|1回戦)敗退/)?.[1]).find(Boolean) ?? '-'
      ;((contest[ep.rank] ??= {})[c] = (contest[ep.rank][c] ?? 0) + 1)
    }
  for (const rank of ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G']) {
    if (!table[rank]) continue
    console.log(`${rank}: ` + Object.entries(table[rank]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v}`).join(' ') + ' ｜ 賞レース ' + Object.entries(contest[rank]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v}`).join(' '))
  }
}

// 卒業した状態を1つ書き出す（画面の確認用）。npx vite-node scripts/balance.ts 種 dump 出力先
if (process.argv[3] === 'dump') {
  const { writeFileSync } = await import('node:fs')
  writeFileSync(process.argv[4], JSON.stringify(play(N, POLICIES['すごくうまい'])))
}

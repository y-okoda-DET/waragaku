// ネタ帳の札と舞台のつながり。札の型と客の好み、展開の札の練り（十八番）と飽き
import { CARD_BY_ID, FIRST_NETA, KATA_LABEL, cardTopic, usable } from './data/cards'
import { has } from './core'
import { STAGES, type Audience } from './stage'
import type { Card, CardSlot, GameState, Kata, StageKind } from './types'

// 客層ごとの好みの型。講師は王道、寄席の身内と審査員はシュール、一般のお客さんはベタを買う
export const AUDIENCE_TASTE: Record<Audience, { lean: Kata; label: string; who: string }> = {
  teacher: { lean: 'oudou', label: '講師。型ができているかを見る（王道好み）', who: '講師' },
  uchiwa: { lean: 'shuru', label: '身内と芸人仲間。ひねったボケ好き（シュール好み）', who: '寄席の身内' },
  judge: { lean: 'shuru', label: '審査員。見たことのないボケを探す（シュール好み）', who: '審査員' },
  general: { lean: 'beta', label: '一般のお客さん。分かりやすさ第一（ベタ好み）', who: '一般のお客さん' },
}

// 札の点。どの札も素点は同じ。型が客に合えば相性、展開の札は舞台にかけるほど練りが乗り、続けてかけると飽きられる
export const NETA = {
  base: 5, // 札1枚の素点（3枚で15。札に数字があった頃の、入学のときの札より少し低い。相性と練りで上に行く）
  fit: 3, // 型が客の好みと同じツカミ・オチの札1枚につき
  fitTenkai: 6, // 型が客の好みと同じ展開の札（見せ場の題材そのものなので重い）
  neri: 2, // 展開の札を1回舞台にかけるごとに
  neriMax: 3, // 練りが乗る回数の上限（十八番で頭打ち）
  ohako: 3, // この回数から「十八番」
  bored: 6, // 飽きられたときの減点
  swap: 3, // 展開の札を替えると下がる完成度（題材を替えたら合わせ直す）
  swapSide: 1, // ツカミ・オチの札を替えると下がる完成度（入りと締めの差し替えは軽い）
}

export const SLOTS: CardSlot[] = ['tsukami', 'tenkai', 'ochi']
export const SLOT_LABEL: Record<CardSlot, string> = { tsukami: 'ツカミ', tenkai: '展開', ochi: 'オチ' }

export function crowdKata(kind: StageKind): Kata {
  return AUDIENCE_TASTE[STAGES[kind].audience].lean
}

export function netaCard(state: GameState, slot: CardSlot): Card | null {
  const id = state.neta.cards[slot]
  return (id && CARD_BY_ID[id]) || null
}

// 見せ場の題材になる展開の札。組んでいない・使えない札のときは、入学のときの札の題材でしのぐ
export function topicCard(state: GameState): Card {
  const card = netaCard(state, 'tenkai')
  return usable(card ?? undefined, state.player.style) ? card! : CARD_BY_ID[FIRST_NETA[state.player.style].tenkai]
}

// その枠の札の型が、今日の客の好みに合っているか
export function fits(state: GameState, slot: CardSlot, kind: StageKind): boolean {
  return netaCard(state, slot)?.kata === crowdKata(kind)
}

// 展開の札を舞台にかけた回数
export function usesOf(state: GameState, id: string | null | undefined): number {
  return (id && state.netaUses?.[id]) || 0
}

// 十八番：3回以上舞台にかけた展開の札。極み「ネタの泉」があれば、おろしたての札でも仕上がっている
export function isOhako(state: GameState, id: string | null | undefined = state.neta.cards.tenkai): boolean {
  return !!id && (usesOf(state, id) >= NETA.ohako || has(state, 'izumi'))
}

const IN_HOUSE: StageKind[] = ['netamise', 'live']
export const inHouse = (kind: StageKind) => IN_HOUSE.includes(kind)

// 飽き：学院の中の舞台（授業・寄席）で、直前の学院の中の舞台と同じ題材。門出の決勝で、予選と同じ題材
export function isBored(state: GameState, kind: StageKind, id: string | null | undefined = state.neta.cards.tenkai): boolean {
  if (!id || has(state, 'izumi')) return false
  if (inHouse(kind)) return state.netaLast === id
  if (kind === 'grad_final') {
    const prelim = [...state.stageHistory].reverse().find((r) => r.kind === 'grad_prelim')
    return prelim?.neta?.tenkai === id
  }
  return false
}

// 型が客に合ったときの点（枠ごと）と、札を替える手間（枠ごと）
export const fitOf = (slot: CardSlot) => (slot === 'tenkai' ? NETA.fitTenkai : NETA.fit)
export const swapCost = (slot: CardSlot) => (slot === 'tenkai' ? NETA.swap : NETA.swapSide)

export interface NetaPoints {
  base: number
  fit: number
  neri: number
  bored: number
  total: number
}

// ネタ帳の点。舞台の点の「ネタ」の部分
export function netaPoints(state: GameState, kind: StageKind): NetaPoints {
  const base = SLOTS.filter((s) => netaCard(state, s)).length * NETA.base
  const fit = SLOTS.filter((s) => fits(state, s, kind)).reduce((a, s) => a + fitOf(s), 0)
  const id = state.neta.cards.tenkai
  const neri = id ? (has(state, 'izumi') ? NETA.neriMax : Math.min(usesOf(state, id), NETA.neriMax)) * NETA.neri : 0
  // 門出の決勝で予選と同じ題材は、客席の全員がさっき見たばかり（倍の減点）
  const bored = isBored(state, kind) ? -NETA.bored * (kind === 'grad_final' ? 2 : 1) : 0
  return { base, fit, neri, bored, total: base + fit + neri + bored }
}

// 展開の札の練り具合を、ひとことで
export function neriLabel(state: GameState, id: string): string {
  if (isOhako(state, id)) return '十八番'
  const n = usesOf(state, id)
  // ネタ作りで書き直したぶんも入るので「舞台◯回」とは言わない
  return n === 0 ? 'おろしたて' : `練り${n}回`
}

// 札が見せ場のどこに効くか。ツカミは最初の見せ場、オチは最後の見せ場、展開の練りと飽きは全部の見せ場
export interface Edge {
  tsukami: boolean // ツカミの型が客に合い、この見せ場に効いている
  ochi: boolean // オチの型が客に合い、この見せ場に効いている
  ohako: boolean
  bored: boolean
}

export function showcaseEdge(state: GameState, kind: StageKind, index: number, count: number): Edge {
  const bored = isBored(state, kind)
  return {
    tsukami: index === 0 && fits(state, 'tsukami', kind),
    ochi: index === count - 1 && fits(state, 'ochi', kind),
    ohako: !bored && isOhako(state),
    bored,
  }
}

// 間・役・暗転の帯の広がり。part：どの札の効きを数えるか（コントは、入り＝ツカミ／役＝展開／暗転＝オチ）
export function bandEdge(e: Edge, part: 'all' | 'role' | 'ochi' = 'all'): number {
  let m = 1
  if (part === 'all' && e.tsukami) m *= 1.25
  if (part !== 'role' && e.ochi) m *= 1.25
  if (e.ohako) m *= 1.15
  if (e.bored) m *= 0.8
  return Math.min(1.5, m)
}

// 帯が広い・狭い理由を、見せ場の画面に1行で
export function edgeNote(e: Edge, part: 'all' | 'role' | 'ochi' = 'all'): string | null {
  const why: string[] = []
  if (part === 'all' && e.tsukami) why.push('ツカミが客に合った')
  if (part !== 'role' && e.ochi) why.push('オチが客に合った')
  if (e.ohako) why.push('十八番')
  if (e.bored) return '飽きられている：帯が狭い'
  return why.length ? `${why.join('・')}：帯が広い` : null
}

// 本番前とネタ帳に出す、札の読み。型・客との相性・（展開なら）題材と練り
export function cardRead(state: GameState, card: Card, kind?: StageKind): { kata: string; fit: boolean; topic?: string; neri?: string; bored?: boolean } {
  const tenkai = card.slot === 'tenkai'
  return {
    kata: KATA_LABEL[card.kata],
    fit: !!kind && card.kata === crowdKata(kind),
    ...(tenkai ? { topic: cardTopic(card, state.player.style), neri: neriLabel(state, card.id), bored: !!kind && isBored(state, kind, card.id) } : {}),
  }
}

// 新しい札を手に入れたときの紹介。週の記録に3行で出す（何の札か／型と、向く客／札の一言）
export function cardIntro(card: Card, style: GameState['player']['style']): string[] {
  const where = card.slot === 'tenkai' ? `展開の札。見せ場の題材は「${cardTopic(card, style)}」。` : card.slot === 'tsukami' ? 'ツカミの札。最初の見せ場に効く。' : 'オチの札。最後の見せ場に効く。'
  const who = Object.values(AUDIENCE_TASTE).filter((t) => t.lean === card.kata).map((t) => t.who).join('と')
  // 名前がかぎかっこで始まる札（「もうええわ」）は、かぎを重ねない
  const name = card.name.startsWith('「') ? card.name : `「${card.name}」`
  return [`${name}は、${where}`, `型は${KATA_LABEL[card.kata]}。${who}に向く。`, card.blurb]
}

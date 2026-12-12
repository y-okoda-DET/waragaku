import type { GameState, PendingEvent, StatKey } from './types'
import { BACKGROUND_BY_ID } from './data/backgrounds'

export const clamp = (v: number, min = 0, max = 100) => Math.max(min, Math.min(max, v))

export function has(state: GameState, skill: string): boolean {
  return state.skills.includes(skill)
}

export function addSkill(state: GameState, skill: string, log: string): void {
  if (has(state, skill)) return
  state.skills.push(skill)
  // 途中で消えたクセも、卒業アルバムには残す
  state.counters[`got_${skill}`] = 1
  state.weekLog.push(log)
}

export function removeSkill(state: GameState, skill: string, log: string): void {
  if (!has(state, skill)) return
  state.skills = state.skills.filter((s) => s !== skill)
  state.weekLog.push(log)
}

// 能力の伸びの倍率。バランス調整用（scripts/balance.ts で探る）
// action：昼夜の行動、event：決まった行事の選択肢、bond：人間関係の発展イベント、stage：舞台
// 自分で選んだ行動で伸びるほど、遊び方で差がつく
// growth：経歴の「伸びしろ」1つぶんの倍率の上乗せ（高校卒業は伸びしろ2）
// action 0.90：入学時の札を王道にし、大舞台（三校・東西・門出）の線を上げたぶんを戻してある。高校卒業の平均は、ふつう508・まあまあ564・うまい603・すごくうまい627（160周）
// event 1.12：秘蔵っ子を絞り、大舞台を難しくしたぶん下がった点を、決まった行事の選択肢の伸びで戻してある（どの経歴にも同じだけ効く）
export const TUNING = { action: 0.9, event: 1.12, bond: 1, stage: 1, growth: 0.18 }

let gainScale = 1
export function withGainScale<T>(k: number, f: () => T): T {
  const prev = gainScale
  gainScale = k
  try {
    return f()
  } finally {
    gainScale = prev
  }
}

// やる気・体調・クラスで伸び方が変わる
export function growthMultiplier(state: GameState): number {
  let m = 0.6 + state.motivation / 125
  if (state.condition < 30) m *= 0.5
  if (state.classRank === 'ume' && has(state, 'zassou')) m *= 1.3
  return m
}

// バランス調整用：能力がどこでどれだけ伸びたかを数える（scripts/balance.ts）
export const gainWatch: { on?: (key: StatKey, amount: number) => void } = {}

export function gain(state: GameState, key: StatKey, base: number): number {
  const before = state.stats[key]
  let amount = base * gainScale * growthMultiplier(state)
  if (key === 'expr' && has(state, 'gekidan')) amount *= 1.3
  if (key === 'idea' && has(state, 'kansatsu')) amount *= 1.3
  if (before >= 70) amount *= 0.5
  // 経歴の伸びしろは倍率で効かせる（一律の足し算だと、舞台に立つだけの＋0.1まで＋0.7になり、何を選んでも同じだけ伸びてしまう）
  const growth = BACKGROUND_BY_ID[state.player.background]?.growth ?? 0
  amount *= 1 + growth * TUNING.growth
  state.stats[key] = clamp(Math.round((before + amount) * 10) / 10)
  gainWatch.on?.(key, state.stats[key] - before)
  return state.stats[key] - before
}

export function count(state: GameState, key: string, by = 1): number {
  state.counters[key] = (state.counters[key] ?? 0) + by
  return state.counters[key]
}

export function push(state: GameState, ev: PendingEvent): void {
  state.pending.push(ev)
}

export function story(state: GameState, key: string, params?: Record<string, string | number>): void {
  state.pending.push({ type: 'story', key, params })
}

// 相方の共通セリフは関西弁で書いてある。標準語で一人称「わたし」の岸辺のときだけ、標準語の言い方に差し替える
// 早瀬は読点を打たずにしゃべるので、関西弁の文から「、」だけ抜く
export const kk = (name: string | undefined, kansai: string, std: string): string => (name === '岸辺' ? std : name === '早瀬' ? kansai.replace(/、/g, '') : kansai)
// 早瀬（早口で読点が少ない）の言い方も分けたいときに使う。早瀬の分がなければ、関西弁の文から「、」を抜く
export const pv = (name: string | undefined, kansai: string, kishibe: string, hayase?: string): string => (name === '岸辺' ? kishibe : name === '早瀬' ? (hayase ?? kansai.replace(/、/g, '')) : kansai)

// 呼ばれ方に「くん」「ちゃん」などがもう付いているときは、敬称を重ねない（「ヤマちゃんくん」にしない）
export const honor = (call: string, suffix: string): string => (/(くん|君|ちゃん|さん|様|氏|たん)$/.test(call) ? call : call + suffix)

export function yen(n: number): string {
  return `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('ja-JP')}円`
}

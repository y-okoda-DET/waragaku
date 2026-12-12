// 今年いちばんウケた一言。舞台の見せ場で実際に言った一言と返しを、舞台の記録（stageHistory）に残し、
// 卒業のときに1組だけ選んで、通信簿・シェア文・シェア画像に出す
import type { Scene, ShowcasePick } from './showcase'
import type { GameState, StageKind, StageMoment, StageResult } from './types'

const strip = (t: string) => t.replace(/^「/, '').replace(/」$/, '')

// 見せ場1つぶんを、2行（コントは設定を入れて3行）までの記録にする
// ・漫才のボケ：自分のボケと、相方のツッコミ
// ・漫才のツッコミ：相方のボケと、自分のツッコミ
// ・コント：設定（場所）と、相方のボケ、自分の受け（その場面でいちばん笑える1組。ト書きつきの入りの一手は、文だけでは笑いにくいので使わない）
//   相方がいない周のコントだけ、設定と一言（入りがドッなら入りの一手、そうでなければ受け）
// ・ピン：返す相方がいないので、フリも一言も自分の行にする
export function momentOf(state: GameState, scene: Scene, pick: ShowcasePick): StageMoment | null {
  const partner = state.partner?.name
  const other: 'partner' | 'me' = partner ? 'partner' : 'me'
  const base = { grade: pick.grade, ...(partner ? { partner } : {}) }
  if (scene.kind === 'word') {
    const opt = scene.options.find((o) => o.text === pick.said)
    if (!pick.said || !opt) return null
    return partner ? { ...base, lines: [{ who: 'me', text: pick.said }, { who: 'partner', text: strip(opt.react) }] } : { ...base, lines: [{ who: 'setting', text: scene.furi }, { who: 'me', text: pick.said }] }
  }
  if (scene.kind === 'tsukkomi') {
    // ツッコミそびれた回は、一言を言っていない
    if (pick.label === 'ツッコミ忘れ') return null
    return { ...base, lines: [{ who: other, text: scene.boke }, { who: 'me', text: scene.tsukkomi }] }
  }
  if (partner) return { ...base, lines: [{ who: 'setting', text: `${scene.conte.place}のコント` }, { who: 'partner', text: scene.role }, { who: 'me', text: scene.uke }] }
  const openHit = pick.beats?.[0] === 'great' && !!pick.said
  return { ...base, lines: [{ who: 'setting', text: `${scene.conte.place}のコント` }, { who: 'me', text: openHit ? pick.said! : scene.uke }] }
}

export function momentsOf(state: GameState, scenes: Scene[], picks: ShowcasePick[]): (StageMoment | null)[] {
  return picks.map((p, i) => (scenes[i] ? momentOf(state, scenes[i], p) : null))
}

// いま終わった舞台の記録に、見せ場の一言を書き足す（App から、舞台の処理のすぐあとに呼ぶ）
export function withMoments(next: GameState, moments: (StageMoment | null)[]): GameState {
  const list = moments.filter((m): m is StageMoment => !!m)
  const last = next.stageHistory[next.stageHistory.length - 1]
  if (!list.length || !last || last.unseen) return next
  const stageHistory = [...next.stageHistory.slice(0, -1), { ...last, moments: list }]
  return { ...next, stageHistory, lastStage: next.lastStage ? { ...next.lastStage, moments: list } : next.lastStage }
}

// 舞台の大きさ。大きい舞台でウケた一言ほど、その年の一言になる
const STAGE_SIZE: Record<StageKind, number> = {
  netamise: 1,
  live: 2,
  gasshuku: 2,
  sankou: 3,
  tozai: 3,
  contest_conte: 4,
  contest_manzai: 4,
  grad_prelim: 5,
  grad_final: 6,
}

// シェア文と画像に出す短い舞台名
const STAGE_NAME: Record<StageKind, string> = {
  netamise: 'ネタ見せ',
  live: '寄席「ほやほや」',
  gasshuku: '合宿の発表会',
  sankou: '三校対抗戦',
  tozai: '東西寄席合戦',
  contest_conte: 'コント頂',
  contest_manzai: '漫才天下一',
  grad_prelim: '「門出」予選',
  grad_final: '「門出」決勝',
}

export interface BestLine {
  lines: StageMoment['lines']
  partner?: string
  stage: string // どの舞台か（短い名前）
  sound: 'ドッカン' | 'ドッ' | 'クスッ'
  great: boolean
}

const okMoment = (m: unknown): m is StageMoment => {
  if (typeof m !== 'object' || m === null) return false
  const x = m as Partial<StageMoment>
  return (x.grade === 'great' || x.grade === 'good' || x.grade === 'miss') && Array.isArray(x.lines) && x.lines.length >= 1 && x.lines.length <= 3 && x.lines.every((l) => !!l && typeof l.text === 'string' && l.text.length > 0 && (l.who === 'me' || l.who === 'partner' || l.who === 'setting'))
}

// いちばんウケた、の決め方：
// 1. ドッ（会心）がクスッより上。シーン（スベり）は選ばない
// 2. 同じ出来なら「舞台の大きさ × その舞台の客席の笑い（スベり1・まばら2・ウケ3・爆笑4）」が大きいほう
// 3. それも同じなら、あとの舞台のほう（1年の終わりに近いほう）
// 1つもウケなかった年・古いセーブ（記録がない）は null
export function bestLine(s: GameState): BestLine | null {
  let best: { m: StageMoment; r: StageResult; score: number } | null = null
  for (const r of s.stageHistory) {
    if (!Array.isArray(r.moments)) continue
    for (const m of r.moments) {
      if (!okMoment(m) || m.grade === 'miss') continue
      const score = (m.grade === 'great' ? 1000 : 0) + (STAGE_SIZE[r.kind] ?? 1) * ((r.level ?? 0) + 1)
      if (!best || score >= best.score) best = { m, r, score }
    }
  }
  if (!best) return null
  const great = best.m.grade === 'great'
  return { lines: best.m.lines, ...(best.m.partner ? { partner: best.m.partner } : {}), stage: STAGE_NAME[best.r.kind] ?? best.r.title, sound: great ? (best.r.level >= 3 ? 'ドッカン' : 'ドッ') : 'クスッ', great }
}

// 通信簿の見出し。ドッが1つもなかった年は「ウケた」と言い切らない
export const bestLineHead = (b: BestLine | null) => (b && !b.great ? '今年いちばんマシやった一言' : '今年いちばんウケた一言')
// 1つもウケなかった年の一言（主人公の声）
export const NO_BEST_LINE = 'まだ、ない。来年の舞台に取ってあんねん。'

// 画面と文に出すときの形。台詞は「」で囲む。コントの設定（◯◯のコント）と、動きだけの一手（（……））は囲まない
export const bestQuote = (l: StageMoment['lines'][number]): string => ((l.who === 'setting' && l.text.endsWith('のコント')) || /^（.*）$/.test(l.text) ? l.text : `「${l.text}」`)

// シェア文の1行。full は「一言」「返し」でドッカン（舞台）、mid は舞台の名前を外した形、short は自分の一言だけ
// 客席の音（ドッカン・ドッ・クスッ）は、どの形でも残す
export function bestLineText(b: BestLine): { full: string; mid: string; short: string } {
  const mine = b.lines.filter((l) => l.who === 'me').pop() ?? b.lines[b.lines.length - 1]
  const quote = b.lines.map(bestQuote).join('')
  const head = b.great ? 'いちばんウケた一言' : 'いちばんマシやった一言'
  return { full: `${head}：${quote}で${b.sound}（${b.stage}）`, mid: `${head}：${quote}で${b.sound}`, short: `${head}：${bestQuote(mine)}で${b.sound}` }
}

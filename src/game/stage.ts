import { CARD_BY_ID } from './data/cards'
import { has } from './core'
import { netaPoints, type NetaPoints } from './neta'
import type { Rng } from './rng'
import { showcaseLines } from './showcase'
import type { CardSlot, GameState, StageKind, StageResult, StatKey, Tally } from './types'

export type Audience = 'teacher' | 'uchiwa' | 'general' | 'judge'

export interface StageSpec {
  kind: StageKind
  title: string
  venue: string
  audience: Audience
  difficulty: number
  big: boolean
  intro: string[]
}

// 卒業大会の予選の順位は、点数から決める（engine.ts）。center 点で真ん中の順位、scale が小さいほど点の差が順位に効く
export const GRAD_PRELIM_RANK = { center: 123, scale: 9, finalists: 8 }
// 決勝の順位も点数から決める（engine.ts）。center 点で8組の真ん中
export const GRAD_FINAL_RANK = { center: 131, scale: 10 }
// 決勝に残れる点の目安（組数で少し変わる）。結果画面の内訳に出す
export function gradFinalLine(groups: number): number {
  // 順位は round((1 − p) × 組数) ＋ 0〜2。8位に入るには (1 − p) × 組数 がおよそ7以下
  const p = 1 - (GRAD_PRELIM_RANK.finalists - 1) / Math.max(GRAD_PRELIM_RANK.finalists + 1, groups)
  return Math.round(GRAD_PRELIM_RANK.center + GRAD_PRELIM_RANK.scale * Math.log(p / (1 - p)))
}
// 予選の「爆笑」の線（難しさ＋26点＝139点）を、決勝に残れる点（同期102〜110人＝51〜55組で約139〜140点）にそろえる。
// 「爆笑」と出たのに順位が下、という食い違いを起こさないため
const GRAD_PRELIM_DIFFICULTY = 113

export const STAGES: Record<StageKind, StageSpec> = {
  netamise: {
    kind: 'netamise',
    title: 'ネタ見せ授業',
    venue: '教室',
    audience: 'teacher',
    difficulty: 55,
    big: false,
    intro: ['体育座りの同期と、無表情の講師。', '「クラス・番号・コンビ名・ネタの種類」を叫んでから始める。声が小さいと怒られる。'],
  },
  live: {
    kind: 'live',
    title: '月イチ寄席「ほやほや」',
    venue: '学院のホール',
    audience: 'uchiwa',
    difficulty: 50,
    big: false,
    intro: ['客席は同期が呼んだ身内が中心。温かい。', 'ネタは2分。2分10秒を超えるとゴング。作家票と社員票で上位3組が発表される。'],
  },
  contest_conte: {
    kind: 'contest_conte',
    title: 'コント頂 1回戦',
    venue: '貸しホール',
    audience: 'judge',
    // 入学時の所持金を増やしたぶん夏までの伸びが良くなったので、1回戦の線も上げてある（大半は1回戦で落ちる、を保つ）
    difficulty: 62,
    big: false,
    intro: ['受付でエントリー料を払い、胸に番号シールを貼る。', '控室は廊下。前の組の声が聞こえる中で、小声のネタ合わせ。'],
  },
  contest_manzai: {
    kind: 'contest_manzai',
    title: '漫才天下一 1回戦',
    venue: '貸しホール',
    audience: 'judge',
    difficulty: 64,
    big: false,
    intro: ['エントリー料はコンビで2,000円。売れっ子でも受付で払う。', 'ネタは2分。審査員は主に作家。結果は今夜、公式サイトに出る。'],
  },
  gasshuku: {
    kind: 'gasshuku',
    title: '強化合宿 最終発表会',
    venue: '合宿所の大広間',
    audience: 'teacher',
    difficulty: 58,
    big: false,
    intro: ['昨日、30秒で止められたネタ。', '一晩で直したものを、同じ講師の前でもう一度やる。同期全員が見ている。'],
  },
  sankou: {
    kind: 'sankou',
    title: '三校対抗戦',
    venue: 'ライブハウス（三校合同）',
    audience: 'general',
    // 選抜の舞台は、月イチのネタ見せ（年末で難しさ70前後）より軽くしない
    difficulty: 80,
    big: false,
    intro: ['ネクスト笑劇スクール、東都演芸塾との対抗戦。各校から選ばれた数組だけが出る。', '客席の3分の1は、他校の生徒だ。'],
  },
  tozai: {
    kind: 'tozai',
    title: '東西寄席合戦',
    venue: '大阪の劇場（アウェイ）',
    audience: 'general',
    difficulty: 98,
    big: true,
    intro: ['選抜された数組だけが出られる、東西の養成所の対抗戦。', 'アウェイの客席は、こっちの名前を誰も知らない。'],
  },
  grad_prelim: {
    kind: 'grad_prelim',
    title: '卒業大会「門出」予選',
    venue: '2,000人入るホール',
    audience: 'general',
    difficulty: GRAD_PRELIM_DIFFICULTY,
    big: true,
    intro: ['同期全組が1分ネタで競う。', '上位8組だけが決勝で2本目をやれる。'],
  },
  grad_final: {
    kind: 'grad_final',
    title: '卒業大会「門出」決勝',
    venue: '2,000人入るホール',
    audience: 'general',
    // 決勝は8組とも予選を抜けた組。爆笑の線（142点）は表彰台（3位以内）の点にそろえてある（engine.ts の決勝の順位は131点が真ん中）
    difficulty: 116,
    big: true,
    intro: ['残ったのは8組。優勝すれば卒業総代。', '総代になると、卒業後1か月は仕事でスケジュールが埋まるという。'],
  },
}

// 東西寄席合戦は12月がアウェイ（大阪）、1月がホーム（東京）。2回目の舞台はホーム用の会場と前口上にする
export function stageSpec(state: GameState, kind: StageKind): StageSpec {
  const spec = STAGES[kind]
  if (kind !== 'tozai') return spec
  const away = state.stageHistory.find((r) => r.kind === 'tozai')
  if (!away) return spec
  return { ...spec, title: '東西寄席合戦（ホーム戦）', venue: '東京の劇場（ホーム）', intro: ['東西の養成所の対抗戦。今度は、こっちの劇場に大阪の組がやってくる。', 'ホームの客席には、同期の顔が見える。'] }
}

const STYLE_STATS: Record<'manzai' | 'conte', StatKey[]> = {
  manzai: ['word', 'idea', 'adlib'],
  conte: ['expr', 'idea', 'adlib'],
}

const SLOTS: CardSlot[] = ['tsukami', 'tenkai', 'ochi']

export function netaComplete(state: GameState): boolean {
  return SLOTS.every((s) => state.neta.cards[s])
}

// ネタ帳の点（素点＋客との相性＋展開の練り−飽き）。内訳は neta.ts
export function cardPower(state: GameState, kind: StageKind): number {
  return netaPoints(state, kind).total
}

interface Breakdown {
  cards: number
  stats: number
  polish: number
  partner: number
  luck: number
  cond: number
  mods: number
  neta: NetaPoints
}

// ネタの点数を計算する。lines には客席の反応やスキルの発動を書き足す
export function scoreStage(state: GameState, spec: StageSpec, rng: Rng, lines: string[]): { score: number; b: Breakdown } {
  const style = state.player.style
  const b: Breakdown = { cards: 0, stats: 0, polish: 0, partner: 0, luck: 0, cond: 0, mods: 0, neta: netaPoints(state, spec.kind) }

  b.cards = b.neta.total
  if (b.neta.bored) lines.push(spec.kind === 'grad_final' ? '予選と同じ題材。客席は、もうこのネタを知っている。' : '前の舞台と同じ題材。講師も同期も、もうこのネタを知っている。')
  if (!netaComplete(state)) {
    b.mods -= 20
    lines.push('ネタが最後までできていない。')
  }

  const keys = STYLE_STATS[style]
  b.stats = (keys.reduce((s, k) => s + state.stats[k], 0) / keys.length) * 0.6
  b.polish = state.neta.polish * 0.25

  if (state.partner) {
    const pk = STYLE_STATS[style]
    b.partner = (pk.reduce((s, k) => s + state.partner!.stats[k], 0) / pk.length) * 0.2 + state.partner.bond * 0.08
  }

  // 本番のブレ。度胸が高いほど上振れしやすい
  let luck = rng.int(-12, 10) + (state.stats.guts - 30) * 0.15
  if (has(state, 'honban')) luck = Math.max(luck, rng.int(-4, 12))
  if (has(state, 'agari')) luck -= 6
  if (state.condition < 30) {
    b.cond = -8
    lines.push('体調が悪く、声に張りがない。')
  }
  b.luck = luck

  for (const slot of SLOTS) {
    const id = state.neta.cards[slot]
    if (!id) continue
    // 型と客の相性は、ネタ帳の点（b.neta）に入っている
    const tags = CARD_BY_ID[id]?.tags ?? []
    if (tags.includes('word') && has(state, 'kotoba')) b.mods += 2
    if (slot === 'tsukami' && has(state, 'tsukami')) b.mods += 3
  }

  if (style === 'conte' && has(state, 'hyoui')) b.mods += 5
  if (style === 'manzai' && has(state, 'hayakuchi')) b.mods += 5
  if (spec.big && has(state, 'koega')) b.mods += 4
  if (spec.big && !has(state, 'koega') && state.stats.expr < 30) {
    b.mods -= 3
    lines.push('広い会場で声が後ろまで届いていない。')
  }
  if ((spec.audience === 'judge' || spec.kind === 'tozai' || spec.kind.startsWith('grad')) && has(state, 'battle')) b.mods += 4
  if ((spec.audience === 'judge' || spec.audience === 'teacher') && has(state, 'kurouto')) b.mods += 6
  if (has(state, 'gakusei')) {
    if (spec.audience === 'general') {
      b.mods -= 8
      lines.push(GAKUSEI_LINE)
    } else if (spec.audience === 'uchiwa') b.mods += 2
  }
  if (spec.big && has(state, 'bakushou')) b.mods += 8
  if (spec.big && has(state, 'gekidan')) b.mods += 3
  if (has(state, 'izumi')) b.mods += 4
  if ((spec.audience === 'judge' || spec.audience === 'teacher') && has(state, 'tatakiage')) b.mods += 5
  if (state.partner && has(state, 'meikonbi')) b.mods += 4
  if ((spec.audience === 'judge' || spec.audience === 'teacher') && has(state, 'makezu')) b.mods += 3
  if (spec.audience === 'general' && has(state, 'kaonajimi')) b.mods += 3

  if (spec.kind === 'netamise') {
    const q = state.queueChoice
    if (q === 'early2') b.mods += 6
    if (q === 'early1') b.mods += 2
    if (q === 'late') b.mods -= 4
    // 最後尾は、見てもらえたときにだけ「辻堂が疲れて笑う」ことがある（灰原いわく、たまに効く）
    if (q === 'last') {
      if (rng.chance(0.25)) {
        b.mods += 14
        lines.push('最後の組。辻堂は疲れていたのか、ツカミで少しだけ笑った。')
      } else b.mods -= 5
    }
  }
  // 合宿の最終発表。頭から書き直した組は新ネタとして見てもらえる。昨日と同じネタは「同じもん」と見られる
  if (spec.kind === 'gasshuku') {
    if (state.flags.gasshuku_0) b.mods += 10
    if (state.flags.gasshuku_1) b.mods -= 4
  }

  const score = Math.round(b.cards + b.stats + b.polish + b.partner + b.luck + b.cond + b.mods)
  return { score, b }
}

const GAKUSEI_LINE = '学生ライブの鉄板ボケが、一般のお客さんには届かない。'
// ウケた舞台では、同じ減点を「届かなかったが取り返した」と書く（爆笑の結果に「届かない」が並ばないように）
const GAKUSEI_LINE_UKE = '学生ライブの鉄板ボケは、半分しか届かなかった。それでも、ほかで取り返した。'

const LEVEL_TEXT = ['スベった', 'まばらな笑い', 'ウケた', '爆笑']

// 講師・作家のダメ出し。一番弱いところを突く【research/02,06】
function pickComment(state: GameState, b: Breakdown, level: number, rng: Rng): string {
  if (!netaComplete(state)) return '「ネタになってへん。最後まで作ってから来い」'
  if (level >= 3) return rng.pick(['「……まあ、悪くない」', '「それでええねん。次も持ってこい」', '「今日はこれで終わりでええ」'])
  if (has(state, 'shiagari') && level >= 1) return '「仕上がっとるな」（それ以上は何も言われなかった）'
  if (state.neta.polish < 30) return rng.pick(['「言わされとる感があるな」', '「練習してへんやろ。学芸会ちゃうぞ」'])
  // ウケた回に「おもんない」や盗作の決めつけは言わない（順位と講評が食い違わないように）
  // 札が客に合っていない・練れていない・飽きられている日
  if (b.cards < 26)
    return level >= 2
      ? rng.pick(['「どっかで見たことあるな。……まあ、ウケたらそれがお前らのや」', '「ウケたんは認める。次は、お前らしか言わんことを入れてこい」', '「なんでおもろいと思った？ ……客は笑ろてたけどな」'])
      : rng.pick(['「おもんない」', '「どっかで見たことあるな。お前らやないとあかん理由が、まだない」', '「なんでおもろいと思った？」'])
  if (state.player.style === 'conte' && state.stats.expr < 30) return '「どこで誰が何をしてるんか、全然分からん」'
  if (level === 2) return rng.pick(['「ツカミはよかった。後半、もたついた」', '「オチ、もう1個先あるやろ」'])
  return rng.pick(['「ただの自己満やろ」', '「お客さん置いてけぼりやな」', '「わけ分からん」'])
}

type Grade = 'great' | 'good' | 'miss'
// 見せ場1つあたりの加点。ドッとシーンで結果が1〜2段階変わるくらいの差をつける
// 見せ場が2つある大舞台は、合計が大きくなりすぎないよう1つあたりを少し割り引く
const GRADE_BONUS: Record<Grade, number> = { great: 18, good: 6, miss: -16 }
const BIG_STAGE_RATE = 0.75
// 賞レースの審査員は1日に何百組も見る。見せ場の一発より、ネタと地力で決まる（大半は1回戦で落ちる【research/03】）
const CONTEST_RATE = 0.5
const isContest = (kind?: StageKind) => kind === 'contest_conte' || kind === 'contest_manzai'

export function showcaseBonus(showcase: Grade[], kind?: StageKind): number {
  const rate = (showcase.length >= 2 ? BIG_STAGE_RATE : 1) * (isContest(kind) ? CONTEST_RATE : 1)
  return Math.round(showcase.reduce((sum, g) => sum + GRADE_BONUS[g], 0) * rate)
}

// 本番の事故。セリフ飛び・噛み・段取りミス
type Accident = 'tobi' | 'kami' | 'dandori'
const ACCIDENT_TEXT: Record<Accident, string> = {
  tobi: '途中でセリフが飛んだ。相方がなんとかつないだ。',
  kami: 'いちばん大事なセリフで噛んだ。客席の空気が一瞬止まった。',
  dandori: '段取りを間違えて、くだりの順番が入れ替わった。',
}

// 事故の起きやすさ。体調が悪いほど上がる。噛まないスキルがあれば大きく下がる
export function accidentRate(state: GameState): number {
  const p = state.condition < 30 ? 0.28 : state.condition < 45 ? 0.12 : 0.05
  return has(state, 'kamanai') ? p / 5 : p
}

// 体調の線。45を切ると本番で噛みやすく（事故12%）、30を切ると能力の伸びが半分・舞台の点−8・事故28%。
// 育成画面の体調バーの目盛りと添え書きに使う（45以上は、いくら高くても同じ）
export const CONDITION_MARKS: { at: number; label: string }[] = [
  { at: 45, label: '噛みやすい' },
  { at: 30, label: '伸び半分' },
]
export function conditionEffect(condition: number): { level: 'ok' | 'low' | 'bad'; label: string; detail: string } {
  if (condition < 30) return { level: 'bad', label: '伸び半分', detail: '体調30未満：能力の伸びが半分。本番は−8点で、事故も起きやすい' }
  if (condition < 45) return { level: 'low', label: '噛みやすい', detail: '体調45未満：本番で噛みやすい（点数と伸びはそのまま）' }
  return { level: 'ok', label: '', detail: '体調45以上：影響なし（これより上げても変わらない）' }
}

// 本番前に出す、体調の注意書き。問題なければ null
export function conditionWarning(state: GameState): string | null {
  if (state.condition < 30) return '体調が悪い。本番でセリフが飛びやすい'
  if (state.condition < 45) return '体調がいまいち。本番で噛みやすい'
  return null
}

// 1本のネタの中で起きたことを数える。見せ場の出来とウケの大きさから決める
function countTally(state: GameState, level: number, showcase: Grade[], accident: Accident | null, rng: Rng): Tally {
  const base = [rng.int(0, 2), rng.int(3, 5), rng.int(6, 8), rng.int(9, 12)][level]
  const great = showcase.filter((g) => g === 'great').length
  const miss = showcase.filter((g) => g === 'miss').length
  // 体調が悪いと、事故にならない程度の噛みも増える
  const tired = state.condition < 30 ? 0.2 : state.condition < 45 ? 0.1 : 0
  const kamiRate = has(state, 'kamanai') ? 0.05 : (state.neta.polish < 40 ? 0.45 : 0.2) + tired
  return {
    warai: Math.max(0, base + great * 2 - miss),
    suberi: Math.max(0, [rng.int(3, 5), rng.int(1, 3), rng.int(0, 1), 0][level] + miss + (accident === 'dandori' ? 1 : 0)),
    kami: (rng.chance(kamiRate) ? rng.int(1, 2) : 0) + (accident === 'kami' ? 1 : 0),
    tobashi: accident === 'tobi' ? 1 : 0,
    hakushu: level >= 3 ? 1 + great : level === 2 && great > 0 ? 1 : 0,
    dokudan: level >= 3 && great === showcase.length && showcase.length > 0,
  }
}

// パワプロの「◯打数◯安打」にあたる、1行の結果文
function summarize(state: GameState, spec: StageSpec, t: Tally, rank: number | null, field: number | null): string {
  const who = state.comboName ?? state.player.callName
  const parts = [`笑い${t.warai}回`, `スベり${t.suberi}回`]
  if (t.hakushu) parts.push(`拍手笑い${t.hakushu}回`)
  if (t.tobashi) parts.push(`ネタ飛ばし${t.tobashi}回`)
  const head = rank && field ? `${spec.title}は${field}組中${rank}位。` : `${spec.title}が終わった。`
  const tail = t.dokudan ? '最後は独壇場だった。' : ''
  return `${head}${who}は${parts.join('、')}。${tail}自分は噛み${t.kami}回。`
}

const signed = (n: number) => (n > 0 ? `＋${n}` : n < 0 ? `−${-n}` : '±0')

// 点数がどう決まったかを、見せ場・ネタと能力・体調・本番のブレに分けて書く
function explain(state: GameState, kind: StageKind, b: Breakdown, showcase: Grade[], accident: boolean, line: number): { label: string; text: string }[] {
  // 卒業大会の予選は、決勝に残れる点の目安も出す
  const finalLine = kind === 'grad_prelim' ? `。決勝に残るには、およそ${gradFinalLine(Math.round(state.classmates / 2))}点` : ''
  const rows: { label: string; text: string }[] = []
  if (showcase.length) {
    const n = (g: Grade) => showcase.filter((x) => x === g).length
    const parts = [n('great') && `ドッ${n('great')}`, n('good') && `クスッ${n('good')}`, n('miss') && `シーン${n('miss')}`].filter(Boolean)
    rows.push({ label: '見せ場の出来', text: `${parts.join('・')}（${signed(showcaseBonus(showcase, kind))}点）` })
  }
  // ネタ帳の札がどう効いたか（相性・練り・飽き）
  const n = b.neta
  const neta = [`札${n.base}`, n.fit && `客の好み＋${n.fit}`, n.neri && `練り＋${n.neri}`, n.bored && `飽き−${-n.bored}`].filter(Boolean)
  const base = [`ネタ帳${Math.round(b.cards)}`, `能力${Math.round(b.stats)}`, `完成度${Math.round(b.polish)}`]
  if (state.partner) base.push(`相方${Math.round(b.partner)}`)
  rows.push({ label: 'ネタと能力', text: `${base.join('＋')}（${Math.round(b.cards + b.stats + b.polish + b.partner)}点）` })
  // ネタ帳の点は「ネタと能力」の内側。画面では字下げして、二重に足したように見えないようにする
  rows.push({ label: 'ネタ帳', text: `${neta.join('、')}（${n.total}点）` })
  const cond =
    state.condition < 30 ? `悪い（${signed(b.cond)}点、事故も起きやすい）` : state.condition < 45 ? 'いまいち（点数はそのまま、噛みやすい）' : 'よい（影響なし）'
  rows.push({ label: '体調', text: accident ? `${cond}。本番で事故が起き、笑いが1段下がった` : cond })
  const etc = Math.round(b.luck + b.mods)
  rows.push({ label: '本番のブレ・相性', text: `${signed(etc)}点（度胸・特殊能力・客層との相性・出番の順番）` })
  rows.push({ label: '合計', text: `${Math.round(b.cards + b.stats + b.polish + b.partner + b.luck + b.cond + b.mods) + showcaseBonus(showcase, kind)}点（スベらない${line}・ウケる${line + 12}・爆笑${line + 26}点${finalLine}）` })
  return rows
}

export function performStage(state: GameState, kind: StageKind, rng: Rng, showcase: Grade[] = []): StageResult {
  const spec = stageSpec(state, kind)
  const lines: string[] = []

  if (kind === 'netamise' && state.queueChoice === 'last' && rng.chance(0.25)) {
    return {
      kind,
      title: spec.title,
      score: 0,
      level: 0,
      comment: '授業時間が終わり、辻堂には見てもらえなかった。',
      unseen: true,
      // 見せ場は演じたあとなので、「やっていない」とは書かない。やった場所を廊下にする
      lines: ['最後尾に並んだら、授業の時間が切れた。', `帰りの廊下で、${state.partner ? `${state.partner.name}と` : 'ひとりで'}頭から1本通した。客は、掃除のおばちゃんがひとり。`],
    }
  }

  const scored = scoreStage(state, spec, rng, lines)
  const b = scored.b
  const score = scored.score + showcaseBonus(showcase, kind)
  // 毎月ある授業と寄席は、1年のうちに客の目も肥えていく（年度末で+20）
  const ramp = kind === 'netamise' || kind === 'live' ? Math.round(state.turn / 2) : 0
  const margin = score - spec.difficulty - ramp
  let level: 0 | 1 | 2 | 3 = margin < 0 ? 0 : margin < 12 ? 1 : margin < 26 ? 2 : 3

  // 本番の事故。体調が悪いほど起きやすい
  const after: string[] = []
  let accident: Accident | null = null
  if (rng.chance(accidentRate(state))) {
    accident = rng.pick(['tobi', 'tobi', 'kami', 'dandori'] as const)
    if (level > 0) level = (level - 1) as 0 | 1 | 2
    after.push(state.condition < 45 ? `体調の悪さがたたった。${ACCIDENT_TEXT[accident]}` : ACCIDENT_TEXT[accident])
  }
  if (level === 0 && has(state, 'suberikaeshi') && rng.chance(0.4)) {
    level = 1
    after.push('とっさに謝ったら、それがウケた。')
  }

  // ここから下の文は、決まった笑いの段階に合わせて書く（「空気が戻らなかった」と「笑い声で聞こえない」を並べない）
  if (level >= 2) {
    const i = lines.indexOf(GAKUSEI_LINE)
    if (i >= 0) lines[i] = GAKUSEI_LINE_UKE
  }
  // 見せ場で何が起きたか。結果はここで大きく動く
  lines.push(...showcaseLines(state, kind, showcase, level), ...after)

  const anyGreat = showcase.some((g) => g === 'great')
  const allGreat = showcase.length > 0 && showcase.every((g) => g === 'great')
  const allMiss = showcase.length > 0 && showcase.every((g) => g === 'miss')
  if (level === 0) lines.push('客席が静まりかえる。自分の声だけが響く。')
  if (level === 1) lines.push('笑いはあった。ただ、まばらだった。')
  if (level === 2) lines.push('ちゃんと笑いが返ってきた。')
  // 見せ場でドッが1つもないのに爆笑になった回は、見せ場の外で取った笑いとして書く
  if (level === 3) lines.push(anyGreat || !showcase.length ? '笑い声で次のセリフが聞こえない。' : allMiss ? '見せ場は外した。それでもネタの地力で、笑いは最後まで続いた。' : 'ネタの地力で、笑いは最後まで続いた。')

  // 見せ場の出来と、全体の結果のつながりを一言で
  if (allGreat) lines.push(level >= 2 ? '見せ場で掴んだ流れのまま、最後まで走り切った。' : '見せ場はドッと来た。ただ、ほかが追いつかなかった。')
  if (allMiss && level < 3) lines.push(level <= 1 ? '見せ場で冷えた空気を、最後まで取り戻せなかった。' : '見せ場は外したが、ネタの地力で取り返した。')

  const tally = countTally(state, level, showcase, accident, rng)
  // 授業と寄席は組数と順位を出す。大会の合否はイベント側で書く
  const field = kind === 'netamise' ? 12 : kind === 'live' ? 20 : null
  const rank = field ? Math.max(1, Math.min(field, Math.round(field * (0.55 - margin / 60)))) : null

  return {
    kind,
    title: spec.title,
    score,
    level,
    comment: spec.audience === 'teacher' ? pickComment(state, b, level, rng) : `${LEVEL_TEXT[level]}。`,
    lines,
    showcase,
    tally,
    summary: summarize(state, spec, tally, rank, field),
    ...(rank ? { rank } : {}),
    neta: { ...state.neta.cards },
    why: explain(state, kind, b, showcase, !!accident, spec.difficulty + ramp),
  }
}

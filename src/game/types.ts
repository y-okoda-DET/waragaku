export type StatKey = 'idea' | 'word' | 'expr' | 'guts' | 'adlib' | 'stamina'
export type Stats = Record<StatKey, number>

export const STAT_LABEL: Record<StatKey, string> = {
  idea: '発想力',
  word: 'ワード力',
  expr: '表現力',
  guts: '度胸',
  adlib: '対応力',
  stamina: '体力',
}
export const STAT_KEYS: StatKey[] = ['idea', 'word', 'expr', 'guts', 'adlib', 'stamina']

export type Role = 'boke' | 'tsukkomi'
export type Style = 'manzai' | 'conte'
export type Origin = 'local' | 'tokyo'
export type Gender = 'male' | 'female'
// 主人公の譲れないもの（5月の面談で決まる）
export type Kodawari = 'sainou' | 'kane' | 'kyaku' | 'nantonaku'
export type ClassRank = 'none' | 'ume' | 'take' | 'matsu'
export type CardSlot = 'tsukami' | 'tenkai' | 'ochi'

// 札の型。客席にはそれぞれ好みの型がある（講師＝王道、寄席の身内と審査員＝シュール、一般のお客さん＝ベタ）
export type Kata = 'oudou' | 'shuru' | 'beta'

export interface Card {
  id: string
  name: string
  slot: CardSlot
  style: Style | 'both'
  kata: Kata
  // どんなネタかの一言（ネタ帳と、手に入れた週の記録に出す）
  blurb: string
  // 展開の札だけ：見せ場に出る題材の名前。漫才とコントで題材が違う札は分けて持つ
  topic?: string | { manzai: string; conte: string }
  // 特殊能力の判定に使う（word：言葉を磨く人）
  tags?: ('niche' | 'body' | 'word' | 'jiji')[]
}

export interface Neta {
  cards: Record<CardSlot, string | null>
  polish: number // 完成度 0-100
}

export interface Partner {
  name: string
  role: Role
  blurb: string
  stats: Stats
  skills: string[]
  bond: number // 関係値 0-100
}

export interface Senior {
  id: string
  name: string
  title: string
  like: number // 仲の良さ 0-100
  respect: number // 認められ度 0-100
}

export interface PlayerProfile {
  name: string
  callName: string
  background: string
  origin: Origin
  gender?: Gender // 古いセーブにはない（男性扱い）
  role: Role
  style: Style
  hairColor: string
  outfit: string
}

export type StageKind = 'netamise' | 'live' | 'contest_conte' | 'contest_manzai' | 'gasshuku' | 'sankou' | 'tozai' | 'grad_prelim' | 'grad_final'

export interface StageResult {
  kind: StageKind
  title: string
  score: number
  level: 0 | 1 | 2 | 3 // スベり・まばら・ウケ・爆笑
  comment: string
  lines: string[]
  passed?: boolean
  rank?: number
  unseen?: boolean // ネタ見せで順番が回ってこなかった（スベった扱いにしない）
  // 見せ場と結果文（古いセーブにはない）
  showcase?: ('great' | 'good' | 'miss')[]
  tally?: Tally
  summary?: string
  why?: { label: string; text: string }[]
  // 大会の合否や順位。結果画面で大きく出す
  verdict?: { head: string; text: string; good: boolean }
  // その舞台でかけた札（古いセーブにはない）
  neta?: Record<CardSlot, string | null>
  // 結果の画面の前に、会話画面で見せる場面（門出の予選で、相方の賭けに乗ったとき）。古いセーブにはない
  prelude?: { title: string; lines: string[]; place?: string }
  // 見せ場で実際に言った一言と返し（通信簿の「今年いちばんウケた一言」の材料。古いセーブにはない）
  moments?: StageMoment[]
}

// 見せ場1つぶんの記録。lines は多くて3行（漫才：ボケとツッコミ／コント：設定と、相方のボケと、自分の受け）
export interface StageMoment {
  grade: 'great' | 'good' | 'miss'
  lines: { who: 'me' | 'partner' | 'setting'; text: string }[]
  partner?: string // そのときの相方の名前（ピンなら無し）
}

// 同期の名簿に引かれた線（古いセーブにはない）。out は辞めた順の出席番号、at はその線が引かれた週
export interface Roster {
  seed: number
  out: number[]
  at: number[]
}

// 結果文で数えるもの
export interface Tally {
  warai: number // 笑い
  suberi: number // スベり
  kami: number // 噛み
  tobashi: number // ネタ飛ばし
  hakushu: number // 拍手笑い
  dokudan: boolean // 独壇場
}

// セーブできるよう、イベントはキーと引数だけを持つ。中身は events.ts の定義から作る
export type PendingEvent =
  | { type: 'story'; key: string; params?: Record<string, string | number> }
  | { type: 'stage'; kind: StageKind }

export interface GameState {
  version: 3
  rng: number
  player: PlayerProfile
  stats: Stats
  condition: number // 体調 0-100
  motivation: number // やる気 0-100
  money: number
  skills: string[]
  partner: Partner | null
  comboName: string
  seniors: Senior[]
  staffEval: number // 作家・社員の評価
  fans: number
  risk: number // 業界リスク（隠し）
  cards: string[]
  neta: Neta
  // 展開の札 → 舞台にかけた回数（練り）と、見せ場に出した本数（次に出す見せ場を決める）。古いセーブにはない
  netaUses?: Record<string, number>
  netaShown?: Record<string, number>
  // 直前の学院の中の舞台（授業・寄席）でかけた展開の札。続けてかけると飽きられる
  netaLast?: string | null
  teacherEval: number
  classRank: ClassRank
  classmates: number
  turn: number // 0..TOTAL_TURNS-1、卒業後は TOTAL_TURNS
  queueChoice: 'early2' | 'early1' | 'late' | 'last' | null
  counters: Record<string, number>
  flags: Record<string, boolean>
  pending: PendingEvent[]
  weekLog: string[]
  lastStage: StageResult | null
  stageHistory: StageResult[]
  contestResults: { name: string; result: string }[]
  gradRank: number | null
  // 友好度（画面には出さない）。相方候補・ライバル・講師・街の人。相方は bond、先輩は like を使う
  ties?: Record<string, number>
  kodawari?: Kodawari
  // 発展イベントで受け継いだ特殊能力 → 誰から
  gifts?: Record<string, string>
  roster?: Roster
  dayLines?: number // 今週のできごとのうち、昼の予定の行数（背景を昼の絵にするため）
  phase: 'week' | 'event' | 'ending' | 'result'
}

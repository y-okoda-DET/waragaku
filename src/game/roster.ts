// 同期の名簿。出席番号1〜300の升目に、辞めた人のぶん線が引かれていく
// ・線の数は、いつも 300 − 在籍数（画面の「同期 ◯人」と同じ数）
// ・どの番号に線が引かれるかは、入学のときに決まる種と週から決まり、引いた線はセーブに残す（リロードしても同じ。消えない）
// ・名前を持つのは、自分、相方候補、ライバル、鮫島、入学式の反対隣の人だけ。300人ぶんの名前は作らない
import { TOTAL_TURNS, turnOf, weekLabel } from './data/calendar'
import { Rng } from './rng'
import type { GameState, Roster } from './types'

export const ROSTER_SIZE = 300
export const ROSTER_COLS = 20
const ROWS = ROSTER_SIZE / ROSTER_COLS

export type SeatMark = 'me' | 'partner' | 'rival' | 'named'

export interface NamedSeat {
  id: string
  name: string
  no: number // 出席番号（1〜300）
  mark: SeatMark
  note: string // その人が誰か（1行）
}

export interface RosterCell {
  no: number
  out: boolean
  at?: number // 線が引かれた週（その週の終わりに引かれた）。古いセーブで分からないものは無し
  fresh: boolean // 先週の終わりに引かれた線
  mark?: SeatMark
  name?: string
}

export interface RosterView {
  cells: RosterCell[]
  left: number // 残っている人数（＝在籍数）
  gone: number
  freshCount: number
  named: (NamedSeat & { out: boolean; at?: number; when: string })[]
  me: number
}

function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

// 名簿の種。入学のときに決めてセーブに持つ。古いセーブ（名簿を持たない）は、名前と経歴から決める
export function rosterSeed(s: GameState): number {
  const seed = (s.roster as Roster | undefined)?.seed
  return isInt(seed) && seed >= 0 ? seed >>> 0 : hash(`${s.player.name}/${s.player.callName}/${s.player.background}/${s.player.style}/${s.player.role}`)
}

// 入学のときの名簿の種（engine.createGame から呼ぶ。週の乱数の流れは変えない）
export function newRoster(gameSeed: number): Roster {
  return { seed: (gameSeed ^ 0x6a09e667) >>> 0, out: [], at: [] }
}

const CANDIDATES: [id: string, name: string, note: string][] = [
  ['mukai', '向井', '入学式の夜、向かいに座っていた'],
  ['dojima', '堂島', 'ネタ帳が分厚い'],
  ['kishibe', '岸辺', '元劇団員'],
  ['hayase', '早瀬', '口が回る'],
]

export const SAMEJIMA_TURN = turnOf(6, 3) // 「仕切っていた同期」の週。その週の終わりに線が引かれる
const NEIGHBOR_TURN = turnOf(8, 4) // 「8月の終わりに辞めてる」（10月の「空いた席」）

// 名前のある席。入学式の並び（出席番号順）と筋が通るように置く
// ・高校卒業・元会社員：右隣（番号＋1）が鮫島、左隣（番号−1）は名前の出てこない同期（8月の終わりに辞める）
// ・大学お笑い：左隣（番号−1）が鮫島、右隣（番号＋1）は佐倉
// ・御堂は2つ前の列、真壁は通路の向こう
export function namedSeats(s: GameState): NamedSeat[] {
  const rng = new Rng(rosterSeed(s))
  const circle = s.player.background === 'circle'
  const row = rng.int(2, ROWS - 3)
  const half = rng.int(0, 1)
  const col = half * 10 + rng.int(1, 8) // 列の端と通路ぎわを避ける（両隣が同じ並びにいる）
  const me = row * ROSTER_COLS + col + 1
  const used = new Set<number>([me, me - 1, me + 1])
  const seats: NamedSeat[] = [{ id: 'me', name: s.player.callName || s.player.name, no: me, mark: 'me', note: '自分' }]
  const partner = s.partner?.name
  const markOf = (name: string): SeatMark => (name === partner ? 'partner' : 'named')
  seats.push({ id: 'samejima', name: '鮫島', no: circle ? me - 1 : me + 1, mark: 'named', note: `入学式の${circle ? '左隣' : '右隣'}。同期のグループを作った` })
  if (circle) seats.push({ id: 'sakura', name: '佐倉', no: me + 1, mark: markOf('佐倉'), note: '入学式の右隣。サークルから4年の相方' })
  else seats.push({ id: 'tonari', name: '左隣の人', no: me - 1, mark: 'named', note: '入学式の左隣。名前が、すぐには出てこない' })
  if (s.player.style === 'conte') {
    const no = row * ROSTER_COLS + (ROSTER_COLS - 1 - col) + 1
    used.add(no)
    seats.push({ id: 'makabe', name: '真壁', no, mark: 'rival', note: '通路の向こう。キャップを深くかぶっている' })
  } else {
    const no = (row - 2) * ROSTER_COLS + Math.max(half * 10, Math.min(half * 10 + 9, col + rng.int(-1, 1))) + 1
    used.add(no)
    seats.push({ id: 'mido', name: '御堂', no, mark: 'rival', note: '2つ前の列。メモを取っていた' })
  }
  for (const [id, name, note] of CANDIDATES) {
    let no = 0
    // 自分の並びには置かない（両隣の話がぼやけないように）
    do no = rng.int(1, ROSTER_SIZE)
    while (used.has(no) || Math.floor((no - 1) / ROSTER_COLS) === row)
    used.add(no)
    seats.push({ id, name, no, mark: markOf(name), note })
  }
  return seats
}

// 台本で辞める人。その出来事の週が終わったら、線を引く
function scripted(s: GameState, seats: NamedSeat[], turn: number): { no: number; at: number }[] {
  const due: { no: number; at: number }[] = []
  const seat = (id: string) => seats.find((x) => x.id === id)?.no
  const samejima = seat('samejima')
  if (samejima && turn > SAMEJIMA_TURN) due.push({ no: samejima, at: SAMEJIMA_TURN })
  const tonari = seat('tonari')
  if (tonari && turn > NEIGHBOR_TURN) due.push({ no: tonari, at: NEIGHBOR_TURN })
  // 就職を選んで去った佐倉（途中で解散しただけの相方は、学院に残る）
  const sakura = seat('sakura')
  if (sakura && s.flags.naitei_left && s.partner?.name !== '佐倉') due.push({ no: sakura, at: Math.max(0, turn - 1) })
  return due
}

// 名前のない同期が辞めていく順（種から決まる並べ替え）
function quitOrder(seed: number, keep: Set<number>): number[] {
  const order: number[] = []
  for (let no = 1; no <= ROSTER_SIZE; no++) if (!keep.has(no)) order.push(no)
  const rng = new Rng((seed ^ 0x9e3779b1) >>> 0)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

// セーブに入っていた名簿を確かめる（形が違う・番号が重なる・範囲の外、は捨てる）
function stored(s: GameState): { out: number[]; at: number[] } {
  const r = s.roster as Roster | undefined
  const out: number[] = []
  const at: number[] = []
  if (!r || !Array.isArray(r.out)) return { out, at }
  const seen = new Set<number>()
  r.out.forEach((no, i) => {
    if (!isInt(no) || no < 1 || no > ROSTER_SIZE || seen.has(no)) return
    seen.add(no)
    out.push(no)
    const t = Array.isArray(r.at) ? r.at[i] : undefined
    at.push(isInt(t) && t >= 0 && t < TOTAL_TURNS ? t : -1)
  })
  return { out, at }
}

// 線の数を 300 − 在籍数 にそろえた名簿を返す（状態は書き換えない）
// stamp：新しく引く線に付ける週。分からないとき（古いセーブの埋め合わせ）は -1
function settle(s: GameState, stamp: number): { roster: Roster; short: number } {
  const seats = namedSeats(s)
  const keep = new Set(seats.map((x) => x.no))
  const { out, at } = stored(s)
  const want = Math.max(0, Math.min(ROSTER_SIZE - 1, ROSTER_SIZE - Math.round(s.classmates)))
  // 台本で辞めた人は、必ず線を引く
  // （画面に出すだけのときは、線の数に空きがあるときだけ。週の途中で人数と食い違わせない。週の終わりに必ず引かれる）
  for (const d of scripted(s, seats, s.turn)) {
    if (out.includes(d.no) || (stamp < 0 && out.length >= want)) continue
    out.push(d.no)
    at.push(stamp < 0 ? d.at : stamp)
  }
  // 足りないぶんは、名前のない同期から引く。辞める順は入学のときの種で決まっていて、週や読み込み直しで変わらない
  if (out.length < want) {
    const gone = new Set(out)
    for (const no of quitOrder(rosterSeed(s), keep)) {
      if (out.length >= want) break
      if (gone.has(no)) continue
      out.push(no)
      at.push(stamp)
    }
  }
  // 週の終わりに、名前のある人のぶんだけ線が多くなったら、在籍数のほうを減らす（short）。引いた線は消さない
  // 画面に出すだけのときに多すぎたら（壊れた記録など）、名前のない新しい線から外して数を合わせる
  let short = 0
  if (out.length > want) {
    if (stamp >= 0) short = out.length - want
    else
      for (let i = out.length - 1; i >= 0 && out.length > want; i--) {
        if (keep.has(out[i])) continue
        out.splice(i, 1)
        at.splice(i, 1)
      }
  }
  return { roster: { seed: rosterSeed(s), out, at }, short }
}

// 名簿を持たない古いセーブを開いたときに呼ぶ（engine.sanitizeSave）。それまでに辞めた人のぶんを、先に埋めておく
// （埋めずに週を進めると、それまでの線がぜんぶ「先週引かれた線」になり、鮫島たちの辞めた週も今週になる）
// 名前のない人の線は「いつか分からない」（-1）、台本で辞めた人は台本の週で残す
export function backfillRoster(s: GameState): Roster {
  return settle(s, -1).roster
}

// 週の終わりに呼ぶ（engine.finishWeek。在籍数を決めたあと）。その週に辞めた人のぶん、線を引いてセーブに残す
// 名前のある人が辞めた週に、在籍数が減っていなければ、その人のぶん1人減らす（線の数と人数を必ず合わせる）
export function advanceRoster(s: GameState): void {
  const r = settle(s, Math.max(0, s.turn - 1))
  if (r.short > 0) s.classmates = Math.max(1, s.classmates - r.short)
  s.roster = r.roster
}

// 画面に出す名簿。古いセーブや、名簿のない記録でも、線の数は在籍数と合う
export function rosterView(s: GameState): RosterView {
  const seats = namedSeats(s)
  const { roster } = settle(s, -1)
  const when = new Map<number, number>()
  roster.out.forEach((no, i) => when.set(no, roster.at[i]))
  const last = Math.max(0, s.turn - 1)
  const byNo = new Map(seats.map((x) => [x.no, x]))
  const cells: RosterCell[] = []
  for (let no = 1; no <= ROSTER_SIZE; no++) {
    const t = when.get(no)
    const seat = byNo.get(no)
    cells.push({ no, out: t !== undefined, ...(t !== undefined && t >= 0 ? { at: t } : {}), fresh: t !== undefined && t === last && s.turn > 0 && s.turn < TOTAL_TURNS, ...(seat ? { mark: seat.mark, name: seat.name } : {}) })
  }
  const gone = roster.out.length
  const named = seats.map((x) => {
    const t = when.get(x.no)
    const out = t !== undefined
    return { ...x, out, ...(out && t >= 0 ? { at: t } : {}), when: out ? (t >= 0 ? `${weekLabel(t)}に辞めた` : '辞めた') : x.id === 'me' ? '' : '在籍' }
  })
  return { cells, left: ROSTER_SIZE - gone, gone, freshCount: cells.filter((c) => c.fresh).length, named, me: seats[0].no }
}

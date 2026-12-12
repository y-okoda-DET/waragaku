import { BACKGROUND_BY_ID, PLAYER_LOOK } from './data/backgrounds'
import { CARDS, CARD_BY_ID, FIRST_NETA, migrateCards, starterCards, usable } from './data/cards'
import { NETA, cardIntro, inHouse, swapCost, topicCard, usesOf } from './neta'
import { showcaseCount } from './showcase'
import { TOTAL_TURNS, expectedClassmates, turnOf, weekInfo } from './data/calendar'
import { CIRCLE_PARTNER, INITIAL_SENIORS, PARTNER_CANDIDATES } from './data/people'
import { DEV_STORIES, classmatesOf, scheduleBondEvent, seniorDrama, tie } from './bonds'
import { advanceRoster, backfillRoster, newRoster } from './roster'
import { KODAWARI, applyKodawari, kodawariOf } from './kodawari'
import { TUNING, addSkill, clamp, count, gain, has, push, removeSkill, story, withGainScale, yen } from './core'
import { STORIES, applyQueue, queueHead } from './events'
import { scriptOf } from './partnerLines'
import { flavor } from './data/flavor'
import { LUCKY, LUCKY_CHANCE } from './data/lucky'
import { RIVAL_SCHEDULE } from './rivalEvents'
import { CAREER_SCENES, careerEvents, pickFlag } from './careers'
import { Rng } from './rng'
import { GRAD_FINAL_RANK, GRAD_PRELIM_RANK, STAGES, performStage } from './stage'
import type { ShowcaseGrade } from './showcase'
import { STAT_KEYS, STAT_LABEL, type CardSlot, type Gender, type GameState, type Origin, type Role, type StageKind, type StageResult, type StatKey, type Stats, type Style } from './types'
import type { Card } from './types'

const FINALISTS = GRAD_PRELIM_RANK.finalists

export interface NewGameInput {
  name: string
  callName: string
  gender?: Gender
  role: Role
  style: Style
  seed?: number
  // 経歴（careers.ts）。卒業するたびに選べる経歴が増える
  background?: string
  // ここから下は固定（大阪から上京して一人暮らし・性別ごとの見た目）。テストだけが変える
  origin?: Origin
  hairColor?: string
  outfit?: string
}

export type DayAction =
  | { type: 'neta' }
  // 場所と練習の中身は選ばない（その週ごとにランダム）。テストでは固定できる
  | { type: 'awase'; place?: 'park' | 'karaoke' | 'family' }
  | { type: 'jishuren'; kind?: JishurenKind }
  | { type: 'baito'; kind?: 'izakaya' }
  | { type: 'jishulive' }
  | { type: 'kangeki' }
  | { type: 'tetsudai' }
  | { type: 'rest' }

export type JishurenKind = 'radio' | 'hassei' | 'kintore' | 'dance'

export type NightAction = { type: 'nomi'; senior: string } | { type: 'douki' } | { type: 'netacho' } | { type: 'egosa' } | { type: 'jikka' } | { type: 'sleep' }

// structuredClone のない少し古いブラウザ（iOS 15.3 以前）では JSON の往復で写す。状態はセーブと同じ形（数・文字・配列・素のオブジェクトだけ）なので、同じ結果になる
export const cloneState = (s: GameState): GameState => (typeof structuredClone === 'function' ? structuredClone(s) : (JSON.parse(JSON.stringify(s)) as GameState))
const clone = cloneState

function withRng(s: GameState, fn: (rng: Rng) => void): void {
  const rng = new Rng(s.rng)
  fn(rng)
  s.rng = rng.seed
}

export function createGame(raw: NewGameInput): GameState {
  const gender = raw.gender ?? 'male'
  const look = PLAYER_LOOK[gender]
  const input = { ...raw, gender, background: raw.background ?? 'fresh', origin: raw.origin ?? 'tokyo', hairColor: raw.hairColor ?? look.hairColor, outfit: raw.outfit ?? look.outfit }
  const bg = BACKGROUND_BY_ID[input.background]
  const base: Stats = { idea: 15, word: 15, expr: 15, guts: 15, adlib: 15, stamina: 15, ...bg.stats }
  const s: GameState = {
    version: 3,
    rng: (input.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0,
    player: { name: input.name, callName: input.callName, gender, background: input.background, origin: input.origin, role: input.role, style: input.style, hairColor: input.hairColor, outfit: input.outfit },
    stats: base,
    condition: 80,
    motivation: 60,
    money: bg.money,
    skills: [...bg.skills],
    partner: null,
    comboName: '',
    seniors: INITIAL_SENIORS.map((x) => ({ ...x })),
    staffEval: 10,
    fans: 0,
    risk: 0,
    cards: starterCards(input.style, bg.cards),
    neta: { cards: { ...FIRST_NETA[input.style] }, polish: 15 },
    netaUses: {},
    netaShown: {},
    netaLast: null,
    teacherEval: 20,
    classRank: 'none',
    classmates: 300,
    turn: 0,
    queueChoice: null,
    counters: {},
    flags: {},
    pending: [],
    weekLog: [],
    lastStage: null,
    stageHistory: [],
    contestResults: [],
    gradRank: null,
    phase: 'event',
  }
  // 高校卒業なら、4人に1人くらい、高校のお笑い大会で賞をとってから入ってくる（乱数の流れを変えないよう、種から別に決める）
  if (input.background === 'fresh' && new Rng((s.rng ^ 0x9e3779b9) >>> 0).chance(0.25)) {
    s.skills.push('koukou_sho')
    s.stats.guts += 6
    s.stats.idea += 4
    for (const sr of s.seniors) sr.respect = clamp(sr.respect + 5)
  }
  for (const id of s.skills) s.counters[`got_${id}`] = 1
  // 同期の名簿の種（どの出席番号に線が引かれるか）。週の乱数とは別に持つ
  s.roster = newRoster(s.rng)
  s.flags.intro = true
  s.flags.met_haibara = true // 入学式で会う
  story(s, 'nyugaku')
  if (bg.startsWithPartner) {
    s.partner = { ...CIRCLE_PARTNER, stats: { ...CIRCLE_PARTNER.stats }, skills: [...CIRCLE_PARTNER.skills], bond: 60, role: input.role === 'boke' ? 'tsukkomi' : 'boke' }
    s.comboName = 'ヤマアラシの午後'
    story(s, 'jissai')
  }
  return s
}

// ---- 1週間の行動 ----

// 自主練の中身。プレイヤーが選ぶ。選ばなかったとき（テストなど）は、ワード力・表現力・体力・対応力のうちいちばん低いものを練習する
const JISHUREN_STAT = { radio: 'word', hassei: 'expr', kintore: 'stamina', dance: 'adlib' } as const
export function jishurenKind(s: GameState): keyof typeof JISHUREN_STAT {
  return (Object.keys(JISHUREN_STAT) as (keyof typeof JISHUREN_STAT)[]).reduce((x, y) => (s.stats[JISHUREN_STAT[y]] < s.stats[JISHUREN_STAT[x]] ? y : x))
}
export function jishurenStat(s: GameState): StatKey {
  return JISHUREN_STAT[jishurenKind(s)]
}

// 家計と体調の数字。画面のヒントや「選べない」判定も、ここの値を使う
export const BAITO_PAY = 30000 // バイト1回（苦学生は1.25倍、まかないは別）
const BAITO_COND = 8
const JISHUREN_COND = 7
const NETA_POLISH = 2
// ネタ作りで新しい札を思いつく割合（思いつかなかった日は、いまの展開の札が1回ぶん練れる）
const NEW_CARD = { base: 0.6, oni: 0.85 }
export const DAY_COST = { jishulive: 2000, kangeki: 1500 } satisfies Partial<Record<DayAction['type'], number>>
export const NIGHT_COST: Record<string, number> = { douki: 2000 }
// 来週の家賃と食費。これが払えないと、昼はバイトしか選べない
export function weeklyNeed(s: GameState): number {
  return 5000 + (s.player.origin === 'tokyo' && !s.flags.isourou ? 10000 : 0) + (has(s, 'rouhi') ? 3000 : 0)
}

// 新しい札を1枚引いて、持ち札に足す。自分の芸風で使える札だけ。まだ手薄な枠・型の札が出やすい（持ち駒が広がるように）
export function drawCard(s: GameState, rng: Rng): Card | null {
  const fresh = CARDS.filter((c) => usable(c, s.player.style) && !s.cards.includes(c.id))
  if (!fresh.length) return null
  const owned = s.cards.map((id) => CARD_BY_ID[id]).filter(Boolean)
  // その枠にまだ1枚も無い型は、4倍出やすい（入学のときはシュールの札が無い。寄席と賞レースの客はシュール好み）。
  // 展開の札（見せ場の題材）は2.5倍出やすい（1年で題材が3〜5つに増えるくらい。門出は予選と決勝で2本要る）
  const weight = fresh.map((c) => {
    const same = owned.filter((o) => o.slot === c.slot && o.kata === c.kata).length
    return (c.slot === 'tenkai' ? 2.5 : 1) * (same ? 1 / (1 + same) : 4)
  })
  let x = rng.next() * weight.reduce((a, b) => a + b, 0)
  const i = weight.findIndex((v) => (x -= v) < 0)
  const card = fresh[i < 0 ? fresh.length - 1 : i]
  s.cards.push(card.id)
  return card
}

function applyDay(s: GameState, a: DayAction, rng: Rng): void {
  const log = s.weekLog
  switch (a.type) {
    case 'neta': {
      gain(s, 'idea', has(s, 'ryousan') ? 3.5 : 2.5)
      // 書くのは、言葉を選ぶ作業でもある（ネタ作りに寄せた年が、発想力だけ伸びて損をしないように）
      gain(s, 'word', 1)
      // 書いているうちに、今のネタの直しどころも見つかる（ネタ作りばかりの年が、完成度で大きく損をしないように）
      s.neta.polish = clamp(s.neta.polish + NETA_POLISH)
      s.condition = clamp(s.condition - 8)
      count(s, 'neta')
      log.push(flavor('netazukuri', rng))
      // 新しい札を思いつくか、いま組んでいる展開の札を書き直して練るか（どちらも無い日は無い）
      const card = rng.chance(has(s, 'netacho_oni') ? NEW_CARD.oni : NEW_CARD.base) ? drawCard(s, rng) : null
      if (card) {
        log.push(flavor('neta_card', rng, { card: card.name }))
        // どんなネタで、何に効くか。ネタ帳で組み替えられる
        log.push(...cardIntro(card, s.player.style))
      } else {
        const now = topicCard(s)
        if (usesOf(s, now.id) < NETA.ohako) {
          s.netaUses = { ...s.netaUses, [now.id]: usesOf(s, now.id) + 1 }
          log.push(`いま組んでいる「${now.name}」を、頭から書き直した。舞台1回ぶん、練れた${usesOf(s, now.id) >= NETA.ohako ? '。もう十八番と呼んでいい' : ''}。`)
        }
      }
      break
    }
    case 'awase': {
      if (!s.partner) {
        log.push(flavor('awase_solo', rng))
        s.neta.polish = clamp(s.neta.polish + 5)
        break
      }
      s.neta.polish = clamp(s.neta.polish + (has(s, 'awasema') ? 15 : 10))
      s.partner.bond = clamp(s.partner.bond + 4)
      s.condition = clamp(s.condition - (has(s, 'awasema') ? 3 : 6))
      count(s, 'awase')
      // 場所はその週の都合で決まる。お金はかからない（割り勘の小銭は生活費のうち）
      const place = a.place ?? rng.pick(['park', 'park', 'family', 'karaoke'] as const)
      if (place === 'park') {
        log.push(flavor('awase_park', rng))
        if (rng.chance(0.3)) story(s, 'park')
        else if (weekInfo(s.turn).month >= 6 && weekInfo(s.turn).month <= 9 && rng.chance(0.5)) log.push(flavor('awase_park_summer', rng))
      } else if (place === 'karaoke') log.push(flavor('awase_karaoke', rng))
      else log.push(flavor('awase_family', rng))
      // 「相方が来ない」は1周に1回だけ（同じ文を2度読ませない）
      if (rng.chance(0.08) && !s.flags.late_partner_seen) {
        s.flags.late_partner_seen = true
        story(s, 'late_partner')
      }
      break
    }
    case 'jishuren': {
      s.condition = clamp(s.condition - JISHUREN_COND)
      // 深夜ラジオ投稿＝ワード力、発声・滑舌＝表現力、筋トレ＝体力、ダンス＝対応力（どれも同じだけ伸びる）
      const kind = a.kind ?? jishurenKind(s)
      if (kind === 'radio') {
        gain(s, 'word', 3.5)
        log.push(flavor('jishuren_radio', rng))
        log.push('言葉を削る力、ワード力が少し鍛えられた気がする。')
      } else if (kind === 'hassei') {
        gain(s, 'expr', 3.5)
        count(s, 'hassei')
        tie(s, 'miyake', 3)
        tie(s, 'kishibe', 2)
        log.push(flavor('jishuren_hassei', rng))
        log.push('声が前に出るようになって、表現力が上がった気がする。')
      } else if (kind === 'kintore') {
        gain(s, 'stamina', 3.5)
        log.push(flavor('jishuren_kintore', rng))
        log.push('体が軽い。体力がついてきた気がする。')
      } else {
        gain(s, 'adlib', 3.5)
        log.push(flavor('jishuren_dance', rng))
        log.push('体が勝手に動くようになって、対応力が上がった気がする。')
      }
      break
    }
    case 'baito': {
      // バイトは居酒屋だけ。まかないで食費が浮く
      const bonus = has(s, 'kugaku') ? 1.25 : 1
      s.money += Math.round(BAITO_PAY * bonus)
      count(s, 'baito')
      s.condition = clamp(s.condition - (has(s, 'makanai') ? 4 : BAITO_COND))
      s.money += has(s, 'makanai') ? 5000 : 2500
      tie(s, 'tencho', 6)
      if (s.flags.met_nakaji) tie(s, 'nakaji', 3)
      log.push(flavor('baito_izakaya', rng))
      // バイト先で先輩芸人のナカジに出会い、何度か一緒に入ると連絡先を交換する
      if (!s.flags.met_nakaji) story(s, 'senpai_nakaji_deai')
      else if (!s.flags.contact_nakaji && (s.counters.baito ?? 0) >= 3) story(s, 'senpai_nakaji_renraku')
      break
    }
    case 'jishulive': {
      s.money -= DAY_COST.jishulive
      s.condition = clamp(s.condition - 6)
      gain(s, 'guts', 2)
      gain(s, 'adlib', 1.5)
      count(s, 'jishulive')
      tie(s, 'nakaji', 3)
      tie(s, 'shihainin', 2)
      const audience = rng.int(3, 18)
      const good = s.stats.adlib + s.stats.guts + s.neta.polish / 2 + rng.int(-20, 20) > 75
      if (good) {
        s.fans += rng.int(1, 3) * (has(s, 'chika') ? 2 : 1)
        log.push(flavor('jishulive_good', rng, { audience: String(audience) }))
      } else log.push(flavor('jishulive_bad', rng, { audience: String(audience) }))
      // 聞いていなかった追加の出費（エントリー料の差額・ノルマ・ドリンク代・打ち上げ代）
      if (rng.chance(0.1)) {
        s.money -= 3000
        log.push(`${flavor('jishulive_fee', rng)}（−3,000円）`)
      }
      break
    }
    case 'kangeki': {
      s.money -= DAY_COST.kangeki
      // 客席で2時間座って帰るだけでも、少しは疲れる（体調を使わない「いちばん得な予定」にしない）
      s.condition = clamp(s.condition - 4)
      gain(s, 'word', 2.5)
      gain(s, 'idea', 1)
      s.motivation = clamp(s.motivation + 4)
      tie(s, 'shihainin', 6)
      log.push(flavor('kangeki', rng))
      break
    }
    case 'tetsudai': {
      // 先輩ライブの裏方。タダ。袖から見られて、知っている先輩には顔を覚えてもらえる
      s.condition = clamp(s.condition - 6)
      gain(s, 'guts', 1)
      gain(s, 'stamina', 1)
      // 認めは少しだけ。知っている先輩がいれば、袖での受け答えで上がったり下がったりする
      for (const sr of s.seniors) if (s.flags[`met_${sr.id}`]) sr.respect = clamp(sr.respect + 1)
      if (s.flags.met_nakaji) tie(s, 'nakaji', 2)
      tie(s, 'haibara', 2)
      count(s, 'tetsudai')
      log.push(flavor('tetsudai', rng))
      const known = s.seniors.filter((sr) => s.flags[`met_${sr.id}`] && sr.id !== 'haibara')
      if (known.length && rng.chance(0.7)) story(s, 'tetsudai_sode', { senior: rng.pick(known).id, v: count(s, 'tetsudai_sode') })
      break
    }
    case 'rest':
      count(s, 'rest')
      s.condition = clamp(s.condition + 30)
      s.motivation = clamp(s.motivation + 5)
      log.push(flavor('rest', rng))
      break
  }
}

function applyNight(s: GameState, a: NightAction, rng: Rng): void {
  const log = s.weekLog
  switch (a.type) {
    case 'nomi': {
      const senior = s.seniors.find((x) => x.id === a.senior)
      if (!senior || !s.flags[`contact_${senior.id}`]) break
      senior.like = clamp(senior.like + (has(s, 'kawaigarare') ? 11 : 7) + (has(s, 'hitorashi') ? 3 : 0))
      s.condition = clamp(s.condition - 10)
      s.money += 2500 // ごちそうになった分、食費が浮く
      // 先輩の飲みに12回ついて行くと、もう誘いを断れなくなる
      if (count(s, 'nomi') >= 12) addSkill(s, 'kotowarenai', '▲先輩の飲みについて行くのも、これで12回目。誘われると、もう断れない。クセ「断れない」がついた。')
      log.push(flavor('nomi', rng, { senior: senior.name }))
      // 飲みを重ねると、その先輩の話が進む（最後の話で特殊能力を受け継げることがある）
      // 山場の週（12月4週・2月2〜4週）は、先輩の話を進めない（最後の通しや打ち上げの前後に、途中の章を挟まない）
      if (!quietWeek(s.turn)) seniorDrama(s, senior.id)
      if (senior.respect >= 40) {
        s.neta.polish = clamp(s.neta.polish + 5)
        log.push(flavor(senior.id === 'nakaji' ? 'nomi_neta_std' : 'nomi_neta', rng, { senior: senior.name }))
      } else if (senior.like >= 50) log.push(flavor('nomi_noneta', rng, { senior: senior.name }))
      if (has(s, 'orei')) {
        senior.like = clamp(senior.like + 3)
        count(s, 'orei')
      } else story(s, 'orei', { senior: senior.id, v: count(s, 'orei_ev') - 1 })
      break
    }
    case 'douki':
      s.money -= NIGHT_COST.douki
      for (const id of classmatesOf(s)) tie(s, id, 4)
      s.motivation = clamp(s.motivation + 6)
      s.condition = clamp(s.condition - 5)
      log.push(flavor('douki', rng))
      break
    case 'netacho':
      s.neta.polish = clamp(s.neta.polish + 4)
      gain(s, 'word', 1)
      s.condition = clamp(s.condition - 3)
      log.push(flavor('netacho', rng))
      break
    case 'egosa': {
      if (s.fans < 3) {
        log.push(flavor('egosa_none', rng, { combo: s.comboName || s.player.callName }))
        break
      }
      const delta = rng.int(-8, 8)
      s.motivation = clamp(s.motivation + delta)
      log.push(flavor(delta >= 0 ? 'egosa_good' : 'egosa_bad', rng, { name: s.player.callName, combo: s.comboName || s.player.callName }))
      // 感想に返事をしたり、名前を覚えたりで、半分くらいの確率でファンが1人増える（やる気が上下するだけの選択肢にしない）
      if (rng.chance(0.5)) {
        s.fans += 1
        log.push('感想をくれた人に、短くお礼を返した。ファンが1人増えた。')
      }
      break
    }
    case 'jikka': {
      s.motivation = clamp(s.motivation + 8)
      // たまに仕送りが届く
      if (rng.chance(0.2)) {
        const amount = rng.pick([10000, 10000, 20000])
        s.money += amount
        log.push(flavor('jikka_shiokuri', rng, { amount: amount.toLocaleString() }))
      } else log.push(flavor('jikka', rng))
      break
    }
    case 'sleep':
      s.condition = clamp(s.condition + 15)
      log.push(flavor('sleep', rng))
      break
  }
}

function weeklyUpkeep(s: GameState, deferRent = false): void {
  if (!deferRent) s.money -= weeklyNeed(s)
  s.condition = clamp(s.condition - 3 + s.stats.stamina / 40)
  // やる気は少しずつ50に戻る
  s.motivation = clamp(s.motivation + ((has(s, 'homerare') ? 62 : 50) - s.motivation) * 0.08)
}

// 夏の強化合宿（9月2週）の参加費。7月から合宿の週まで、育成画面に「合宿費：あと◯円」を出す
export const CAMP_FEE = 40000
export const CAMP_TURN = turnOf(9, 2)
export function campNote(s: GameState): { text: string; short: string; ok: boolean; now: boolean } | null {
  if (s.turn < turnOf(7, 1) || s.turn > CAMP_TURN) return null
  const lack = CAMP_FEE - s.money
  const left = CAMP_TURN - s.turn
  const when = left === 0 ? '今週' : left === 1 ? '来週' : `あと${left}週`
  // short は所持金の下に出す短い形（375px 幅の見出しに収める）
  const text = lack > 0 ? `合宿費：あと${lack.toLocaleString('ja-JP')}円` : '合宿費：足りる'
  return { text: `${text}（${when}）`, short: text, ok: lack <= 0, now: left === 0 }
}

// ネタ見せの並び方。4択は最初の2回だけ出す。3回目からは前回と同じ並び方で並ぶ（出来事は出さず、1行だけ知らせる）。
// 節目の月（クラス替え前の10月、最後の1月）と、早く並ぶと体調が危ない週だけ「いつもどおり／変える」を聞く
// 早く並ぶ人に聞き直す体調の線（本番で噛みやすくなる45と同じ）
const QUEUE_ASK_COND = 45
const QUEUE_DONE = ['2時間前から最前列に並んだ', '1時間前に並んだ', 'ギリギリに行った', 'わざと列の後ろに並んだ']
function queueUp(s: GameState, rng: Rng, month: number): void {
  const last = s.counters.queue_last
  if ((s.counters.queue_n ?? 0) < 2 || last === undefined) return story(s, 'queue')
  if (month === 10 || month === 1) return story(s, 'queue', { again: last })
  if (last <= 1 && s.condition < QUEUE_ASK_COND) return story(s, 'queue', { again: last, tired: 1 })
  applyQueue(s, last, rng)
  s.weekLog.push(`${queueHead(s)}いつもどおり${QUEUE_DONE[last]}。`)
}

// 山場の週：12月4週（セリフが飛ぶ事故と帰り道）、2月2週（門出）、2月3・4週（打ち上げと最後の決断）。
// 発展イベント・ランダムの出来事・解散の危機を挟まない
export function quietWeek(turn: number): boolean {
  const { month, week } = weekInfo(turn)
  return (month === 12 && week === 4) || (month === 2 && week >= 2)
}

// 月イチ寄席のある月（第4週）
const LIVE_MONTHS = [6, 9, 11, 1]

// その週の行事
function scheduleEvents(s: GameState, rng: Rng): void {
  const { month, week } = weekInfo(s.turn)
  const t = s.turn

  if (t === turnOf(4, 4) && !s.partner) {
    const idx = [0, 1, 2, 3].sort(() => rng.next() - 0.5).slice(0, 3)
    story(s, 'aikata_kai', { c0: idx[0], c1: idx[1], c2: idx[2] })
  }
  // ネタ見せ授業は毎月第2週（5月〜1月）
  if (week === 2 && month !== 4 && month !== 2) {
    queueUp(s, rng, month)
    push(s, { type: 'stage', kind: 'netamise' })
  }
  // ライバル（御堂・真壁）の場面。ライブの週は出番の前に起きる
  for (const r of RIVAL_SCHEDULE) if (r.month === month && r.week === week && (!r.style || r.style === s.player.style) && (!r.when || r.when(s))) story(s, r.key)
  if (week === 4 && LIVE_MONTHS.includes(month)) push(s, { type: 'stage', kind: 'live' })
  // 1年間の流れ（scenario/1年間の流れ.md）で足した行事
  // 相方の場面（相方ごとに中身が違う）
  if (s.partner && month === 6 && week === 1) story(s, 'aikata_scene', { n: 0 })
  if (s.partner && month === 9 && week === 3) story(s, 'aikata_scene', { n: 1 })
  if (s.partner && month === 2 && week === 1) story(s, 'aikata_scene', { n: 2 })
  if (month === 5 && week === 1) story(s, 'taichou')
  if (month === 5 && week === 2) story(s, 'senpai_ookouchi_deai')
  if (month === 6 && week === 3 && s.flags.met_ookouchi && !s.flags.contact_ookouchi) story(s, 'senpai_ookouchi_renraku')
  // 休むが5回になったら（あと3回で出席不足）、講師から注意される
  if ((s.counters.rest ?? 0) >= 5 && !s.flags.shusseki_warned) story(s, 'shusseki_chui')
  if (month === 5 && week === 1) story(s, 'nazo_jugyo')
  if (month === 5 && week === 3) story(s, 'mendan')
  if (month === 6 && week === 3) story(s, 'ikitteta')
  if (month === 7 && week === 1) story(s, 'taisaku')
  if (month === 8 && week === 1) story(s, 'natsu_jugyo')
  if (month === 10 && week === 1) story(s, 'kiteinai')
  if (month === 10 && week === 3) story(s, 'tokushin')
  if (month === 10 && week === 4) story(s, 'gakuensai')
  if (month === 11 && week === 3) story(s, 'sankou')
  if (month === 11 && week === 4) story(s, 'finalist')
  if (month === 12 && week === 1 && s.kodawari) story(s, 'shiren')
  if (month === 12 && week === 4 && s.partner) story(s, 'jiko')
  if (month === 1 && week === 1) {
    story(s, 'gaisen')
    story(s, 'tozai_home')
  }
  if (month === 1 && week === 3) story(s, 'kougyou')
  if (month === 2 && week === 4) story(s, 'ketsudan')
  // 賞レースは、やりたいネタの大会だけに出る（コントならコント頂、漫才なら漫才天下一）
  if (month === 7 && week === 3 && s.player.style === 'conte') story(s, 'contest_entry', { kind: 'contest_conte' })
  if (month === 8 && week === 3 && s.player.style === 'manzai') story(s, 'contest_entry', { kind: 'contest_manzai' })
  if (month === 9 && week === 1) s.weekLog.push('もうすぐ9月2週の強化合宿。参加費4万円は、出発の朝に現金で払う。', `来週の朝、財布に4万円あれば行ける。いま、財布の中は${yen(s.money)}。`)
  if (month === 9 && week === 2) story(s, 'gasshuku')
  if (month === 12 && week === 1 && s.player.background === 'circle' && s.partner?.name === '佐倉' && !s.flags.naitei_done) {
    s.flags.naitei_done = true
    story(s, 'naitei')
  }
  if (month === 12 && week === 3) story(s, 'tozai_select')
  if (month === 1 && week === 2) story(s, 'audition')
  if (month === 2 && week === 2) {
    // 門出の前の晩に、相方と最後の通しをやる（12月に飛んだくだりの続きを、最後まで聞く）
    if (s.partner) story(s, 'saigo_no_tooshi')
    story(s, 'grad_intro')
  }
  // その経歴だけの出来事（careers.ts）
  for (const key of careerEvents(s, month, week)) story(s, key)

  // 発展イベントかランダムイベント（週に1つまで）。発展イベントが起きられるなら、そちらを優先しやすい
  // 10月からは毎週なにかの行事があるので、発展イベントだけは行事の週にも（半分くらいの確率で）起きる
  const free = s.pending.length === 0
  // 山場の週は、ひと続きの場面のあいだに別の人の話を挟まない
  const quiet = quietWeek(s.turn)
  const bonded = (free ? rng.chance(0.7) : s.turn >= turnOf(10, 1) && rng.chance(0.5)) && !quiet && scheduleBondEvent(s, rng)
  if (!bonded && !quiet && s.pending.length === 0 && rng.chance(0.25)) {
    const pool: [string, Record<string, string | number>?][] = []
    // 「ネタを一行も書かない相方」の話なので、ネタを書く堂島と佐倉には起きない
    if (s.partner && s.partner.name !== '堂島' && s.partner.name !== '佐倉') pool.push(['shinneta'])
    if (s.partner) pool.push(['loan'])
    // 相方と仲がいいときほど、ささいな喧嘩が起きやすい
    if (s.partner && s.partner.bond >= 50) pool.push(['kenka', { v: rng.int(0, 2) }], ['kenka', { v: rng.int(0, 2) }])
    pool.push(['line_kidoku'], ['barashi'])
    if (s.player.origin === 'tokyo') pool.push(['coin_shower'])
    const friend = s.seniors.find((x) => x.like >= 40)
    if (friend) pool.push(['hikkoshi', { senior: friend.id }])
    if ((s.counters.jishulive ?? 0) >= 4 && !s.flags.chokueigyou_seen && month >= 8) pool.push(['chokueigyou'], ['chokueigyou'])
    const [key, params] = rng.pick(pool)
    story(s, key, params)
  }
  // 事務所に内緒の営業の話は、自主ライブ界隈で顔が売れてくると、行事の週にも来る
  else if (!free && !bonded && !quiet && month >= 10 && (s.counters.jishulive ?? 0) >= 4 && !s.flags.chokueigyou_seen && rng.chance(0.2)) story(s, 'chokueigyou')
  // 解散の危機も山場の週には重ねない（2月4週は「4月から」が同じ役目を持つ）。次の週に回る
  if (s.partner && s.partner.bond < 12 && !s.flags.kaisan_warned && !quiet) {
    s.flags.kaisan_warned = true
    story(s, 'kaisan')
  }
  if (s.money < 0) story(s, 'debt')
}

// 予定の画面には書いていない、たまに起きる能力アップ
function lucky(s: GameState, key: string, rng: Rng): void {
  const list = LUCKY[key]
  if (!list || !rng.chance(LUCKY_CHANCE)) return
  const l = rng.pick(list)
  gain(s, l.stat, l.amount)
  s.weekLog.push(l.line)
  s.weekLog.push(`${STAT_LABEL[l.stat]}が${l.amount >= 3 ? 'ぐっと' : '少し'}上がった。`)
}

export function runWeek(prev: GameState, day: DayAction, night: NightAction): GameState {
  const s = clone(prev)
  s.weekLog = []
  s.queueChoice = null
  withRng(s, (rng) => {
    withGainScale(TUNING.action, () => {
      applyDay(s, day, rng)
      lucky(s, day.type, rng)
      s.dayLines = s.weekLog.length
      applyNight(s, night, rng)
      lucky(s, night.type, rng)
    })
    // 合宿の週は、出発の朝に参加費を払ってから、その週の家賃と食費を払う（財布に4万円あれば行ける）
    // 払えない週は、いつもどおり先に家賃と食費を払う
    const camp = s.turn === CAMP_TURN && s.money >= CAMP_FEE
    if (camp) s.counters.rent_due = weeklyNeed(s)
    weeklyUpkeep(s, camp)
    scheduleEvents(s, rng)
  })
  s.phase = 'event'
  return s
}

// ---- イベント処理 ----

export function resolveStory(prev: GameState, choice: number, text?: string): GameState {
  const s = clone(prev)
  const ev = s.pending.shift()
  if (!ev || ev.type !== 'story') return prev
  s.weekLog = []
  applyKodawari(s, ev.key, choice)
  if (CAREER_SCENES.some((c) => c.key === ev.key)) s.flags[pickFlag(ev.key, choice)] = true
  const k = ev.key in DEV_STORIES ? TUNING.bond : TUNING.event
  withRng(s, (rng) => withGainScale(k, () => STORIES[ev.key].resolve?.(s, choice, rng, ev.params ?? {}, text)))
  // 試練で譲れないものを曲げたかどうかは、寸評で使う
  if (ev.key === 'shiren' && kodawariOf(s, ev.key, choice) === 'bend') s.flags.shiren_bent = true
  // 合宿の受付が済んだら、あと回しにしていたその週の家賃と食費を払う
  if (ev.key === 'gasshuku' && s.counters.rent_due) {
    s.money -= s.counters.rent_due
    s.counters.rent_due = 0
    if (s.money < 0 && s.flags.gasshuku_went) s.weekLog.push('参加費を払ったら、今週の家賃が足りなくなった。大家さんに、来週まで待ってもらった。')
  }
  return s
}

export function doStage(prev: GameState, showcase: ('great' | 'good' | 'miss')[] = []): GameState {
  const s = clone(prev)
  const ev = s.pending.shift()
  if (!ev || ev.type !== 'stage') return prev
  s.weekLog = []
  withRng(s, (rng) => {
    const r = performStage(s, ev.kind, rng, showcase)
    if (!r.unseen) {
      withGainScale(TUNING.stage, () => applyStageEffects(s, r, rng))
      // 舞台にかけた展開の札は、1回ぶん練れる。次に同じ札をかけたら、その札の次の見せ場が出る
      const id = topicCard(s).id
      s.netaUses = { ...s.netaUses, [id]: (s.netaUses?.[id] ?? 0) + 1 }
      s.netaShown = { ...s.netaShown, [id]: (s.netaShown?.[id] ?? 0) + showcaseCount(ev.kind) }
      if (inHouse(ev.kind)) s.netaLast = id
    }
    s.lastStage = r
    s.stageHistory.push(r)
  })
  return s
}

// 見せ場の手ごたえ。うまくいった分だけ担当の能力が伸び、スベった分は度胸だけが残る
// ドッの伸びは、週の計画より見せ場の出来で評価が決まりすぎないように抑えてある（scripts/balance.ts で確かめる）
const SHOWCASE_GREAT = 1.5
const SHOWCASE_GAIN: Record<Role, Record<ShowcaseGrade, [StatKey, number][]>> = {
  boke: { great: [['idea', SHOWCASE_GREAT], ['word', 1]], good: [['idea', 1]], miss: [['guts', 0.5]] },
  tsukkomi: { great: [['expr', SHOWCASE_GREAT], ['word', 1]], good: [['expr', 1]], miss: [['guts', 0.5]] },
}

function applyShowcaseGains(s: GameState, r: StageResult): void {
  const grades = r.showcase ?? []
  if (!grades.length) return
  const total: Partial<Record<StatKey, number>> = {}
  for (const g of grades) for (const [k, v] of SHOWCASE_GAIN[s.player.role][g]) total[k] = (total[k] ?? 0) + v
  const parts: string[] = []
  for (const [k, v] of Object.entries(total) as [StatKey, number][]) {
    const d = gain(s, k, v)
    if (d > 0) parts.push(`${STAT_LABEL[k]}＋${Math.round(d * 10) / 10}`)
  }
  const greats = grades.filter((g) => g === 'great').length
  if (greats && s.partner) {
    s.partner.bond = clamp(s.partner.bond + greats * 2)
    parts.push(`相方との関係＋${greats * 2}`)
  }
  if (parts.length) r.lines.push(`見せ場の手ごたえ：${parts.join('、')}`)
}

function applyStageEffects(s: GameState, r: GameState['lastStage'] & {}, rng: Rng): void {
  const spec = STAGES[r.kind]
  count(s, `level${r.level}`)
  if (r.level === 0) count(s, 'suberi')
  if (spec.big && r.level === 3) count(s, 'bigLevel3')
  // 見せ場を全部決めて、爆笑を取った舞台（独壇場）
  if (r.tally?.dokudan) count(s, 'dokudan')
  if (spec.audience === 'general' && r.level >= 2) count(s, 'generalUke')
  if (r.level >= 2 && s.neta.cards.tsukami) count(s, 'tsukamiUke')

  // やる気
  if (r.level === 0) s.motivation = clamp(s.motivation - (has(s, 'hagane') || has(s, 'homerare') ? 3 : 8))
  if (r.level >= 2) s.motivation = clamp(s.motivation + 5)
  // 舞台に立つたびに、度胸と対応力が少し付く
  gain(s, 'guts', 0.1 + r.level * 0.1)
  gain(s, 'adlib', 0.2 + r.level * 0.1)
  applyShowcaseGains(s, r)

  // 見ていた人の評価（認められ度は、ウケたときだけ上がる）
  if (r.level >= 2) for (const sr of s.seniors) sr.respect = clamp(sr.respect + Math.round((r.level === 3 ? 5 : 3) * (has(s, 'mitomesase') ? 1.6 : 1)))

  switch (r.kind) {
    case 'netamise': {
      let d = r.level * 4 - 2
      if (has(s, 'shiagari')) d = Math.round(d / 2)
      if (has(s, 'yomi') && d > 0) d += 2
      s.teacherEval = clamp(s.teacherEval + d)
      // 授業で顔を合わせる人たち
      tie(s, 'tsujido', r.level >= 2 ? 3 : 1)
      tie(s, 'miyake', 3)
      tie(s, 'haibara', s.queueChoice === 'early2' ? 5 : 2)
      tie(s, 'mido', 3)
      tie(s, 'makabe', 3)
      if (r.level <= 1 && has(s, 'kyuushuu')) {
        gain(s, 'idea', 2)
        gain(s, 'word', 1.5)
      }
      if (r.level === 0) count(s, 'dame')
      if (r.level === 3 && has(s, 'shiagari')) removeSkill(s, 'shiagari', '結果を出したら、講師が細かく見てくれるようになった。「仕上がってる扱い」が解けた。')
      break
    }
    case 'live':
      s.fans += r.level * 3 + (r.level === 3 ? 5 : 0)
      s.staffEval = clamp(s.staffEval + r.level * 2)
      // 順位は結果画面の「20組中◯位」と同じものを使う
      if (r.rank === 1) r.lines.push('作家票・社員票で1位になった。')
      else if (r.rank && r.rank <= 3) r.lines.push(`作家票・社員票で上位3組に入った（${r.rank}位）。`)
      break
    case 'contest_conte':
    case 'contest_manzai': {
      const passed = r.score >= spec.difficulty + 8
      r.passed = passed
      const name = r.kind === 'contest_conte' ? 'コント頂' : '漫才天下一'
      s.contestResults.push({ name, result: passed ? '1回戦通過（2回戦敗退）' : '1回戦敗退' })
      r.lines.push('夜、公式サイトの結果ページを何度も更新した。')
      r.lines.push(passed ? `${s.comboName}の名前があった。` : `${s.comboName}の名前は、なかった。`)
      r.verdict = { head: '結果発表', text: passed ? '通過！' : '敗退', good: passed }
      if (passed) {
        s.teacherEval = clamp(s.teacherEval + 10)
        s.staffEval = clamp(s.staffEval + 8)
        count(s, 'contestPass')
      }
      // 同じ大会に出ていたライバルの場面は、結果が出たその夜に起きる
      story(s, r.kind === 'contest_conte' ? 'rival_onaji_kumi' : 'rival_kekka_page')
      break
    }
    case 'gasshuku':
      // 前の晩に止められたネタで、どこまで取り返せたか
      if (s.flags.gasshuku_0) {
        r.lines.push(r.level >= 1 ? '辻堂「……頭から変えてきたな」' : '辻堂「頭から変えてきたんはええ。中身が追いついてへん」')
        s.teacherEval = clamp(s.teacherEval + 3)
        tie(s, 'tsujido', 3)
      }
      else if (s.flags.gasshuku_1) r.lines.push('辻堂「……同じもんやな。仕上がりだけは上がっとる」')
      if (r.level >= 2) {
        r.verdict = { head: '強化合宿', text: 'MVP！', good: true }
        r.lines.push('辻堂は、昨日と同じ席で腕を組んだまま、1回だけ頷いた。')
        r.lines.push('合宿の閉会式で、MVPに名前を呼ばれた。「MVPは必ず売れる」というジンクスがあるらしい。')
        s.motivation = clamp(s.motivation + 15)
        s.staffEval = clamp(s.staffEval + 10)
        s.teacherEval = clamp(s.teacherEval + (s.flags.gasshuku_1 ? 2 : 6))
        tie(s, 'tsujido', 6)
        count(s, 'mvp')
      } else if (r.level === 1) {
        r.lines.push('辻堂「……昨日よりはマシや。マシなだけや」')
        r.lines.push('帰りのバスは、一番前ではなかった。それだけで、少しほっとした。')
        s.motivation = clamp(s.motivation + 5)
        tie(s, 'tsujido', 3)
      } else {
        r.lines.push('辻堂は、何も言わずに次の組を呼んだ。')
        r.lines.push('帰りのバスは一番前、辻堂の隣だった。高速を降りるまで、ひとことも話さなかった。')
        tie(s, 'tsujido', 2)
        gain(s, 'guts', 2)
      }
      break
    case 'sankou':
      s.staffEval = clamp(s.staffEval + 2 + r.level * 2)
      s.fans += 2 + r.level * 2
      r.lines.push(r.level >= 2 ? '終演後、他校の講師に「どこのクラス？」と聞かれた。' : r.level === 1 ? 'ワイシャツ同盟のほうが、ひとつ多く笑いを取っていた。' : '他校の生徒が、終わるまでずっとパンフレットを読んでいた。')
      break
    case 'tozai':
      s.staffEval = clamp(s.staffEval + r.level * 4)
      s.fans += r.level * 4
      break
    case 'grad_prelim': {
      const groups = Math.round(s.classmates / 2)
      const p = 1 / (1 + Math.exp(-(r.score - GRAD_PRELIM_RANK.center) / GRAD_PRELIM_RANK.scale))
      const rank = Math.max(1, Math.min(groups, Math.round((1 - p) * groups) + rng.int(0, 2)))
      r.rank = rank
      // 袖で相方の賭けに乗っていたら、結果の前に、その舞台の場面を会話画面で見せる
      const hit = s.flags.aikata_yama ? scriptOf(s)?.yamaHit(s, r.level >= 2, s.player.callName) : undefined
      if (hit?.length) r.prelude = { title: '門出の舞台', place: 'butai', lines: hit }
      r.lines.push(`予選の順位は${groups}組中${rank}位。`)
      r.verdict = { head: `予選 ${groups}組中`, text: rank <= FINALISTS ? `${rank}位 決勝進出！` : `${rank}位`, good: rank <= FINALISTS }
      if (rank <= FINALISTS) {
        r.lines.push('決勝進出。2本目をやる。')
        // 決勝は、ライバルの組のすぐあとが出番。袖からライバルの出番を見てから、2本目に出る
        story(s, 'kadode_rival', { from: 'sode' })
        push(s, { type: 'stage', kind: 'grad_final' })
      } else {
        s.gradRank = rank
        // 決勝に残れなかったときの講評は、辻堂の一言にする（笑いは取れたのに落ちた理由を、ここで言う）
        r.comment = r.level >= 2 ? '辻堂「ウケた。……ウケただけの組が、今日は山ほどおった」' : '辻堂「おもんない。……1年、それを言い続けて悪かったな。次」'
        r.lines.push('決勝は、客席から観る。')
        story(s, 'kadode_rival', { from: 'seki' })
      }
      break
    }
    case 'grad_final': {
      const p = 1 / (1 + Math.exp(-(r.score - GRAD_FINAL_RANK.center) / GRAD_FINAL_RANK.scale))
      const rank = Math.max(1, Math.min(8, Math.round((1 - p) * 8) + 1))
      r.rank = rank
      s.gradRank = rank
      r.lines.push(rank === 1 ? '優勝。卒業総代に選ばれた。' : `決勝${rank}位。`)
      r.verdict = { head: '卒業大会「門出」決勝', text: rank === 1 ? '優勝！' : `${rank}位`, good: rank <= 3 }
      // 結果発表とライバルの結果は、結果カードのあとの会話画面で見せる（kadode_kekka）【物語の回収】
      story(s, 'kadode_kekka')
      if (rank === 1) s.fans += 30
      break
    }
  }
}

// イベントが全部終わったときに呼ぶ。入学直後のイベントなら1週目を始め、それ以外は次の週へ進める
export function endEvents(prev: GameState): GameState {
  if (prev.phase === 'result') return prev
  if (prev.flags.intro) {
    const s = clone(prev)
    s.flags.intro = false
    s.phase = 'week'
    return s
  }
  // 週をまたいだあとの出来事（10月のクラス替え）を読み終えたら、その週の予定を決める画面へ。もう一度週を進めない
  if (prev.flags.between) {
    const s = clone(prev)
    s.flags.between = false
    s.phase = 'week'
    return s
  }
  return finishWeek(prev)
}

export function finishWeek(prev: GameState): GameState {
  const s = clone(prev)
  s.weekLog = []
  withRng(s, (rng) => {
    checkSkills(s)
    // 月初のクラス更新（10月から）
    const { month, week } = weekInfo(s.turn)
    if (week === 2 && [10, 11, 12, 1].includes(month)) {
      const before = s.classRank
      s.classRank = s.teacherEval >= 55 ? 'matsu' : s.teacherEval >= 35 ? 'take' : 'ume'
      if (s.classRank === 'ume') count(s, 'ume')
      if (month === 10) story(s, 'class_change')
      else if (before !== s.classRank) s.weekLog.push(`クラスが${{ none: '', ume: '梅組', take: '竹組', matsu: '松組' }[s.classRank]}に変わった。`)
      // 上がれなかった月は、組が何で決まるかを言う（舞台で1位でも梅組のまま、の理由が分かるように）
      else if (s.classRank !== 'matsu') s.weekLog.push(`組の見直しがあった。${s.classRank === 'ume' ? '梅組' : '竹組'}のまま。組は舞台の順位ではなく、講師の評価で決まる（いま${Math.round(s.teacherEval)}。${s.classRank === 'ume' ? '竹組は35' : '松組は55'}から）。`)
    }
    s.turn += 1
    // 同期の人数は、前の週より増えない（辞めた人は戻らない）。門出の週のあとは動かさない（門出に出た人数＝卒業式の人数）
    const roll = Math.max(90, expectedClassmates(s.turn) + rng.int(-3, 3))
    if (s.turn <= turnOf(2, 2)) s.classmates = Math.min(s.classmates, roll)
    // 名簿に、この週に辞めた人のぶんの線を引く（線の数＝300−在籍数。名前のある人が辞めた週は、必ず1人減る）
    advanceRoster(s)
    if (s.turn >= TOTAL_TURNS) {
      s.turn = TOTAL_TURNS
      if ((s.counters.rest ?? 0) >= 8 || has(s, 'chikoku')) story(s, 'kyusai')
      story(s, 'sotsugyo')
    }
  })
  s.lastStage = null
  s.phase = s.pending.length ? 'event' : 'week'
  // 卒業（最後の週のあと）は、出来事を読み終えると結果画面へ進むので印を付けない
  if (s.pending.length && s.turn < TOTAL_TURNS) s.flags.between = true
  return s
}

// 極み「秘蔵っ子」の線。先輩ひとりと、仲も認めもここまで積んだ人だけ（160周で、高校卒業 うまい16%・すごくうまい36%、大学お笑い 26%・40%、元会社員 8%・9%）。
// 認め（舞台でウケ続けないと貯まらない）に加えて、仲も90（同じ先輩のところへ通い続けないと届かない）で絞る
export const KUMI = { like: 90, respect: 92 }
// 武器「苦学生」に要るバイトの回数
export const KUGAKU_BAITO = 8

// 極み「ネタの泉」に要るネタ作りの回数（量産型＋ネタ帳の鬼も要る）
export const IZUMI_NETA = 12
// 極み「名コンビ」の線（ネタ合わせの回数、独壇場＝見せ場を全部ドッで決めて爆笑を取った舞台の回数）
// 相方一筋の遊び方で、高校卒業 2／120、大学お笑い 15／120、元会社員 3／120。狙わない遊び方では 0（POL=相方 npx vite-node scripts/balance.ts 120 extra）
export const MEIKONBI = { awase: 16, dokudan: 12 }

function checkSkills(s: GameState): void {
  const c = (k: string) => s.counters[k] ?? 0
  if (c('tsukamiUke') >= 3) addSkill(s, 'tsukami', '最初の一言でつかむ舞台が、3回続いた。武器「ツカミ名人」を身につけた。')
  if (c('neta') >= 8) addSkill(s, 'ryousan', 'ネタ作りの日を重ねて、書くのが速くなった。武器「量産型」を身につけた。')
  if (c('level3') >= 2) addSkill(s, 'honban', '大きくウケた舞台が2回あった。本番の空気が怖くなくなった。武器「本番に強い」を身につけた。')
  if (c('hassei') >= 4) addSkill(s, 'kamanai', '発声と滑舌の練習を続けて、口が回るようになった。武器「噛まない」を身につけた。')
  if (c('hassei') >= 8) addSkill(s, 'koega', '発声練習を何度も重ねて、マイクなしでも後ろまで届くようになった。武器「声がデカい」を身につけた。')
  if (s.player.style === 'conte' && s.stats.expr >= 45) addSkill(s, 'hyoui', '表現力が上がって、コントの役に入りきれるようになった。武器「憑依型」を身につけた。')
  if (s.player.style === 'manzai' && s.stats.word >= 45) addSkill(s, 'hayakuchi', 'ワード力が上がって、言葉が詰まらずに出てくるようになった。武器「早口」を身につけた。')
  if (c('contestPass') >= 1) addSkill(s, 'battle', '賞レースの予選を通った。勝ち方が、少し見えた。武器「バトル脳」を身につけた。')
  if (c('nomi') >= 6) addSkill(s, 'kawaigarare', '先輩の飲みに何度も付き合ううちに、向こうから声がかかるようになった。武器「かわいがられ」を身につけた。')
  if (c('orei') >= 4) addSkill(s, 'orei', '翌朝のお礼を欠かさず送っていたら、手が勝手に動くようになった。武器「お礼が早い」を身につけた。')
  if (c('dame') >= 4) addSkill(s, 'hagane', 'ダメ出しに慣れてきた。武器「鋼のメンタル」を身につけた。')
  if (c('baito') >= KUGAKU_BAITO) addSkill(s, 'kugaku', `バイトのシフトを${KUGAKU_BAITO}回こなした。働きながら続けるのが、当たり前になった。武器「苦学生」を身につけた。`)
  if (s.partner && s.partner.bond >= 80) addSkill(s, 'aikata', '相方との関係が、言わなくても通じるところまで来た。武器「相方思い」を身につけた。')
  if (c('ume') >= 2) addSkill(s, 'zassou', '梅組の空気にも慣れた。武器「雑草魂」を身につけた。')
  if (c('suberi') >= 3 && s.stats.adlib >= 35) addSkill(s, 'suberikaeshi', 'スベった舞台を何度も経験して、スベったあとの一言が出るようになった。武器「スベり返し」を身につけた。')
  if (has(s, 'gakusei') && c('generalUke') >= 2 && s.stats.adlib >= 40) {
    removeSkill(s, 'gakusei', '一般のお客さんの笑いどころがつかめてきた。')
    addSkill(s, 'kurouto', '「学生お笑い臭」が化けて、武器「玄人殺し」になった。')
  }
  if (has(s, 'agari') && s.stats.guts >= 50) removeSkill(s, 'agari', '舞台に慣れて「あがり症」が消えた。')
  // 極みは、うまく遊ぶだけでは届かない。それぞれ違う道を最後まで通した人だけが着く
  if (has(s, 'honban') && has(s, 'tsukami') && c('bigLevel3') >= 2 && c('contestPass') >= 1)
    addSkill(s, 'bakushou', '賞レースの1回戦を抜け、2,000人のホールでも大阪の劇場でも爆笑を取った。極み「爆笑請負人」に到達した。')
  if (has(s, 'ryousan') && has(s, 'netacho_oni') && c('neta') >= IZUMI_NETA)
    addSkill(s, 'izumi', 'ネタ帳が何冊目か、もう数えていない。書けない日がなくなった。極み「ネタの泉」に到達した。')
  if (has(s, 'suberikaeshi') && c('ume') >= 1 && s.classRank === 'matsu' && c('bigLevel3') >= 1)
    addSkill(s, 'tatakiage', '梅組でスベり、松組まで上がり、大舞台で爆笑を取った。スベった数だけ強い。極み「叩き上げ」に到達した。')
  // 名コンビ：相方と合わせ続け（12回）、合宿でMVPを取り、見せ場を全部決めて爆笑を取った舞台（独壇場）が12回ある組だけ（相方一筋で1〜2割）
  if (has(s, 'aikata') && s.partner && s.partner.bond >= 100 && c('awase') >= MEIKONBI.awase && c('mvp') >= 1 && c('dokudan') >= MEIKONBI.dokudan)
    addSkill(s, 'meikonbi', '合宿でMVPを取り、舞台を何度も2人の独壇場にした。目を見なくても、相方の次の一言が分かる。極み「名コンビ」に到達した。')
  const patron = s.seniors.find((x) => x.like >= KUMI.like && x.respect >= KUMI.respect)
  if (patron && !has(s, 'kumi')) {
    addSkill(s, 'kumi', `${patron.name}さんと仲良くなり、芸も認めてもらえた。この人が引き上げてくれる。極み「秘蔵っ子」に到達した。`)
    s.flags[`patron_${patron.id}`] = true
  }
}

// 次の舞台と、そこまでの週数（0＝今週の予定のあと、1＝来週）。育成画面の「次の舞台：◯◯（来週）」に使う。
// 毎月のネタ見せ・寄席・賞レース・卒業大会は決まった週にある。選抜の舞台（三校・東西）は、いま選ばれる見込みのときだけ数える
export function nextStageOf(s: GameState): { kind: StageKind; title: string; short: string; weeks: number; when: string } | null {
  if (s.turn >= TOTAL_TURNS) return null
  const picked = s.classRank === 'matsu'
  for (let t = s.turn; t < TOTAL_TURNS; t++) {
    const { month, week } = weekInfo(t)
    let kind: StageKind | null = null
    if (week === 2 && month !== 4 && month !== 2) kind = 'netamise'
    else if (week === 4 && LIVE_MONTHS.includes(month)) kind = 'live'
    else if (month === 7 && week === 3 && s.player.style === 'conte') kind = 'contest_conte'
    else if (month === 8 && week === 3 && s.player.style === 'manzai') kind = 'contest_manzai'
    else if (month === 11 && week === 3 && (picked || s.flags.tokushin)) kind = 'sankou'
    else if (month === 12 && week === 3 && picked) kind = 'tozai'
    else if (month === 1 && week === 1 && s.flags.tozai_chosen) kind = 'tozai'
    else if (month === 2 && week === 2) kind = 'grad_prelim'
    if (!kind) continue
    const weeks = t - s.turn
    return { kind, title: STAGES[kind].title, short: STAGE_SHORT[kind], weeks, when: weeks === 0 ? '今週' : weeks === 1 ? '来週' : `あと${weeks}週` }
  }
  return null
}
// 育成画面の「のこり◯週 ／ 同期◯人 ／ ◯組」の行に足す文。次の舞台がなければ空。
// 375px 幅の1行に収めるため「次：ネタ見せ（来週）」の短い形にしてある（「次の舞台：」だと10月以降に33px はみ出す）
export function nextStageLabel(s: GameState): string {
  const n = nextStageOf(s)
  return n ? `次：${n.short}（${n.when}）` : ''
}
// 育成画面の1行に収まる短い呼び名
const STAGE_SHORT: Record<StageKind, string> = {
  netamise: 'ネタ見せ',
  live: '寄席',
  contest_conte: 'コント頂',
  contest_manzai: '漫才天下一',
  gasshuku: '合宿の発表会',
  sankou: '三校対抗戦',
  tozai: '東西寄席',
  grad_prelim: '門出',
  grad_final: '門出 決勝',
}

export function currentEvent(s: GameState) {
  return s.pending[0] ?? null
}

export function nextCandidates(): string[] {
  return PARTNER_CANDIDATES.map((p) => p.name)
}

export function moneyText(s: GameState): string {
  return yen(s.money)
}

// ---- セーブ ----
const SAVE_KEY = 'lough-academy-save-v2'


// 読んでいる途中だった画面。エンジンの状態には入れず、セーブにだけ添える（リロードしても、同じ結果の画面から再開できるように）
// popup：週のできごと・出来事の「その結果」・お知らせの会話画面。stageShown：舞台の結果の画面
export interface ResumeView {
  popup?: { title: string; lines: string[]; dayLines?: number; startPlace?: string } | null
  stageShown?: boolean
  // 見せ場の途中経過。at はどの舞台か（週/舞台の回数/種類）。答えた分は、読み込み直しても答え直せない
  showcase?: { at: string; picks: unknown[]; conte?: unknown } | null
}

// 残せたら true。育成画面の「セーブ」ボタンは、この答えで「残せた／残せなかった」を出し分ける
export function save(s: GameState, view?: ResumeView): boolean {
  try {
    // 印は「何も出していない」ときも書く（印のない古いセーブと区別するため）
    localStorage.setItem(SAVE_KEY, JSON.stringify(view ? { ...s, resume: { popup: view.popup ?? null, stageShown: !!view.stageShown, showcase: view.showcase ?? null } } : s))
    return true
  } catch {
    // 保存できない環境でも遊べるようにする
    return false
  }
}

// この端末で続きを残せるか（プライベートブラウズや容量切れでは残せない）。題名画面で先に知らせる
export function canSave(): boolean {
  try {
    const k = `${SAVE_KEY}-probe`
    localStorage.setItem(k, '1')
    localStorage.removeItem(k)
    return true
  } catch {
    return false
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')

// セーブの中身を確かめて、遊べる形に整える。形が合わなければ null（「続きから」を出さない）。
// 版が上がって名前が消えた出来事・舞台は、予定から外すだけにして続きを遊べるようにする
export function sanitizeSave(raw: unknown): { state: GameState; view: ResumeView | null } | null {
  if (!isObj(raw) || raw.version !== 3) return null
  const { resume, ...rest } = raw
  const s = rest as unknown as GameState
  const p = s.player as unknown
  if (!isObj(p) || typeof p.name !== 'string' || typeof p.callName !== 'string') return null
  if (!['boke', 'tsukkomi'].includes(p.role as string) || !['manzai', 'conte'].includes(p.style as string)) return null
  if (typeof p.background !== 'string' || !BACKGROUND_BY_ID[p.background]) return null
  if (!isObj(s.stats) || !STAT_KEYS.every((k) => isNum(s.stats[k]))) return null
  if (![s.condition, s.motivation, s.money, s.turn, s.rng, s.classmates, s.fans, s.teacherEval, s.staffEval].every(isNum)) return null
  if (s.turn < 0 || s.turn > TOTAL_TURNS) return null
  if (!['week', 'event', 'ending', 'result'].includes(s.phase)) return null
  if (!isStrings(s.skills) || !isStrings(s.cards)) return null
  if (!isObj(s.neta) || !isObj(s.neta.cards) || !isNum(s.neta.polish)) return null
  if (!isObj(s.counters) || !isObj(s.flags)) return null
  // 数える値は0以上の整数だけ残す（段の番号に使うので、負・小数・文字があると落ちる）
  for (const k of Object.keys(s.counters)) if (!Number.isInteger(s.counters[k]) || s.counters[k] < 0) delete s.counters[k]
  // 並び方の番号は0〜3（文と効果の表を引く）
  if (s.counters.queue_last !== undefined && s.counters.queue_last > 3) delete s.counters.queue_last
  if (s.kodawari !== undefined && !Object.prototype.hasOwnProperty.call(KODAWARI, s.kodawari as string)) delete s.kodawari
  if (s.ties !== undefined && (!isObj(s.ties) || !Object.values(s.ties).every(isNum))) delete s.ties
  if (s.gifts !== undefined && (!isObj(s.gifts) || !Object.values(s.gifts).every((v) => typeof v === 'string'))) delete s.gifts
  if (s.dayLines !== undefined && !isNum(s.dayLines)) delete s.dayLines
  if (!Array.isArray(s.seniors) || !s.seniors.every((x) => isObj(x) && typeof x.id === 'string' && isNum(x.like) && isNum(x.respect))) return null
  // 名前は台本を引く鍵に使う。オブジェクトの持ち物でない名前（__proto__ など）は弾く
  if (isObj(s.partner) && ['__proto__', 'constructor', 'prototype'].includes(s.partner.name as string)) return null
  if (s.partner != null && (!isObj(s.partner) || typeof s.partner.name !== 'string' || !isObj(s.partner.stats) || !isNum(s.partner.bond) || !isStrings(s.partner.skills))) return null
  // ネタ帳に、今の版にない札が残っていたら外す（点の計算で落ちないように）
  // 持ち札は今の決まりに直す（自分の芸風で使えない札は代わりの札に。入学のときの札が欠けていたら足す）
  s.cards = migrateCards(p.style as Style, s.cards)
  for (const slot of ['tsukami', 'tenkai', 'ochi'] as CardSlot[]) {
    const c = CARD_BY_ID[s.neta.cards[slot] ?? '']
    // 組んであった札が無い・使えない・枠が違うときは、入学のときの札に戻す
    if (!usable(c, p.style as Style) || c.slot !== slot || !s.cards.includes(c.id)) s.neta.cards[slot] = FIRST_NETA[p.style as Style][slot]
  }
  // 練りの記録（古いセーブにはない）。0以上の整数で、今ある札のぶんだけ残す
  const okCount = (v: unknown): Record<string, number> => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k, n]) => own(CARD_BY_ID, k) && Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1000)) as Record<string, number> : {})
  s.netaUses = okCount(s.netaUses)
  s.netaShown = okCount(s.netaShown)
  s.netaLast = typeof s.netaLast === 'string' && own(CARD_BY_ID, s.netaLast) ? s.netaLast : null
  // なくても困らないものは、空で補う
  if (typeof s.comboName !== 'string') s.comboName = ''
  // 名簿のない古いセーブは、いままでに辞めた人のぶんを先に埋める（次の週の終わりに、全部が「先週の線」にならないように）
  if (!isObj(s.roster) || !Array.isArray(s.roster.out)) s.roster = backfillRoster(s)
  if (!isNum(s.risk)) s.risk = 0
  if (!['none', 'ume', 'take', 'matsu'].includes(s.classRank)) s.classRank = 'none'
  if (!isStrings(s.weekLog)) s.weekLog = []
  s.contestResults = Array.isArray(s.contestResults) ? s.contestResults.filter((c) => isObj(c) && typeof c.name === 'string' && typeof c.result === 'string') : []
  if (!isNum(s.gradRank)) s.gradRank = null
  if (!['early2', 'early1', 'late', 'last'].includes(s.queueChoice as string)) s.queueChoice = null
  const okStage = (r: unknown): r is StageResult => isObj(r) && typeof r.kind === 'string' && own(STAGES, r.kind) && isNum(r.score) && isNum(r.level) && Array.isArray(r.lines)
  s.stageHistory = Array.isArray(s.stageHistory) ? s.stageHistory.filter(okStage) : []
  if (!okStage(s.lastStage)) s.lastStage = null
  // 知らない出来事・舞台は捨てる
  s.pending = (Array.isArray(s.pending) ? s.pending : []).filter((ev) => isObj(ev) && ((ev.type === 'story' && typeof ev.key === 'string' && Object.prototype.hasOwnProperty.call(STORIES, ev.key)) || (ev.type === 'stage' && typeof ev.kind === 'string' && own(STAGES, ev.kind))))
  // 週をまたいだあとの出来事（クラス替え）の途中で作られた古いセーブには印がない。読み終えたあと、もう1週進まないように補う
  if (s.phase === 'event' && s.turn < TOTAL_TURNS && s.pending.some((ev) => ev.type === 'story' && ev.key === 'class_change')) s.flags.between = true
  let view: ResumeView | null = null
  if (isObj(resume)) {
    const pp = resume.popup
    const popup = isObj(pp) && typeof pp.title === 'string' && isStrings(pp.lines) && pp.lines.length ? { title: pp.title, lines: pp.lines, ...(isNum(pp.dayLines) ? { dayLines: pp.dayLines } : {}), ...(typeof pp.startPlace === 'string' ? { startPlace: pp.startPlace } : {}) } : null
    const sc = resume.showcase
    const okGrade = (g: unknown) => g === 'great' || g === 'good' || g === 'miss'
    const okText = (v: unknown) => v === undefined || typeof v === 'string'
    const okPick = (p: unknown) => isObj(p) && okGrade(p.grade) && okText(p.said) && okText(p.label) && (p.beats === undefined || (Array.isArray(p.beats) && p.beats.length <= 3 && p.beats.every(okGrade)))
    const cc = isObj(sc) ? sc.conte : undefined
    const conte = isObj(cc) && Array.isArray(cc.beats) && cc.beats.length <= 2 && cc.beats.every((b) => isObj(b) && okGrade(b.grade) && typeof b.label === 'string') && okText(cc.said) ? cc : undefined
    const showcase = isObj(sc) && typeof sc.at === 'string' && Array.isArray(sc.picks) && sc.picks.length <= 8 && sc.picks.every(okPick) ? { at: sc.at, picks: sc.picks, ...(conte ? { conte } : {}) } : null
    view = { popup, stageShown: resume.stageShown === true && !!s.lastStage, showcase }
  }
  return { state: s, view }
}

function readSave(): { state: GameState; view: ResumeView | null } | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    return raw ? sanitizeSave(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function load(): GameState | null {
  return readSave()?.state ?? null
}

// 「続きから」で出し直す画面。古いセーブ（印がない）では、状態の中身から決める
export function loadView(): ResumeView | null {
  const r = readSave()
  if (!r) return null
  if (r.view) return r.view
  const s = r.state
  if (s.phase !== 'event') return null
  if (s.weekLog.length) return { popup: { title: '前回のつづき', lines: s.weekLog, dayLines: s.dayLines } }
  if (s.lastStage && !s.pending.length) return { stageShown: true }
  return null
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY)
    // 画面の側で覚えている「先週の予定」も一緒に消す（消したあとの1週目に、前の周の予定が出ないように）
    localStorage.removeItem('waragaku_lastplan_v1')
  } catch {
    // 何もしない
  }
}

// ネタの札を差し替える。1枚替えるごとに、完成度が少し下がる（合わせ直しのぶん）
export function setNetaCard(prev: GameState, slot: CardSlot, cardId: string): GameState {
  const card = CARD_BY_ID[cardId]
  if (prev.neta.cards[slot] === cardId || !prev.cards.includes(cardId) || !usable(card, prev.player.style) || card.slot !== slot) return prev
  const s = clone(prev)
  s.neta.cards[slot] = cardId
  s.neta.polish = Math.max(0, s.neta.polish - swapCost(slot))
  return s
}

import { CARD_BY_ID, KATA_LABEL } from './data/cards'
import { SKILL_BY_ID } from './data/skills'
import { crowdKata } from './neta'
import { SITE_URL } from './site'
import { rivalOf } from './rivalEvents'
import { epilogueTail } from './careers'
import { has } from './core'
import { buildReview, type Review } from './review'
import { bestLine, bestLineText, type BestLine } from './bestLine'
import { Rng } from './rng'
import { STAT_KEYS, STAT_LABEL, type GameState } from './types'

export interface ResultSummary {
  rank: string
  total: number
  gradText: string
  route: string
  months: { label: string; text: string }[]
  shareText: string
  review: Review
  // 今年いちばんウケた一言（1つもウケなかった年・記録のない古いセーブは null）
  best: BestLine | null
}

// 遊び方で評価が分かれるように置く（scripts/balance.ts の q で分位を見る）。
// なんとなく遊ぶとE〜G、ふつうに遊ぶとD〜E、半分くらい考えて遊ぶとB〜C、考えて遊ぶとA〜B、見せ場もよく決めるとA。Sはその中の一握り
export const RANKS: [number, string][] = [
  [700, 'S'],
  [650, 'A'],
  [595, 'B'],
  [545, 'C'],
  [495, 'D'],
  [450, 'E'],
  [405, 'F'],
  [0, 'G'],
]

export const statPoint = (v: number) => (v <= 60 ? v : 60 + (v - 60) * 0.5)

// 総合評価の内訳。通信簿に出す
export function scoreParts(s: GameState): { label: string; value: number }[] {
  // 能力は60を超えると、点の伸びが半分になる（上手な人どうしの差を詰め、少し考えるだけでAに届かないように）
  const stats = STAT_KEYS.reduce((sum, k) => sum + statPoint(s.stats[k]), 0)
  const skills = s.skills.reduce((sum, id) => {
    const k = SKILL_BY_ID[id]?.kind
    return sum + (k === 'kiwami' ? 40 : k === 'gift' ? 15 : k === 'buki' ? 12 : -8)
  }, 0)
  const grad = s.gradRank === 1 ? 40 : s.gradRank && s.gradRank <= 8 ? 20 : s.gradRank && s.gradRank <= 20 ? 8 : 0
  return [
    { label: '能力', value: Math.round(stats) },
    { label: '特殊能力', value: skills },
    { label: '卒業大会', value: grad },
    { label: 'ファン', value: Math.round(s.fans / 3) },
    { label: '業界の評価', value: Math.round(s.staffEval / 4) },
    // 出席が足りなかった年は減点（入学式の「足りん人は卒業させません」。休みすぎが得にならないように）
    ...(shortAttendance(s) ? [{ label: '出席不足', value: ATTENDANCE_PENALTY }] : []),
  ]
}

// 出席不足：「休む」を8回以上選んだか、3月の卒業認定で救済（卒業公演の裏方）を受けた
export const ATTENDANCE_PENALTY = -30
export function shortAttendance(s: GameState): boolean {
  return (s.counters.rest ?? 0) >= 8 || !!s.flags.kyusai_done
}

export function totalScore(s: GameState): number {
  return scoreParts(s).reduce((sum, p) => sum + p.value, 0)
}

// 次の評価まであと何点か、と、点を取りやすかったところ（結果画面で次の1周の目標にする）
// ピンで卒業した年にだけ添える1行。ピンになるのは2月の最後の週（門出のあと）なので、ピンを選んだことで点は減っていない。
// 「舞台でウケ続けたのに E」の理由は、総合評価の大半が能力の合計だから。それを画面で言う（点の計算は変えない）
export const PIN_NOTE = 'ピンを選んでも、点は減らない。通信簿は、舞台の数ではなく、1年で身についたものを数えている。'

export function nextGoal(s: GameState, total: number): { rank: string; need: number; tips: string[]; note?: string } | null {
  const i = RANKS.findIndex(([min]) => total >= min)
  if (i <= 0) return null
  const [min, rank] = RANKS[i - 1]
  const tips: string[] = []
  const low = STAT_KEYS.reduce((a, b) => (s.stats[b] < s.stats[a] ? b : a))
  if (s.stats[low] < 60) tips.push(`いちばん低い${STAT_LABEL[low]}を伸ばす（60までは、上げた分がそのまま点になる）`)
  if (!(s.gradRank && s.gradRank <= 8)) tips.push('卒業大会で決勝に残る（＋20点）')
  else if (s.gradRank !== 1) tips.push('卒業大会で優勝する（決勝進出より＋20点）')
  if (!s.skills.some((id) => SKILL_BY_ID[id]?.kind === 'kiwami')) tips.push('極みに到達する（＋40点）')
  if (s.skills.some((id) => SKILL_BY_ID[id]?.kind === 'kuse')) tips.push('クセを消す（1つにつき＋8点）')
  return { rank, need: min - total, tips: tips.slice(0, 2), ...(s.flags.pin ? { note: PIN_NOTE } : {}) }
}

// 通信簿に出す、舞台の成績の1行。点には入らないが、1年の舞台の出来を数字で残す（順番が回ってこなかった授業は数えない）
export function stageRecord(s: GameState): string {
  const stages = s.stageHistory.filter((r) => !r.unseen)
  if (!stages.length) return '-'
  const big = stages.filter((r) => r.level === 3).length
  // 門出の順位は「卒業大会」の行に出ているので、ここでは授業と寄席の1位だけ数える
  const first = stages.filter((r) => r.rank === 1 && r.kind !== 'grad_prelim' && r.kind !== 'grad_final').length
  return `${stages.length}回。ドッカン${big}回${first ? `、1位${first}回` : ''}`
}

// 門出の決勝で優勝を逃した年に、なぜ届かなかったかを1行（次の1周の手がかり。点の計算は変えない）
export function finalLossNote(s: GameState): string | null {
  if (!s.gradRank || s.gradRank === 1 || s.gradRank > 8) return null
  const last = (kind: string) => [...s.stageHistory].reverse().find((r) => r.kind === kind)
  const fin = last('grad_final')
  if (!fin) return null
  const taste = KATA_LABEL[crowdKata('grad_final')]
  const topic = fin.neta?.tenkai
  if (topic && last('grad_prelim')?.neta?.tenkai === topic && !has(s, 'izumi')) return `決勝は、予選と同じ題材だと飽きられる。次は、客に合う展開の札を2つ用意する。`
  if (topic && CARD_BY_ID[topic] && CARD_BY_ID[topic].kata !== crowdKata('grad_final')) return `決勝の客は${taste}好み。展開の札の型が合っていなかった。`
  if (fin.showcase?.some((g) => g !== 'great')) return `決勝の見せ場で、ドッを取り切れなかった。客は${taste}好み。返しの型を合わせる。`
  return '決勝は、札も見せ場も客に合っていた。あとは、能力と完成度の差。'
}

export function rankOf(total: number): string {
  return RANKS.find(([min]) => total >= min)?.[1] ?? 'G'
}

// 卒業後1年目のダイジェスト。根拠は research/03（劇場・賞レース・収入）と 05（人脈）
export function buildEpilogue(s: GameState): ResultSummary {
  const rng = new Rng(s.rng ^ 0x5eed)
  const total = totalScore(s)
  const rank = rankOf(total)
  // 卒業後の1年の強さは、能力の伸びを詰める前の点で決める（評価の区切りを変えても、その後の話が変わらないように）
  const raw = total + STAT_KEYS.reduce((sum, k) => sum + s.stats[k] - statPoint(s.stats[k]), 0)
  // 総合400点（F）で約23、545点（C）で約56、650点（A）で約80、700点（S）で約91。テレビの線88・賞レースの線64／82／98 と合わせてある
  const power = (raw - 330) / 4.4 + rng.int(-8, 8)
  const patron = s.seniors.find((x) => s.flags[`patron_${x.id}`])
  const friendOnly = s.seniors.find((x) => x.like >= 60 && x.respect < 40)
  const so = s.gradRank === 1
  const pin = !!s.flags.pin
  const months: { label: string; text: string }[] = []

  months.push({
    label: '4月',
    text: so
      ? `大笑興業に${pin ? 'ピン芸人として' : ''}所属。卒業総代として、4月のスケジュールが全部仕事で埋まった。`
      : `大笑興業に${pin ? 'ピン芸人として' : ''}所属。坂上劇場の「のぼりざかライブ」への挑戦が始まった。バイトは続ける。`,
  })

  // 劇場オーディション（隔月・数百組）
  let passes = so ? 1 : 0
  for (let i = 0; i < 6; i++) if (rng.next() < Math.max(0.03, (power - 40) / 90)) passes++
  if (patron) passes++
  if (has(s, 'kaonajimi')) passes++
  const tsubomi = passes >= 2

  months.push({
    label: '5月',
    text: s.risk >= 50 ? '事務所を通さない仕事をしていたことが発覚。2か月の謹慎になった。' : `のぼりざかライブ。数百組の中で${passes > 0 ? '一つ勝ち上がった' : '勝ち上がれなかった'}。`,
  })

  // 謹慎は5月から2か月。6月はまだ舞台に立てない
  if (s.risk >= 50) months.push({ label: '6月', text: '謹慎中。劇場にも稽古場にも入れない。バイトのシフトだけが増えた。' })
  else if (patron) months.push({ label: '6月', text: `${patron.name}さんの営業にバーターで呼ばれた。移動の車の中でネタを見てもらった。` })
  else if (friendOnly) months.push({ label: '6月', text: `${friendOnly.name}さんから、飲みには誘われる。でも、ライブには呼ばれない。` })
  else months.push({ label: '6月', text: '同期と自主ライブを打った。客席は11人。打ち上げのほうが盛り上がった。' })

  // 賞レース。芸歴1年目なので、どんなに良くても準々決勝まで（決勝は何年も先の話）
  const contest = (bonus: number) => {
    const v = power + bonus + rng.int(-15, 15)
    if (v >= 98) return '準々決勝敗退'
    if (v >= 82) return '3回戦敗退'
    if (v >= 64) return '2回戦敗退'
    return '1回戦敗退'
  }
  // 在学中に1回戦を通った人は、1年目も1回戦では落ちない（去年より後ろに下がらない）
  const passed = (s.counters.contestPass ?? 0) >= 1
  const own = (r: string) => (passed && r === '1回戦敗退' ? '2回戦敗退' : r)
  const conteRaw = contest(s.player.style === 'conte' ? 5 : -8)
  const manzaiRaw = contest(s.player.style === 'manzai' ? 5 : -8)
  const conte = s.player.style === 'conte' && !pin ? own(conteRaw) : conteRaw
  const manzai = s.player.style === 'manzai' && !pin ? own(manzaiRaw) : manzaiRaw
  if (pin) {
    months.push({ label: '7月', text: 'コント頂も漫才天下一も、ひとりでは出られない。同期の予選を、客席から観た。' })
    months.push({ label: '9月', text: `ひとり芸王座：${conte}。${conte === '1回戦敗退' ? '受付で「おひとりですか」と聞かれた。' : '袖で、ひとりで小さくガッツポーズをした。'}` })
  } else {
    // 1年目も、やりたいネタの大会に出る
    if (s.player.style === 'conte') months.push({ label: '7月', text: `コント頂：${conte}。${conte === '1回戦敗退' ? '結果ページに名前はなかった。' : ''}` })
    else
      months.push({
        label: '9月',
        text: `漫才天下一：${manzai}。${manzai.includes('3回戦') || manzai.includes('準') ? '3回戦の動画を観たお笑いファンに「青田買い」された。' : '1回戦の受付で2,000円を払い、胸に番号シールを貼った。'}`,
      })
  }

  const tv = so || power >= 88
  const buzz = s.fans >= 40 && rng.chance(0.5)
  months.push({
    label: '11月',
    text: tv
      ? pin
        ? '深夜番組の「若手ネタ見せ」コーナーに、1回だけ呼ばれた。放送は30秒に切られていた。ギャラは、交通費とあまり変わらなかった。'
        : '深夜番組の「若手ネタ見せ」コーナーに、1回だけ呼ばれた。放送は30秒に切られていた。ギャラは2人で割って、事務所の取り分を引いた。'
      : buzz
        ? 'ライブの切り抜き動画が少しだけバズった。出待ちのファンが2人できた。'
        : '劇場の出番は月1回、60秒。ギャラは1回数百円で、交通費のほうが高い。',
  })

  months.push({
    label: '1月',
    text:
      (tsubomi ? '入れ替え戦を勝ち抜いて、坂上劇場の「つぼみ組」に入った。' : 'のぼりざかライブで、また入れ替え戦の一歩手前で負けた。') +
      (rivalOf(s) === 'mido' ? '同じ入れ替え戦に、御堂のコンビもいた。' : '真壁のコンビが先につぼみ組に上がった。報告は「上がった」の4文字だった。'),
  })
  if (s.kodawari) {
    const kept = (s.counters.kodawari_keep ?? 0) >= (s.counters.kodawari_bend ?? 0)
    months.push({
      label: '2月',
      text: {
        sainou: kept ? 'ネタ帳は、この1年で3冊増えた。全部、自分の字だ。' : patron ? `${patron.name}さんにもらったネタで、劇場の出番を1回増やした。ウケた。少しだけ、悔しかった。` : '作家さんに直してもらったネタで、劇場の出番を1回増やした。ウケた。少しだけ、悔しかった。',
        kane: kept ? 'バイトは週3のまま。舞台のギャラは、まだ交通費で消える。それでも、正社員の話は断った。' : 'バイトのシフトが週5になった。舞台の日より、厨房の日のほうが多い。',
        kyaku: kept ? (buzz && !tv ? '劇場の出待ちが、3人になった。3人とも、名前を覚えてくれていた。' : '劇場の出待ちが、2人になった。2人とも、名前を覚えてくれていた。') : '審査員ウケのネタで、予選をひとつ上がった。客席の後ろのほうは、静かだった。',
        nantonaku: kept ? '同期は、また何人か辞めた。こっちが続ける理由は、今も「なんとなく」のまま。それでも、まだ残っている。' : '辞めた同期の送別会で、自分も辞めると言いかけた。言わなかったが、言いかけたことは覚えている。',
      }[s.kodawari],
    })
  }
  months.push({
    label: '3月',
    text:
      (s.money < 30000
        ? '次の期が卒業して、初めて後輩ができた。奢る側に回った。財布が空になった。'
        : '次の期が卒業して、初めて後輩ができた。「ごちそうさまです」と言われる側になった。') + epilogueTail(s),
  })

  const route = so
    ? '総代ルート'
    : tv
        ? 'テレビルート'
        : patron
          ? '秘蔵っ子ルート'
          : buzz
            ? 'SNSルート'
            : tsubomi
              ? '地道ルート（つぼみ組入り）'
              : '地道ルート'

  const gradText = s.gradRank ? (s.gradRank === 1 ? '優勝（卒業総代）' : `${s.gradRank}位`) : '-'
  const review = buildReview(s, rank)
  const best = bestLine(s)
  const bestText = best ? bestLineText(best) : null
  const shareText = fitForX(
    [
      `【ワラガク！卒業】${s.player.name}${pin ? '（ピン）' : s.comboName ? `（${s.comboName}）` : ''}`,
      ...(bestText ? [bestText.full] : []),
      `同期300人→${s.classmates}人。残った。`,
      `講師の寸評「${review.oneLine.replace(/。$/, '')}」`,
      `称号：${review.title}｜総合${rank}`,
      review.gradeLine,
      '#ワラガク',
    ],
    review.gradeLine,
    bestText,
  )

  return { rank, total, gradText, route, months, shareText, review, best }
}

// Xの文字数の数え方（全角は2、URLは23）。上限は280
const xWeight = (text: string): number => [...text].reduce((n, c) => n + (c.charCodeAt(0) > 0x10ff ? 2 : 1), 0)
const X_LIMIT = 280

// シェアの文の最後に公開先のURLを足す。Xの上限を超えるときは、次の順に落とす（上のものほど先に落ちる）
// 1. 能力ごとの評価の行（画像には載っている）
// 2. 「いちばんウケた一言」の、どの舞台かの部分（一言と返しは残す）
// 3. 講師の寸評
// 4. 「いちばんウケた一言」を、自分の一言だけの短い形にする
// 5. 「いちばんウケた一言」の行そのもの
export function fitForX(lines: string[], gradeLine: string, best?: { full: string; mid: string; short: string } | null): string {
  const join = (ls: string[]) => [...ls, SITE_URL].join('\n')
  const fits = (ls: string[]) => xWeight(ls.join('\n')) + 1 + 23 <= X_LIMIT
  if (fits(lines)) return join(lines)
  const noGrade = lines.filter((l) => l !== gradeLine)
  if (fits(noGrade)) return join(noGrade)
  const swap = (ls: string[], to: string) => ls.map((l) => (best && l === best.full ? to : l))
  if (best && fits(swap(noGrade, best.mid))) return join(swap(noGrade, best.mid))
  const noReview = swap(noGrade, best?.mid ?? '').filter((l) => !l.startsWith('講師の寸評'))
  if (fits(noReview) || !best) return join(noReview)
  const brief = noReview.map((l) => (l === best.mid ? best.short : l))
  if (fits(brief)) return join(brief)
  // 一言がどの形でも入らない（名前とコンビ名が長い）ときは、一言のない並びで詰め直す（寸評と能力の行を落としたままにしない）
  return fitForX(lines.filter((l) => l !== best.full), gradeLine, null)
}

// シェア文の重さ（Xの数え方。URLは23）
export const shareWeight = (text: string): number => {
  const i = text.lastIndexOf('\n')
  return xWeight(text.slice(0, i)) + 1 + 23
}

export function hasKiwami(s: GameState): boolean {
  return s.skills.some((id) => SKILL_BY_ID[id]?.kind === 'kiwami')
}

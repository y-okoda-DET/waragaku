import { DEV_STORIES, GIFT_LIKE, GIFT_RESPECT, affinity, classmatesOf, midoSeal, tie } from './bonds'
import { kodawariOf } from './kodawari'
import { PARTNER_STORIES, partnerNo, scriptOf } from './partnerLines'
import { YEAR_STORIES } from './yearEvents'
import { KADODE_STORIES, RIVAL_STORIES, rivalOf } from './rivalEvents'
import { SENPAI_STORIES } from './senpaiEvents'
import { CAREER_STORIES, nyugakuLines, ohayoReply } from './careers'
import { CARDS, usable } from './data/cards'
import { cardIntro } from './neta'
import { PARTNER_CANDIDATES } from './data/people'
import { clamp, count, gain, has, honor, kk, push, pv, story, yen } from './core'
import { weekInfo } from './data/calendar'
import { makePartner, splitUp } from './partner'
import type { Rng } from './rng'
import type { GameState } from './types'

const me = (s: GameState) => s.player.callName

export interface Choice {
  label: string
  reply?: string | string[] // 選んだあとの相手の反応（台本形式）
  locked?: string // 選べない理由（お金が足りない、など）
  hint?: string
}

export interface StoryView {
  title: string
  lines: string[]
  choices: Choice[] // 空なら「次へ」だけ
  place?: string // 背景（bg_◯◯）。なければ題名と行の言葉から選ぶ
  input?: { placeholder: string; suggestions: string[] }
}

export interface StoryDef {
  view: (s: GameState, p: Record<string, string | number>) => StoryView
  // choice は選んだ番号。input があるイベントでは text に入力値が入る
  resolve?: (s: GameState, choice: number, rng: Rng, p: Record<string, string | number>, text?: string) => void
}

function seniorName(s: GameState, id: string | number | undefined): string {
  return s.seniors.find((x) => x.id === id)?.name ?? '先輩'
}

// お金が尽きたときに頼れる先輩。居候させてくれるのは、仲が良くて、芸も認めてくれている先輩だけ
function debtHelpers(s: GameState) {
  const savior = s.seniors.find((x) => x.like >= GIFT_LIKE - 5 && x.respect >= GIFT_RESPECT)
  const friend = savior ? undefined : s.seniors.find((x) => x.like >= 50)
  return { savior, friend }
}

// ネタ見せの並び方。最初の2回は4択で選び、3回目からは前回と同じ並び方が既定になる（engine.ts の queueUp）
export const QUEUE_LABEL = ['2時間前から最前列に並ぶ', '1時間前に並ぶ', 'ギリギリに行く', 'わざと列の後ろに並ぶ']
const QUEUE_HINT: (string | undefined)[] = ['体調−・ネタ見せで有利', '体調−', undefined, '見てもらえないかも']
// 毎月のネタ見せの入りの1行。月ごとに廊下の様子が変わる（同じ文を毎月読ませない）
const QUEUE_HEAD: Record<number, string> = {
  6: '6月のネタ見せ。廊下の窓が、雨で曇っている。',
  7: '7月のネタ見せ。廊下は、並んでいるだけで汗が出る。',
  8: '8月のネタ見せ。列の何組かは、賞レースの台本を握っている。',
  9: '9月のネタ見せ。日焼けした顔と、していない顔が、列に混じっている。',
  10: '10月のネタ見せ。今日の出来で、クラスが分かれる。',
  11: '11月のネタ見せ。列は、春の半分の長さになった。',
  12: '12月のネタ見せ。廊下で吐く息が白い。',
  1: '年明けのネタ見せ。これが、最後のネタ見せになる。',
}
export const queueHead = (s: GameState): string => QUEUE_HEAD[weekInfo(s.turn).month] ?? '今月もネタ見せの日。列はもう廊下に伸びている。'
// 2時間前に並ぶのが何回目かで、灰原の返事が変わる
const EARLY_REPLY = ['灰原（驚き）「早っ。私より先に来てるやん。鍵、まだ開いてへんで」', '灰原（笑い）「また一番か。鍵、あんたに預けたほうが早いな」', '灰原（考え中）「……私、あんたより先に来たこと、まだないわ」', '灰原（ふつう）「はいはい、鍵。開けといて」']
// 「いつもどおり」と答えたときの灰原
// 同じ並び方を続けるほど、灰原の言葉が減っていく（並び方ごと。最後の1つは、それ以降ずっと）
const AGAIN_REPLY = [
  ['灰原（笑い）「はいはい、鍵。……もう、あんたが助手やり」', '灰原（笑い）「また自分か。鍵、もう名前書いとこか」', '灰原（ふつう）「……鍵な。言わんでも分かるようになってもうたわ」', 'ナレーション：灰原は何も言わずに、鍵を出した。'],
  ['灰原（ふつう）「6番目あたり、もうあんたの指定席やな」', '灰原（笑い）「6番目、空けといたで。……うそ。勝手に空いてた」', 'ナレーション：灰原が、黙って指を6本立てた。'],
  ['灰原（ふつう）「ギリギリも、毎月やったら“定刻”やな」', '灰原（ふつう）「今月も定刻どおり。……褒めてへんで」', 'ナレーション：灰原は時計を見て、こっちを見た。それだけだった。'],
  ['灰原（考え中）「また後ろ。……辻堂さん、最近あんたの番で目ぇ覚ますようになったで」', '灰原（笑い）「後ろな。辻堂さん、あんたの番の前にコーヒー淹れるようになったわ」', 'ナレーション：灰原は何も言わずに、列の一番後ろを指した。'],
]
const againReply = (s: GameState, i: number): string => AGAIN_REPLY[i][Math.min(s.counters[`queue_again${i}`] ?? 0, AGAIN_REPLY[i].length - 1)]

export function applyQueue(s: GameState, c: number, rng: Rng): void {
  s.flags.queue_seen = true
  if (c === 0) count(s, 'queue_early')
  s.queueChoice = (['early2', 'early1', 'late', 'last'] as const)[c]
  s.counters.queue_n = (s.counters.queue_n ?? 0) + 1
  s.counters.queue_last = c
  if (c === 0) s.condition = clamp(s.condition - 10)
  if (c === 1) s.condition = clamp(s.condition - 4)
  if (has(s, 'chikoku') && c >= 2 && rng.chance(0.3)) {
    s.queueChoice = 'last'
    s.weekLog.push('寝坊した。着いたころには列が階段の下まで伸びていた。')
  }
}

// 解散の危機で、相方が「続ける自信がない」の前に言う一言（相方ごと）
const KAISAN_LINE: Record<string, string> = {
  向井: '「親父に“いつまでや”って聞かれてん。……答えられへんかった」',
  堂島: '「ネタ帳、今月、1ページも増えてへん。……お前と組んでからや」',
  岸辺: '「舞台で、役じゃなくて、わたしが震えてるの。8年やって、初めて」',
  早瀬: '「最近ネタ合わせで俺ゆっくりしゃべってるやろあれ合わせてるんちゃうねん言葉が出てけえへんねん」',
  佐倉: '「学祭のころのほうが、おもろかったんちゃうか。……俺ら」',
}

export const STORIES: Record<string, StoryDef> = {
  nyugaku: {
    view: (s) => ({
      title: '入学式',
      lines: [
        `ナレーション：大笑芸能学院、入学式。同期は${s.classmates}人。スーツの人もいれば、さっき起きたばかりのスウェットの人もいる。`,
        ...nyugakuLines(s),
        'ナレーション：壇上に1期上の「助手先輩」が並ぶ。真ん中の先輩がマイクを持った。',
        '灰原（ふつう）「助手の灰原です。最初に言うときます」',
        '灰原（ふつう）「今はようけおるけど。……自分の両隣におる人、おらんようになるから」',
        `ナレーション：講堂が静かになった。${s.player.background === 'circle' ? '左隣' : '右隣'}の人と、少しだけ目が合った。`,
        '鮫島（笑い）「鮫島や。……おらんようになる前に、同期のグループ作っとくわ」',
        '灰原（ふつう）「2月に卒業大会“門出”がある。上位8組が決勝、優勝したら総代。1年は、そこから逆算し」',
        ...(s.player.style === 'manzai' && s.player.background !== 'circle' ? ['ナレーション：2つ前の列で、ひとりだけメモを取っている男がいた。“逆算”に、線を2本引いている。'] : []),
        '灰原（笑い）「挨拶は夜でも“おはようございます”。授業の20分前におらんかったら遅刻。恋愛禁止」',
        ...(s.player.style === 'conte' ? ['ナレーション：通路の向こうで、キャップを深くかぶった人の口が、少し開いて、閉じた。'] : []),
        '灰原（ふつう）「あと、出席は全部数えてます。足りん人は、どんだけおもろくても卒業させません。以上です」',
      ],
      choices: [{ reply: ohayoReply(s), label: '「おはようございます！」と声を張る', hint: '度胸＋' }, { reply: '灰原（ふつう）「そこの見回してる人。両隣の顔、今のうちに覚えとき」', label: '黙って周りを見回す', hint: '発想力＋' }],
    }),
    resolve: (s, c) => {
      if (c === 0) {
        gain(s, 'guts', 2)
        s.seniors[0].like += 3
        s.flags.nyugaku_ohayo = true
      } else gain(s, 'idea', 2)
    },
  },
  jissai: {
    view: (s) => ({
      title: '「実質、芸歴9年やろ」',
      lines: [
        `辻堂（ふつう）「${s.player.callName}と${s.partner?.name}。大学でずっとやってたんやろ」`,
        '辻堂（笑い）「4年もやってたら、もう芸歴9年やな」',
        'ナレーション：計算が合わない。でも教室の何人かが笑った。期待されているのか、試されているのか。',
      ],
      choices: [{ reply: '辻堂（ふつう）「謙遜は舞台でスベってからでええ」', label: '「そんなことないです」と笑う', hint: '辻堂との仲＋' }, { reply: '辻堂（笑い）「ほな見とくわ。芸歴9年分な」', label: '「見ててください」と言い切る', hint: 'やる気＋' }],
    }),
    resolve: (s, c) => {
      s.teacherEval += 5
      if (c === 0) tie(s, 'tsujido', 6)
      else s.motivation = clamp(s.motivation + 8)
    },
  },
  aikata_kai: {
    view: (_s, p) => {
      const ids = [Number(p.c0), Number(p.c1), Number(p.c2)]
      return {
        title: '相方見つけ会',
        lines: [
          'ナレーション：教室に100人近くが集まる。司会は先輩芸人。まるでお見合いパーティー。',
          'ナレーション：自己紹介カードには「ボケ希望かツッコミ希望か」「ネタを書きたいか、書いてほしいか」。',
          '灰原（笑い）「この人と組んでみたい人、手ぇ挙げて！ 挙げへんかったら、ずっとひとりやで！」',
          ...ids.map((i) => `ナレーション：${PARTNER_CANDIDATES[i].name}。${PARTNER_CANDIDATES[i].blurb}`),
          `ナレーション：${ids.map((i) => PARTNER_CANDIDATES[i].name).join('、')}。誰に手を挙げるか。`,
        ],
        choices: ids.map((i) => ({ reply: '灰原（笑い）「おっ、手ぇ挙がった！ あとは向こうが挙げるかどうかや」', label: `${PARTNER_CANDIDATES[i].name}に手を挙げる` })),
      }
    },
    resolve: (s, c, rng, p) => {
      const ids = [Number(p.c0), Number(p.c1), Number(p.c2)]
      const a = ids[c]
      const b = ids[(c + 1) % 3]
      // 手を挙げ返してもらえるか。挙げ返してもらえても、その日のうちに解散することがある【research/02・06 4時間で解散】
      const o = rng.chance(0.55 + s.stats.guts / 200) ? (rng.chance(0.2) ? 'yon' : 'soku') : 'dare'
      s.partner = makePartner(PARTNER_CANDIDATES[o === 'soku' ? a : b], s, o === 'soku' ? 40 : 30)
      if (o === 'yon') count(s, 'yonjikan')
      story(s, 'aikata_kekka', { o, a, b })
      story(s, 'combo_name')
    },
  },
  combo_name: {
    view: (s) => ({
      title: 'コンビ名を決める',
      lines: [
        `ナレーション：${s.partner?.name}と、ファミレスでコンビ名を出し合う。お互い20案ずつ出して、かぶったのは1つだけ。`,
        `${s.partner?.name}（怒り）${pv(s.partner?.name, '「カタカナやろ」', '「カタカナでしょ」')}`,
        `${s.player.callName}（怒り）「ひらがなやろ」`,
        'ナレーション：そこから2時間揉めた。ドリンクバーは4周した。',
      ],
      choices: [],
      input: { placeholder: 'ここにコンビ名を入力', suggestions: ['ニッチモサッチモ', 'ドロップキック', '夜行バス', '三角定規', 'ミッドナイト短パン'] },
    }),
    resolve: (s, _c, _r, _p, text) => {
      s.comboName = (text ?? '').trim() || 'ニッチモサッチモ'
      s.weekLog.push(`コンビ名は「${s.comboName}」に決まった。`)
    },
  },
  queue: {
    view: (s, p) => {
      // 3回目からは、前回と同じ並び方が既定。変えたいときだけ4択を開く
      if (p.again !== undefined)
        return {
          title: 'ネタ見せの順番',
          // 体調が危なくて聞き直すときは、その理由を添える
          // 1月（最後のネタ見せ）は、門出で題材が2つ要ることを灰原が前もって言う（決勝で初めて知る、をなくす）
          lines: [
            `ナレーション：${queueHead(s)}`,
            ...(p.tired ? [`ナレーション：体調がいまいち（${Math.round(s.condition)}）。早く並ぶと、もう一段落ちる。`] : []),
            ...(weekInfo(s.turn).month === 1 && !p.tired ? ['灰原（ふつう）「来月の門出は、予選と決勝で2本や。同じ題材を2回やったら、客はさっき見たとこやで。……展開の札、2つ持っときや」'] : []),
          ],
          choices: [{ reply: againReply(s, Number(p.again)), label: `いつもどおり、${QUEUE_LABEL[Number(p.again)]}`, hint: QUEUE_HINT[Number(p.again)] }, { reply: '灰原（ふつう）「お、変えるん。ほな、今日はどこ並ぶ？」', label: '並び方を変える' }],
        }
      return {
        title: 'ネタ見せの順番',
        // 2回目からは1行だけ【読む量を減らす】。「並び方を変える」から来たときは、入りの文をくり返さない
        lines: p.full
          ? ['ナレーション：廊下の列を、先頭から最後尾まで見わたした。']
          : s.flags.queue_seen
          ? [`ナレーション：${queueHead(s)}`]
          : [
              'ナレーション：ネタ見せは並んだ順。授業時間内に見てもらえるのは12組前後。',
              '灰原（ふつう）「後ろに並ぶほど、辻堂さんの機嫌が悪なるで。8組目くらいから“おもんない”の“お”しか言わへん」',
              // 最初の本番の前に、ネタ帳を開かせる（本番前の画面で入れ替えられる）
              '灰原（笑い）「あと、本番の前にネタ帳、開いとき。札には“型”があんねん」',
              '灰原（ふつう）「今日の客は辻堂さんやから、王道。客の好みに合う札には、◎が付くで」',
            ],
        choices: [
          { reply: EARLY_REPLY[Math.min(s.counters.queue_early ?? 0, EARLY_REPLY.length - 1)], label: QUEUE_LABEL[0], hint: QUEUE_HINT[0] },
          { reply: '灰原（ふつう）「1時間前は、だいたい6番目くらいやな」', label: QUEUE_LABEL[1], hint: QUEUE_HINT[1] },
          { reply: '灰原（ふつう）「ギリギリの人は、辻堂さんの“お”を聞くことになるで」', label: QUEUE_LABEL[2] },
          { reply: '灰原（考え中）「わざと後ろ？ ……辻堂さんが疲れて笑うの狙いか。たまに効くねん、それ」', label: QUEUE_LABEL[3], hint: QUEUE_HINT[3] },
        ],
      }
    },
    resolve: (s, c, rng, p) => {
      if (p.again === undefined) applyQueue(s, c, rng)
      else if (c === 0) {
        count(s, `queue_again${Number(p.again)}`)
        applyQueue(s, Number(p.again), rng)
      }
      // 「並び方を変える」：4択を、ネタ見せの前に差し込む
      else s.pending.unshift({ type: 'story', key: 'queue', params: { full: 1 } })
    },
  },
  orei: {
    view: (s, p) => {
      const name = seniorName(s, p.senior)
      const v = Number(p.v ?? 0)
      // 2回目からは朝の様子と、先輩の返事を毎回変える
      const morning = [
        '朝7時、寝不足で頭が重い。',
        '目が覚めたら、服のまま寝ていた。帰ったのは終電だった。スマホの充電は3%。',
        '始発で帰ったはずが、終点で目が覚めた。知らない駅のホームで、スマホを開く。',
        '朝8時。上着のポケットから、昨日の店のおしぼりが出てきた。',
        '目覚ましより先に、しゃべりすぎた喉の痛みで起きた。昨日は終電を逃して、始発で帰ってきた。',
      ][v % 5]
      const reply: Record<string, string[]> = {
        haibara: ['灰原（笑い）「早いな。こっちはまだ寝てたわ」', '灰原（笑い）「律儀やなあ。昨日のあの話、誰にも言うたらあかんで」', '灰原（ふつう）「おはよう。朝ごはん食べや。授業、寝たらあかんで」', '灰原（笑い）「スタンプだけでええのに。……まあ、うれしいけど」'],
        ookouchi: ['大河内（ふつう）「おう」', '大河内（ふつう）「朝のお礼は、昼までに来たら合格や。お前は早い」', '大河内（笑い）「昨日のネタの話、覚えとるか。覚えてへんならもう1回聞きに来い」', '大河内（ふつう）「礼はええ。次はお前が、後輩に奢れ」'],
        nakaji: ['ナカジ（笑い）「早っ。まだ店の片付けしてるよ」', 'ナカジ（ふつう）「おつかれ。今週のシフト、代わってくれたらチャラでいい」', 'ナカジ（笑い）「お礼のメッセージでいちばん長いの、君だよ。読むの大変」', 'ナカジ（ふつう）「次の自主ライブ、受付やってくれたら、それがお礼な」'],
      }
      const r = reply[String(p.senior)] ?? [`${name}（笑い）「早いな。こっちはまだ寝てたわ」`]
      const late = [`ナレーション：昼過ぎにスマホを見ると、${name}さんから「生きてる？」とだけ来ていた。`, `ナレーション：昼過ぎに慌てて送った。既読はついたが、返事はなかった。`, `ナレーション：夕方になって、${name}さんから「昨日、楽しかったな」と先に来ていた。先を越された。`][v % 3]
      return {
        title: 'ごちそうさまでした',
        place: 'heya',
        lines: s.flags.orei_seen
          ? [`ナレーション：昨日は${name}さんにごちそうになった。`, `ナレーション：${morning}`]
          : [
              `ナレーション：昨日は${name}さんにごちそうになった。`,
              'ナレーション：お礼は3回が鉄則。別れ際に直接。翌朝にメッセージ。',
              'ナレーション：次に会ったら、開口一番「この前はごちそうさまでした」。',
              `ナレーション：${morning}`,
            ],
        choices: [{ reply: r[v % r.length], label: ['翌朝一番にお礼を送る', '昨日の話を1つ入れて、お礼を送る', '短く、でもすぐにお礼を送る', '起きてすぐ、お礼を送る'][v % 4] }, { reply: late, label: ['寝不足で昼まで寝てしまう', 'あとで送ろうと思って、二度寝する', '文面を考えすぎて、送れないまま昼になる'][v % 3] }],
      }
    },
    resolve: (s, c, _r, p) => {
      s.flags.orei_seen = true
      const senior = s.seniors.find((x) => x.id === p.senior)
      if (!senior) return
      if (c === 0) {
        senior.like = clamp(senior.like + 3)
        count(s, 'orei')
      } else {
        senior.like = clamp(senior.like - 6)
        s.weekLog.push(`${senior.name}さんへのお礼が遅れた。`)
      }
    },
  },
  contest_entry: {
    view: (s, p) => ({
      title: p.kind === 'contest_conte' ? 'コント頂のエントリー' : '漫才天下一のエントリー',
      lines: [
        p.kind === 'contest_conte'
          ? 'ナレーション：コントの大会「コント頂」の予選が始まる。在学生でもエントリーできる。'
          : 'ナレーション：漫才の大会「漫才天下一」の1回戦。結成15年以内ならプロもアマも出られる。2分ネタ。',
        '辻堂（ふつう）「在学中に1個でも勝ったら、見る目変わるで。……俺のな」',
        'ナレーション：エントリー料はコンビで2,000円。',
      ],
      choices: [{ reply: '辻堂（ふつう）「2,000円で客になるか、出る側になるか。出る側にしとけ」', label: 'エントリーする', hint: '−2,000円', locked: s.money < 2000 ? 'お金が足りない' : undefined }, { reply: '辻堂（ふつう）「見送るんも判断や。客席から勝ったやつの顔、よう見とけ」', label: '今年は見送る' }],
    }),
    resolve: (s, c, _r, p) => {
      if (c === 0 && s.money >= 2000) {
        s.money -= 2000
        // 漫才の1回戦の受付で、隣の番号を貼っているのが御堂（その年にまだ見ていなければ、舞台の前に出す）
        if (p.kind === 'contest_manzai') midoSeal(s)
        push(s, { type: 'stage', kind: p.kind as 'contest_conte' | 'contest_manzai' })
      }
    },
  },
  gasshuku: {
    view: (s) => ({
      title: '夏の強化合宿',
      lines: [
        'ナレーション：夏の強化合宿。東西合同、2泊3日。自由参加。',
        'ナレーション：参加費4万円は、出発の朝に集合場所で現金で払う。払えなければ、バスには乗れない。',
        `ナレーション：財布の中は${yen(s.money)}。`,
        '灰原（ふつう）「行きのバスの席順な、秋のクラス替えと関係あるって噂。……噂やで。毎年当たってるけど」',
      ],
      choices: [
        { reply: '灰原（笑い）「バスの席、一番前だけはやめとき。講師の隣やで」', label: '払って行く', hint: '−40,000円', locked: s.money < 40000 ? 'お金が足りない' : undefined },
        // お金があるのに行かないときは、「お金がないので」とは言わない
        s.money >= 40000
          ? { reply: '灰原（考え中）「行かへんの。……まあ、去年も来んかった子が総代やったけどな。動画だけ、送っといたるわ」', label: '今年は行かない' }
          : { reply: '灰原（ふつう）「4万あったら家賃やもんな。合宿のネタ、あとで動画見せたるわ」', label: 'お金がないので行かない' },
      ],
    }),
    resolve: (s, c) => {
      if (c === 1 || s.money < 40000) {
        // 行かなかった夜。灰原の「動画見せたるわ」を、2日目の夜に受け取る
        s.flags.gasshuku_pass = s.money >= 40000
        story(s, 'gasshuku_rusu')
        return
      }
      s.money -= 40000
      s.flags.gasshuku_went = true
      for (const id of classmatesOf(s)) tie(s, id, 6)
      for (const k of ['idea', 'expr', 'adlib'] as const) gain(s, k, 3)
      s.weekLog.push(
        s.teacherEval >= 55
          ? '行きのバスの隣は、ネタ見せでいつも上位の組ばかりだった。'
          : '行きのバスは、名前もよく知らない同期ばかりの最後尾だった。',
      )
      story(s, 'gasshuku_dame')
    },
  },
  // 合宿に行かなかった（行けなかった）周の、2日目の夜。灰原から動画が届く。止められているのは、その年のライバル
  gasshuku_rusu: {
    view: (s) => {
      const mido = rivalOf(s) === 'mido'
      const rival = mido ? '御堂' : '真壁'
      const baito = (s.counters.baito ?? 0) > 0
      return {
        title: '合宿に行かなかった夜',
        place: baito ? 'baito' : 'heya',
        lines: [
          `ナレーション：合宿2日目の夜。${baito ? 'バイト先の休憩室' : '部屋'}で、スマホが震えた。灰原から、動画が届いている。`,
          'ナレーション：大広間に座布団。ツカミの途中で、辻堂が手を上げた。',
          '辻堂（怒り）「……やめ。もうええ。合宿に何しに来たんや」',
          mido ? 'ナレーション：止められているのは、御堂のコンビだった。あの御堂が、口を開けたまま立っている。' : 'ナレーション：止められているのは、真壁のコンビだった。真壁は、キャップのつばを下げただけだった。',
          s.flags.gasshuku_pass
            ? `ナレーション：動画の下に、灰原からメッセージ。「来てたら、${s.partner ? 'あんたら' : 'あんた'}も言われてたで。浮いた4万、何に使うん」`
            : `ナレーション：動画の下に、灰原からメッセージ。「来てたら、${s.partner ? 'あんたら' : 'あんた'}も言われてたで。4万浮いたな」`,
          s.flags.gasshuku_pass ? `${me(s)}（考え中）「……4万で、これ言われに行くんか。……行ったらよかったかな」` : `${me(s)}（考え中）「……4万払うてでも、言われたかったわ」`,
        ],
        choices: [
          { reply: `ナレーション：動画を、辻堂が手を上げる2秒前で止めた。そこから${s.partner ? '自分たち' : '自分'}のツカミを、頭から書き直した。`, label: baito ? '休憩のあいだに、ツカミを書き直す' : '寝る前に、ツカミを書き直す', hint: '完成度＋' },
          {
            reply: mido
              ? ['ナレーション：返事はすぐ来た。「一晩で頭から書き直してきよった。辻堂さん、“昨日よりマシや”やて」', 'ナレーション：続けて、もう1通。「あんたも、うかうかしてられへんで」']
              : ['ナレーション：返事はすぐ来た。「朝まで廊下で、黙って振り向く練習してたわ」', 'ナレーション：続けて、もう1通。「辻堂さん、最終発表で笑ろてもうて、悔しそうやった」'],
            label: `「${rival}、どうなりました」と返信する`,
            hint: `${rival}との仲＋`,
          },
        ],
      }
    },
    resolve: (s, c) => {
      if (c === 0) s.neta.polish = clamp(s.neta.polish + 6)
      else tie(s, rivalOf(s), 5)
    },
  },
  // 合宿2日目の中間発表で止められ、その夜に直して、最終日にもう一度やる【合宿の山場】
  gasshuku_dame: {
    view: (s) => {
      const p = s.partner?.name
      return {
        title: '合宿2日目 中間発表',
        place: 'kyoushitsu',
        lines: [
          'ナレーション：2日目の夜。大広間に座布団が並び、1組ずつネタを見せる。',
          `ナレーション：${s.comboName ?? s.player.callName}の番。ツカミが終わったところで、辻堂が手を上げた。`,
          '辻堂（怒り）「……やめ。もうええ」',
          '辻堂（怒り）「合宿に何しに来たんや。いつものネタを、いつもどおりやっただけやろ」',
          '辻堂（怒り）「2泊3日、何を持って帰るつもりや」',
          '辻堂（ふつう）「明日の最終発表で同じもん持ってきたら、帰りのバスは一番前や。俺の隣でな」',
          'ナレーション：大広間が静かになった。同期の視線が、背中に刺さる。',
          p ? `${p}（落ち込み）${kk(p, '「……部屋、戻ろか」', '「……部屋、戻ろう」')}` : 'ナレーション：ひとりで、部屋に戻った。',
          'ナレーション：消灯まであと2時間。最終発表は、明日の朝10時。',
        ],
        choices: [
          { reply: p ? `${p}（考え中）${kk(p, '「頭からか。……ええよ。寝るのは帰りのバスでええ」', '「頭から。……いいよ。寝るのは帰りのバスで」')}` : `${me(s)}（考え中）「頭から書く。寝るのは帰りのバスでええ」`, label: '一晩で、頭から書き直す', hint: '発想力＋・体調−' },
          { reply: p ? `${p}（笑い）${kk(p, '「ほな廊下でやろ。自販機の前、明るいし」', '「じゃあ廊下でやろう。自販機の前、明るいから」')}` : `${me(s)}（考え中）「廊下の自販機の前なら、明るい」`, label: '朝まで、今のネタを合わせ込む', hint: '完成度＋・体調−' },
          { reply: p ? `${p}（ふつう）${kk(p, '「止められたとこだけ、か。……それで足りるかな」', '「止められたところだけ。……それで足りる？」')}` : `${me(s)}（ふつう）「止められたとこだけ。それで足りるやろか」`, label: '止められたところだけ直して、寝る', hint: '体調はそのまま' },
        ],
      }
    },
    resolve: (s, c) => {
      if (c === 0) {
        gain(s, 'idea', 3)
        s.neta.polish = Math.max(0, s.neta.polish - 5)
        s.condition = clamp(s.condition - 12)
      }
      if (c === 1) {
        s.neta.polish = Math.min(100, s.neta.polish + 15)
        s.condition = clamp(s.condition - 12)
      }
      if (c === 2) s.neta.polish = Math.min(100, s.neta.polish + 5)
      s.flags[`gasshuku_${c}`] = true
      push(s, { type: 'stage', kind: 'gasshuku' })
    },
  },
  class_change: {
    view: (s) => ({
      title: 'クラス替え',
      lines: [
        `ナレーション：夏が終わり、ネタ見せが実力別のクラスになった。松組10組、竹組15組、梅組はそれ以外の${Math.max(10, Math.round(s.classmates / 2) - 25)}組。`,
        `ナレーション：${s.comboName}は「${{ none: '-', ume: '梅組', take: '竹組', matsu: '松組' }[s.classRank]}」。`,
        s.classRank === 'ume' ? '三宅（笑い）「梅組へようこそ！ 梅はな、いちばん寒い時期に咲くんやで」' : '辻堂（ふつう）「名前、覚えたで。覚えたからには、忘れさせんなよ」',
        'ナレーション：昇格・降格は毎月。コンビを解散すると、自動的に梅組に落ちる。',
      ],
      choices: [],
    }),
  },
  tozai_select: {
    view: (s) => ({
      title: '東西寄席合戦の選考',
      lines: s.classRank === 'matsu'
          ? ['ナレーション：東西の養成所の対抗戦。出られるのは選抜された数組だけ。', `ナレーション：${s.comboName}が選ばれた。`, '辻堂（ふつう）「アウェイや。向こうの客は、お前らの名前を1人も知らん。それが普通や」']
          : ['ナレーション：東西の養成所の対抗戦。出られるのは選抜された数組だけ。', 'ナレーション：選ばれたのは、松組の数組だった。客席から観た。', 'ナレーション：同期がスベるたびに、少しほっとした。そんな自分が嫌になった。'],
      choices: [],
    }),
    resolve: (s) => {
      if (s.classRank === 'matsu') {
        s.flags.tozai_chosen = true
        push(s, { type: 'stage', kind: 'tozai' })
      }
      else gain(s, 'idea', 2)
    },
  },
  audition: {
    view: () => ({
      title: '卒業公演のオーディション',
      lines: ['ナレーション：3月の卒業公演の演目決め。ネタ、ダンス、芝居、そして「その他大勢」。全員がどこかに1回は出る。', '三宅（笑い）「カンフー演舞の枠もあるで！ 去年は希望者ゼロやったけど」'],
      choices: [{ reply: '三宅（笑い）「ネタ枠は倍率高いで！ そのぶん燃えるやろ」', label: 'ネタ枠を狙う', hint: '度胸＋' }, { reply: '三宅（爆笑）「ダンス！ 筋肉痛でネタのテンポ変わっても知らんで！」', label: 'ダンス枠', hint: '表現力＋・体調−' }, { reply: '三宅（笑い）「芝居枠は岸辺が仕切るで。泣かされる覚悟しとき」', label: '芝居枠', hint: '表現力＋' }, { reply: '三宅（爆笑）「その他大勢、毎年いちばん目立つやつが出るねん。なんでやろな」', label: 'その他大勢でいい', hint: '体調＋' }],
    }),
    resolve: (s, c) => {
      if (c === 0) gain(s, 'guts', 3)
      if (c === 1) {
        gain(s, 'expr', 3)
        s.condition = clamp(s.condition - 10)
      }
      if (c === 2) gain(s, 'expr', 3)
      if (c === 3) s.condition = clamp(s.condition + 10)
      s.flags[`audition_${c}`] = true
    },
  },
  grad_intro: {
    view: (s) => ({
      title: '卒業大会「門出」',
      lines: [
        `ナレーション：2月。同期${s.classmates}人、全組が1分ネタで競う卒業大会。`,
        'ナレーション：勝ち上がった数組がもう1本やり、優勝すると卒業総代になる。',
        rivalOf(s) === 'mido'
          ? s.player.background === 'circle'
            ? '御堂（笑い）「1分なら、フリとオチだけで足りる。学生大会の予選と同じ尺だね。……君らの名前、3つ後ろ」'
            : s.player.background === 'salaryman'
              ? `御堂（笑い）「1分なら、フリとオチだけで足りるよ。……${honor(s.player.callName, 'さん')}たちの名前、予選の3つ後ろだね」`
              : '御堂（笑い）「1分なら、フリとオチだけで足りる。……君らの名前、予選の3つ後ろだね」'
          : s.player.background === 'circle'
            ? '真壁（ふつう）「……決勝で。知らない客の前で」'
            : s.player.background === 'salaryman'
              ? '真壁（ふつう）「……決勝で。待ってます」'
              : '真壁（ふつう）「……決勝で」',
      ],
      choices: [],
    }),
    // 相方がいれば、予選の前に袖の場面（相方の山場）をはさむ。その場面のあとで予選に出る
    resolve: (s) => (scriptOf(s) ? story(s, 'aikata_yama') : push(s, { type: 'stage', kind: 'grad_prelim' })),
  },
  // ここから通年のランダムイベント
  park: {
    view: (s) => ({
      title: '夜の公園',
      // 2回目からは、警察官のほうが覚えている
      lines: (s.counters.park ?? 0) > 0
        ? [`ナレーション：${s.partner ? `深夜の公園で${s.partner.name}とネタ合わせ。` : '深夜の公園で、ひとりでネタの練習。'}また、懐中電灯の光。`, '警察官（笑い）「……ああ、芸人さん。この前の」']
        : [
            s.partner ? `ナレーション：深夜の公園で${s.partner.name}とネタ合わせ。人の気配がしたら「ちょっと止めよか」。` : 'ナレーション：深夜の公園で、ひとりでネタの練習。人の気配がするたびに、声が小さくなる。',
            'ナレーション：懐中電灯の光。',
            '警察官（ふつう）「こんな時間に、何してるの？」',
          ],
      choices:
        (s.counters.park ?? 0) > 0
          ? [
              { reply: '警察官（考え中）「今日のは、どのへんが面白いところ？ ……この前より、長く聞いてたんだけど」', label: '「今日もネタ合わせです」', hint: '度胸＋' },
              { reply: '警察官（笑い）「うん、噛まなかった。……噛んだときのほうが、面白かったな」', label: '今日こそ噛まずに説明する', hint: '対応力＋' },
            ]
          : [{ reply: '警察官（考え中）「芸人さん……。今の、どのへんが面白いところ？」', label: '「芸人です。ネタ合わせしてました」', hint: '度胸＋' }, { reply: '警察官（笑い）「落ち着いて。……今の噛み方は、ちょっと面白かった」', label: '一から説明しようとして噛む', hint: '対応力＋' }],
    }),
    resolve: (s, c) => {
      count(s, 'park')
      if (c === 0) gain(s, 'guts', 2)
      else gain(s, 'adlib', 2)
    },
  },
  late_partner: {
    view: (s) => ({
      title: '相方が来ない',
      lines: [
        `ナレーション：ネタ合わせの約束の時間を過ぎても、${s.partner?.name}が来ない。待つ間にカレーを作った。`,
        'ナレーション：5時間後、現れた。カレーを一口食べた。',
        `${s.partner?.name}（ふつう）${pv(s.partner?.name, '「……ちょっと辛すぎるな」', '「……少し、辛すぎる」')}`,
        `${s.partner?.name}（笑い）${pv(s.partner?.name, '「ほな、帰るわ！」', '「じゃあ、帰る」', '「ほな帰るわ！」')}`,
      ],
      choices: [
        { reply: `${s.partner?.name}（笑い）${pv(s.partner?.name, '「カレー、次は甘口で頼むわ」', '「カレー、次は甘口でお願い」')}`, label: '笑って許す', hint: '相方との関係＋・やる気−' },
        { reply: `${s.partner?.name}（驚き）${pv(s.partner?.name, '「……そんな怒る？ ……ごめん。次から30分前に来る」', '「……そんなに怒る？ ……ごめん。次から30分前に来る」', '「……そんな怒る？ ……ごめん次から30分前に来る」')}`, label: '本気で怒る', hint: '相方との関係−' },
      ],
    }),
    resolve: (s, c) => {
      if (!s.partner) return
      if (c === 0) {
        s.partner.bond = clamp(s.partner.bond + 4)
        s.motivation = clamp(s.motivation - 5)
      } else {
        s.partner.bond = clamp(s.partner.bond - (has(s, 'aikata') ? 2 : 6))
      }
    },
  },
  shinneta: {
    view: (s) => ({
      title: '「新ネタやろう！」',
      lines: [
        'ナレーション：ライブの2日前。',
        `${s.partner?.name}（笑い）「新ネタやろう！」`,
        `ナレーション：言い出したのは、ネタを1行も書かない${s.partner?.name}だった。`,
      ],
      choices: [{ reply: `${s.partner?.name}（爆笑）${kk(s.partner?.name, '「よっしゃ！ ほな、書くのは任せた！」', '「決まり！ じゃあ、書くのは任せた！」')}`, label: '新ネタにする', hint: '完成度−・新しい札＋' }, { reply: `${s.partner?.name}（落ち込み）${kk(s.partner?.name, '「……いつものな。いつもの、ええよな」', '「……いつもの、ね。いつものも、いいよね」')}`, label: '「いつものでいこう」', hint: '相方との関係−' }],
    }),
    resolve: (s, c, rng) => {
      if (c === 0) {
        const fresh = CARDS.filter((x) => usable(x, s.player.style) && !s.cards.includes(x.id))
        if (fresh.length) {
          const card = rng.pick(fresh)
          s.cards.push(card.id)
          s.weekLog.push(`新しい札「${card.name}」を手に入れた。`, ...cardIntro(card, s.player.style))
        }
        s.neta.polish = Math.round(s.neta.polish * 0.6)
      } else if (s.partner) s.partner.bond = clamp(s.partner.bond - 4)
    },
  },
  loan: {
    view: (s) => ({
      title: '貸した金',
      lines: [
        `ナレーション：先月${s.partner?.name}に貸した1万円が、まだ返ってこない。`,
        `${s.partner?.name}（笑い）${kk(s.partner?.name, '「おはようございます！ 今日もがんばろな！」', '「おはようございます！ 今日もがんばろう！」')}`,
        'ナレーション：本番前だけ現れて、終わるとすぐ消える。',
      ],
      choices: [{ reply: `${s.partner?.name}（驚き）「あっ！ ……来月！ 来月の頭！ 絶対！」`, label: '催促する', hint: 'お金＋・相方との関係−' }, { reply: `ナレーション：言わないと決めた日から、${s.partner?.name}は少しだけ早く来るようになった。`, label: 'もう言わない', hint: '相方との関係＋' }],
    }),
    resolve: (s, c) => {
      if (!s.partner) return
      if (c === 0) {
        s.money += 5000
        s.partner.bond = clamp(s.partner.bond - 3)
        s.weekLog.push('半分だけ返ってきた。')
      } else s.partner.bond = clamp(s.partner.bond + 2)
    },
  },
  // 仲がいいときほど起きる、ささいな喧嘩。放っておくと相方との関係が下がる【research/06 ネタ合わせで3時間無視】
  kenka: {
    view: (s, p) => {
      const pn = s.partner?.name ?? '相方'
      const v = Number(p.v ?? 0) % 3
      return [
        {
          title: '言い方',
          lines: [
            `ナレーション：ネタ合わせの途中。${pn}が、同じところで3回目の言い直しをした。`,
            `${s.player.callName}（怒り）「そこ、さっきも言うたやん」`,
            `${pn}（怒り）${kk(pn, '「言い方あるやろ」', '「言い方ってものがある」')}`,
            'ナレーション：ファミレスのテーブルが静かになった。ドリンクバーの氷だけが鳴っている。',
          ],
          choices: [
            { reply: `${pn}（落ち込み）${kk(pn, '「……いや、俺も悪い。もう1回やろ」', '「……ううん、わたしも悪い。もう1回やろう」')}`, label: '「ごめん、言い方悪かった」と先に謝る', hint: '相方との関係＋' },
            { reply: `ナレーション：その日、${pn}は帰るまで一言もしゃべらなかった。`, label: '「事実やろ」と言い返す', hint: '相方との関係−' },
            { reply: `ナレーション：外の空気を吸って戻ると、${pn}がドリンクを2つ取ってきていた。`, label: '黙って1回、外に出る', hint: '相方との関係−' },
          ],
        },
        {
          title: '既読スルー',
          lines: [
            `ナレーション：${pn}に送った新ネタの台本。既読がついてから、半日たっても返事がない。`,
            `ナレーション：同期の投稿に、${pn}が別の同期と飲んでいる写真が上がっていた。`,
          ],
          choices: [
            { reply: `${pn}（照れ）${kk(pn, '「……ごめん、ちゃんと読みたくて寝かせてた。おもろかった」', '「……ごめん、ちゃんと読みたくて寝かせてた。面白かった」')}`, label: '電話して、感想を聞く', hint: '相方との関係＋' },
            { reply: `ナレーション：翌日、${pn}は何も言わずに台本を返してきた。赤字が1個もなかった。`, label: '「読んだ？」とだけ送る', hint: '相方との関係−' },
            { reply: `ナレーション：その写真に「いいね」だけつけた。${pn}からの返事は、次の日の昼に来た。`, label: '写真に「いいね」だけする', hint: '相方との関係−・度胸＋' },
          ],
        },
        {
          title: 'ネタの取り分',
          lines: [
            `ナレーション：同期に「あのネタ、どっちが書いたん？」と聞かれた。`,
            `${pn}（笑い）${kk(pn, '「ほぼ俺やな」', '「ほぼ、わたし」')}`,
            'ナレーション：ほぼ半分は、こっちが書いた。',
          ],
          choices: [
            { reply: `${pn}（笑い）${kk(pn, '「……せやな。半分な。いや、6対4やな」', '「……そう。半分。いや、6対4」')}`, label: '笑って「半分やろ」とツッコむ', hint: '相方との関係＋・対応力＋' },
            { reply: `ナレーション：同期が気まずそうに席を外した。${pn}は${kk(pn, '「冗談やん」', '「冗談よ」')}と言ったが、目が笑っていなかった。`, label: '「いや、オチは全部こっちやろ」と言い返す', hint: '相方との関係−' },
            { reply: 'ナレーション：何も言わなかった。帰りの電車で、そのことばかり考えていた。', label: '黙っておく', hint: 'やる気−' },
          ],
        },
      ][v]
    },
    resolve: (s, c, _r, p) => {
      if (!s.partner) return
      const v = Number(p.v ?? 0) % 3
      if (c === 0) {
        s.partner.bond = clamp(s.partner.bond + 3)
        if (v === 2) gain(s, 'adlib', 2)
      } else if (c === 1) {
        s.partner.bond = clamp(s.partner.bond - (has(s, 'aikata') ? 4 : 10))
      } else if (v === 2) s.motivation = clamp(s.motivation - 5)
      else {
        s.partner.bond = clamp(s.partner.bond - (has(s, 'aikata') ? 2 : 6))
        if (v === 1) gain(s, 'guts', 2)
      }
    },
  },
  line_kidoku: {
    view: () => ({
      title: '同期のグループ',
      lines: [
        'ナレーション：同期の大型グループに、好きなバンドの話を送った。',
        'ナレーション：既読は増えていく。返信はゼロ。',
        'ナレーション：1時間後、誰かが「明日の授業、何時から？」と送った。3人が返信した。',
      ],
      choices: [],
    }),
    resolve: (s) => {
      s.motivation = clamp(s.motivation - (has(s, 'hagane') ? 1 : 5))
    },
  },
  barashi: {
    view: () => ({
      title: 'バラシ',
      lines: ['ナレーション：前日の夜、講師の都合で明日の授業がバラシ（休講）になった。', 'ナレーション：空いた一日をどうする？'],
      choices: [{ reply: 'ナレーション：休講の日に書いたネタは、なぜかいつもより伸び伸びしていた。', label: 'ネタを書く', hint: '完成度＋' }, { reply: 'ナレーション：起きたら夕方だった。体だけは、少し軽くなった。', label: '寝る', hint: '体調＋' }],
    }),
    resolve: (s, c) => {
      if (c === 0) s.neta.polish = clamp(s.neta.polish + 6)
      else s.condition = clamp(s.condition + 15)
    },
  },
  coin_shower: {
    view: (s) => ({
      title: '風呂なしアパート',
      lines: [
        'ナレーション：給湯器が壊れた。近所のコインシャワーは3分200円。',
        'ナレーション：キッチンで髪と体を洗ってから、流すためだけに行くことにした。',
        ...(affinity(s, 'hayase') >= 25 ? ['ナレーション：コインシャワーの前に、隣の部屋の早瀬が並んでいた。', '早瀬（笑い）「お前んとこもか」'] : []),
      ],
      choices: [],
    }),
    resolve: (s) => {
      s.money -= 200
      gain(s, 'adlib', 1)
    },
  },
  hikkoshi: {
    view: (s, p) => ({
      title: '先輩の引っ越し',
      lines: [
        seniorName(s, p.senior) === 'ナカジ' ? 'ナカジ（笑い）「今度の日曜、引っ越し手伝ってくれない？」' : `${seniorName(s, p.senior)}（笑い）「今度の日曜、引っ越し手伝ってくれへん？」`,
        'ナレーション：先輩の引っ越しは、お下がりがもらえる狙い目らしい。',
      ],
      choices:
        seniorName(s, p.senior) === 'ナカジ'
          ? [{ reply: 'ナカジ（笑い）「助かる。冷蔵庫と、あとネタ帳以外は全部持って帰っていいよ」', label: '手伝う', hint: '仲＋・体調−' }, { reply: 'ナカジ（ふつう）「そっか。バイトは大事にしなね」', label: 'バイトがあるので断る', hint: '仲−' }]
          : [{ reply: `${seniorName(s, p.senior)}（笑い）「助かるわ。冷蔵庫と、あとネタ帳以外は全部持って帰ってええで」`, label: '手伝う', hint: '仲＋・体調−' }, { reply: `${seniorName(s, p.senior)}（ふつう）「そっか。バイトは大事に${seniorName(s, p.senior) === '灰原' ? 'しいや' : 'せえよ'}」`, label: 'バイトがあるので断る', hint: '仲−' }],
    }),
    resolve: (s, c, _r, p) => {
      const senior = s.seniors.find((x) => x.id === p.senior)
      if (!senior) return
      if (c === 0 || has(s, 'kotowarenai')) {
        senior.like = clamp(senior.like + 8)
        s.condition = clamp(s.condition - 15)
        s.weekLog.push('「これ、もらっていいですか？」と聞いたら、ジャケットを1着もらえた。')
        s.flags.jacket = true
      } else {
        senior.like = clamp(senior.like - 3)
      }
    },
  },
  chokueigyou: {
    view: () => ({
      title: '知り合いの知り合いからの仕事',
      lines: [
        'ナレーション：一度連絡先を交換しただけの芸人から、連絡が来た。',
        'ナレーション：「飲食店のオーナーの誕生日会で、10分ネタやってくれへん？ ギャラ3万。事務所には内緒で」',
      ],
      choices: [{ reply: 'ナレーション：「よろしくお願いします」と返した。ギャラ3万。送ってから、少しだけ胸がざわついた。', label: '受ける', hint: 'お金＋' }, { reply: 'ナレーション：「了解。またの機会に」。それきり、その芸人からの連絡は来なかった。', label: '断る' }],
    }),
    resolve: (s, c) => {
      s.flags.chokueigyou_seen = true
      if (c === 0 || has(s, 'kotowarenai')) {
        s.money += 30000
        s.risk += 60
        s.weekLog.push('店の裏口で1時間待って、10分ネタをやって帰った。3万円が手元に残った。')
      }
    },
  },
  naitei: {
    view: (s) => ({
      title: '相方の内定',
      lines: [`${s.partner?.name}（落ち込み）「広告会社の人事から、電話あってん。“入社の意思、年内に聞かせてほしい”って」`, `${s.partner?.name}（考え中）「研修のメール、見てたやろ。……ずっと、返事を先延ばしにしててん」`, 'ナレーション：サークルの同期は、卒業と一緒に、みんな就職していった。', `${s.partner?.name}（考え中）「4年やって、学生の準決勝や。……あと何年やったら、決勝なんやろな」`, `${s.player.callName}（ふつう）「辻堂さんの計算やと、もう9年やってるらしいで」`, `${s.partner?.name}（笑い）「……ほな、あと1年で10年か。キリええな」`],
      choices: [{ reply: `${s.partner?.name}（考え中）「……1年だけ、待ってもらえるか聞いてみる」`, label: '説得する', hint: '相方との関係しだい' }, { reply: `${s.partner?.name}（照れ）「ごめん。……テレビで見たら、会社のみんなに自慢するわ」`, label: '背中を押して、新しい相方を探す', hint: s.classRank === 'none' ? '組み直し' : '梅組からやり直し' }],
    }),
    resolve: (s, c, rng) => {
      if (!s.partner) return
      if (c === 0 && s.partner.bond + rng.int(0, 30) >= 60) {
        s.partner.bond = clamp(s.partner.bond + 10)
        s.flags.naitei_stay = true
        s.flags.naitei_declined = true
        s.weekLog.push(`${s.partner.name}は内定を断った。「お前とやるほうがおもろいわ」`)
      } else {
        s.flags.naitei_left = true
        s.weekLog.push(`${s.partner.name}は就職を選んだ。`)
        splitUp(s)
      }
    },
  },
  kaisan: {
    view: (s) => ({
      title: '解散の危機',
      lines: ['ナレーション：寄席の合間。', ...(s.partner && KAISAN_LINE[s.partner.name] ? [`${s.partner.name}（落ち込み）${KAISAN_LINE[s.partner.name]}`] : []), `${s.partner?.name}（落ち込み）「……続ける自信がない」`],
      choices: [{ reply: `${s.partner?.name}（落ち込み）${kk(s.partner?.name, '「……始発、もう出てもうたな。……もうちょっと、やってみる」', '「……始発、もう出ちゃった。……もう少し、やってみる」')}`, label: '朝まで話し合う', hint: '相方との関係＋・やる気−' }, { reply: `${s.partner?.name}（ふつう）${kk(s.partner?.name, '「……ありがとう。おもろかったで、ほんまに」', '「……ありがとう。楽しかった、本当に」')}`, label: '解散する', hint: s.classRank === 'none' ? '組み直し' : '梅組からやり直し' }],
    }),
    resolve: (s, c) => {
      // 同じ週の前の出来事で相方がいなくなっていたら、何もしない（ピンのまま新しい相方が付かないように）
      if (!s.partner) return
      if (c === 0) {
        s.partner.bond = clamp(s.partner.bond + 20)
        s.motivation = clamp(s.motivation - 10)
      } else {
        // 別れた相方は学院に残る。卒業式で、背中だけ見える
        s.counters.kaisan_ex = partnerNo(s)
        splitUp(s)
      }
    },
  },
  debt: {
    view: (s) => {
      const { savior, friend } = debtHelpers(s)
      // バイト先の店長がお金を貸してくれる【research/02 店長が病院代を貸してくれた】
      const tencho = !savior && affinity(s, 'tencho') >= 40 && !s.flags.tencho_loan
      // 仲は良いが、まだ認めてもらえていない先輩は、飯だけ奢ってくれる（仲と認めの2軸【設定書 4章】）
      const meal = friend
        ? [friend.name === 'ナカジ' ? 'ナカジ（ふつう）「お金は貸せないけど、ご飯は奢るよ。……住まわせるほどは、まだ君のネタ知らないし」' : friend.name === '灰原'
            ? '灰原（ふつう）「お金は貸されへんけど、ご飯は奢ったる。……住まわせるほどは、まだあんたのネタ知らんしな」'
            : `${friend.name}（ふつう）「金は貸せんけど、飯は奢ったる。……住まわせるほどは、まだお前のネタ知らんしな」`]
        : []
      return {
        title: 'お金が尽きた',
        lines: savior
          ? ['ナレーション：家賃が払えない。', savior.name === 'ナカジ' ? 'ナカジ（ふつう）「しばらく、うちに住めば？」' : savior.name === '灰原' ? '灰原（ふつう）「しばらく、うち住み」' : `${savior.name}（ふつう）「しばらく、うちに住めや」`]
          : tencho
            ? ['ナレーション：家賃が払えない。', ...meal, 'ナレーション：バイトの休憩中、通帳を見てため息をついたのを、店長に見られた。', '店長（ふつう）「なんぼ足りへんねん。……ええから、売れたら返せ」']
            : ['ナレーション：家賃が払えない。', ...meal, 'ナレーション：実家に電話した。母は何も聞かずに5万円を振り込んでくれた。振込名義が「ガンバレ」になっていた。'],
        choices: [],
      }
    },
    resolve: (s) => {
      const { savior, friend } = debtHelpers(s)
      if (savior) {
        s.money += 30000
        savior.like = clamp(savior.like + 5)
        s.flags.isourou = true
        return
      }
      if (friend) {
        s.money += 5000
        s.motivation = clamp(s.motivation + 5)
        friend.like = clamp(friend.like + 3)
      }
      if (affinity(s, 'tencho') >= 40 && !s.flags.tencho_loan) {
        s.flags.tencho_loan = true
        s.money += 40000
        tie(s, 'tencho', 8)
        return
      }
      s.money += 50000
      s.motivation = clamp(s.motivation - 10)
    },
  },

}

Object.assign(STORIES, DEV_STORIES, YEAR_STORIES, PARTNER_STORIES, RIVAL_STORIES, KADODE_STORIES, SENPAI_STORIES, CAREER_STORIES)

export function storyView(s: GameState, key: string, params: Record<string, string | number> = {}): StoryView {
  const view = STORIES[key].view(s, params)
  // 譲れないものに関わる選択肢には印をつける
  const choices = view.choices.map((c, i) => (kodawariOf(s, key, i) === 'keep' ? { ...c, hint: c.hint ? `★譲れないもの・${c.hint}` : '★譲れないもの' } : c))
  return { ...view, choices }
}

export { yen }

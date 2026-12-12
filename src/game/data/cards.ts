import type { Card, CardSlot, Kata, Style } from '../types'

// ネタを組み立てる札。どの札も素の強さは同じで、違うのは「型」と「題材」。
// 型：王道（型どおりの正統派）／シュール（ひねった、見たことのないボケ）／ベタ（誰にでも分かる定番）
// 展開の札は、舞台の見せ場の題材になる（見せ場の中身は showcase.ts に札ごとに持つ）
export const KATA_LABEL: Record<Kata, string> = { oudou: '王道', shuru: 'シュール', beta: 'ベタ' }

export const CARDS: Card[] = [
  // ツカミ（最初の見せ場に効く）
  { id: 't_jikoshoukai', name: '自己紹介でボケる', slot: 'tsukami', style: 'both', kata: 'beta', blurb: '名前を言うだけで、ひと笑い取りにいく。' },
  { id: 't_mitame', name: '自分の見た目でボケる', slot: 'tsukami', style: 'manzai', kata: 'beta', blurb: '出てきた瞬間に、客が思ったことを先に言う。', tags: ['body'] },
  { id: 't_ippatsu', name: '一発ギャグ', slot: 'tsukami', style: 'both', kata: 'beta', blurb: '意味はない。勢いだけで客席を起こす。', tags: ['body'] },
  { id: 't_jiji', name: '最近のニュースから', slot: 'tsukami', style: 'manzai', kata: 'oudou', blurb: '今朝の話題から入る。漫才の教科書どおりの入り。', tags: ['jiji'] },
  { id: 't_settei', name: 'いきなり設定に入る', slot: 'tsukami', style: 'conte', kata: 'oudou', blurb: '明転したら、もうその場所のその人でいる。' },
  { id: 't_kyakuijiri', name: '客席いじり', slot: 'tsukami', style: 'manzai', kata: 'beta', blurb: '最前列に話しかけて、客席ごと味方にする。' },
  { id: 't_sakuhin', name: '作り込んだ一言目', slot: 'tsukami', style: 'both', kata: 'oudou', blurb: '一言目を、何十回も書き直してある。', tags: ['word'] },
  { id: 't_aisatsu', name: '挨拶をしくじる', slot: 'tsukami', style: 'both', kata: 'oudou', blurb: '「どうも」をわざと崩す。型を知っている人ほど笑う。' },
  { id: 't_kodougu', name: '小道具を出す', slot: 'tsukami', style: 'conte', kata: 'beta', blurb: '持って出るだけで、どこで誰なのかが分かる。', tags: ['body'] },
  { id: 't_kotowaza', name: 'ことわざの言い間違い', slot: 'tsukami', style: 'manzai', kata: 'oudou', blurb: '誰でも知っている言葉を、半歩だけずらす。', tags: ['word'] },
  { id: 't_tension', name: 'テンション差で入る', slot: 'tsukami', style: 'manzai', kata: 'shuru', blurb: '片方だけ異様に元気。理由は最後まで言わない。' },
  { id: 't_chinmoku', name: '無言の3秒', slot: 'tsukami', style: 'conte', kata: 'shuru', blurb: '明転して3秒、何もしない。客が勝手に考えはじめる。', tags: ['body'] },
  { id: 't_midashi', name: '見出し風の第一声', slot: 'tsukami', style: 'manzai', kata: 'shuru', blurb: '新聞の見出しの口調で、どうでもいいことを言う。', tags: ['jiji', 'word'] },
  { id: 't_ireko', name: '入り方からコント', slot: 'tsukami', style: 'conte', kata: 'shuru', blurb: '袖から出てくるところが、もうコントになっている。', tags: ['niche'] },
  { id: 't_tsubushi', name: 'ツカミを相方が潰す', slot: 'tsukami', style: 'both', kata: 'shuru', blurb: '決めた入りを、相方が先に全部言ってしまう。', tags: ['niche', 'word'] },
  // 展開（見せ場の題材になる）
  { id: 'k_aruaru', name: 'あるある', slot: 'tenkai', style: 'both', kata: 'beta', topic: { manzai: 'バイトと暮らしのあるある', conte: '病院・美容院のあるある' }, blurb: '「あるある」で客をうなずかせてから、ずらす。' },
  { id: 'k_shabekuri', name: 'しゃべくり', slot: 'tenkai', style: 'manzai', kata: 'oudou', topic: '身の上話のしゃべくり', blurb: '2人の会話だけで運ぶ。漫才のど真ん中。', tags: ['word'] },
  { id: 'k_konbini', name: 'コンビニ店員コント', slot: 'tenkai', style: 'conte', kata: 'beta', topic: 'お店の店員', blurb: '誰でも行ったことのある店で、店員だけがおかしい。' },
  { id: 'k_tendon', name: '天丼（くり返し）', slot: 'tenkai', style: 'both', kata: 'beta', topic: { manzai: '何を聞いてもオカン', conte: '同じことを何度も言う人' }, blurb: '同じボケを重ねる。3回目に客が先に笑う。' },
  { id: 'k_kanchigai', name: '勘違いが広がる', slot: 'tenkai', style: 'conte', kata: 'oudou', topic: '段取りの食い違い', blurb: '小さな食い違いが、止まらなくなる。コントの定石。' },
  { id: 'k_intelli', name: '英単語と歴史のボケ', slot: 'tenkai', style: 'manzai', kata: 'shuru', topic: '学校の勉強', blurb: '授業で習ったことを、まじめな顔でまちがえる。', tags: ['niche', 'word'] },
  { id: 'k_kyousei', name: '強めの設定ボケ', slot: 'tenkai', style: 'conte', kata: 'shuru', topic: '持ち場に向いていない人', blurb: '持ち場の人が、いちばん向いていない。乗れた客だけが笑う。', tags: ['niche'] },
  { id: 'k_wordsen', name: 'ワード勝負', slot: 'tenkai', style: 'manzai', kata: 'shuru', topic: 'ひと言で刺す大喜利', blurb: '一言の切れ味だけで勝負する。', tags: ['word'] },
  { id: 'k_iiwake', name: '言い訳が長くなる', slot: 'tenkai', style: 'both', kata: 'oudou', topic: { manzai: '遅刻と借金の言い訳', conte: '言い訳と開き直り' }, blurb: '責められた側が、言い訳で話を広げていく。' },
  { id: 'k_densha', name: '電車の中コント', slot: 'tenkai', style: 'conte', kata: 'beta', topic: '乗りもの', blurb: '電車、タクシー、観覧車。乗ったら降りられない。' },
  { id: 'k_mensetsu', name: '面接コント', slot: 'tenkai', style: 'conte', kata: 'oudou', topic: '面接と会社', blurb: '聞く側と答える側。コントの基本の形。' },
  { id: 'k_noritsukkomi', name: 'ノリツッコミ', slot: 'tenkai', style: 'manzai', kata: 'beta', topic: '乗ってから自分でツッコむ', blurb: '一度乗ってから、自分で落とす。', tags: ['body'] },
  { id: 'k_rule', name: 'ルール説明が狂う', slot: 'tenkai', style: 'both', kata: 'shuru', topic: { manzai: '遊びのルール説明', conte: '説明がおかしい人' }, blurb: '説明がだんだんおかしくなる。本人だけが真顔。', tags: ['niche'] },
  { id: 'k_hayakuchi', name: '早口でまくし立てる', slot: 'tenkai', style: 'manzai', kata: 'oudou', topic: '自慢ばなし', blurb: '自慢を畳みかけて、最後のひとつで落とす。', tags: ['word'] },
  { id: 'k_jijiboke', name: '時事の言い換え', slot: 'tenkai', style: 'manzai', kata: 'oudou', topic: '値上げと暑さとスマホ払い', blurb: '世の中の話を、自分の暮らしの小ささに引き寄せる。', tags: ['jiji', 'word'] },
  { id: 'k_sekaikan', name: '世界観の積み上げ', slot: 'tenkai', style: 'conte', kata: 'shuru', topic: '少しだけ変な店', blurb: '小さなおかしさを積んで、気づけば別の世界にいる。', tags: ['niche'] },
  // オチ（最後の見せ場に効く）
  { id: 'o_mouee', name: '「もうええわ」', slot: 'ochi', style: 'manzai', kata: 'beta', blurb: '誰もが知っている終わり方。だから安心して笑える。' },
  { id: 'o_hanten', name: '立場が逆転', slot: 'ochi', style: 'conte', kata: 'oudou', blurb: '最後に、振り回されていた側が上に立つ。' },
  { id: 'o_fukusen', name: '伏線回収', slot: 'ochi', style: 'both', kata: 'oudou', blurb: '最初の一言が、最後に効いてくる。', tags: ['word'] },
  { id: 'o_meta', name: 'メタなオチ', slot: 'ochi', style: 'both', kata: 'shuru', blurb: '「これ、ネタやから」と舞台の外に出てしまう。', tags: ['niche'] },
  { id: 'o_taiatari', name: '体を張って終わる', slot: 'ochi', style: 'both', kata: 'beta', blurb: '最後は転ぶ。分かっていても笑う。', tags: ['body'] },
  { id: 'o_kanzen', name: '全部つながるオチ', slot: 'ochi', style: 'both', kata: 'oudou', blurb: 'ばらまいたボケが、最後の一言で全部つながる。', tags: ['word'] },
  { id: 'o_shitsurei', name: '『失礼しました』で去る', slot: 'ochi', style: 'conte', kata: 'beta', blurb: '散らかすだけ散らかして、礼儀正しく帰る。' },
  { id: 'o_hashiru', name: '走って逃げる', slot: 'ochi', style: 'conte', kata: 'beta', blurb: '収拾がつかなくなったら、走る。', tags: ['body'] },
  { id: 'o_kimetsukkomi', name: '決めツッコミ', slot: 'ochi', style: 'manzai', kata: 'oudou', blurb: 'このコンビといえばこの一言、で締める。', tags: ['word'] },
  { id: 'o_saisho', name: '最初のボケに戻る', slot: 'ochi', style: 'both', kata: 'beta', blurb: '一周して、最初のボケをもう一度言う。' },
  { id: 'o_kyakuseki', name: '客席を巻き込む', slot: 'ochi', style: 'both', kata: 'beta', blurb: '最後の一言を、客席に言わせる。' },
  { id: 'o_news', name: '今日のニュースで締める', slot: 'ochi', style: 'manzai', kata: 'oudou', blurb: 'ツカミの話題に戻って、きれいに閉じる。', tags: ['jiji'] },
  { id: 'o_nidan', name: '二段オチ', slot: 'ochi', style: 'both', kata: 'shuru', blurb: '終わったと思わせて、もう一段ひねる。', tags: ['word'] },
  { id: 'o_kurayami', name: '暗転の一言', slot: 'ochi', style: 'conte', kata: 'shuru', blurb: '暗くなってから、ひと言だけ聞こえる。', tags: ['niche'] },
]

export const CARD_BY_ID: Record<string, Card> = Object.fromEntries(CARDS.map((c) => [c.id, c]))

// 自分の芸風（漫才・コント）で使える札か。使えない札はネタ帳に出さず、ネタ作りでも引かない
export function usable(card: Card | undefined, style: Style): card is Card {
  return !!card && (card.style === 'both' || card.style === style)
}

// 入学のときの持ち札。各枠に、ベタと王道が1枚ずつ（シュールの札はネタ作りで増やす）
const STARTERS: Record<Style, string[]> = {
  manzai: ['t_jikoshoukai', 't_aisatsu', 'k_aruaru', 'k_shabekuri', 'o_mouee', 'o_kimetsukkomi'],
  conte: ['t_jikoshoukai', 't_settei', 'k_konbini', 'k_mensetsu', 'o_shitsurei', 'o_hanten'],
}
// 入学のときに組んであるネタ（先輩の台詞の「入学のときのまま」の判定にも使う）
// 3枚とも王道。学校で最初に習うのは型で、最初のネタ見せ（講師＝王道好み）はそのままで合う。
// 年の山場の客（一般のお客さん＝ベタ好み）には合わないので、持っているベタの札をいつ練るかが1年の計画になる
export const FIRST_NETA: Record<Style, Record<CardSlot, string>> = {
  manzai: { tsukami: 't_aisatsu', tenkai: 'k_shabekuri', ochi: 'o_kimetsukkomi' },
  conte: { tsukami: 't_settei', tenkai: 'k_mensetsu', ochi: 'o_hanten' },
}
// 経歴でもらう札が自分の芸風で使えないときの、代わりの札
const SWAP: Record<string, string> = { k_intelli: 'k_kyousei', t_kyakuijiri: 't_kodougu', t_mitame: 't_kodougu', k_shabekuri: 'k_mensetsu', o_mouee: 'o_shitsurei', k_konbini: 'k_shabekuri', o_hanten: 'o_kimetsukkomi', t_settei: 't_aisatsu' }

export function starterCards(style: Style, extra: string[] = []): string[] {
  const more = extra.map((id) => (usable(CARD_BY_ID[id], style) ? id : SWAP[id])).filter((id) => usable(CARD_BY_ID[id], style))
  return [...new Set([...STARTERS[style], ...more])]
}

// 古いセーブの持ち札を、今の決まりに直す。使えない札は代わりの札に替え、入学のときの札が欠けていたら足す
export function migrateCards(style: Style, owned: string[]): string[] {
  return starterCards(style, owned.filter((id) => CARD_BY_ID[id]))
}

// 展開の札の題材（見せ場に出るお題のまとまり）
export function cardTopic(card: Card, style: Style): string {
  if (!card.topic) return card.name
  return typeof card.topic === 'string' ? card.topic : card.topic[style]
}

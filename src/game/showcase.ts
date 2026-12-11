// ネタ見せの「見せ場」。ネタ全体は見せず、1〜2か所だけをミニゲームにする
import { KATA_LABEL } from './data/cards'
import { AUDIENCE_TASTE, bandEdge, crowdKata, edgeNote, isBored, netaCard, showcaseEdge, topicCard, type Edge } from './neta'
import { STAGES } from './stage'
import type { GameState, Kata, StageKind, Style } from './types'

export { AUDIENCE_TASTE, bandEdge, showcaseEdge, type Edge }

export type ShowcaseGrade = 'great' | 'good' | 'miss'
export type ShowcaseKind = 'word' | 'tsukkomi' | 'conte'

// ボケの型（王道・シュール・ベタ）。どれがいちばんウケるかは、客の好み・自分の芸風・今日の展開の札の型で決まる
export type Lean = Kata
export const LEAN_LABEL: Record<Lean, string> = { shuru: 'シュール寄り', oudou: '王道寄り', beta: 'ベタ寄り' }

// コントの設定。me は自分の役、you は相方の役
export interface ConteSetting {
  place: string
  me: string
  you: string
}

// ワード選び（ボケ担当）: 相方のフリに3択で返す
// 選択肢はシュール・王道・ベタの3つ。どれも、客と札しだいでいちばんの答えになる
// コントのときは、相方が役のままフリを言い、役のままボケで返す
export interface WordScene {
  kind: 'word'
  furi: string
  options: { text: string; flavor: Lean; react: string }[]
  conte?: ConteSetting
}

// ツッコミのタイミング（ツッコミ担当）: 相方のボケのあと、間を見てツッコむ
// center はちょうどいい間の位置。短いボケは早め、溜めるボケは遅め
export interface TsukkomiScene {
  kind: 'tsukkomi'
  boke: string
  tsukkomi: string
  center: number
  conte?: ConteSetting
}

// コントの見せ場（担当によらず共通）。漫才と違い、1本のコントを3つの山で見せる
// 1. 設定に入る：最初の一言・一動作で、どこで誰なのかを見せる（王道・シュール・ベタの3択）
// 2. 役を演じ切る：相方のボケの間、役の濃さをゲージの帯に保つ（薄いと素が出る、濃すぎるとやりすぎ）
// 3. 暗転前のオチ：最後のセリフの余韻を見て、暗転のきっかけを出す
export interface ConteScene {
  kind: 'conte'
  conte: ConteSetting
  open: { text: string; flavor: Lean }[]
  role: string
  uke: string
  ochi: string
}

export type Scene = WordScene | TsukkomiScene | ConteScene

type Opt = [text: string, react: string]
function w(furi: string, shuru: Opt, oudou: Opt, beta: Opt): WordScene {
  return {
    kind: 'word',
    furi,
    options: [
      { text: shuru[0], flavor: 'shuru', react: shuru[1] },
      { text: oudou[0], flavor: 'oudou', react: oudou[1] },
      { text: beta[0], flavor: 'beta', react: beta[1] },
    ],
  }
}
function t(boke: string, tsukkomi: string, center: number): TsukkomiScene {
  return { kind: 'tsukkomi', boke, tsukkomi, center }
}
// コントの見せ場。場所、自分の役、相方の役、相方のボケ、自分の受け、入りの3択（王道・シュール・ベタ）、オチ
function c(place: string, me: string, you: string, role: string, uke: string, oudou: string, shuru: string, beta: string, ochi: string): ConteScene {
  return {
    kind: 'conte',
    conte: { place, me, you },
    open: [
      { text: oudou, flavor: 'oudou' },
      { text: shuru, flavor: 'shuru' },
      { text: beta, flavor: 'beta' },
    ],
    role,
    uke,
    ochi,
  }
}

// 見せ場は、展開の札（題材）ごとに持つ。その日ネタ帳に組んだ展開の札の見せ場が、舞台に出る
// word：漫才のボケ担当（相方のフリに3択で返す）／tsukkomi：漫才のツッコミ担当（相方のボケに間を合わせる）／conte：コント（担当によらず共通）
export interface CardScenes {
  word?: WordScene[]
  tsukkomi?: TsukkomiScene[]
  conte?: ConteScene[]
}

export const CARD_SCENES: Record<string, CardScenes> = {
  // ―― 漫才・コント共通 ――
  k_aruaru: {
    word: [
      w('コンビニのバイトで、何が大変やった？', ['客に『ポイントカードありますか』って聞かれる', '「お前が聞く側や！」'], ['おでんの卵を数え間違えて、店長と朝まで数え直した', '「どんだけ卵あんねん！」'], ['『温めますか？』って聞いたら、アイスやった', '「見たら分かるやろ！」']),
      w('休みの日は何してるん？', ['休みを探してる', '「今日や！ 今日がそれや！」'], ['平日のことを考えて、胃が痛くなってる', '「休めてへんやないか！」'], ['昼まで寝て、起きたら夕方で、もう1回寝る', '「1日が睡眠で終わっとる！」']),
      w('ご両親はどんな人？', ['父と、母と、あと誰か', '「誰やねん、その人！」'], ['オカンは、電話に出るときだけ声が高い', '「全国のオカンそうや！」'], ['オトンは、リモコンを持ったまま『リモコンどこや』って探す', '「手ぇ見ろ！」']),
      w('朝ごはん何食べた？', ['朝', '「時間帯を食うな！」'], ['昨日の晩ごはんの残りの、そのまた残り', '「何日目やねん！」'], ['食パンくわえて走った。角で、誰ともぶつからんかった', '「ぶつかる前提で走るな！」']),
    ],
    tsukkomi: [
      t('早起きするために、毎晩夜ふかししてるんですよ', '順番おかしいやろ！', 0.38),
      t('目覚まし5個かけてるんで、毎朝5回起きて、5回寝ます', '1個で起きろ！', 0.56),
      t('節約のために、電気を消して暮らしてます。昼間に', '昼はみんな消しとる！', 0.5),
      t('休みの日は図書館で、本を……見てます。背表紙を', '読め！', 0.68),
    ],
    conte: [
      c('病院', '患者', '医者', 'レントゲンの結果ですが……いい写真が撮れました', '写りの話すな！', '先生、最近ずっとお腹が痛くて……（お腹を押さえて座る）', '（松葉杖を4本ついて、診察室に入ってくる）', '（名前を呼ばれて、元気よく立つ）はい！ ……あ、痛たたた', 'では、こちら焼き増ししておきますね'),
      c('美容院', '客', '美容師', 'かゆいところはございませんか？……僕は背中がかゆいです', 'お前の話か！', '今日は、毛先を揃える感じで（鏡越しに）', '（ケープを、マントのように翻して座る）', '（雑誌を渡されて）あ、これ、先月も読みました', 'はい、仕上がりました。……後ろ、見ます？ 僕の'),
      c('歯医者', '患者', '歯医者', 'お口開けてください。もっと。もっと。……そこまでは結構です', 'お前が言わせたんや！', '（震えながら診察台に座る）よ、よろしくお願いします', '（自分で診察台を倒して、もう寝ている）', '（座る前から、もう口を開けて待っている）', 'はい、終わりです。今日は、口を開ける練習でした'),
    ],
  },
  k_tendon: {
    // 何を聞かれても、ベタの返しは「オカン」。くり返すほど効く。初めてかけた日に出ても、前に別の返しを選んでいても成り立つ文にしてある
    // （この札だけは、見せ場を上から順に出す。pickScenes）
    word: [
      w('好きな食べ物は？', ['半額シール', '「貼ってあるほうを食え！」'], ['母が作ったカップラーメン', '「お湯入れただけや！」'], ['オカンのカレー', '「ええ子か！」']),
      w('最近、何か買った？', ['空気清浄機の、空気だけ', '「どうやって買うねん！」'], ['ダイエット器具。今は洗濯物干しとして大活躍', '「干す前に1回ぶら下がれ！」'], ['オカンに、エプロン', '「ええ子か！ ……オカン好きやな！」']),
      w('今いちばん欲しいものは？', ['家の近くの、知らない駅', '「どこに作る気や！」'], ['月曜日をなくすボタン', '「火曜が月曜になるだけや！」'], ['オカンの、長生き', '「ええ子か！ ……頼むからボケてくれ！」']),
    ],
    // 何の話をしても、最後は「タクシーで」
    tsukkomi: [
      t('健康のために、毎朝ジョギングしてるんですよ。タクシーで', '走ってるのは車や！', 0.6),
      t('休みの日は、山に登るんですよ。頂上まで、タクシーで', '乗りつけるな！', 0.62),
      t('夜は、散歩が日課です。近所を、ぐるっと。タクシーで', 'ただのドライブや！', 0.66),
    ],
    conte: [
      c('落とし物センター', '落とし主', '係員', '落とし物ですね。……こちらの傘ですか？ こちらの傘ですか？ それとも、こちらの傘ですか？', '全部傘やないか！', '（カウンターに駆け寄って）すいません、財布を落としたんですけど！', '（落とし物の棚に座って、引き取られるのを待っている）', '（ポケットを全部裏返して、見せる）', 'ありました。……傘の中に、入ってました'),
      c('ラーメン屋', '客', '店主', 'へい、ラーメンお待ち。……へい、ラーメンお待ち。……へい、ラーメンお待ち', '1杯しか頼んでへん！', '（のれんをくぐって）ラーメン、ひとつ！', '（食券機に、お札ではなく名刺を入れる）', '（割り箸を割る。片方だけ、極端に細い）', 'お会計、3杯分です。……へい、おつりお待ち。へい、おつりお待ち'),
      c('道ばた', '旅行者', '地元の人', '駅ですか。まっすぐ行って、右です。その次も右。その次も右。その次も右です', '戻ってきてるやないか！', '（地図を広げて）すいません、駅ってどっちですか？', '（地図を裏返しのまま、真剣に読んでいる）', '（地図をぐるぐる回して、自分も一緒に回る）', 'すいません、最初の角だけ左でした。……そのあとは、全部右です'),
    ],
  },
  k_iiwake: {
    word: [
      w('なんで今日、遅刻したん？', ['時計は合うてた。時間のほうが、早よ来た', '「時間のせいにすな！」'], ['電車が遅れて、バスが遅れて、最後は足が遅れた', '「家を出るのが遅いねん！」'], ['目覚ましは鳴った。鳴りやむまで、じっと待った', '「待つな、起きろ！」']),
      w('ネタ、ちゃんと覚えてきた？', ['覚えた。覚えたんは、お前のセリフのほうやけど', '「ほな代われ！」'], ['8割は入ってる。残りの2割が、だいたいオチや', '「いちばん要るとこや！」'], ['覚えたで。ノートのどこに書いたかは', '「中身を覚えろ！」']),
      w('貸した千円、いつ返してくれるん？', ['返したいねんけど、千円のほうが帰りたがらへん', '「居心地ええんか！」'], ['来月返す。来月になったら、また『来月』って言う', '「一生来月やないか！」'], ['体で返す。肩もみ、3分', '「3分千円て、プロより高いわ！」']),
    ],
    tsukkomi: [
      t('寝坊の言い訳を考えてたら、また寝坊しました', '言い訳で遅刻すな！', 0.58),
      t('本番で緊張しないように、さっき楽屋で緊張しておきました', '先払いすな！', 0.62),
      t('遅刻の理由ですか。雨の日は傘をささないんです。傘が濡れると、かわいそうで', 'お前がずぶ濡れや！', 0.36),
      t('家賃が遅れた理由ですか。大家さんが、取りに来るのが早いんです', 'お前が遅いんや！', 0.52),
    ],
    conte: [
      c('バイト先', '店長', '新人', '遅刻の理由ですか。……家を出るときは、間に合う気持ちでいました', '気持ちで来るな！', '（腕を組んで、時計と入口を交互に見る）', '（新人のタイムカードを、代わりに押そうとして、やめる）', '（入口をにらんで）……遅い。（客が来る）いらっしゃいませ！ ……遅い', '明日は早く来ます。……今日のぶんも'),
      c('職務質問', '通行人', '警察官', '署まで来てもらえますか。……道が分からないんで', '案内させるな！', '（イヤホンをして、普通に歩いてくる）', '（警察官の前を、3回往復する）', '（警察官を見たとたん、急に姿勢よく歩く）', 'ご協力ありがとうございました。……で、ここどこですか？'),
      c('教室', '先生', '生徒', '先生、トイレ行っていいですか？……家の', '帰りたいだけや！', 'はい、出席とるぞー（出席簿を開く）', '（黒板に、自分の名前を毛筆で書く）', '（教卓を出席簿で叩いて）静かに！ ……先生がいちばんうるさいな', '先生、ただいま戻りました。……家から'),
    ],
  },
  k_rule: {
    word: [
      w('じゃんけんのルール、説明してみて', ['グーは石。チョキははさみ。パーは、まだ発表されてない', '「紙や！ 昔から紙や！」'], ['勝ったほうが勝ち。負けたほうは『3回勝負』って言い出す', '「それはお前の性格や！」'], ['最初はグー。次もグー。ずっとグー', '「勝負がつかんわ！」']),
      w('鬼ごっこって、どんな遊びやったっけ', ['鬼が逃げて、みんなで追いかける', '「鬼がかわいそうや！」'], ['捕まったら鬼になる。全員が鬼になったら、解散', '「さみしい終わり方すな！」'], ['鬼が10数える。その間に、家に帰る', '「遊べや！」']),
      w('漫才のルール、お客さんに説明したって', ['2人で立って、片方がずっと帰りたそうにする', '「こっち見て言うな！」'], ['ボケたら、ツッコむ。ツッコまれたら、ちょっとうれしい', '「うれしがるな！」'], ['『どうも』で始まって、『もうええわ』で終わる。間は自由', '「間が大事やねん！」']),
    ],
    tsukkomi: [
      t('じゃんけんのルールを説明しますね。グーはチョキに勝つ。チョキはパーに勝つ。パーは……気持ちで勝つ', '紙の強さを信じろ！', 0.68),
      t('かくれんぼは、鬼が100数えます。その間に、みんな……帰ります', '解散すな！', 0.66),
      t('しりとりは簡単です。最後に『ん』がついたら……拍手です', '負けや！', 0.64),
    ],
    conte: [
      c('スポーツジム', '入会者', 'インストラクター', '当ジムのルールは3つです。走らない、持ち上げない、汗をかかない', '何しに来んねん！', '（タオルを首にかけて）今日から、お願いします！', '（受付の前で、もう筋肉痛になっている）', '（力こぶを作って見せる。何も出ない）', 'では、ストレッチから。……あ、伸ばすのも禁止でした'),
      c('宅配便', '住人', '配達員', 'お荷物です。ハンコか、サインか……モノマネをお願いします', '何の受け取り方や！', '（インターホンが鳴る）はーい、今出まーす', '（ドアの覗き穴から、こっちを覗き返す）', '（ハンコを探して、ポケットを全部叩く）', 'ありがとうございました。……今のモノマネ、誰ですか？'),
      c('料理教室', '生徒', '先生', '玉ねぎを切ります。涙が出たら……それが隠し味です', '入れるな！', '（エプロンを締めて）先生、今日もよろしくお願いします！', '（包丁を、両手で拝むように持って入ってくる）', '（エプロンのひもが結べず、その場でずっと回っている）', 'では、試食です。……しょっぱいのは、先生の涙です'),
    ],
  },
  // ―― 漫才 ――
  k_shabekuri: {
    word: [
      w('将来の夢は？', ['定年退職', '「ゴールが早すぎるやろ！」'], ['総理大臣になって、祝日を全部月曜にする', '「三連休作りたいだけやん！」'], ['社長。……の、運転手', '「送り迎えで終わるな！」']),
      w('なんか特技ある？', ['まばたきを我慢できる。最長4秒', '「誰でもできるわ！」'], ['3秒で寝られる。面接中でも', '「落ちる理由それや！」'], ['早食い。給食は、『いただきます』の前に終わってた', '「フライングや！」']),
      w('自分の性格を一言で言うと？', ['取扱説明書が分厚い', '「家電か！」'], ['人見知り。ただし初対面の人にだけ', '「それが人見知りや！」'], ['やさしい。虫も殺せへん。怖いから', '「ビビりなだけや！」']),
      w('芸人になろうと思ったきっかけは？', ['養成所のパンフレットの紙質が良かった', '「紙は厚いのに動機が薄い！」'], ['学校でいちばんおもろいって言われた。言うてたのはオカンだけ', '「学校関係ないやん！」'], ['モテたかった。入ってみたら、全員おんなじ動機やった', '「ライバルしかおらん！」']),
      w('ストレス解消法は？', ['知らない人の引っ越しを手伝う', '「タダの業者か！」'], ['カラオケで、店員さんが入ってきた瞬間だけ全力で歌う', '「見られたいんかい！」'], ['大声を出す。枕に顔をうずめて', '「近所に気ぃつこてるやん！」']),
    ],
    tsukkomi: [
      t('僕、高所恐怖症なんで、2階建てバスの1階にしか乗れないんですよ', '1階はただのバスや！', 0.5),
      t('趣味は貯金です。残高は今、7円です', '向いてへんで！', 0.66),
      t('料理得意なんですよ。特に、お湯を沸かすのが', 'それ料理ちゃう！', 0.46),
      t('人の名前を覚えるのは得意です。顔は全部忘れますけど', '会っても分からんやん！', 0.5),
    ],
  },
  k_intelli: {
    word: [
      w('得意な科目は？', ['道徳。点数は0点', '「人として赤点や！」'], ['給食。おかわりの交渉は学年1位', '「成績つけるな！」'], ['歴史。テストの答えは、全部『昔』って書いた', '「間違うてはないけども！」']),
      w('修学旅行の思い出は？', ['バスガイドさんと、今も文通してる', '「どんな仲やねん！」'], ['木刀買って、帰りの新幹線で没収された', '「お前が持ったら危ないねん！」'], ['夜、先生の見回りで全員寝たふり。ひとりだけ、ほんまに寝てた', '「健康的やな！」']),
      w('英語、しゃべれるん？', ['しゃべれる。聞き取ってもらえたことは、まだない', '「ほな独り言や！」'], ['ペラペラや。『ディス・イズ・ア・ペン』を、どの場面でも使う', '「ペン以外の話もせえ！」'], ['アイ・キャン・ノット・スピーク・イングリッシュ', '「それが言えたら十分や！」']),
    ],
    tsukkomi: [
      t('英語は得意ですよ。アイ・アム・ア・ペン', '人間であれ！', 0.45),
      t('歴史は得意です。年号は全部覚えてます。何が起きたかは、知りません', '数字だけ覚えるな！', 0.6),
      t('戦国時代の戦、どっちが勝ったか分かります？……強いほうです', 'そらそうやろ！', 0.64),
    ],
  },
  k_wordsen: {
    word: [
      w('初めて買ったCDは？', ['CD-R', '「何も入ってへん！」'], ['お経。初回限定盤', '「特典、何が付くねん！」'], ['買うてへん。店の前で、聴こえてくるのを覚えた', '「立ち聞きすな！」']),
      w('いちばん怖いものは？', ['自動ドアに無視されること', '「存在感の問題や！」'], ['まんじゅう。あと熱いお茶も怖い', '「寄席でやれ！」'], ['オカン。怒ると、敬語になる', '「いちばん怖いやつや！」']),
      w('自分を動物にたとえたら？', ['ナマケモノの、休日', '「もう何もしてへん！」'], ['ゴリラ。でもバナナより焼肉が好き', '「ほな人間や！」'], ['犬。呼ばれたら、すぐ行く', '「売れてへんだけや！」']),
      w('最近、泣いたことある？', ['ATMに『またのご利用を』って言われて', '「優しさに飢えすぎや！」'], ['玉ねぎ切ってて泣いて、そのまま3時間泣いた', '「途中から別の涙や！」'], ['タンスの角に、小指をぶつけて', '「それは誰でも泣く！」']),
    ],
    tsukkomi: [
      t('お会計は……思い出で、お願いします', '払えるか！', 0.72),
      t('うちの実家、太いんですよ。柱が', '建物の話すな！', 0.44),
      t('将来は、宇宙飛行士か……実家の酒屋です', '振れ幅えぐいな！', 0.7),
      t('うちのおじいちゃん、100歳なんですよ。……あ、62でした', '38年盛るな！', 0.62),
    ],
  },
  k_noritsukkomi: {
    // ベタの返しは、自分で乗って自分で落とす。ツッコミ担当のときも、いったん乗ってから落とす
    word: [
      w('恋人できたら、どこ行きたい？', ['恋人の実家。恋人抜きで', '「ご両親が気ぃ遣うわ！」'], ['水族館。で、魚の値段を全部当てる', '「市場の目で見るな！」'], ['遊園地。観覧車のてっぺんで、こう、手ぇつないで……って、相手おらんわ！', '「自分で言うな！」']),
      w('最近ハマってることある？', ['知らない人の結婚式の二次会', '「誰やねんお前！」'], ['駅の階段を1段とばしで上がる。下りも', '「下りはやめとけ！」'], ['サウナ。あれは整うで、ほんまに……って、行ったことないわ！', '「ないんかい！」']),
      w('自分へのご褒美は？', ['自分あての手紙。差出人も自分', '「郵便屋さんを巻き込むな！」'], ['コンビニの高いほうのプリン。3日に1回', '「ご褒美多すぎるやろ！」'], ['焼肉。特上カルビを、こう、1枚ずつ育てて……って、金ないわ！', '「知ってるわ！」']),
    ],
    tsukkomi: [
      t('うちの犬、賢いんですよ。お手、おかわり、確定申告', 'ほな来年、うちのも頼むわ……って、税理士か！', 0.42),
      t('僕、猫舌なんで、冷たいものも冷ましてから食べます', '分かるわ、アイスもフーフーして……って、もう常温や！', 0.55),
      t('僕、方向音痴なんで、ナビにも道を聞かれます', '次の角を右です……って、ナビが迷うな！', 0.5),
      t('初デートの待ち合わせ、相手のお母さんが来ました', 'お母さん、きれいな方で……って、代理出席すな！', 0.6),
    ],
  },
  k_hayakuchi: {
    word: [
      w('引っ越したんやろ？ 新しい家どう？', ['前の家が、ずっとついてくる', '「ホラーやないか！」'], ['駅5分、コンビニ1分、家賃3万、風呂なし、トイレなし、屋根あり', '「屋根で胸張るな！」'], ['壁が薄い。隣のくしゃみに『お大事に』って言うてまう', '「仲ええな！」']),
      w('地元って、何が有名なん？', ['何もないことで有名。逆に観光客が来る', '「何しに来てんねん！」'], ['たぬき。人口より多い', '「選挙したら負けるやないか！」'], ['有名人は、まだおらん。……せやから今、なろうとしてる', '「ええ話にすな！」']),
      w('宝くじで3億当たったらどうする？', ['銀行に預けて、毎日会いに行く', '「ペットか！」'], ['3億円分、宝くじを買う', '「振り出しに戻るな！」'], ['まずオカンに電話する。『3億当たった』『ええから野菜食べ』', '「聞いてへん！」']),
    ],
    tsukkomi: [
      t('昔はモテたんですよ。幼稚園で。先生に', 'それは仕事や！', 0.48),
      t('マラソン大会、1位でした。後ろから数えて', 'ビリや！', 0.4),
      t('僕、意志が強いんですよ。昨日ダイエットを始めて、今日きっぱりやめました', '一日坊主か！', 0.35),
    ],
  },
  k_jijiboke: {
    word: [
      w('最近、何でも値上がりしてるなあ', ['逆に下がったもんもある。バイトの時給', '「それは下げられたんや！」'], ['もやしだけは裏切らへん。もう親友や', '「野菜と友情を育むな！」'], ['上がってへんのは、給料と身長だけや', '「身長はもう諦めろ！」']),
      w('夏いうたら、年々暑うなってるなあ', ['せやから今のうちに、冬を冷凍しといた', '「どこに入れてん！」'], ['エアコンつけたら電気代で汗かいて、消したら暑さで汗かく', '「どっちにしろ汗だくか！」'], ['アイスの当たり棒で、もう1本。それで乗り切る', '「当たる前提で生きるな！」']),
      w('最近は何でもスマホで払えるらしいな', ['せやから、スマホの裏に小銭を貼ってる', '「現金やないか！」'], ['便利やで。『残高が足りません』って、大きい音で教えてくれる', '「恥かいとるやないか！」'], ['財布を忘れても大丈夫。スマホも忘れるから', '「何も大丈夫ちゃう！」']),
    ],
    tsukkomi: [
      t('キャッシュレスの時代なんで、財布は持ちません。お金も、持ってません', 'ただの一文無しや！', 0.6),
      t('働き方を見直しまして、うちのコンビも週休5日です', '働け！', 0.5),
      t('夏場は節電のために、エアコンは……隣の家のを使ってます', '人の家で涼むな！', 0.68),
    ],
  },
  // ―― コント ――
  k_konbini: {
    conte: [
      c('コンビニ', '客', '店員', 'お箸は何膳おつけしますか？……300膳でよろしいですか？', '何人で食うねん！', 'すいません、これ温めてもらえます？（弁当を差し出す）', '（無言で、弁当をレジに正座させる）', '（自動ドアの前で足踏みする）……開かへん', '温め終わりました。……お箸300膳のほうを'),
      c('カラオケ', '客', '店員', 'ご注文のウーロン茶です。……あと、僕から1曲', '歌うな！', '（マイクを持って）よし、1曲目いくかー', '（マイクに向かって、注文を叫ぶ）', '（マイクを叩いて）あー、あー。……入ってる？', '採点は98点でした。……僕の'),
      c('試着室', '客', '店員', 'サイズいかがでした？……あ、そっちは私の服です', '試着室に私物置くな！', '（カーテンを開けて）どうですか、これ', '（カーテンを開けたら、もう1枚カーテンがある）', '（カーテンから顔だけ出して）……大きいほう、あります？', 'お会計は、こちらです。……私の服のほうも'),
    ],
  },
  k_mensetsu: {
    conte: [
      c('面接', '面接官', '志望者', '長所は、時間を守ることです。……あ、今日は遅刻しました', '今証明できてへん！', 'では、お名前からどうぞ（書類をめくる）', '（志望者の椅子に、先に座っておく）', '（ノックの音）どうぞ。……どうぞ。……どうぞ、言うてるやろ', '以上です。あ、合否はこちらから連絡しますね'),
      c('会社', '部長', '新入社員', '会議資料できました。白紙ですけど、内容は頭に入ってます', '紙に書け！', '（腕時計を見て）おい、会議始まるぞ', '（デスクの上に、正座して待っている）', '（咳払いをして）えー、おはよう。……（誰も返さない）おはよう！', 'では、プレゼンを始めます。……頭の中で'),
      c('取調室', '刑事', '容疑者', '刑事さん、カツ丼まだですか？ 大盛りで', '自分で頼むな！', '（机を叩いて）そろそろ、話してもらおうか', '（デスクライトを、自分の顔に当てる）', '（ブラインドを指で下げて、外を見る）……まぶしっ', '刑事さん。……僕がやりました。カツ丼の注文'),
    ],
  },
  k_densha: {
    conte: [
      c('電車', '乗客', '車掌', '本日もご乗車ありがとうございます。この電車は……どこ行きでしたっけ', '車掌が聞くな！', '（つり革につかまって、揺れに合わせて体を傾ける）', '（網棚の上で、きれいに横になっている）', '（閉まりかけのドアに駆け込む。カバンだけ乗って、行ってしまう）', 'まもなく終点です。……どこかは、着いてからのお楽しみです'),
      c('タクシー', '客', '運転手', '近道しときますね。……知らない道ですけど', 'ほな遠回りや！', '（手を挙げて）すいません、駅まで！', '（タクシーの屋根に向かって、行き先を言う）', '（手を挙げる。素通りされる。もう一度挙げる）……見えてへん？', '着きました。……出発したところに'),
      c('遊園地', '客', '係員', '観覧車は1周15分です。途中で降りたい方は……次の1周でお願いします', '結局もう1周やないか！', '（チケットを渡して）観覧車、2人で！', '（観覧車の列に、ひとりで3回並び直す）', '（身長制限の看板の前で、背伸びをする）', 'お疲れさまでした。……2周目は、自費です'),
    ],
  },
  k_kanchigai: {
    conte: [
      c('結婚式', '新婦', '神父', 'では誓いのキスを。……いや、まずは握手から', '段階踏むな！', '（ベールを直して、一歩ずつ歩いてくる）', '（バージンロードを、ムーンウォークで歩いてくる）', '（ブーケを投げるふりを、3回する）', 'では、お二人は……まず、文通から始めてください'),
      c('引っ越し', '依頼主', '業者', 'お荷物、全部運び終わりました。前の家に', '戻してどうすんねん！', '（段ボールの山を見て）今日はよろしくお願いします！', '（段ボールに入ったまま、業者を出迎える）', '（段ボールを持ち上げて）……重っ。（そっと置く）お願いします', 'またのご利用を。……来週、こっちに運び直しに来ます'),
      c('合コン', '参加者', '幹事', 'じゃあ席替えしまーす。……僕と、店長が', '店長巻き込むな！', '（ウーロン茶を持って）えー、かんぱーい！', '（ひとりだけ、スーツに名札で座っている）', '（おしぼりで、顔をしっかり拭く）', 'それでは、今日のカップルを発表します。……僕と、店長です'),
    ],
  },
  k_kyousei: {
    conte: [
      c('お化け屋敷', '客', 'お化け', 'うらめしや〜。……あ、出口はあっちです', '親切か！', '（腕を組んで）ぜんぜん怖くないわー', '（入口で、お化けに入場料を払う）', '（入口で深呼吸して）よし。……（一歩下がる）お先どうぞ', 'またのお越しを。……次は、もっと怖がってくださいね'),
      c('動物園', '客', '飼育員', 'こちらキリンです。首が長いのは、ウソをつくたびに伸びたからです', 'それピノキオや！', '（檻をのぞいて）うわー、でっかいなあ', '（檻の中から、外をのぞいている）', '（柵にもたれて）お、こっち見た。……見てへんわ', 'ちなみに私の鼻が長いのも……同じ理由です'),
      c('選挙演説', '聴衆', '候補者', '当選したあかつきには、皆さんのことを……たまに思い出します', '毎日思え！', '（ビラを受け取って）おっ、演説始まるで', '（ひとりだけ、候補者の真横で拍手している）', '（通りすがりに握手されて、そのまま列に並ばされる）', '清き一票を。……できれば、二票'),
    ],
  },
  k_sekaikan: {
    conte: [
      c('旅館', '客', '仲居', 'こちら当館自慢の露天風呂です。……屋根は去年飛びました', '台風の被害や！', '（荷物を置いて）いやあ、いい部屋ですねえ', '（浴衣を、上下逆さまに着て入ってくる）', '（窓を開けて）わあ、いい景色！ ……壁や', 'お布団は、去年飛ばなかったほうをご用意しました'),
      c('寿司屋', '客', '大将', 'へい、大トロお待ち！ 握ったのは機械です', '大将の意味ないやろ！', '（のれんをくぐって）大将、おまかせで！', '（のれんを、1枚ずつめくって数えながら入る）', '（カウンターに座って）大将、とりあえず……お茶', 'お会計です。……機械のほうにお願いします'),
      c('占いの館', '客', '占い師', '来年、運命の人に出会います。……たぶん、私です', '営業すな！', '（そっとカーテンを開けて）あの……占ってもらえますか', '（水晶玉を、自分で持ってくる）', '（座るなり、両手をひらいて出す）手相で！', '以上で鑑定は終わりです。……連絡先は、こちらに'),
    ],
  },
}

const all = Object.values(CARD_SCENES)
// すべての見せ場（点検と試験用）
export const WORD_SCENES: WordScene[] = all.flatMap((s) => s.word ?? [])
export const TSUKKOMI_SCENES: TsukkomiScene[] = all.flatMap((s) => s.tsukkomi ?? [])
export const CONTE_SCENES: ConteScene[] = all.flatMap((s) => s.conte ?? [])

// 担当で見せ場の種類が決まる。タイプの仕組みが入るまでの仮
export function showcaseKind(state: GameState): ShowcaseKind {
  if (state.player.style === 'conte') return 'conte'
  return state.player.role === 'boke' ? 'word' : 'tsukkomi'
}

// その札の、担当と芸風に合う見せ場の山
export function scenePool(cardId: string, kind: ShowcaseKind, style: Style): Scene[] {
  const sc = CARD_SCENES[cardId]
  if (!sc) return []
  return (style === 'conte' || kind === 'conte' ? sc.conte : kind === 'word' ? sc.word : sc.tsukkomi) ?? []
}

export function showcaseCount(kind: StageKind): number {
  return STAGES[kind].big ? 2 : 1
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return h
}

// 岸辺が相方のときの読み替え。岸辺は舞台の上でも標準語で、丁寧語のまま怒る（「最後の通し」の岸辺と同じ人にする）
// 左が元の文（関西弁）、右が岸辺の文。フリは、ここに無いものは元の文のままで通る。返しは全部ここにある（showcase.test.ts で確かめる）
export const KISHIBE_FURI: Record<string, string> = {
  'コンビニのバイトで、何が大変やった？': 'コンビニのバイトで、何が大変でしたか？',
  '休みの日は何してるん？': '休みの日は、何をしているんですか？',
  'ご両親はどんな人？': 'ご両親は、どんな方ですか？',
  '朝ごはん何食べた？': '朝ごはんは、何を食べました？',
  '最近、何か買った？': '最近、何か買いました？',
  'なんで今日、遅刻したん？': 'どうして今日、遅刻したんですか？',
  'ネタ、ちゃんと覚えてきた？': 'ネタ、ちゃんと覚えてきました？',
  '貸した千円、いつ返してくれるん？': '貸した千円、いつ返してくれるんですか？',
  'じゃんけんのルール、説明してみて': 'じゃんけんのルール、説明してみてください',
  '鬼ごっこって、どんな遊びやったっけ': '鬼ごっこって、どんな遊びでしたっけ',
  '漫才のルール、お客さんに説明したって': '漫才のルール、お客さんに説明してあげてください',
  'なんか特技ある？': '何か特技はありますか？',
  '英語、しゃべれるん？': '英語、しゃべれるんですか？',
  '最近、泣いたことある？': '最近、泣いたことはありますか？',
  '恋人できたら、どこ行きたい？': '恋人ができたら、どこへ行きたいですか？',
  '最近ハマってることある？': '最近、ハマっていることはありますか？',
  '引っ越したんやろ？ 新しい家どう？': '引っ越したんですよね。新しい家はどうですか？',
  '地元って、何が有名なん？': '地元って、何が有名なんですか？',
  '宝くじで3億当たったらどうする？': '宝くじで3億当たったら、どうします？',
  '最近、何でも値上がりしてるなあ': '最近、何でも値上がりしていますね',
  '夏いうたら、年々暑うなってるなあ': '夏は、年々暑くなりますね',
  '最近は何でもスマホで払えるらしいな': '最近は、何でもスマホで払えるそうですね',
}
export const KISHIBE_REACT: Record<string, string> = {
  'お前が聞く側や！': '聞くのは、あなたです！',
  'どんだけ卵あんねん！': '卵、いくつあるんですか！',
  '見たら分かるやろ！': '見れば分かります！',
  '今日や！ 今日がそれや！': '今日です！ 今日がそれです！',
  '休めてへんやないか！': '休めていません！',
  '1日が睡眠で終わっとる！': '1日が睡眠で終わっています！',
  '誰やねん、その人！': '誰ですか、その人！',
  '全国のオカンそうや！': '全国のお母さんがそうです！',
  '手ぇ見ろ！': '手を見てください！',
  '時間帯を食うな！': '時間帯は食べられません！',
  '何日目やねん！': '何日目ですか！',
  'ぶつかる前提で走るな！': 'ぶつかる前提で走らないでください！',
  '貼ってあるほうを食え！': '貼ってあるほうを食べてください！',
  'お湯入れただけや！': 'お湯を入れただけです！',
  'ええ子か！': 'いい子ですか！',
  'どうやって買うねん！': 'どうやって買うんですか！',
  '干す前に1回ぶら下がれ！': '干す前に、1回ぶら下がってください！',
  'ええ子か！ ……オカン好きやな！': 'いい子ですか！ ……お母さん、お好きですね！',
  'どこに作る気や！': 'どこに作る気ですか！',
  '火曜が月曜になるだけや！': '火曜が月曜になるだけです！',
  'ええ子か！ ……頼むからボケてくれ！': 'いい子ですか！ ……お願いですから、ボケてください！',
  '時間のせいにすな！': '時間のせいにしないでください！',
  '家を出るのが遅いねん！': '家を出るのが遅いんです！',
  '待つな、起きろ！': '待たないで、起きてください！',
  'ほな代われ！': 'では、代わってください！',
  'いちばん要るとこや！': 'いちばん要るところです！',
  '中身を覚えろ！': '中身を覚えてください！',
  '居心地ええんか！': '居心地がいいんですか！',
  '一生来月やないか！': '一生、来月じゃないですか！',
  '3分千円て、プロより高いわ！': '3分で千円は、プロより高いです！',
  '紙や！ 昔から紙や！': '紙です！ 昔から紙です！',
  'それはお前の性格や！': 'それは、あなたの性格です！',
  '勝負がつかんわ！': '勝負がつきません！',
  '鬼がかわいそうや！': '鬼がかわいそうです！',
  'さみしい終わり方すな！': 'さみしい終わり方、しないでください！',
  '遊べや！': '遊んでください！',
  'こっち見て言うな！': 'こっちを見て言わないでください！',
  'うれしがるな！': '喜ばないでください！',
  '間が大事やねん！': 'その間が、大事なんです！',
  'ゴールが早すぎるやろ！': 'ゴールが早すぎます！',
  '三連休作りたいだけやん！': '三連休が欲しいだけでしょう！',
  '送り迎えで終わるな！': '送り迎えで終わらないでください！',
  '誰でもできるわ！': '誰でもできます！',
  '落ちる理由それや！': '落ちる理由は、それです！',
  'フライングや！': 'フライングです！',
  '家電か！': '家電ですか！',
  'それが人見知りや！': 'それが人見知りです！',
  'ビビりなだけや！': '怖がりなだけです！',
  '紙は厚いのに動機が薄い！': '紙は厚いのに、動機が薄いです！',
  '学校関係ないやん！': '学校、関係ありません！',
  'ライバルしかおらん！': 'ライバルしかいません！',
  'タダの業者か！': 'タダの業者ですか！',
  '見られたいんかい！': '見られたいんですか！',
  '近所に気ぃつこてるやん！': 'ご近所に気をつかっているじゃないですか！',
  '人として赤点や！': '人として赤点です！',
  '成績つけるな！': '成績をつけないでください！',
  '間違うてはないけども！': '間違ってはいませんけど！',
  'どんな仲やねん！': 'どういう仲ですか！',
  'お前が持ったら危ないねん！': 'あなたが持つと危ないんです！',
  '健康的やな！': '健康的ですね！',
  'ほな独り言や！': 'それは独り言です！',
  'ペン以外の話もせえ！': 'ペン以外の話もしてください！',
  'それが言えたら十分や！': 'それが言えれば十分です！',
  '何も入ってへん！': '何も入っていません！',
  '特典、何が付くねん！': '特典、何が付くんですか！',
  '立ち聞きすな！': '立ち聞きしないでください！',
  '存在感の問題や！': '存在感の問題です！',
  '寄席でやれ！': '寄席でやってください！',
  'いちばん怖いやつや！': 'いちばん怖いやつです！',
  'もう何もしてへん！': 'もう何もしていません！',
  'ほな人間や！': 'それは人間です！',
  '売れてへんだけや！': '売れていないだけです！',
  '優しさに飢えすぎや！': '優しさに飢えすぎです！',
  '途中から別の涙や！': '途中から別の涙です！',
  'それは誰でも泣く！': 'それは誰でも泣きます！',
  'ご両親が気ぃ遣うわ！': 'ご両親が気をつかいます！',
  '市場の目で見るな！': '市場の目で見ないでください！',
  '自分で言うな！': '自分で言わないでください！',
  '誰やねんお前！': 'あなた、誰なんですか！',
  '下りはやめとけ！': '下りはやめてください！',
  'ないんかい！': 'ないんですか！',
  '郵便屋さんを巻き込むな！': '郵便屋さんを巻き込まないでください！',
  'ご褒美多すぎるやろ！': 'ご褒美が多すぎます！',
  '知ってるわ！': '知っています！',
  'ホラーやないか！': 'ホラーじゃないですか！',
  '屋根で胸張るな！': '屋根で胸を張らないでください！',
  '仲ええな！': '仲がいいですね！',
  '何しに来てんねん！': '何をしに来ているんですか！',
  '選挙したら負けるやないか！': '選挙をしたら負けます！',
  'ええ話にすな！': 'いい話にしないでください！',
  'ペットか！': 'ペットですか！',
  '振り出しに戻るな！': '振り出しに戻らないでください！',
  '聞いてへん！': '聞いていません！',
  'それは下げられたんや！': 'それは、下げられたんです！',
  '野菜と友情を育むな！': '野菜と友情を育まないでください！',
  '身長はもう諦めろ！': '身長は、もう諦めてください！',
  'どこに入れてん！': 'どこに入れたんですか！',
  'どっちにしろ汗だくか！': 'どちらにしても汗だくですか！',
  '当たる前提で生きるな！': '当たる前提で生きないでください！',
  '現金やないか！': '現金じゃないですか！',
  '恥かいとるやないか！': '恥をかいているじゃないですか！',
  '何も大丈夫ちゃう！': '何も大丈夫じゃありません！',
}

// 相方ごとの口調に合わせる（3択のフリと返しは相方のセリフ）
// 岸辺：標準語に読み替える。相方のセリフの「僕」も「わたし」にする（自分のセリフには一人称を置いていない）
// 早瀬：読点なしでしゃべる（core.ts の kk と同じ扱い）
function inVoice(sc: Scene, partner?: string): Scene {
  if (partner === '岸辺') {
    const v = JSON.parse(JSON.stringify(sc).split('僕').join('わたし')) as Scene
    if (v.kind !== 'word') return v
    return { ...v, furi: KISHIBE_FURI[v.furi] ?? v.furi, options: v.options.map((o) => ({ ...o, react: `「${KISHIBE_REACT[o.react.slice(1, -1)] ?? o.react.slice(1, -1)}」` })) }
  }
  if (partner === '早瀬' && sc.kind === 'word') return { ...sc, furi: sc.furi.replace(/、/g, ''), options: sc.options.map((o) => ({ ...o, react: o.react.replace(/、/g, '') })) }
  return sc
}

// 見せ場は、その日ネタ帳に組んだ展開の札（題材）から出る。
// 同じ札をかけるたびに、その札の見せ場を順に出す（一周するまで同じ見せ場は出ない）。出だしは主人公ごとに変える
export function pickScenes(state: GameState, kind: StageKind): Scene[] {
  const card = topicCard(state)
  const pool = scenePool(card.id, showcaseKind(state), state.player.style)
  const len = pool.length
  // 天丼の札だけは、出だしを固定して上から順に出す（1回目「オカンのカレー」→2回目→3回目。くり返しが、かけた回数どおりに積み上がる）
  const base = card.id === 'k_tendon' ? 0 : hash(`${state.player.name}/${state.player.background}`) % len
  const start = base + (state.netaShown?.[card.id] ?? 0)
  const picked = Array.from({ length: showcaseCount(kind) }, (_, i) => pool[(start + i) % len])
  return picked.map((sc) => inVoice(sc, state.partner?.name))
}

// 本番前の画面に出す、見せ場のお題（この札だと、こういうお題になる）
export function scenePreview(state: GameState, kind: StageKind): string {
  const sc = pickScenes(state, kind)[0]
  if (!sc) return ''
  if (sc.kind === 'conte') return `${sc.conte.place}のコント（自分＝${sc.conte.me}／相方＝${sc.conte.you}）`
  if (sc.kind === 'word') return `相方のフリ「${sc.furi}」に、ボケで返す`
  // ボケの出だしだけを見せる（落ちは言わない）。最初の句点か「……」まで。長ければ、読点で切る
  let head = sc.boke.split(/。|……/)[0]
  if (head.length > 14) {
    const cut = head.slice(0, 14)
    const i = cut.lastIndexOf('、')
    head = i >= 6 ? cut.slice(0, i) : cut
  }
  return `相方のボケ「${head}……」に、間を合わせてツッコむ`
}

// 選択肢の並びは毎回変える。位置で覚えられないように
export function shuffledOptions<T>(scene: { options: T[] }, seed: number): T[] {
  const order = [0, 1, 2]
  let x = (seed * 2654435761) >>> 0
  for (let i = order.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) >>> 0
    const j = x % (i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order.map((i) => scene.options[i])
}

// 自分の芸風。発想が表現より先に立つ人・学生お笑いの人はシュール、表現が発想より先に立つ人はベタ、つり合っていれば王道
// （札の型は別の軸。芸風は主人公の地のほう）
export function playerLean(state: GameState): Lean {
  if (state.skills.includes('gakusei') || state.skills.includes('kurouto')) return 'shuru'
  const d = state.stats.idea - state.stats.expr
  return d >= 10 ? 'shuru' : d <= -10 ? 'beta' : 'oudou'
}

// 客に合わせたボケでドッを出すのに要る対応力（芸風も札の型も客と違う日の、もうひとつの道）。舞台が大きいほど高い
// 授業・寄席・合宿30、賞レース・三校40、東西・門出予選48、門出決勝52（ふつうに遊んだ年の対応力で、山場に届くくらい）
export function adlibLine(kind: StageKind): number {
  if (kind === 'grad_final') return 52
  if (STAGES[kind].big) return 48
  if (STAGES[kind].audience === 'judge' || kind === 'sankou') return 40
  return 30
}

// 3択の返しの点。客の好みと同じ型＝2、自分の芸風と同じ＝1、今日の展開の札の型と同じ＝1。
// 客に合わせた返しは、対応力が線を越えていれば＋1。飽きられている題材は−1
export function wordPoints(state: GameState, kind: StageKind, flavor: Lean): number {
  const crowd = flavor === crowdKata(kind)
  let p = (crowd ? 2 : 0) + (flavor === playerLean(state) ? 1 : 0) + (flavor === netaCard(state, 'tenkai')?.kata ? 1 : 0)
  if (crowd && state.stats.adlib >= adlibLine(kind)) p++
  if (isBored(state, kind)) p--
  return p
}

// 3点以上でドッ、1〜2点でクスッ、0点以下でシーン。
// 客に合う返しは、芸風・札の型・対応力のどれかが後押しして、はじめてドッになる
export function gradeWord(state: GameState, kind: StageKind, flavor: Lean): ShowcaseGrade {
  const p = wordPoints(state, kind, flavor)
  return p >= 3 ? 'great' : p >= 1 ? 'good' : 'miss'
}

// 3択（漫才のボケ、コントの入り）で、この舞台はドッが出せるか。balance.ts も同じ上限で数える
export function canGreatWord(state: GameState, kind: StageKind): boolean {
  return wordPoints(state, kind, crowdKata(kind)) >= 3
}

// 3択の結果に添えるひとこと。なぜドッに届かなかったか、次に何を変えればいいか
export function wordLabel(state: GameState, kind: StageKind, flavor: Lean, grade: ShowcaseGrade): string {
  if (grade === 'great') return '会心のボケ'
  const crowd = flavor === crowdKata(kind)
  if (isBored(state, kind)) return crowd ? '客は、もうこの題材を知っている' : '飽きた客に、遠いボケ'
  if (grade === 'good') return crowd ? '客には合った。あとは、札の型か、自分の芸風が同じなら' : flavor === playerLean(state) ? '自分らしい。客には少し遠かった' : '札の型どおり。客には少し遠かった'
  return `今日の客は${KATA_LABEL[crowdKata(kind)]}好み。遠すぎた`
}

// 芸風がそちらに寄っている理由（いちばん効いているものを1つ）
export function leanReason(state: GameState): string {
  const lean = playerLean(state)
  if (lean === 'oudou') return '発想力と表現力がつり合っている'
  if (lean === 'beta') return '表現力が発想力より10以上高い'
  if (state.skills.includes('gakusei')) return '学生お笑い臭'
  if (state.skills.includes('kurouto')) return '玄人殺し'
  return '発想力が表現力より10以上高い'
}

// 見せ場の「芸風」の行に添える短い説明。今日の客と合っているか、合っていないならドッへの道筋
export function leanNote(state: GameState, kind: StageKind): string {
  const taste = crowdKata(kind)
  if (playerLean(state) === taste) return '今日の客と合う'
  if (netaCard(state, 'tenkai')?.kata === taste && !isBored(state, kind)) return '客とは違うが、札の型が客に合う'
  const line = adlibLine(kind)
  const now = Math.floor(state.stats.adlib)
  // 「芸風」の行に1行で収まる長さにする（375px 幅で全角20字ほど）
  return now >= line ? `対応力${line}以上：客に合わせてもドッ` : `客と違う。対応力${line}でドッ／今${now}`
}

// 本番前のネタ帳に出す、見せ場の見通し。3択（漫才のボケ、コントの入り）は見せ場の画面の「芸風」の行と同じ文、
// 間で押す見せ場は、最初の見せ場の帯が札で広がる（飽きで狭まる）ときだけ
export function showcaseOutlook(state: GameState, kind: StageKind): string | null {
  if (showcaseKind(state) === 'tsukkomi') {
    const note = edgeNote(showcaseEdge(state, kind, 0, showcaseCount(kind)))
    return note ? `最初の見せ場は、${note}` : null
  }
  if (isBored(state, kind)) return `題材が飽きられている。${canGreatWord(state, kind) ? 'それでもドッは狙える' : 'ドッは出にくい'}`
  return `芸風${LEAN_LABEL[playerLean(state)]}（${leanNote(state, kind)}）`
}

// ツッコミの「間」のゲージ（0〜1）。狭いドッ帯の両側に、広めのクスッ帯がある
// 表現力とワード力で帯が広がる。大きい舞台ほど帯は狭く、針は速く、度胸が低いと針がブレる
export interface TsukkomiZones {
  great: { from: number; to: number }
  good: { from: number; to: number }
}

export function stagePressure(kind: StageKind): number {
  if (kind === 'grad_final') return 2
  if (STAGES[kind].big) return 1.5
  if (STAGES[kind].audience === 'judge') return 1
  return 0
}

// edge：札の効き（ツカミ・オチが客に合う、十八番で広がり、飽きで狭まる。neta.ts の bandEdge）
export function tsukkomiZones(state: GameState, scene: TsukkomiScene, kind: StageKind, edge = 1): TsukkomiZones {
  const skill = (state.stats.expr + state.stats.word) / 2
  const shrink = (1 - stagePressure(kind) * 0.15) * edge
  // 序盤（能力15）でも約95ミリ秒は取れるようにしてある（スマホの反応遅れで運だけにならないように）。上限は同じ
  const great = Math.min(0.11, 0.05 + skill * 0.0009) * shrink
  const good = Math.min(0.3, 0.14 + skill * 0.0022) * shrink
  const c = scene.center
  return {
    great: { from: c - great / 2, to: c + great / 2 },
    good: { from: c - good / 2, to: c + good / 2 },
  }
}

// 針が端まで行く時間（ミリ秒）
export function maDuration(kind: StageKind): number {
  return 1500 - stagePressure(kind) * 200
}

// 針のブレ幅。大きい舞台で度胸が低いほど大きい
export function needleShake(state: GameState, kind: StageKind): number {
  return stagePressure(kind) * Math.max(0, 80 - state.stats.guts) * 0.00036
}

// 発想力が高く、その見せ場に効く札（最初の見せ場はツカミ、最後の見せ場はオチ）が客に合っている日は、一番いいボケが「ピンとくる」。
// 常には光らない（3択が「光った札を押すだけ」にならないように）。要る発想力は、授業・寄席・合宿45、賞レース・三校55、東西・門出70
export function hintLine(kind: StageKind): number {
  if (STAGES[kind].big) return 70
  if (STAGES[kind].audience === 'judge' || kind === 'sankou') return 55
  return 45
}
export function wordHint(state: GameState, kind: StageKind, edge?: Edge, conteOpen = false): boolean {
  if (state.stats.idea < hintLine(kind) || !edge || edge.bored) return false
  // 手がかりが出るのは稽古の場（授業・寄席・合宿）だけ。外の本番は自分で読む
  if (kind !== 'netamise' && kind !== 'live' && kind !== 'gasshuku') return false
  // コントの入りはツカミの持ち場（オチは暗転に効く）
  return edge.tsukami || (!conteOpen && edge.ochi)
}

export function gradeTsukkomi(state: GameState, scene: TsukkomiScene, kind: StageKind, at: number | null, edge = 1): { grade: ShowcaseGrade; label: string } {
  if (at === null) return { grade: 'miss', label: 'ツッコミ忘れ' }
  const z = tsukkomiZones(state, scene, kind, edge)
  if (at >= z.great.from && at <= z.great.to) return { grade: 'great', label: 'ドンピシャ' }
  if (at < z.great.from) return at >= z.good.from ? { grade: 'good', label: '少し食い気味' } : { grade: 'miss', label: '食い気味' }
  return at <= z.good.to ? { grade: 'good', label: '少し間延び' } : { grade: 'miss', label: '間延び' }
}

// コントの「役を演じ切る」。ゲージの帯（役の濃さ）の中に針を保つ。押している間は濃く、離すと薄くなる
// 帯は表現力で広がり、大舞台ほど狭く、度胸が低いほど針が勝手に揺れる
export function roleBand(state: GameState, kind: StageKind, edge = 1): { from: number; to: number } {
  const half = Math.min(0.17, 0.1 + state.stats.expr * 0.0012) * (1 - stagePressure(kind) * 0.12) * edge
  return { from: 0.55 - half, to: 0.55 + half }
}

export function roleDrift(state: GameState, kind: StageKind): number {
  return 0.04 + stagePressure(kind) * 0.05 + Math.max(0, 80 - state.stats.guts) * 0.0012
}

// 帯の中にいた割合と、外れたときにどちらへ外れていたか
export function gradeRole(inside: number, low: number, high: number): { grade: ShowcaseGrade; label: string } {
  if (inside >= 0.7) return { grade: 'great', label: '最後まで役のまま' }
  const why = low >= high ? '素が出た' : 'やりすぎた'
  return inside >= 0.4 ? { grade: 'good', label: `少し${why}` } : { grade: 'miss', label: why }
}

// コントの「暗転前のオチ」。最後のセリフの余韻を見て、暗転のきっかけを出す
export function gradeBlackout(state: GameState, kind: StageKind, at: number | null, edge = 1): { grade: ShowcaseGrade; label: string } {
  const r = gradeTsukkomi(state, { kind: 'tsukkomi', boke: '', tsukkomi: '', center: 0.5 }, kind, at, edge)
  const label: Record<string, string> = {
    ツッコミ忘れ: '暗転しそびれた',
    ドンピシャ: 'ドンピシャの暗転',
    少し食い気味: '暗転が少し早い',
    食い気味: '余韻を切った',
    少し間延び: '暗転が少し遅い',
    間延び: '暗転が遅れた',
  }
  return { grade: r.grade, label: label[r.label] ?? r.label }
}

const BEAT_POINT: Record<ShowcaseGrade, number> = { great: 2, good: 1, miss: 0 }
// 3つの山の出来をまとめて、見せ場1つ分の出来にする
export function gradeConte(beats: ShowcaseGrade[]): ShowcaseGrade {
  const p = beats.reduce((n, g) => n + BEAT_POINT[g], 0)
  return p >= 5 ? 'great' : p >= 3 ? 'good' : 'miss'
}

// 見せ場で実際に何をしたか。結果文で引用するため、舞台ごとに一時的に覚えておく
// said はボケで返した言葉（時間切れなら無し）、label はツッコミの間の判定
export interface ShowcasePick {
  grade: ShowcaseGrade
  said?: string
  label?: string
  // コントの3つの山（入り・役・オチ）の出来
  beats?: ShowcaseGrade[]
}

let memo: { key: string; picks: ShowcasePick[] } | null = null
const memoKey = (state: GameState, kind: StageKind) => `${state.player.name}/${state.turn}/${state.stageHistory.length}/${kind}`

export function rememberPicks(state: GameState, kind: StageKind, picks: ShowcasePick[]): void {
  memo = { key: memoKey(state, kind), picks }
}

function recallPicks(state: GameState, kind: StageKind, grades: ShowcaseGrade[]): (ShowcasePick | null)[] {
  const ok = memo && memo.key === memoKey(state, kind) && memo.picks.length === grades.length && memo.picks.every((p, i) => p.grade === grades[i])
  const picks = ok ? memo!.picks : null
  memo = null
  return grades.map((_, i) => picks?.[i] ?? null)
}

// 見せ場の出来を、結果文の1行にする。何を言って、客席がどうなったか
// cold：外したあとの一文。舞台全体がウケたときは「戻らなかった」と書かない（結果の見出しと食い違うため）
function sceneLine(state: GameState, kind: StageKind, scene: Scene, grade: ShowcaseGrade, pick: ShowcasePick | null, level?: number): string {
  const head = scene.conte ? `見せ場（${scene.conte.place}のコント）：` : '見せ場：'
  const cold = level !== undefined && level >= 2 ? 'そこで一度、客席の空気が止まった。' : 'そこから空気が戻らなかった。'
  // 舞台全体が「まばら」以下の回は、「客席が揺れた」と言い切らない（結果の見出しと食い違うため）
  const shook = level !== undefined && level <= 1 ? 'あの一言のところだけ、客席が揺れた。' : 'あの一言で客席が揺れた。'
  if (scene.kind === 'conte') return conteLine(scene, grade, pick, head, cold)
  if (scene.kind === 'word') {
    // 覚えていなければ、評価から言った言葉を推し量る
    const said = pick ? pick.said : scene.options.filter((o) => gradeWord(state, kind, o.flavor) === grade).length === 1 ? scene.options.find((o) => gradeWord(state, kind, o.flavor) === grade)!.text : undefined
    if (grade === 'great') return `${head}「${scene.furi}」に「${said ?? '会心の一言'}」。${shook}`
    if (grade === 'good') return said ? `${head}「${said}」でクスッとは来た。あと一押しが足りなかった。` : `${head}返しはクスッと来た。あと一押しが足りなかった。`
    if (pick && !pick.said) return `${head}「${scene.furi}」に返しが出てこない。間が空いて、客席が冷えた。`
    return said ? `${head}「${said}」と返したら、客席が「……うん」となった。${cold}` : `${head}「${scene.furi}」への返しが外れた。${cold}`
  }
  const tk = `「${scene.tsukkomi}」`
  const label = pick?.label ?? ''
  const partner = state.partner?.name ?? '相方'
  if (grade === 'great') return `${head}${tk}がドンピシャで入った。${shook}`
  if (grade === 'good') {
    if (label.includes('食い気味')) return `${head}${tk}が少し食い気味。笑いは来たが、半分くらいだった。`
    if (label.includes('間延び')) return `${head}${tk}が少し遅れた。クスッとは来たが、もったいない。`
    return `${head}${tk}は入ったが、ドンピシャではなかった。`
  }
  if (label === 'ツッコミ忘れ') return `${head}ツッコミそびれて、${partner}のボケが宙に浮いたまま終わった。`
  if (label === '食い気味') return `${head}食い気味にツッコんで、ボケが客に届く前に潰してしまった。`
  if (label === '間延び') return `${head}${tk}が遅れて、笑いが死んだ。`
  return `${head}${tk}の間が合わず、笑いが起きなかった。`
}

const BEAT_MISS = ['入りで設定が伝わらず、前半はお客さんが置いてけぼりだった。', '途中で役が揺れて、コントの世界が少し崩れた。', 'オチのあとの暗転がずれて、笑いが流れた。']
function conteLine(scene: ConteScene, grade: ShowcaseGrade, pick: ShowcasePick | null, head: string, cold: string): string {
  if (grade === 'great') return `${head}入りで${scene.conte.place}の空気を作り、「${scene.uke}」まで役を崩さず、オチで暗転がバチッと決まった。`
  const beats = pick?.beats
  const worst = beats ? beats.indexOf(beats.includes('miss') ? 'miss' : 'good') : -1
  // 入りがクスッ（伝わったが、引きは弱い）のときは「伝わらず」と書かない
  const why = worst === 0 && beats && beats[0] === 'good' ? '設定は伝わった。けど、前のめりにさせる一手がなかった。' : worst >= 0 ? BEAT_MISS[worst] : ''
  if (grade === 'good') return `${head}クスッとは来た。${why || 'ただ、コントの世界に客を連れていき切れなかった。'}`
  return `${head}${why || 'コントの世界に、客がついてこなかった。'}${cold}`
}

// 舞台の結果文に入れる、見せ場の行。どの見せ場を遊んだかは pickScenes と同じ決め方で戻す
// level は舞台全体の笑いの段階（0〜3）。外した見せ場の書き方を、結果に合わせる
export function showcaseLines(state: GameState, kind: StageKind, grades: ShowcaseGrade[], level?: number): string[] {
  if (!grades.length) return []
  const scenes = pickScenes(state, kind)
  const picks = recallPicks(state, kind, grades)
  return grades.map((g, i) => (scenes[i] ? sceneLine(state, kind, scenes[i], g, picks[i], level) : ''))
    .filter(Boolean)
}

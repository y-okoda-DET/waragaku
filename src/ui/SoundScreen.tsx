import { useState } from 'react'
import { Modal } from './parts'
import { se, setSound, useSound } from './sound'
import OFL_TSUKUHOU from '../assets/fonts/OFL-TsukuhouShogoMin.txt?raw'

// 作り方と書体の表記。制作者名と版は、決まったらここに入れる（空のあいだは欄を出さない）
const AUTHOR = ''
const VERSION = '1.0.0'
const MADE: { what: string; how: string }[] = [
  { what: '絵', how: '画像生成AI（ChatGPT）で作り、制作者が選んで加工' },
  { what: '文章とプログラム', how: 'AI（Claude）と制作者の共同作業' },
]
const FONTS: { name: string; url: string }[] = [
  { name: 'M PLUS Rounded 1c', url: 'https://fonts.google.com/specimen/M+PLUS+Rounded+1c' },
  { name: 'Dela Gothic One', url: 'https://fonts.google.com/specimen/Dela+Gothic+One' },
  { name: '築豊初号明朝OFL', url: './licenses/OFL-TsukuhouShogoMin.txt' },
]

// 遊び方。タイトル画面から開く1枚
export function HowTo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="link" onClick={() => setOpen(true)}>
        遊び方
      </button>
      {open && (
        <Modal title="遊び方" onNext={() => setOpen(false)} nextLabel="閉じる">
          <p className="howto-lead">1年で、どこまで行けるか。</p>
          <ul className="howto">
            <li>毎週、昼と夜の予定を1つずつ選びます。ネタ作りで新しい札（ネタの種）が手に入り、ネタ合わせで完成度が上がります。</li>
            <li>家賃と食費は毎週かかります。足りなくなる前にバイトを入れます。</li>
            <li>休みすぎると出席不足になります。体調が悪いまま舞台に立つと、噛みます。</li>
            <li>月に一度のネタ見せや寄席では、舞台の上で「見せ場」が来ます。客席の好みを読んで、いちばんウケる一手を選びます。</li>
            <li>ネタ帳を開くと、ツカミ・展開・オチの札を入れ替えられます。札には型（王道・シュール・ベタ）があり、その日の客の好みに合う札に◎が付きます。見せ場のお題は「展開」の札から出て、同じ札は舞台にかけるほど練れます。</li>
            <li>先輩は、仲が良いだけでは仕事に呼んでくれません。ウケたところを見せると「認め」が上がります。</li>
            <li>特殊能力の「★極み」は、めったに身につかない強い能力です。</li>
            <li>記録はこの端末のブラウザに残ります。途中でやめても、続きから遊べます。</li>
          </ul>
        </Modal>
      )}
    </>
  )
}

// 音の設定とクレジット。タイトル画面から開く
const CREDITS: { what: string; who: string; url: string }[] = [
  { what: 'タイトルの曲', who: '魔王魂', url: 'https://maou.audio/' },
  { what: '「明日のお天気」 Azell', who: 'ポケットサウンド', url: 'https://pocket-se.info/' },
  { what: '「Somehow」', who: 'Mr Kimy', url: 'https://dova-s.jp/' },
  { what: 'そのほかの曲', who: 'DOVA-SYNDROME', url: 'https://dova-s.jp/' },
  { what: '効果音', who: '効果音ラボ', url: 'https://soundeffect-lab.info/' },
]

export function SoundScreen({ onBack }: { onBack: () => void }) {
  const s = useSound()
  return (
    <div className="screen sound-screen">
      <div className="row-between">
        <h1>音とクレジット</h1>
        <button className="link" onClick={onBack}>
          戻る
        </button>
      </div>
      <section className="card">
        <div className="row-between">
          <h2>音</h2>
          <button className={s.on ? 'primary' : ''} onClick={() => setSound({ on: !s.on })}>
            {s.on ? '音あり' : '音なし'}
          </button>
        </div>
        <label className="vol">
          <span>BGM</span>
          <input type="range" min={0} max={100} value={Math.round(s.bgm * 100)} disabled={!s.on} onChange={(e) => setSound({ bgm: Number(e.target.value) / 100 })} />
        </label>
        <label className="vol">
          <span>効果音</span>
          <input type="range" min={0} max={100} value={Math.round(s.se * 100)} disabled={!s.on} onChange={(e) => setSound({ se: Number(e.target.value) / 100 })} onPointerUp={() => se('laugh_small')} />
        </label>
        <p className="small">スマホのマナーモード中は音が出ないことがあります。</p>
      </section>
      <section className="card">
        <h2>実況・配信について</h2>
        <p className="small">
          実況・配信・動画への投稿は、届け出なしで自由にどうぞ。収益化もかまいません。タイトルか説明欄に「ワラガク！」と、遊べる場所のURLを書いてもらえるとうれしいです。
        </p>
        <p className="small">相方との山場（2月の「門出の袖」）から先は、サムネイルや題名で結末が分からないようにしてもらえると助かります。</p>
      </section>
      <section className="card">
        <h2>クレジット</h2>
        <dl className="credits">
          {AUTHOR && (
            <div>
              <dt>企画・制作</dt>
              <dd>{AUTHOR}</dd>
            </div>
          )}
          {MADE.map((m) => (
            <div key={m.what} className="wrap">
              <dt>{m.what}</dt>
              <dd>{m.how}</dd>
            </div>
          ))}
        </dl>
        <h3 className="credits-head">音楽</h3>
        <dl className="credits">
          {CREDITS.map((c) => (
            <div key={c.what}>
              <dt>{c.what}</dt>
              <dd>
                <a href={c.url} target="_blank" rel="noreferrer">
                  {c.who}
                </a>
              </dd>
            </div>
          ))}
        </dl>
        <h3 className="credits-head">書体</h3>
        <dl className="credits">
          {FONTS.map((f) => (
            <div key={f.name}>
              <dt>
                <a href={f.url} target="_blank" rel="noreferrer">
                  {f.name}
                </a>
              </dt>
              <dd>SIL Open Font License 1.1</dd>
            </div>
          ))}
        </dl>
        <details className="license">
          <summary>築豊初号明朝OFL のライセンス文</summary>
          <pre>{OFL_TSUKUHOU}</pre>
        </details>
        {VERSION && <p className="small">版：{VERSION}</p>}
        <p className="small">養成所・事務所・劇場・大会・人物は、すべて架空です。主人公はお酒を飲みません。</p>
      </section>
    </div>
  )
}

import type { ResultSummary } from '../game/epilogue'
import type { GameState } from '../game/types'
import { careerBadge } from '../game/careers'
import { charaKey, heroKey, portrait } from './art'
import { bestLineHead, bestQuote } from '../game/bestLine'

// 卒業の結果を、Xに貼れる横長の画像（1200×675）にする
const W = 1200
const H = 675
const INK = '#1a1a1a'
const CREAM = '#fffaf0'
const SUN = '#ffc93c'
const CORAL = '#ff6b57'
const MINCHO = "'Tsukuhou Shogo Mincho'"
const DISPLAY = "'Dela Gothic One', 'M PLUS Rounded 1c', sans-serif"
const ROUND = "'M PLUS Rounded 1c', sans-serif"
const GRADE_BG: Record<string, [string, string]> = {
  S: ['#d99a00', '#fff'],
  A: [CORAL, '#fff'],
  B: [SUN, INK],
  C: ['#9fd8a8', INK],
  D: ['#a9c8ec', INK],
}

// 総合評価の文字の色（結果画面の .rank-◯ と同じ。E より下は祝いの色にしない）
const RANK_COLOR: Record<string, string> = { S: '#f2b100', A: CORAL, B: SUN, C: '#9fd8a8', D: '#a9c8ec' }

function loadImage(src: string | undefined): Promise<HTMLImageElement | undefined> {
  if (!src) return Promise.resolve(undefined)
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(undefined)
    img.src = src
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  // roundRect のない少し古いブラウザ（iOS 15 以前、Firefox 111 以前）では、角を arcTo で描く
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r)
    return
  }
  const q = Math.min(r, w / 2, h / 2)
  ctx.moveTo(x + q, y)
  ctx.arcTo(x + w, y, x + w, y + h, q)
  ctx.arcTo(x + w, y + h, x, y + h, q)
  ctx.arcTo(x, y + h, x, y, q)
  ctx.arcTo(x, y, x + w, y, q)
  ctx.closePath()
}

// 太い黒枠と、右下に落ちる黒い影（ゲームのカードと同じ見た目）
function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, r = 18) {
  roundRect(ctx, x + 6, y + 6, w, h, r)
  ctx.fillStyle = INK
  ctx.fill()
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = INK
  ctx.stroke()
}

// 縁取りと影つきの文字（タイトルロゴや評価の文字）
function boldText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, stroke: number, shadow: number) {
  ctx.lineJoin = 'round'
  ctx.lineWidth = stroke * 2
  ctx.strokeStyle = INK
  ctx.fillStyle = INK
  ctx.strokeText(text, x + shadow, y + shadow)
  ctx.fillText(text, x + shadow, y + shadow)
  ctx.strokeText(text, x, y)
  ctx.fillStyle = fill
  ctx.fillText(text, x, y)
}

// 1行に収まらないときは文字を小さくする
function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, weight: string, size: number, maxWidth: number, min = 18): number {
  let s = size
  for (; s > min; s -= 2) {
    ctx.font = `${weight} ${s}px ${family}`
    if (ctx.measureText(text).width <= maxWidth) break
  }
  return s
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = []
  let cur = ''
  for (const ch of text) {
    // 句読点や閉じかっこは行の頭に置かない（前の行にはみ出させる）
    if (ctx.measureText(cur + ch).width > maxWidth && !'。、」）！？…'.includes(ch)) {
      lines.push(cur)
      cur = ch
      if (lines.length === maxLines) break
    } else cur += ch
  }
  if (lines.length < maxLines) lines.push(cur)
  else lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…'
  return lines
}

export async function drawShareCard(state: GameState, ep: ResultSummary): Promise<Blob | null> {
  const rv = ep.review
  const name = state.player.name
  // ピンのときはコンビ名に本名が入っている。同じ名前を2回並べない
  const pin = !!state.flags.pin || state.comboName === state.player.name
  const combo = pin ? 'ピン芸人' : state.comboName ? `「${state.comboName}」` : ''
  const facts = `同期300人 → ${state.classmates}人\u3000卒業大会 ${ep.gradText}`
  // 今年いちばんウケた一言（あれば、称号の下に大きく出す。そのぶん寸評は画像から外す。寸評はシェア文に残る）
  const best = ep.best
  const bestText = best ? `${bestLineHead(best)}${best.stage}で${best.sound}「」（）${best.lines.map((l) => l.text).join('')}${best.partner ?? ''}${state.player.callName}` : ''
  await Promise.all(
    [`40px ${MINCHO}`, `40px ${DISPLAY}`, `900 40px ${ROUND}`, `700 40px ${ROUND}`].map((f) =>
      document.fonts.load(f, `ワラガク！${rv.title}${name}${combo}${facts}${rv.oneLine}${ep.rank}SABCDEFG卒業称号講師の寸評#とあるお笑い養成所の一年${bestText}`).catch(() => []),
    ),
  )
  const r = 'SABCDEFG'.indexOf(ep.rank)
  const expr = r <= 2 ? 'laugh' : r <= 4 ? 'smile' : 'think'
  const partnerKey = state.partner ? charaKey(state, state.partner.name) : undefined
  const [hero, partner] = await Promise.all([loadImage(portrait(heroKey(state.player.gender, state.player.background), expr)), loadImage(portrait(partnerKey, 'smile'))])

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.textBaseline = 'alphabetic'

  // 背景：クリーム地に、黄とコーラルの丸
  ctx.fillStyle = CREAM
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = SUN
  ctx.beginPath()
  ctx.arc(1010, 300, 330, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffe3dc'
  ctx.beginPath()
  ctx.arc(-40, 690, 200, 0, Math.PI * 2)
  ctx.fill()

  // 右：相方と主人公の立ち絵（下を画像の端で切る）
  const drawChara = (img: HTMLImageElement, cx: number, h: number) => {
    const w = (img.width / img.height) * h
    ctx.drawImage(img, cx - w / 2, H - h + h * 0.08, w, h)
  }
  if (partner) {
    ctx.save()
    ctx.filter = 'brightness(0.9)'
    // 顔が右端で切れないよう、少し小さくして左へ寄せる（主人公の後ろに半分重ねる）
    drawChara(partner, 1108, 380)
    ctx.restore()
  }
  if (hero) drawChara(hero, partner ? 888 : 980, 470)

  // 右上：総合評価
  // 黄色い円の上でも読めるよう、白い札を敷く（B と S は円と同じ系統の色）
  card(ctx, 980, 44, 160, 208, '#fff', 24)
  ctx.font = `150px ${DISPLAY}`
  ctx.textAlign = 'center'
  boldText(ctx, ep.rank, 1060, 190, RANK_COLOR[ep.rank] ?? '#e6e2d8', 6, 7)
  ctx.font = `900 22px ${ROUND}`
  ctx.fillStyle = INK
  ctx.fillText('総合評価', 1060, 233)
  ctx.textAlign = 'left'

  // 左上：ロゴ
  ctx.font = `900 20px ${ROUND}`
  roundRect(ctx, 60, 44, 196, 36, 18)
  ctx.fillStyle = INK
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.fillText('大笑芸能学院 卒業', 78, 69)
  // 経歴（高校卒業以外のときだけ）
  const career = careerBadge(state.player.background)
  if (career) {
    const cw = ctx.measureText(career).width + 36
    card(ctx, 272, 44, cw, 36, '#fff', 18)
    ctx.fillStyle = INK
    ctx.fillText(career, 290, 69)
  }
  ctx.font = `64px ${MINCHO}`
  boldText(ctx, 'ワラガク', 60, 152, CORAL, 4, 5)
  const lw = ctx.measureText('ワラガク').width
  boldText(ctx, '！', 60 + lw - 12, 152, CORAL, 4, 5)
  // 何のゲームかが画像だけで分かるように、副題を添える（URLは入れない）
  ctx.font = `24px ${MINCHO}`
  ctx.fillStyle = INK
  ctx.fillText('とあるお笑い養成所の一年', 60 + lw + 64, 146)

  // 名前とコンビ名
  fitFont(ctx, `${name}\u3000${combo}`, ROUND, '900', 38, 640)
  ctx.fillStyle = INK
  ctx.fillText(`${name}\u3000${combo}`, 62, 214)

  // 称号（めくり風の白い札）。いちばんウケた一言を出すときは、上の3段を少し詰めて場所を空ける
  const L = best ? { titleY: 236, titleH: 104, titleSize: 50, gradeY: 358, gradeH: 86 } : { titleY: 240, titleH: 128, titleSize: 58, gradeY: 388, gradeH: 100 }
  card(ctx, 60, L.titleY, 660, L.titleH, '#fff')
  ctx.font = `900 18px ${ROUND}`
  ctx.fillStyle = CORAL
  ctx.fillText('称号', 84, L.titleY + (best ? 27 : 32))
  fitFont(ctx, rv.title, MINCHO, '400', L.titleSize, 610)
  ctx.fillStyle = INK
  ctx.fillText(rv.title, 84, L.titleY + L.titleH - (best ? 22 : 26))

  // 能力の評価
  const tw = 100
  rv.grades.forEach((g, i) => {
    const x = 60 + i * (tw + 12)
    const [bg, fg] = GRADE_BG[g.grade] ?? ['#e6e2d8', INK]
    card(ctx, x, L.gradeY, tw, L.gradeH, bg, 14)
    ctx.textAlign = 'center'
    ctx.fillStyle = fg
    ctx.font = `${best ? 38 : 44}px ${DISPLAY}`
    ctx.fillText(g.grade, x + tw / 2, L.gradeY + (best ? 42 : 48))
    fitFont(ctx, `${g.label} ${g.value}`, ROUND, '900', 17, tw - 8, 12)
    ctx.fillText(`${g.label} ${g.value}`, x + tw / 2, L.gradeY + L.gradeH - (best ? 14 : 16))
    ctx.textAlign = 'left'
  })

  if (best) {
    // 今年いちばんウケた一言：自分の一言を大きく、返しをその下に。画像の中でいちばん読ませたいところ
    const by = 464
    const bh = 148
    card(ctx, 60, by, 660, bh, '#fff')
    ctx.font = `900 19px ${ROUND}`
    ctx.fillStyle = CORAL
    ctx.fillText(bestLineHead(best), 84, by + 31)
    const where = `${best.stage}で${best.sound}`
    ctx.font = `900 18px ${ROUND}`
    ctx.fillStyle = INK
    ctx.textAlign = 'right'
    ctx.fillText(where, 696, by + 31)
    ctx.textAlign = 'left'
    // 行を組む：誰の言葉かを小さく前に置き、長いときは字を小さくし、それでも入らなければ2行に折る（3行まで）
    type Row = { tag: string; text: string; size: number; weight: string }
    const rows: Row[] = []
    const nameOf = (who: 'me' | 'partner' | 'setting') => (who === 'me' ? state.player.callName : who === 'partner' ? (best.partner ?? '相方') : '')
    // コントの3行（設定・相方のボケ・自分の受け）は、画像では設定を外す（3行までしか入らない。どの舞台かは右上に出ている）
    for (const l of best.lines.length > 2 ? best.lines.filter((x) => x.who !== 'setting') : best.lines) {
      const me = l.who === 'me'
      const setting = l.who === 'setting'
      const text = bestQuote(l)
      const tag = nameOf(l.who).slice(0, 6)
      ctx.font = `900 17px ${ROUND}`
      const tagW = tag ? ctx.measureText(tag).width + 12 : 0
      const weight = me ? '900' : '700'
      const size = fitFont(ctx, text, ROUND, weight, me ? 36 : setting ? 24 : 27, 612 - tagW, me ? 26 : 22)
      ctx.font = `${weight} ${size}px ${ROUND}`
      const parts = ctx.measureText(text).width > 612 - tagW ? wrap(ctx, text, 612 - tagW, 2) : [text]
      parts.forEach((part, i) => rows.push({ tag: i === 0 ? tag : '', text: part, size, weight }))
    }
    const shown = rows.slice(0, 3)
    const gap = 8
    const total = shown.reduce((n, r) => n + r.size, 0) + gap * (shown.length - 1)
    let y = by + 42 + (bh - 42 - 12 - total) / 2
    for (const r of shown) {
      y += r.size
      ctx.font = `900 17px ${ROUND}`
      ctx.fillStyle = '#5c5650'
      const tagW = r.tag ? ctx.measureText(r.tag).width + 12 : 0
      if (r.tag) ctx.fillText(r.tag, 84, y - r.size * 0.14)
      ctx.font = `${r.weight} ${r.size}px ${ROUND}`
      ctx.fillStyle = INK
      ctx.fillText(r.text, 84 + tagW, y - r.size * 0.12)
      y += gap
    }
    // 同期の数と卒業大会。そのすぐ右に #ワラガク（右の人物にかからないように、左から続けて置く）
    ctx.font = `900 22px ${ROUND}`
    const hashW = ctx.measureText('#ワラガク').width
    fitFont(ctx, facts, ROUND, '900', 24, 640 - hashW - 28)
    ctx.fillStyle = INK
    ctx.fillText(facts, 62, 650)
    const factsW = ctx.measureText(facts).width
    ctx.font = `900 22px ${ROUND}`
    ctx.fillStyle = CORAL
    ctx.fillText('#ワラガク', 62 + factsW + 28, 650)
  } else {
    // 同期の数と卒業大会
    fitFont(ctx, facts, ROUND, '900', 26, 660)
    ctx.fillStyle = INK
    ctx.fillText(facts, 62, 532)

    // 講師の寸評
    ctx.font = `700 22px ${ROUND}`
    const lines = wrap(ctx, `講師の寸評「${rv.oneLine.replace(/。$/, '')}」`, 660, 2)
    lines.forEach((l, i) => ctx.fillText(l, 62, 572 + i * 32))

    ctx.font = `900 22px ${ROUND}`
    ctx.fillStyle = CORAL
    ctx.fillText('#ワラガク', 62, 648)
  }

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

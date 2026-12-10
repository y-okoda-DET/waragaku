import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { dateLabel } from '../game/data/calendar'
import { CIRCLE_PARTNER, INITIAL_SENIORS, PARTNER_CANDIDATES } from '../game/data/people'
import type { GameState } from '../game/types'
import { backgrounds, charaKey, exprOf, isNightBg, portrait, type Expr } from './art'
import { shotsOf } from './scene'
import { LOG, pushLog } from './log'
import { isSeen, lineKey, markSeen } from './seen'
import { parseLine, type ScriptLine } from './script'
import { HAIR, OUTFITS } from './looks'
import { Avatar, PlayerAvatar, SoundToggle } from './parts'
import { useBgm, type Bgm } from './sound'

// パワプロ式の会話画面。上に登場人物、下のメッセージ枠をタップすると1行ずつ進む
// 最後の行まで読むと、選択肢（または入力欄）が出る。選択肢がなければタップで終わる

// 1文字ずつ出す速さ。句読点では少し止まる。タップすると一気に全部出る
const TYPE_MS = 28
const PAUSE_MS: Record<string, number> = { '、': 80, '。': 150, '！': 130, '？': 130, '…': 70, '」': 70, '\n': 120 }
// パワプロ式の既読スキップ。前の周回までに読んだ行を早送りで飛ばし、まだ読んでいない行に来たら止まる
// 未読の行や選択肢の前では止まるだけで、スキップ自体は切れない。読んで進めれば、次の既読の行からまた早送りする。画面をまたいでも続く
let skipping = false
const SKIP_MS = 40

// 週の予定の結果（「居酒屋バイト。…」「早めに寝た。…」）は、地の文をまとめて1つの箱で見せる（1タップで読める）
// 箱が4行を超えない範囲でまとめる。セリフと名前つきの行はまとめない。文そのものは1行も削らない
const MAX_ROWS = 4
type Unit = { from: number; to: number }
function unitsOf(parsed: ScriptLine[], merge: boolean): Unit[] {
  // 箱の内側の幅に入る文字数（禁則で1行増えることがあるので1文字少なく見積もる）
  const perRow = Math.max(10, Math.floor((Math.min(window.innerWidth, 480) - 69) / 17) - 1)
  const rows = (t: string) => Math.max(1, Math.ceil(t.length / perRow))
  const plain = (l: ScriptLine) => !l.speaker && !l.text.trimStart().startsWith('「')
  const units: Unit[] = []
  let used = 0
  parsed.forEach((l, i) => {
    const last = units[units.length - 1]
    if (merge && last && plain(l) && plain(parsed[last.to]) && used + rows(l.text) <= MAX_ROWS) {
      last.to = i
      used += rows(l.text)
    } else {
      units.push({ from: i, to: i })
      used = rows(l.text)
    }
  })
  return units
}

export function LogPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight })
  }, [])
  // 育成画面の中に置くと暗幕が途中で切れるので、body の直下に出す
  return createPortal(
    <div
      className="adv-log"
      role="dialog"
      aria-label="会話のログ"
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
    >
      <div className="adv-log-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <h2>ログ</h2>
          <button className="link" onClick={onClose}>
            閉じる
          </button>
        </div>
        <div className="adv-log-list" ref={ref}>
          {LOG.length === 0 && <p className="small">まだ何もありません。</p>}
          {LOG.map((l, i) => (
            <p key={i} className={l.choice ? 'log-choice' : ''}>
              {l.speaker && <b>{l.speaker}</b>}
              {l.choice ? `▶ ${l.text}` : l.text}
            </p>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}

// 名前から見た目を決める（固定の絵がまだないので仮）
function lookOf(name: string): { hair: string; outfit: string } {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return { hair: HAIR[h % HAIR.length], outfit: OUTFITS[(h >>> 3) % OUTFITS.length].color }
}

const KNOWN = [...PARTNER_CANDIDATES.map((p) => p.name), CIRCLE_PARTNER.name, ...INITIAL_SENIORS.map((s) => s.name), '辻堂', '三宅', '店長', '支配人', '御堂', '真壁', '社員']

function namesOf(state: GameState): string[] {
  const names = new Set<string>([state.player.callName, ...KNOWN])
  if (state.partner) names.add(state.partner.name)
  for (const s of state.seniors) names.add(s.name)
  return [...names]
}
// noCap：1人だけ映っていて、文章の箱の名札に同じ名前が出ているときは、顔の下の名札を隠す（名前が2か所に並ばないように）
function Chara({ state, name, expr, focus, me, noCap }: { state: GameState; name: string; expr: Expr; focus: boolean; me?: boolean; noCap?: boolean }) {
  const src = portrait(charaKey(state, name), expr)
  return (
    <figure className={`adv-chara ${me ? 'is-me' : ''} ${focus ? 'focus' : ''} ${src ? 'art' : ''} ${noCap ? 'no-cap' : ''}`}>
      {src ? <img src={src} alt="" draggable={false} /> : me ? <PlayerAvatar player={state.player} size={118} /> : <Avatar {...lookOf(name)} size={118} />}
      <figcaption>{name}</figcaption>
    </figure>
  )
}

export function AdvScreen({ state, title, lines: script, place, startPlace, onEnd, after, dayLines }: { state: GameState; title: string; lines: string[]; place?: string; startPlace?: string; onEnd?: () => void; after?: ReactNode; dayLines?: number }) {
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(0)
  const parsed = script.map(parseLine)
  const lines = parsed.map((l) => l.text)
  // index は「箱」の番号。ふつうは1行＝1箱。週の予定の結果だけ、数行を1箱にまとめる
  const units = unitsOf(parsed, dayLines !== undefined)
  const unit: Unit | undefined = units[index]
  const line = unit ? lines.slice(unit.from, unit.to + 1).join('\n') : ''
  const typing = shown < line.length
  const last = index >= units.length - 1
  // まとめた箱の中で、いま出ているのが元の何行目か（背景と映す人は、その行に合わせる）
  let sub = unit?.from ?? 0
  if (unit) {
    let acc = 0
    for (let i = unit.from; i < unit.to; i++) {
      acc += lines[i].length + 1
      if (shown >= acc) sub = i + 1
    }
  }
  const cur: ScriptLine | undefined = parsed[sub]
  const subLine = lines[sub] ?? ''
  // 台本形式で書かれたイベントは名前をはっきり書くので、「相方」を相方の名前に読み替えない（「私の元相方」などがあるため）
  const scripted = script.some((l) => l.startsWith('ナレーション：')) || parsed.some((l) => l.speaker)
  const p = state.player
  const shot = shotsOf(parsed.map((l) => l.stage), namesOf(state), state.partner && !scripted ? { 相方: state.partner.name } : {})[sub] ?? { cast: [] }

  const [log, setLog] = useState(false)
  const [skip, setSkipState] = useState(skipping)
  const setSkip = (v: boolean) => {
    skipping = v
    setSkipState(v)
  }
  // 最後の行を読み終えてから、もう一度タップして選択肢を出す
  const [choices, setChoices] = useState(false)
  const names = [p.name, p.callName, state.partner?.name ?? '', state.comboName ?? ''].sort((a, b) => b.length - a.length)
  const keys = unit ? lines.slice(unit.from, unit.to + 1).map((l) => lineKey(l, names)) : []
  const keyId = keys.join(',')
  // この行を開いた時点で、前に読んだことがあるか（読んだ印をつける前に見ておく）
  const read = useMemo(() => keyId.split(',').every((k) => isSeen(Number(k))), [keyId])
  const fast = skip && read

  useEffect(() => {
    if (!typing || log) return
    if (fast) return setShown(line.length)
    const t = setTimeout(() => setShown((v) => v + 1), shown === 0 ? 90 : TYPE_MS + (PAUSE_MS[line[shown - 1]] ?? 0))
    return () => clearTimeout(t)
  }, [shown, typing, line, log, fast])

  // 表示した行をログに残す
  useEffect(() => {
    if (!line || !unit) return
    for (let i = unit.from; i <= unit.to; i++) pushLog({ speaker: parsed[i].speaker, text: lines[i] })
    keys.forEach(markSeen)
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps

  const advance = () => {
    if (typing) return setShown(line.length)
    if (!last) {
      setIndex(index + 1)
      setShown(0)
    } else if (after) setChoices(true)
    else if (onEnd) onEnd()
  }

  // まだ読んでいない行では、スキップは止まるだけ（切らない）。ボタンに「未読で停止」と出し、読んで進めたら次の既読の行からまた早送りする
  const held = skip && !read && !!line

  // スキップ中は、読んだことのある行をすぐ送る
  useEffect(() => {
    if (!fast || typing || log || (last && after)) return
    const t = setTimeout(advance, SKIP_MS)
    return () => clearTimeout(t)
  })

  const done = last && !typing && choices
  const talking = subLine.trimStart().startsWith('「')
  const focus = shot.speaker ?? (shot.cast.length === 1 ? shot.cast[0] : undefined)
  const exprFor = (n: string): Expr => (n !== focus ? 'normal' : n === cur?.speaker && cur.expr ? cur.expr : exprOf(subLine))
  const bgs = backgrounds(title, lines, place, dayLines, startPlace)
  const bg = bgs[sub]
  // 曲は場面の始まりで決め、途中では変えない。卒業と1年目の締めは卒業の曲、夜の外や夜の場面は夜の曲
  const [bgm] = useState<Bgm>(() => (/卒業|1年目/.test(title) ? 'grad' : /夜/.test(title) || isNightBg(bgs[0]) ? 'night' : 'daily'))
  useBgm(bgm)

  // 選択肢が出ているあいだは、選択肢の高さのぶんだけ人物を上へ逃がす（顔が選択肢に隠れないように。絵の枠の高さは変えない）
  const afterRef = useRef<HTMLDivElement>(null)
  const [afterH, setAfterH] = useState(0)
  const showAfter = done && !!after
  useLayoutEffect(() => {
    const el = afterRef.current
    if (!showAfter || !el) return
    const measure = () => setAfterH(el.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [showAfter])
  const sceneStyle = { ...(bg ? { backgroundImage: `url(${bg})` } : {}), ...(showAfter && afterH ? { '--after-h': `${afterH}px` } : {}) } as CSSProperties

  return (
    // 画面のどこをタップしても進む（選択肢とログは除く）
    <div className={`screen adv ${done && after ? 'has-after' : ''}`} onClick={advance}>
      <div className={`adv-scene ${bg ? 'has-bg' : ''}`} style={sceneStyle}>
        {/* 人のいない場面は、横長の背景を縦いっぱいに出すと床ばかりになる。床を切った横長のコマにして、上下は紙の地にする */}
        {bg && (
          <div className={`adv-wide ${shot.cast.length ? '' : 'on'}`} aria-hidden="true">
            <span className="adv-wide-pic" style={{ backgroundImage: `url(${bg})` }} />
          </div>
        )}
        {!bg && (
          <>
            <span className="blob" style={{ right: -70, top: -60, width: 230, height: 230, background: 'var(--sun)' }} />
            <span className="blob" style={{ left: -50, bottom: -40, width: 160, height: 160, background: 'var(--coral-light)' }} />
          </>
        )}
        {/* 上の段に日付とボタン、下の段に題名。題名は切らずに全部出す（長いときは2行に折り返す） */}
        <div className="adv-top">
          <span className="adv-top-left">
            {!/1年目/.test(title) && <span className="adv-date">{dateLabel(state.turn).replace(' 第', '')}</span>}
          </span>
          <span className="adv-top-right">
            <SoundToggle />
            <button
              className="adv-log-btn"
              onClick={(e) => {
                e.stopPropagation()
                setLog(true)
              }}
            >
              ログ
            </button>
            <button
              className={`adv-log-btn ${skip ? 'on' : ''}`}
              title="前に読んだ場面を早送りします。まだ読んでいない行で止まります"
              aria-pressed={skip}
              onClick={(e) => {
                e.stopPropagation()
                setSkip(!skip)
              }}
            >
              {held ? '未読で停止' : skip ? 'スキップ中' : 'スキップ'}
            </button>
          </span>
          <span className="studio-title">{title}</span>
        </div>
        <div className={`adv-cast ${focus && shot.cast.length > 1 ? 'has-focus' : ''}`}>
          {shot.cast.map((n) => (
            <Chara key={n} state={state} name={n} expr={exprFor(n)} focus={focus === n} me={n === p.callName} noCap={shot.cast.length === 1 && cur?.speaker === n} />
          ))}
        </div>
        {/* 選択肢は絵の上に重ねて出す（パワプロと同じ。文章の箱は画面の下に置いたまま） */}
        {done && after && (
          <div className="adv-after" ref={afterRef} onClick={(e) => e.stopPropagation()}>
            {after}
          </div>
        )}
      </div>
      <button className={`adv-box ${talking ? 'talk' : ''}`} aria-label="次へ進む">
        {cur?.speaker && <span className="adv-name">{cur.speaker}</span>}
        <span className="adv-text">
          {line.slice(0, shown)}
          {/* まだ出ていない文字も透明で置いておく（1文字ずつ出るときに改行位置が動かないように） */}
          <span className="adv-rest" aria-hidden="true">
            {line.slice(shown)}
          </span>
        </span>
        {!typing && !done && <span className="adv-next" aria-hidden="true">▼</span>}
      </button>
      {log && <LogPanel onClose={() => setLog(false)} />}
    </div>
  )
}

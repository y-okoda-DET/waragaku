import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { KATA_LABEL } from '../game/data/cards'
import { bandEdge, crowdKata, edgeNote, isBored, neriLabel, showcaseEdge, topicCard, type Edge } from '../game/neta'
import { AUDIENCE_TASTE, LEAN_LABEL, gradeBlackout, gradeConte, gradeRole, gradeTsukkomi, gradeWord, leanNote, roleBand, roleDrift, maDuration, needleShake, playerLean, rememberPicks, shuffledOptions, tsukkomiZones, wordHint, wordLabel, type ConteScene, type ConteSetting, type Scene, type ShowcaseGrade, type Lean, type ShowcasePick, type TsukkomiScene, type WordScene } from '../game/showcase'
import { STAGES, conditionWarning } from '../game/stage'
import type { GameState, StageKind } from '../game/types'
import { background, charaKey, heroKey, portrait, type Expr } from './art'
import { SoundToggle } from './parts'
import { se, useHidden } from './sound'

const GRADE_SOUND: Record<ShowcaseGrade, string> = { great: 'ドッ', good: 'クスッ', miss: 'シーン…' }

type Judged = { grade: ShowcaseGrade; label: string }

// 見せ場の途中経過。答えが出た時点でセーブに残し、読み込み直しても答え直せないようにする
// picks：判定が出た見せ場（順番どおり）。conte：いまのコントの、判定が出た山まで
export interface ShowcaseProgress {
  picks: ShowcasePick[]
  conte?: { beats: Judged[]; said?: string }
}

// 見せ場を順番に遊ばせ、全部終わったら出来をまとめて返す
export function ShowcaseScreen({ state, kind, scenes, onDone, nextLabel = '続きは結果で', footer, initial, onProgress }: { state: GameState; kind: StageKind; scenes: Scene[]; onDone: (grades: ShowcaseGrade[]) => void; nextLabel?: string; footer?: ReactNode; initial?: ShowcaseProgress | null; onProgress?: (p: ShowcaseProgress) => void }) {
  // 開き直したときは、判定の出ている見せ場の続きから始める（最後の見せ場まで判定済みなら、その結果を出す）
  const [picks, setPicks] = useState<ShowcasePick[]>(() => (initial?.picks ?? []).slice(0, scenes.length))
  const [index, setIndex] = useState(() => Math.min(picks.length, scenes.length - 1))
  // 途中まで判定の出ていたコントは、開き直したその見せ場にだけ渡す（次の見せ場には持ち越さない）
  const [conte0] = useState(() => (initial?.conte && (initial.picks?.length ?? 0) === index ? { at: index, ...initial.conte } : undefined))
  const scene = scenes[index]
  const partner = state.partner?.name ?? '相方'
  const warning = conditionWarning(state)
  // いまの見せ場の判定（出ていれば、ミニゲームは結果だけを見せる）
  const settled = picks.length > index ? picks[index] : undefined
  // 今日の札が、この見せ場にどう効くか（ツカミは最初、オチは最後の見せ場。展開の練りと飽きは全部）
  const edge = showcaseEdge(state, kind, index, scenes.length)

  // 見せ場が替わったら、画面のいちばん上から見せる（本番前の画面のスクロール位置を持ち越さない）
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [index])

  // 判定が出た瞬間に残す（結果を見てから読み込み直しても、やり直しにならない）
  const commit = (pick: ShowcasePick) => {
    if (picks.length !== index) return
    const next = [...picks, pick]
    setPicks(next)
    onProgress?.({ picks: next })
  }
  // 何を言ったかも覚えておき、結果文で引用する
  const advance = () => {
    if (picks.length <= index) return
    if (index + 1 < scenes.length) setIndex(index + 1)
    else {
      rememberPicks(state, kind, picks)
      onDone(picks.map((p) => p.grade))
    }
  }

  return (
    <div className="screen event showcase">
      <div className="row-between">
        <span className="studio-title">{STAGES[kind].title}</span>
        <span className="sc-head-right">
          <SoundToggle />
          <span className="sc-step">
            見せ場 {index + 1} / {scenes.length}
          </span>
        </span>
      </div>
      {scene.conte && <ConteLabel conte={scene.conte} />}
      {warning && (
        <p className="small center" style={{ color: 'var(--coral-ink)', fontWeight: 900, margin: 0 }}>
          {warning}
        </p>
      )}
      {scene.kind === 'conte' ? (
        <ConteGame key={index} state={state} kind={kind} seed={state.turn * 31 + state.stageHistory.length * 7 + index} scene={scene} edge={edge} partner={partner} nextLabel={nextLabel} settled={settled} initial={conte0?.at === index ? conte0 : undefined} onPartial={(c) => onProgress?.({ picks, conte: c })} onCommit={commit} onNext={advance} />
      ) : scene.kind === 'word' ? (
        <WordGame key={index} state={state} kind={kind} seed={state.turn * 31 + state.stageHistory.length * 7 + index} scene={scene} edge={edge} partner={partner} nextLabel={nextLabel} settled={settled} onCommit={commit} onNext={advance} />
      ) : (
        <TsukkomiGame key={index} state={state} kind={kind} scene={scene} edge={edge} partner={partner} nextLabel={nextLabel} settled={settled} onCommit={commit} onNext={advance} />
      )}
      {footer}
    </div>
  )
}

// コントの設定。どこで、自分と相方が誰を演じているか
function ConteLabel({ conte }: { conte: ConteSetting }) {
  return (
    <div className="sc-read">
      <span>
        <b>設定</b>
        {conte.place}（自分＝{conte.me}／相方＝{conte.you}）
      </span>
    </div>
  )
}

// 3択の前に読むもの：客席の好み、自分の芸風、今日の展開の札（型と練り）
function ReadRows({ state, kind }: { state: GameState; kind: StageKind }) {
  const card = topicCard(state)
  return (
    <div className="sc-read">
      <span>
        <b>客席</b>
        {AUDIENCE_TASTE[STAGES[kind].audience].label}
      </span>
      <span>
        <b>芸風</b>
        {LEAN_LABEL[playerLean(state)]}
        <small>（{leanNote(state, kind)}）</small>
      </span>
      <span>
        <b>札</b>
        {card.name}
        <small>
          （{KATA_LABEL[card.kata]}・{isBored(state, kind) ? '飽きられている' : neriLabel(state, card.id)}）
        </small>
      </span>
    </div>
  )
}

// 3択の答え合わせ。選んだあと、3つの返しそれぞれの型を見せる（◎＝今日の客の好みの型）。読みが当たったか外れたかが分かる
function AnswerCheck({ kind, options, picked }: { kind: StageKind; options: { text: string; flavor: Lean }[]; picked: number | null }) {
  const taste = crowdKata(kind)
  return (
    <div className="sc-check" aria-label="答え合わせ">
      {options.map((o, i) => (
        <span key={i} className={i === picked ? 'on' : ''}>
          <span className={`kata k-${o.flavor}`}>{KATA_LABEL[o.flavor]}</span>
          <span className="sc-check-text">{o.text}</span>
          {o.flavor === taste && <span className="fit" aria-label="今日の客の好み">◎</span>}
          {i === picked && <small>選んだ</small>}
        </span>
      ))}
      <small className="sc-check-note">◎＝今日の客（{KATA_LABEL[taste]}好み）の型</small>
    </div>
  )
}

// 札のおかげで帯が広い（飽きで狭い）ときの添え書き
function EdgeNote({ edge, part }: { edge: Edge; part?: 'all' | 'role' | 'ochi' }) {
  const note = edgeNote(edge, part)
  return note ? <p className={`small center sc-edge ${edge.bored ? 'bad' : ''}`}>{note}</p> : null
}

// 舞台の絵。会場の背景に、主人公と相方を並べる。ウケたら笑い、スベったら落ち込む
const VENUE: Record<StageKind, string> = {
  netamise: 'kyoushitsu',
  live: 'koudou',
  contest_conte: 'livehouse',
  contest_manzai: 'livehouse',
  gasshuku: 'koudou',
  sankou: 'livehouse',
  tozai: 'butai',
  grad_prelim: 'butai',
  grad_final: 'butai',
}
const FACES: Record<ShowcaseGrade | 'wait', [Expr, Expr]> = {
  wait: ['normal', 'normal'],
  great: ['laugh', 'laugh'],
  good: ['smile', 'smile'],
  miss: ['surprise', 'down'],
}
// 客席の反応の音。結果が出た瞬間だけ鳴らす（最初から結果の出ている画面では鳴らさない）
const LAUGH = { great: 'laugh_big', good: 'laugh_small', miss: 'suberi' } as const
function Stage({ state, kind, mood = 'wait', blackout = false, tsukkomi = false, children }: { state: GameState; kind: StageKind; mood?: ShowcaseGrade | 'wait'; blackout?: boolean; tsukkomi?: boolean; children: ReactNode }) {
  const prev = useRef(mood)
  useEffect(() => {
    if (prev.current === mood) return
    prev.current = mood
    if (mood === 'wait') return
    const hit = tsukkomi && mood !== 'miss'
    if (hit) se('tsukkomi')
    se(LAUGH[mood], hit ? 0.25 : 0)
  }, [mood, tsukkomi])
  const bg = background(VENUE[kind])
  const [me, you] = FACES[mood]
  const hero = portrait(heroKey(state.player.gender, state.player.background), me)
  const partner = state.partner ? portrait(charaKey(state, state.partner.name), you) : undefined
  return (
    <div className={`studio sc-stage ${bg ? 'has-bg' : ''} ${blackout ? 'blackout' : ''}`} style={bg ? { backgroundImage: `url(${bg})` } : undefined}>
      {!bg && <span className="blob" style={{ right: -70, top: -50, width: 220, height: 220, background: '#ffb52e' }} />}
      <div className="sc-people" aria-hidden="true">
        {hero && <img src={hero} alt="" draggable={false} />}
        {partner && <img src={partner} alt="" draggable={false} />}
      </div>
      <div className="sc-layer">{children}</div>
    </div>
  )
}

// 吹き出しの名札。コントのときは役名を添える
function speaker(partner: string, conte?: ConteSetting): string {
  return conte ? `${partner}（${conte.you}）` : partner
}

function Outcome({ grade, label, nextLabel, onNext }: { grade: ShowcaseGrade; label: string; nextLabel: string; onNext: () => void }) {
  return (
    <>
      <div className={`sc-outcome grade-${grade}`}>
        <span className="sc-sound" aria-hidden="true">
          {GRADE_SOUND[grade]}
        </span>
        <span className="sc-label">{label}</span>
      </div>
      <button className="primary big" onClick={onNext}>
        {nextLabel}
      </button>
    </>
  )
}

const WORD_SECONDS = 8

type GameProps = { settled?: ShowcasePick; onCommit: (p: ShowcasePick) => void; onNext: () => void }

function WordGame({ state, kind, seed, scene, edge, partner, nextLabel, settled, onCommit, onNext }: { state: GameState; kind: StageKind; seed: number; scene: WordScene; edge: Edge; partner: string; nextLabel: string } & GameProps) {
  const [options] = useState(() => shuffledOptions(scene, seed))
  // 判定済みで開き直したときは、選んだ返し（時間切れなら無し）から結果を出す
  const [picked, setPicked] = useState<number | null>(() => {
    const i = settled?.said ? options.findIndex((o) => o.text === settled.said) : -1
    return i >= 0 ? i : null
  })
  const [timedOut, setTimedOut] = useState(() => !!settled && picked === null)
  const [left, setLeft] = useState(WORD_SECONDS)
  const hint = wordHint(state, kind, edge)
  const grades = options.map((o) => gradeWord(state, kind, o.flavor))

  // タブを隠している間は残り時間を減らさない（電話や通知で時間切れにしない）
  const hidden = useHidden()
  useEffect(() => {
    if (picked !== null || timedOut || hidden) return
    if (left <= 0) {
      setTimedOut(true)
      onCommit({ grade: 'miss' })
      return
    }
    const t = setTimeout(() => setLeft((v) => v - 1), 1000)
    return () => clearTimeout(t)
    // onCommit は毎回作り直される。残り時間が変わったときだけ動けばよい
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, picked, timedOut, hidden])
  const choose = (i: number) => {
    if (picked !== null || timedOut) return
    setPicked(i)
    onCommit({ grade: grades[i], said: options[i].text })
  }

  const done = picked !== null || timedOut
  const opt = picked !== null ? options[picked] : null
  const grade: ShowcaseGrade = picked !== null ? grades[picked] : 'miss'

  return (
    <>
      <Stage state={state} kind={kind} mood={done ? grade : 'wait'}>
        <div className="sc-bubble">
          <span className="telop-tag">{speaker(partner, scene.conte)}</span>
          <span className="sc-line">「{scene.furi}」</span>
        </div>
        {done && <div className={`sc-answer ${grade === 'miss' ? 'off' : ''}`}>{opt ? `「${opt.text}」` : '（……考えすぎて、間が空いた）'}</div>}
        {done && opt && (
          <div className="sc-react">
            {speaker(partner, scene.conte)}
            {opt.react}
          </div>
        )}
      </Stage>
      {!done ? (
        <>
          <div className="sc-timer" aria-label={`残り${left}秒`}>
            <span style={{ width: `${(left / WORD_SECONDS) * 100}%` }} />
          </div>
          <ReadRows state={state} kind={kind} />
          <p className="sc-help opt-help">{scene.conte ? `${scene.conte.me}になりきって、ボケで返す。いちばんウケるのはどれ？` : 'ボケで返す。王道・シュール・ベタ、今日の客にいちばんウケるのはどれ？'}</p>
          <div className="options">
            {options.map((o, i) => (
              <button key={i} className={`option sc-opt ${hint && grades[i] === 'great' ? 'hint' : ''}`} onClick={() => choose(i)}>
                <span>{o.text}</span>
                {hint && grades[i] === 'great' && <span className="small">ピンときた</span>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <AnswerCheck kind={kind} options={options} picked={picked} />
          <Outcome nextLabel={nextLabel} grade={grade} label={opt ? wordLabel(state, kind, opt.flavor, grade) : '時間切れ'} onNext={onNext} />
        </>
      )}
    </>
  )
}

const TYPE_MS = 45

function TsukkomiGame({ state, kind, scene, edge, partner, nextLabel, settled, onCommit, onNext }: { state: GameState; kind: StageKind; scene: TsukkomiScene; edge: Edge; partner: string; nextLabel: string } & GameProps) {
  const [shown, setShown] = useState(() => (settled ? scene.boke.length : 0))
  const [ma, setMa] = useState(0)
  const [result, setResult] = useState<Judged | null>(() => (settled ? { grade: settled.grade, label: settled.label ?? '' } : null))
  const judge = (r: Judged) => {
    setResult(r)
    onCommit(r)
  }
  // 針が進んだ時間（ミリ秒）。画面が隠れていた間や描画が止まっていた間は数えない
  const elapsed = useRef(0)
  const wide = bandEdge(edge)
  const zones = tsukkomiZones(state, scene, kind, wide)
  const duration = maDuration(kind)
  const shake = needleShake(state, kind)
  const typing = shown < scene.boke.length

  // ボケを1文字ずつ出す
  useEffect(() => {
    if (!typing || result) return
    const t = setTimeout(() => setShown((v) => v + 1), TYPE_MS)
    return () => clearTimeout(t)
  }, [shown, typing, result])

  // 言い終わってから「間」が満ちていく
  useEffect(() => {
    if (typing || result) return
    let raf = 0
    let last: number | null = null
    const tick = (now: number) => {
      // 1コマで進むのは最大50ミリ秒。タブを隠して戻っても、針は続きから動く
      if (last !== null) elapsed.current += Math.min(50, now - last)
      last = now
      const t = elapsed.current / duration
      // 緊張で針が小刻みに揺れる
      const v = Math.max(0, Math.min(1, t + Math.sin(t * 40) * shake))
      setMa(v)
      if (t >= 1) judge(gradeTsukkomi(state, scene, kind, null, wide))
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // judge は毎回作り直される。針は、言い終わってから判定が出るまで動けばよい
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing, result, state, scene, kind, duration, shake, wide])

  const tap = () => {
    if (result) return
    // 言い終わる前のツッコミは、かなりの食い気味
    judge(gradeTsukkomi(state, scene, kind, typing ? 0 : ma, wide))
  }

  return (
    <>
      <Stage state={state} kind={kind} mood={result ? result.grade : 'wait'} tsukkomi={result?.label !== 'ツッコミ忘れ'}>
        <div className="sc-bubble">
          <span className="telop-tag">{speaker(partner, scene.conte)}</span>
          <span className="sc-line">「{scene.boke.slice(0, shown)}」</span>
        </div>
        {result && <div className={`sc-answer ${result.grade === 'miss' ? 'off' : ''}`}>{result.label === 'ツッコミ忘れ' ? '（……ツッコミそびれた）' : `「${scene.tsukkomi}」`}</div>}
      </Stage>
      {!result ? (
        <>
          <div className="sc-ma" aria-hidden="true">
            <span className="sc-zone good" style={{ left: `${zones.good.from * 100}%`, width: `${(zones.good.to - zones.good.from) * 100}%` }} />
            <span className="sc-zone great" style={{ left: `${zones.great.from * 100}%`, width: `${(zones.great.to - zones.great.from) * 100}%` }} />
            <span className="sc-needle" style={{ left: `${ma * 100}%` }} />
          </div>
          <div className="sc-legend" aria-hidden="true">
            <span className="good">クスッ</span>
            <span className="great">ドッ</span>
          </div>
          <p className="sc-help">{typing ? 'ボケを最後まで聞いて……' : scene.conte ? `${scene.conte.me}のまま、赤い「ドッ」の間でツッコむ！` : '赤い「ドッ」の間を狙ってツッコむ！'}</p>
          <EdgeNote edge={edge} />
          {shake > 0.01 && <p className="small center">大舞台で手が震えている（度胸が低いと針がブレる）</p>}
          <button className="primary big sc-tap" onClick={tap}>
            ツッコむ！
          </button>
        </>
      ) : (
        <Outcome nextLabel={nextLabel} grade={result.grade} label={result.label} onNext={onNext} />
      )}
    </>
  )
}

const BEAT_NAME = ['設定に入る', '役を演じ切る', '暗転前のオチ']
// 役の山は、相方のセリフをゆっくり出して、ゲージを保つ時間を作る
const ROLE_TYPE_MS = 80
const ROLE_TAIL_MS = 1000
const ROLE_GRACE_MS = 600

// コントの見せ場。入り（3択）→ 役（ゲージを帯に保つ）→ オチ（暗転のきっかけ）の順に遊ぶ
function ConteGame({ state, kind, seed, scene, edge, partner, nextLabel, settled: done, initial, onPartial, onCommit, onNext }: { state: GameState; kind: StageKind; seed: number; scene: ConteScene; edge: Edge; partner: string; nextLabel: string; initial?: { beats: Judged[]; said?: string }; onPartial: (c: { beats: Judged[]; said?: string }) => void } & GameProps) {
  // 開き直したとき：3つとも判定済みなら結果から、途中なら判定の出ている山の次から始める
  const [beats, setBeats] = useState<Judged[]>(() => {
    if (done?.beats?.length === 3) {
      const labels = (done.label ?? '').split('／')
      return done.beats.map((grade, i) => ({ grade, label: labels[i] ?? '' }))
    }
    return (initial?.beats ?? []).slice(0, 2)
  })
  const [beat, setBeat] = useState(() => beats.length)
  const [said, setSaid] = useState<string | undefined>(() => done?.said ?? initial?.said)
  const settled = beats.length > beat
  // 山が替わったら、画面のいちばん上から見せる
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [beat])
  // 押した時点の山の次へ（同時に2回押されても、山を1つ飛ばさない）
  const next = () => setBeat(beat + 1)
  // 判定が出た山は、その場でセーブに残す。3つそろったら、見せ場1つぶんの出来として確定する
  const saidRef = useRef(said)
  const out = useRef({ onPartial, onCommit })
  useEffect(() => {
    out.current = { onPartial, onCommit }
  })
  // 子の山はこのコールバックを effect の依存に持つので、山が変わるまで同じ関数を渡す
  const record = useCallback(
    (r: Judged) =>
      setBeats((bs) => {
        if (bs.length > beat) return bs
        const all = [...bs, r]
        // 状態の更新の外で知らせる（描画中に親の状態を変えない）
        queueMicrotask(() => {
          if (all.length < 3) out.current.onPartial({ beats: all, said: saidRef.current })
          else out.current.onCommit({ grade: gradeConte(all.map((b) => b.grade)), said: saidRef.current, label: all.map((b) => b.label).join('／'), beats: all.map((b) => b.grade) })
        })
        return all
      }),
    [beat],
  )
  const pickOpen = useCallback(
    (r: { grade: ShowcaseGrade; label: string }, text?: string) => {
      setSaid(text)
      saidRef.current = text
      record(r)
    },
    [record],
  )

  if (beat >= 3) {
    const grade = gradeConte(beats.map((b) => b.grade))
    return (
      <>
        <Stage state={state} kind={kind} mood={grade}>
          {null}
        </Stage>
        <div className="sc-read conte-beats">
          {beats.map((b, i) => (
            <span key={i} className={`grade-${b.grade}`}>
              <b>{BEAT_NAME[i]}</b>
              {GRADE_SOUND[b.grade]} {b.label}
            </span>
          ))}
        </div>
        <Outcome nextLabel={nextLabel} grade={grade} label={grade === 'great' ? 'コントの世界に連れていった' : grade === 'good' ? 'あと一歩' : '世界に入れなかった'} onNext={onNext} />
      </>
    )
  }

  return (
    <>
      <div className="sc-steps" aria-label={`${beat + 1}つ目の山`}>
        {BEAT_NAME.map((n, i) => (
          <span key={n} className={i === beat ? 'on' : i < beat ? `done grade-${beats[i]?.grade}` : ''}>
            {i + 1}. {n}
          </span>
        ))}
      </div>
      {beat === 0 && <ConteOpen state={state} kind={kind} seed={seed} scene={scene} edge={edge} result={beats[0]} onPick={pickOpen} />}
      {beat === 1 && <ConteRole state={state} kind={kind} scene={scene} edge={edge} partner={partner} result={beats[1]} onEnd={record} />}
      {beat === 2 && <ConteOchi state={state} kind={kind} scene={scene} edge={edge} partner={partner} result={beats[2]} onEnd={record} />}
      {settled && (
        <button className="primary big" onClick={next}>
          {beat === 0 ? 'コントが始まる' : beat === 1 ? 'オチへ' : '舞台を下りる'}
        </button>
      )}
    </>
  )
}

function BeatResult({ r }: { r: { grade: ShowcaseGrade; label: string } }) {
  return (
    <div className={`sc-outcome small-outcome grade-${r.grade}`}>
      <span className="sc-sound" aria-hidden="true">
        {GRADE_SOUND[r.grade]}
      </span>
      <span className="sc-label">{r.label}</span>
    </div>
  )
}

function ConteOpen({ state, kind, seed, scene, edge, result, onPick }: { state: GameState; kind: StageKind; seed: number; scene: ConteScene; edge: Edge; result?: { grade: ShowcaseGrade; label: string }; onPick: (r: { grade: ShowcaseGrade; label: string }, text?: string) => void }) {
  const [options] = useState(() => shuffledOptions({ options: scene.open }, seed))
  const [left, setLeft] = useState(WORD_SECONDS)
  const [picked, setPicked] = useState<number | null>(null)
  // コントの入りはツカミの持ち場。ツカミの札が客に合い、発想力が線に届いていれば、いちばんの入りがピンとくる
  const hint = wordHint(state, kind, edge, true)
  const grades = options.map((o) => gradeWord(state, kind, o.flavor))

  const hidden = useHidden()
  useEffect(() => {
    if (result || hidden) return
    if (left <= 0) {
      onPick({ grade: 'miss', label: '出だしで固まった' })
      return
    }
    const t = setTimeout(() => setLeft((v) => v - 1), 1000)
    return () => clearTimeout(t)
  }, [left, result, onPick, hidden])

  const pick = (i: number) => {
    setPicked(i)
    const o = options[i]
    const g = grades[i]
    onPick({ grade: g, label: g === 'great' ? 'ひと目で世界が伝わった' : g === 'good' ? '伝わったが、引きは弱い' : '今日の客には遠い入りだった' }, o.text)
  }

  return (
    <>
      <Stage state={state} kind={kind} mood={result ? result.grade : 'wait'}>
        <div className="sc-bubble">
          <span className="telop-tag">明転</span>
          <span className="sc-line">{result ? (picked !== null ? options[picked].text : '（……第一声が出ない）') : `${scene.conte.place}。${scene.conte.me}として、最初に何をする？`}</span>
        </div>
      </Stage>
      {!result ? (
        <>
          <div className="sc-timer" aria-label={`残り${left}秒`}>
            <span style={{ width: `${(left / WORD_SECONDS) * 100}%` }} />
          </div>
          <ReadRows state={state} kind={kind} />
          <p className="sc-help opt-help">最初の一手で、どこの誰かを見せる。今日の客に合う入りはどれ？</p>
          <div className="options">
            {options.map((o, i) => (
              <button key={i} className={`option sc-opt ${hint && grades[i] === 'great' ? 'hint' : ''}`} onClick={() => pick(i)}>
                <span>{o.text}</span>
                {hint && grades[i] === 'great' && <span className="small">ピンときた</span>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <AnswerCheck kind={kind} options={options} picked={picked} />
          <BeatResult r={result} />
        </>
      )}
    </>
  )
}

function ConteRole({ state, kind, scene, edge, partner, result, onEnd }: { state: GameState; kind: StageKind; scene: ConteScene; edge: Edge; partner: string; result?: { grade: ShowcaseGrade; label: string }; onEnd: (r: { grade: ShowcaseGrade; label: string }) => void }) {
  const [shown, setShown] = useState(0)
  const [level, setLevel] = useState(0.3)
  const holding = useRef(false)
  const band = roleBand(state, kind, bandEdge(edge, 'role'))
  const drift = roleDrift(state, kind)
  const total = scene.role.length * ROLE_TYPE_MS + ROLE_TAIL_MS

  useEffect(() => {
    if (result) return
    let raf = 0
    let last: number | null = null
    // 進んだ時間（ミリ秒）。画面が隠れていた間は数えない
    let el = 0
    let p = 0.3
    const time = { inside: 0, low: 0, high: 0 }
    const phase = Math.random() * 6
    const tick = (now: number) => {
      if (last === null) last = now
      const dt = Math.min(50, now - last) / 1000
      last = now
      el += dt * 1000
      // 押すと役が濃くなり、離すと素に戻っていく。度胸が低いと勝手に揺れる
      p += ((holding.current ? 0.7 : -0.55) + Math.sin(el * 0.006 + phase) * drift * 5) * dt
      p = Math.max(0, Math.min(1, p))
      if (el > ROLE_GRACE_MS) {
        if (p < band.from) time.low += dt
        else if (p > band.to) time.high += dt
        else time.inside += dt
      }
      setLevel(p)
      setShown(Math.min(scene.role.length, Math.floor(el / ROLE_TYPE_MS)))
      if (el >= total) {
        const sum = time.inside + time.low + time.high || 1
        onEnd(gradeRole(time.inside / sum, time.low / sum, time.high / sum))
      } else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [result, band.from, band.to, drift, total, scene.role.length, onEnd])

  const down = () => (holding.current = true)
  const up = () => (holding.current = false)

  return (
    <>
      <Stage state={state} kind={kind} mood={result ? result.grade : 'wait'}>
        <div className="sc-bubble">
          <span className="telop-tag">{speaker(partner, scene.conte)}</span>
          <span className="sc-line">「{result ? scene.role : scene.role.slice(0, shown)}」</span>
        </div>
        {result && <div className={`sc-answer ${result.grade === 'miss' ? 'off' : ''}`}>「{scene.uke}」</div>}
      </Stage>
      {!result ? (
        <>
          <div className="sc-ma role-meter" aria-hidden="true">
            <span className="sc-zone great" style={{ left: `${band.from * 100}%`, width: `${(band.to - band.from) * 100}%` }} />
            <span className="sc-needle" style={{ left: `${level * 100}%` }} />
          </div>
          <div className="sc-legend role-legend" aria-hidden="true">
            <span>素が出る</span>
            <span className="great">役</span>
            <span>やりすぎ</span>
          </div>
          <p className="sc-help">{scene.conte.me}のまま、相方のボケを受け切る。押している間は役が濃くなる。赤い帯に保とう。</p>
          <EdgeNote edge={edge} part="role" />
          <button className="primary big sc-tap" onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
            役に入る（長押し）
          </button>
        </>
      ) : (
        <BeatResult r={result} />
      )}
    </>
  )
}

function ConteOchi({ state, kind, scene, edge, partner, result, onEnd }: { state: GameState; kind: StageKind; scene: ConteScene; edge: Edge; partner: string; result?: { grade: ShowcaseGrade; label: string }; onEnd: (r: { grade: ShowcaseGrade; label: string }) => void }) {
  const [shown, setShown] = useState(0)
  const [ma, setMa] = useState(0)
  const elapsed = useRef(0)
  const wide = bandEdge(edge, 'ochi')
  const zones = tsukkomiZones(state, { kind: 'tsukkomi', boke: '', tsukkomi: '', center: 0.5 }, kind, wide)
  const duration = maDuration(kind)
  const shake = needleShake(state, kind)
  const typing = shown < scene.ochi.length

  useEffect(() => {
    if (!typing || result) return
    const t = setTimeout(() => setShown((v) => v + 1), TYPE_MS)
    return () => clearTimeout(t)
  }, [shown, typing, result])

  useEffect(() => {
    if (typing || result) return
    let raf = 0
    let last: number | null = null
    const tick = (now: number) => {
      if (last !== null) elapsed.current += Math.min(50, now - last)
      last = now
      const t = elapsed.current / duration
      setMa(Math.max(0, Math.min(1, t + Math.sin(t * 40) * shake)))
      if (t >= 1) onEnd(gradeBlackout(state, kind, null, wide))
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [typing, result, state, kind, duration, shake, onEnd, wide])

  const tap = () => {
    if (result) return
    onEnd(gradeBlackout(state, kind, typing ? 0 : ma, wide))
  }

  return (
    <>
      <Stage state={state} kind={kind} mood={result ? result.grade : 'wait'} blackout={!!result}>
        <div className="sc-bubble">
          <span className="telop-tag">{speaker(partner, scene.conte)}</span>
          <span className="sc-line">「{scene.ochi.slice(0, shown)}」</span>
        </div>
      </Stage>
      {!result ? (
        <>
          <div className="sc-ma" aria-hidden="true">
            <span className="sc-zone good" style={{ left: `${zones.good.from * 100}%`, width: `${(zones.good.to - zones.good.from) * 100}%` }} />
            <span className="sc-zone great" style={{ left: `${zones.great.from * 100}%`, width: `${(zones.great.to - zones.great.from) * 100}%` }} />
            <span className="sc-needle" style={{ left: `${ma * 100}%` }} />
          </div>
          <div className="sc-legend" aria-hidden="true">
            <span className="good">クスッ</span>
            <span className="great">ドッ</span>
          </div>
          <p className="sc-help">{typing ? 'オチのセリフを最後まで聞いて……' : '余韻の頂点で、暗転のきっかけを出す！'}</p>
          <EdgeNote edge={edge} part="ochi" />
          <button className="primary big sc-tap" onClick={tap}>
            暗転！
          </button>
        </>
      ) : (
        <BeatResult r={result} />
      )}
    </>
  )
}

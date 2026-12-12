import { useEffect, useState } from 'react'
import { canSave, clearSave, cloneState, createGame, doStage, endEvents, load, loadView, resolveStory, runWeek, save, type NewGameInput } from './game/engine'
import { STAT_KEYS, type GameState, type StatKey, type Stats } from './game/types'
import { CreateScreen } from './ui/CreateScreen'
import { StageIntro, StageResultView, StoryScreen } from './ui/EventScreens'
import { AdvScreen } from './ui/Adv'
import { ResultScreen } from './ui/ResultScreen'
import { ShowcaseScreen, type ShowcaseProgress } from './ui/ShowcaseScreen'
import { pickScenes, type Scene } from './game/showcase'
import { momentsOf, withMoments } from './game/bestLine'
import { WeekScreen } from './ui/WeekScreen'
import { AlbumScreen } from './ui/AlbumScreen'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { HowTo, SoundScreen } from './ui/SoundScreen'
import { TitleCast } from './ui/parts'
import { loadAlbum } from './game/album'
import { STORIES } from './game/events'
import { background, portrait, startPlaceOf } from './ui/art'
import { se, useBgm, type Bgm } from './ui/sound'
import { track } from './ui/track'
import { weekInfo } from './game/data/calendar'

// 出来事の場所（その結果の画面を同じ場所から始めるため）
function storyPlace(s: GameState, key: string, params?: Record<string, string | number>): string | undefined {
  // view が状態に触れても本物に響かないよう、写しで呼ぶ
  const v = STORIES[key]?.view(cloneState(s), params ?? {})
  return v && startPlaceOf(v.title, v.place)
}

// どの舞台の見せ場か（セーブに残した途中経過が、いまの舞台のものかを確かめる）
const showcaseAt = (s: GameState, kind: string) => `${s.turn}/${s.stageHistory.length}/${kind}`

// startPlace：その結果を見せる場所（直前の出来事と同じ場所から始める）
type Popup = { title: string; lines: string[]; dayLines?: number; startPlace?: string } | null

// 画面のどこかで例外が出ても真っ白にしない。「タイトルへ」と「セーブを消して最初から」を出す
export default function App() {
  return (
    <ErrorBoundary>
      <Game />
    </ErrorBoundary>
  )
}

function Game() {
  const [game, setGame] = useState<GameState | null>(null)
  const [creating, setCreating] = useState(false)
  // 「入学する」を押した直後に1度、黒い画面でセーブの注意を出す（読んで押すと入学願書へ）
  const [noticeRead, setNoticeRead] = useState(false)
  const [popup, setPopup] = useState<Popup>(null)
  const [stageShown, setStageShown] = useState(false)
  const [scenes, setScenes] = useState<Scene[] | null>(null)
  // 見せ場の途中経過（どの舞台の分か、どこまで答えたか）。セーブに添えて、読み込み直しても答え直せないようにする
  const [scProgress, setScProgress] = useState<{ at: string; progress: ShowcaseProgress } | null>(null)
  // 最後に行動選択の画面を見せた週と、そのときの能力。週が変わったら切り替えの演出を入れ、上がった能力を光らせる
  const [shown, setShown] = useState<{ turn: number; stats: Stats } | null>(null)
  const [albumOpen, setAlbumOpen] = useState(false)
  const [soundOpen, setSoundOpen] = useState(false)
  // 続きがあるのに「入学する」を押したとき、消してよいかを聞く
  const [askNew, setAskNew] = useState(false)
  // 週・出来事・舞台の処理で例外が出たら、表示の例外と同じ案内の画面に渡す（押しても何も起きない、で止めない）
  const [crash, setCrash] = useState<Error | null>(null)
  const guard = (fn: () => void) => {
    try {
      fn()
    } catch (e) {
      console.error('処理の途中で止まりました', e)
      setCrash(e instanceof Error ? e : new Error(String(e)))
    }
  }
  const saved = load()

  // 読んでいる途中の結果（会話画面・舞台の結果）も一緒に残す。どの画面でリロードしても、同じ画面から再開できる
  useEffect(() => {
    if (game) save(game, { popup, stageShown, showcase: scProgress ? { at: scProgress.at, ...scProgress.progress } : null })
  }, [game, popup, stageShown, scProgress])

  // 題名画面を見ている間に、最初の場面（入学式）の背景と人物の絵を先に取っておく。遅い回線でも、絵が遅れて出ないように
  useEffect(() => {
    if (game) return
    const first = [background('koudou'), portrait('haibara', 'normal'), portrait('haibara', 'smile'), portrait('hero_m', 'normal'), portrait('hero_f', 'normal')]
    // 1枚ずつ順に取る（細い回線で、最初に要る背景と灰原が後回しにならないように）
    let stop = false
    const next = (i: number) => {
      const url = first[i]
      if (stop || i >= first.length) return
      if (!url) return next(i + 1)
      const img = new Image()
      img.onload = img.onerror = () => next(i + 1)
      img.src = url
    }
    const t = setTimeout(() => next(0), 300)
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [game])

  // 「続きから」：読んでいた結果の画面を出し直す
  const resume = (s: GameState) => {
    const view = loadView()
    setGame(s)
    setPopup(view?.popup ?? null)
    setStageShown(!!view?.stageShown && !!s.lastStage)
    // 見せ場の途中で閉じていたら、答えた分を持ったまま、続きの見せ場から始める
    const ev = s.pending[0]
    const sc = view?.showcase
    if (sc && s.phase === 'event' && ev?.type === 'stage' && sc.at === showcaseAt(s, ev.kind)) {
      setScProgress({ at: sc.at, progress: { picks: sc.picks, conte: sc.conte } as ShowcaseProgress })
      setScenes(pickScenes(s, ev.kind))
    } else {
      setScProgress(null)
      setScenes(null)
    }
  }
  // 念のための安全網：出来事が残っていないのに出来事の画面にいたら、次へ進める（空の画面で止まらないように）
  const stuck = !!game && game.phase === 'event' && !game.pending.length && !popup && !(stageShown && game.lastStage)
  useEffect(() => {
    if (!stuck || !game) return
    const next = endEvents(game)
    setStageShown(false)
    setGame(next)
    if (next.weekLog.length) setPopup({ title: 'お知らせ', lines: next.weekLog })
  }, [stuck, game])

  const onWeek = !!game && game.phase === 'week' && !popup && !stageShown
  useEffect(() => {
    if (onWeek && game && shown?.turn !== game.turn) setShown({ turn: game.turn, stats: { ...game.stats } })
  }, [onWeek, game, shown])

  // どの月まで遊ばれたかを解析に送る（タグがなければ何もしない）
  const month = onWeek && game ? weekInfo(game.turn).month : null
  useEffect(() => {
    if (month) track(`month-${month}`)
  }, [month])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [game?.turn, game?.pending.length, game?.phase])

  // エンジンの処理結果を反映し、ログがあればポップアップで見せる
  const apply = (next: GameState, title: string, week = false, startPlace?: string) => {
    if (next.weekLog.length) setPopup({ title, lines: next.weekLog, dayLines: week ? next.dayLines : undefined, startPlace })
    if (!next.pending.length && next.phase === 'event' && !next.weekLog.length) {
      const after = endEvents(next)
      setGame(after)
      if (after.weekLog.length) setPopup({ title: 'お知らせ', lines: after.weekLog })
      return
    }
    setGame(next)
  }

  const closePopup = () => {
    setPopup(null)
    if (game && !game.pending.length && game.phase === 'event' && !stageShown) {
      const next = endEvents(game)
      setGame(next)
      if (next.weekLog.length) setPopup({ title: 'お知らせ', lines: next.weekLog })
    }
  }

  useEffect(() => {
    if (albumOpen) window.scrollTo(0, 0)
  }, [albumOpen])
  // 画面ごとの曲。会話画面（ポップアップと出来事）は、会話画面の側で場面に合わせて決める
  let bgm: Bgm | null | undefined
  let zawa = false
  if (albumOpen || !game) bgm = 'title'
  else if (game.phase === 'result') bgm = 'grad'
  else if (popup) bgm = undefined
  else if (stageShown) bgm = 'stage'
  else if (game.phase === 'week') bgm = 'daily'
  else if (game.pending[0]?.type === 'story') bgm = undefined
  else if (game.pending[0]) {
    // 本番前は曲と客席のざわめき。ネタの最中は音楽を止め、笑い声だけにする
    bgm = scenes ? null : 'stage'
    zawa = !scenes
  }
  useBgm(bgm, zawa ? 'zawa' : null)
  if (crash) throw crash
  if (soundOpen) return <SoundScreen onBack={() => setSoundOpen(false)} />
  if (albumOpen) return <AlbumScreen album={loadAlbum()} onBack={() => setAlbumOpen(false)} />

  if (!game) {
    if (creating && !noticeRead)
      return (
        <button className="save-notice" onClick={() => setNoticeRead(true)}>
          <span className="save-notice-head">セーブについて</span>
          {canSave() ? (
            <>
              <span>このゲームは、進むたびに自動でセーブします。</span>
              <span>育成画面の上の「セーブ」を押すと、その場でも残せます。</span>
              <span>記録が残るのは、この端末の、このブラウザだけです。ほかの端末には引き継げません。</span>
              <span>プライベートブラウズで遊んだり、ブラウザの履歴やサイトのデータを消したりすると、記録は消えます。</span>
            </>
          ) : (
            <>
              <span>この端末では、いま記録を残せません。閉じると最初からになります。</span>
              <span>プライベートブラウズを切るか、ふだんのブラウザで開き直すと、進むたびに自動でセーブされます。</span>
            </>
          )}
          <span className="save-notice-tap">タップで進む</span>
        </button>
      )
    if (creating)
      return (
        <CreateScreen
          runs={loadAlbum().runs}
          onBack={() => {
            setCreating(false)
            setNoticeRead(false)
          }}
          onStart={(input: NewGameInput) => {
            setCreating(false)
            setNoticeRead(false)
            setGame(createGame(input))
            track(`start-${input.background ?? 'fresh'}-${input.style}`)
          }}
        />
      )
    return (
      <div className="screen title">
        <span className="blob" style={{ left: -70, top: 40, width: 200, height: 200, background: 'var(--coral-light)' }} />
        <div className="title-mark">大笑芸能学院</div>
        <h1 className="title-logo">
          ワラガク<span className="bang">！</span>
          <small>とあるお笑い養成所の一年</small>
        </h1>
        <p className="title-lead">
          入学から卒業までの1年。
          <br />
          同期は300人。
          <br />
          卒業するころには、
          <br />
          両隣はいなくなっている。
        </p>
        {/* 笑っている3人。下のボタンに肩が隠れるように置く */}
        <TitleCast />
        {saved && askNew ? (
          <div className="ask-new">
            <p>続きのデータ（{saved.player.callName}）は、新しく入学すると消えます。</p>
            <button
              className="primary big"
              onClick={() => {
                setAskNew(false)
                setCreating(true)
              }}
            >
              新しく入学する
            </button>
            <button className="big" onClick={() => setAskNew(false)}>
              やめる
            </button>
          </div>
        ) : (
          <button className="primary big" onClick={() => (saved ? setAskNew(true) : setCreating(true))}>
            入学する
          </button>
        )}
        {saved && !askNew && (
          <button className="big" onClick={() => resume(saved)}>
            続きから（{saved.player.callName}）
          </button>
        )}
        {loadAlbum().runs > 0 && !askNew && (
          <button className="big" onClick={() => setAlbumOpen(true)}>
            卒業アルバム
          </button>
        )}
        <div className="title-links">
          <HowTo />
          <button className="link" onClick={() => setSoundOpen(true)}>
            音・クレジット・実況
          </button>
        </div>
        {!canSave() && <p className="small center nosave">この端末では続きを保存できません。閉じると最初からになります。</p>}
        <p className="small center">養成所・事務所・劇場・大会・人物は、すべて架空です。</p>
      </div>
    )
  }

  const restart = () => {
    clearSave()
    setGame(null)
    setCreating(true)
  }

  let body
  if (game.phase === 'result') body = <ResultScreen state={game} onRestart={restart} onAlbum={() => setAlbumOpen(true)} />
  else if (stageShown && game.lastStage)
    body = (
      <div className="screen event">
        <StageResultView result={game.lastStage} />
        <button
          className="primary big"
          onClick={() => {
            setStageShown(false)
            if (!game.pending.length) {
              const next = endEvents(game)
              setGame(next)
              if (next.weekLog.length) setPopup({ title: 'お知らせ', lines: next.weekLog })
            }
          }}
        >
          次へ
        </button>
      </div>
    )
  else if (game.phase === 'week') {
    const fresh = shown?.turn !== game.turn
    const gains: Partial<Record<StatKey, number>> = {}
    if (fresh && shown)
      for (const k of STAT_KEYS) {
        const d = Math.round(game.stats[k]) - Math.round(shown.stats[k])
        if (d > 0) gains[k] = d
      }
    body = (
      <WeekScreen
        key={game.turn}
        state={game}
        intro={fresh}
        gains={gains}
        onNeta={setGame}
        onSave={() => save(game, { popup: null, stageShown: false, showcase: null })}
        onRun={(d, n, label) => guard(() => apply(runWeek(game, d, n), label, true))}
      />
    )
  }
  else {
    const ev = game.pending[0]
    if (!ev) body = <div className="screen" />
    else if (ev.type === 'story')
      body = <StoryScreen key={`${game.turn}-${ev.key}-${game.pending.length}-${JSON.stringify(ev.params ?? {})}`} state={game} eventKey={ev.key} params={ev.params} onChoose={(c, t) => guard(() => apply(resolveStory(game, c, t), 'その結果', false, storyPlace(game, ev.key, ev.params)))} />
    else if (scenes)
      body = (
        <ShowcaseScreen
          key={`${game.turn}-${game.pending.length}`}
          state={game}
          kind={ev.kind}
          scenes={scenes}
          initial={scProgress?.at === showcaseAt(game, ev.kind) ? scProgress.progress : null}
          onProgress={(progress) => setScProgress({ at: showcaseAt(game, ev.kind), progress })}
          onDone={(grades) =>
            guard(() => {
              // 見せ場で言った一言を、舞台の記録に残す（通信簿の「今年いちばんウケた一言」になる）
              const said = scProgress?.at === showcaseAt(game, ev.kind) ? scProgress.progress.picks : []
              const next = withMoments(doStage(game, grades), said.length === grades.length ? momentsOf(game, scenes, said) : [])
              setScenes(null)
              setScProgress(null)
              setGame(next)
              setStageShown(true)
              // 結果カードの前に見せる場面があれば、先に会話画面で読む（門出の予選：相方の賭け）
              const pre = next.lastStage?.prelude
              if (pre) setPopup({ title: pre.title, lines: pre.lines, startPlace: pre.place })
            })
          }
        />
      )
    else body = <StageIntro state={game} kind={ev.kind} onNeta={setGame} onPerform={() => {
      se('buzzer')
      // 幕が上がった時点で残す（見せ場を見てから読み込み直して、ネタ帳を組み替えられないように）
      setScProgress({ at: showcaseAt(game, ev.kind), progress: { picks: [] } })
      setScenes(pickScenes(game, ev.kind))
    }} />
  }

  // 結果は会話画面で読み切ってから、次のイベントに進む
  if (popup) return <AdvScreen key={`${game.turn}-${popup.title}-${popup.lines.join('').length}-${game.pending.length}`} state={game} title={popup.title} lines={popup.lines} dayLines={popup.dayLines} startPlace={popup.startPlace} onEnd={closePopup} />
  return body
}

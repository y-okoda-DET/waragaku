import { useEffect, useState } from 'react'
import { TOTAL_TURNS, weekLabel } from '../game/data/calendar'
import { campNote, jishurenKind, nextStageOf, weeklyNeed, type DayAction, type JishurenKind, type NightAction } from '../game/engine'
import { conditionEffect } from '../game/stage'
import { STAT_KEYS, STAT_LABEL, type GameState, type StatKey } from '../game/types'
import { SKILL_BY_ID } from '../game/data/skills'
import { LogPanel } from './Adv'
import { NetaPanel } from './NetaPanel'
import { Bar, Modal, PlayerAvatar, SkillBadge, SoundToggle } from './parts'
import { SAMEJIMA_TURN } from '../game/roster'
import { RosterSheet } from './RosterSheet'
import { se } from './sound'

const CLASS_LABEL = { none: '-', ume: '梅組', take: '竹組', matsu: '松組' }

type DayKey = DayAction['type']
const DAY_OPTIONS: { key: DayKey; label: string; hint: string }[] = [
  { key: 'neta', label: 'ネタ作り', hint: '発想力＋／新しい札' },
  { key: 'awase', label: 'ネタ合わせ', hint: '完成度＋' },
  { key: 'jishuren', label: '自主練', hint: '4つから選んで鍛える' },
  { key: 'tetsudai', label: '先輩ライブの手伝い', hint: '先輩に認められる・度胸＋' },
  { key: 'jishulive', label: '自主ライブに出る', hint: '−2,000円／度胸・対応力＋' },
  { key: 'kangeki', label: 'ライブを観に行く', hint: '−1,500円／ワード力＋' },
  { key: 'baito', label: 'バイト', hint: 'お金＋・体調−' },
  { key: 'rest', label: '休む', hint: '体調・やる気＋' },
]

// 自主練の中身。どれも伸び方は同じ
const JISHUREN: { v: JishurenKind; label: string; hint: string }[] = [
  { v: 'radio', label: '深夜ラジオに投稿', hint: 'ワード力＋' },
  { v: 'hassei', label: '発声・滑舌', hint: '表現力＋' },
  { v: 'kintore', label: '筋トレ', hint: '体力＋' },
  { v: 'dance', label: 'ダンス', hint: '対応力＋' },
]

// お金がかかる予定
const DAY_COST: Partial<Record<DayKey, number>> = { jishulive: 2000, kangeki: 1500 }
const NIGHT_COST: Record<string, number> = { douki: 2000 }

type Sheet = 'neta' | 'people' | 'skills' | 'roster' | 'stats' | null

// 能力の名前を押すと出る、短い説明（何に効くか）
const STAT_NOTE: Record<StatKey, string> = {
  idea: 'ネタの点になる。高いと、授業と寄席で、ツカミやオチの札が客に合う日に、いちばんいい返しにピンとくる。',
  word: '漫才の点になる。ツッコミの「ドッ」の間が広がる。',
  expr: 'コントの点になる。役の帯と、ツッコミの「ドッ」の間が広がる。大舞台で声が届く。',
  guts: '本番で上振れしやすくなる。大舞台で、針が揺れにくい。',
  adlib: 'ネタの点になる。客の好みに合わせた返しが、ドッに届きやすくなる。',
  stamina: '体調が、毎週減りにくくなる。',
}

// 先週の予定。次の週の初期値にし、「先週と同じ」をワンタップで選べるようにする（画面の側だけで覚える。セーブには入れない）
type LastPlan = { turn: number; who: string; day: DayKey; kind: JishurenKind; night: string }
const PLAN_KEY = 'waragaku_lastplan_v1'
function loadPlan(state: GameState): LastPlan | null {
  try {
    const p = JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null') as LastPlan | null
    // 中身が今の版の予定に合わないもの（壊れた記録、版が上がって消えた予定）は使わない
    const ok = !!p && typeof p === 'object' && DAY_OPTIONS.some((o) => o.key === p.day) && JISHUREN.some((j) => j.v === p.kind) && typeof p.night === 'string' && typeof p.turn === 'number'
    // 同じ人が最後に自分で選んだ予定だけを使う（「バイトしかない」週は覚えないので、それを1週はさんでも残るよう3週前まで）
    return ok && p.who === state.player.name && p.turn < state.turn && state.turn - p.turn <= 3 ? p : null
  } catch {
    return null
  }
}
function savePlan(p: LastPlan) {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(p))
  } catch {
    // 保存できない環境では、先週と同じは出ない
  }
}
// 名簿を自動で開くのは1周に1度だけ（読み込み直しても、もう開かない）
const ROSTER_AUTO_KEY = 'waragaku_roster_auto_v1'
const rosterAutoId = (s: GameState) => `${s.player.name}/${s.roster?.seed ?? ''}`
function rosterAutoSeen(s: GameState): boolean {
  try {
    return localStorage.getItem(ROSTER_AUTO_KEY) === rosterAutoId(s)
  } catch {
    return false
  }
}
function markRosterAuto(s: GameState) {
  try {
    localStorage.setItem(ROSTER_AUTO_KEY, rosterAutoId(s))
  } catch {
    // 保存できない環境では、週の最初に開いたときだけ出る
  }
}
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

type Props = {
  state: GameState
  // label は会話画面の左上に出す、選んだ予定の名前
  onRun: (d: DayAction, n: NightAction, label: string) => void
  onNeta: (s: GameState) => void
  // 「セーブ」ボタン。いまの状態を端末に残し、残せたかどうかを返す（進むたびの自動保存とは別に、自分の手で確かめられるように）
  onSave: () => boolean
  // 週が変わって初めて開いたとき：暗転して日付カードをめくり、上がった能力を光らせる
  intro?: boolean
  gains?: Partial<Record<StatKey, number>>
}

export function WeekScreen({ state, onRun, onNeta, onSave, intro = false, gains = {} }: Props) {
  const [saved, setSaved] = useState<boolean | null>(null)
  // 開いたときの演出は最初の1回だけ（あとで props が変わっても続けない）
  const [first] = useState(() => ({ intro, gains }))
  // 「動きを減らす」設定の端末では幕を出さず、すぐ育成画面を見せる（何もない画面で待たせない）
  const [curtain, setCurtain] = useState(() => first.intro && !reducedMotion())
  // 月の最初の週と入学直後は札をゆっくり見せ、それ以外の週は短くする
  const longCurtain = state.turn < 3 || weekLabel(state.turn).includes('第1週')
  useEffect(() => {
    if (!curtain) return
    // 週の札がめくれて出てくるところで、紙をめくる音（札は0.15秒後から倒れてくる）
    se('mekuri', 0.1)
    const t = setTimeout(() => setCurtain(false), longCurtain ? 2300 : 1500)
    return () => clearTimeout(t)
  }, [curtain, longCurtain])
  const need = weeklyNeed(state)
  const mustWork = state.money < need
  const [lastPlan] = useState(() => loadPlan(state))
  const [day, setDay] = useState<DayKey>(mustWork ? 'baito' : (lastPlan?.day ?? 'neta'))
  const [kind, setKind] = useState<JishurenKind>(() => (lastPlan?.day === 'jishuren' ? lastPlan.kind : jishurenKind(state)))
  // 自主練を選んだら、その中身を選ぶタイルに切り替える
  const [sub, setSub] = useState(false)
  const [skill, setSkill] = useState<string | null>(null)
  const [night, setNight] = useState<string>(lastPlan?.night ?? 'sleep')
  // 「バイトしかない」週は昼を選べないので、夜の予定から開く（昼のタブには戻れる）
  const [tab, setTab] = useState<'day' | 'night'>(mustWork ? 'night' : 'day')
  const [sheet, setSheet] = useState<Sheet>(null)
  // 鮫島の名前が名簿から消えた次の週は、幕が上がったあとに名簿を1度だけ自動で開く（線が引かれたところを見せる。「同期 ◯人」が押せることも伝わる）
  const [rosterAuto, setRosterAuto] = useState(false)
  useEffect(() => {
    if (curtain || !first.intro || state.turn !== SAMEJIMA_TURN + 1 || rosterAutoSeen(state)) return
    markRosterAuto(state)
    setRosterAuto(true)
    setSheet('roster')
  }, [curtain, first.intro, state])
  const [statKey, setStatKey] = useState<StatKey>('idea')
  const [log, setLog] = useState(false)

  const p = state.player
  const dayLocked = (k: DayKey) => (mustWork && k !== 'baito' ? '生活費が足りない' : (DAY_COST[k] ?? 0) > state.money ? 'お金が足りない' : '')
  const nightLocked = (k: string) => {
    if (k.startsWith('nomi:')) {
      const id = k.slice(5)
      return !state.flags[`met_${id}`] ? 'まだ知らない先輩' : !state.flags[`contact_${id}`] ? '連絡先を知らない' : ''
    }
    return (NIGHT_COST[k] ?? 0) > state.money ? 'お金が足りない' : ''
  }
  // 選んでいた予定がお金で選べなくなったら、バイトにする
  const curDay: DayKey = dayLocked(day) ? 'baito' : day
  const curNight = nightLocked(night) ? 'sleep' : night
  const buildDay = (): DayAction => (curDay === 'jishuren' ? { type: 'jishuren', kind } : ({ type: curDay } as DayAction))
  const buildNight = (): NightAction => (curNight.startsWith('nomi:') ? { type: 'nomi', senior: curNight.slice(5) } : ({ type: curNight } as NightAction))

  const weakest = STAT_KEYS.reduce((a, b) => (state.stats[b] < state.stats[a] ? b : a))
  const nightOptions = [
    ...state.seniors.map((sr) => ({
      k: `nomi:${sr.id}`,
      label: state.flags[`met_${sr.id}`] ? `${sr.name}さんの飲みへ` : '？？？の飲みへ',
      hint: '仲＋・食費が浮く・体調−',
      tag: '',
    })),
    { k: 'douki', label: '同期と集まる', hint: '−2,000円／やる気・仲＋', tag: '' },
    { k: 'netacho', label: 'ネタ帳を書く', hint: '完成度・ワード力＋', tag: '' },
    { k: 'egosa', label: 'エゴサする', hint: 'やる気が上下・ファン＋かも', tag: '' },
    { k: 'jikka', label: '実家に電話', hint: 'やる気＋・たまに仕送り', tag: '' },
    { k: 'sleep', label: '早く寝る', hint: '体調＋', tag: '' },
  ]
  const dayLabel = curDay === 'jishuren' ? `自主練（${JISHUREN.find((j) => j.v === kind)!.label}）` : DAY_OPTIONS.find((o) => o.key === curDay)!.label
  const nightLabel = nightOptions.find((o) => o.k === curNight)?.label ?? ''
  // 休むは8回目で出席不足（3月の卒業認定で救済の手伝い）。残り1回になったときだけ見せる
  const restLeft = 8 - (state.counters.rest ?? 0)
  // バイトの札の予告：入らないと、来週は家賃と食費が払えず「バイトしかない」になる
  // 注意（出席不足・来週バイトだけ）は、浮かせた札にすると上の段の説明に重なるので、その札の説明の行に出す
  const dayTag = (k: DayKey) => (k === 'awase' && state.partner ? `${state.partner.name}と！` : '')
  const dayAlert = (k: DayKey) => (k === 'rest' && restLeft === 1 ? 'あと1回で出席不足' : k === 'baito' && tightNext ? '入らないと来週はバイトだけ' : '')
  // 選んでいるものをもう一度タップしたら、次へ進む
  const pickDay = (k: DayKey) => {
    if (k === 'jishuren') {
      setDay(k)
      setSub(true)
    } else if (k === curDay) setTab('night')
    else setDay(k)
  }
  const pickKind = (v: JishurenKind) => (v === kind ? setTab('night') : setKind(v))
  const weakKind = jishurenKind(state)
  // 決定：選んだ予定を覚えてから週を進める
  const run = () => {
    // 「バイトしかない」週は自分で選んだ予定ではないので、覚えない（次の週の初期値と「先週と同じ」がバイトにならないように）
    if (!mustWork) savePlan({ turn: state.turn, who: p.name, day: curDay, kind, night: curNight })
    onRun(buildDay(), buildNight(), `${dayLabel}／${nightLabel}`)
  }
  const pickNight = (k: string) => (k === curNight ? run() : setNight(k))
  // 先週と同じ予定が今週もそのまま選べるときだけ、ワンタップのボタンを出す
  // 今週に舞台がある週は出さない（体調を見ずに進めてしまわないように）
  const next = nextStageOf(state)
  const camp = campNote(state)
  const again = lastPlan && !mustWork && next?.weeks !== 0 && !dayLocked(lastPlan.day) && !nightLocked(lastPlan.night) && nightOptions.some((o) => o.k === lastPlan.night) ? lastPlan : null
  const againLabel = again
    ? `${again.day === 'jishuren' ? `自主練（${JISHUREN.find((j) => j.v === again.kind)!.label}）` : DAY_OPTIONS.find((o) => o.key === again.day)!.label}／${nightOptions.find((o) => o.k === again.night)!.label}`
    : ''
  // このまま働かずに今週の家賃と食費を払うと、来週は「バイトしかない」になる
  const tightNext = !mustWork && state.money - need < need
  const cond = conditionEffect(state.condition)
  const runAgain = () => {
    if (!again) return
    savePlan({ ...again, turn: state.turn })
    onRun(again.day === 'jishuren' ? { type: 'jishuren', kind: again.kind } : ({ type: again.day } as DayAction), again.night.startsWith('nomi:') ? { type: 'nomi', senior: again.night.slice(5) } : ({ type: again.night } as NightAction), againLabel)
  }

  return (
    <div className={`screen week ${first.intro ? 'week-enter' : ''} ${curtain ? 'behind' : ''}`}>
      {curtain && (
        <div className={`week-curtain ${longCurtain ? '' : 'short'}`} onClick={() => setCurtain(false)} role="presentation">
          <div className="week-card">
            <small>のこり{TOTAL_TURNS - state.turn}週</small>
            <span>{weekLabel(state.turn)}</span>
          </div>
          {/* 幕は少し待てば自分で上がる。押せば早く進めることを、毎週小さく出す（最初の3週は大きめ） */}
          <p className={`week-curtain-tip ${state.turn < 3 ? '' : 'quiet'}`}>タップで進む</p>
        </div>
      )}
      <span className="blob" style={{ right: -60, top: -60, width: 220, height: 220, background: 'var(--sun)' }} />
      <span className="blob" style={{ left: -40, top: 320, width: 120, height: 120, background: 'var(--coral-light)' }} />

      <header className="week-head">
        <div className="date">{weekLabel(state.turn)}</div>
        <div className="week-head-right">
          <SoundToggle />
          <button className="adv-log-btn" onClick={() => setLog(true)}>
            ログ
          </button>
          <button className="adv-log-btn" onClick={() => setSaved(onSave())}>
            セーブ
          </button>
          <div className="money-box">
            <div className={`money ${state.money < 20000 ? 'low' : ''}`}>¥{state.money.toLocaleString()}</div>
            {/* 家計の見通し：毎週の出費。7月から合宿の週までは、合宿費まであといくらか */}
            <small className={`money-note ${camp ? (camp.ok ? 'ok' : 'lack') : ''}`}>{camp ? camp.short : `毎週 −${need.toLocaleString()}円`}</small>
          </div>
        </div>
        {/* 2行目は横幅いっぱいに使い、組の名前が折り返さないようにする */}
        <div className="week-sub" style={{ fontSize: 'min(12px, 3vw)' }}>
          のこり{TOTAL_TURNS - state.turn}週 ／{' '}
          {/* 押すと同期の名簿（出席番号の升目と、組の見直しの時期）が開く */}
          <button className="roster-open" onClick={() => setSheet('roster')} aria-label={`同期 ${state.classmates}人。名簿を開く`}>
            同期 {state.classmates}人{state.classRank !== 'none' && ` ／ ${CLASS_LABEL[state.classRank]}`}
          </button>
          {next && ' ／ '}
          {/* 今週に舞台がある週は前に出して色を変える（夜の過ごし方が変わる週） */}
          {next && (next.weeks === 0 ? <b className="this-week">今週：{next.short}</b> : `次：${next.short}（${next.when}）`)}
        </div>
      </header>

      <section className="card me">
        <div className="me-face">
          <PlayerAvatar player={p} size={60} />
        </div>
        <div className="me-body">
          <div className="me-name">
            {p.callName}
            {/* 体調の線：45を切ると本番で噛みやすく、30を切ると伸びが半分 */}
            {cond.label && <span className={`cond-tag ${cond.level}`}>{cond.label}</span>}
          </div>
          <Bar label="体調" value={state.condition} tone={state.condition < 30 ? 'warn' : undefined} marks={[30, 45]} />
          <Bar label="やる気" value={state.motivation} tone={state.motivation < 30 ? 'warn' : 'good'} />
        </div>
      </section>

      <div className="stats">
        {STAT_KEYS.map((k) => (
          <button
            key={k}
            className={`stat ${k === weakest ? 'weak' : ''} ${first.gains[k] && !curtain ? 'hit' : ''}`}
            aria-label={`${STAT_LABEL[k]} ${Math.round(state.stats[k])}。説明を見る`}
            onClick={() => {
              setStatKey(k)
              setSheet('stats')
            }}
          >
            <span>{STAT_LABEL[k]}</span>
            <b>{Math.round(state.stats[k])}</b>
            {first.gains[k] && !curtain && <span className="stat-up">＋{first.gains[k]}</span>}
          </button>
        ))}
      </div>

      <div className="stat-row">
        <button onClick={() => setSheet('neta')}>ネタ帳（{Math.round(state.neta.polish)}）</button>
        <button onClick={() => setSheet('people')}>人間関係</button>
        <button onClick={() => setSheet('skills')}>特殊能力（{state.skills.length}）</button>
      </div>

      <div className="row-between">
        <h2 className="section-title">今週の予定</h2>
        <div className="steps" aria-label="予定を決める順番">
          <button className={tab === 'day' ? 'on' : 'done'} onClick={() => setTab('day')} disabled={tab === 'day'}>
            ① 昼
          </button>
          <span aria-hidden="true">→</span>
          <span className={tab === 'night' ? 'on' : ''}>② 夜</span>
        </div>
      </div>

      {tab === 'day' ? (
        <>
          {mustWork && <p className="warn-note">来週の家賃と食費（{need.toLocaleString()}円）が払えない。今週はバイトしかない。</p>}
          {again && !(sub && curDay === 'jishuren') && (
            <button className="again" onClick={runAgain}>
              <b>{state.turn - again.turn >= 2 ? '前と同じ' : '先週と同じ'}</b>
              <span className="again-plan">{againLabel}</span>
              <span className="again-go">進む ▶</span>
            </button>
          )}
          {sub && curDay === 'jishuren' ? (
            <>
              <div className="row-between sub-head">
                <span className="tile-name">自主練で何をやる？</span>
                <button className="link" onClick={() => setSub(false)}>
                  ほかの予定にする
                </button>
              </div>
              <div className="tiles">
                {JISHUREN.map((j) => (
                  <button key={j.v} className={`tile ${kind === j.v ? 'on' : ''}`} onClick={() => pickKind(j.v)}>
                    {j.v === weakKind && <span className="tile-tag">いちばん苦手</span>}
                    <span className="tile-name">{j.label}</span>
                    <span className="tile-hint">{j.hint}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
          <div className={`tiles ${mustWork ? 'must-work' : ''}`}>
            {DAY_OPTIONS.map((o) => (
              <button
                key={o.key}
                className={`tile ${curDay === o.key ? 'on' : ''}`}
                onClick={() => pickDay(o.key)}
                disabled={!!dayLocked(o.key)}
              >
                {/* 「生活費が足りない」は上の注意書きに1回出ているので、札を7枚重ねない（薄くするだけ） */}
                {dayLocked(o.key) ? !mustWork && <span className="tile-tag lock">{dayLocked(o.key)}</span> : dayTag(o.key) && <span className="tile-tag">{dayTag(o.key)}</span>}
                <span className="tile-name">{o.label}</span>
                {!dayLocked(o.key) && dayAlert(o.key) ? (
                  <span className="tile-hint alert">{dayAlert(o.key)}</span>
                ) : (
                  <span className="tile-hint">{o.key === 'jishuren' && curDay === 'jishuren' ? JISHUREN.find((j) => j.v === kind)!.label : o.hint}</span>
                )}
              </button>
            ))}
          </div>
          )}
        </>
      ) : (
        <>
          {mustWork && <p className="warn-note">今週の昼はバイト（来週の家賃と食費が払えない）</p>}
        <div className={`tiles ${mustWork ? 'with-note' : ''}`}>
          {nightOptions.map((o) => (
            <button key={o.k} className={`tile ${curNight === o.k ? 'on' : ''}`} onClick={() => pickNight(o.k)} disabled={!!nightLocked(o.k)}>
              {nightLocked(o.k) ? <span className="tile-tag lock">{nightLocked(o.k)}</span> : o.tag && <span className="tile-tag">{o.tag}</span>}
              <span className="tile-name">{o.label}</span>
              <span className="tile-hint">{o.hint}</span>
            </button>
          ))}
        </div>
        </>
      )}

      {tab === 'day' ? (
        <button
          className="primary big sticky"
          onClick={() => setTab('night')}
        >
          昼はこれ！
          <span className="go-sub">昼：{dayLabel} → 次は夜の予定</span>
        </button>
      ) : (
        <button className="primary big sticky" onClick={run}>
          これでいく！
          <span className="go-sub">
            昼：{dayLabel} ／ 夜：{nightLabel}
          </span>
        </button>
      )}

      {log && <LogPanel onClose={() => setLog(false)} />}
      {sheet === 'neta' && (
        <Modal title="ネタ帳" onNext={() => setSheet(null)} nextLabel="閉じる">
          <NetaPanel state={state} editable onChange={onNeta} />
        </Modal>
      )}
      {saved !== null && (
        <Modal title={saved ? 'セーブしました' : 'セーブできませんでした'} onNext={() => setSaved(null)} nextLabel="閉じる">
          {saved ? (
            <>
              <p>{weekLabel(state.turn)}まで、この端末に残しました。このまま閉じても、題名画面の「続きから」で続きを遊べます。</p>
              <p className="small">ボタンを押さなくても、進むたびに自動で残しています。残るのは、この端末のこのブラウザだけです。</p>
            </>
          ) : (
            <p>この端末では、続きを残せません。プライベートブラウズを切るか、端末の空きを増やしてから、もう一度押してください。</p>
          )}
        </Modal>
      )}
      {sheet === 'roster' && (
        <Modal title="同期の名簿" onNext={() => { setSheet(null); setRosterAuto(false) }} nextLabel="閉じる">
          {rosterAuto && <p className="roster-auto">鮫島の升目に、線が引かれた。名簿は、上の「同期 {state.classmates}人」からいつでも開ける。</p>}
          <RosterSheet state={state} focus={rosterAuto ? 'samejima' : undefined} />
        </Modal>
      )}
      {sheet === 'stats' && (
        <Modal title="能力" onNext={() => setSheet(null)} nextLabel="閉じる">
          <div className="stat-notes">
            {STAT_KEYS.map((k) => (
              <button key={k} className={`stat-note ${k === statKey ? 'on' : ''}`} onClick={() => setStatKey(k)}>
                <b>
                  {STAT_LABEL[k]} {Math.round(state.stats[k])}
                </b>
                <span>{STAT_NOTE[k]}</span>
              </button>
            ))}
          </div>
          <p className="small">どの能力も、60までは上げた分がそのまま卒業の点になる。</p>
        </Modal>
      )}
      {sheet === 'people' && (
        <Modal title="人間関係" onNext={() => setSheet(null)} nextLabel="閉じる">
          {state.partner ? (
            <div className="person">
              <div>
                相方：<b>{state.partner.name}</b>
                <span className="small">（{state.partner.role === 'boke' ? 'ボケ' : 'ツッコミ'}）</span>
              </div>
              <Bar label="関係" value={state.partner.bond} tone="level" />
            </div>
          ) : (
            <p className="small">相方はまだいない。</p>
          )}
          {state.seniors.filter((sr) => state.flags[`met_${sr.id}`]).map((sr) => (
            <div key={sr.id} className="person">
              <div>
                <b>{sr.name}</b> <span className="small">{sr.title}</span>
              </div>
              <Bar label="仲" value={sr.like} tone="level" />
              <Bar label="認め" value={sr.respect} tone="level" />
            </div>
          ))}
          <p className="small">ゲージの色は、赤＝冷えている、黄＝ふつう、緑＝良い、青＝とても良い。</p>
          <p className="small">先輩は、仲が良いだけでは仕事に呼んでくれない。ウケたところを見せると「認め」が上がる。</p>
        </Modal>
      )}
      {sheet === 'skills' && (
        <Modal title="特殊能力" onNext={() => setSheet(null)} nextLabel="閉じる">
          {state.skills.length === 0 ? (
            <p className="small">まだ何もない。人と仲良くなったり、ネタ見せで結果を出したりすると身につく。</p>
          ) : (
            <>
              <p className="small">タップすると効果が見られる。印は、★極み（めったに身につかない）／●武器／◆受け継いだ能力／▲クセ。</p>
              <div className="skills">
                {state.skills.map((id) => (
                  <button key={id} className={`skill-pick ${skill === id ? 'on' : ''}`} onClick={() => setSkill(skill === id ? null : id)}>
                    <SkillBadge id={id} />
                  </button>
                ))}
              </div>
              {skill && SKILL_BY_ID[skill] && (
                <div className="skill-desc">
                  <b>{SKILL_BY_ID[skill].name}</b>
                  {state.gifts?.[skill] && <span className="small">（{state.gifts[skill]}から受け継いだ）</span>}
                  <p>{SKILL_BY_ID[skill].desc}</p>
                </div>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  )
}

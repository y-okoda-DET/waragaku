import { useMemo, useState } from 'react'
import { TOTAL_TURNS, turnOf, weekInfo, weekLabel } from '../game/data/calendar'
import { ROSTER_SIZE, rosterView, type RosterCell, type RosterView } from '../game/roster'
import { leftNeighbor } from '../game/yearEvents'
import type { GameState } from '../game/types'

const CLASS_LABEL = { none: '-', ume: '梅組', take: '竹組', matsu: '松組' }

// 出席番号の升目（20列×15段、まん中に通路）。辞めた人の升目には斜めの線が引かれる
export function RosterGrid({ view, selected, onSelect }: { view: RosterView; selected?: number; onSelect?: (no: number) => void }) {
  return (
    <div
      className={`roster-grid ${onSelect ? 'pick' : ''}`}
      role="img"
      aria-label={`同期の名簿。${ROSTER_SIZE}人のうち、${view.gone}人に線が引かれている。残り${view.left}人`}
      onClick={(e) => {
        const no = Number((e.target as HTMLElement).dataset?.no)
        if (onSelect && no) onSelect(no)
      }}
    >
      {view.cells.map((c) => (
        <i key={c.no} data-no={c.no} className={`rc${c.out ? ' out' : ''}${c.fresh ? ' fresh' : ''}${c.mark ? ` m-${c.mark}` : ''}${c.no === selected ? ' sel' : ''}`} />
      ))}
    </div>
  )
}

const cellLine = (c: RosterCell) => (c.out ? (c.at !== undefined ? `${weekLabel(c.at)}に辞めた` : '辞めた') : '在籍')

// 組の見直しの時期（10・11・12・1月の第2週の終わり）。講師の評価で決まることを画面で言う
function classNote(s: GameState): { head: string; text: string } {
  const eva = Math.round(s.teacherEval)
  const next = [10, 11, 12, 1].map((m) => turnOf(m, 2)).find((t) => t >= s.turn)
  const rule = `講師の評価（いま${eva}。竹組は35、松組は55から）`
  if (s.turn >= TOTAL_TURNS || next === undefined) return { head: `${CLASS_LABEL[s.classRank]}`, text: `組の見直しは、1月で終わった。${rule}。` }
  const { month } = weekInfo(next)
  const when = next === s.turn ? '今週の終わり' : `${month}月 第2週の終わり`
  return { head: s.classRank === 'none' ? '組分けは10月から' : CLASS_LABEL[s.classRank], text: `${s.classRank === 'none' ? '最初の組分け' : '次の見直し'}：${when}。決め手は舞台の順位ではなく、${rule}。` }
}

// 育成画面の「同期 ◯人」から開く板
// focus：開いたときに選んでおく人（名前のある席の id）。無ければ自分
export function RosterSheet({ state, focus }: { state: GameState; focus?: string }) {
  const view = useMemo(() => rosterView(state), [state])
  const [sel, setSel] = useState(() => view.named.find((n) => n.id === focus)?.no ?? view.me)
  const cell = view.cells[sel - 1]
  const named = view.named.find((n) => n.no === sel)
  const cls = classNote(state)
  return (
    <div className="roster">
      <div className="roster-count">
        <span>
          {ROSTER_SIZE}人 → <b>{view.left}人</b>
        </span>
        {view.freshCount > 0 && <span className="roster-fresh">先週 −{view.freshCount}人</span>}
      </div>
      <RosterGrid view={view} selected={sel} onSelect={setSel} />
      <div className="roster-detail" aria-live="polite">
        <b>
          {sel}番{named ? ` ${named.name}` : ''}
        </b>
        <span>{named ? `${named.note}${named.id === 'me' ? '' : `。${cellLine(cell)}`}` : cellLine(cell)}</span>
      </div>
      <div className="roster-names">
        {view.named.map((n) => (
          <button key={n.id} className={`roster-chip m-${n.mark}${n.out ? ' out' : ''}${n.no === sel ? ' on' : ''}`} onClick={() => setSel(n.no)}>
            {n.name}
          </button>
        ))}
      </div>
      <p className="roster-note">升目をタップすると、番号と辞めた週が出る。線は、週の変わり目に引かれる。</p>
      {/* 自動で開いたとき（focus あり。6月）は、上に案内が1つ出ている。組分けの話（10月から）は出さず、板を1画面に収める */}
      {!focus && (
        <div className="roster-class">
          <b>{cls.head}</b>
          <span>{cls.text}</span>
        </div>
      )}
    </div>
  )
}

// 卒業式で隣に座った人（卒業式の場面と同じ決め方：右隣は相方、左隣はいちばん仲のいい同期）。名簿の番号を添える
function gradSide(s: GameState, view: RosterView): string {
  const tag = (name: string) => {
    const seat = view.named.find((n) => n.name === name)
    return seat ? `${name}（${seat.no}番）` : name
  }
  const right = s.partner?.name
  const left = leftNeighbor(s)
  if (right && left) return `卒業式の両隣は、${tag(right)}と${tag(left)}。`
  if (right) return `卒業式の右隣は、${tag(right)}。左隣は、空いていた。`
  if (left) return `卒業式の左隣は、${tag(left)}。右隣は、空いていた。`
  return '卒業式の両隣は、空いていた。'
}

// 結果画面に出す、最後の名簿（1枚の絵）
export function RosterFinal({ state }: { state: GameState }) {
  const view = useMemo(() => rosterView(state), [state])
  const me = view.me
  const side = [me - 1, me + 1].map((no) => view.cells[no - 1])
  const both = side.every((c) => c.out)
  const line = both ? `入学式の両隣（${me - 1}番・${me + 1}番）には、線が引かれている。` : side.some((c) => c.out) ? `入学式の両隣は、${side.find((c) => !c.out)!.name ?? `${side.find((c) => !c.out)!.no}番`}だけが残った。` : '入学式の両隣は、ふたりとも残った。'
  return (
    <section className="card roster-final">
      <h2>最後の名簿</h2>
      <div className="roster-count">
        <span>
          {ROSTER_SIZE}人 → <b>{view.left}人</b>
        </span>
        <span className="roster-legend">
          <i className="rc m-me" />
          自分（{me}番）
        </span>
      </div>
      <RosterGrid view={view} />
      <div className="roster-keys">
        {view.named
          .filter((n) => n.mark === 'partner' || n.mark === 'rival')
          .map((n) => (
            <span key={n.id} className="roster-legend">
              <i className={`rc m-${n.mark}`} />
              {n.name}
            </span>
          ))}
        <span className="roster-legend">
          <i className="rc m-named" />
          名前を知っている同期
        </span>
        <span className="roster-legend">
          <i className="rc out" />
          辞めた
        </span>
      </div>
      <p className="roster-note">{line}</p>
      <p className="roster-note">{gradSide(state, view)}</p>
    </section>
  )
}

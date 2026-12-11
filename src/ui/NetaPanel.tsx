import { CARD_BY_ID, KATA_LABEL, usable } from '../game/data/cards'
import { nextStageOf, setNetaCard } from '../game/engine'
import { AUDIENCE_TASTE, NETA, SLOTS, SLOT_LABEL, cardRead, crowdKata, netaPoints } from '../game/neta'
import { scenePreview } from '../game/showcase'
import { STAGES } from '../game/stage'
import type { Card, GameState, StageKind } from '../game/types'
import { Bar } from './parts'

// 札の型と、今日（次）の客との相性。展開の札は練り具合も
function Marks({ state, card, kind }: { state: GameState; card: Card; kind?: StageKind }) {
  const r = cardRead(state, card, kind)
  return (
    <>
      <span className={`kata k-${card.kata}`}>{r.kata}</span>
      {r.fit && (
        <span className="fit" aria-label="客の好みに合う">
          ◎
        </span>
      )}
      {r.neri && <span className={`neri ${r.neri === '十八番' ? 'ohako' : ''}`}>{r.neri}</span>}
      {r.bored && <span className="warn-mark">飽き</span>}
    </>
  )
}

// ネタ帳。kind：今から立つ舞台（本番前の画面）。無ければ、次の舞台の客を目安に出す
export function NetaPanel({ state, editable, onChange, kind }: { state: GameState; editable: boolean; onChange: (s: GameState) => void; kind?: StageKind }) {
  const style = state.player.style
  const next = kind ? null : nextStageOf(state)
  const target = kind ?? next?.kind
  const taste = target ? AUDIENCE_TASTE[STAGES[target].audience] : null
  const pts = target ? netaPoints(state, target) : null
  return (
    <div className="neta">
      {taste && target && (
        <p className="neta-crowd">
          <b>{kind ? '今日の客' : `次の客（${next?.short}）`}</b>
          {taste.label}
        </p>
      )}
      {SLOTS.map((slot) => {
        const current = CARD_BY_ID[state.neta.cards[slot] ?? '']
        const owned = state.cards.map((id) => CARD_BY_ID[id]).filter((c) => usable(c, style) && c.slot === slot)
        return (
          <div key={slot} className="neta-slot">
            <div className="neta-slot-head">
              <span className="slot-label">{SLOT_LABEL[slot]}</span>
              <span>{current ? current.name : '（未定）'}</span>
              {current && <Marks state={state} card={current} kind={target} />}
            </div>
            {current && <p className="neta-blurb">{slot === 'tenkai' ? `題材：${cardRead(state, current).topic}。` : ''}{current.blurb}</p>}
            {editable && owned.length > 1 && (
              <div className="chips">
                {owned.map((c) => (
                  <button key={c.id} className={`chip ${c.id === current?.id ? 'on' : ''}`} onClick={() => onChange(setNetaCard(state, slot, c.id))}>
                    {c.name}
                    <Marks state={state} card={c} kind={target} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
      {kind && (
        <p className="neta-preview">
          <b>見せ場のお題</b>
          {scenePreview(state, kind)}
        </p>
      )}
      {pts && target && (
        <p className="neta-sum">
          札の点 {pts.total}
          <small>
            （素点{pts.base}
            {pts.fit ? `・相性＋${pts.fit}` : ''}
            {pts.neri ? `・練り＋${pts.neri}` : ''}
            {pts.bored ? `・飽き−${-pts.bored}` : ''}）
          </small>
        </p>
      )}
      <Bar label="完成度" value={state.neta.polish} tone={state.neta.polish < 30 ? 'warn' : 'good'} />
      <p className="small">
        ◎＝型が{target ? `${KATA_LABEL[crowdKata(target)]}好みの客` : '客の好み'}に合う札（1枚＋{NETA.fit}点。ツカミは最初、オチは最後の見せ場が決めやすくなる）。
      </p>
      <p className="small">展開の札は見せ場の題材。舞台にかけるたび練れて、{NETA.ohako}回で十八番。授業・寄席で2回続けると飽きられる。</p>
      <p className="small">完成度はネタ合わせで上がる。{editable ? `札を1枚替えるごとに−${NETA.swap}。` : '高いほど噛みにくく、ウケやすい。'}</p>
    </div>
  )
}

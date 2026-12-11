import { turnOf } from '../game/data/calendar'
import { CARD_BY_ID, KATA_LABEL, usable } from '../game/data/cards'
import { nextStageOf, setNetaCard } from '../game/engine'
import { AUDIENCE_TASTE, NETA, SLOTS, SLOT_LABEL, cardRead, crowdKata, netaPoints } from '../game/neta'
import { scenePreview, showcaseOutlook } from '../game/showcase'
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
  const firstStage = state.stageHistory.length === 0
  const next = kind ? null : nextStageOf(state)
  const target = kind ?? next?.kind
  const taste = target ? AUDIENCE_TASTE[STAGES[target].audience] : null
  const pts = target ? netaPoints(state, target) : null
  // 門出は予選と決勝で2本。同じ題材を続けると飽きられるので、前もって言う（育成画面のネタ帳と、予選の本番前）
  // 練る時間が残っているうちに出す（12月から）
  const twoTopics = target === 'grad_prelim' || (!kind && state.turn >= turnOf(12, 1) && state.turn <= turnOf(2, 2))
  const outlook = kind ? showcaseOutlook(state, kind) : null
  return (
    <div className="neta">
      {taste && target && (
        <p className="neta-crowd">
          <b>{kind ? '今日の客' : `次の客（${next?.short}）`}</b>
          {taste.label}
        </p>
      )}
      {twoTopics && <p className="neta-two">2月の門出は、予選と決勝の2本。同じ題材を続けると飽きられる。展開の札は2つ要る。</p>}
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
          {outlook && <span className="neta-outlook">見通し：{outlook}</span>}
        </p>
      )}
      {pts && target && (
        <p className="neta-sum">
          札の点 {pts.total}
          <small>
            （素点{pts.base}
            {pts.fit ? `・客の好み＋${pts.fit}` : ''}
            {pts.neri ? `・練り＋${pts.neri}` : ''}
            {pts.bored ? `・飽き−${-pts.bored}` : ''}）
          </small>
        </p>
      )}
      <Bar label="完成度" value={state.neta.polish} tone={state.neta.polish < 30 ? 'warn' : 'good'} />
      <p className="small">
        ◎＝{target ? `${KATA_LABEL[crowdKata(target)]}好みの客` : '客の好み'}に型が合う札。{editable ? `札を替えると完成度が下がる（展開 −${NETA.swap}、ツカミ・オチ −${NETA.swapSide}）。` : '完成度は、高いほど噛みにくく、ウケやすい。'}
      </p>
      {/* 細かい決まりは畳んでおく（本番前の画面を長くしない）。練り・十八番・飽きは、初めての舞台では出さない（飽きが起きるのは2回目から） */}
      <details className="neta-rules">
        <summary>札の決まり</summary>
        <p className="small">
          ◎の札は、展開が＋{NETA.fitTenkai}点、ツカミとオチが＋{NETA.fit}点。ツカミは最初、オチは最後の見せ場が決めやすくなる。
        </p>
        {!firstStage && <p className="small">展開の札は見せ場の題材。舞台にかけるたび練れて、{NETA.ohako}回で十八番。授業・寄席で2回続けると飽きられる。</p>}
        <p className="small">完成度はネタ合わせで上がる。高いほど噛みにくく、ウケやすい。</p>
      </details>
    </div>
  )
}

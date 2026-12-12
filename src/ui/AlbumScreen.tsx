import { KIND_ORDER, KIWAMI_HINT, RIVAL_ENDINGS, ROUTES, type Album } from '../game/album'
import { ALBUM_SKILLS } from '../game/data/skills'
import { CAREERS, CAREER_SCENES, openCareers } from '../game/careers'
import { SkillBadge } from './parts'
import { portrait } from './art'

// アルバムの丸い写真。まだ見ていない人は黒い影にする
const CAREER_FACE: Record<string, string> = { fresh: 'hero_m', circle: 'hero_f_circle', salaryman: 'hero_m_salaryman' }
function Face({ chara, locked }: { chara: string; locked: boolean }) {
  const src = portrait(chara, locked ? 'normal' : 'smile')
  if (!src) return null
  return (
    <span className={`album-face ${locked ? 'locked' : ''}`} aria-hidden="true">
      <img src={src} alt="" draggable={false} />
    </span>
  )
}

// 卒業アルバム。見たもの・取ったものを周をまたいで並べ、まだのところは伏せて数だけ見せる
export function AlbumScreen({ album, onBack }: { album: Album; onBack: () => void }) {
  const picks = album.careerPicks ?? []
  const pickCount = CAREER_SCENES.reduce((a, c) => a + c.choices, 0)
  const total = ALBUM_SKILLS.length + ROUTES.length + RIVAL_ENDINGS.length + CAREERS.length + pickCount
  const have = album.skills.length + album.routes.length + album.rivals.length + album.careers.length + picks.length
  const seenOf = (key: string) => picks.filter((p) => p.startsWith(`${key}:`)).length
  return (
    <div className="screen album">
      <header className="screen-head">
        <button className="link" onClick={onBack}>
          ← 戻る
        </button>
      </header>
      <section className="card">
        <div className="small">大笑芸能学院</div>
        <h2>卒業アルバム</h2>
        <dl className="result-facts">
          <dt>卒業した回数</dt>
          <dd>{album.runs}回</dd>
          <dt>いちばん良い評価</dt>
          <dd>{album.bestRank ? `${album.bestRank}${album.bestScore !== undefined ? `（${album.bestScore}点）` : ''}` : '-'}</dd>
          <dt>卒業大会</dt>
          <dd>{album.bestGrad ? (album.bestGrad === 1 ? '優勝（卒業総代）' : `${album.bestGrad}位`) : '-'}</dd>
          <dt>埋めた数</dt>
          <dd>
            {have} / {total}
          </dd>
        </dl>
      </section>

      <section className="card">
        <h2>経歴</h2>
        {/* 顔と札を1組ずつ並べる（どの顔がどの経歴かが分かるように）。まだ卒業していない経歴は影 */}
        <ul className="album-list album-careers">
          {CAREERS.map((c, i) => {
            const open = openCareers(album.runs).includes(c.id)
            const done = album.careers.includes(c.id)
            return (
              <li key={c.id} className={done ? '' : 'locked'}>
                <Face chara={CAREER_FACE[c.id] ?? 'hero_m'} locked={!done} />
                <span>{!open ? `？？？（あと${i - album.runs}回卒業すると）` : done ? `${c.label}（卒業済み）` : `${c.label}（まだ）`}</span>
              </li>
            )
          })}
        </ul>
        {/* 経歴だけの場面。選んだ道の数を出し、まだ一度も見ていない場面は名前を伏せる */}
        {CAREERS.filter((c) => CAREER_SCENES.some((x) => x.career === c.id)).map((c) => {
          const list = CAREER_SCENES.filter((x) => x.career === c.id)
          const seen = list.reduce((a, x) => a + seenOf(x.key), 0)
          const all = list.reduce((a, x) => a + x.choices, 0)
          return (
            <div key={c.id} className="album-group">
              <h3>
                {c.label}の場面
                <span className="small">
                  選んだ道 {seen} / {all}
                </span>
              </h3>
              <ul className="album-list">
                {list.map((x) => (
                  <li key={x.key} className={seenOf(x.key) ? '' : 'locked'}>
                    {seenOf(x.key) ? `${x.title}（${seenOf(x.key)} / ${x.choices}）` : '？？？'}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </section>

      <section className="card">
        <h2>同期の結末</h2>
        {(['mido', 'makabe'] as const).map((r) => {
          const list = RIVAL_ENDINGS.filter((e) => e.rival === r)
          const seen = list.filter((e) => album.rivals.includes(e.id)).length
          return (
            <div key={r} className="album-group">
              <h3>
                <Face chara={r === 'mido' ? 'rival1' : 'rival2'} locked={!seen} />
                {r === 'mido' ? '御堂' : '真壁'}
                <span className="small">
                  {seen} / {list.length}
                  {!seen && (r === 'mido' ? '（漫才で入学すると）' : '（コントで入学すると）')}
                </span>
              </h3>
              <ul className="album-list">
                {list.map((e) => (
                  <li key={e.id} className={album.rivals.includes(e.id) ? '' : 'locked'}>
                    {album.rivals.includes(e.id) ? e.name : '？？？'}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </section>

      <section className="card">
        <h2>芸人1年目</h2>
        <ul className="album-list">
          {ROUTES.map((r) => (
            <li key={r} className={album.routes.includes(r) ? '' : 'locked'}>
              {album.routes.includes(r) ? r : '？？？'}
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>特殊能力</h2>
        {KIND_ORDER.map(({ kind, label }) => {
          const list = ALBUM_SKILLS.filter((d) => d.kind === kind)
          const got = list.filter((d) => album.skills.includes(d.id))
          return (
            <div key={kind} className="album-group">
              <h3>
                {label}
                <span className="small">
                  {got.length} / {list.length}
                </span>
              </h3>
              <div className="skills">
                {list.map((d) =>
                  album.skills.includes(d.id) ? (
                    <SkillBadge key={d.id} id={d.id} />
                  ) : (
                    <span key={d.id} className="skill skill-locked">
                      ？？？
                    </span>
                  ),
                )}
              </div>
              {kind === 'kiwami' && got.length < list.length && (
                <ul className="album-hints">
                  {list
                    .filter((d) => !album.skills.includes(d.id))
                    .map((d) => (
                      <li key={d.id}>{KIWAMI_HINT[d.id]}</li>
                    ))}
                </ul>
              )}
            </div>
          )
        })}
      </section>

      <button className="big" onClick={onBack}>
        戻る
      </button>
    </div>
  )
}

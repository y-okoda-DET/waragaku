// 次の入学への誘い。結果画面の最後に、まだ見ていない道を1〜2行で出す
// 卒業アルバムの記録（卒業した芸風・経歴・相方・ライバルの結末）から、いちばん誘いになるものを選ぶ
// 文は短く。名前と入口だけを言い、結末は言わない
import { KIWAMI_HINT, RIVAL_ENDINGS, type Album } from './album'
import { CAREERS, openCareers } from './careers'
import type { GameState } from './types'

// 相方見つけ会で組める4人（佐倉は大学お笑いの経歴でだけ組む）
const CANDIDATES = ['向井', '堂島', '岸辺', '早瀬']

export const INVITE = {
  circle: '大学お笑いで入学すると、相方は最初から隣にいる。組んで5年目の佐倉。',
  salaryman: '元会社員で入学すると、28歳。同期はほとんど年下で、つい敬語が出る。',
  conte: 'コントで入学すると、同期に真壁がいる。あいつは、しゃべらない。',
  manzai: '漫才で入学すると、同期に御堂がいる。あいつのネタは、正しい。',
  pin: '次は、右隣に誰かを座らせる。',
  partner: '相方見つけ会で別の人に手を挙げると、最後の通しが変わる。',
  solo: '2月の最後の週に、ひとりで立つ道もある。',
  rival: (name: string, left: number) => `${name}との結末は、あと${left}つある。`,
  kiwami: (left: number) => `極みは、あと${left}つ残っている。`,
  done: '見られる道は、全部見た。それでも4月になれば、同期はまた300人いる。',
}

// album は、この卒業を書き込んだあとの記録。古い記録（芸風・相方を持たない）でも、この周のぶんは state から足す
export function nextInvite(album: Album, s: GameState): string[] {
  const styles = new Set<string>([...album.styles, s.player.style])
  // 古い記録は、見た結末からも芸風が分かる（御堂の結末＝漫才、真壁の結末＝コント）
  if (album.rivals.some((r) => r.startsWith('mido'))) styles.add('manzai')
  if (album.rivals.some((r) => r.startsWith('makabe'))) styles.add('conte')
  const partners = new Set<string>([...album.partners, s.partner?.name ?? 'pin'])
  const careers = new Set<string>([...album.careers, s.player.background])
  const open = openCareers(Math.max(1, album.runs))
  const out: string[] = []
  const add = (line: string) => {
    if (out.length < 2 && !out.includes(line)) out.push(line)
  }
  // 0. ピンで卒業した周は、まず「次は相方と」
  if (!s.partner) add(INVITE.pin)
  // 1. 開いているのに、まだ卒業していない経歴（開いたばかりの経歴がいちばん上）
  const fresh = [...CAREERS].reverse().find((c) => open.includes(c.id) && !careers.has(c.id))
  if (fresh?.id === 'circle') add(INVITE.circle)
  if (fresh?.id === 'salaryman') add(INVITE.salaryman)
  // 2. まだ卒業していない芸風（ライバルが替わる）
  if (!styles.has('conte')) add(INVITE.conte)
  if (!styles.has('manzai')) add(INVITE.manzai)
  // 3. まだ隣で卒業していない相方がいる
  if (CANDIDATES.some((n) => !partners.has(n))) add(INVITE.partner)
  // 4. 見たライバルの、まだ見ていない結末
  for (const [id, name] of [['mido', '御堂'], ['makabe', '真壁']] as const) {
    const all = RIVAL_ENDINGS.filter((e) => e.rival === id)
    const seen = all.filter((e) => album.rivals.includes(e.id)).length
    if (styles.has(id === 'mido' ? 'manzai' : 'conte') && seen < all.length) add(INVITE.rival(name, all.length - seen))
  }
  // 5. ピンで卒業したことがない
  if (!partners.has('pin')) add(INVITE.solo)
  // 6. 取っていない極み
  const kiwami = Object.keys(KIWAMI_HINT).filter((id) => !album.skills.includes(id)).length
  if (kiwami > 0) add(INVITE.kiwami(kiwami))
  return out.length ? out : [INVITE.done]
}

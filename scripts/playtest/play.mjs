// ワラガクを最初から最後まで自動で遊び、画面の写真と台本の記録を残す
// 使い方: node play.mjs <出力先> career=fresh|circle|salaryman style=manzai|conte gender=male|female role=boke|tsukkomi skill=good|mid|poor choice=first|last|random|rotate plan=balanced|lazy|social neta=auto|keep|always url=http://localhost:4173/ shots=160 w=390 h=844 stop=<turn>
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const out = process.argv[2]
const opt = Object.fromEntries(process.argv.slice(3).map((a) => a.split('=')))
const O = { career: 'fresh', style: 'manzai', gender: 'male', role: 'boke', skill: 'good', choice: 'rotate', plan: 'balanced', url: 'http://localhost:4173/', shots: '460', w: '390', h: '844', stop: '999', name: '山田 一平', call: 'ヤマちゃん', dpr: '2', ...opt }
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: +O.w, height: +O.h }, deviceScaleFactor: +O.dpr, locale: 'ja-JP' })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()))
let n = 0
const log = []
const t0 = Date.now()
const shoot = async (name, full = false) => {
  if (n >= +O.shots) return
  n++
  const f = `${String(n).padStart(3, '0')}_${name.replace(/[\\/:*?"<>|\s]/g, '_').slice(0, 40)}.png`
  await page.screenshot({ path: path.join(out, f), fullPage: full })
  log.push(`[画面 ${f}]`)
}
await page.exposeBinding('__shot', async (_s, name, full) => shoot(name, full))
await page.exposeBinding('__log', async (_s, line) => void log.push(line))
await page.goto(O.url)
await page.evaluate((runs) => { localStorage.clear(); if (runs) localStorage.setItem('lough-academy-album-v1', JSON.stringify({ runs, skills: [], routes: [], rivals: [], careers: [], careerPicks: [], keys: [] })) }, O.career === 'fresh' ? +(O.runs ?? 0) : 2)
await page.reload()
await page.waitForSelector('.title')
await page.waitForTimeout(600)
await shoot('title')
await page.click('text=入学する')
await page.click('.save-notice') // セーブの注意（黒い画面）を読んで進む
await page.waitForSelector('text=入学願書')
await page.fill('input >> nth=0', O.name)
await page.fill('input >> nth=1', O.call)
const careerLabel = { fresh: '高校卒業', circle: '大学お笑い', salaryman: '元会社員' }[O.career]
const cb = page.locator('.career-pick button', { hasText: careerLabel })
if (await cb.count()) await cb.first().click()
await page.click(`.gender-pick button[aria-label="${O.gender === 'male' ? '男性' : '女性'}"]`)
await page.click(`text=${O.role === 'boke' ? 'ボケ' : 'ツッコミ'} >> nth=0`)
await page.click(O.style === 'manzai' ? 'text=漫才をやりたい' : 'text=コントをやりたい')
await page.waitForTimeout(300)
await shoot('create', true)
await page.click('text=願書を出す')

// ページの中で動くボット
await page.evaluate((O) => {
  const q = (s, r = document) => r.querySelector(s)
  const qa = (s, r = document) => [...r.querySelectorAll(s)]
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const state = () => {
    for (const k of Object.keys(localStorage)) { try { const v = JSON.parse(localStorage.getItem(k)); if (v && v.player && v.stats) return v } catch { /* */ } }
    return null
  }
  const seen = new Set()
  const shotOnce = async (sig, name, full) => { if (seen.has(sig)) return; seen.add(sig); await sleep(120); await window.__shot(name, full) }
  let choiceN = 0, taps = 0, lastLine = '', weekN = 0, stageN = 0
  const pick = (n) => { choiceN++; return O.choice === 'first' ? 0 : O.choice === 'last' ? n - 1 : O.choice === 'random' ? Math.floor(Math.random() * n) : choiceN % n }
  const click = (el) => { taps++; el.click() }
  const raf = () => new Promise((r) => requestAnimationFrame(r))
  async function timing(btn) {
    // 針が赤い帯に入ったら押す
    const end = Date.now() + 15000
    while (Date.now() < end && document.contains(btn)) {
      const z = q('.sc-zone.great'), nd = q('.sc-needle')
      if (z && nd) {
        const a = parseFloat(z.style.left), w = parseFloat(z.style.width), x = parseFloat(nd.style.left)
        const lo = O.skill === 'good' ? a + w * 0.2 : O.skill === 'mid' ? a - w * 0.6 : a - w * 2
        if (!/聞いて/.test(q('.sc-help')?.textContent ?? '') && x >= lo && (O.skill !== 'poor' || Math.random() < 0.05)) { click(btn); return }
      }
      await raf()
    }
  }
  async function hold(btn) {
    const end = Date.now() + 30000
    let down = false
    while (Date.now() < end && document.contains(btn)) {
      const z = q('.sc-zone.great'), nd = q('.sc-needle')
      if (z && nd) {
        const c = parseFloat(z.style.left) + parseFloat(z.style.width) / 2, x = parseFloat(nd.style.left)
        const want = O.skill === 'poor' ? Math.random() < 0.5 : x < c
        if (want !== down) { down = want; btn.dispatchEvent(new PointerEvent(want ? 'pointerdown' : 'pointerup', { bubbles: true })) }
      }
      await raf()
    }
  }
  async function step() {
    const cur = q('.week-curtain')
    if (cur) { await shotOnce('curtain' + (weekN % 12), 'weekcard'); click(cur); return }
    const modal = q('.modal-backdrop .primary')
    if (modal) { await shotOnce('modal:' + q('.modal h2')?.textContent, 'modal_' + q('.modal h2')?.textContent); click(modal); return }
    const sc = q('.screen')
    if (!sc) return
    const st = state()
    if (st && st.phase === 'result') { window.__botDone = 'result'; return }
    if (st && st.turn >= +O.stop && sc.classList.contains('week')) { window.__botDone = 'stop'; return }
    if (sc.classList.contains('adv')) {
      const title = q('.studio-title')?.textContent ?? ''
      const after = q('.adv-after')
      if (after) {
        const input = q('input', after)
        if (input) {
          await shotOnce('input:' + title, 'input_' + title)
          const chips = qa('.chip', after)
          click(chips[pick(chips.length)]); await sleep(60)
          await window.__log(`  ［入力］${q('input', after).value}`)
          click(q('.primary', after)); return
        }
        const opts = qa('.option', after)
        const ok = opts.filter((o) => !o.disabled)
        await shotOnce('choice:' + title + opts.length, 'choice_' + title)
        await window.__log(opts.map((o, i) => `  ［選択肢${i + 1}${o.disabled ? '・選べない' : ''}］${o.textContent}`).join('\n'))
        const c = ok[pick(ok.length)]
        await window.__log(`  → 選んだ：${c.textContent}`)
        click(c); return
      }
      const box = q('.adv-box')
      if (!q('.adv-next')) { click(box); await sleep(15); if (!q('.adv-next') && !q('.adv-after')) return }
      const name = q('.adv-name')?.textContent ?? ''
      const text = (q('.adv-text')?.textContent ?? '')
      const cast = qa('.adv-cast figcaption').map((f) => f.textContent).join(',')
      const date = q('.adv-date')?.textContent ?? ''
      if (text !== lastLine) {
        lastLine = text
        await window.__log(`${date}《${title}》${cast ? '〔' + cast + '〕' : ''} ${name ? name + '：' : ''}${text}`)
      }
      const exprs = qa('.adv-cast img').map((i) => (i.src || '').slice(-28)).join(',')
      await shotOnce('adv:' + title + '|' + cast, 'adv_' + title)
      if (/爆笑|素顔/.test(exprs)) await shotOnce('expr:' + exprs, 'expr_' + title)
      click(box); return
    }
    if (sc.classList.contains('week')) {
      if (!st) return
      const tab = q('.steps .on')?.textContent ?? ''
      // 「バイトしかない」週は夜のタブから開く。週の見出しは、その週を最初に見たときに1回だけ書く
      const newWeek = window.__weekTurn !== st.turn
      if (newWeek) {
        window.__weekTurn = st.turn
        weekN++
        await window.__log(`\n===== ${q('.week-head .date')?.textContent} ｜ ${q('.week-sub')?.textContent} ｜ ${q('.money')?.textContent} ｜ 体調${Math.round(st.condition)} やる気${Math.round(st.motivation)} ｜ ${qa('.stat').map((e) => e.textContent).join(' ')} ｜ ネタ${Math.round(st.neta.polish)} ｜ 相方${st.partner ? st.partner.name + st.partner.bond : 'なし'} =====`)
        if (weekN <= 3 || weekN % 6 === 0) await shotOnce('week' + weekN, 'week_' + q('.week-head .date')?.textContent)
        // 数週に一度、育成画面からネタ帳を開いて中身を記録する（札の読み・次の客・完成度）
        if (weekN > 2 && weekN % 5 === 0) { const b = qa('.stat-row button').find((x) => x.textContent.startsWith('ネタ帳')); if (b) { click(b); await sleep(150); await window.__log(`  ［ネタ帳（育成画面）］${q('.modal')?.innerText.replace(/\n+/g, ' ／ ').slice(0, 900)}`); await window.__shot('neta_sheet_w' + weekN, true); click(q('.modal .primary')); await sleep(80) } }
        if (weekN === 2) { for (const b of qa('.stat-row button')) { click(b); await sleep(150); await window.__shot('sheet_' + b.textContent); click(q('.modal .primary')); await sleep(80) } }
      }
      if (tab.includes('昼')) {
        const t = st.turn
        let want
        const cyc = { balanced: ['ネタ作り', 'ネタ合わせ', '自主練', '自主ライブに出る', 'ネタ合わせ', '先輩ライブの手伝い', 'ネタ作り', 'ライブを観に行く'], lazy: ['休む', 'バイト', 'ネタ作り', 'バイト', 'ライブを観に行く', '休む', 'ネタ合わせ', 'バイト'], social: ['先輩ライブの手伝い', 'ネタ合わせ', '自主ライブに出る', 'ネタ作り', '先輩ライブの手伝い', 'ネタ合わせ', '自主練', '自主ライブに出る'] }[O.plan]
        want = cyc[t % cyc.length]
        if (st.condition < 35 && (st.counters?.rest ?? 0) < 6) want = '休む'
        else if (st.money < 21000) want = 'バイト'
        const tiles = qa('.tiles .tile')
        let tile = tiles.find((x) => q('.tile-name', x)?.textContent === want && !x.disabled) ?? tiles.find((x) => !x.disabled)
        if (tile && (!tile.classList.contains('on') || want === '自主練')) { click(tile); await sleep(40) }
        if (weekN === 3) await window.__shot('week_day_selected')
        click(q('.sticky')); await sleep(40)
        return
      }
      // 夜
      const tiles = qa('.tiles .tile')
      const t = st.turn
      const nomi = tiles.filter((x) => /の飲みへ/.test(x.textContent) && !/同期/.test(x.textContent) && !x.disabled)
      const cycN = { balanced: ['nomi', 'ネタ帳を書く', '早く寝る', 'nomi', 'ネタ帳を書く', '同期と集まる', '早く寝る', '実家に電話', 'エゴサする'], lazy: ['早く寝る', 'エゴサする', '同期と集まる', '早く寝る'], social: ['nomi', 'nomi', '同期と集まる', 'ネタ帳を書く', '早く寝る'] }[O.plan]
      let want = cycN[t % cycN.length]
      if (st.condition < 45) want = '早く寝る'
      let tile = want === 'nomi' ? nomi[Math.floor(t / 3) % Math.max(1, nomi.length)] : tiles.find((x) => q('.tile-name', x)?.textContent === want && !x.disabled)
      tile = tile ?? tiles.find((x) => q('.tile-name', x)?.textContent === '早く寝る')
      if (!tile.classList.contains('on')) { click(tile); await sleep(40) }
      if (weekN === 3) await window.__shot('week_night_selected')
      await window.__log(`  ［予定］${q('.sticky .go-sub')?.textContent}`)
      click(q('.sticky')); return
    }
    // 舞台
    const scopt = qa('.sc-opt')
    if (scopt.length) {
      await shotOnce('scopt:' + q('.studio-title')?.textContent + q('.sc-steps .on')?.textContent, 'showcase_word')
      await window.__log(`  ［見せ場］${q('.sc-bubble')?.textContent} ／ ${qa('.sc-read span').map((x) => x.textContent).join('・')}\n` + scopt.map((o, i) => `    (${i + 1}) ${o.textContent}`).join('\n'))
      const hint = scopt.find((o) => o.classList.contains('hint'))
      const c = O.skill !== 'poor' && hint ? hint : scopt[O.skill === 'good' ? choiceN++ % scopt.length : Math.floor(Math.random() * scopt.length)]
      click(c); await sleep(200)
      await window.__log(`    → ${c.textContent} ⇒ ${q('.sc-outcome')?.textContent ?? ''} ${q('.sc-react')?.textContent ?? ''}`)
      await shotOnce('scres:' + q('.sc-outcome')?.className + q('.studio-title')?.textContent, 'showcase_result')
      return
    }
    const tap = q('.sc-tap')
    if (tap) {
      const kind = tap.textContent
      await shotOnce('sctap:' + kind + q('.studio-title')?.textContent, 'showcase_' + kind)
      await window.__log(`  ［見せ場・${kind}］${q('.sc-bubble')?.textContent}`)
      if (/長押し/.test(kind)) await hold(tap); else await timing(tap)
      await sleep(250)
      await window.__log(`    ⇒ ${q('.sc-answer')?.textContent ?? ''} ${q('.sc-outcome')?.textContent ?? ''}`)
      await shotOnce('scres2:' + kind + q('.sc-outcome')?.className + q('.studio-title')?.textContent, 'showcase_result')
      return
    }
    if (q('.stage-result')) {
      await sleep(300)
      await window.__log(`  ［舞台の結果］${q('.stage-result')?.innerText.replace(/\n+/g, ' ／ ')}`)
      await window.__shot('stage_result_' + q('.studio-title')?.textContent, true)
    } else if (sc.classList.contains('event') && !sc.classList.contains('showcase')) {
      await window.__log(`  ［本番前］${sc.innerText.replace(/\n+/g, ' ／ ').slice(0, 900)}`)
      await window.__shot('stage_intro_' + (q('h1')?.textContent ?? ''), true)
      // ネタ帳を組み替える（neta=keep で何もしない）。good は毎回、mid は2回に1回、poor は4回に1回だけ開く。
      // 開いたら、枠ごとに「◎（客の好みに合う）で、飽きの付いていない札」を選ぶ。展開に◎が無ければ、いまの札が飽きられているときだけ別の札に替える
      stageN++
      const every = O.neta === 'keep' ? 0 : O.neta === 'always' ? 1 : O.skill === 'good' ? 1 : O.skill === 'mid' ? 2 : 4
      const toggle = qa('button.link').find((x) => x.textContent === '組み替える')
      if (every && toggle && stageN % every === 0) {
        click(toggle); await sleep(120)
        const before = qa('.neta-slot-head').map((h) => h.textContent).join(' ｜ ')
        for (let i = 0; i < 3; i++) {
          const slot = () => qa('.neta-slot')[i]
          const chips = qa('.chip', slot())
          if (!chips.length) continue
          const on = chips.find((c) => c.classList.contains('on'))
          const good = (c) => q('.fit', c) && !q('.warn-mark', c)
          let want = good(on) ? on : chips.find(good)
          if (!want && on && q('.warn-mark', on)) want = chips.find((c) => c !== on && !q('.warn-mark', c))
          if (want && want !== on) { click(want); await sleep(120) }
        }
        const after = qa('.neta-slot-head').map((h) => h.textContent).join(' ｜ ')
        await window.__log(`  ［ネタ帳］持ち札：${qa('.neta-slot').map((s) => qa('.chip', s).map((c) => c.textContent).join('、')).join(' ／ ')}\n    組む前：${before}\n    組んだ後：${after}\n    ${q('.neta-preview')?.textContent ?? ''} ｜ ${q('.neta-sum')?.textContent ?? ''}`)
        await window.__shot('neta_edit_' + (q('h1')?.textContent ?? ''), true)
        click(qa('button.link').find((x) => x.textContent === '決めた')); await sleep(120)
        await window.__shot('stage_intro_after_' + (q('h1')?.textContent ?? ''), true)
      }
    } else if (q('.conte-beats')) {
      await window.__log(`    ⇒ ${q('.conte-beats')?.innerText.replace(/\n+/g, ' ')} ${q('.sc-outcome')?.textContent}`)
      await shotOnce('conte-end' + q('.sc-outcome')?.className, 'conte_end')
    }
    const b = qa('button.primary').find((x) => !x.disabled && x.offsetParent !== null)
    if (b) click(b)
  }
  window.__botDone = null
  window.__taps = () => taps
  ;(async () => {
    while (!window.__botDone) {
      try { await step() } catch (e) { await window.__log('BOT ERROR ' + e.message); await sleep(200) }
      await sleep(12)
    }
  })()
}, O)

// 終わるまで待つ（止まったら写真を撮って抜ける）
let lastTaps = -1, still = 0
for (;;) {
  await page.waitForTimeout(1500)
  const { done, taps } = await page.evaluate(() => ({ done: window.__botDone, taps: window.__taps() }))
  if (done) break
  if (taps === lastTaps) { if (++still > 20) { n = Math.min(n, +O.shots - 1); await shoot('STUCK', true); log.push('!!! 止まった'); break } } else still = 0
  lastTaps = taps
  if (Date.now() - t0 > 25 * 60000) { log.push('!!! 時間切れ'); break }
}
const taps = await page.evaluate(() => window.__taps())
// 結果画面
const done = await page.evaluate(() => window.__botDone)
if (done === 'result') {
  n = Math.min(n, +O.shots - 12)
  await page.waitForTimeout(800)
  await shoot('result_top', true)
  for (let i = 0; i < 40; i++) {
    const b = page.locator('button.primary:not(.big)')
    if (!(await b.count())) break
    await b.first().click()
    await page.waitForTimeout(120)
  }
  await page.waitForTimeout(2500)
  await shoot('result_all', true)
  log.push('\n===== 結果画面 =====\n' + (await page.innerText('.screen')))
  const img = await page.locator('img.share-card').getAttribute('src').catch(() => null)
  if (img && img.startsWith('data:')) fs.writeFileSync(path.join(out, 'share_card.png'), Buffer.from(img.split(',')[1], 'base64'))
  else if (img) { const b64 = await page.evaluate(async (u) => { const r = await fetch(u); const b = await r.blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b) }) }, img); fs.writeFileSync(path.join(out, 'share_card.png'), Buffer.from(b64.split(',')[1], 'base64')) }
  await page.click('text=卒業アルバムを見る')
  await page.waitForTimeout(500)
  await shoot('album', true)
  log.push('\n===== 卒業アルバム =====\n' + (await page.innerText('.screen')))
}
const finalState = await page.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const v = JSON.parse(localStorage.getItem(k)); if (v && v.player && v.stats) return v } catch { /* */ } } return null })
fs.writeFileSync(path.join(out, 'transcript.txt'), `設定: ${JSON.stringify(O)}\nタップ数: ${taps} ／ 所要: ${Math.round((Date.now() - t0) / 1000)}秒 ／ 終わり方: ${done}\nエラー: ${errors.length ? errors.join('\n') : 'なし'}\n\n` + log.join('\n'))
if (finalState) fs.writeFileSync(path.join(out, 'final_state.json'), JSON.stringify(finalState, null, 1))
console.log(out, 'done=' + done, 'taps=' + taps, 'shots=' + n, 'errors=' + errors.length, Math.round((Date.now() - t0) / 1000) + 's')
await browser.close()

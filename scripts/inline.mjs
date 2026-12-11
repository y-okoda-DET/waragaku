import fs from 'node:fs'
import path from 'node:path'
const dist = process.argv[2], out = process.argv[3]
const assets = path.join(dist, 'assets')
const files = fs.readdirSync(assets)
const css = files.filter(f => f.endsWith('.css')).map(f => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n')
const js = files.filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n').replace(/<\/script/gi, '<\\/script')
const dark = `--bg:#1b1714;--card:#26201c;--ink:#f2e9dc;--sub:#b3a493;--line:#3b322b;--accent:#e0604a;--skin:#e6c3a3;--buki:#6ea4dc;--kuse:#d08a62;--kiwami:#e2b53e;color-scheme:dark`
const extra = `.screen{padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
.title{min-height:90svh}
.sticky{bottom:calc(12px + env(safe-area-inset-bottom,0px))}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`
const html = `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="description" content="同期300人。卒業するころ、両隣はいなくなっている。お笑い養成所の1年を過ごす育成シミュレーション。">
<title>ワラガク！ とあるお笑い養成所の一年</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@500;700;800;900&family=Dela+Gothic+One&display=swap" media="print" onload="this.media='all'">
<meta name="claude:viewport-fit-sides" content="cover">
<style>${css}
${extra}</style>
<div id="root"><p style="margin:40vh 24px 0;text-align:center;font:700 16px/1.8 sans-serif;color:#1b1714">ワラガク！<br>読み込んでいます……<br><small style="font-weight:400">（絵を1つのファイルにまとめているので、回線によっては1分ほどかかります）</small></p></div>
<script type="module">${js}</script>
`
fs.writeFileSync(out, html)
console.log(out, (html.length/1024).toFixed(0)+'KB')

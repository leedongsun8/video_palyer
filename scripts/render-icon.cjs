// build/icon.svg → build/icon.png (512x512) 변환. 아이콘을 바꾼 뒤 `npm run icon` 으로 실행.
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const SIZE = 512
const svg = readFileSync(join(__dirname, '../build/icon.svg'), 'utf8')

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true }
  })
  const html = `<html><body style="margin:0;background:transparent">${svg.replace(
    '<svg ',
    `<svg style="display:block;width:${SIZE}px;height:${SIZE}px" `
  )}</body></html>`
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await new Promise((r) => setTimeout(r, 300))
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: SIZE, height: SIZE })
  writeFileSync(join(__dirname, '../build/icon.png'), image.resize({ width: SIZE, height: SIZE }).toPNG())
  console.log('build/icon.png written')
  app.quit()
})

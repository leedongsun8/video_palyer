import { execFile } from 'node:child_process'
import type { BrowserWindow } from 'electron'

/** mpv 자식 창을 Chromium 아래에 두고, 형제 창끼리 그리기가 겹치지 않게 한다 */
const STACK_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class SageStack {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr hWndParent, EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  const int GWL_STYLE = -16;
  const int WS_CLIPSIBLINGS = 0x04000000;
  const int WS_CLIPCHILDREN = 0x02000000;
  const uint SWP_NOSIZE = 0x0001;
  const uint SWP_NOMOVE = 0x0002;
  const uint SWP_NOZORDER = 0x0004;
  const uint SWP_NOACTIVATE = 0x0010;
  const uint SWP_FRAMECHANGED = 0x0020;
  static readonly IntPtr HWND_TOP = IntPtr.Zero;
  static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
  static void Clip(IntPtr hwnd, bool children) {
    int style = GetWindowLong(hwnd, GWL_STYLE);
    int next = style | WS_CLIPSIBLINGS | (children ? WS_CLIPCHILDREN : 0);
    if (next == style) return;
    SetWindowLong(hwnd, GWL_STYLE, next);
    SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
  }
  public static string Fix(long parentValue) {
    IntPtr parent = new IntPtr(parentValue);
    var kids = new List<string>();
    IntPtr mpv = IntPtr.Zero;
    var chrome = new List<IntPtr>();
    Clip(parent, true);
    EnumChildWindows(parent, (h, l) => {
      var sb = new StringBuilder(256);
      GetClassName(h, sb, sb.Capacity);
      string cls = sb.ToString();
      kids.Add(cls);
      Clip(h, false);
      if (cls == "mpv") mpv = h;
      if (cls == "Chrome_RenderWidgetHostHWND") chrome.Add(h);
      return true;
    }, IntPtr.Zero);
    if (mpv != IntPtr.Zero) SetWindowPos(mpv, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
    foreach (IntPtr hwnd in chrome) SetWindowPos(hwnd, HWND_TOP, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
    return "mpv=" + (mpv != IntPtr.Zero ? "1" : "0") + " kids=" + string.Join(",", kids);
  }
}
"@
[SageStack]::Fix([int64]$args[0])
`

export function nativeHandle(win: BrowserWindow): string {
  const buf = win.getNativeWindowHandle()
  if (buf.length >= 8) return buf.readBigUInt64LE(0).toString()
  return String(buf.readUInt32LE(0))
}

/** Windows에서만 동작한다. mpv 창이 아직 없으면 mpv=0을 돌려준다 */
export function stackVideoUnderUi(win: BrowserWindow): Promise<string> {
  if (process.platform !== 'win32' || win.isDestroyed()) return Promise.resolve('skip')
  const hwnd = nativeHandle(win)
  if (!/^\d+$/.test(hwnd)) return Promise.resolve('bad-handle')
  // -Command 뒤에 붙인 값은 $args로 안 넘어가는 PowerShell이 있어 숫자 핸들을 직접 넣는다
  const script = STACK_SCRIPT.replace('[int64]$args[0]', `[int64]${hwnd}`)
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 8000 },
      (err, stdout, stderr) => {
        if (err) resolve(`error ${err.message} ${stderr}`.trim())
        else resolve(stdout.trim() || 'empty')
      }
    )
  })
}

/** mpv 창이 늦게 생기거나 다시 올라와도 조작 화면 아래로 되돌린다 */
export function watchVideoStack(win: BrowserWindow, log: (message: string) => void): void {
  if (process.platform !== 'win32') return
  let busy = false
  let last = ''
  const run = (): void => {
    if (busy || win.isDestroyed()) return
    busy = true
    void stackVideoUnderUi(win).then((line) => {
      busy = false
      if (line !== last) {
        last = line
        log(`[stack] ${line}`)
      }
    })
  }
  const delays = [0, 250, 800, 1800, 3500]
  for (const ms of delays) setTimeout(run, ms)
  let timer: NodeJS.Timeout | null = null
  const later = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(run, 200)
  }
  win.on('resize', later)
  win.on('maximize', later)
  win.on('unmaximize', later)
  win.on('restore', later)
  win.on('show', later)
  win.webContents.on('did-finish-load', later)
}

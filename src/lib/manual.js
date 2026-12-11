const MANUAL_URL = `${import.meta.env.BASE_URL}manual.html`

// Opens the manual in its own window, or brings that window back if it is already open.
// The desktop app (Tauri) ignores window.open, so there the window is made through Tauri.
export async function openManual() {
  if (!('__TAURI_INTERNALS__' in window)) {
    // Named so a second click brings the same window back instead of opening another.
    window.open(MANUAL_URL, 'memo-manual', 'width=960,height=800')
    return
  }
  const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow')
  const existing = await WebviewWindow.getByLabel('manual')
  if (existing) {
    await existing.unminimize()
    await existing.setFocus()
    return
  }
  new WebviewWindow('manual', { url: MANUAL_URL, title: 'マニュアル', width: 960, height: 800 })
}

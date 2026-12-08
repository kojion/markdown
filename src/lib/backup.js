const APP_ID = 'markdown-memo'
const FORMAT_VERSION = 1
const DEFAULT_CATEGORY = '一般'

function localDate(date) {
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function buildExportFile(memos) {
  const now = new Date()
  const data = {
    app: APP_ID,
    format_version: FORMAT_VERSION,
    exported_at: now.toISOString(),
    memos,
  }
  return new File(
    [JSON.stringify(data, null, 2)],
    `${APP_ID}-${localDate(now)}.json`,
    { type: 'application/json' },
  )
}

// On touch devices (notably iOS home-screen apps, where a plain download does not work well)
// the share sheet is used when it accepts files; everywhere else the file is downloaded.
// Resolves with false when the user dismisses the share sheet.
export async function saveFile(file) {
  const isTouch = window.matchMedia?.('(pointer: coarse)').matches
  if (isTouch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (err) {
      if (err?.name === 'AbortError') return false
      throw err
    }
  }

  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return true
}

function isValidDate(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

// Reads a backup file and returns its memos in their saved order, with missing fields filled in.
// Throws an Error whose message can be shown to the user.
export async function parseImportFile(file) {
  let data
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new Error('JSON ファイルとして読み込めませんでした')
  }

  if (data?.app !== APP_ID) {
    throw new Error('このアプリのファイルではありません')
  }
  if (typeof data.format_version !== 'number' || data.format_version > FORMAT_VERSION) {
    throw new Error('新しい形式のファイルのため読み込めません')
  }
  if (!Array.isArray(data.memos) || data.memos.some(m => typeof m?.content !== 'string')) {
    throw new Error('ファイルの形式が正しくありません')
  }
  if (data.memos.length === 0) {
    throw new Error('メモが含まれていません')
  }

  const now = new Date().toISOString()
  return data.memos
    .map((m, index) => ({ m, index }))
    .sort((a, b) => {
      const ao = Number.isFinite(a.m.sort_order) ? a.m.sort_order : a.index
      const bo = Number.isFinite(b.m.sort_order) ? b.m.sort_order : b.index
      return (ao - bo) || (a.index - b.index)
    })
    .map(({ m }) => {
      const createdAt = isValidDate(m.created_at) ? m.created_at : now
      return {
        content: m.content,
        category: typeof m.category === 'string' && m.category.trim() !== ''
          ? m.category
          : DEFAULT_CATEGORY,
        created_at: createdAt,
        updated_at: isValidDate(m.updated_at) ? m.updated_at : createdAt,
      }
    })
}

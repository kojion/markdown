import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { imagePath, typeOfPath } from '@/lib/images'

const APP_ID = 'markdown-memo'
const FORMAT_VERSION = 2
const DEFAULT_CATEGORY = '一般'
const MANIFEST = 'memos.json'
const IMAGE_ID = /^[0-9a-f-]{36}$/i

function localDate(date) {
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// Builds a ZIP holding memos.json and every image under images/, the path memos use for it.
export async function buildExportFile({ memos, images }) {
  const now = new Date()
  const entries = await Promise.all(images.map(async image => ({
    id: image.id,
    path: imagePath(image.id, image.type),
    type: image.type,
    created_at: image.created_at,
    bytes: new Uint8Array(await image.blob.arrayBuffer()),
  })))
  const data = {
    app: APP_ID,
    format_version: FORMAT_VERSION,
    exported_at: now.toISOString(),
    memos,
    images: entries.map(({ bytes, ...meta }) => meta),
  }
  const files = { [MANIFEST]: strToU8(JSON.stringify(data, null, 2)) }
  // Images are already compressed, so they are stored as they are.
  entries.forEach(e => { files[e.path] = [e.bytes, { level: 0 }] })
  return new File(
    [zipSync(files)],
    `${APP_ID}-${localDate(now)}.zip`,
    { type: 'application/zip' },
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

async function isZip(file) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  return head[0] === 0x50 && head[1] === 0x4b // "PK"
}

// Reads the manifest and image files of a ZIP backup, or the whole of an older JSON backup.
async function readBackup(file) {
  if (!(await isZip(file))) {
    try {
      return { data: JSON.parse(await file.text()), files: {} }
    } catch {
      throw new Error('ZIP または JSON ファイルとして読み込めませんでした')
    }
  }
  let files
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()))
  } catch {
    throw new Error('ZIP ファイルを展開できませんでした')
  }
  if (!files[MANIFEST]) {
    throw new Error('このアプリのファイルではありません')
  }
  try {
    return { data: JSON.parse(strFromU8(files[MANIFEST])), files }
  } catch {
    throw new Error('ファイルの形式が正しくありません')
  }
}

// Returns the images listed in the manifest whose files are present; others are skipped.
function readImages(data, files) {
  if (!Array.isArray(data.images)) return []
  const now = new Date().toISOString()
  return data.images.flatMap(meta => {
    if (typeof meta?.id !== 'string' || !IMAGE_ID.test(meta.id) || typeof meta.path !== 'string') return []
    const bytes = files[meta.path]
    const type = typeOfPath(meta.path)
    if (!bytes || !type) return []
    return [{
      id: meta.id.toLowerCase(),
      type,
      blob: new Blob([bytes], { type }),
      created_at: isValidDate(meta.created_at) ? meta.created_at : now,
    }]
  })
}

// Reads a backup file and returns its memos in their saved order, with missing fields filled
// in, and its images. Throws an Error whose message can be shown to the user.
export async function parseImportFile(file) {
  const { data, files } = await readBackup(file)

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
  const memos = data.memos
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
  return { memos, images: readImages(data, files) }
}

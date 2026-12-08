import * as db from '@/lib/db'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024

const EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
}

const TYPES_BY_EXTENSION = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' }

export const ACCEPTED_TYPES = Object.keys(EXTENSIONS)

// Memos refer to a stored image as images/<id>.<ext>, the same path it has inside a backup ZIP.
const SRC_PATTERN = /^images\/([0-9a-f-]{36})\.(png|jpe?g|gif)$/i
const SRC_IN_TEXT = /images\/([0-9a-f-]{36})\.(?:png|jpe?g|gif)/gi

export function isImageFile(file) {
  return ACCEPTED_TYPES.includes(file.type)
}

export function imagePath(id, type) {
  return `images/${id}.${EXTENSIONS[type] ?? 'png'}`
}

export function typeOfPath(path) {
  const ext = path.split('.').pop()?.toLowerCase()
  return TYPES_BY_EXTENSION[ext] ?? null
}

// Returns the image id when src points at a stored image, otherwise null.
export function parseImageSrc(src) {
  const match = typeof src === 'string' ? SRC_PATTERN.exec(src) : null
  return match ? match[1].toLowerCase() : null
}

export function referencedImageIds(content) {
  return [...content.matchAll(SRC_IN_TEXT)].map(m => m[1].toLowerCase())
}

// Throws an Error whose message can be shown to the user.
function validateImageFile(file) {
  const name = file.name || '画像'
  if (!isImageFile(file)) {
    throw new Error(`${name}: PNG、JPEG、GIF 以外の画像は登録できません`)
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`${name}: 10MB を超える画像は登録できません`)
  }
}

let persistRequested = false

// Asks the browser not to evict this site's storage on its own; harmless when refused.
function requestPersistentStorage() {
  if (persistRequested) return
  persistRequested = true
  navigator.storage?.persist?.().catch(() => {})
}

// Stores the valid files and returns the Markdown for each of them, plus a message for
// each file that was refused.
export async function saveImages(files) {
  const records = []
  const errors = []
  const now = new Date().toISOString()
  for (const file of files) {
    try {
      validateImageFile(file)
      records.push({ id: crypto.randomUUID(), type: file.type, blob: file, created_at: now })
    } catch (err) {
      errors.push(err.message)
    }
  }
  if (records.length > 0) {
    await db.putImages(records)
    requestPersistentStorage()
  }
  return {
    markdown: records.map(r => `![](${imagePath(r.id, r.type)})`),
    errors,
  }
}

// Object URLs of stored images, kept for the life of the page so the preview does not
// flicker while it is re-rendered on every keystroke. Values are promises of a URL or null.
const urlCache = new Map()

export function getImageUrl(id) {
  if (!urlCache.has(id)) {
    const promise = db.getImage(id).then(
      record => (record ? URL.createObjectURL(record.blob) : null),
      () => null,
    )
    urlCache.set(id, promise)
    // Do not remember a miss: the image may arrive later, for example from an import.
    promise.then(url => { if (url === null) urlCache.delete(id) })
  }
  return urlCache.get(id)
}

export function forgetImageUrls(ids) {
  for (const id of ids) {
    const promise = urlCache.get(id)
    if (!promise) continue
    urlCache.delete(id)
    promise.then(url => { if (url) URL.revokeObjectURL(url) })
  }
}

export async function deleteUnusedImages() {
  const deleted = await db.deleteUnusedImages(referencedImageIds)
  forgetImageUrls(deleted)
}

// The size of an image is written after a | at the end of its alt text, as in Obsidian:
// ![説明|50%](…) is half the image's own size, ![説明|300](…) is 300 pixels wide.
const WIDTH_IN_ALT = /^(.*?)\|\s*(\d{1,4})\s*(%?)\s*$/s
const WIDTH_SUFFIX = /\|\s*\d{1,4}\s*%?\s*$/
const ALT_IN_SOURCE = /^!\[((?:\\.|[^\]\\])*)\]/
export const MAX_SCALE_PERCENT = 400

// Splits alt text into the description and a size: either percent (of the image's own width,
// up to MAX_SCALE_PERCENT) or px. Both are null when no size is given.
export function parseImageAlt(alt) {
  const none = { text: alt ?? '', percent: null, px: null }
  const match = WIDTH_IN_ALT.exec(alt ?? '')
  if (!match) return none
  const value = Number(match[2])
  if (value === 0) return { ...none, text: match[1] }
  return match[3] === '%'
    ? { text: match[1], percent: Math.min(value, MAX_SCALE_PERCENT), px: null }
    : { text: match[1], percent: null, px: value }
}

// Given the Markdown of one image (![…](…)), returns it with its size set to percent,
// or with no size when percent is null. Returns null when source is not an image.
export function setImageWidth(source, percent) {
  const match = ALT_IN_SOURCE.exec(source)
  if (!match) return null
  const text = match[1].replace(WIDTH_SUFFIX, '')
  const alt = percent === null ? text : `${text}|${percent}%`
  return `![${alt}]${source.slice(match[0].length)}`
}

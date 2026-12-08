import { extractTitle } from '@/lib/memo'

const DB_NAME = 'markdown-memo'
const DB_VERSION = 2
const STORE = 'memos'
const IMAGE_STORE = 'images'
const DEFAULT_CATEGORY = '一般'

let dbPromise = null

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
        }
        if (!db.objectStoreNames.contains(IMAGE_STORE)) {
          db.createObjectStore(IMAGE_STORE, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => {
        const db = req.result
        // Let a newer version of the app (in another tab) upgrade the database.
        db.onversionchange = () => {
          db.close()
          dbPromise = null
        }
        resolve(db)
      }
      req.onerror = () => {
        dbPromise = null
        reject(req.error)
      }
    })
  }
  return dbPromise
}

function promisify(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// Runs fn(...stores) in one transaction over the named stores and resolves with its result
// once the transaction commits. fn must await only IndexedDB requests: awaiting anything else
// lets the transaction commit early.
async function withStores(names, mode, fn) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode)
    const stores = names.map(name => tx.objectStore(name))
    let result
    Promise.resolve(fn(...stores)).then(r => { result = r }, err => {
      tx.abort()
      reject(err)
    })
    tx.oncomplete = () => resolve(result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'))
  })
}

function withStore(mode, fn) {
  return withStores([STORE], mode, fn)
}

function notFound(id) {
  return new Error(`memo ${id} not found`)
}

export async function listMemos() {
  const all = await withStore('readonly', store => promisify(store.getAll()))
  all.sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id))
  return all.map(m => ({
    id: m.id,
    title: extractTitle(m.content),
    category: m.category || DEFAULT_CATEGORY,
    updated_at: m.updated_at,
  }))
}

export async function getMemo(id) {
  const memo = await withStore('readonly', store => promisify(store.get(id)))
  if (!memo) throw notFound(id)
  return {
    id: memo.id,
    content: memo.content,
    category: memo.category || DEFAULT_CATEGORY,
    created_at: memo.created_at,
    updated_at: memo.updated_at,
  }
}

export async function createMemo(content = '') {
  return withStore('readwrite', async store => {
    const all = await promisify(store.getAll())
    const minOrder = all.length > 0 ? Math.min(...all.map(m => m.sort_order)) : 0
    const now = new Date().toISOString()
    const memo = {
      content,
      sort_order: minOrder - 1,
      category: DEFAULT_CATEGORY,
      created_at: now,
      updated_at: now,
    }
    const id = await promisify(store.add(memo))
    return { id, ...memo }
  })
}

export async function updateMemo(id, data) {
  return withStore('readwrite', async store => {
    const memo = await promisify(store.get(id))
    if (!memo) throw notFound(id)
    if (data.content !== undefined) {
      memo.content = data.content
      memo.updated_at = new Date().toISOString()
    }
    if (data.category !== undefined) {
      memo.category = data.category || DEFAULT_CATEGORY
    }
    await promisify(store.put(memo))
    return memo
  })
}

export async function deleteMemo(id) {
  await withStore('readwrite', store => promisify(store.delete(id)))
}

export async function reorderMemos(ids) {
  await withStore('readwrite', async store => {
    for (const [order, id] of ids.entries()) {
      const memo = await promisify(store.get(id))
      if (!memo) continue
      memo.sort_order = order
      await promisify(store.put(memo))
    }
  })
}

// Returns every memo in display order, without ids, and every image, for writing to a backup file.
export async function exportMemos() {
  return withStores([STORE, IMAGE_STORE], 'readonly', async (store, imageStore) => {
    const all = await promisify(store.getAll())
    const images = await promisify(imageStore.getAll())
    all.sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id))
    return {
      memos: all.map(m => ({
        content: m.content,
        category: m.category || DEFAULT_CATEGORY,
        sort_order: m.sort_order,
        created_at: m.created_at,
        updated_at: m.updated_at,
      })),
      images,
    }
  })
}

// Adds memos and images from a backup in one transaction, so a failure leaves the store unchanged.
// mode 'merge' keeps existing memos, skips duplicates (same content and created_at)
// and appends the rest after them; mode 'replace' deletes every existing memo and image first.
// Images keep their ids, so one that is already stored is simply written again.
export async function importMemos(memos, images, mode) {
  return withStores([STORE, IMAGE_STORE], 'readwrite', async (store, imageStore) => {
    let nextOrder = 0
    const seen = new Set()
    const keyOf = m => `${m.created_at}\u0000${m.content}`

    if (mode === 'replace') {
      await promisify(store.clear())
      await promisify(imageStore.clear())
    } else {
      const existing = await promisify(store.getAll())
      existing.forEach(m => seen.add(keyOf(m)))
      if (existing.length > 0) {
        nextOrder = Math.max(...existing.map(m => m.sort_order)) + 1
      }
    }

    for (const image of images) {
      await promisify(imageStore.put(image))
    }

    let added = 0
    let skipped = 0
    for (const m of memos) {
      const key = keyOf(m)
      if (mode !== 'replace' && seen.has(key)) {
        skipped++
        continue
      }
      seen.add(key)
      await promisify(store.add({
        content: m.content,
        sort_order: nextOrder++,
        category: m.category || DEFAULT_CATEGORY,
        created_at: m.created_at,
        updated_at: m.updated_at,
      }))
      added++
    }
    return { added, skipped }
  })
}

// records: [{ id, type, blob, created_at }]
export async function putImages(records) {
  await withStores([IMAGE_STORE], 'readwrite', async imageStore => {
    for (const record of records) {
      await promisify(imageStore.put(record))
    }
  })
}

export async function getImage(id) {
  return withStores([IMAGE_STORE], 'readonly', imageStore => promisify(imageStore.get(id)))
}

// Images that no memo refers to are kept for this long, so that one just added to a memo
// still being edited (perhaps in another tab) is not deleted before the memo is saved.
const UNUSED_IMAGE_GRACE_MS = 24 * 60 * 60 * 1000

// Deletes images that no saved memo refers to any more. Resolves with the deleted ids.
export async function deleteUnusedImages(referencedIdsOf) {
  return withStores([STORE, IMAGE_STORE], 'readwrite', async (store, imageStore) => {
    const memos = await promisify(store.getAll())
    const referenced = new Set(memos.flatMap(m => referencedIdsOf(m.content)))
    const images = await promisify(imageStore.getAll())
    const cutoff = Date.now() - UNUSED_IMAGE_GRACE_MS
    const deleted = []
    for (const image of images) {
      if (referenced.has(image.id)) continue
      const createdAt = Date.parse(image.created_at)
      if (Number.isFinite(createdAt) && createdAt > cutoff) continue
      await promisify(imageStore.delete(image.id))
      deleted.push(image.id)
    }
    return deleted
  })
}

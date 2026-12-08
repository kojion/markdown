import { extractTitle } from '@/lib/memo'

const DB_NAME = 'markdown-memo'
const DB_VERSION = 1
const STORE = 'memos'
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
      }
      req.onsuccess = () => resolve(req.result)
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

// Runs fn(store) in a transaction and resolves with its result once the transaction commits.
async function withStore(mode, fn) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const store = tx.objectStore(STORE)
    let result
    Promise.resolve(fn(store)).then(r => { result = r }, err => {
      tx.abort()
      reject(err)
    })
    tx.oncomplete = () => resolve(result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'))
  })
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

// Returns every memo in display order, without ids, for writing to a backup file.
export async function exportMemos() {
  const all = await withStore('readonly', store => promisify(store.getAll()))
  all.sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id))
  return all.map(m => ({
    content: m.content,
    category: m.category || DEFAULT_CATEGORY,
    sort_order: m.sort_order,
    created_at: m.created_at,
    updated_at: m.updated_at,
  }))
}

// Adds memos from a backup in one transaction, so a failure leaves the store unchanged.
// mode 'merge' keeps existing memos, skips duplicates (same content and created_at)
// and appends the rest after them; mode 'replace' deletes every existing memo first.
export async function importMemos(memos, mode) {
  return withStore('readwrite', async store => {
    let nextOrder = 0
    const seen = new Set()
    const keyOf = m => `${m.created_at}\u0000${m.content}`

    if (mode === 'replace') {
      await promisify(store.clear())
    } else {
      const existing = await promisify(store.getAll())
      existing.forEach(m => seen.add(keyOf(m)))
      if (existing.length > 0) {
        nextOrder = Math.max(...existing.map(m => m.sort_order)) + 1
      }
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

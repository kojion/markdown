import * as db from '@/lib/db'
import { buildExportFile } from '@/lib/backup'

// Automatic backup into a folder the user picks, through the File System Access API
// (Chromium desktop only). Each backup is the same ZIP that the export writes.

const SETTINGS_DB = 'markdown-memo-settings'
const SETTINGS_STORE = 'kv'
const DIRECTORY_KEY = 'backup-directory'
const DIRTY_KEY = 'markdown-memo:backup-dirty'
const LAST_BACKUP_KEY = 'markdown-memo:last-backup'
const LOCK_NAME = 'markdown-memo-auto-backup'
const BACKUP_FILE = /^markdown-memo-\d{4}-\d{2}-\d{2}\.zip$/
const KEEP_FILES = 7

export const DIRTY_EVENT = 'markdown-memo:backup-dirty'

export function isAutoBackupSupported() {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

// The directory handle is kept in a database of its own, so the memo database's version
// does not have to change for it.
function openSettings() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SETTINGS_DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(SETTINGS_STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function settings(mode, fn) {
  const conn = await openSettings()
  try {
    return await new Promise((resolve, reject) => {
      const tx = conn.transaction(SETTINGS_STORE, mode)
      const req = fn(tx.objectStore(SETTINGS_STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'))
    })
  } finally {
    conn.close()
  }
}

export async function loadDirectory() {
  return (await settings('readonly', store => store.get(DIRECTORY_KEY))) ?? null
}

export function saveDirectory(handle) {
  return settings('readwrite', store => store.put(handle, DIRECTORY_KEY))
}

export function forgetDirectory() {
  return settings('readwrite', store => store.delete(DIRECTORY_KEY))
}

// Records that the memos changed since the last backup, and tells this tab's listener.
export function markDirty() {
  try {
    localStorage.setItem(DIRTY_KEY, String(Date.now()))
  } catch {
    // Without localStorage the event alone still schedules a backup.
  }
  window.dispatchEvent(new Event(DIRTY_EVENT))
}

export function isDirty() {
  try {
    return localStorage.getItem(DIRTY_KEY) !== null
  } catch {
    return false
  }
}

// Clears the flag unless the memos changed again after the backup started.
function clearDirtyIfBefore(startedAt) {
  try {
    const changedAt = Number(localStorage.getItem(DIRTY_KEY))
    if (!(changedAt > startedAt)) localStorage.removeItem(DIRTY_KEY)
  } catch {
    // ignore
  }
}

export function getLastBackupAt() {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY)
  } catch {
    return null
  }
}

export async function hasWritePermission(handle) {
  return (await handle.queryPermission({ mode: 'readwrite' })) === 'granted'
}

export async function requestWritePermission(handle) {
  return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted'
}

// Runs fn alone across this app's tabs, so two tabs never write the same file at once.
function withLock(fn) {
  return navigator.locks?.request ? navigator.locks.request(LOCK_NAME, fn) : fn()
}

// Deletes this app's dated backup files beyond the newest KEEP_FILES. Other files are left alone.
async function pruneOldBackups(dir) {
  const names = []
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind === 'file' && BACKUP_FILE.test(name)) names.push(name)
  }
  // The date in the name sorts as text.
  names.sort().reverse()
  for (const name of names.slice(KEEP_FILES)) {
    await dir.removeEntry(name)
  }
}

// Writes today's backup into dir, replacing today's earlier one, and prunes old files.
// Resolves with false when there is no memo to back up.
export function writeBackup(dir) {
  return withLock(async () => {
    const startedAt = Date.now()
    const backup = await db.exportMemos()
    if (backup.memos.length === 0) {
      clearDirtyIfBefore(startedAt)
      return false
    }
    const file = await buildExportFile(backup)
    const handle = await dir.getFileHandle(file.name, { create: true })
    // The browser writes to a temporary file and swaps it in on close, so a failure
    // leaves the previous backup intact.
    const writable = await handle.createWritable()
    try {
      await writable.write(file)
      await writable.close()
    } catch (err) {
      await writable.abort().catch(() => {})
      throw err
    }
    await pruneOldBackups(dir)
    try {
      localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString())
    } catch {
      // ignore
    }
    clearDirtyIfBefore(startedAt)
    return true
  })
}

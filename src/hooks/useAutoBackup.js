import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  DIRTY_EVENT,
  forgetDirectory,
  getLastBackupAt,
  hasWritePermission,
  isAutoBackupSupported,
  isDirty,
  loadDirectory,
  requestWritePermission,
  saveDirectory,
  writeBackup,
} from '@/lib/autoBackup'

// How long the memos must stay unchanged before a backup is written.
const DELAY_MS = 60 * 1000

// status: 'off' (no folder), 'needs-permission' (a folder, but the browser asks again
// before writing), or 'on'.
export function useAutoBackup() {
  const supported = isAutoBackupSupported()
  const [status, setStatus] = useState('off')
  const [folderName, setFolderName] = useState('')
  const [lastBackupAt, setLastBackupAt] = useState(getLastBackupAt)
  const dirRef = useRef(null)
  const timerRef = useRef(null)
  // The name of the last error shown, so a failing automatic backup reports it only once.
  const lastErrorRef = useRef(null)

  const stopTimer = () => {
    clearTimeout(timerRef.current)
    timerRef.current = null
  }

  const turnOff = useCallback(async () => {
    stopTimer()
    dirRef.current = null
    setFolderName('')
    setStatus('off')
    await forgetDirectory().catch(() => {})
  }, [])

  const handleError = useCallback((err, manual) => {
    const name = err?.name ?? 'Error'
    if (!manual && lastErrorRef.current === name) return
    lastErrorRef.current = name
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      setStatus('needs-permission')
      toast.error('バックアップ先への書き込みが許可されていません。歯車メニューから自動バックアップを再開してください')
    } else if (name === 'NotFoundError') {
      turnOff()
      toast.error('バックアップ先のフォルダが見つかりません。歯車メニューからもう一度設定してください')
    } else {
      toast.error('自動バックアップに失敗しました')
    }
  }, [turnOff])

  // Writes a backup now. successMessage, when given, marks a backup the user asked for.
  const run = useCallback(async (successMessage) => {
    const dir = dirRef.current
    if (!dir) return
    stopTimer()
    const manual = successMessage !== undefined
    try {
      if (!(await hasWritePermission(dir))) {
        throw new DOMException('permission not granted', 'NotAllowedError')
      }
      const written = await writeBackup(dir)
      lastErrorRef.current = null
      setLastBackupAt(getLastBackupAt())
      if (manual) {
        if (written) toast.success(successMessage)
        else toast.error('バックアップするメモがありません')
      }
    } catch (err) {
      handleError(err, manual)
    }
  }, [handleError])

  // Restores the saved folder on start. Asking for permission again needs a click, so a
  // folder whose permission lapsed waits for the user to resume.
  useEffect(() => {
    if (!supported) return
    let cancelled = false
    ;(async () => {
      try {
        const dir = await loadDirectory()
        if (cancelled || !dir) return
        dirRef.current = dir
        setFolderName(dir.name)
        if (await hasWritePermission(dir)) {
          if (cancelled) return
          setStatus('on')
          if (isDirty()) run()
        } else if (!cancelled) {
          setStatus('needs-permission')
        }
      } catch {
        // Leave automatic backup off.
      }
    })()
    return () => { cancelled = true }
  }, [supported, run])

  // While on, back up a while after the last change, and straight away when the app is hidden.
  useEffect(() => {
    if (status !== 'on') return
    const schedule = () => {
      stopTimer()
      timerRef.current = setTimeout(() => run(), DELAY_MS)
    }
    const flush = () => {
      if (document.visibilityState === 'hidden' && isDirty()) run()
    }
    window.addEventListener(DIRTY_EVENT, schedule)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener(DIRTY_EVENT, schedule)
      document.removeEventListener('visibilitychange', flush)
      stopTimer()
    }
  }, [status, run])

  // Lets the user pick a folder (also used to change it) and writes the first backup there.
  const chooseFolder = useCallback(async () => {
    let dir
    try {
      dir = await window.showDirectoryPicker({ id: 'markdown-memo-backup', mode: 'readwrite' })
    } catch (err) {
      if (err?.name !== 'AbortError') toast.error('このフォルダは選べません。別のフォルダを選んでください')
      return
    }
    try {
      if (!(await requestWritePermission(dir))) {
        toast.error('フォルダへの書き込みが許可されませんでした')
        return
      }
      await saveDirectory(dir)
    } catch {
      toast.error('自動バックアップを設定できませんでした')
      return
    }
    dirRef.current = dir
    setFolderName(dir.name)
    setStatus('on')
    lastErrorRef.current = null
    await run(`「${dir.name}」にバックアップしました`)
  }, [run])

  const resume = useCallback(async () => {
    const dir = dirRef.current
    if (!dir) return
    try {
      if (!(await requestWritePermission(dir))) {
        toast.error('フォルダへの書き込みが許可されませんでした')
        return
      }
    } catch {
      // The folder may have been removed while the app was closed.
      await turnOff()
      toast.error('バックアップ先のフォルダが見つかりません。歯車メニューからもう一度設定してください')
      return
    }
    setStatus('on')
    lastErrorRef.current = null
    await run('自動バックアップを再開しました')
  }, [run, turnOff])

  const backupNow = useCallback(() => run('バックアップしました'), [run])

  const disable = useCallback(async () => {
    await turnOff()
    toast.success('自動バックアップを止めました')
  }, [turnOff])

  return {
    supported, status, folderName, lastBackupAt,
    chooseFolder, resume, backupNow, disable,
  }
}

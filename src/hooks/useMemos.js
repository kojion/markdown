import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { extractTitle } from '@/lib/memo'
import * as db from '@/lib/db'
import { buildExportFile, saveFile } from '@/lib/backup'
import { deleteUnusedImages, saveImages } from '@/lib/images'
import { markDirty } from '@/lib/autoBackup'

function cleanUpImages() {
  deleteUnusedImages().catch(() => {})
}

// The memo selected last, so the next launch opens it again.
const SELECTED_KEY = 'markdown-memo:selected-id'

function loadSelectedId() {
  try {
    const value = localStorage.getItem(SELECTED_KEY)
    return value === null ? null : Number(value)
  } catch {
    return null
  }
}

function saveSelectedId(id) {
  try {
    localStorage.setItem(SELECTED_KEY, String(id))
  } catch {
    // Without localStorage the app simply opens the first memo next time.
  }
}

export function useMemos() {
  const [memos, setMemos] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [editorContent, setEditorContent] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const fetchMemos = useCallback(async () => {
    try {
      setMemos(await db.listMemos())
    } catch {
      toast.error('メモの取得に失敗しました')
    }
  }, [])

  useEffect(() => { fetchMemos() }, [fetchMemos])
  useEffect(() => { cleanUpImages() }, [])

  const selectMemo = useCallback(async (id) => {
    try {
      const memo = await db.getMemo(id)
      setSelectedId(id)
      setEditorContent(memo.content)
    } catch {
      toast.error('メモの読み込みに失敗しました')
    }
  }, [])

  // A null selection is not stored: it is also the state before the list has loaded, and
  // clearing the key then would lose the memo to restore.
  useEffect(() => {
    if (selectedId !== null) saveSelectedId(selectedId)
  }, [selectedId])

  useEffect(() => {
    if (memos.length === 0 || selectedId !== null) return
    const storedId = loadSelectedId()
    if (storedId !== null && memos.some(m => m.id === storedId)) {
      selectMemo(storedId)
      return
    }
    const grouped = {}
    memos.forEach(m => {
      const cat = m.category || '一般'
      if (!grouped[cat]) grouped[cat] = []
      grouped[cat].push(m)
    })
    const firstCat = Object.keys(grouped).sort((a, b) => {
      if (a === '一般') return -1
      if (b === '一般') return 1
      return a.localeCompare(b, 'ja')
    })[0]
    const firstMemo = grouped[firstCat]?.[0]
    if (firstMemo) selectMemo(firstMemo.id)
  }, [memos, selectedId, selectMemo])

  const createMemo = useCallback(async (content = '') => {
    try {
      const memo = await db.createMemo(content)
      markDirty()
      setMemos(prev => [{ id: memo.id, title: extractTitle(content) || '無題', category: '一般', updated_at: memo.updated_at }, ...prev])
      setSelectedId(memo.id)
      setEditorContent(content)
    } catch {
      toast.error('メモの作成に失敗しました')
    }
  }, [])

  const saveMemo = useCallback(async (content) => {
    if (selectedId === null) return
    setIsSaving(true)
    try {
      const updated = await db.updateMemo(selectedId, { content })
      markDirty()
      setMemos(prev => prev.map(m =>
        m.id === selectedId
          ? { ...m, title: extractTitle(content), updated_at: updated.updated_at }
          : m
      ))
    } catch {
      toast.error('保存に失敗しました')
      throw new Error('save failed')
    } finally {
      setIsSaving(false)
    }
  }, [selectedId])

  const deleteMemo = useCallback(async (id) => {
    try {
      await db.deleteMemo(id)
      markDirty()
      cleanUpImages()

      const newMemos = await db.listMemos()
      setMemos(newMemos)

      if (selectedId === id) {
        if (newMemos.length > 0) {
          const memo = await db.getMemo(newMemos[0].id)
          setSelectedId(memo.id)
          setEditorContent(memo.content)
        } else {
          setSelectedId(null)
          setEditorContent('')
        }
      }
    } catch {
      toast.error('メモの削除に失敗しました')
    }
  }, [selectedId])

  const updateContent = useCallback((content) => {
    setEditorContent(content)
  }, [])

  const reorderMemos = useCallback(async (newMemos) => {
    setMemos(newMemos)
    try {
      await db.reorderMemos(newMemos.map(m => m.id))
      markDirty()
    } catch {
      toast.error('並べ替えの保存に失敗しました')
    }
  }, [])

  const updateCategory = useCallback(async (id, category) => {
    setMemos(prev => prev.map(m => m.id === id ? { ...m, category } : m))
    try {
      await db.updateMemo(id, { category })
      markDirty()
    } catch {
      toast.error('カテゴリの更新に失敗しました')
      await fetchMemos()
    }
  }, [fetchMemos])

  const moveMemoToCategory = useCallback(async (id, category, newMemos) => {
    setMemos(newMemos)
    try {
      await Promise.all([
        db.updateMemo(id, { category }),
        db.reorderMemos(newMemos.map(m => m.id)),
      ])
      markDirty()
    } catch {
      toast.error('カテゴリの変更に失敗しました')
      await fetchMemos()
    }
  }, [fetchMemos])

  const exportMemos = useCallback(async () => {
    try {
      const backup = await db.exportMemos()
      if (backup.memos.length === 0) {
        toast.error('エクスポートするメモがありません')
        return
      }
      const saved = await saveFile(await buildExportFile(backup))
      if (saved) toast.success(`${backup.memos.length}件をエクスポートしました`)
    } catch {
      toast.error('エクスポートに失敗しました')
    }
  }, [])

  // Returns true when the import succeeded.
  const importMemos = useCallback(async ({ memos: imported, images }, mode) => {
    try {
      const { added, skipped } = await db.importMemos(imported, images, mode)
      markDirty()
      await fetchMemos()
      if (mode === 'replace') {
        // Clear the selection only after the list holds the new memos, so the auto-select
        // effect picks one of them rather than a deleted memo.
        setSelectedId(null)
        setEditorContent('')
        toast.success(`${added}件で置き換えました`)
      } else if (skipped > 0) {
        toast.success(`${added}件を追加しました(${skipped}件は重複のためスキップ)`)
      } else {
        toast.success(`${added}件を追加しました`)
      }
      return true
    } catch {
      toast.error('インポートに失敗しました')
      return false
    }
  }, [fetchMemos])

  // Stores the files and resolves with the Markdown for each stored one; refused files are
  // reported with a toast.
  const addImages = useCallback(async (files) => {
    try {
      const { markdown, errors } = await saveImages(files)
      errors.forEach(message => toast.error(message))
      return markdown
    } catch {
      toast.error('画像の保存に失敗しました')
      return []
    }
  }, [])

  return {
    memos, selectedId, editorContent, isSaving,
    selectMemo, createMemo, deleteMemo, saveMemo, updateContent,
    reorderMemos, updateCategory, moveMemoToCategory,
    exportMemos, importMemos, addImages,
  }
}

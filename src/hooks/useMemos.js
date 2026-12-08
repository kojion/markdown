import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { extractTitle } from '@/lib/memo'
import * as db from '@/lib/db'
import { buildExportFile, saveFile } from '@/lib/backup'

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

  const selectMemo = useCallback(async (id) => {
    try {
      const memo = await db.getMemo(id)
      setSelectedId(id)
      setEditorContent(memo.content)
    } catch {
      toast.error('メモの読み込みに失敗しました')
    }
  }, [])

  useEffect(() => {
    if (memos.length === 0 || selectedId !== null) return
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
    } catch {
      toast.error('並べ替えの保存に失敗しました')
    }
  }, [])

  const updateCategory = useCallback(async (id, category) => {
    setMemos(prev => prev.map(m => m.id === id ? { ...m, category } : m))
    try {
      await db.updateMemo(id, { category })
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
    } catch {
      toast.error('カテゴリの変更に失敗しました')
      await fetchMemos()
    }
  }, [fetchMemos])

  const exportMemos = useCallback(async () => {
    try {
      const all = await db.exportMemos()
      if (all.length === 0) {
        toast.error('エクスポートするメモがありません')
        return
      }
      const saved = await saveFile(buildExportFile(all))
      if (saved) toast.success(`${all.length}件をエクスポートしました`)
    } catch {
      toast.error('エクスポートに失敗しました')
    }
  }, [])

  // Returns true when the import succeeded.
  const importMemos = useCallback(async (imported, mode) => {
    try {
      const { added, skipped } = await db.importMemos(imported, mode)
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

  return {
    memos, selectedId, editorContent, isSaving,
    selectMemo, createMemo, deleteMemo, saveMemo, updateContent,
    reorderMemos, updateCategory, moveMemoToCategory,
    exportMemos, importMemos,
  }
}

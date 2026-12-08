import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, CirclePause, Download, FolderOpen, FolderSync, Plus, Save, Settings, Upload } from 'lucide-react'
import { toast } from 'sonner'
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors, useDroppable,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable'
import { Button } from '@/components/ui/button'
import { MemoListItem } from './MemoListItem'
import { parseImportFile } from '@/lib/backup'

function CategoryHeader({ category, count }) {
  const { setNodeRef, isOver } = useDroppable({ id: `cat:${category}` })
  return (
    <div
      ref={setNodeRef}
      className={`flex items-center justify-between px-2 pt-3 pb-1 rounded transition-colors ${isOver ? 'bg-accent/40' : ''}`}
    >
      <span className="text-[10px] font-bold">{category}</span>
      <span className="text-[9px] text-foreground bg-muted px-1.5 py-0.5 rounded-full">
        {count}件
      </span>
    </div>
  )
}

// Shown after a backup file is chosen: asks whether to add its memos or replace every memo,
// with a second confirmation before replacing.
function formatBackupTime(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const pad = n => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const MENU_ITEM = 'flex w-full items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-accent'

// The automatic backup part of the settings menu; shown only where the browser supports it.
function AutoBackupMenuItems({ autoBackup, onClose }) {
  const { status, folderName, lastBackupAt } = autoBackup
  const item = (Icon, label, action, className = '') => (
    <button
      type="button"
      role="menuitem"
      className={`${MENU_ITEM} ${className}`}
      onClick={() => { onClose(); action() }}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  )

  if (status === 'off') {
    return item(FolderSync, '自動バックアップを設定', autoBackup.chooseFolder)
  }
  if (status === 'needs-permission') {
    return (
      <>
        {item(FolderSync, '自動バックアップを再開', autoBackup.resume, 'font-bold text-primary')}
        {item(CirclePause, '自動バックアップを止める', autoBackup.disable)}
      </>
    )
  }
  const last = lastBackupAt && formatBackupTime(lastBackupAt)
  return (
    <>
      <div className="px-2 py-1.5 text-[11px] leading-snug text-muted-foreground">
        自動バックアップ: {folderName}
        {last && <><br />最終 {last}</>}
      </div>
      {item(Save, '今すぐバックアップ', autoBackup.backupNow)}
      {item(FolderOpen, '保存先を変更', autoBackup.chooseFolder)}
      {item(CirclePause, '自動バックアップを止める', autoBackup.disable)}
    </>
  )
}

function ImportConfirmBar({ importCount, imageCount, existingCount, isImporting, onImport, onCancel }) {
  const [confirmingReplace, setConfirmingReplace] = useState(false)

  return (
    <div className="mx-2 mb-1 rounded border bg-muted/50 px-2 py-2 text-xs">
      {confirmingReplace ? (
        <>
          <p className="mb-2">今ある{existingCount}件を削除して置き換えますか？</p>
          <div className="flex gap-1">
            <Button variant="destructive" size="sm" disabled={isImporting} onClick={() => onImport('replace')}>
              はい
            </Button>
            <Button variant="secondary" size="sm" disabled={isImporting} onClick={() => setConfirmingReplace(false)}>
              いいえ
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mb-2">
            {importCount}件のメモ{imageCount > 0 && ` (画像 ${imageCount}枚)`}を読み込みます
          </p>
          <div className="flex flex-wrap gap-1">
            <Button variant="secondary" size="sm" disabled={isImporting} onClick={() => onImport('merge')}>
              追加
            </Button>
            {existingCount > 0 && (
              <Button variant="ghost" size="sm" disabled={isImporting} onClick={() => setConfirmingReplace(true)}>
                置き換え
              </Button>
            )}
            <Button variant="ghost" size="sm" disabled={isImporting} onClick={onCancel}>
              キャンセル
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

export function MemoList({ memos, selectedId, onSelect, onCreate, onReorder, onUpdateCategory, onMoveMemoToCategory, onExport, onImport, autoBackup }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const fileInputRef = useRef(null)
  const [pendingImport, setPendingImport] = useState(null)
  const [isImporting, setIsImporting] = useState(false)
  const menuRef = useRef(null)
  const [showMenu, setShowMenu] = useState(false)

  // Close the settings menu on a click outside it or on Escape.
  useEffect(() => {
    if (!showMenu) return
    const onMouseDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowMenu(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [showMenu])

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const imported = await parseImportFile(file)
      setPendingImport(prev => ({ id: (prev?.id ?? 0) + 1, backup: imported }))
    } catch (err) {
      setPendingImport(null)
      toast.error(err.message)
    }
  }

  const handleImport = async (mode) => {
    setIsImporting(true)
    try {
      if (await onImport(pendingImport.backup, mode)) setPendingImport(null)
    } finally {
      setIsImporting(false)
    }
  }

  const grouped = useMemo(() => {
    const map = {}
    memos.forEach(m => {
      const cat = m.category || '一般'
      if (!map[cat]) map[cat] = []
      map[cat].push(m)
    })
    return map
  }, [memos])

  const categories = useMemo(
    () => Object.keys(grouped).sort((a, b) => {
      if (a === '一般') return -1
      if (b === '一般') return 1
      return a.localeCompare(b, 'ja')
    }),
    [grouped]
  )

  const displayMemos = useMemo(
    () => categories.flatMap(cat => grouped[cat] ?? []),
    [categories, grouped]
  )

  const handleDragEnd = ({ active, over }) => {
    if (!over) return
    const activeMemo = memos.find(m => m.id === active.id)
    if (!activeMemo) return

    const overIsCategory = typeof over.id === 'string' && over.id.startsWith('cat:')
    const overMemo = overIsCategory ? null : memos.find(m => m.id === over.id)
    const targetCategory = overIsCategory
      ? over.id.slice(4)
      : (overMemo?.category ?? activeMemo.category)

    const activeCategory = activeMemo.category || '一般'
    const categoryChanged = activeCategory !== targetCategory
    if (!categoryChanged && active.id === over.id) return

    if (!categoryChanged && !overIsCategory) {
      const oldIndex = displayMemos.findIndex(m => m.id === active.id)
      const newIndex = displayMemos.findIndex(m => m.id === over.id)
      if (oldIndex === newIndex) return
      onReorder(arrayMove(displayMemos, oldIndex, newIndex))
      return
    }

    const updatedMemos = displayMemos.map(m =>
      m.id === active.id ? { ...m, category: targetCategory } : m
    )

    let newDisplay
    if (overIsCategory) {
      const without = updatedMemos.filter(m => m.id !== active.id)
      const lastIdx = without.reduce((li, m, i) => m.category === targetCategory ? i : li, -1)
      const moved = { ...activeMemo, category: targetCategory }
      without.splice(lastIdx + 1, 0, moved)
      newDisplay = without
    } else {
      const oldIndex = updatedMemos.findIndex(m => m.id === active.id)
      const newIndex = updatedMemos.findIndex(m => m.id === over.id)
      newDisplay = arrayMove(updatedMemos, oldIndex, newIndex)
    }

    onMoveMemoToCategory(active.id, targetCategory, newDisplay)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 py-2">
        <div ref={menuRef} className="relative">
          <Button
            variant="ghost"
            size="sm"
            className="relative"
            title="設定"
            aria-label="設定"
            aria-haspopup="menu"
            aria-expanded={showMenu}
            onClick={() => setShowMenu(v => !v)}
          >
            <Settings className="h-4 w-4" />
            {autoBackup?.status === 'needs-permission' && (
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-destructive" aria-hidden="true" />
            )}
          </Button>
          {showMenu && (
            <div
              role="menu"
              className="absolute left-0 top-full mt-1 z-50 min-w-[200px] rounded-md border bg-popover p-1 shadow-md"
            >
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-accent"
                onClick={() => { setShowMenu(false); onExport() }}
              >
                <Download className="h-4 w-4" />
                エクスポート
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={isImporting}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
                onClick={() => { setShowMenu(false); fileInputRef.current?.click() }}
              >
                <Upload className="h-4 w-4" />
                インポート
              </button>
              {autoBackup?.supported && (
                <>
                  <div role="separator" className="my-1 h-px bg-border" />
                  <AutoBackupMenuItems autoBackup={autoBackup} onClose={() => setShowMenu(false)} />
                </>
              )}
              <div role="separator" className="my-1 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-accent"
                onClick={() => {
                  setShowMenu(false)
                  // Named so a second click brings the same window back instead of opening another.
                  window.open(`${import.meta.env.BASE_URL}manual.html`, 'memo-manual', 'width=960,height=800')
                }}
              >
                <BookOpen className="h-4 w-4" />
                マニュアル
              </button>
            </div>
          )}
        </div>
        {/* Kept outside the menu so it stays mounted while the file picker is open. */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          className="hidden"
          onChange={handleFileChange}
        />
        <Button variant="secondary" size="sm" onClick={onCreate}>
          <Plus className="h-4 w-4 mr-1" />
          登録
        </Button>
      </div>
      {/* Keyed per chosen file so a pending replace confirmation does not carry over. */}
      {pendingImport && (
        <ImportConfirmBar
          key={pendingImport.id}
          importCount={pendingImport.backup.memos.length}
          imageCount={pendingImport.backup.images.length}
          existingCount={memos.length}
          isImporting={isImporting}
          onImport={handleImport}
          onCancel={() => setPendingImport(null)}
        />
      )}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
        <div className="p-2">
          {memos.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              「+」ボタンでメモを作成
            </p>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              {categories.map(cat => (
                <div key={cat}>
                  <CategoryHeader category={cat} count={grouped[cat].length} />
                  <SortableContext
                    items={grouped[cat].map(m => m.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {grouped[cat].map(memo => (
                      <MemoListItem
                        key={memo.id}
                        memo={memo}
                        isSelected={memo.id === selectedId}
                        onSelect={onSelect}
                        onUpdateCategory={onUpdateCategory}
                        allCategories={categories}
                      />
                    ))}
                  </SortableContext>
                </div>
              ))}
            </DndContext>
          )}
        </div>
      </div>
    </div>
  )
}

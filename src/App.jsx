import { useState } from 'react'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable'
import { Editor } from './components/Editor'
import { MemoList } from './components/MemoList'
import { Preview } from './components/Preview'
import { useMemos } from './hooks/useMemos'
import { useIsMobile } from './hooks/useIsMobile'
import { useAutoBackup } from './hooks/useAutoBackup'

const LEFT_PANE_WIDTH = 250

function App() {
  const [isEditing, setIsEditing] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [mobileView, setMobileView] = useState('list')
  const isMobile = useIsMobile()
  const autoBackup = useAutoBackup()

  const {
    memos,
    selectedId,
    editorContent,
    isSaving,
    selectMemo,
    createMemo,
    deleteMemo,
    saveMemo,
    updateContent,
    reorderMemos,
    updateCategory,
    moveMemoToCategory,
    exportMemos,
    importMemos,
    addImages,
  } = useMemos()

  const handleImport = async (backup, mode) => {
    const ok = await importMemos(backup, mode)
    if (ok && mode === 'replace') {
      // The memo being edited or shown may have been deleted.
      setIsEditing(false)
      setIsCreating(false)
      if (isMobile) setMobileView('list')
    }
    return ok
  }

  const handleSelectMemo = (id) => {
    selectMemo(id)
    setIsEditing(false)
    if (isMobile) setMobileView('detail')
  }

  const handleCreate = () => {
    updateContent('')
    setIsCreating(true)
    setIsEditing(true)
    if (isMobile) setMobileView('edit')
  }

  const handleEdit = () => {
    setIsEditing(true)
    if (isMobile) setMobileView('edit')
  }

  const handleSave = async () => {
    if (isCreating) {
      await createMemo(editorContent)
      setIsCreating(false)
    } else {
      await saveMemo(editorContent)
    }
    setIsEditing(false)
    if (isMobile) setMobileView('detail')
  }

  const handleCancel = () => {
    if (isCreating) {
      setIsCreating(false)
    } else if (selectedId) {
      selectMemo(selectedId)
    }
    setIsEditing(false)
    if (isMobile) setMobileView(selectedId ? 'detail' : 'list')
  }

  const handleDelete = async (id) => {
    await deleteMemo(id)
    setIsEditing(false)
    if (isMobile) setMobileView('list')
  }

  const handleBack = () => {
    setMobileView('list')
  }

  if (isMobile) {
    if (mobileView === 'edit') {
      return (
        <div className="h-full w-full overflow-hidden">
          <Editor
            content={editorContent}
            isSaving={isSaving}
            isNew={isCreating}
            onChange={updateContent}
            onSave={handleSave}
            onCancel={handleCancel}
            onAddImages={addImages}
          />
        </div>
      )
    }
    if (mobileView === 'detail') {
      return (
        <div className="h-full w-full overflow-hidden">
          <Preview
            content={editorContent}
            selectedId={selectedId}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onBack={handleBack}
          />
        </div>
      )
    }
    return (
      <div className="h-full w-full overflow-hidden">
        <MemoList
          memos={memos}
          selectedId={selectedId}
          onSelect={handleSelectMemo}
          onCreate={handleCreate}
          onReorder={reorderMemos}
          onUpdateCategory={updateCategory}
          onMoveMemoToCategory={moveMemoToCategory}
          onExport={exportMemos}
          onImport={handleImport}
          autoBackup={autoBackup}
        />
      </div>
    )
  }

  return (
    <div className="h-full w-full overflow-hidden flex">
      <div style={{ width: LEFT_PANE_WIDTH, flexShrink: 0 }} className="h-full border-r">
        <MemoList
          memos={memos}
          selectedId={selectedId}
          onSelect={handleSelectMemo}
          onCreate={handleCreate}
          onReorder={reorderMemos}
          onUpdateCategory={updateCategory}
          onMoveMemoToCategory={moveMemoToCategory}
          onExport={exportMemos}
          onImport={handleImport}
          autoBackup={autoBackup}
        />
      </div>
      <div className="flex-1 h-full overflow-hidden">
        {isEditing ? (
          <ResizablePanelGroup direction="horizontal" className="h-full w-full">
            <ResizablePanel defaultSize={50}>
              <Editor
                content={editorContent}
                isSaving={isSaving}
                isNew={isCreating}
                onChange={updateContent}
                onSave={handleSave}
                onCancel={handleCancel}
                onAddImages={addImages}
              />
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel defaultSize={50}>
              <Preview content={editorContent} onChangeContent={updateContent} />
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <Preview
            content={editorContent}
            selectedId={selectedId}
            onEdit={handleEdit}
            onDelete={handleDelete}
          />
        )}
      </div>
    </div>
  )
}

export default App

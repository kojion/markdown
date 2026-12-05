import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function Preview({ content, selectedId, onEdit, onDelete, onBack }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const isViewMode = onEdit !== undefined

  const handleDeleteClick = () => setConfirmingDelete(true)
  const handleDeleteConfirm = () => { setConfirmingDelete(false); onDelete(selectedId) }
  const handleDeleteCancel = () => setConfirmingDelete(false)

  const deleteButtons = confirmingDelete ? (
    <div className="flex items-center gap-1">
      <span className="text-xs text-muted-foreground mr-1">削除しますか？</span>
      <Button variant="destructive" size="sm" onClick={handleDeleteConfirm}>はい</Button>
      <Button variant="secondary" size="sm" onClick={handleDeleteCancel}>いいえ</Button>
    </div>
  ) : (
    <Button variant="destructive" size="sm" onClick={handleDeleteClick}>
      <Trash2 className="h-4 w-4 mr-1" />
      削除
    </Button>
  )

  return (
    <div className="relative flex h-full flex-col border-l">
      {onBack ? (
        <div className="flex items-center justify-between px-3 py-2 border-b">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            戻る
          </Button>
          {isViewMode && selectedId !== null && (
            <div className="flex gap-1">
              {!confirmingDelete && (
                <Button variant="secondary" size="sm" onClick={onEdit}>
                  <Pencil className="h-4 w-4 mr-1" />
                  編集
                </Button>
              )}
              {deleteButtons}
            </div>
          )}
        </div>
      ) : (
        isViewMode && selectedId !== null && (
          <div className="absolute top-2 right-4 z-10 flex gap-1 items-center">
            {!confirmingDelete && (
              <Button variant="secondary" size="sm" onClick={onEdit}>
                <Pencil className="h-4 w-4 mr-1" />
                編集
              </Button>
            )}
            {deleteButtons}
          </div>
        )
      )}
      <div className="flex-1 overflow-auto p-4">
        {isViewMode && selectedId === null ? (
          <p className="text-center text-sm text-muted-foreground py-8">
            メモを選択するか「+」で作成してください
          </p>
        ) : (
          <div className="prose prose-sm max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {content}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  )
}

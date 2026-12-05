import { Button } from '@/components/ui/button'

export function Editor({ content, isSaving, isNew, onChange, onSave, onCancel }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <span className="text-sm font-semibold">編集</span>
        <div className="flex items-center gap-2">
          {isSaving && (
            <span className="text-xs text-muted-foreground animate-pulse">保存中...</span>
          )}
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isSaving}>
            キャンセル
          </Button>
          <Button variant="secondary" size="sm" onClick={onSave} disabled={isSaving}>
            {isNew ? '登録' : '更新'}
          </Button>
        </div>
      </div>
      <textarea
        className="memo-editor flex-1 p-3"
        value={content}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Markdown でメモを書いてください..."
        autoFocus
      />
    </div>
  )
}

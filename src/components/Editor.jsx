import { useLayoutEffect, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ACCEPTED_TYPES } from '@/lib/images'

// Puts each line of Markdown on a line of its own in place of content[start, end).
function insertLines(content, start, end, lines) {
  const before = content.slice(0, start)
  const after = content.slice(end)
  const prefix = before === '' || before.endsWith('\n') ? '' : '\n'
  const suffix = after.startsWith('\n') ? '' : '\n'
  const text = prefix + lines.join('\n') + suffix
  return { content: before + text + after, caret: before.length + text.length }
}

export function Editor({ content, isSaving, isNew, onChange, onSave, onCancel, onAddImages }) {
  const textareaRef = useRef(null)
  const fileInputRef = useRef(null)
  const contentRef = useRef(content)
  contentRef.current = content
  // Until the user has placed the caret, images go at the end rather than where autofocus put it.
  const caretPlacedRef = useRef(false)
  const pendingCaretRef = useRef(null)
  const [isAddingImages, setIsAddingImages] = useState(false)

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current
    const textarea = textareaRef.current
    if (caret === null || !textarea) return
    pendingCaretRef.current = null
    textarea.focus()
    textarea.setSelectionRange(caret, caret)
  }, [content])

  const addImages = async (files) => {
    if (files.length === 0) return
    setIsAddingImages(true)
    try {
      const lines = await onAddImages(files)
      if (lines.length === 0) return
      // Read the text and caret only now: the user may have kept typing while the images were saved.
      const current = contentRef.current
      const textarea = textareaRef.current
      const [start, end] = caretPlacedRef.current && textarea
        ? [textarea.selectionStart, textarea.selectionEnd]
        : [current.length, current.length]
      const result = insertLines(current, start, end, lines)
      pendingCaretRef.current = result.caret
      caretPlacedRef.current = true
      onChange(result.content)
    } finally {
      setIsAddingImages(false)
    }
  }

  const handleFileChange = (e) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    addImages(files)
  }

  const handlePaste = (e) => {
    const images = [...(e.clipboardData?.files ?? [])].filter(f => f.type.startsWith('image/'))
    if (images.length === 0) return
    e.preventDefault()
    caretPlacedRef.current = true
    addImages(images)
  }

  const markCaretPlaced = () => { caretPlacedRef.current = true }
  const isBusy = isSaving || isAddingImages

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <span className="text-sm font-semibold">編集</span>
        <div className="flex items-center gap-2">
          {isSaving && (
            <span className="text-xs text-muted-foreground animate-pulse">保存中...</span>
          )}
          {isAddingImages && (
            <span className="text-xs text-muted-foreground animate-pulse">画像を保存中...</span>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy}
            aria-label="画像アップロード"
            title="画像アップロード"
          >
            <ImagePlus className="h-4 w-4 md:mr-1" />
            <span className="hidden md:inline">画像アップロード</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isBusy}>
            キャンセル
          </Button>
          <Button variant="secondary" size="sm" onClick={onSave} disabled={isBusy}>
            {isNew ? '登録' : '更新'}
          </Button>
        </div>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        multiple
        className="hidden"
        onChange={handleFileChange}
      />
      <textarea
        ref={textareaRef}
        className="memo-editor flex-1 p-3"
        value={content}
        onChange={(e) => { markCaretPlaced(); onChange(e.target.value) }}
        onPaste={handlePaste}
        onPointerDown={markCaretPlaced}
        onKeyDown={markCaretPlaced}
        placeholder="Markdown でメモを書いてください..."
        autoFocus
      />
    </div>
  )
}

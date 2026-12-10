import { useState, useEffect, useRef } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, MoreHorizontal } from 'lucide-react'

export function MemoListItem({ memo, isSelected, onSelect, onUpdateCategory, allCategories }) {
  const [isHovered, setIsHovered] = useState(false)
  const [showPopover, setShowPopover] = useState(false)
  const [catInput, setCatInput] = useState(memo.category || '一般')
  const catInputRef = useRef(memo.category || '一般')
  const popoverRef = useRef(null)
  const inputRef = useRef(null)
  const itemRef = useRef(null)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: memo.id })
  const setRefs = (node) => {
    setNodeRef(node)
    itemRef.current = node
  }
  const date = new Date(memo.updated_at).toLocaleDateString('ja-JP', { year: 'numeric', month: 'short', day: 'numeric' })

  const handleSave = (valueOverride) => {
    const value = (valueOverride ?? catInput).trim() || '一般'
    if (value !== (memo.category || '一般')) {
      onUpdateCategory(memo.id, value)
    }
    setShowPopover(false)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); handleSave() }
    if (e.key === 'Escape') setShowPopover(false)
  }

  useEffect(() => { catInputRef.current = catInput }, [catInput])

  // Brings a memo selected off screen, such as the one restored at launch, into view.
  useEffect(() => {
    if (isSelected) itemRef.current?.scrollIntoView({ block: 'nearest' })
  }, [isSelected])

  useEffect(() => {
    if (!showPopover) setCatInput(memo.category || '一般')
  }, [memo.category, showPopover])

  useEffect(() => {
    if (!showPopover) return
    const handler = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        handleSave(catInputRef.current)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showPopover])

  useEffect(() => {
    if (showPopover) inputRef.current?.focus()
  }, [showPopover])

  return (
    <div
      ref={setRefs}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className={`relative flex items-center px-2 py-2 cursor-pointer rounded-md hover:bg-accent ${isSelected ? 'bg-accent' : ''}`}
      onClick={() => onSelect(memo.id)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <span
        className="mr-1 text-muted-foreground/40 hover:text-muted-foreground cursor-grab active:cursor-grabbing shrink-0"
        {...attributes} {...listeners}
        onClick={e => e.stopPropagation()}
      >
        <GripVertical className="h-3 w-3" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium">{memo.title}</p>
        <p className="text-[10px] text-muted-foreground">{date}</p>
      </div>
      {(isHovered && !showPopover) && (
        <button
          aria-label="カテゴリを編集"
          className="shrink-0 ml-1 p-0.5 rounded hover:bg-muted text-muted-foreground"
          onClick={e => { e.stopPropagation(); setShowPopover(true) }}
          data-slot="button"
          data-variant="ghost"
          data-size="icon-xs"
        >
          <MoreHorizontal className="h-3 w-3" />
        </button>
      )}
      {showPopover && (
        <div
          ref={popoverRef}
          className="absolute right-0 top-full mt-1 z-50 min-w-[160px] rounded-md border bg-popover p-2 shadow-md"
          onClick={e => e.stopPropagation()}
        >
          <p className="text-[10px] text-muted-foreground mb-1">カテゴリ</p>
          <input
            ref={inputRef}
            aria-label="カテゴリ"
            className="cat-input"
            value={catInput}
            onChange={e => setCatInput(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          {allCategories && allCategories.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {allCategories.map(cat => (
                <span
                  key={cat}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-muted hover:bg-accent cursor-pointer"
                  onMouseDown={e => { e.preventDefault(); setCatInput(cat); handleSave(cat) }}
                >
                  {cat}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors, useDroppable,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable'
import { Button } from '@/components/ui/button'
import { MemoListItem } from './MemoListItem'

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

export function MemoList({ memos, selectedId, onSelect, onCreate, onReorder, onUpdateCategory, onMoveMemoToCategory }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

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
        <span className="text-sm font-semibold">ノート</span>
        <Button variant="secondary" size="sm" onClick={onCreate}>
          <Plus className="h-4 w-4 mr-1" />
          登録
        </Button>
      </div>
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

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowLeft, ImageOff, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getImageUrl, parseImageAlt, parseImageSrc, setImageWidth } from '@/lib/images'
import { cn } from '@/lib/utils'

// Present only in the preview beside the editor: lets an image be clicked to change its size.
// { content, onChange, openAt, setOpenAt }, where openAt is the source offset of the image
// whose size toolbar is open.
const ImageEditContext = createContext(null)

const SIZE_CHOICES = [20, 25, 30, 40, 50, 75, 100]

// Resolves a stored image (images/<id>.<ext>) to an object URL; any other src is returned as is.
// Resolves to undefined while loading and to null when the stored image is missing.
function useImageSrc(src) {
  const id = parseImageSrc(src)
  const [resolved, setResolved] = useState({ id: null, url: null })

  useEffect(() => {
    if (!id) return
    let active = true
    getImageUrl(id).then(url => { if (active) setResolved({ id, url }) })
    return () => { active = false }
  }, [id])

  if (!id) return src
  return resolved.id === id ? resolved.url : undefined
}

// Natural widths of images by URL, so a scaled image is laid out at once when shown again.
const naturalWidths = new Map()

// Resolves to the image's own width in pixels, null when it cannot be loaded, and undefined
// while loading. Only loads when needed.
function useNaturalWidth(url, needed) {
  const cached = url ? naturalWidths.get(url) : undefined
  const [loaded, setLoaded] = useState({ url: null, width: null })

  useEffect(() => {
    if (!needed || !url || cached !== undefined) return
    let active = true
    const img = new Image()
    const done = (width) => {
      naturalWidths.set(url, width)
      if (active) setLoaded({ url, width })
    }
    img.onload = () => done(img.naturalWidth || null)
    img.onerror = () => done(null)
    img.src = url
    return () => { active = false }
  }, [url, needed, cached])

  if (cached !== undefined) return cached
  return loaded.url === url ? loaded.width : undefined
}

function SizeToolbar({ current, onChoose }) {
  const choices = SIZE_CHOICES.map(p => ({ value: p, label: `${p}%` }))
  return (
    <span
      data-image-size-toolbar
      className="absolute left-1 top-1 z-10 flex gap-1 rounded-md border bg-background p-1 text-xs shadow-md"
    >
      {choices.map(({ value, label }) => (
        <button
          key={label}
          type="button"
          className={cn(
            'rounded px-2 py-1 whitespace-nowrap hover:bg-muted',
            value === current && 'bg-primary text-primary-foreground hover:bg-primary',
          )}
          onClick={() => onChoose(value)}
        >
          {label}
        </button>
      ))}
    </span>
  )
}

function MemoImage({ src, alt, node, ...props }) {
  const edit = useContext(ImageEditContext)
  const url = useImageSrc(src)
  const { text, percent, px } = parseImageAlt(alt)
  const natural = useNaturalWidth(url, percent !== null)

  if (url === undefined) return null
  if (url === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-dashed px-2 py-1 text-xs text-muted-foreground">
        <ImageOff className="h-4 w-4" />
        画像が見つかりません
      </span>
    )
  }

  // Wait for the image's own width rather than showing it at full size and then shrinking it.
  if (percent !== null && natural === undefined) return null
  // A percentage is of the image's own width, so it looks the same in the preview and when viewing.
  // Either way the image never grows past the width of the pane (max-width: 100%).
  const widthPx = px ?? (percent !== null && natural ? Math.round(natural * percent / 100) : null)
  const width = widthPx ? `${widthPx}px` : null

  const start = node?.position?.start?.offset
  const end = node?.position?.end?.offset
  if (!edit || start === undefined || end === undefined) {
    return <img {...props} src={url} alt={text} style={width ? { width } : undefined} />
  }

  const isOpen = edit.openAt === start
  // No size means the image's own size, which is what 100% writes too.
  const current = percent ?? (px === null ? 100 : null)

  const choose = (value) => {
    const source = edit.content.slice(start, end)
    const next = setImageWidth(source, value === 100 ? null : value)
    if (next === null || next === source) return
    edit.onChange(edit.content.slice(0, start) + next + edit.content.slice(end))
  }

  // The size goes on the wrapper, so the image fills it and the toolbar sits on the image.
  return (
    <span
      data-image-size-target
      className="relative inline-block max-w-full align-top"
      style={{ margin: '2em 0', ...(width ? { width } : {}) }}
    >
      <img
        {...props}
        src={url}
        alt={text}
        title={props.title ?? 'クリックで大きさを変更'}
        className={cn(
          'cursor-pointer rounded ring-offset-2 hover:ring-2 hover:ring-blue-400',
          isOpen && 'ring-2 ring-blue-500 hover:ring-blue-500',
        )}
        // The wrapper carries the prose margin, so the toolbar sits on the image itself.
        style={{ margin: 0, ...(width ? { width: '100%' } : {}) }}
        onClick={(e) => { e.preventDefault(); edit.setOpenAt(isOpen ? null : start) }}
      />
      {isOpen && <SizeToolbar current={current} onChoose={choose} />}
    </span>
  )
}

const markdownComponents = { img: MemoImage }

// How far below the top of the scrolling pane a heading may sit and still count as the one being read.
const ACTIVE_OFFSET = 24

// The headings of the shown memo, listed at the right; clicking one scrolls to it.
function TableOfContents({ headings, activeIndex }) {
  const minLevel = Math.min(...headings.map(h => h.level))
  return (
    <nav aria-label="目次" className="w-84 shrink-0 overflow-auto border-l px-2 pb-4 pt-12">
      <p className="px-2 pb-2 text-xs font-semibold text-muted-foreground">目次</p>
      <ul className="space-y-0.5">
        {headings.map((h, i) => (
          <li key={i}>
            <button
              type="button"
              className={cn(
                'block w-full cursor-pointer rounded border-l-2 border-transparent py-1 pr-2 text-left text-sm break-words hover:bg-muted',
                h.level - minLevel === 0 && 'font-semibold',
                i === activeIndex
                  ? 'border-primary font-medium text-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              style={{ paddingLeft: `${0.5 + (h.level - minLevel) * 0.75}rem` }}
              onClick={() => h.el.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              {h.text}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

// onChangeContent is given only to the preview beside the editor, where images can be resized.
export function Preview({ content, selectedId, onEdit, onDelete, onBack, onChangeContent }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [openImageAt, setOpenImageAt] = useState(null)
  const imageEdit = useMemo(
    () => (onChangeContent
      ? { content, onChange: onChangeContent, openAt: openImageAt, setOpenAt: setOpenImageAt }
      : null),
    [content, onChangeContent, openImageAt],
  )

  useEffect(() => {
    if (openImageAt === null) return
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest?.('[data-image-size-target]')) {
        setOpenImageAt(null)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [openImageAt])
  const isViewMode = onEdit !== undefined
  // The table of contents is shown only when viewing a memo on a wide screen.
  const showToc = isViewMode && !onBack && selectedId !== null

  const scrollRef = useRef(null)
  const proseRef = useRef(null)
  const [headings, setHeadings] = useState([])
  const [activeIndex, setActiveIndex] = useState(0)

  useLayoutEffect(() => {
    if (!showToc || !proseRef.current) {
      setHeadings([])
      return
    }
    const found = [...proseRef.current.querySelectorAll('h1, h2, h3, h4, h5, h6')]
      .map(el => ({ el, level: Number(el.tagName[1]), text: el.textContent.trim() }))
      .filter(h => h.text)
    setHeadings(found)
  }, [showToc, content])

  // Another memo starts at its top.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [selectedId])

  useEffect(() => {
    const pane = scrollRef.current
    if (!pane || headings.length === 0) return
    let frame = null
    const update = () => {
      frame = null
      const top = pane.getBoundingClientRect().top + ACTIVE_OFFSET
      let index = 0
      headings.forEach((h, i) => { if (h.el.getBoundingClientRect().top <= top) index = i })
      // At the very bottom, the last heading may never reach the top: count it as being read.
      if (pane.scrollTop > 0 && pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 1) {
        index = headings.length - 1
      }
      setActiveIndex(index)
    }
    const onScroll = () => { if (frame === null) frame = requestAnimationFrame(update) }
    update()
    pane.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      pane.removeEventListener('scroll', onScroll)
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [headings])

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
      <div className="flex min-h-0 flex-1">
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-auto p-4">
          {isViewMode && selectedId === null ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              メモを選択するか「+」で作成してください
            </p>
          ) : (
            <div ref={proseRef} className="prose prose-sm max-w-none">
              <ImageEditContext.Provider value={imageEdit}>
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                  {content}
                </ReactMarkdown>
              </ImageEditContext.Provider>
            </div>
          )}
        </div>
        {showToc && headings.length > 0 && (
          <TableOfContents headings={headings} activeIndex={activeIndex} />
        )}
      </div>
    </div>
  )
}

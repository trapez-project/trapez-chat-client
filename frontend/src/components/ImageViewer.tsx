import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import Dialog from '../a11y/Dialog'
import { useAttachmentUrl } from '../hooks/useAttachmentUrl'
import type { MatrixMessage } from '../types/matrix'
import { clampZoom, fitZoom, scrollToKeep, stepZoom, wheelZoom, type Size } from '../utils/zoom'

/**
 * A picture from a message, opened over everything else, to be looked at
 * larger or smaller.
 *
 * It opens fitted to the window, and zooms with the buttons, with + and −
 * (0 fits it again, 1 shows it pixel for pixel), with Ctrl and the wheel —
 * which is also what a touchpad's pinch arrives as — and with two fingers on
 * a touch screen. A picture larger than the window is moved by dragging it,
 * or with the scroll bars.
 *
 * `src` is what the message already shows. If that is the file itself — any
 * picture from an encrypted room, which the browser has opened already, and
 * a small one from any room — it is all there is to show. Otherwise it is
 * the server's smaller copy, shown until the file itself has arrived.
 */
export default function ImageViewer({
  message,
  src,
  whole,
  onClose,
}: {
  message: MatrixMessage
  src: string
  /** Whether `src` is the file itself rather than a smaller copy of it. */
  whole: boolean
  onClose: () => void
}) {
  const { t } = useLingui()
  const titleId = useId()
  const name = message.fileName ?? t`Image`
  const original = useAttachmentUrl(whole ? { fileUrl: undefined } : message)
  const shown = original.url ?? src

  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Size>({ width: 0, height: 0 })
  const [picture, setPicture] = useState<Size | null>(null)
  const [zoom, setZoom] = useState<number | null>(null)
  // A zoom that asked for the point under the pointer to stay put: applied
  // once the picture has been drawn at the new size.
  const pendingScroll = useRef<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const element = boxRef.current
    if (!element) return
    const measure = () => setBox({ width: element.clientWidth, height: element.clientHeight })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const fitted = picture ? fitZoom(picture, box) : 1
  const current = zoom ?? fitted

  /** Changes the zoom, keeping the point at `anchor` (the middle, by default) where it is. */
  const zoomTo = useCallback((next: number, anchor?: { x: number; y: number }) => {
    const element = boxRef.current
    if (element && picture) {
      pendingScroll.current = scrollToKeep(
        anchor ?? { x: element.clientWidth / 2, y: element.clientHeight / 2 },
        { left: element.scrollLeft, top: element.scrollTop },
        { width: element.clientWidth, height: element.clientHeight },
        picture,
        current,
        next,
      )
    }
    setZoom(next)
  }, [picture, current])

  useLayoutEffect(() => {
    const element = boxRef.current
    const scroll = pendingScroll.current
    if (!element || !scroll) return
    pendingScroll.current = null
    element.scrollLeft = scroll.left
    element.scrollTop = scroll.top
  }, [current])

  function onPictureLoad(event: React.SyntheticEvent<HTMLImageElement>) {
    const img = event.currentTarget
    const next = { width: img.naturalWidth, height: img.naturalHeight }
    if (!next.width || !next.height) return
    // The file itself replacing the smaller copy: the same picture with more
    // pixels. It stays the size it was drawn at, only sharper.
    if (picture && zoom !== null && picture.width !== next.width) setZoom(zoom * picture.width / next.width)
    setPicture(next)
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === '+' || event.key === '=') zoomTo(stepZoom(current, 1))
      else if (event.key === '-') zoomTo(stepZoom(current, -1))
      else if (event.key === '0') setZoom(null)
      else if (event.key === '1') zoomTo(1)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current, zoomTo])

  // Ctrl and the wheel, and a touchpad's pinch. Not a passive listener, so
  // that the browser does not zoom the whole page as well.
  useEffect(() => {
    const element = boxRef.current
    if (!element) return
    function onWheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const rect = element!.getBoundingClientRect()
      zoomTo(wheelZoom(current, event.deltaY), { x: event.clientX - rect.left, y: event.clientY - rect.top })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [current, zoomTo])

  // Dragging with one pointer moves the picture; two fingers zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: current }
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const last = pointers.current.get(event.pointerId)
    if (!last) return
    const element = event.currentTarget
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      const rect = element.getBoundingClientRect()
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch.current.distance > 0) {
        zoomTo(clampZoom(pinch.current.zoom * distance / pinch.current.distance), {
          x: (a.x + b.x) / 2 - rect.left,
          y: (a.y + b.y) / 2 - rect.top,
        })
      }
      return
    }
    element.scrollLeft -= event.clientX - last.x
    element.scrollTop -= event.clientY - last.y
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }

  function save() {
    const a = document.createElement('a')
    a.href = shown
    a.download = name
    a.click()
  }

  const drawn = picture ? { width: picture.width * current, height: picture.height * current } : null
  const percent = Math.round(current * 100)
  const button = 'rounded-md px-2.5 py-1.5 text-sm font-medium text-gray-100 ring-1 ring-gray-600 hover:bg-gray-800 disabled:opacity-50'

  return (
    <Dialog
      labelledBy={titleId}
      onClose={onClose}
      panelClassName="flex h-full w-full flex-col overflow-hidden rounded-lg bg-gray-950 text-gray-100 outline-none"
    >
      {/*
        Close stands apart from the rest, so that it is in the top right
        corner however narrow the screen. On a phone the name and the zoom
        controls do not fit in one line; when Close wrapped with them it
        landed somewhere in the second line, which is not where anybody looks
        for it.
      */}
      <div className="flex items-start gap-2 border-b border-gray-800 px-3 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h2 id={titleId} className="min-w-0 flex-1 basis-full truncate py-1.5 text-sm font-semibold sm:basis-0">{name}</h2>
          <div role="group" aria-label={t`Picture size`} className="flex flex-wrap items-center gap-2">
            <button type="button" className={button} onClick={() => zoomTo(stepZoom(current, -1))} aria-label={t`Zoom out`} title={t`Zoom out (−)`}>
              <span aria-hidden="true">−</span>
            </button>
            <span role="status" className="w-14 text-center text-sm tabular-nums">{percent} %</span>
            <button type="button" className={button} onClick={() => zoomTo(stepZoom(current, 1))} aria-label={t`Zoom in`} title={t`Zoom in (+)`}>
              <span aria-hidden="true">+</span>
            </button>
            <button type="button" className={button} onClick={() => setZoom(null)} title={t`Fit to the window (0)`}>
              <Trans>Fit</Trans>
            </button>
            <button type="button" className={button} onClick={() => zoomTo(1)} title={t`Pixel for pixel (1)`}>
              <Trans>Actual size</Trans>
            </button>
          </div>
          <button type="button" className={button} onClick={save}>
            <Trans>Save</Trans>
          </button>
        </div>
        <button type="button" className={`${button} shrink-0`} onClick={onClose} aria-label={t`Close`} title={t`Close (Esc)`}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {!whole && !original.url && (
        <p className="px-3 py-1 text-xs text-gray-400">
          {original.failed
            ? <Trans>The full picture could not be loaded. This is the smaller copy.</Trans>
            : <Trans>Loading the full picture…</Trans>}
        </p>
      )}
      <div
        ref={boxRef}
        className="relative min-h-0 flex-1 cursor-grab touch-none overflow-auto active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="grid place-items-center"
          style={drawn
            ? { width: Math.max(drawn.width, box.width), height: Math.max(drawn.height, box.height) }
            : { width: '100%', height: '100%' }}
        >
          <img
            src={shown}
            alt={name}
            draggable={false}
            onLoad={onPictureLoad}
            className={drawn ? 'max-w-none select-none' : 'max-h-full max-w-full select-none object-contain'}
            style={drawn ? { width: drawn.width, height: drawn.height } : undefined}
          />
        </div>
      </div>
    </Dialog>
  )
}

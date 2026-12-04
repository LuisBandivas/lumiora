import { useCallback, useEffect, useRef, useState } from 'react'

/** The pause between one shot finishing and the next countdown starting. */
export const BURST_GAP_MS = 1000

interface Options {
  /** How many photo slots are still empty. */
  remaining: number
  /** Starts one ordinary shot (its countdown and clip). The hook calls it again after each finished shot. */
  onNext: () => void
}

/**
 * Take all the remaining photos with one press. Each shot is an ordinary shot, so it keeps the person's timer and
 * its capture clip; the only addition is a short pause between shots. The burst ends by itself when the slots are
 * full or a shot fails, and the person can stop it at any time.
 */
export function useBurst({ remaining, onNext }: Options) {
  const [active, setActive] = useState(false)
  const activeRef = useRef(false)
  const timer = useRef<number | null>(null)
  // The parent re-renders with the new count after each shot, so the pause reads the latest value when it ends.
  const remainingRef = useRef(remaining)
  const onNextRef = useRef(onNext)
  useEffect(() => {
    remainingRef.current = remaining
    onNextRef.current = onNext
  })

  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    activeRef.current = false
    setActive(false)
  }, [])

  const start = useCallback(() => {
    if (activeRef.current) return
    activeRef.current = true
    setActive(true)
    onNextRef.current()
  }, [])

  /** Tell the burst a shot has finished. `moreToTake` is false when that was the last empty slot. */
  const shotDone = useCallback((succeeded: boolean, moreToTake: boolean) => {
    if (!activeRef.current) return
    if (!succeeded || !moreToTake) {
      stop()
      return
    }
    timer.current = window.setTimeout(() => {
      timer.current = null
      if (activeRef.current && remainingRef.current > 0) onNextRef.current()
      else stop()
    }, BURST_GAP_MS)
  }, [stop])

  useEffect(() => stop, [stop])

  return { active, start, stop, shotDone }
}

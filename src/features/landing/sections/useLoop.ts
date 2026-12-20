import { useRef, type RefObject } from 'react'
import { useInView, useReducedMotion } from 'motion/react'

/**
 * Looping illustrations only animate while on screen and when motion is
 * allowed; otherwise they render their resting frame.
 */
export function useLoop<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const inView = useInView(ref, { amount: 0.25 })
  const reduce = useReducedMotion()
  return [ref, inView && !reduce]
}

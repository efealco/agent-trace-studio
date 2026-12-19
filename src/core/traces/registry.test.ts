import { beforeEach, describe, expect, it } from 'vitest'
import { getSampleTraces } from './samples'
import { allTraces, IMPORTED_STORAGE_KEY, loadImported, useTraceLibrary } from './registry'

describe('trace library', () => {
  beforeEach(() => localStorage.clear())

  it('loads valid persisted imports and skips invalid or corrupt data', () => {
    const sample = getSampleTraces()[1]!
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null }
    expect(loadImported(storage)).toEqual([])
    store.set(
      IMPORTED_STORAGE_KEY,
      JSON.stringify([{ ...sample, id: 'persisted' }, { nope: true }]),
    )
    expect(loadImported(storage).map((t) => t.id)).toEqual(['persisted'])
    store.set(IMPORTED_STORAGE_KEY, '{corrupt')
    expect(loadImported(storage)).toEqual([])
    store.set(IMPORTED_STORAGE_KEY, '{}')
    expect(loadImported(storage)).toEqual([])
    expect(loadImported(undefined)).toEqual([])
  })

  it('adds, replaces, finds and removes imported traces', () => {
    const s = useTraceLibrary.getState
    expect(s().samples).toHaveLength(5)
    const sample = getSampleTraces()[0]!
    const copy = { ...sample, id: 'mine', title: 'Mine' }
    expect(s().addTrace(copy)).toBe('mine')
    s().addTrace({ ...copy, title: 'Mine v2' })
    expect(s().imported).toHaveLength(1)
    expect(s().getTrace('mine')?.title).toBe('Mine v2')
    expect(s().getTrace(sample.id)?.id).toBe(sample.id)
    expect(s().getTrace('missing')).toBeUndefined()
    expect(allTraces(s())[0]!.id).toBe('mine')
    expect(JSON.parse(localStorage.getItem(IMPORTED_STORAGE_KEY)!)).toHaveLength(1)
    s().removeTrace('mine')
    expect(s().imported).toHaveLength(0)
    expect(JSON.parse(localStorage.getItem(IMPORTED_STORAGE_KEY)!)).toEqual([])
  })
})

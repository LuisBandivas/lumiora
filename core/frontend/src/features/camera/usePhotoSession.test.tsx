// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findTemplate } from '../templates/catalog'
import { usePhotoSession } from './usePhotoSession'

const template = (id: string) => {
  const found = findTemplate(id)
  if (!found) throw new Error(`missing template ${id}`)
  return found
}

function setup(first: string) {
  return renderHook(({ id }) => usePhotoSession(template(id)), { initialProps: { id: first } })
}

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { revokeObjectURL: vi.fn(), createObjectURL: vi.fn() }))
})

describe('template change after photos exist', () => {
  it('brings photos to a template with more slots, in order, and points at the first empty slot', () => {
    const { result, rerender } = setup('2-cut')
    act(() => { result.current.place(['a', 'b']) })
    rerender({ id: '4-cut' })
    let moved = false
    act(() => { moved = result.current.carryOver() })
    expect(moved).toBe(true)
    expect(result.current.slots).toEqual(['a', 'b', null, null])
    expect(result.current.active).toBe(2)
    expect(result.current.carryNotice).toContain('2 slots are left to fill')
  })

  it('warns, and keeps what does not fit, when the new template has fewer slots', () => {
    const { result, rerender } = setup('4-cut')
    act(() => { result.current.place(['a', 'b', 'c']) })
    rerender({ id: 'postcard' })
    act(() => { result.current.carryOver() })
    expect(result.current.slots).toEqual(['a'])
    expect(result.current.carryNotice).toContain(`stayed on ${template('4-cut').name}`)

    rerender({ id: '4-cut' })
    expect(result.current.slots).toEqual([null, 'b', 'c', null])
  })

  it('does nothing when the new template already has photos, when nothing was taken, or when the template is unchanged', () => {
    const fresh = setup('4-cut')
    let moved = true
    act(() => { moved = fresh.result.current.carryOver() })
    expect(moved).toBe(false)

    const same = setup('4-cut')
    act(() => { same.result.current.place(['a']) })
    act(() => { moved = same.result.current.carryOver() })
    expect(moved).toBe(false)
    expect(same.result.current.slots[0]).toBe('a')

    const occupied = setup('2-cut')
    act(() => { occupied.result.current.place(['a']) })
    occupied.rerender({ id: 'postcard' })
    act(() => { occupied.result.current.place(['z']) })
    occupied.rerender({ id: '2-cut' })
    act(() => { moved = occupied.result.current.carryOver() })
    expect(moved).toBe(false)
    expect(occupied.result.current.slots).toEqual(['a', null])
  })

  it('swaps two photos, keeps the moved one selected, and ignores slots that do not exist', () => {
    const { result } = setup('3-cut')
    act(() => { result.current.place(['a', 'b', 'c']) })
    act(() => { result.current.swap(0, 1) })
    expect(result.current.slots).toEqual(['b', 'a', 'c'])
    expect(result.current.active).toBe(1)
    act(() => { result.current.swap(1, 7) })
    act(() => { result.current.swap(-1, 0) })
    expect(result.current.slots).toEqual(['b', 'a', 'c'])
  })

  it('retakes everything on this template only, leaving other templates alone', () => {
    const { result, rerender } = setup('2-cut')
    act(() => { result.current.place(['a', 'b']) })
    rerender({ id: '3-cut' })
    act(() => { result.current.place(['x']) })
    act(() => { result.current.retakeAll() })
    expect(result.current.slots).toEqual([null, null, null])
    expect(result.current.active).toBe(0)
    rerender({ id: '2-cut' })
    expect(result.current.slots).toEqual(['a', 'b'])
  })

  it('forgets the notice and the memory of where photos were when the session is cleared', () => {
    const { result, rerender } = setup('2-cut')
    act(() => { result.current.place(['a']) })
    rerender({ id: '4-cut' })
    act(() => { result.current.carryOver() })
    expect(result.current.carryNotice).not.toBeNull()
    act(() => { result.current.clearAll() })
    expect(result.current.carryNotice).toBeNull()
    expect(result.current.slots.every((slot) => slot === null)).toBe(true)
  })
})

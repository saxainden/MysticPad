import { describe, expect, it } from 'vitest'
import { canGoBack, createHistory, currentHistoryId, goBack, goForward, pushHistory } from '../src/lib/history'

describe('navigation history', () => {
  it('supports back and forward after opening a linked page', () => {
    let history = createHistory('welcome')
    history = pushHistory(history, 'atlas')
    expect(currentHistoryId(history)).toBe('atlas')
    expect(canGoBack(history)).toBe(true)
    history = goBack(history)
    expect(currentHistoryId(history)).toBe('welcome')
    history = goForward(history)
    expect(currentHistoryId(history)).toBe('atlas')
  })
})

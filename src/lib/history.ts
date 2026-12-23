export interface HistoryState {
  stack: string[]
  index: number
}

export function createHistory(initialId?: string): HistoryState {
  return initialId ? { stack: [initialId], index: 0 } : { stack: [], index: -1 }
}

export function currentHistoryId(history: HistoryState): string | undefined {
  return history.index >= 0 ? history.stack[history.index] : undefined
}

export function pushHistory(history: HistoryState, pageId: string): HistoryState {
  if (currentHistoryId(history) === pageId) return history
  const stack = history.stack.slice(0, history.index + 1)
  stack.push(pageId)
  return { stack, index: stack.length - 1 }
}

export function canGoBack(history: HistoryState): boolean {
  return history.index > 0
}

export function canGoForward(history: HistoryState): boolean {
  return history.index >= 0 && history.index < history.stack.length - 1
}

export function goBack(history: HistoryState): HistoryState {
  if (!canGoBack(history)) return history
  return { ...history, index: history.index - 1 }
}

export function goForward(history: HistoryState): HistoryState {
  if (!canGoForward(history)) return history
  return { ...history, index: history.index + 1 }
}

export function replaceHistoryId(history: HistoryState, fromId: string, toId: string): HistoryState {
  return {
    ...history,
    stack: history.stack.map((id) => (id === fromId ? toId : id)),
  }
}

export function dropHistoryId(history: HistoryState, pageId: string): HistoryState {
  const stack = history.stack.filter((id) => id !== pageId)
  if (stack.length === 0) return { stack: [], index: -1 }
  const index = Math.min(history.index, stack.length - 1)
  return { stack, index }
}

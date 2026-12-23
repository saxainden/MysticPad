import type { SqlJsStatic } from 'sql.js'

let sqlPromise: Promise<SqlJsStatic> | null = null

export async function loadSqlJs(): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    sqlPromise = (async () => {
      const initSqlJs = (await import('sql.js')).default
      return initSqlJs({
        locateFile: () =>
          typeof window === 'undefined'
            ? new URL('../../node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url).pathname
            : './sql-wasm.wasm',
      })
    })()
  }
  return sqlPromise
}

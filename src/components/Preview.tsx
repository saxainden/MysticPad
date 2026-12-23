import { useMemo } from 'react'
import { renderMarkdown } from '../lib/markdown'
import type { WikiPage } from '../lib/types'

interface PreviewProps {
  page: WikiPage
  pages: WikiPage[]
  autoLink: boolean
  resolveAttachment: (src: string) => string
  onOpenTitle: (title: string) => void
  onOpenFile?: (href: string) => void
}

export function Preview({ page, pages, autoLink, resolveAttachment, onOpenTitle, onOpenFile }: PreviewProps) {
  const html = useMemo(
    () =>
      renderMarkdown(page.content, {
        pages,
        autoLink,
        currentTitle: page.title,
        resolveAttachment,
      }),
    [page.content, page.title, pages, autoLink, resolveAttachment],
  )

  return (
    <article
      className="preview"
      data-testid="preview"
      onClick={(event) => {
        const target = event.target as HTMLElement
        const wiki = target.closest('a.wiki-link') as HTMLAnchorElement | null
        if (wiki) {
          event.preventDefault()
          const title = wiki.dataset.wikiTitle
          if (title) onOpenTitle(title)
          return
        }
        const fileLink = target.closest('a.notebook-file') as HTMLAnchorElement | null
        if (fileLink) {
          event.preventDefault()
          const href = fileLink.dataset.fileHref
          if (href) onOpenFile?.(href)
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
}

export function htmlToMarkdown(html: string): string {
  let text = html.replace(/\r\n/g, '\n')
  text = text.replace(/<script[\s\S]*?<\/script>/gi, '')
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '')
  text = text.replace(/<br\s*\/?>/gi, '\n')
  text = text.replace(/<\/p>/gi, '\n\n')
  text = text.replace(/<\/div>/gi, '\n')
  text = text.replace(/<\/h([1-6])>/gi, '\n\n')
  text = text.replace(/<h([1-6])[^>]*>/gi, (_, level: string) => `${'#'.repeat(Number(level))} `)
  text = text.replace(/<(strong|b)[^>]*>/gi, '**')
  text = text.replace(/<\/(strong|b)>/gi, '**')
  text = text.replace(/<(em|i)[^>]*>/gi, '*')
  text = text.replace(/<\/(em|i)>/gi, '*')
  text = text.replace(/<code[^>]*>/gi, '`')
  text = text.replace(/<\/code>/gi, '`')
  text = text.replace(/<li[^>]*>/gi, '- ')
  text = text.replace(/<\/li>/gi, '\n')
  text = text.replace(/<\/?(ul|ol)[^>]*>/gi, '\n')
  text = text.replace(/<a [^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
  text = text.replace(/<img [^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*>/gi, '![$2]($1)')
  text = text.replace(/<img [^>]*alt=["']([^"']*)["'][^>]*src=["']([^"']+)["'][^>]*>/gi, '![$1]($2)')
  text = text.replace(/<img [^>]*src=["']([^"']+)["'][^>]*>/gi, '![]($1)')
  text = text.replace(/<[^>]+>/g, '')
  text = decodeEntities(text)
  return text.replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

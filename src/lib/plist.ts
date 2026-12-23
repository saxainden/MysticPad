export interface SimplePlist {
  [key: string]: string | number | boolean | SimplePlist
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

export function parseXmlPlist(xml: string): SimplePlist {
  const result: SimplePlist = {}
  const dictMatch = xml.match(/<dict>([\s\S]*)<\/dict>/i)
  if (!dictMatch) return result
  const body = dictMatch[1]
  const pair = /<key>([\s\S]*?)<\/key>\s*<(string|integer|real|true|false)(?:\s*\/>|>([\s\S]*?)<\/\2>)/gi
  let match: RegExpExecArray | null
  while ((match = pair.exec(body))) {
    const key = decodeXml(match[1].trim())
    const type = match[2].toLowerCase()
    if (type === 'true') result[key] = true
    else if (type === 'false') result[key] = false
    else if (type === 'integer' || type === 'real') result[key] = Number(match[3] ?? 0)
    else result[key] = decodeXml((match[3] ?? '').trim())
  }
  return result
}

export function plistString(plist: SimplePlist, key: string): string | undefined {
  const value = plist[key]
  return typeof value === 'string' ? value : undefined
}

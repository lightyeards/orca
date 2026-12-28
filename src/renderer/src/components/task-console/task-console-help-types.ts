export type HelpTone = 'default' | 'note' | 'success' | 'warning' | 'destructive'

export type HelpStepItem = {
  step: string
  title: string
  description: string
  tone?: HelpTone
}

export type HelpTableRow = {
  command: string
  commandTone?: HelpTone
  behavior: string
  detail: string
}

export type HelpFeatureCard = {
  tag: string
  tagTone?: HelpTone
  title: string
  description: string
  shortcut?: string
}

export type HelpExampleItem = {
  title: string
  prompt: string
  description: string
}

export type HelpFaqItem = {
  question: string
  answer: string
}

export type HelpSection =
  | {
      kind: 'steps'
      title: string
      items: HelpStepItem[]
    }
  | {
      kind: 'table'
      title: string
      headers: [string, string, string]
      rows: HelpTableRow[]
    }
  | {
      kind: 'cards'
      title: string
      columns?: 2 | 3
      items: HelpFeatureCard[]
    }
  | {
      kind: 'examples'
      title: string
      items: HelpExampleItem[]
    }
  | {
      kind: 'callout'
      tone: 'note' | 'success' | 'warning'
      title: string
      body: string
    }
  | {
      kind: 'faq'
      title: string
      items: HelpFaqItem[]
    }

export type HelpChapter = {
  id: string
  number: string
  group: string
  kicker: string
  navTitle?: string
  title: string
  summary: string
  keywords: string[]
  sections: HelpSection[]
}

export type HelpSearchMatch = {
  chapter: HelpChapter
  snippet: string
}

function collectChapterText(chapter: HelpChapter): string[] {
  const parts: string[] = [
    chapter.number,
    chapter.group,
    chapter.kicker,
    chapter.title,
    chapter.summary,
    ...chapter.keywords
  ]
  for (const section of chapter.sections) {
    parts.push(section.title)
    switch (section.kind) {
      case 'steps':
        for (const item of section.items) {
          parts.push(item.step, item.title, item.description)
        }
        break
      case 'table':
        for (const row of section.rows) {
          parts.push(row.command, row.behavior, row.detail)
        }
        break
      case 'cards':
        for (const card of section.items) {
          parts.push(card.tag, card.title, card.description, card.shortcut ?? '')
        }
        break
      case 'examples':
        for (const example of section.items) {
          parts.push(example.title, example.prompt, example.description)
        }
        break
      case 'callout':
        parts.push(section.body)
        break
      case 'faq':
        for (const faq of section.items) {
          parts.push(faq.question, faq.answer)
        }
        break
    }
  }
  return parts.filter(Boolean)
}

export function searchHelpChapters(chapters: HelpChapter[], rawQuery: string): HelpSearchMatch[] {
  const tokens = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) {
    return []
  }

  const results: HelpSearchMatch[] = []
  for (const chapter of chapters) {
    const chunks = collectChapterText(chapter)
    const haystack = chunks.join(' ').toLowerCase()
    if (!tokens.every((token) => haystack.includes(token))) {
      continue
    }
    const matchedChunk =
      chunks.find((chunk) => tokens.some((token) => chunk.toLowerCase().includes(token))) ??
      chapter.summary
    results.push({
      chapter,
      snippet: matchedChunk.length > 110 ? `${matchedChunk.slice(0, 110)}…` : matchedChunk
    })
  }
  return results
}

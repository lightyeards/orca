import React, { useContext, useMemo } from 'react'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { NativeChatCodeBlock } from '@/components/native-chat/markdown/code/NativeChatCodeBlock'
import { NativeChatMarkdownCodeBlockContext } from '@/components/native-chat/markdown/native-chat-markdown-code-block-context'
import '@/components/native-chat/markdown/native-chat-markdown.css'
import { cn } from '@/lib/class-names'
import { TaskConsoleHtmlCard } from './TaskConsoleHtmlCard'
import { TaskConsoleZoomableMermaid } from './TaskConsoleZoomableMermaid'
import {
  classifyRichHtmlBlock,
  normalizeMermaidFenceSource
} from './task-console-rich-markdown-utils'

function extractFenceText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractFenceText).join('')
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractFenceText(node.props.children)
  }
  return ''
}

function TaskConsoleRichCodeBlock({
  children,
  language,
  sourceLine,
  fenceClosed = false
}: {
  children?: React.ReactNode
  language?: string
  sourceLine?: number
  fenceClosed?: boolean
}): React.JSX.Element {
  const { growing } = useContext(NativeChatMarkdownCodeBlockContext)
  const code = extractFenceText(children)
  const previewAvailable = !growing || fenceClosed

  const mermaid = normalizeMermaidFenceSource(language, code)
  if (mermaid.isMermaid) {
    return (
      <TaskConsoleZoomableMermaid
        source={mermaid.source}
        isMindmap={mermaid.isMindmap}
        streaming={!previewAvailable}
      />
    )
  }

  const htmlKind = classifyRichHtmlBlock(language, code)
  if (htmlKind === 'auto-preview' || htmlKind === 'preview-available') {
    return (
      <TaskConsoleHtmlCard
        code={code}
        language={language}
        defaultPreview={htmlKind === 'auto-preview'}
        previewAvailable={previewAvailable}
      />
    )
  }

  return (
    <NativeChatCodeBlock language={language} sourceLine={sourceLine} fenceClosed={fenceClosed}>
      {children}
    </NativeChatCodeBlock>
  )
}

export function TaskConsoleRichMarkdown({
  content,
  streaming = false,
  className
}: {
  content: string
  streaming?: boolean
  className?: string
}): React.JSX.Element {
  const codeBlockContext = useMemo(() => ({ growing: streaming }), [streaming])
  return (
    <NativeChatMarkdownCodeBlockContext.Provider value={codeBlockContext}>
      <CommentMarkdown
        content={content}
        variant="document"
        math
        growing={streaming}
        renderMermaid={false}
        renderCodeBlock={TaskConsoleRichCodeBlock}
        unknownHtmlAsText
        singleTildeStrikethrough={false}
        className={cn(
          'native-chat-markdown overflow-x-auto wrap-anywhere whitespace-normal',
          className
        )}
      />
    </NativeChatMarkdownCodeBlockContext.Provider>
  )
}

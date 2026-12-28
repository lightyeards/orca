import React, { useMemo, useRef, useState } from 'react'
import { Check, Code2, Copy, Eye, Globe, Maximize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { NativeChatVisualFrame } from '@/components/native-chat/media/visuals/NativeChatVisualFrame'
import type { NativeChatVisualDocument } from '@/components/native-chat/media/visuals/native-chat-visual-read-client'
import { NativeChatHighlightedCode } from '@/components/native-chat/markdown/code/NativeChatHighlightedCode'
import { useTranslate } from '@/i18n/use-translate'
import {
  extractHtmlCardTitle,
  hashInlineVisualContent,
  prepareHtmlForVisualFrame
} from './task-console-rich-markdown-utils'

export function TaskConsoleHtmlCard({
  code,
  language,
  defaultPreview,
  previewAvailable
}: {
  code: string
  language?: string
  defaultPreview: boolean
  previewAvailable: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const boxRef = useRef<HTMLDivElement | null>(null)
  const dialogFrameHostRef = useRef<HTMLDivElement | null>(null)
  const [viewMode, setViewMode] = useState<'preview' | 'code'>(defaultPreview ? 'preview' : 'code')
  const [retired, setRetired] = useState(false)
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const isSvg = language?.trim().toLowerCase() === 'svg'
  const title = useMemo(
    () =>
      extractHtmlCardTitle(language, code) ??
      (isSvg
        ? t('settings.taskConsole.richMarkdown.svgPreview', 'SVG preview')
        : t('settings.taskConsole.richMarkdown.htmlPreview', 'HTML preview')),
    [code, isSvg, language, t]
  )

  const visualDocument = useMemo<NativeChatVisualDocument>(() => {
    const html = prepareHtmlForVisualFrame(language, code)
    const revision = hashInlineVisualContent(html)
    return {
      revision,
      html,
      path: `${revision}.html`,
      hasLocalImages: false
    }
  }, [code, language])

  const showingPreview = viewMode === 'preview' && previewAvailable && !retired

  const copySource = (): void => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    })
  }

  return (
    <>
      <div
        ref={boxRef}
        dir="ltr"
        data-testid="task-console-html-card"
        data-view-mode={showingPreview ? 'preview' : 'code'}
        className="my-3 min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-card shadow-xs"
      >
        <div className="relative z-10 flex min-h-9 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border/60 bg-muted/30 px-3 py-1">
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Globe className="size-3.5 shrink-0 text-callout-note" aria-hidden />
            <span className="truncate text-foreground/90">{title}</span>
            {!previewAvailable ? (
              <span className="shrink-0 text-[11px] text-muted-foreground">
                · {t('settings.taskConsole.richMarkdown.streamingHtml', 'Generating preview…')}
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <ToggleGroup
              type="single"
              variant="segmented-pill"
              spacing={0.5}
              value={showingPreview ? 'preview' : 'code'}
              onValueChange={(value) => {
                if (value === 'preview' || value === 'code') {
                  if (value === 'preview') {
                    setRetired(false)
                  }
                  setViewMode(value)
                }
              }}
              aria-label={title}
            >
              <ToggleGroupItem
                value="preview"
                disabled={!previewAvailable}
                data-testid="task-console-html-tab-preview"
              >
                <Eye className="size-3" aria-hidden />
                {t('settings.taskConsole.richMarkdown.viewPreview', 'Preview')}
              </ToggleGroupItem>
              <ToggleGroupItem value="code" data-testid="task-console-html-tab-code">
                <Code2 className="size-3" aria-hidden />
                {t('settings.taskConsole.richMarkdown.viewSource', 'Code')}
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              aria-label={t('settings.taskConsole.richMarkdown.copyCode', 'Copy code')}
              title={
                copied
                  ? t('settings.taskConsole.richMarkdown.copied', 'Copied')
                  : t('settings.taskConsole.richMarkdown.copyCode', 'Copy code')
              }
              onClick={copySource}
            >
              {copied ? (
                <Check className="size-3.5 text-status-success" />
              ) : (
                <Copy className="size-3.5" />
              )}
            </Button>
            {previewAvailable ? (
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                data-testid="task-console-html-expand"
                aria-label={t('settings.taskConsole.richMarkdown.expandFullscreen', 'Expand')}
                title={t('settings.taskConsole.richMarkdown.expandFullscreen', 'Expand')}
                onClick={() => setExpanded(true)}
              >
                <Maximize2 className="size-3.5" />
              </Button>
            ) : null}
          </div>
        </div>

        {showingPreview ? (
          <div className="bg-chat-canvas p-3" data-testid="task-console-html-preview-body">
            <NativeChatVisualFrame
              document={visualDocument}
              title={title}
              themeScope={boxRef}
              onRetired={() => setRetired(true)}
            />
          </div>
        ) : (
          <pre
            data-testid="task-console-html-source-body"
            className="scrollbar-sleek m-0 max-h-96 max-w-full overflow-auto bg-chat-code-surface p-3 font-mono text-chat-code leading-relaxed text-chat-code-foreground"
          >
            <code>
              <NativeChatHighlightedCode
                code={code}
                language={isSvg ? 'xml' : 'html'}
                streaming={!previewAvailable}
              />
            </code>
          </pre>
        )}
      </div>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex max-h-[88vh] max-w-5xl flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div
            ref={dialogFrameHostRef}
            className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-chat-canvas p-3"
          >
            {expanded ? (
              <NativeChatVisualFrame
                document={visualDocument}
                title={title}
                themeScope={dialogFrameHostRef}
                onRetired={() => setExpanded(false)}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

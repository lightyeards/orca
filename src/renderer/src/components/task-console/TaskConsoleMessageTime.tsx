import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { useIntlLocale } from '@/i18n/use-translate'

const MESSAGE_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: 'short',
  timeStyle: 'short'
}
const FULL_MESSAGE_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: 'medium',
  timeStyle: 'medium'
}

export function TaskConsoleMessageTime({ timestamp }: { timestamp: number }): React.JSX.Element {
  const locale = useIntlLocale()
  return (
    <time
      dateTime={new Date(timestamp).toISOString()}
      title={uiDateTimeFormat(FULL_MESSAGE_TIME_FORMAT, locale).format(timestamp)}
      className="shrink-0 tabular-nums"
    >
      {uiDateTimeFormat(MESSAGE_TIME_FORMAT, locale).format(timestamp)}
    </time>
  )
}

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { botJobIds } from '@/store/bots'

/** Ready-made tasks for the accounts a Bot has. */
export function JobIdeas({ accounts, onPick }: { accounts: readonly string[]; onPick: (prompt: string) => void }) {
  const { t } = useI18n()
  const jobs = botJobIds(accounts)

  if (jobs.length === 0) {
    return null
  }

  return (
    <div aria-label={t.botDesk.jobIdeas} className="flex flex-wrap gap-1.5" role="group">
      {jobs.map(id => (
        <Button key={id} onClick={() => onPick(t.botDesk.jobs[id].prompt)} size="xs" type="button" variant="outline">
          {t.botDesk.jobs[id].label}
        </Button>
      ))}
    </div>
  )
}

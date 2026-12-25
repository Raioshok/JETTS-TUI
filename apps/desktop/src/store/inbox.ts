import { computed } from 'nanostores'

import { $clarifyRequests, type ClarifyRequest, clearClarifyRequest } from './clarify'
import { $cronJobs } from './cron'
import { $gateway } from './gateway'
import { $approvalRequests, type ApprovalRequest } from './prompts'
import { $attentionSessionIds, $sessionStates } from './session-states'

/** A session stopped until the user answers. `approval` / `question` are set
 *  when it can be answered from the Inbox; otherwise (a password or secret) the
 *  user opens the session. */
export interface InboxRequest {
  approval?: ApprovalRequest
  question?: ClarifyRequest
  runtimeId: string
  storedId: string
}

export const $inboxRequests = computed(
  [$attentionSessionIds, $approvalRequests, $clarifyRequests],
  (attention, approvals, questions): InboxRequest[] => {
    if (attention.length === 0) {
      return []
    }

    const waiting = new Set(attention)

    // Read, not subscribed: states change on every streamed token.
    return Object.entries($sessionStates.get()).flatMap(([runtimeId, { needsInput, storedSessionId }]) =>
      storedSessionId && needsInput && waiting.has(storedSessionId)
        ? [{ approval: approvals[runtimeId], question: questions[runtimeId], runtimeId, storedId: storedSessionId }]
        : []
    )
  }
)

/** The sidebar badge counts only what is stuck on the user. */
export const $inboxCount = computed($attentionSessionIds, ids => new Set(ids).size)

export const $failedCronJobs = computed($cronJobs, jobs => jobs.filter(job => job.enabled && job.last_error))

export async function answerQuestion(question: ClarifyRequest, answer: string): Promise<void> {
  const gateway = $gateway.get()

  if (!gateway) {
    throw new Error('gateway disconnected')
  }

  await gateway.request('clarify.respond', { answer, request_id: question.requestId })
  clearClarifyRequest(question.requestId, question.sessionId)
}

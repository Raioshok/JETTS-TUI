import { computed } from 'nanostores'

import { $clarifyRequests, type ClarifyRequest, clearClarifyRequest } from './clarify'
import { $cronJobs } from './cron'
import { $gateway } from './gateway'
import {
  $approvalRequests,
  $secretRequests,
  $sudoRequests,
  type ApprovalRequest,
  type SecretRequest,
  type SudoRequest
} from './prompts'
import { $attentionSessionIds, $sessionStates } from './session-states'

/** A session stopped until the user answers. With none of the requests set (it
 *  was raised before this window connected) the user opens the session. */
export interface InboxRequest {
  approval?: ApprovalRequest
  question?: ClarifyRequest
  runtimeId: string
  secret?: SecretRequest
  storedId: string
  sudo?: SudoRequest
}

export const $inboxRequests = computed(
  [$attentionSessionIds, $approvalRequests, $clarifyRequests, $secretRequests, $sudoRequests],
  (attention, approvals, questions, secrets, sudos): InboxRequest[] => {
    if (attention.length === 0) {
      return []
    }

    const waiting = new Set(attention)

    // Read, not subscribed: states change on every streamed token.
    return Object.entries($sessionStates.get()).flatMap(([runtimeId, { needsInput, storedSessionId }]) =>
      storedSessionId && needsInput && waiting.has(storedSessionId)
        ? [
            {
              approval: approvals[runtimeId],
              question: questions[runtimeId],
              runtimeId,
              secret: secrets[runtimeId],
              storedId: storedSessionId,
              sudo: sudos[runtimeId]
            }
          ]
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

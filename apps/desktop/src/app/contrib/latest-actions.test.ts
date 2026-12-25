import { describe, expect, it, vi } from 'vitest'

import { latestChatActions, latestSidebarActions } from './latest-actions'
import type { ChatActions, SidebarActions } from './types'

function makeChatActions(): ChatActions {
  return {
    onAddContextRef: vi.fn(),
    onAddUrl: vi.fn(),
    onAttachDroppedItems: vi.fn(),
    onAttachImageBlob: vi.fn(),
    onBranchInNewChat: vi.fn(),
    onCancel: vi.fn(),
    onDeleteSelectedSession: vi.fn(),
    onDismissError: vi.fn(),
    onEdit: vi.fn(),
    onPasteClipboardImage: vi.fn(),
    onPickFiles: vi.fn(),
    onPickFolders: vi.fn(),
    onPickImages: vi.fn(),
    onReload: vi.fn(),
    onRemoveAttachment: vi.fn(),
    onRestoreToMessage: vi.fn(),
    onRetryResume: vi.fn(),
    onSteer: vi.fn(),
    onSubmit: vi.fn(),
    onThreadMessagesChange: vi.fn(),
    onToggleSelectedPin: vi.fn(),
    onTranscribeAudio: vi.fn()
  }
}

function makeSidebarActions(): SidebarActions {
  return {
    onArchiveSession: vi.fn(),
    onBranchSession: vi.fn(),
    onDeleteSession: vi.fn(),
    onLoadMoreMessaging: vi.fn(),
    onLoadMoreProfileSessions: vi.fn(),
    onLoadMoreSessions: vi.fn(),
    onManageCronJob: vi.fn(),
    onNewSessionInWorkspace: vi.fn(),
    onNewSessionSplit: vi.fn(),
    onResumeSession: vi.fn(),
    onTriggerCronJob: vi.fn()
  }
}

describe('latestActions adapters', () => {
  it('dereferences the latest steer handler from a stable actions object', async () => {
    const staleSteer = vi.fn(async () => false)
    const latestSteer = vi.fn(async () => true)
    const actions = makeChatActions()
    actions.onSteer = staleSteer
    const adapted = latestChatActions(actions)

    actions.onSteer = latestSteer

    await expect(adapted.onSteer('continue in selected session')).resolves.toBe(true)
    expect(staleSteer).not.toHaveBeenCalled()
    expect(latestSteer).toHaveBeenCalledWith('continue in selected session')
  })

  it('dereferences the latest sidebar handler from a stable actions object', () => {
    const staleResume = vi.fn()
    const latestResume = vi.fn()
    const actions = makeSidebarActions()
    actions.onResumeSession = staleResume
    const adapted = latestSidebarActions(actions)

    actions.onResumeSession = latestResume
    adapted.onResumeSession('session-1')

    expect(staleResume).not.toHaveBeenCalled()
    expect(latestResume).toHaveBeenCalledWith('session-1')
  })

  // An absent optional handler must stay absent through the adapter. Children
  // gate on PRESENCE, not just invocation: onDismissError renders the dismiss
  // button only when defined, onRestoreToMessage gates the restore-confirm
  // flow, and onTranscribeAudio gates voice recording. Wrapping an undefined
  // field in an arrow function makes it unconditionally truthy, which would
  // paint a dead dismiss button and let voice recording run with no
  // transcription backend.
  it('leaves absent optional handlers undefined instead of always-truthy wrappers', () => {
    const chat = makeChatActions()
    chat.onDismissError = undefined
    chat.onRestoreToMessage = undefined
    chat.onTranscribeAudio = undefined

    const adaptedChat = latestChatActions(chat)

    expect(adaptedChat.onDismissError).toBeUndefined()
    expect(adaptedChat.onRestoreToMessage).toBeUndefined()
    expect(adaptedChat.onTranscribeAudio).toBeUndefined()

    const sidebar = makeSidebarActions()
    sidebar.onLoadMoreMessaging = undefined
    sidebar.onLoadMoreProfileSessions = undefined

    const adaptedSidebar = latestSidebarActions(sidebar)

    expect(adaptedSidebar.onLoadMoreMessaging).toBeUndefined()
    expect(adaptedSidebar.onLoadMoreProfileSessions).toBeUndefined()
  })

  it('still late-binds a PRESENT optional handler to the latest closure', async () => {
    const staleTranscribe = vi.fn(async () => 'stale')
    const latestTranscribe = vi.fn(async () => 'latest')
    const actions = makeChatActions()
    actions.onTranscribeAudio = staleTranscribe

    const adapted = latestChatActions(actions)

    actions.onTranscribeAudio = latestTranscribe

    expect(adapted.onTranscribeAudio).toBeTypeOf('function')
    await expect(adapted.onTranscribeAudio!(new Blob())).resolves.toBe('latest')
    expect(staleTranscribe).not.toHaveBeenCalled()
  })
})

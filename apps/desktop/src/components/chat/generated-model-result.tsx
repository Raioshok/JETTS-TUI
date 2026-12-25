'use client'

import { type FC, lazy, Suspense, useEffect, useRef, useState } from 'react'

import { requestComposerInsert } from '@/app/chat/composer/focus'
import { useComposerScope } from '@/app/chat/composer/scope'
import { useSessionView } from '@/app/chat/session-view'
import { navigateWorkspaceHash } from '@/app/routes'
import type { ModelViewerHandle } from '@/components/model-viewer/types'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Loader } from '@/components/ui/loader'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import {
  blenderModelFromResult,
  type BlenderModelResultData,
  detectModelFormat,
  studioDeepLinkHash
} from '@/lib/generated-models'
import { Box, Download, ExternalLink, Eye, Layers3, RefreshCw, Zap } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { recordSessionModel } from '@/store/blender-models'

// three.js is large, and most chats never show a model.
const ModelViewer = lazy(() => import('@/components/model-viewer'))

interface GeneratedModelProps {
  args?: Record<string, unknown>
  modelUrl?: string
  result?: unknown
  title?: string
}

function extractResultErrorMessage(result: unknown): string | null {
  if (!result) {
    return null
  }

  if (typeof result === 'string') {
    const trimmed = result.trim()

    if (!trimmed) {
      return null
    }

    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>

      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim()
      }

      if (typeof parsed.message === 'string' && parsed.success === false) {
        return parsed.message.trim()
      }
    } catch {
      return trimmed.slice(0, 240)
    }
  }

  if (typeof result === 'object') {
    const row = result as Record<string, unknown>

    if (typeof row.error === 'string' && row.error.trim()) {
      return row.error.trim()
    }

    if (typeof row.message === 'string' && row.success === false) {
      return row.message.trim()
    }
  }

  return null
}

export const GeneratedModelResult: FC<GeneratedModelProps> = ({ args, modelUrl, result, title }) => {
  const { t } = useI18n()
  const b3d = t.blender3d
  const scope = useComposerScope()
  const sessionView = useSessionView()
  const viewer = useRef<ModelViewerHandle>(null)
  const isPending = result === undefined && !modelUrl
  const modelData: BlenderModelResultData | null = result !== undefined ? blenderModelFromResult(result) : null

  const resolvedUrl = modelUrl || modelData?.displayUrl || ''
  const resolvedFormat = modelData?.format || detectModelFormat(resolvedUrl || title)
  const displayTitle = title || modelData?.prompt || (typeof args?.prompt === 'string' ? args.prompt : '3D Model')
  const isImageStill = resolvedFormat === 'png'

  const [wireframe, setWireframe] = useState(false)
  const [autoRotate, setAutoRotate] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [triangles, setTriangles] = useState(0)

  // Record completed tool-generated models into the session's 3D context store post-render
  useEffect(() => {
    if (!modelData) {
      return
    }

    const sessionId = sessionView.$runtimeId.get() || '__draft__'

    recordSessionModel(sessionId, {
      durationSeconds: modelData.duration_seconds,
      filename: modelData.filename,
      format: modelData.format,
      localPath: modelData.output_path,
      name: modelData.prompt ? modelData.prompt.slice(0, 35) : modelData.filename,
      prompt: modelData.prompt,
      sessionId,
      sizeBytes: modelData.file_size_bytes,
      url: modelData.displayUrl
    })
  }, [modelData, sessionView])

  const handleSnapshot = () => {
    if (!viewer.current) {
      return
    }

    const link = document.createElement('a')
    link.download = `${modelData?.filename || 'model'}_preview.png`
    link.href = viewer.current.snapshot()
    link.click()
  }

  const handleRefineInChat = () => {
    // The project id lets the agent add a version instead of starting over.
    const project = modelData?.project_id ? `, project_id ${modelData.project_id}` : ''
    requestComposerInsert(`Refine 3D model (${displayTitle}${project}): `, { target: scope.target })
  }

  const handleOpenStudio = () => {
    navigateWorkspaceHash(
      studioDeepLinkHash({
        format: resolvedFormat,
        localPath: modelData?.output_path,
        name: modelData?.filename || displayTitle,
        url: resolvedUrl
      })
    )
  }

  if (isPending) {
    return (
      <div className="my-2.5 max-w-xl rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-md bg-primary/12 text-primary">
              <Box className="size-3.5" />
            </span>
            <span className="text-xs font-semibold text-(--ui-text-primary)">{b3d.generatorTitle}</span>
          </div>
          <span className="font-mono text-[0.6875rem] text-(--ui-text-tertiary)">{b3d.runningHeadless}</span>
        </div>

        <div className="flex h-44 w-full flex-col items-center justify-center gap-2.5 rounded-lg border border-dashed border-(--ui-stroke-secondary) bg-(--ui-bg-card)">
          <Loader className="size-8" type="lemniscate-bloom" />
          <span className="px-4 text-center text-xs font-medium text-(--ui-text-primary)">
            {typeof args?.prompt === 'string' ? args.prompt : b3d.generatingAsset}
          </span>
          <span className="font-mono text-[0.6875rem] text-(--ui-text-tertiary)">{b3d.buildingGeometry}</span>
        </div>
      </div>
    )
  }

  if (!resolvedUrl) {
    const failureText = extractResultErrorMessage(result) || b3d.generationFailed

    return (
      <div className="my-2.5 max-w-xl rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) p-4 shadow-xs">
        <ErrorState description={failureText} title={b3d.generationFailed}>
          <div className="flex justify-center">
            <Button onClick={handleRefineInChat} size="sm" type="button" variant="secondary">
              <Zap className="size-3.5" />
              <span>{b3d.iterateInChat}</span>
            </Button>
          </div>
        </ErrorState>
      </div>
    )
  }

  if (isImageStill) {
    return (
      <div className="my-2.5 max-w-xl overflow-hidden rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) shadow-xs">
        <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) bg-(--ui-bg-card) px-3 py-2">
          <div className="flex items-center gap-2 truncate">
            <Box className="size-3.5 shrink-0 text-primary" />
            <span className="truncate text-xs font-medium text-(--ui-text-primary)">{displayTitle}</span>
          </div>
          <span className="rounded border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) px-2 py-0.5 font-mono text-[0.625rem] text-(--ui-text-secondary)">
            {b3d.pngRender}
          </span>
        </div>
        <div className="flex justify-center bg-(--ui-bg-tertiary) p-3">
          <img alt={displayTitle} className="max-h-72 rounded-lg object-contain" src={resolvedUrl} />
        </div>
        <div className="flex items-center justify-between border-t border-(--ui-stroke-tertiary) bg-(--ui-bg-card) px-3 py-2 text-xs">
          <Button onClick={handleRefineInChat} size="xs" type="button" variant="ghost">
            <Zap className="size-3.5 text-primary" />
            <span>{b3d.refineInChat}</span>
          </Button>
          <a
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            download="render.png"
            href={resolvedUrl}
          >
            <Download className="size-3.5" />
            <span>{b3d.downloadPng}</span>
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="my-2.5 max-w-xl overflow-hidden rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) shadow-xs">
      <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) bg-(--ui-bg-card) px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/12 text-primary">
            <Box className="size-3.5" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-(--ui-text-primary)">{displayTitle}</div>
            {triangles > 0 && (
              <div className="text-[0.65rem] tabular-nums text-(--ui-text-tertiary)">
                {b3d.triangles(triangles.toLocaleString())}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Tip label={b3d.wireframe}>
            <Button
              aria-label={b3d.wireframe}
              aria-pressed={wireframe}
              className={cn('size-7 p-0', wireframe && 'bg-primary/12 text-primary')}
              onClick={() => setWireframe(!wireframe)}
              size="icon"
              type="button"
              variant="ghost"
            >
              <Layers3 className="size-3.5" />
            </Button>
          </Tip>

          <Tip label={b3d.turntable}>
            <Button
              aria-label={b3d.turntable}
              aria-pressed={autoRotate}
              className={cn('size-7 p-0', autoRotate && 'bg-primary/12 text-primary')}
              onClick={() => setAutoRotate(!autoRotate)}
              size="icon"
              type="button"
              variant="ghost"
            >
              <RefreshCw className={cn('size-3.5', )} />
            </Button>
          </Tip>

          <Tip label={b3d.snapshot}>
            <Button
              aria-label={b3d.snapshot}
              className="size-7 p-0"
              onClick={handleSnapshot}
              size="icon"
              type="button"
              variant="ghost"
            >
              <Eye className="size-3.5" />
            </Button>
          </Tip>
        </div>
      </div>

      <div className="relative h-60 w-full overflow-hidden bg-(--ui-bg-tertiary)">
        {loadError ? (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <ErrorState description={loadError} title={b3d.loadFailed}>
              <div className="flex justify-center">
                <Button onClick={() => setLoadError(null)} size="xs" type="button" variant="secondary">
                  {t.common.retry}
                </Button>
              </div>
            </ErrorState>
          </div>
        ) : (
          <Suspense fallback={<Loader className="absolute inset-0 m-auto size-6" />}>
            <ModelViewer
              format={resolvedFormat}
              guardWheel
              onError={setLoadError}
              onReady={setTriangles}
              ref={viewer}
              shading={wireframe ? 'wireframe' : 'textured'}
              spin={autoRotate}
              url={resolvedUrl}
            />
          </Suspense>
        )}
        {!loadError && (
          <div className="pointer-events-none absolute bottom-2 right-3 text-[0.625rem] text-(--ui-text-tertiary)">
            {b3d.orbitHint}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-(--ui-stroke-tertiary) bg-(--ui-bg-card) px-3 py-2 text-xs">
        <Tip label={b3d.iterateTip}>
          <Button onClick={handleRefineInChat} size="xs" type="button" variant="ghost">
            <Zap className="size-3.5 text-primary" />
            <span>{b3d.iterateInChat}</span>
          </Button>
        </Tip>

        <div className="flex items-center gap-2">
          {resolvedUrl && (
            <a
              className="inline-flex items-center gap-1 rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) px-2.5 py-1 text-xs text-(--ui-text-primary) transition-colors hover:bg-(--ui-control-hover-background)"
              download={modelData?.filename || `model.${resolvedFormat}`}
              href={resolvedUrl}
            >
              <Download className="size-3" />
              <span>{b3d.downloadFormat(resolvedFormat.toUpperCase())}</span>
            </a>
          )}

          <Tip label={b3d.openStudioTip}>
            <Button onClick={handleOpenStudio} size="xs" type="button">
              <span>{b3d.openStudio}</span>
              <ExternalLink className="size-3" />
            </Button>
          </Tip>
        </div>
      </div>
    </div>
  )
}

import { Loader } from '@jetts-tui/plugin-sdk'
import { useEffect, useRef, useState } from 'react'

import { openProject, readLink, useCall } from './api'
import { Home } from './home'
import { ProjectView } from './project'

export function BlenderPage() {
  const [link, setLink] = useState(() => readLink(window.location.hash))
  const { mutate } = useCall()
  const importing = useRef('')

  useEffect(() => {
    const follow = () => {
      // Another page is in front; keep this one as it was.
      if (window.location.hash.startsWith('#/blender')) {
        setLink(readLink(window.location.hash))
      }
    }

    window.addEventListener('hashchange', follow)

    return () => window.removeEventListener('hashchange', follow)
  }, [])

  // An older chat model has no project yet: make one from its file, once.
  // eslint-disable-next-line no-restricted-syntax -- a once-only guard, not a mirrored value
  useEffect(() => {
    if (link.path && importing.current !== link.path) {
      importing.current = link.path
      mutate(
        { body: { path: link.path }, path: '/import' },
        { onError: () => openProject(), onSuccess: project => openProject(project.id) }
      )
    }
  }, [link.path, mutate])

  if (link.path) {
    return <Loader className="m-auto size-8" />
  }

  return link.project ? <ProjectView id={link.project} key={link.project} /> : <Home />
}

import { expect, test } from 'vitest'

import { localPreviewTarget } from './local-preview'

test.each(['/srv/app/main.py', 'C:\\work\\app\\main.py', 'D:/work/main.py'])('%s is not joined to the project folder', path => {
  expect(localPreviewTarget(path, 'C:\\other')?.path?.replace(/\\/g, '/')).toBe(path.replace(/\\/g, '/'))
})

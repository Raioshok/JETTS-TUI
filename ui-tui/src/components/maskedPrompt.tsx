import { Box, Text } from '@jetts-tui/ink'
import { useState } from 'react'

import type { Theme } from '../theme.js'

import { PromptFrame } from './prompts.js'
import { TextInput } from './textInput.js'

export function MaskedPrompt({ cols = 80, label, onSubmit, sub, t }: MaskedPromptProps) {
  const [value, setValue] = useState('')

  return (
    <PromptFrame color={t.color.warn} cols={cols} hint="Enter to submit, Esc to cancel" t={t} title={label}>
      {sub && (
        <Box paddingLeft={1}>
          <Text color={t.color.muted}>{sub}</Text>
        </Box>
      )}

      <Box marginTop={1} paddingLeft={1}>
        <Text color={t.color.prompt}>{'❯ '}</Text>
        <TextInput
          color={t.color.text}
          columns={Math.max(20, cols - 6)}
          mask="*"
          onChange={setValue}
          onSubmit={submitted => {
            if (submitted.trim()) {
              onSubmit(submitted)
            }
          }}
          value={value}
        />
      </Box>
    </PromptFrame>
  )
}

interface MaskedPromptProps {
  cols?: number
  label: string
  onSubmit: (v: string) => void
  sub?: string
  t: Theme
}

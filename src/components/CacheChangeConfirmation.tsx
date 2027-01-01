import * as React from 'react'
import { Box, Text } from '../ink.js'
import { Select } from './CustomSelect/index.js'

export function CacheChangeConfirmation({
  kind, label, onConfirm, onCancel,
}: {
  kind: 'model' | 'effort level'
  label: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold>{kind === 'model' ? 'Switch model?' : 'Change effort level?'}</Text>
      <Text>
        This conversation is cached for the current {kind}. Switching to {label} means
        the full history gets re-read. This can take longer and use more tokens.
      </Text>
      <Select
        options={[
          { label: `Yes, switch to ${label}`, value: 'switch' },
          { label: 'No, go back', value: 'back' },
        ]}
        onChange={(choice: string) => choice === 'switch' ? onConfirm() : onCancel()}
        onCancel={onCancel}
      />
    </Box>
  )
}

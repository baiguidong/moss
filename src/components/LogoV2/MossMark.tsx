import * as React from 'react';
import { Box, Text } from '../../ink.js';

export const MOSS_MARK_WIDTH = 5;

export function MossMark() {
  return (
    <Box flexDirection="column" flexShrink={0} width={MOSS_MARK_WIDTH}>
      <Text color="green_FOR_SUBAGENTS_ONLY">▛▖ ▗▜</Text>
      <Text color="green_FOR_SUBAGENTS_ONLY">▌▜▄▛▐</Text>
      <Text color="green_FOR_SUBAGENTS_ONLY">▌ ▀ ▐</Text>
    </Box>
  );
}

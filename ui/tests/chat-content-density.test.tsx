import { expect, test } from 'bun:test';
import { showTurnMarkers } from '../src/renderer-react/components/chat/conversation-navigator';
import { unlinkedOutputs } from '../src/renderer-react/lib/unlinked-outputs';
import type { AssistantOutputFile } from '../src/renderer-react/lib/assistant-output-files';

test('long conversations expose navigation from the second turn', () => {
  for (const count of [1, 2, 3, 4, 30]) {
    expect(showTurnMarkers(count, true)).toBe(count >= 2);
    expect(showTurnMarkers(count, false)).toBe(count >= 4);
  }
});

test('only remove outputs that have a real, exact link in the answer', () => {
  const outputs = ['/a/周报.pdf', '/b/周报.pdf', '/a/chart.png', '/a/files.csv']
    .map(path => ({ path } as AssistantOutputFile));
  const answer = '[打开](/a/周报.pdf) ![图](/a/chart.png) `[代码](/a/files.csv)`';
  expect(unlinkedOutputs(answer, outputs)).toEqual([outputs[1], outputs[3]]);
  expect(unlinkedOutputs('周报.pdf', outputs)).toBe(outputs);
});

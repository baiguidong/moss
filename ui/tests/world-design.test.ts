import { expect, test } from 'bun:test';
import { designFromText, original, parsePipe, samplePipe } from '../src/renderer-react/lib/world-design';

test('agent output keeps unchanged objects and accepts fenced JSON', () => {
  const base = designFromText(JSON.stringify({layout:{salon:{x:-1}},pipe:samplePipe}), original);
  const edited = designFromText('```json\n{"layout":{"salon":{"angle":90}}}\n```', base);
  expect(edited.layout.salon?.x).toBe(-1);
  expect(edited.layout.salon?.angle).toBe(90);
  expect(parsePipe(edited.pipe)).toHaveLength(5);
  expect(base.layout.salon?.angle).toBe(0);
});

test('invalid geometry and unbounded layouts do not reach the renderer', () => {
  for (const line of ['x = sphere(-2)','x = box(1,1,1) | move(1,90,1)','x = eval(1)','x=box(1,1,1) | file()','x=cyl(1,1)\nx=cyl(1,1)']) {
    expect(()=>parsePipe(line)).toThrow();
  }
  expect(()=>designFromText('{"layout":{"library":{"scale":90}}}',original)).toThrow();
  expect(()=>designFromText('{"layout":{"unknown":{}}}',original)).toThrow();
  expect(()=>parsePipe(Array.from({length:101},(_,i)=>'p'+i+'=sphere(1)').join('\n'))).toThrow();
});

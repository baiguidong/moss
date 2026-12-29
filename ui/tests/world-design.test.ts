import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { skyline } from '../../worlds/studio/templates';
import { designFromText, original, parsePipe, proposeDesign, samplePipe } from '../src/renderer-react/lib/world-design';

test('Moss sends the current Bob skill and scene guidance with the active template', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const agentDesktop = {
    async createSession(request: { skillIds:string[] }) {
      expect(request.skillIds).toEqual(['bob']);
      return { summary: { id: 'designer' } };
    },
    async send({sessionId, prompt}: {sessionId:string; prompt:string}) {
      expect(sessionId).toBe('designer');
      for (const file of ['SKILL.md','scenes.md']) {
        expect(prompt).toContain(readFileSync(new URL('../../skills/bob/' + file, import.meta.url), 'utf8'));
      }
      expect(prompt).toContain(skyline.description);
      expect(prompt).toContain('预览器仅接受');
      expect(prompt).toContain('设计一盏台灯');
      return { ok:true, assistantText:JSON.stringify({pipe:samplePipe}) };
    },
  };
  try {
    Object.defineProperty(globalThis, 'window', { configurable:true, value:{agentDesktop} });
    const result = await proposeDesign('设计一盏台灯', original, skyline);
    expect(result.pipe).toBe(samplePipe);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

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

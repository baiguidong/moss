import type { z } from 'zod/v4'
import type { roomOperations } from './WorldRoomTool.js'
import { roomTemplates } from '../../../worlds/studio/room-templates'
import { roomSnapshot, validatePlacements } from '../../../worlds/studio/placement.js'
import {
  decorations, designFromText, furniture, identity, limits, original, putDecoration,
  type Design,
} from '../../../ui/src/renderer-react/lib/world-design'

type Change = z.infer<typeof roomOperations.WorldSave>
type Room = { templateId: string; design?: Design }

function templateFor(room: Room) {
  const template = roomTemplates.find(item => item.id === room.templateId)
  if (!template) throw Error('该房间模板不可用')
  return template
}

function normalize(design: Design) {
  return designFromText(JSON.stringify(design),original)
}

function inspect(room: Room, objectId?: string) {
  const template = templateFor(room)
  const design = room.design ?? original
  const snapshot = roomSnapshot(design,template)
  if (objectId && !decorations(design).some(row => row.id === objectId) &&
    (objectId === 'custom' || !Object.hasOwn(furniture, objectId))) {
    throw Error('找不到该物件，请重新查询房间')
  }
  return {
    ...snapshot, limits, layout:design.layout,
    items: snapshot.items.map(({ pipe, ...row }) => row.id === objectId ? { ...row, pipe } : row),
  }
}

function change(room: Room, patch: Change) {
  const template = templateFor(room)
  const base = room.design ?? original
  const layout: Design['layout'] = {}
  for (const {id,...transform} of patch.layout ?? []) {
    if (layout[id]) throw Error('同一件家具只能提交一次')
    layout[id] = {...identity,...base.layout[id],...transform}
  }
  let next = designFromText(JSON.stringify({layout,theme:patch.theme,plant:patch.plant}),base)
  const seen = new Set<string>()
  for (const id of patch.remove ?? []) {
    if (seen.has(id) || !decorations(next).some(item=>item.id===id)) throw Error('请指定要移除的现有陈设')
    seen.add(id)
    if (id==='custom') {
      next.pipe=''
      delete next.name
      delete next.layout.custom
    } else next.items=next.items?.filter(item=>item.id!==id)
  }
  for (const {id,name,pipe,...transform} of patch.items ?? []) {
    if (seen.has(id)) throw Error('不能对同一陈设重复提交修改')
    seen.add(id)
    const current = decorations(next).find(item=>item.id===id)
    if (!current && id === 'custom') throw Error('请用 item- 开头的新编号添加陈设')
    if (!current && (!name || !pipe || !transform.support || transform.x===undefined || transform.z===undefined)) {
      throw Error('新增陈设需要名称、脚本、支撑面以及 x、z 坐标')
    }
    next = putDecoration(next,{
      id,name:name ?? current!.name,pipe:pipe ?? current!.pipe,
      transform:{...identity,...current?.transform,...transform},
    })
  }
  next = normalize(next)
  validatePlacements(next, template, patch.layout?.length ? undefined : seen)
  return next
}

export const worldRoomEngine = { normalize, inspect, change }

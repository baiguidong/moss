import { z } from 'zod/v4'
import {
  getModelUsage,
  getTotalAPIDuration,
  getTotalAPIDurationWithoutRetries,
  getTotalCostUSD,
  getTotalDuration,
  getTotalLinesAdded,
  getTotalLinesRemoved,
  getTotalToolDuration,
  hasUnknownModelCost,
  setCostStateForRestore,
  setHasUnknownModelCost,
} from '../bootstrap/state.js'
import { ModelUsageSchema } from '../entrypoints/sdk/coreSchemas.js'
import { lazySchema } from '../utils/lazySchema.js'

const costSchema = lazySchema(() => z.object({
  type: z.literal('cost-state'),
  sessionId: z.string(),
  requestedModel: z.string().min(1).optional().catch(undefined),
  totalCostUSD: z.number().nonnegative(),
  totalAPIDuration: z.number().nonnegative(),
  totalAPIDurationWithoutRetries: z.number().nonnegative(),
  totalToolDuration: z.number().nonnegative(),
  totalLinesAdded: z.number().nonnegative(),
  totalLinesRemoved: z.number().nonnegative(),
  totalDuration: z.number().nonnegative(),
  hasUnknownModelCost: z.boolean(),
  modelUsage: z.record(z.string(), ModelUsageSchema()),
}))

export function captureSessionCost(sessionId: string, requestedModel?: string) {
  const totalDuration = getTotalDuration()
  return {
    type: 'cost-state' as const,
    sessionId,
    requestedModel,
    totalCostUSD: getTotalCostUSD(),
    totalAPIDuration: getTotalAPIDuration(),
    totalAPIDurationWithoutRetries: getTotalAPIDurationWithoutRetries(),
    totalToolDuration: getTotalToolDuration(),
    totalLinesAdded: getTotalLinesAdded(),
    totalLinesRemoved: getTotalLinesRemoved(),
    totalDuration,
    startTime: Date.now() - totalDuration,
    modelUsage: structuredClone(getModelUsage()),
    hasUnknownModelCost: hasUnknownModelCost(),
  }
}

export function restoreSessionCost(sessionId: string, tail: string): boolean {
  return restoreSessionSnapshot(sessionId, tail) !== undefined
}

export function restoreSessionSnapshot(sessionId: string, tail: string) {
  const snapshot = readSessionSnapshot(sessionId, tail)
  if (!snapshot) return undefined
  if (snapshot.type === 'cost-state') {
    setCostStateForRestore({ ...snapshot, lastDuration: snapshot.totalDuration })
    if (snapshot.hasUnknownModelCost) setHasUnknownModelCost()
  }
  return { requestedModel: snapshot.requestedModel }
}

const gatewaySchema = lazySchema(() => z.object({
  type: z.literal('gateway-model'),
  sessionId: z.string(),
  requestedModel: z.string().min(1),
}))

export function readSessionSnapshot(sessionId: string, tail: string) {
  let gatewayModel: string | undefined
  for (const line of tail.split('\n').reverse()) {
    if (!line.includes('"cost-state"') && !line.includes('"gateway-model"')) continue
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch {
      continue
    }
    if (line.includes('"gateway-model"')) {
      const gateway = gatewaySchema().safeParse(value)
      if (gateway.success && gateway.data.sessionId === sessionId) {
        gatewayModel ??= gateway.data.requestedModel
        continue
      }
    }
    const result = costSchema().safeParse(value)
    if (!result.success || result.data.sessionId !== sessionId) continue
    return { ...result.data, requestedModel: gatewayModel ?? result.data.requestedModel }
  }
  if (gatewayModel) return { type: 'gateway-model' as const, requestedModel: gatewayModel }
  return undefined
}

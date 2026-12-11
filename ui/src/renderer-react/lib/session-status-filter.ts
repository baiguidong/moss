import type { SessionSummary } from '../types';

export type SessionFilterStatus = 'waiting' | 'working' | 'finished';
type State = Partial<Pick<SessionSummary, 'pendingPlanApproval' | 'busy' | 'projectSessionStatus' | 'messageCount'>> & { waitingForInput?: boolean };

export function sessionFilterStatus(session: State): SessionFilterStatus | undefined {
  if (session.waitingForInput || session.pendingPlanApproval || session.projectSessionStatus === 'waiting_for_user') return 'waiting';
  if (session.busy || session.projectSessionStatus === 'working') return 'working';
  if (session.messageCount || ['completed', 'failed', 'stopped'].includes(session.projectSessionStatus ?? '')) return 'finished';
}

export const sessionStatusLabels: Record<SessionFilterStatus, string> = {
  waiting: '等我处理', working: '工作中', finished: '已结束',
};

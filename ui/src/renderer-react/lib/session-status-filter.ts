import type { SessionSummary } from '../types';

type SessionFilterStatus = 'waiting' | 'working' | 'finished';
type State = Partial<Pick<SessionSummary, 'pendingPlanApproval' | 'busy' | 'projectSessionStatus' | 'messageCount'>>;

export function sessionFilterStatus(session: State, waitingForInput = false): SessionFilterStatus | undefined {
  if (waitingForInput || session.pendingPlanApproval || session.projectSessionStatus === 'waiting_for_user') return 'waiting';
  if (session.busy || session.projectSessionStatus === 'working') return 'working';
  if (session.messageCount || ['completed', 'failed', 'stopped'].includes(session.projectSessionStatus ?? '')) return 'finished';
}

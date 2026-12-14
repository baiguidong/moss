export type ReplyRecovery = { id: string; action: 'retry' | 'model' };
export function latestReplyRecovery(history?: readonly Record<string, any>[]): ReplyRecovery | null;
export const continueFailedReply: string;

export const DEFAULT_DECLARED_CONTEXT_WINDOW: 400000;
export const DECLARED_CONTEXT_WINDOW_CHOICES: readonly [200000, 400000, 600000, 800000, 1000000];
export function normalizeDeclaredContextWindow(size: unknown): number;

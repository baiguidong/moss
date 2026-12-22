export function outputLimitReminder(querySource: string, lastAttempt: boolean): string {
  if (querySource === 'compact' && lastAttempt) {
    return 'The summary was cut off repeatedly. Rewrite it from the beginning in one <summary> block of at most 2,000 words, without a draft. Keep all sections, including who requested what, pending tasks, current work and next steps. Preserve security instructions and limits verbatim and follow any additional retention instructions. Shorten code, quotations and other details.'
  }
  return 'Output token limit hit. Resume directly — no apology, no recap of what you were doing. ' +
    'Pick up mid-thought if that is where the cut happened. Break remaining work into smaller pieces.'
}

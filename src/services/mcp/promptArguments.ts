// Prompt arguments are data. Keep operators and variables literal.
export function parsePromptArguments(input: string): string[] {
  const args: string[] = []
  let i = 0
  while (i < input.length) {
    if (/\s/.test(input[i]!)) {
      i++
      continue
    }
    const start = i
    let value = ''
    while (i < input.length && !/\s/.test(input[i]!)) {
      const char = input[i++]!
      if (char === '"' || char === "'") {
        const from = i
        while (i < input.length && input[i] !== char) {
          if (char === '"' && input[i] === '\\' && i + 1 < input.length) i++
          i++
        }
        if (i < input.length) {
          value += input.slice(from, i++)
        } else if (from === start + 1) {
          value = input.slice(start)
        } else {
          // An unmatched apostrophe inside a word is ordinary punctuation.
          value += char
          i = from
        }
      } else if (char === '\\' && i < input.length && /[\s\p{P}\p{S}]/u.test(input[i]!)) {
        value += input[i++]
      } else {
        value += char
      }
    }
    args.push(value)
  }
  return args
}

declare module 'picomatch' {
  const picomatch: {
    isMatch(input: string, patterns: string | string[], options?: { dot?: boolean }): boolean
  }
  export default picomatch
}

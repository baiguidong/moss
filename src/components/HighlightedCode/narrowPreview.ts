export function narrowPreview(code: string, width: number): string {
  if (width >= 20 || code.length <= 2000) return code
  const end = /[\ud800-\udbff]/.test(code[1999]!) ? 1999 : 2000
  return code.slice(0, end) + '\n... [+' + (code.length - end) + ' chars]'
}

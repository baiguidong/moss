// Turndown supplies Domino elements in the Node runtime.
interface TableElement {
  nodeName: string
  children: ArrayLike<TableElement>
  closest(selector: string): TableElement | null
  getAttribute(name: string): string | null
}

const simpleTables = new WeakMap<TableElement, boolean>()
const nestedTableCells = new WeakSet<TableElement>()
const cellText = new WeakMap<TableElement, string>()

function isSimpleTable(table: TableElement): boolean {
  const cached = simpleTables.get(table)
  if (cached !== undefined) return cached
  const cells = Array.from(table.children).flatMap(section =>
    Array.from(section.children).flatMap(row => Array.from(row.children)),
  )
  const simple = cells.some(cell => cell.nodeName === 'TH')
    && cells.every(cell => (cell.getAttribute('rowspan') ?? '1') === '1'
      && (cell.getAttribute('colspan') ?? '1') === '1')
  simpleTables.set(table, simple)
  const outerCell = table.closest('td, th')
  if (outerCell) nestedTableCells.add(outerCell)
  return simple
}

export const tableCellRule = {
  filter: ['th', 'td'],
  replacement(content: string, cell: TableElement) {
    const table = cell.closest('table')
    if (table && isSimpleTable(table) && !nestedTableCells.has(cell)) {
      cellText.set(cell, content)
    }
    return '\n\n' + content + '\n\n'
  },
}

export const tableRowRule = {
  filter: 'tr',
  replacement(content: string, row: TableElement) {
    const cells = Array.from(row.children).filter(cell => cell.nodeName === 'TD' || cell.nodeName === 'TH')
    const values = cells.map(cell => cellText.get(cell))
    for (const cell of cells) cellText.delete(cell)
    const fallback = '\n\n' + content + '\n\n'
    if (!values.length || !values.every(value => value !== undefined)) return fallback
    const columns = values.map(value => value.trim()
      .replace(/ {2}\n/g, '<br>')
      .replace(/\\[\s\S]|\|/g, match => match === '|' ? '\\|' : match))
    if (columns.some(value => /[\r\n]/.test(value))) return fallback
    return columns.some(Boolean) ? '\n| ' + columns.join(' | ') + ' |\n' : ''
  },
}

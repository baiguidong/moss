import { homedir } from 'os'
import { parseForSecurityFromAst } from '../bash/ast.js'
import { PARSE_ABORTED, parseCommandRaw, type Node } from '../bash/parser.js'
import {
  matchWildcardPattern,
  normalizeBashSpacing,
  permissionRuleExtractPrefix,
} from '../permissions/shellRuleMatching.js'

// Only narrow a dynamic command when we know the names of all the programs.
// Wrappers, interpreters and unrecognized syntax keep all hooks active.
const simplePrograms = new Set([
  'cat', 'date', 'echo', 'git', 'ls', 'pwd', 'uname', 'wc',
])

function collectNames(node: Node, names: string[], depth = 0): boolean {
  if (depth > 64) return false
  const visit = (child: Node) => collectNames(child, names, depth + 1)
  switch (node.type) {
    case 'program':
      return node.children.length === 1 && visit(node.children[0]!)
    case 'command_substitution': {
      const [open, command, close] = node.children
      return node.children.length === 3 &&
        (open?.type === '$(' && close?.type === ')' ||
          open?.type === '`' && close?.type === '`') &&
        command?.type === 'command' && visit(command)
    }
    case 'command': {
      const [name, ...args] = node.children
      if (name?.type !== 'command_name' || !simplePrograms.has(name.text)) {
        return false
      }
      names.push(name.text)
      return args.every(visit)
    }
    case 'string':
      return node.children.every(child =>
        child.type === '"' || child.type === 'string_content' ||
        (child.type === 'command_substitution' && visit(child)),
      )
    case 'concatenation':
      return node.children.every(child => child.type !== 'simple_expansion' && visit(child))
    case 'simple_expansion':
    case 'number':
      return true
    case 'word':
      return !/[\\$`]/.test(node.text)
    default:
      return false
  }
}

function matches(pattern: string, commands: string[], namesOnly: boolean) {
  pattern = normalizeBashSpacing(pattern)
  const prefix = permissionRuleExtractPrefix(pattern)
  if (namesOnly && (prefix !== null ? /\s/.test(prefix) : !/^[\w./+-]+ ?\*$/.test(pattern))) {
    return true
  }
  return commands.some(cmd => {
    if (prefix !== null) return cmd === prefix || cmd.startsWith(prefix + ' ')
    return matchWildcardPattern(pattern, cmd)
  })
}

// Resolve a standalone HOME argument without interpolating shell source or
// touching the AST used for actual permissions.
function resolveHomeArgs(root: Node): Node {
  const cmd = root.children[0]
  if (root.children.length !== 1 || cmd?.type !== 'command' ||
    cmd.children[0]?.type !== 'command_name') return root
  const children = cmd.children.map(arg => {
    if ((arg.type === 'simple_expansion' && arg.text === '$HOME') ||
        (arg.type === 'string' && arg.text === '"$HOME"')) {
      // The AST reader unescapes word tokens, including Windows separators.
      return { ...arg, type: 'word', text: homedir().replaceAll('\\', '\\\\'), children: [] }
    }
    return arg
  })
  return { ...root, children: [{ ...cmd, children }] }
}

export async function prepareBashHookMatcher(command: string) {
  // Hooks need the AST even when AST-based permission decisions are disabled.
  const root = await parseCommandRaw(command, true)
  if (!root || root === PARSE_ABORTED) return () => true
  const parsed = parseForSecurityFromAst(command, command.includes('$HOME') ? resolveHomeArgs(root) : root)
  if (parsed.kind === 'simple') {
    const commands = parsed.commands.flatMap(({ argv }) =>
      argv[0] === 'xargs' ? [argv.join(' '), argv.slice(1).join(' ')] : [argv.join(' ')],
    )
    const normalized = commands.map(normalizeBashSpacing)
    return (pattern: string) => matches(pattern, normalized, false)
  }

  if (parsed.kind === 'too-complex' &&
    ['command_substitution', 'simple_expansion', 'string'].includes(parsed.nodeType ?? '')) {
    const names: string[] = []
    if (collectNames(root, names) && names.length) {
      return (pattern: string) => matches(pattern, names, true)
    }
  }
  return () => true
}

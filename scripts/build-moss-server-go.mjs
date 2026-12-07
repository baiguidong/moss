import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../',import.meta.url))
const {version} = JSON.parse(readFileSync(resolve(root,'server/package.json'),'utf8'))
if (!/^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.+-]+)?$/.test(version)) throw new Error('Invalid server version')
const output = resolve(root,process.argv[2] || 'bin/moss-server-go')
mkdirSync(dirname(output),{recursive:true})
execFileSync('go',['-C',resolve(root,'services/moss-server'),'build','-trimpath','-ldflags','-X main.version='+version,'-o',output,'.'],
  {env:{...process.env,CGO_ENABLED:'0'},stdio:'inherit'})

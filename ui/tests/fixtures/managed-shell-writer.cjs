// Bounded, local slow download surrogate. The detached lifetime of the writer
// is deliberate, but it stays in the original process group or Windows Job.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const [name, mode = 'orphan'] = process.argv.slice(2);
if (!/^[a-z0-9-]+$/i.test(name)) throw new Error('Invalid fixture name');
if (mode === 'orphan' || mode === 'parent') {
  const child = spawn(process.execPath, [__filename, name, mode === 'orphan' ? 'parent' : 'writer'], {
    stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true,
  });
  child.unref();
  fs.writeFileSync(name + '.' + mode, String(process.pid));
} else {
  const deadline = Date.now() + 120000;
  fs.appendFileSync(name + '.starts', process.pid + '\n');
  console.log('writer online ' + name);
  if (mode === 'writer') process.on('SIGTERM', () => fs.writeFileSync(name + '.term', 'exit deferred'));
  const timer = setInterval(() => {
    if (Date.now() > deadline || fs.existsSync('release-all') || fs.existsSync(name + '.done')) {
      clearInterval(timer);
      console.log('writer released ' + name);
      process.exitCode = mode === 'fail' ? 7 : 0;
    } else if (!fs.existsSync(name + '.pause')) {
      fs.appendFileSync(name + '.part', Buffer.alloc(1024));
    }
  }, 40);
}

// The static server for the viewer pages, run as `node -e SERVER_JS <dir> <host> <port>`. It
// serves only <name>.html files from <dir>, and /<first 8 characters of a session id> as that
// session's page, so the link fits one line on a phone. register.tsx starts it (the loader keeps $ in that file).

// Runs in a short-lived Node process. Unlike a shell background command, the same spawn options
// work on Windows; process.execPath keeps the detached viewer on the same Node binary.
export const LAUNCHER_JS = `
const fs = require('fs'), path = require('path'), { spawn } = require('child_process')
const [dir, host, port, log, server] = process.argv.slice(1)
fs.mkdirSync(dir, { recursive: true })
fs.mkdirSync(path.dirname(log), { recursive: true })
const logFd = fs.openSync(log, 'a')
const child = spawn(process.execPath, ['-e', server, dir, host, port], {
  detached: true,
  stdio: ['ignore', logFd, logFd],
  windowsHide: true,
})
child.on('error', (err) => { console.error(err); process.exitCode = 1 })
child.unref()
`

export const SERVER_JS = `
const http = require('http'), fs = require('fs'), path = require('path')
const [dir, host, port] = process.argv.slice(1)
http.createServer((req, res) => {
  let name = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1))
  if (req.method === 'GET' && /^[0-9a-f]{8}$/.test(name)) {
    let files = []
    try { files = fs.readdirSync(dir) } catch {}
    name = files.filter(f => f.startsWith(name + '-') && f.endsWith('.html')).sort()[0] || ''
  }
  if (req.method !== 'GET' || !/^[\\w-]+\\.html$/.test(name)) { res.writeHead(404); return res.end('Not found') }
  fs.readFile(path.join(dir, name), (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found') }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
    res.end(data)
  })
}).on('error', (err) => {
  // Another session already serves the folder on this port: nothing to do, and no stack trace.
  if (err.code === 'EADDRINUSE') { console.log('viewer port ' + port + ' already served'); process.exit(0) }
  throw err
}).listen(Number(port), host, () => console.log('viewer serving http://' + host + ':' + port))
`

/** "host:port", or undefined when the value is not one. The host "tailscale" is resolved by the caller. */
export function parseAddress(v: string): { host: string; port: string } | undefined {
  const m = /^([\w.-]+):(\d{2,5})$/.exec(v.trim())
  return m ? { host: m[1]!, port: m[2]! } : undefined
}

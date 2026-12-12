// The static server for the viewer pages, run as `node server.js <dir> <host> <port>`. It
// serves only <name>.html files from <dir>, and /<first 8 characters of a session id> as that
// session's page, so the link fits one line on a phone. register.tsx starts it (the loader keeps $ in that file).

export const SERVER_JS = `
const http = require('http'), fs = require('fs'), path = require('path')
const [dir, host, port] = process.argv.slice(2)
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

// Starts the server and exits, run as `node launch.js <server.js> <dir> <host> <port> <log>`.
// No shell on any platform: on Windows an `sh -c` line reached cmd, whose mkdir made a folder
// of every word in the project (#4). The server is detached (its own session on Mac and Linux,
// no console window on Windows) and unref'd, so it outlives the launcher and the Claude session.
// Its output appends to <log>.
export const LAUNCH_JS = `
const fs = require('fs'), path = require('path'), { spawn } = require('child_process')
const [server, dir, host, port, log] = process.argv.slice(2)
fs.mkdirSync(dir, { recursive: true })
fs.mkdirSync(path.dirname(log), { recursive: true })
const out = fs.openSync(log, 'a')
spawn(process.execPath, [server, dir, host, port], { detached: true, stdio: ['ignore', out, out], windowsHide: true }).unref()
`

/** "host:port", or undefined when the value is not one. The host "tailscale" is resolved by the caller. */
export function parseAddress(v: string): { host: string; port: string } | undefined {
  const m = /^([\w.-]+):(\d{2,5})$/.exec(v.trim())
  return m ? { host: m[1]!, port: m[2]! } : undefined
}

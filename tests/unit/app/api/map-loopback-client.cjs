// Dedicated client thread. No DNS, proxy, redirects or non-loopback destinations.
const { parentPort, workerData } = require('node:worker_threads')
const { Socket } = require('node:net')
const { port, connections, depth, path, nonce } = workerData
const users = connections * depth
const sockets = []
const packets = []
let connected = 0
let received = 0
let sentAt
let writeMs
const latencies = []
function sendAll() {
  sentAt = performance.now()
  for (let i = 0; i < connections; i++) sockets[i].write(packets[i])
  writeMs = performance.now() - sentAt
  packets.length = 0
}
for (let i = 0; i < connections; i++) {
  const socket = new Socket()
  sockets.push(socket)
  packets.push(Buffer.from(Array.from({ length: depth }, (_, n) =>
    'GET ' + path + ' HTTP/1.1\r\nHost: 127.0.0.1:' + port +
    '\r\nX-Run: ' + nonce + '\r\nX-Viewer: ' + (i * depth + n) + '\r\n\r\n'
  ).join('')))
  let buffer = Buffer.alloc(0)
  let offset = 0
  socket.on('data', chunk => {
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk
    while (buffer.length) {
      const split = buffer.indexOf('\r\n\r\n')
      if (split < 0) break
      const headers = buffer.toString('ascii', 0, split)
      const length = Number(headers.match(/content-length: (\d+)/i)?.[1])
      if (!headers.startsWith('HTTP/1.1 200 ') || !Number.isSafeInteger(length) ||
          !/cache-control: private, no-store/i.test(headers)) throw Error('Invalid HTTP response')
      const end = split + 4 + length
      if (buffer.length < end) break
      const payload = JSON.parse(buffer.toString('utf8', split + 4, end))
      buffer = buffer.subarray(end)
      const viewer = i * depth + offset++
      if (offset > depth || payload.cells?.length !== 1 || payload.cells[0].count !== 1 ||
          payload.reports?.length !== (viewer === 0 ? 1 : 0) ||
          (viewer === 0 && payload.reports[0].id !== 'two')) throw Error('Incorrect viewer response')
      latencies.push(performance.now() - sentAt)
      if (++received === users) {
        const totalMs = performance.now() - sentAt
        latencies.sort((a,b) => a-b)
        const percentile = p => latencies[Math.ceil(p * users) - 1]
        parentPort.postMessage({ connected, received, writeMs, totalMs,
          firstMs: latencies[0], p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99) })
      }
    }
  })
  socket.on('close', () => {
    if (offset !== depth) throw Error('Premature socket close')
  })
  socket.setNoDelay()
  socket.connect(port, '127.0.0.1', () => {
    if (++connected === connections) sendAll()
  })
}

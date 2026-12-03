// The SDK consumes process messaging on every platform. A Go parent connects
// the trusted preload to the private per-launch socket before loading App code.
import { connect } from 'node:net'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

export async function connectHostdChannel(endpoint) {
  const socket = connect(endpoint)
  await once(socket, 'connect')
  process.connected = true
  process.send = (message, callback) => socket.write(JSON.stringify(message) + '\n', callback)
  process.disconnect = () => socket.end()
  socket.on('error', () => socket.destroy())
  socket.once('close', () => {
    process.connected = false
    process.emit('disconnect')
  })
  const reader = createInterface({ input: socket, crlfDelay: Infinity })
  reader.on('line', line => {
    try { process.emit('message', JSON.parse(line)) }
    catch (error) { socket.destroy(); throw error }
  })
}

import { createLocalMatch } from './match.js'

let match
self.onmessage = ({ data }) => {
  if (data.method === 'start') {
    self.postMessage({ ready: true })
    match = createLocalMatch(data.options,
      state => self.postMessage({ state }),
      checkpoint => { if (checkpoint) self.postMessage({ checkpoint }) })
    match.start()
  } else if (data.method === 'act') match?.act(data.id)
  else if (data.method === 'suspend') {
    match?.dispose()
    self.postMessage({ suspended: true })
  }
  else if (data.method === 'setSpeed') match?.setSpeed(data.ms)
}

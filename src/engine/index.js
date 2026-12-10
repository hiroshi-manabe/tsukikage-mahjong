export { DEFAULT_RULES } from './rules.js'

// All rule adjudication and AI search run off the rendering thread. The view receives
// only public table information plus the human hand. Checkpoints are local save data.
export function createMatch(options, onState, onCheckpoint = () => {}, onError = console.error, onReady = () => {}) {
  let worker = null
  let ids = new Set()
  let disposed = false
  let onSuspended = null

  function fail(error) {
    if (disposed) return
    disposed = true
    ids.clear()
    worker?.terminate()
    worker = null
    onSuspended?.()
    onError(error instanceof Error ? error : new Error(String(error)))
  }

  return {
    start() {
      if (worker || disposed) return
      try {
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
        worker.onerror = event => {
          event.preventDefault()
          fail(new Error(event.message || 'Could not load the mahjong worker'))
        }
        worker.onmessageerror = () => fail(new Error('Could not read the mahjong worker response'))
        worker.onmessage = ({ data }) => {
          if (disposed) return
          if (data.ready) return onReady()
          if (data.suspended) return onSuspended?.()
          if ('checkpoint' in data) return onCheckpoint(data.checkpoint)
          ids = new Set(data.state.actions.map(action => action.id))
          onState(data.state)
          // Persist the final standings before dropping the previous recoverable hand.
          if (data.state.phase === 'finished') onCheckpoint(null)
        }
        worker.postMessage({ method: 'start', options })
      } catch (error) {
        fail(error)
      }
    },
    act(id) {
      if (!ids.has(id) || disposed) return false
      ids.clear()
      worker.postMessage({ method: 'act', id })
      return true
    },
    setSpeed(ms) { worker?.postMessage({ method: 'setSpeed', ms }) },
    suspend() {
      if (!worker || disposed) return Promise.resolve()
      return new Promise(resolve => {
        onSuspended = resolve
        worker.postMessage({ method: 'suspend' })
      })
    },
    dispose() {
      onSuspended?.()
      disposed = true
      ids.clear()
      worker?.terminate()
      worker = null
    },
  }
}

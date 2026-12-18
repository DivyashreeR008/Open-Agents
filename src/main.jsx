import { useCallback, useState, StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AgentsProvider } from './lib/useAgents'
import { cleanupObsoleteStorage } from './lib/storageCleanup'
import App from './App'
import Preloader from './components/Preloader'
import UpdateNotification from './components/UpdateNotification'
import '@fontsource-variable/inter'
import '@fontsource-variable/inter-tight'
import '@fontsource-variable/jetbrains-mono'
import './index.css'

cleanupObsoleteStorage()

ReactDOM.createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AgentsProvider>
        <PreloaderApp />
      </AgentsProvider>
    </BrowserRouter>
  </StrictMode>
)

function PreloaderApp() {
  const [preloaderDone, setPreloaderDone] = useState(false)
  const finishPreloader = useCallback(() => setPreloaderDone(true), [])

  return (
    <>
      <div
        aria-hidden={preloaderDone ? undefined : true}
        aria-busy={preloaderDone ? undefined : true}
        inert={preloaderDone ? undefined : true}
      >
        <App />
      </div>
      {!preloaderDone && <Preloader onFinish={finishPreloader} />}
      <UpdateNotification />
    </>
  )
}

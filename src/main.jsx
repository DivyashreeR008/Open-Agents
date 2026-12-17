import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AgentsProvider } from './lib/useAgents'
import App from './App'
import UpdateNotification from './components/UpdateNotification'
import '@fontsource-variable/inter'
import '@fontsource-variable/inter-tight'
import '@fontsource-variable/jetbrains-mono'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AgentsProvider>
        <App />
        <UpdateNotification />
      </AgentsProvider>
    </BrowserRouter>
  </StrictMode>
)

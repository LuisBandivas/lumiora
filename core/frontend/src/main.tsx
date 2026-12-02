import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './app/App.tsx'
import { CustomHostApp } from './app/CustomHostApp'
import { AuthProvider } from './features/auth/AuthProvider'
import { isAppHost } from './platform/hosts'
import { WorkspaceProvider } from './platform/workspaces/WorkspaceProvider'

// A business's custom domain serves client share pages only: no app, sign-in or account data is loaded there.
const { hostname, pathname } = window.location

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAppHost(hostname) ? (
      <AuthProvider>
        <WorkspaceProvider>
          <App />
        </WorkspaceProvider>
      </AuthProvider>
    ) : (
      <CustomHostApp pathname={pathname} host={hostname} />
    )}
  </StrictMode>,
)

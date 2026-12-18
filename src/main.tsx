import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/app.css'
import './styles/extra.css'
import './styles/project-work.css'
import './styles/motion-system.css'

import './styles/hidden-scrollbars.css'
import './styles/room-theme.css'
import './styles/idea-media.css'
import './styles/community-experience.css'
import './styles/contrast-system.css'
import './styles/site-motion-polish.css'
import './styles/contrast-hardening.css'
import './styles/role-badges.css'
import './styles/community-creator-name-contrast.css'
import './styles/precision-contrast-polish.css'
import './styles/idea-discussion-author.css'
import './styles/request-access-editorial.css'
import './styles/mobile-experience.css'
import './styles/sitewide-contrast-contract.css'
import './styles/workspace-ivory-contract.css'
import './styles/responsive-navigation-work.css'
import './styles/navigation-contrast-final.css'
import './styles/intro-visual.css'
import { AppProvider } from './data/AppProvider'
import App from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import './styles/premium-product-experience.css'
import './styles/composer-experience.css'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline app shell could not be registered', error))
  }, { once: true })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <AppProvider>
          <App />
        </AppProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  </React.StrictMode>,
)

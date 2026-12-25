import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import SessionApp from './SessionApp'
import ConfirmationHost from './workspace/ConfirmationHost'
import { ThemeProvider } from './theme/ThemeContext'
import './workspace/design.css'
import './workspace/demoReference.css'
import './workspace/reform.css'
import './workspace/mvp.css'
import './workspace/gottalent.css'
import './theme/themes.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <SessionApp /><ConfirmationHost />
    </ThemeProvider>
  </StrictMode>
)

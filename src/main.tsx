import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initAppTheme } from './theme/appThemes'
import App from './App.tsx'

initAppTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

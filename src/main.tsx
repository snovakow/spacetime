import { Leva } from 'leva'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// The leva panel renders outside StrictMode, whose second run of a folder's effects pins the folder at its first
// height. It comes first, so that it's in place before the scene's controls look for a panel and would otherwise
// mount one of their own
createRoot(document.getElementById('root')!).render(
  <>
    <Leva />
    <StrictMode>
      <App />
    </StrictMode>
  </>,
)

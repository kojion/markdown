import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from './components/ui/sonner'
import './index.css'
import App from './App.jsx'

// Ask the browser not to evict IndexedDB data under storage pressure.
navigator.storage?.persist?.()

const el = document.getElementById('memo-root')
if (el) {
  createRoot(el).render(
    <StrictMode>
      <App />
      <Toaster />
    </StrictMode>
  )
}

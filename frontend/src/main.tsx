import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import 'highlight.js/styles/github.css'
import { applyDisplay, browserStorage, deviceWantsMoreContrast, loadDisplay } from './a11y/display'

// Before the first render, so that somebody who needs large text never sees
// the page drawn small first. The account's own copy takes over once there
// is a session; see `useDisplaySettings`.
applyDisplay(document.documentElement, loadDisplay(browserStorage()), deviceWantsMoreContrast())

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

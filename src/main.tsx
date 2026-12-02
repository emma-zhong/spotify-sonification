import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { relaySpotifyCallback } from './spotify'
import './styles.css'

const callbackMessage = relaySpotifyCallback()
createRoot(document.getElementById('root')!).render(
  <StrictMode>{callbackMessage ? <main className="hero"><p role="status">{callbackMessage}</p></main> : <App />}</StrictMode>,
)

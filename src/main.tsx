import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { removeUnusedExamples, requestPersistence } from './lib/db';

// Garde l'invitation « Installer l'application » pour l'écran Réglages.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  (window as unknown as { __installPrompt?: Event }).__installPrompt = e;
});

// À chaque ouverture : redemande la protection du stockage (Chrome l'accorde surtout à une appli installée).
void requestPersistence();
void removeUnusedExamples();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

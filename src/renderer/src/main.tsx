import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './app.css';
import { createRoot } from 'react-dom/client';
import type { Api } from '../../core/api';
import { App } from './App';

declare global {
  interface Window {
    api: Api;
  }
}

createRoot(document.getElementById('root')!).render(<App />);

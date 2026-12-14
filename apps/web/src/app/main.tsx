import '@tidetrace/ui-tokens/layers.css';
import '@tidetrace/ui-tokens/tokens.css';
import '@tidetrace/ui-tokens/themes.css';
import '../styles/base.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

import '@tidetrace/ui-tokens/layers.css';
import '@tidetrace/ui-tokens/tokens.css';
import '@tidetrace/ui-tokens/themes.css';
import '@tidetrace/ui-tokens/cards.css';
import '@tidetrace/ui-tokens/sky.css';
import '../styles/base.css';
import '../styles/shell.css';
import '../styles/overlays.css';
import '../styles/views.css';
import '../styles/workbench.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyDocumentUiPrefs, useUiStore } from '../stores/ui-store';
import { App } from './App';

applyDocumentUiPrefs(useUiStore.getState());

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

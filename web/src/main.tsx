import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/lalezar/arabic-400.css';
import '@fontsource/lalezar/latin-400.css';
import '@fontsource-variable/vazirmatn';
import './styles.css';
import { App } from './App';
import { loadTheme } from './theme';

loadTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

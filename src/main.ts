import '@fontsource/saira-stencil-one/latin-400.css';
import '@fontsource/saira-condensed/latin-500.css';
import '@fontsource/saira-condensed/latin-600.css';
import '@fontsource/saira-condensed/latin-700.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-400-italic.css';
import '@fontsource/courier-prime/latin-700.css';
import './ui/styles.css';
import { FreightGame } from './game/FreightGame';

const root = document.getElementById('app');
if (!root) throw new Error('missing #app');

function boot(): void {
  try {
    new FreightGame(root!);
  } catch (err) {
    const loading = document.getElementById('loading');
    if (loading) loading.textContent = `SKYTRACE could not start: ${(err as Error).message}`;
    console.error(err);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

import { render } from 'preact';
import { App } from './app';
import '@fontsource-variable/plus-jakarta-sans';
import './stil.css';

// Auf Netlify blendet der kostenlose Tarif unten rechts „Powered by Netlify“ ein: unten etwas Platz lassen
if (location.hostname.endsWith('.netlify.app')) document.documentElement.classList.add('auf-netlify');
render(<App />, document.getElementById('app')!);

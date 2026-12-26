import './visualSkin';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './effects.css';
import { initAnalytics } from './analytics';

initAnalytics();

createRoot(document.getElementById('root')!).render(<App />);

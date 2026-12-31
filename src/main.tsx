import './visualSkin';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './site/site.css';
import './effects.css';
import { initAnalytics } from './analytics';

initAnalytics();

// 同步畫好第一個畫面，換頁動畫才會直接滑進內容
const root = createRoot(document.getElementById('root')!);
flushSync(() => root.render(<App />));

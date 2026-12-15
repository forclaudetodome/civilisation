import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './ui/App';
import { APP_NAME } from './config';

document.title = APP_NAME;
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

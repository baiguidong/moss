import './globals.css';
import './mobile.css';
import { initializeHostClient } from './web-bootstrap';

document.documentElement.classList.add('moss-mobile');
initializeHostClient({ mobile: true }).then(() => import('./mount')).catch(error => {
  document.getElementById('root')!.textContent = `无法连接 Moss：${error.message}`;
});

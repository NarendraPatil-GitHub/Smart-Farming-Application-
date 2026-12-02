import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {registerKrishiSetuServiceWorker} from './frontend/components/FarmerVoiceAndPwa.tsx';
import './index.css';

registerKrishiSetuServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);


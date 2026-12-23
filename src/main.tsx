import '@fontsource-variable/hanken-grotesk/index.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/album.css';
import './styles/sort.css';
import './styles/group.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import { App } from './App.tsx';
import { queryClient } from './data.ts';
import { CrashScreen } from './ui/controls.tsx';

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <CrashScreen>
      <App />
    </CrashScreen>
    <Toaster position="top-center" theme="system" />
  </QueryClientProvider>,
);

import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), cloudflare()],
  // Permet au Worker de ne charger le convertisseur HEIC que si une photo en a besoin.
  worker: { format: 'es' },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({ plugins: [react()], worker: { format: 'es' }, server: {
    port: 5173,
    // The Django server, while developing. `vite preview` uses the same rules.
    proxy: { '/ws': { target: 'ws://127.0.0.1:8010', ws: true }, '/api': 'http://127.0.0.1:8010' },
  } });

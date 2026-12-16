import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Sniff',
        short_name: 'Sniff',
        description: 'Le notizie dai tuoi siti di fiducia, con notifiche quando escono.',
        theme_color: '#1B2420',
        background_color: '#1B2420',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      // Il service worker gestisce anche la ricezione delle push notification
      // (vedi src/push-sw.js, iniettato tramite injectManifest se servono più controlli)
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});

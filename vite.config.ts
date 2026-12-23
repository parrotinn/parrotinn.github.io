import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    // GitHub Pages 網址 https://parrotinn.github.io/ 在網域根目錄，不需要路徑前綴
    base: '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    preview: {
      // 允許 Cloudflare 臨時通道的網址連進來（分享給外部的人看）
      allowedHosts: ['.trycloudflare.com'],
    },
  };
});

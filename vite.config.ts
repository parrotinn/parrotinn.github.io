import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({command}) => {
  return {
    // GitHub Pages 網址在 /parrot-inn/ 底下，打包時要加上這個前綴
    base: command === 'build' ? '/parrot-inn/' : '/',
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

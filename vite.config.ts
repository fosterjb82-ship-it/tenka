import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Board art lives in /assets and is served from the site root (e.g. /tenka_map_v02.png).
export default defineConfig({
  plugins: [react()],
  publicDir: 'assets',
  // Relative paths so the built game runs from any folder or static host.
  base: './',
  test: {
    include: ['tests/**/*.test.ts'],
  },
});

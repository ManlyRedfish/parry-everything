import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';

// The prototypes are already complete browser documents. Stage only the
// public files so tests, migrations, and the owner export stay server-side.
export default defineConfig({
  plugins: [cloudflare()],
  publicDir: '.cloudflare/parry-assets'
});

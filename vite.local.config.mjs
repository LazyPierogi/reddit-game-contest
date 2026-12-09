// Local browser preview of the game + puzzle editor (no Reddit, no Devvit):
// `npm run local`, then open http://127.0.0.1:5173/game.html. Outside Reddit
// the client keeps progress on this device (see src/client/net.ts).
import { defineConfig } from 'vite';
import { localEditorPlugin } from './tools/local-editor-plugin.mjs';

export default defineConfig({
  root: 'src/client',
  plugins: [localEditorPlugin()],
  server: {
    port: 5173,
    strictPort: false,
    host: '127.0.0.1',
    open: process.env.NO_OPEN ? false : '/game.html',
  },
});

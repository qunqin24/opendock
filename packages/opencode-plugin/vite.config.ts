// Builds the desktop GUI (src/gui.tsx) into dist/gui-experimental.cjs, the
// file the package's "./gui-experimental" export points to.
import { defineConfig } from 'vite';
import { gui } from '@opencode/plugin/gui/vite';

export default defineConfig({ plugins: [gui()] });

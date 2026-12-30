import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Licencias de lo que va dentro de la página, con el nombre que llevan en `dist/licenses`. */
const LICENSES = {
  'mediabunny.txt': 'mediabunny/LICENSE',
  'mediabunny-aac-encoder.txt': '@mediabunny/aac-encoder/LICENSE',
  'ffmpeg.txt': '@mediabunny/aac-encoder/licenses/ffmpeg/LICENSE.md',
  'ffmpeg-lgpl-2.1.txt': '@mediabunny/aac-encoder/licenses/ffmpeg/COPYING.LGPLv2.1',
  'jost-ofl.txt': '@fontsource-variable/jost/LICENSE',
};

const copyLicenses = (): Plugin => ({
  name: 'copy-licenses',
  apply: 'build',
  generateBundle() {
    for (const [name, file] of Object.entries(LICENSES)) {
      const source = readFileSync(new URL(`node_modules/${file}`, import.meta.url));
      this.emitFile({ type: 'asset', fileName: `licenses/${name}`, source });
    }
  },
});

export default defineConfig({
  plugins: [copyLicenses()],
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});

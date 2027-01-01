import path from 'path';
import config from './vite.config.js';

export default {
  ...config,
  build: {
    ...config.build,
    emptyOutDir: false,
    lib: {
      ...config.build.lib,
      entry: path.resolve(__dirname, 'src', 'umd.ts'),
      formats: ['umd'],
    },
  },
};

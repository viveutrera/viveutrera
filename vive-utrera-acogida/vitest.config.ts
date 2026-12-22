import { defineConfig, mergeConfig } from 'vitest/config';
import app from './vite.config';

export default defineConfig((env) => mergeConfig(app(env), {
  test: {
    environment: 'jsdom',
    include: ['checks/**/*.check.tsx'],
  },
}));

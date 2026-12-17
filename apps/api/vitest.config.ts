import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC keeps decorator metadata so Nest dependency injection works in tests.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    env: { CAPTCHA_TEST_BYPASS: 'TESTPASS', DISABLE_RATE_LIMIT: 'true', MAIL_TRANSPORT: 'outbox', BCRYPT_COST: '4' },
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});

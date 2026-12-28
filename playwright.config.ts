import { defineConfig } from '@playwright/test';

const url = process.env.TEST_DATABASE_URL?.replace(/marks_test$/, 'marks_e2e_test') ?? 'postgres://marks:marks@localhost/marks_e2e_test';
// Run "npm run build" first. The tests empty the database named above, and nothing else.
export default defineConfig({
  testDir: 'e2e', timeout: 60_000, workers: 1, retries: 0, reporter: 'list',
  use: { baseURL: 'http://localhost:3100', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure', launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined } },
  webServer: [
    { command: 'node e2e/mailbox.mjs', port: 2527 },
    { command: 'node e2e/reset.mjs && npx next start -p 3100', url: 'http://localhost:3100/api/health', reuseExistingServer: false,
      env: { DATABASE_URL: url, APP_URL: 'http://localhost:3100', SETUP_CODE: 'setup-code-for-tests', EMAIL_DOMAIN: 'students.test', MAIL_HOST: 'localhost', MAIL_PORT: '2526', MAIL_USER: 'marks@platform.test', MAIL_PASSWORD: 'x', MAIL_LIVE: 'yes', CRON_SECRET: 'cron-secret-for-tests', BACKUP_KEY: 'backup-key-for-tests' } },
  ],
});

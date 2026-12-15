import base from '../playwright.config';
import { defineConfig } from '@playwright/test';
// Fabrique les captures du guide (npx playwright test -c scripts/guide.config.ts).
export default defineConfig({ ...base, testDir: '.', testMatch: 'guide-captures.ts' });

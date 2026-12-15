import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const b = await chromium.launch(); const p = await b.newPage();
await p.goto(pathToFileURL(resolve('docs_maman/guide/guide.html')).href);
await p.pdf({ path: 'docs_maman/Guide-Ma-Caisse.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
await p.setViewportSize({ width: 794, height: 1123 }); await p.screenshot({ path: 'docs_maman/guide/apercu.png', fullPage: true });
await b.close();

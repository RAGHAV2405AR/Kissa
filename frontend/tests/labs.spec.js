import { test, expect } from '@playwright/test';

test('Labs previews documents and dictation and leaves an unconfigured Voice Agent inactive', async ({ page }) => {
  const respond = (route, data) => route.fulfill({ json: { ok: true, data } });
  await page.route('**/api/session', route => respond(route, { csrf: 'test-csrf' }));
  await page.route('**/api/labs/config', route => respond(route, { enabled: true, media: true, voice: null }));
  await page.route('**/api/labs/document', route => {
    if (route.request().method() === 'POST') {
      expect(route.request().headers()['x-kissa-labs-consent']).toBe('yes');
      return respond(route, { status: 'pending', handle: 'test-job' });
    }
    expect(route.request().headers()['x-kissa-labs-job']).toBe('test-job');
    return respond(route, { status: 'completed', handle: 'test-job', text: 'A letter from Pune.' });
  });
  await page.route('**/api/labs/dictate', route => respond(route, { text: 'Meera', transcript: 'mera' }));
  await page.goto('/labs');
  await expect(page.getByRole('heading', { name: 'Kissa Labs' })).toBeVisible();
  await expect(page.getByText('Voice Agent setup is pending.')).toBeVisible();
  await page.getByLabel(/JPEG or PNG/).setInputFiles({ name: 'letter.png', mimeType: 'image/png', buffer: Buffer.from([1,2,3]) });
  await expect(page.getByRole('button', { name: 'Extract text' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /send this page/ }).check();
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(page.getByLabel('Extracted text preview')).toHaveValue('A letter from Pune.');
  await page.getByLabel(/Audio clip/).setInputFiles({ name: 'memo.wav', mimeType: 'audio/wav', buffer: Buffer.from([1,2,3]) });
  await page.getByRole('checkbox', { name: /send this clip/ }).check();
  await page.getByRole('button', { name: 'Preview dictation' }).click();
  await expect(page.getByLabel('Suggested text')).toHaveValue('Meera');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('Voice Agent requires consent and recovers after a provider failure', async ({ page }) => {
  await page.route('**/api/session', route => route.fulfill({ json: { ok: true, data: { csrf: 'test-csrf' } } }));
  await page.route('**/api/labs/config', route => route.fulfill({ json: { ok: true, data: { enabled: true, media: true, voice: { org: 'test-org', workspace: 'test-workspace', app: 'test-agent' } } } }));
  let attempts = 0;
  await page.route('**/api/labs/orgs/**', route => {
    attempts++;
    expect(route.request().headers()['x-kissa-csrf']).toBe('test-csrf');
    expect(route.request().headers()['x-kissa-labs-consent']).toBe('yes');
    return route.fulfill({ status: 429, json: { ok: false, error: 'Rate limit reached' } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Kissa Labs' }).click();
  const start = page.getByRole('button', { name: 'Start guided conversation' });
  await expect(start).toBeDisabled();
  await page.getByRole('checkbox', { name: /stream my microphone audio/ }).check();
  await start.click();
  await expect(page.getByRole('alert')).toContainText('Could not connect to the Voice Agent');
  await expect(start).toBeEnabled();
  expect(attempts).toBe(1);
});

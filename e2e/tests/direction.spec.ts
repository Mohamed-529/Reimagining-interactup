import { expect, test } from '@playwright/test';
import { registerStudentAccount, loginOperator } from './authHelper';

test('audience paths, keyboard previews and programme steps preserve discovery context', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Companies' }).click();
  await expect(page.getByRole('link', { name: 'Propose a project' })).toHaveAttribute(
    'href',
    '/partners?type=Company',
  );
  await page.getByRole('button', { name: 'Students' }).click();
  await page.getByRole('link', { name: 'Explore opportunities', exact: true }).click();
  await page.getByRole('button', { name: 'Entrepreneurship' }).click();
  await expect(page).toHaveURL(/goal=Entrepreneurship/);
  const preview = page.locator('.entry').first();
  await preview.locator('summary').press('Enter');
  await expect(preview.locator('details strong')).toBeVisible();
  await preview.locator('a').click();
  await page.getByRole('button', { name: /Take part/ }).click();
  await expect(page.locator('.milestones p')).toContainText('interest');
});
test('catalogue breakdown links to published opportunities and retains an empty audience state', async ({
  page,
}) => {
  await page.goto('/impact');
  await page.locator('.bar').filter({ hasText: 'Entrepreneurship' }).click();
  await expect(page.locator('.breakdown')).toContainText('Startup Launchpad');
  await page.getByLabel('Audience').selectOption('Professionals');
  await expect(page.locator('.breakdown')).not.toContainText('Startup Launchpad');
});
test('limited passport exposes only requested evidence and revocation invalidates its link', async ({
  page,
  context,
}) => {
  await page.goto('/studio');
  await registerStudentAccount(page, { displayName: 'Arun', emailPrefix: 'limited' });
  await page.getByTestId('mint-live-passport-button').click();
  const create = page.getByRole('button', { name: 'Create limited link' });
  await create.click();
  const link = page.getByRole('link', { name: /Review limited/ });
  await expect(link).toBeVisible();
  const url = await link.getAttribute('href');
  if (!url) throw new Error('No presentation');
  await page.getByLabel('Speaking fluency', { exact: true }).uncheck();
  await expect(link).toBeHidden();
  await expect(create).toBeHidden();
  const viewer = await context.newPage();
  await viewer.goto(url);
  const status = viewer.getByTestId('recruiter-status-pill');
  await expect(status).toHaveText('Verified Authentic');
  await expect(viewer.locator('.facts dt')).toHaveText(['fluency tier']);
  await page.getByTestId('revoke-passport-button').click();
  await expect(page.getByTestId('recruiter-verify-error')).toContainText(/revoked/i);
  await viewer.reload();
  await expect(status).toHaveText('Credential revoked');
  await expect(viewer.locator('.facts')).toHaveCount(0);
});
test('verification distinguishes invalid credentials and provider failure', async ({ page }) => {
  await page.goto('/verify');
  await page.getByTestId('recruiter-token-input').fill('malformed-token-for-credential');
  await page.getByRole('button', { name: 'Verify credential' }).click();
  await expect(page.getByTestId('recruiter-status-pill')).toHaveText('Invalid presentation');
  await page.route('**/api/v1/passport/verify', (r) =>
    r.fulfill({ status: 503, json: { detail: 'Unavailable' } }),
  );
  await page.getByRole('button', { name: /Retry/ }).click();
  await expect(page.getByTestId('recruiter-status-pill')).toHaveText('Verification unavailable');
});
test('operator can narrow the current page and reset the filter', async ({ page }) => {
  await loginOperator(page);
  const search = page.getByRole('searchbox');
  await search.fill('no match expected');
  await expect(page.locator('.case')).toHaveCount(0);
  await search.clear();
  const action = page.getByRole('button', { name: /Actionable/ });
  await action.click();
  await expect(action).toHaveAttribute('aria-pressed', 'true');
});

test('password visibility resets with account mode and brand guidance follows the brief', async ({
  page,
}) => {
  await page.goto('/partners');
  await page.getByTestId('header-signin-btn').click();
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByTestId('auth-password-input')).toHaveAttribute('type', 'text');
  await page.locator('.auth-mode-btn').first().click();
  await expect(page.getByTestId('auth-password-input')).toHaveAttribute('type', 'password');
  await page.keyboard.press('Escape');
  await page.getByLabel('Organisation type').selectOption('Brand');
  await expect(page.locator('.advice')).toContainText('judging criteria');
  await expect(page.locator('.brief-track [aria-current]')).toHaveText('Your organisation');
});

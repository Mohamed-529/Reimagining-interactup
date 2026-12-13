import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { loginOperator } from './authHelper';

async function audit(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(report.violations).toEqual([]);
}
async function openBrief(page: Page, type: 'College' | 'Company') {
  await page.goto('/partners');
  await page.getByLabel('Organisation type').selectOption(type);
  await page.getByLabel('Organisation name').fill('Example ' + type);
  await page.getByLabel('Collaboration objective').selectOption('Test an idea');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Programme pathway')).toHaveValue('Research');
  await page.getByLabel('Intended audience').fill('Engineering students');
  await page.getByLabel('Geographic scope').fill('Chennai');
  await page.getByLabel('Requirements').fill('Study campus transport and recommend improvements.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Contact name').fill('Example Lead');
  await page.getByLabel('Work email').fill('intake' + String(Date.now()) + '@example.test');
  await page.getByRole('checkbox').check();
}
for (const type of ['College', 'Company'] as const) {
  test(type + ' brief has a real receipt, consent and a persisted review trail', async ({ page }) => {
    await openBrief(page, type);
    await audit(page);
    await page.getByRole('button', { name: 'Submit enquiry' }).click();
    const ref = page.getByText(/^IU-E-[A-F0-9]{16}$/);
    await expect(ref).toBeVisible();
    const id = await ref.innerText();
    await loginOperator(page);
    const record = page.locator('details').filter({ hasText: id });
    await record.locator('summary').click();
    await expect(record).toContainText('Example ' + type);
    await expect(record).toContainText('Chennai');
    await record.getByRole('button', { name: 'Update status' }).click();
    await expect(record.locator('summary')).toContainText('reviewing');
    await page.reload();
    await expect(record.locator('summary')).toContainText('reviewing');
    await record.locator('summary').click();
    await expect(record).toContainText('test_operator');
    await audit(page);
  });
}
test('anonymous discovery, history, missing links and retry', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore opportunities', exact: true }).click();
  await page.getByLabel('Search').fill('valuation');
  await expect(page.locator('.listing')).toHaveCount(1);
  await page.locator('.listing').click();
  await expect(page).toHaveTitle(/Mind Nutrients/);
  await expect(page.getByText(/Participation is by invitation/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mind Nutrients' })).toBeVisible();
  await audit(page);
  await page.goBack();
  await expect(page.getByLabel('Search')).toHaveValue('valuation');
  await page.goForward();
  await expect(page).toHaveURL(/mind-nutrients/);
  await page.goto('/not-a-route');
  await expect(page).toHaveTitle(/not found/i);
  await page.route('**/api/v1/opportunities', (r) => r.abort());
  await page.getByRole('link', { name: 'Explore opportunities' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute('**/api/v1/opportunities');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('.listing').first()).toBeVisible();
});
test('failed brief submission preserves the form without a false receipt', async ({ page }) => {
  await openBrief(page, 'College');
  await page.route('**/api/v1/enquiries', (r) => r.abort());
  await page.getByRole('button', { name: 'Submit enquiry' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Enquiry received')).toHaveCount(0);
  await expect(page.getByLabel('Contact name')).toHaveValue('Example Lead');
  await page.unroute('**/api/v1/enquiries');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Enquiry received')).toBeVisible();
});
test('admin publishes a dated listing, student applies, decision appears in My Journey', async ({
  page,
  browser,
}) => {
  await loginOperator(page);
  await page.getByRole('button', { name: 'Opportunities' }).click();
  const slug = 'campus-sprint-' + String(Date.now());
  await page.getByLabel('Programme title').fill('Campus sprint');
  await page.getByLabel('URL slug').fill(slug);
  await page.getByLabel('Location').fill('Online');
  await page.getByRole('textbox', { name: 'Format', exact: true }).fill('Competition');
  await page.getByLabel('Eligibility').fill('All students');
  await page.getByLabel('Summary').fill('Test listing for a student-led pitch event.');
  await page.getByLabel('Intake').selectOption('application');
  await page.getByLabel('Deadline').fill('2099-12-12');
  await page.getByLabel('Publication status').selectOption('published');
  await page.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(page.getByRole('status')).toContainText('Saved Campus sprint');
  const student = await browser.newPage();
  await student.goto('/explore/' + slug);
  await student.getByRole('button', { name: 'Sign in to continue' }).click();
  await student.getByTestId('auth-mode-register').click();
  await student.getByTestId('auth-alias-input').fill('Example Applicant');
  await student.getByTestId('auth-email-input').fill(slug + '@example.test');
  await student.getByTestId('auth-password-input').fill('E2e-only!' + slug);
  await student.getByTestId('auth-submit-button').click();
  await student.getByLabel('Why are you interested?').fill('I would like to practise pitching.');
  await student.getByRole('checkbox').check();
  await student.getByRole('button', { name: 'Submit application' }).click();
  await expect(student.getByRole('status')).toContainText(/IU-A-/);
  await student.getByText('Track in My Journey').click();
  await expect(student.getByText(/· submitted/)).toBeVisible();
  await page.getByRole('button', { name: 'Applications', exact: true }).click();
  const record = page.locator('details').filter({ hasText: 'Example Applicant' }).first();
  for (const status of ['reviewing', 'accepted']) {
    await record.locator('summary').click();
    await record.getByLabel('Next status').selectOption(status);
    await record.getByRole('button', { name: 'Update status' }).click();
    await expect(record.locator('summary')).toContainText(status);
  }
  await student.reload();
  await expect(student.getByText(/· accepted/)).toBeVisible();
  await student.goto('/admin');
  await expect(student.getByText(/Platform administrator access/)).toBeVisible();
  await student.close();
});
for (const mode of ['reduced', 'unsupported', '3D']) {
  test('Living Network selection with ' + mode, async ({ page }) => {
    if (mode === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
    if (mode === 'unsupported')
      await page.addInitScript(() => {
        HTMLCanvasElement.prototype.getContext = () => null;
      });
    await page.goto('/ecosystem');
    const toggle = page.getByRole('button', { name: 'Explore in 3D' });
    await expect(page.locator('.planar')).toBeVisible();
    if (mode === '3D') {
      await toggle.click({ timeout: 6000 });
      await expect(page.locator('.space canvas')).toBeVisible();
      await expect(page.locator('.space button')).toHaveCount(6);
    } else await expect(toggle).toHaveCount(0);
    const goal = page.getByRole('button', { name: 'Entrepreneurship' });
    await goal.focus();
    await page.keyboard.press('Enter');
    await expect(goal).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('link', { name: 'Startup Launchpad' }).click();
    await expect(page.getByRole('heading', { name: 'Startup Launchpad' })).toBeVisible();
  });
}
test('mobile menu, escape, touch targets and public viewport sweep', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Open navigation' });
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('link', { name: 'Partners', exact: true }).click();
  await expect(page.getByLabel('Organisation type')).toBeInViewport();
  for (const path of [
    '/',
    '/explore',
    '/explore/fluency',
    '/partners',
    '/ecosystem',
    '/impact',
    '/verify',
    '/account/applications',
    '/admin',
    '/studio',
    '/missing',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    for (const width of [360, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        path + ' at ' + String(width),
      ).toBe(width);
      if (path === '/ecosystem' && width === 375)
        expect(
          await page
            .getByRole('button', { name: 'Leadership' })
            .evaluate((n) => n.getBoundingClientRect().height),
        ).toBeLessThan(66);
    }
    await audit(page);
  }
});

test('3D labels stay readable and WebGL context loss restores the selection', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/ecosystem');
  await page.getByRole('button', { name: 'Explore in 3D' }).click();
  const label = page.locator('.space').getByRole('button', { name: 'Leadership' });
  await label.click();
  expect(await label.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(52);
  await page.locator('.space canvas').evaluate((el) => {
    const context = (el as HTMLCanvasElement).getContext('webgl2');
    const loss = context?.getExtension('WEBGL_lose_context');
    if (!loss) throw new Error('WebGL context loss extension missing');
    loss.loseContext();
  });
  await expect(page.locator('.planar button[aria-pressed=true]')).toHaveText('Leadership');
  await expect(page.locator('.planar button')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test('a slow route download keeps the footer below the first viewport', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 823 });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/assets/Explore-*.js', async (route) => {
    await pending;
    await route.continue();
  });
  try {
    await page.goto('/explore', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main .skeleton')).toBeVisible();
    await expect(page.locator('footer')).not.toBeInViewport({ timeout: 1000 });
  } finally {
    release();
  }
  await expect(page.locator('.listing').first()).toBeVisible();
});

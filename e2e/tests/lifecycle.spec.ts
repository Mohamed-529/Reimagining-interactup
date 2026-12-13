import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { loginOperator, registerStudentAccount } from './authHelper';
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
async function proof(page: Page) {
  await page.getByLabel('Private verification record ID').filter({ visible: true }).fill('operator-log-1234');
  await page
    .getByLabel(/I independently/)
    .filter({ visible: true })
    .check();
}
async function audit(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}
test('verified partnership, decisions, applications, notifications, reporting and revocation', async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  await loginOperator(page, '/workspace');
  await page.getByText('Register organisation', { exact: true }).click();
  await page.getByLabel('Organisation name').fill('Campus research society');
  await proof(page);
  await click(page, 'Create organisation');
  await page.getByText('Membership and access').click();
  await page.getByLabel('Partner account ID').fill('test_partner');
  await page.getByLabel('Permission').selectOption('owner');
  await proof(page);
  await click(page, 'Grant access');
  await expect(page.getByText(/Partner user · owner/)).toBeVisible();
  const p = await (await browser.newContext()).newPage();
  await p.goto('/workspace');
  await click(p, 'Sign in to continue');
  await p.getByTestId('auth-email-input').fill('partner@example.test');
  await p.getByTestId('auth-password-input').fill(process.env['E2E_OPERATOR_PASSWORD'] ?? '');
  await p.getByTestId('auth-submit-button').click();
  await p.getByText('Propose a collaboration').click();
  await p.getByLabel('Region').fill('Pune');
  await p.getByLabel('Audience').fill('Research students');
  await p.getByLabel('Requirements').fill('Share research findings in a live seminar.');
  await p.getByLabel(/Share this proposal/).check();
  await click(p, 'Submit proposal');
  await expect(p.locator('article')).toContainText('Share research');
  await click(page, 'Refresh cases');
  await click(page, 'Begin review');
  await click(page, 'Endorse proposal');
  await expect(page.locator('article')).toContainText('endorsed');
  await click(p, 'Refresh cases');
  await click(p, 'Approve collaboration');
  await expect(p.locator('article')).toContainText('approved');
  await click(page, 'Refresh cases');
  await page.getByText('Draft a programme').click();
  await page.getByLabel('Programme title').fill('Campus research seminar');
  await page.getByLabel('Overview').fill('Present your research and answer questions.');
  await page.getByLabel('Eligibility').fill('All students');
  await page.getByLabel('Location').fill('Lecture theatre');
  await page.getByLabel(/Apply through/).fill('2099-06-01');
  await page.getByLabel(/Session start/).fill('2099-06-02T10:00');
  await click(page, 'Save draft');
  await click(page, 'Publish programme');
  await expect(page.locator('article')).toContainText('published');
  await audit(page);
  const student = await (await browser.newContext()).newPage();
  await student.goto('/studio');
  await registerStudentAccount(student, { displayName: 'Student participant', emailPrefix: 'seminar' });
  await student.goto('/explore');
  await student.locator('.listing').filter({ hasText: 'Campus research seminar' }).click();
  await student.locator('textarea[name=motivation]').fill('Present my thesis on transport');
  await student.getByRole('checkbox').check();
  await click(student, 'Submit application');
  await expect(student.getByText(/IU-A-/)).toBeVisible();
  await click(page, 'Refresh cases');
  await click(page, 'Accept');
  await expect(page.locator('article')).toContainText('accepted');
  await student.goto('/workspace');
  await expect(student.locator('article')).toContainText('accepted');
  await audit(student);
  await p.reload();
  await expect(p.getByText(/Published · 1 of 1/)).toBeVisible();
  await click(p, 'Save preferences');
  await expect(p.getByText('Saved', { exact: true })).toBeVisible();
  for (const width of [375, 768, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    await audit(p);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await p.screenshot({ path: test.info().outputPath('partner-' + String(width) + '.png'), fullPage: true });
  }
  await click(page, 'Start session');
  await expect(page.locator('article')).toContainText('running');
  await click(p, 'Refresh cases');
  await click(p, 'Open QR check-in');
  await expect(p.getByAltText('Scan to open student check-in')).toBeVisible();
  const token = await p.getByText(/^[A-Za-z0-9_-]{32}$/).innerText();
  await student.reload();
  await student.getByLabel('Session code').fill(token);
  await click(student, 'Check in');
  await expect(student.locator('article')).toContainText('Attendance confirmed');
  await click(p, 'Refresh cases');
  await click(p, 'Approve completion');
  await expect(p.locator('article')).toContainText('Completed');
  await click(page, 'Refresh cases');
  await expect(page.locator('article')).toContainText('Completed');
  await click(page, 'Close programme');
  await expect(page.locator('article')).toContainText('closed');
  await student.reload();
  await student.getByLabel('What helped you learn?').fill('The practice session was useful.');
  await click(student, 'Submit feedback');
  await expect(student.getByText('Thank you for your feedback.')).toBeVisible();
  await student.getByRole('link', { name: /Growth Passport · programme/ }).click();
  await expect(
    student.getByText(
      /Attendance confirmed and organiser approval|Attendance confirmed and completion approved/,
    ),
  ).toBeVisible();
  await audit(student);
  await p.reload();
  await expect(p.getByText(/Completed · 1 of 1/)).toBeVisible();
  await expect(p.getByText(/5.*average/)).toBeVisible();
  await click(p, 'Refresh inbox');
  await click(p, 'Mark all read');
  await expect(p.getByRole('button', { name: 'Mark all read' })).toBeHidden();
  await click(page, 'Revoke Partner user');
  await expect(page.getByText(/Partner user · owner · Revoked/)).toBeVisible();
  await p.reload();
  await expect(p.getByText(/No active membership/)).toBeVisible();
  await p.context().close();
  await student.context().close();
});

import { expect, type Page } from '@playwright/test';

let uniqueCounter = 0;

export async function registerStudentAccount(
  page: Page,
  options: { readonly displayName: string; readonly emailPrefix: string },
): Promise<{ readonly email: string; readonly password: string }> {
  uniqueCounter += 1;
  const stamp = `${String(Date.now())}-${String(uniqueCounter)}`;
  const email = `${options.emailPrefix}.${stamp}@campus.edu`;
  const password = `InteractUp!E2E-${stamp}`;

  // Open clean Auth Modal from top-right Start Free trigger
  const startFreeBtn = page.getByTestId('header-start-free-btn');
  await expect(startFreeBtn).toBeVisible();
  await startFreeBtn.click();

  await expect(page.getByTestId('auth-modal')).toBeVisible();
  await expect(page.getByTestId('hero-auth-form')).toBeVisible();
  await page.getByTestId('auth-alias-input').fill(options.displayName);
  await page.getByTestId('auth-email-input').fill(email);
  await page.getByTestId('auth-password-input').fill(password);
  await page.getByTestId('auth-submit-button').click();

  await expect(page.getByTestId('auth-modal')).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId('hero-signed-in-bar')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('signed-in-alias')).toContainText(options.displayName);

  return { email, password };
}

export async function loginOperator(page: Page, path = '/admin') {
  const password = process.env['E2E_OPERATOR_PASSWORD'];
  if (!password) throw new Error('Test operator missing');
  await page.goto(path);
  await page.getByTestId('header-signin-btn').click();
  await page.getByTestId('auth-email-input').fill('operator@example.test');
  await page.getByTestId('auth-password-input').fill(password);
  await page.getByTestId('auth-submit-button').click();
  await expect(page.getByTestId('signed-in-alias')).toContainText('Test operator');
}

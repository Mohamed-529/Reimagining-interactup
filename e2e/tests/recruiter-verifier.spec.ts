import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { registerStudentAccount, loginOperator } from './authHelper';

test.describe('InteractUp Nexus 3D — Authenticated Passport, Revocation & Inspector Drawer', () => {
  test('verifies clean 0-state onboarding, Speaking Studio streak, Pause-on-Loss, Recruiter verification, revocation, and tamper rejection', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });
    page.on('pageerror', (error) => {
      consoleErrors.push(error.message);
    });

    await page.goto('/studio');

    // 0. Real student registration via Auth Modal starts cleanly at 0 days (zero fabricated demo data)
    await registerStudentAccount(page, {
      displayName: 'Rohan Verma',
      emailPrefix: 'recruiter',
    });
    await expect(page.getByTestId('passport-holder-name')).toContainText('Rohan Verma');
    await expect(page.getByTestId('streak-count-value')).toContainText('0 days');

    // 1. Earn verified 1-day streak via real Speaking Studio SSE analysis
    await page.getByTestId('simulated-pitch-button').click();
    await expect(page.getByTestId('booth-sse-log')).toContainText(/final summary/i, {
      timeout: 10_000,
    });
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days', {
      timeout: 10_000,
    });

    // Trigger Pause-on-Loss: preserves verified 1-day rung with zero reset
    await page.getByTestId('pause-on-loss-button').click();
    await expect(page.getByTestId('streak-status-badge')).toContainText(/paused · rung protected/i);
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days');

    // 2. 1-Click Recruiter Credential Load & Cryptographic Verification
    await page.getByTestId('load-minted-token-button').click();
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verified Authentic', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('passport-streak-claim')).toContainText('1 days');

    // Explicit privacy shields for private demerits and PII
    await expect(page.getByTestId('redacted-demerits-shield')).toContainText(
      'Hidden · Never Shared',
    );
    await expect(page.getByTestId('redacted-email-shield')).toContainText('Hidden · Never Shared');

    const wireOutput = await page.getByTestId('verified-sd-jwt-output').innerText();
    expect(wireOutput.toLowerCase()).not.toContain('private_demerit');
    expect(wireOutput.toLowerCase()).not.toContain('private_email');

    // Run WCAG 2.1 AA audit and assert zero console/page errors on verified state
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
    expect(consoleErrors).toEqual([]);

    // 3. Revoke Credential -> immediate server-side revocation makes verifier reject with 401
    const tokenInput = page.getByTestId('recruiter-token-input');
    const originalToken = await tokenInput.inputValue();
    await page.getByTestId('revoke-passport-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText(/revoked/i, {
      timeout: 10_000,
    });
    await page.getByTestId('verify-token-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText('401', {
      timeout: 10_000,
    });

    // 4. Tampered token rejection proof (expected HTTP 401 from ES256 verifier)
    await tokenInput.fill(`tampered_${originalToken}`);
    await page.getByTestId('verify-token-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText('401');
  });

  test('opens Judge Inspector Drawer, displays live SD-JWT privacy diff, passes WCAG 2.1 AA, and closes on Escape', async ({
    page,
  }) => {
    await loginOperator(page,'/studio?debug=1');

    const trigger = page.getByTestId('judge-inspector-trigger');
    await expect(trigger).toBeVisible();
    await trigger.click();

    const drawer = page.getByTestId('judge-inspector-drawer');
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId('judge-motion-tier')).toBeVisible();
    await expect(page.getByTestId('judge-private-record-json')).toContainText(
      'private_demerit_points',
    );
    await expect(page.getByTestId('judge-wire-payload-json')).toContainText(
      '"private_claims_transmitted": 0',
    );

    // Verify WCAG 2.1 AA with the Judge Inspector Drawer open
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);

    // Keyboard Escape closes drawer cleanly and restores focus to trigger pill
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('InteractUp Nexus 3D — Day 5–7 Recruiter Verifier & Judge Inspector Drawer', () => {
  test('simulates Pause-on-Loss streak ladder and verifies 1-click Recruiter SD-JWT with zero demerit leaks', async ({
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

    await page.goto('/?student=stu_pw_recruiter');

    // 0. Real Student Identity Input updates Growth Passport live
    await page.getByTestId('student-name-input').fill('Rohan Verma');
    await page.getByTestId('student-role-input').fill('BITS Pilani · Product Engineering');
    await expect(page.getByTestId('passport-holder-name')).toContainText('Rohan Verma');
    await expect(page.getByTestId('passport-holder-role')).toContainText(
      'BITS Pilani · Product Engineering',
    );

    // 1. Pause-on-Loss Streak Simulator
    await expect(page.getByTestId('streak-count-value')).toContainText('42 days');
    await page.getByTestId('win-match-button').click();
    await expect(page.getByTestId('streak-count-value')).toContainText('43 days');

    await page.getByTestId('pause-on-loss-button').click();
    await expect(page.getByTestId('streak-status-badge')).toContainText(/paused · rung protected/i);
    await expect(page.getByTestId('streak-count-value')).toContainText('43 days');

    // 2. 1-Click Recruiter Credential Load & Cryptographic Verification
    await page.getByTestId('load-minted-token-button').click();
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verified Authentic', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('passport-streak-claim')).toContainText('43 days');
    await expect(page.getByTestId('passport-fluency-claim')).toContainText('Keynote');

    // Explicit privacy shields for private demerits and PII
    await expect(page.getByTestId('redacted-demerits-shield')).toContainText(
      'Hidden · Never Shared',
    );
    await expect(page.getByTestId('redacted-email-shield')).toContainText('Hidden · Never Shared');

    const wireOutput = await page.getByTestId('verified-sd-jwt-output').innerText();
    expect(wireOutput.toLowerCase()).not.toContain('private_demerit');
    expect(wireOutput.toLowerCase()).not.toContain('ananya.private.pii');

    // Run WCAG 2.1 AA audit and assert zero console/page errors on verified state
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
    expect(consoleErrors).toEqual([]);

    // 3. Tampered token rejection proof (expected HTTP 401 from ES256 verifier)
    const tokenInput = page.getByTestId('recruiter-token-input');
    const originalToken = await tokenInput.inputValue();
    await tokenInput.fill(`tampered_${originalToken}`);
    await page.getByTestId('verify-token-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText('401');
  });

  test('opens Judge Inspector Drawer, displays live SD-JWT privacy diff, passes WCAG 2.1 AA, and closes on Escape', async ({
    page,
  }) => {
    await page.goto('/?student=stu_pw_judge');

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

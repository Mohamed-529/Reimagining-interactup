import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { registerStudentAccount } from './authHelper';

function buildValidWavBuffer(sampleCount = 256): Buffer {
  const dataSize = sampleCount * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8, 'ascii');
  wav.write('fmt ', 12, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(dataSize, 40);
  return wav;
}

test.describe('InteractUp Nexus 3D — Bug Hunter E2E Right vs Wrong Inputs Matrix', () => {
  test('Flow 1 (Auth & Modal Logic): wrong credentials, duplicate email, stale error clearing, focus trap, guest guard & right login/reload/logout isolation', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    await page.goto('/studio');

    // WRONG 1: Unauthenticated guest clicking Join Circle opens AuthModal cleanly
    await page.getByTestId('join-circle-button').click();
    await expect(page.getByTestId('auth-modal')).toBeVisible();
    await expect(page.getByTestId('auth-error-message')).toContainText(/create an account or sign in/i);

    // FE-BUG-11: Keyboard focus stays trapped inside aria-modal AuthModal across Tab cycling
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      const focusedInsideModal = await page.evaluate(() => {
        const modal = document.querySelector('[data-testid="auth-modal"]');
        return modal !== null && modal.contains(document.activeElement);
      });
      expect(focusedInsideModal).toBe(true);
    }

    // FE-BUG-12: Switching mode from Register -> Sign In clears stale error and password
    await page.getByTestId('auth-password-input').fill('TemporaryPass123!');
    await page.getByTestId('auth-mode-login').click();
    await expect(page.getByTestId('auth-error-message')).toBeHidden();
    await expect(page.getByTestId('auth-password-input')).toHaveValue('');

    // WRONG 2: Signing in with non-existent email / wrong password shows 401 error
    await page.getByTestId('auth-email-input').fill('nobody.wrong@campus.edu');
    await page.getByTestId('auth-password-input').fill('WrongPassword999!');
    await page.getByTestId('auth-submit-button').click();
    await expect(page.getByTestId('auth-error-message')).toContainText(/invalid email or password/i, {
      timeout: 10_000,
    });

    // Close modal with Escape -> re-open -> password cleared & error cleared
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('auth-modal')).toBeHidden();

    // RIGHT 1: Register valid new student account cleanly at 0 streak
    const creds = await registerStudentAccount(page, {
      displayName: 'Vikram Nair',
      emailPrefix: 'rwflow1',
    });
    await expect(page.getByTestId('streak-count-value')).toContainText('0 days');

    // RIGHT 2: Join Startup Launchpad circle & persist across hard reload via /auth/session
    await page.getByRole('tab', { name: /Startup Launchpad/ }).click();
    await page.getByTestId('join-circle-button').click();
    await expect(page.getByTestId('joined-circles-count')).toContainText('1 / 5 Circles Joined');
    await page.waitForTimeout(250);
    await page.reload();
    await expect(page.getByTestId('signed-in-alias')).toContainText('Vikram Nair', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('joined-circles-count')).toContainText('1 / 5 Circles Joined');

    // RIGHT 3: Mint passport then Sign Out -> FE-BUG-4 & FE-BUG-6: verifier & booth state wiped
    await page.getByTestId('load-minted-token-button').click();
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verified Authentic', {
      timeout: 10_000,
    });
    await page.getByTestId('auth-logout-button').click();
    await expect(page.getByTestId('header-start-free-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('recruiter-token-input')).toHaveValue('');
    await expect(page.getByTestId('verified-sd-jwt-output')).toBeHidden();

    // WRONG 3: Reopening registration starts blank with immediate focus, and duplicate email returns 409
    await page.getByTestId('header-start-free-btn').click();
    await expect(page.getByTestId('auth-modal')).toBeVisible();
    const reopenedFirstFrame = await page.evaluate(() => {
      const alias = document.querySelector<HTMLInputElement>('[data-testid="auth-alias-input"]');
      const email = document.querySelector<HTMLInputElement>('[data-testid="auth-email-input"]');
      const password = document.querySelector<HTMLInputElement>('[data-testid="auth-password-input"]');
      return {
        aliasValue: alias?.value ?? null,
        emailValue: email?.value ?? null,
        passwordValue: password?.value ?? null,
        aliasFocused: alias !== null && document.activeElement === alias,
      };
    });
    expect(reopenedFirstFrame).toEqual({
      aliasValue: '',
      emailValue: '',
      passwordValue: '',
      aliasFocused: true,
    });

    await page.getByTestId('auth-alias-input').fill('Duplicate User');
    await page.getByTestId('auth-email-input').fill(creds.email);
    await page.getByTestId('auth-password-input').fill(creds.password);
    const duplicateRegisterResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/auth/register') &&
        response.request().method() === 'POST',
    );
    await page.getByTestId('auth-submit-button').click();
    const duplicateRegisterResponse = await duplicateRegisterResponsePromise;
    expect(duplicateRegisterResponse.status()).toBe(409);
    await expect(page.getByTestId('auth-error-message')).toContainText(/already exists/i, {
      timeout: 10_000,
    });

    // RIGHT 4: Switch to Sign In (clears 409 error) and sign back in with right credentials
    await page.getByTestId('auth-mode-login').click();
    await expect(page.getByTestId('auth-error-message')).toBeHidden();
    await page.getByTestId('auth-email-input').fill(creds.email);
    await page.getByTestId('auth-password-input').fill(creds.password);
    await page.getByTestId('auth-submit-button').click();
    await expect(page.getByTestId('signed-in-alias')).toContainText('Vikram Nair', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('joined-circles-count')).toContainText('1 / 5 Circles Joined');
  });

  test('Flow 2 (Speaking Studio & Evidence Engine): wrong blank/short/spoofed audio inputs vs right WAV + verified badge minting', async ({
    page,
  }) => {
    await page.goto('/studio');
    await registerStudentAccount(page, {
      displayName: 'Priya Deshmukh',
      emailPrefix: 'rwflow2',
    });

    // WRONG 1: Blank whitespace transcript keeps Analyze Transcript disabled
    await page.getByTestId('booth-transcript-input').fill('        ');
    await expect(page.getByTestId('analyze-transcript-button')).toBeDisabled();

    // WRONG 2 (BE-BUG-1): Short 2-word/filler practice fails evidence -> tier stays Foundations, streak=0, badge disabled
    await page.getByTestId('booth-transcript-input').fill('Um uh like basically actually hello world.');
    await page.getByTestId('analyze-transcript-button').click();
    await expect(page.getByTestId('evidence-verdict-badge')).toContainText('Needs Practice', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('mint-badge-button')).toBeDisabled();
    await expect(page.getByTestId('streak-count-value')).toContainText('0 days');
    await expect(page.getByTestId('growth-passport-3d-card')).toContainText('Foundations');
    await expect(page.getByTestId('growth-passport-3d-card')).toContainText('0 pts');

    // WRONG 3 (BE-BUG-8): Spoofed plain-text file renamed .wav -> rejected with HTTP 415 container error
    await page.getByTestId('audio-upload-input').setInputFiles({
      name: 'spoofed-text.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from('NOT A REAL AUDIO FILE JUST PLAIN TEXT SPOOFING WAV HEADER!!'),
    });
    await expect(page.getByTestId('booth-status-note')).toContainText(
      /failed container header verification/i,
      { timeout: 10_000 },
    );

    // RIGHT: Genuine PCM RIFF/WAVE audio + structured 35-word speech -> passes all 5 checks
    await page
      .getByTestId('booth-transcript-input')
      .fill(
        'First, millions of college students freeze during thirty second interviews because they rarely rehearse aloud with structured feedback. Second, InteractUp evaluates real audio cadence, filler control, and rhetorical clarity. Finally, hiring teams verify authentic progress cleanly.',
      );
    await page.getByTestId('audio-upload-input').setInputFiles({
      name: 'valid-podium.wav',
      mimeType: 'audio/wav',
      buffer: buildValidWavBuffer(),
    });
    await expect(page.getByTestId('evidence-verdict-badge')).toContainText(
      'Verified · Audio Provenance',
      { timeout: 10_000 },
    );
    await expect(page.getByTestId('mint-badge-button')).toBeEnabled();
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days');

    // FE-BUG-7: Mint Speaker Booth badge -> badge stays 'Verified · Speaking Badge' cleanly
    await page.getByTestId('mint-badge-button').click();
    await expect(page.getByTestId('booth-minted-notice')).toContainText(/verified .* badge saved/i, {
      timeout: 10_000,
    });
    await expect(page.getByTestId('passport-verified-badge')).toContainText(
      'Verified · Speaking Badge',
    );
  });

  test('Flow 3 (Growth Passport Tamper, Revocation & Shareable /verify?passport= Link): wrong tokens never show Verified Authentic & shared URL auto-verifies publicly', async ({
    browser,
    page,
  }) => {
    await page.goto('/studio');
    await registerStudentAccount(page, {
      displayName: 'Arjun Mehta',
      emailPrefix: 'rwflow3',
    });

    // Complete 1 verified run and mint a live passport
    await page.getByTestId('simulated-pitch-button').click();
    await expect(page.getByTestId('booth-sse-log')).toContainText(/final summary/i, {
      timeout: 10_000,
    });
    await page.getByTestId('load-minted-token-button').click();
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verified Authentic', {
      timeout: 10_000,
    });

    const validToken = await page.getByTestId('recruiter-token-input').inputValue();
    expect(validToken.endsWith('~')).toBe(true);

    // RIGHT (FE-BUG-1): Open backend-style shareable recruiter link /verify?passport=<token> as anonymous recruiter
    const recruiterContext = await browser.newContext();
    const recruiterPage = await recruiterContext.newPage();
    await recruiterPage.goto(`/verify?passport=${encodeURIComponent(validToken)}`);
    await expect(recruiterPage.getByTestId('recruiter-status-pill')).toContainText(
      'Verified Authentic',
      { timeout: 10_000 },
    );
    await expect(recruiterPage.getByTestId('verified-sd-jwt-output')).toContainText('Arjun Mehta');
    await expect(recruiterPage.getByTestId('redacted-demerits-shield')).toContainText(
      'Hidden · Never Shared',
    );
    // Anonymous recruiter must NOT see Revoke Credential
    await expect(recruiterPage.getByTestId('revoke-passport-button')).toBeHidden();
    await recruiterContext.close();

    // WRONG 1 (FE-BUG-3 & BE-BUG-9): Appending trailing garbage after '~' fails with 401 AND clears Verified Authentic!
    await page.getByTestId('recruiter-token-input').fill(`${validToken}FORGED_GARBAGE`);
    await page.getByTestId('verify-token-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText('401', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verification Failed');
    await expect(page.getByTestId('verified-sd-jwt-output')).toBeHidden();

    // WRONG 2 (FE-BUG-3): Short garbage string rejected cleanly before network call
    await page.getByTestId('recruiter-token-input').fill('short-bad');
    await page.getByTestId('verify-token-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText(/paste a valid/i);
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verification Failed');

    // RIGHT: Restoring valid token re-verifies cleanly -> then Revoke rejects it with 401
    await page.getByTestId('recruiter-token-input').fill(validToken);
    await page.getByTestId('verify-token-button').click();
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verified Authentic', {
      timeout: 10_000,
    });

    await page.getByTestId('revoke-passport-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText(/revoked/i, {
      timeout: 10_000,
    });
    await page.getByTestId('verify-token-button').click();
    await expect(page.getByTestId('recruiter-verify-error')).toContainText('401', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verification Failed');

    // WCAG 2.1 AA audit on error/revoked state
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
  });
});

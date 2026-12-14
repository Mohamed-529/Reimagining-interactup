import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { registerStudentAccount } from './authHelper';

test.describe('InteractUp Nexus 3D — Authenticated Orbital Circles & Live SSE Speaker Booth', () => {
  test('interacts with all 5 orbital circles via keyboard, joins a circle, and toggles 2D accessible map', async ({
    page,
  }) => {
    await page.goto('/studio');
    await registerStudentAccount(page, {
      displayName: 'Meera Patel',
      emailPrefix: 'circles',
    });

    const circleTablist = page.getByRole('tablist', { name: 'InteractUp 5 orbital circles' });
    await expect(circleTablist).toBeVisible();
    await expect(page.getByTestId('joined-circles-count')).toContainText('0 / 5 Circles Joined');

    const fluencyTab = page.getByRole('tab', { name: /Fluency Debates/ });
    const wellnessTab = page.getByRole('tab', { name: /Wellness Circles/ });
    const launchpadTab = page.getByRole('tab', { name: /Startup Launchpad/ });
    const nutrientsTab = page.getByRole('tab', { name: /Mind Nutrients/ });
    const immersionTab = page.getByRole('tab', { name: /University Immersion/ });

    await expect(fluencyTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('circle-detail-hud')).toContainText('Fluency & Impromptu Debates');
    await expect(page.getByTestId('circle-detail-hud')).toContainText('NOT JOINED');
    await expect(page.getByTestId('circle-detail-hud')).not.toContainText(/active peers|next live batch/i);

    // Step across all 5 circles via ArrowRight keyboard navigation
    await fluencyTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(wellnessTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText('Wellness & Peer Support Circles');

    await page.keyboard.press('ArrowRight');
    await expect(launchpadTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText('Startup Launchpad & Co-Founder Hub');

    // Join Startup Launchpad (persisted via CSRF-protected /students/me/circles): 0 -> 1
    await page.getByTestId('join-circle-button').click();
    await expect(page.getByTestId('joined-circles-count')).toContainText('1 / 5 Circles Joined');
    await expect(page.getByTestId('circle-detail-hud')).toContainText('Saved to your profile');
    await expect(page.getByTestId('join-circle-button')).toHaveAttribute('aria-pressed', 'true');

    await launchpadTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(nutrientsTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText('Mind Nutrients (10-Min Casing Batches)');
    await expect(page.getByTestId('circle-detail-hud')).toContainText('NOT JOINED');

    await page.keyboard.press('ArrowRight');
    await expect(immersionTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText('University Immersion Chapters');
    await expect(page.getByTestId('circle-detail-hud')).toContainText('NOT JOINED');

    // Switch to 2D accessible orbital map fallback and verify zero WCAG violations
    await page.getByRole('button', { name: 'Switch to 2D Accessible Map' }).click();
    await expect(page.getByTestId('orbital-2d-fallback')).toBeVisible();

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test('runs authenticated 30s pitch SSE stream and mints DB-verified SD-JWT badge with zero WCAG violations', async ({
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

    await page.goto('/studio#speaker-booth-section');

    // Every signed-out Speaker Booth action button opens AuthModal cleanly (no dead clicks)
    for (const triggerTestId of [
      'simulated-pitch-button',
      'start-live-mic-button',
      'upload-audio-button',
    ] as const) {
      await page.getByTestId(triggerTestId).click();
      await expect(page.getByTestId('auth-modal')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('auth-modal')).toBeHidden();
    }

    await registerStudentAccount(page, {
      displayName: 'Ananya Kapoor',
      emailPrefix: 'booth',
    });

    // Next Scenario button cycles prompts cleanly
    const initialBanner = await page.getByTestId('booth-topic-banner').innerText();
    await page.getByTestId('shuffle-topic-button').click();
    await expect(page.getByTestId('booth-topic-banner')).not.toHaveText(initialBanner);

    // Verify 3 realistic speaking scenarios and select Impromptu Debate Rebuttal (contains fillers)
    await expect(page.getByTestId('scenario-btn-startup-pitch')).toContainText('60s Startup Pitch');
    await expect(page.getByTestId('scenario-btn-debate-rebuttal')).toContainText('Impromptu Debate Rebuttal');
    await expect(page.getByTestId('scenario-btn-campus-leadership')).toContainText('Campus Leadership Intro');
    await page.getByTestId('scenario-btn-debate-rebuttal').click();
    await expect(page.getByTestId('booth-topic-banner')).toContainText('5-minute live defense');

    // Run 1-click Guided Practice Demo wired to live authenticated FastAPI SSE endpoint
    await page.getByTestId('simulated-pitch-button').click();

    await expect(page.getByTestId('booth-sse-log')).toContainText(/final summary/i, {
      timeout: 10_000,
    });
    await expect(page.getByTestId('booth-wpm-value')).toContainText('WPM');
    await expect(page.getByTestId('booth-clarity-value')).toContainText('%');
    await expect(page.getByTestId('booth-fillers-list')).toContainText('um');
    await expect(page.getByTestId('booth-coach-tip')).not.toContainText('Complete a speaking run');

    // Qualifying speaking run increments verified streak 0 -> 1 server-side
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days', {
      timeout: 10_000,
    });

    // Save Speaker Booth badge via verified session_id into ES256 SD-JWT Growth Passport
    await page.getByTestId('mint-badge-button').click();
    await expect(page.getByTestId('booth-minted-notice')).toContainText(/verified .* badge saved/i, {
      timeout: 10_000,
    });

    // Verify Growth Passport displays saved badge while hiding private demerits
    await expect(page.getByTestId('passport-verified-badge')).toContainText('Verified · Speaking Badge');
    await expect(page.getByTestId('passport-badges-claim')).toContainText('Speaker Booth');
    const tokenText = await page.getByTestId('verified-sd-jwt-output').innerText();
    expect(tokenText.toLowerCase()).not.toContain('private_demerit');

    // WCAG 2.1 AA audit after live SSE & SD-JWT DOM updates
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Phase 2: blocks unverified practice badge minting, verifies real WAV audio upload, and persists session history & achievements across reload', async ({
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
    await registerStudentAccount(page, {
      displayName: 'Kabir Menon',
      emailPrefix: 'phase2audio',
    });

    // 1. Short filler-heavy transcript fails evidence verification -> Needs Practice & badge button stays disabled
    await page.getByTestId('booth-transcript-input').fill('Um uh like basically actually hello world.');
    await page.getByTestId('analyze-transcript-button').click();

    await expect(page.getByTestId('evidence-verdict-badge')).toContainText('Needs Practice', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('mint-badge-button')).toBeDisabled();
    await expect(page.getByTestId('streak-count-value')).toContainText('0 days');
    await expect(page.getByTestId('earned-achievements-count')).toContainText('0 / 5 Earned');
    await expect(page.getByTestId('saved-sessions-history')).toContainText('Needs Practice');

    // 2. Upload a real PCM RIFF/WAVE audio file paired with structured speech -> passes all 5 checks
    const sampleCount = 256;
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

    await page
      .getByTestId('booth-transcript-input')
      .fill(
        'First, millions of college students freeze during thirty second interviews because they never rehearse aloud with structured feedback. Instead, InteractUp turns every real audio pitch into verified clarity, pacing, and rhetorical structure credentials.',
      );
    await page.getByTestId('audio-upload-input').setInputFiles({
      name: 'pitch-proof.wav',
      mimeType: 'audio/wav',
      buffer: wav,
    });

    await expect(page.getByTestId('evidence-verdict-badge')).toContainText('Verified · Audio Provenance', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('mint-badge-button')).toBeEnabled();
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days');
    await expect(page.getByTestId('achievement-rule-audio_podium_verified')).toContainText('Earned');
    await expect(page.getByTestId('saved-sessions-history')).toContainText('Audio Verified');

    // 3. Reload /studio and confirm saved history & earned audio achievement persist from backend
    await page.reload();
    await expect(page.getByTestId('hero-signed-in-bar')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('saved-sessions-history')).toContainText('2 Saved', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('saved-sessions-history')).toContainText('Audio Verified');
    await expect(page.getByTestId('achievement-rule-audio_podium_verified')).toContainText('Earned');

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

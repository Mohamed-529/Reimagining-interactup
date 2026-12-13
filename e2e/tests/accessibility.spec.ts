import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('InteractUp Nexus 3D — Cinematic Showcase, Studio Routing, Accessibility & Reduced Motion', () => {
  test('passes WCAG 2.1 AA axe-core checks on landing showcase with zero console errors or dev jargon', async ({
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

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Momentum with Pause-on-Loss Streaks',
    );
    await expect(page.getByTestId('blackbox-stage-frame')).toBeVisible();

    // Hero must stay clutter-free: no inline auth form or embedded practice dashboard on `/`
    await expect(page.getByTestId('hero-auth-form')).toBeHidden();
    await expect(page.getByTestId('booth-transcript-input')).toBeHidden();

    // Verify developer/debug jargon is completely purged from the visible main page
    const mainBodyText = await page.locator('body').innerText();
    for (const bannedDevJargon of [
      'POST /api/v1/passport/verify',
      'GPU PARALLAX',
      'ECDSA P-256',
      'OBSIDIAN GPU-COMPOSITED',
      'TYPOGRAPHY: SYNE',
      'ANTI-SLOP MONOREPO',
    ]) {
      expect(mainBodyText).not.toContain(bannedDevJargon);
    }

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    expect(axeResults.violations).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('supports full WAI-ARIA keyboard navigation across all 4 audience tabs in /studio', async ({
    page,
  }) => {
    await page.goto('/studio');

    const audienceSection = page.locator('#audience-morph-section');
    const tablist = audienceSection.getByRole('tablist', {
      name: 'Select InteractUp audience lens',
    });
    await expect(tablist).toBeVisible();

    const studentsTab = audienceSection.getByRole('tab', { name: 'Students' });
    const collegesTab = audienceSection.getByRole('tab', { name: 'Colleges' });
    const companiesTab = audienceSection.getByRole('tab', { name: 'Companies' });
    const communitiesTab = audienceSection.getByRole('tab', { name: 'Communities' });
    const audiencePanel = audienceSection.getByRole('tabpanel');

    await expect(studentsTab).toHaveAttribute('aria-selected', 'true');
    await expect(audiencePanel).toContainText('30s AI Speaker Booth & Streak Arena');

    // Focus active tab and step forward with ArrowRight through all 4 lenses
    await studentsTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(collegesTab).toBeFocused();
    await expect(collegesTab).toHaveAttribute('aria-selected', 'true');
    await expect(audiencePanel).toContainText('Campus Circles & Participation Workspace');

    await page.keyboard.press('ArrowRight');
    await expect(companiesTab).toBeFocused();
    await expect(companiesTab).toHaveAttribute('aria-selected', 'true');
    await expect(audiencePanel).toContainText('SD-JWT Verified Talent Vault');

    await page.keyboard.press('ArrowRight');
    await expect(communitiesTab).toBeFocused();
    await expect(communitiesTab).toHaveAttribute('aria-selected', 'true');
    await expect(audiencePanel).toContainText('Wellness & Mind Nutrients Circles');

    // Verify Home / End / ArrowLeft navigation
    await page.keyboard.press('Home');
    await expect(studentsTab).toBeFocused();
    await expect(studentsTab).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('End');
    await expect(communitiesTab).toBeFocused();
    await expect(communitiesTab).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('ArrowLeft');
    await expect(companiesTab).toBeFocused();
    await expect(companiesTab).toHaveAttribute('aria-selected', 'true');
  });

  test('renders split-scroll impact story landmarks and switches pinned milestone artifacts in /studio', async ({
    page,
  }) => {
    await page.goto('/studio');

    const storySection = page.locator('#impact-story-section');
    await expect(storySection).toBeVisible();
    await expect(storySection.getByRole('heading', { level: 2 })).toContainText('Stage Fear');

    await expect(page.getByTestId('story-chapter-speaker-booth')).toBeVisible();
    await expect(page.getByTestId('story-chapter-streak-ladder')).toBeVisible();
    await expect(page.getByTestId('story-chapter-university-circles')).toBeVisible();
    await expect(page.getByTestId('story-chapter-career-vault')).toBeVisible();

    const pinnedStage = page.getByTestId('pinned-story-stage');
    await expect(pinnedStage).toBeVisible();

    await pinnedStage.getByRole('button', { name: '02' }).click();
    await expect(page.getByTestId('active-story-artifact')).toContainText('STREAK PAUSE DEMO');

    await pinnedStage.getByRole('button', { name: '04' }).click();
    await expect(page.getByTestId('active-story-artifact')).toContainText('SELECTIVE SHARING');
  });

  test('obeys prefers-reduced-motion: reduce across showcase hero, split-scroll text, and 3D stage', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByTestId('motion-budget-badge')).toContainText(/reduced/i);

    await page.goto('/studio');
    await expect(page.getByTestId('stage-motion-hud')).toHaveAttribute(
      'data-motion-mode',
      'prefers-reduced-motion',
    );
    await expect(page.getByTestId('stage-motion-hud')).toContainText(/reduced motion/i);

    // Every split-scroll kinetic paragraph falls back to static readable text
    const staticParagraphs = page.locator('[data-kinetic-mode="static"]');
    await expect(staticParagraphs).toHaveCount(4);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test('renders SEASATS cinematic showcase, auth modal, hairline HUD chapters, minimal previews & /studio navigation with zero WCAG violations', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Auth Modal opens cleanly from top-right Sign In and closes on Escape
    await page.getByTestId('header-signin-btn').click();
    await expect(page.getByTestId('auth-modal')).toBeVisible();
    const modalAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(modalAxe.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('auth-modal')).toBeHidden();

    // 2. Borderless hairline HUD chapters around pinned 3D stage
    await expect(page.getByTestId('pip-speaker-booth')).toBeVisible();
    await expect(page.getByTestId('pip-streak-protection')).toBeVisible();
    await expect(page.getByTestId('pip-recruiter-verify')).toBeVisible();

    // 3. Signature floating bottom pill dock morphs active mode & hero headline
    const dock = page.getByTestId('floating-pill-dock');
    await expect(dock).toBeVisible();
    await expect(page.getByTestId('dock-btn-students')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('dock-btn-colleges').click();
    await expect(page.getByTestId('dock-btn-colleges')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/campus readiness/i);

    await page.getByTestId('dock-btn-companies').click();
    await expect(page.getByTestId('dock-btn-companies')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/verified voice/i);

    // 4. High-contrast Daylight Mist editorial section ("Engineered for every ambition")
    const daylight = page.getByTestId('daylight-pillars-section');
    await expect(daylight).toBeVisible();
    await expect(daylight.getByRole('heading', { level: 2 })).toContainText(
      'Engineered for every ambition',
    );
    await page
      .getByTestId('daylight-pillar-growth-passport')
      .getByRole('button', { name: 'Inspect Capabilities' })
      .click();
    await expect(page.getByTestId('daylight-pillar-growth-passport')).toContainText(
      'Open Growth Passport',
    );

    // 5. Minimal interactive landing previews (30s Cadence Preview & Verify Candidate Passport)
    await expect(page.getByTestId('landing-cadence-preview')).toBeVisible();
    await page.getByTestId('landing-mic-check-btn').click();
    await expect(page.getByTestId('landing-mic-check-btn')).toContainText(/stop check/i);
    await page.getByTestId('landing-mic-check-btn').click();

    await expect(page.getByTestId('landing-passport-preview')).toBeVisible();
    await expect(page.getByTestId('landing-passport-status')).toContainText(
      'Preview only · Not verified',
    );
    await expect(page.getByTestId('landing-passport-preview')).toContainText('0 / 5 Joined');
    await expect(page.getByTestId('landing-passport-preview')).toContainText(
      'Not checked · Use live verifier',
    );

    const landingAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(landingAxe.violations).toEqual([]);

    // 6. Clean client-side navigation to dedicated /studio workspace
    await page.getByTestId('landing-verify-preview-btn').click();
    await expect(page).toHaveURL(/\/studio/);
    await expect(page).toHaveURL(/#recruiter-portal-section/);
    await expect(page.getByTestId('studio-route-root')).toBeVisible();
  });
});

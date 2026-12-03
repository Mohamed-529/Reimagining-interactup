import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('InteractUp Nexus 3D — Day 2 Storytelling, Accessibility & Reduced Motion', () => {
  test('passes WCAG 2.1 AA axe-core checks with zero console or page errors', async ({ page }) => {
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
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('blackbox-stage-frame')).toBeVisible();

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

  test('supports full WAI-ARIA keyboard navigation across all 4 audience tabs', async ({ page }) => {
    await page.goto('/');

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
    await expect(audiencePanel).toContainText('New Delhi University Immersion & Chapter ROI');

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

  test('renders split-scroll impact story landmarks and switches pinned milestone artifacts', async ({
    page,
  }) => {
    await page.goto('/');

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
    await expect(page.getByTestId('active-story-artifact')).toContainText('42 DAYS PROTECTED');

    await pinnedStage.getByRole('button', { name: '04' }).click();
    await expect(page.getByTestId('active-story-artifact')).toContainText('0 PRIVATE LEAKS');
  });

  test('obeys prefers-reduced-motion: reduce across hero, split-scroll text, and 3D stage', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    await expect(page.getByTestId('motion-budget-badge')).toContainText(/reduced/i);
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

  test('renders Seasats atmospheric showcase, floating PiP windows, bottom pill dock & high-contrast daylight pillars with zero WCAG violations', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Floating PiP showcase windows present around full-bleed 3D stage
    await expect(page.getByTestId('pip-speaker-booth')).toBeVisible();
    await expect(page.getByTestId('pip-streak-protection')).toBeVisible();
    await expect(page.getByTestId('pip-recruiter-verify')).toBeVisible();

    // 2. Signature floating bottom pill dock morphs active mode & hero headline
    const dock = page.getByTestId('floating-pill-dock');
    await expect(dock).toBeVisible();
    await expect(page.getByTestId('dock-btn-students')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('dock-btn-colleges').click();
    await expect(page.getByTestId('dock-btn-colleges')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/university|campus|college/i);

    await page.getByTestId('dock-btn-companies').click();
    await expect(page.getByTestId('dock-btn-companies')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#audience-morph-section').getByRole('tabpanel')).toContainText(
      'SD-JWT Verified Talent Vault',
    );

    // 3. High-contrast Daylight Mist editorial section ("Engineered for every ambition")
    const daylight = page.getByTestId('daylight-pillars-section');
    await expect(daylight).toBeVisible();
    await expect(daylight.getByRole('heading', { level: 2 })).toContainText(
      'Engineered for every ambition',
    );
    await expect(page.getByTestId('daylight-pillar-speaking-studio')).toBeVisible();
    await expect(page.getByTestId('daylight-pillar-orbital-circles')).toBeVisible();
    await expect(page.getByTestId('daylight-pillar-growth-passport')).toBeVisible();

    await page
      .getByTestId('daylight-pillar-growth-passport')
      .getByRole('button', { name: 'Inspect Capabilities' })
      .click();
    await expect(page.getByTestId('daylight-pillar-growth-passport')).toContainText(
      'Open Growth Passport',
    );

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });
});

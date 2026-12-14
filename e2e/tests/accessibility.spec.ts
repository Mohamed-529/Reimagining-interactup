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
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Where potential meets opportunity.');
    await expect(page.getByRole('link', { name: 'Explore opportunities', exact: true })).toBeVisible();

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

  test('supports full WAI-ARIA keyboard navigation across all 4 audience tabs in /studio', async ({ page }) => {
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

    const assertFirstFramePanelBinding = async (expectedTabId: string, expectedPanelId: string) => {
      const state = await page.evaluate(() => {
        const selected = document.querySelector('#audience-morph-section [role="tab"][aria-selected="true"]');
        const controls = selected?.getAttribute('aria-controls') ?? null;
        const panel = controls !== null ? document.getElementById(controls) : null;
        return {
          tabId: selected?.id ?? null,
          controls,
          panelExists: panel !== null,
          panelRole: panel?.getAttribute('role') ?? null,
          panelLabelledBy: panel?.getAttribute('aria-labelledby') ?? null,
          panelOpacity: panel !== null ? window.getComputedStyle(panel).opacity : null,
          danglingControls: Array.from(
            document.querySelectorAll('#audience-morph-section [role="tab"][aria-controls]'),
          ).filter((tab) => {
            const target = tab.getAttribute('aria-controls');
            return target === null || document.getElementById(target) === null;
          }).length,
        };
      });

      expect(state).toEqual({
        tabId: expectedTabId,
        controls: expectedPanelId,
        panelExists: true,
        panelRole: 'tabpanel',
        panelLabelledBy: expectedTabId,
        panelOpacity: '1',
        danglingControls: 0,
      });
    };

    await expect(studentsTab).toHaveAttribute('aria-selected', 'true');
    await assertFirstFramePanelBinding('audience-tab-students', 'audience-panel-students');
    await expect(audiencePanel).toContainText('30s AI Speaker Booth & Streak Arena');

    // Focus active tab and step forward with ArrowRight through all 4 lenses
    await studentsTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(collegesTab).toBeFocused();
    await expect(collegesTab).toHaveAttribute('aria-selected', 'true');
    await assertFirstFramePanelBinding('audience-tab-colleges', 'audience-panel-colleges');
    await expect(audiencePanel).toContainText('Campus Circles & Participation Workspace');

    await page.keyboard.press('ArrowRight');
    await expect(companiesTab).toBeFocused();
    await expect(companiesTab).toHaveAttribute('aria-selected', 'true');
    await assertFirstFramePanelBinding('audience-tab-companies', 'audience-panel-companies');
    await expect(audiencePanel).toContainText('SD-JWT Verified Talent Vault');

    await page.keyboard.press('ArrowRight');
    await expect(communitiesTab).toBeFocused();
    await expect(communitiesTab).toHaveAttribute('aria-selected', 'true');
    await assertFirstFramePanelBinding('audience-tab-communities', 'audience-panel-communities');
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
    await page.goto('/partners');
    const partnersBg = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);

    await page.goto('/studio');
    await expect(page.getByTestId('studio-route-root')).toBeVisible();
    const studioBg = await page.evaluate(() => {
      const studioRoot = document.querySelector('.main-studio');
      return studioRoot !== null ? window.getComputedStyle(studioRoot).backgroundColor : null;
    });
    expect(studioBg).toBe(partnersBg);

    const storySection = page.locator('#impact-story-section');
    await expect(storySection).toBeVisible();
    await expect(storySection.getByRole('heading', { level: 2 })).toContainText('Stage Fear');

    await expect(page.getByTestId('story-chapter-speaker-booth')).toBeVisible();
    await expect(page.getByTestId('story-chapter-streak-ladder')).toBeVisible();
    await expect(page.getByTestId('story-chapter-university-circles')).toBeVisible();
    await expect(page.getByTestId('story-chapter-career-vault')).toBeVisible();

    const pinnedStage = page.getByTestId('pinned-story-stage');
    await expect(pinnedStage).toBeVisible();

    // Scroll down to Stage 03 on the left and confirm the right stage stays sticky inside the viewport
    await page.getByTestId('story-chapter-university-circles').scrollIntoViewIfNeeded();
    const stickyBounds = await pinnedStage.boundingBox();
    expect(stickyBounds).not.toBeNull();
    expect(stickyBounds!.y).toBeGreaterThanOrEqual(0);
    expect(stickyBounds!.y).toBeLessThan(260);

    await page
      .getByTestId('story-chapter-streak-ladder')
      .getByRole('button', { name: /preview artifact|pinned on stage/i })
      .click();
    await expect(page.getByTestId('active-story-artifact')).toContainText('STREAK PAUSE DEMO');

    await page
      .getByTestId('story-chapter-career-vault')
      .getByRole('button', { name: /preview artifact|pinned on stage/i })
      .click();
    await expect(page.getByTestId('active-story-artifact')).toContainText('SELECTIVE SHARING');
  });

  test('obeys prefers-reduced-motion: reduce across showcase hero, split-scroll text, and 3D stage', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('canvas')).toHaveCount(0);
    await page.getByRole('link', { name: 'The Living Network', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Communication', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Explore in 3D' })).toHaveCount(0);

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

  test('routes through public goals, authentication, studio previews and credential verification with zero WCAG violations', async ({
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

    await expect(page.getByTestId('judge-inspector-trigger')).toHaveCount(0);
    for (const goal of ['Communication', 'Industry', 'Competitions']) {
      const link = page.locator('.goals').getByRole('link', { name: goal, exact: true });
      await expect(link).toHaveAttribute('href', '/explore?goal=' + goal);
      await link.click();
      await expect(page.getByRole('combobox', { name: 'Goal', exact: true })).toHaveValue(goal);
      await expect(page.locator('.listing').first()).toContainText(goal);
      await page.goBack();
    }
    await page.getByTestId('nav-studio-link').click();
    await expect(page.getByTestId('studio-route-root')).toBeVisible();
    await page.locator('.previews summary').click();
    await expect(page.getByTestId('landing-cadence-preview')).toBeVisible();
    await page.getByTestId('landing-mic-check-btn').click();
    await expect(page.getByTestId('landing-mic-check-btn')).toContainText(/stop check/i);
    await page.getByTestId('landing-mic-check-btn').click();

    await expect(page.getByTestId('landing-passport-preview')).toBeVisible();
    await expect(page.getByTestId('landing-passport-status')).toContainText('Preview only · Not verified');
    await expect(page.getByTestId('landing-passport-preview')).toContainText('0 / 5 Joined');
    await expect(page.getByTestId('landing-passport-preview')).toContainText('Not checked · Use live verifier');

    const landingAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(landingAxe.violations).toEqual([]);

    await page.getByTestId('landing-verify-preview-btn').click();
    await expect(page).toHaveURL(/\/verify$/);
    await expect(page.getByTestId('recruiter-status-pill')).toHaveText('Not verified');
  });
});

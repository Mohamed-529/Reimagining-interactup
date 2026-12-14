import { expect, test } from '@playwright/test';
import { registerStudentAccount } from './authHelper';

test('a rejected pause never claims the streak was protected and can be retried', async ({
  page,
}) => {
  await page.goto('/studio');
  await registerStudentAccount(page, { displayName: 'Pause test', emailPrefix: 'pause' });
  const endpoint = '**/api/v1/students/me/streak/pause';
  await page.route(endpoint, (r) => r.fulfill({ status: 503, json: { detail: 'Unavailable' } }), {
    times: 1,
  });
  const button = page.getByTestId('pause-on-loss-button');
  await button.click();
  await expect(page.getByText(/Change not confirmed/)).toBeVisible();
  await expect(page.getByTestId('streak-sim-note')).not.toContainText('Pause-on-Loss active');
  await expect(page.getByTestId('streak-status-badge')).toHaveText('Active Momentum');
  await button.click();
  await expect(page.getByTestId('streak-sim-note')).toContainText('Pause-on-Loss active');
  await page.reload();
  await expect(page.getByTestId('streak-status-badge')).toContainText('Rung Protected');
});

test('scenario changes cancel pending audio metadata and prevent stale uploads', async ({
  page,
}) => {
  await page.goto('/studio');
  await registerStudentAccount(page, { displayName: 'Audio test', emailPrefix: 'scenario' });
  const uploads: string[] = [];
  await page.route('**/api/v1/speaker-booth/sessions/audio', (r) => {
    uploads.push(r.request().url());
    return r.fulfill({ status: 422, json: { detail: 'Incorrect scenario' } });
  });
  // Hold the metadata callback until the next scenario is selected.
  await page.evaluate(() => {
    const Original = window.Audio;
    window.Audio = class extends Original {
      override set src(_url: string) {
        document.addEventListener(
          'release-metadata',
          () => this.dispatchEvent(new Event('error')),
          { once: true },
        );
        document.documentElement.dataset.waiting = 'yes';
      }
    };
  });
  const topic = page.getByTestId('booth-topic-banner');
  const prompt = topic.locator('.booth-topic-text');
  const initial = await prompt.innerText();
  await page.getByTestId('audio-upload-input').setInputFiles({
    name: 'pitch.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('metadata fixture'),
  });
  await expect(page.locator('html')).toHaveAttribute('data-waiting', 'yes');
  await page.getByTestId('shuffle-topic-button').click();
  await expect(prompt).not.toHaveText(initial);
  await page.evaluate(async () => {
    document.dispatchEvent(new Event('release-metadata'));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  await expect(topic).toContainText('30.0s left');
  expect(uploads).toEqual([]);
});

for (const width of [375, 768]) {
  test(
    'mobile preview preserves the chosen chapter at ' + String(width) + 'px',
    async ({ page }) => {
      await page.clock.install();
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/studio');
      const stage = page.getByTestId('pinned-story-stage');
      const button = page.getByTestId('story-chapter-streak-ladder').getByRole('button');
      await button.click();
      await expect(stage).toBeInViewport();
      await expect(stage).toContainText('Stage 02 / 04');
      // Exercise scrolling beyond the desktop preview's temporary selection lock.
      await page.clock.fastForward(1000);
      await page.evaluate(() => window.scrollBy(0, 120));
      await page.clock.runFor(100);
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(stage).toContainText('Stage 02 / 04');
    },
  );
}

import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ROUTES = ['/', '/styleguide', '/privacy-policy', '/screen-reader-access', '/sitemap'];

for (const route of ROUTES) {
  test(`${route} has no serious or critical axe violations`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator('h1')).toHaveCount(1);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
}

test('skip link is the first focusable element and moves focus to main', async ({ page }) => {
  await page.goto('/styleguide');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
});

test('text size and high contrast controls work and persist', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Same controls on mobile');
  await page.goto('/styleguide');
  await page.getByRole('button', { name: 'Increase text size' }).click();
  await expect(page.locator('html')).toHaveAttribute('style', /font-size: 112.5%/);
  await page.getByRole('button', { name: 'High contrast' }).click();
  await expect(page.locator('html')).toHaveClass(/hc/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/hc/);
  await page.getByRole('button', { name: 'High contrast' }).click();
  await page.getByRole('button', { name: 'Reset text size' }).click();
});

test('sidebar is a drawer on small screens', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Drawer only below 1280px');
  await page.goto('/styleguide');
  const menu = page.getByRole('button', { name: 'Menu' });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Dashboard' })).toBeVisible();
});

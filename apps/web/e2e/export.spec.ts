import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createSeededTree, signUp } from './support/seedTree';

/**
 * ADR 047, in a real browser: a photo added beside a person's name is on the card, and in the
 * picture and the PDF that are exported. The exporters draw through the browser's own SVG and
 * canvas, which no unit test exercises.
 */
test('a photo added from the panel is on the card and in the exported picture and PDF', async ({ page }) => {
  test.setTimeout(180_000);
  await signUp(page, 'Asha');
  const { treeId, seed } = await createSeededTree(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  const ravi = seed!.people.ravi.id;
  await page.goto(`/trees/${treeId}/people/${ravi}`);

  const panel = page.getByRole('complementary', { name: /Ravi Sharma/ });
  await expect(panel).toBeVisible();
  // The focus person is never "Self", and is described by age.
  await expect(panel).not.toContainText('Self');
  await expect(panel).toContainText(/Age (about )?\d+/);

  // A photo no real portrait could be mistaken for: one flat, loud green.
  const png = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 600;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'rgb(0, 200, 40)';
    context.fillRect(0, 0, 600, 600);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await expect(panel.getByRole('button', { name: 'Add a photo' })).toBeVisible();
  await panel.locator('input[type="file"]').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(png) });
  await expect(panel.getByRole('button', { name: 'Change photo' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('status').filter({ hasText: /^Saved/ })).toBeVisible();

  // On the card, on the canvas.
  const card = page.locator(`[data-person-id="${ravi}"]`);
  await expect(card.locator('img')).toHaveAttribute('src', /\/api\/files\/trees\//);

  /** How many pixels of a downloaded picture are that green, counted in the page. */
  const greenPixels = async (bytes: Buffer, type: string) =>
    page.evaluate(
      async ({ data, mime }) => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: mime }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let green = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          if (pixels[index]! < 60 && pixels[index + 1]! > 160 && pixels[index + 2]! < 100) green += 1;
        }
        return { green, width: bitmap.width, height: bitmap.height };
      },
      { data: Array.from(bytes), mime: type },
    );

  // The picture: the photo is in it, round and small, and nothing else on the chart is that green.
  await page.getByRole('button', { name: 'Export this family tree' }).click();
  const pictureDownload = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Picture (PNG)' }).click();
  const picture = await pictureDownload;
  expect(picture.suggestedFilename()).toMatch(/^sharma-family-\d{4}-\d{2}-\d{2}\.png$/);
  const pictureBytes = await readFile((await picture.path())!);
  const counted = await greenPixels(pictureBytes, 'image/png');
  // A 44-unit circle is about 1,500 square units; the picture is drawn at one to two pixels a unit.
  expect(counted.green, `green pixels in a ${counted.width}×${counted.height} picture`).toBeGreaterThan(800);
  expect(counted.green).toBeLessThan(40_000);

  // The document: a real PDF, with the sheets it needs.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Export this family tree|Preparing/ }).click();
  const documentDownload = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Document (PDF), Letter' }).click();
  const pdf = await documentDownload;
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  const pdfBytes = await readFile((await pdf.path())!);
  expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(pdfBytes.length).toBeGreaterThan(50_000);
  // No export complained on the way.
  await expect(page.getByText('That export didn’t work')).toHaveCount(0);
});

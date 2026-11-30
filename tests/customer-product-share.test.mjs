import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const shareFunction = html.match(/async function shareCurrentProduct\(\) \{[\s\S]*?\n        \}/)?.[0];

test('product share control shares product details and falls back to copying without changing the view', async () => {
  assert.ok(shareFunction, 'share handler exists');
  assert.match(html, /aria-label="مشاركة المنتج" onclick="shareCurrentProduct\(\)"/);

  const shared = [];
  await runInNewContext(`${shareFunction}; shareCurrentProduct()`, {
    productsData: [{ id: 'p1', name: 'منتج حقيقي', price: 12500 }],
    favoriteProductId: 'p1',
    formatIQD: value => `${value} د.ع`,
    window: { location: { origin: 'https://madar.example', pathname: '/store/' } },
    navigator: { share: async payload => shared.push(payload), clipboard: { writeText: async () => assert.fail('clipboard should not run when native share is available') } },
    showToast: () => assert.fail('successful share should not show an error')
  });
  assert.equal(JSON.stringify(shared), JSON.stringify([{ title: 'منتج حقيقي', text: 'منتج حقيقي — 12500 د.ع\nhttps://madar.example/store/', url: 'https://madar.example/store/' }]));

  const copied = [];
  const toasts = [];
  await runInNewContext(`${shareFunction}; shareCurrentProduct()`, {
    productsData: [{ id: 'p1', name: 'منتج حقيقي', price: 12500 }],
    favoriteProductId: 'p1',
    formatIQD: value => `${value} د.ع`,
    window: { location: { origin: 'https://madar.example', pathname: '/store/' } },
    navigator: { clipboard: { writeText: async text => copied.push(text) } },
    showToast: message => toasts.push(message)
  });
  assert.deepEqual(copied, ['منتج حقيقي — 12500 د.ع\nhttps://madar.example/store/']);
  assert.match(toasts[0], /نُسخت/);
});

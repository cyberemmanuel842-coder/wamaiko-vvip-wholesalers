// End-to-end: storefront -> M-Pesa (mock Daraja) -> receipt -> admin pickup.
// Usage: node tests/e2e/checkout.e2e.cjs <shotsDir>
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const shots = process.argv[2] ?? '.';
const ADMIN = { email: process.env.ADMIN_EMAIL ?? 'owner@example.com', password: process.env.ADMIN_PASSWORD ?? 'owner-pass-123' };

function check(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
  console.log('  ✓', msg);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  // External demo images aren't reachable in CI; serve the placeholder instead.
  await ctx.route(/images\.unsplash\.com|fonts\.(googleapis|gstatic)\.com|maps\.google\.com/, (r) =>
    r.request().resourceType() === 'image' ? r.fulfill({ path: require('path').join(__dirname, '../../public/placeholder.svg'), contentType: 'image/svg+xml' }) : r.fulfill({ body: '' }),
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  console.log('1. Browse & add a single item');
  await page.goto(`${BASE}/shop/?category=men`);
  await page.getByText('Linen Resort Shirt').first().click();
  await page.waitForURL(/product/);
  await page.getByRole('button', { name: 'Sand', exact: true }).click().catch(() => {});
  // XL is sold out -> restock alert form
  await page.getByRole('button', { name: 'XL (sold out)' }).click();
  await page.getByPlaceholder('07XX XXX XXX').fill('0722 000 111');
  await page.getByRole('button', { name: 'Notify me' }).click();
  await page.getByText("We'll WhatsApp/SMS you").waitFor();
  check(true, 'restock alert registered for sold-out size');
  await page.getByRole('button', { name: 'M', exact: true }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByText(/Added Linen Resort Shirt/).waitFor();
  check(true, 'added Linen Resort Shirt (M) to cart');
  await page.screenshot({ path: `${shots}/1-product.png` });

  console.log('2. Shop the Look: add full outfit');
  await page.goto(`${BASE}/looks/`);
  await page.getByText('Weekend in Diani').click();
  await page.waitForURL(/look/);
  const pickers = page.locator('li:has(img)');
  await pickers.nth(0).getByRole('button', { name: 'L', exact: true }).click();
  await pickers.nth(1).getByRole('button', { name: 'M', exact: true }).click();
  await pickers.nth(2).getByRole('button', { name: '42', exact: true }).click();
  await page.getByRole('button', { name: /Add Full Outfit to Cart/ }).click();
  await page.waitForURL(/cart/);
  await page.getByText('Outfit discount').waitFor();
  const cartText = await page.locator('aside').innerText();
  check(/−KES 1,050/.test(cartText), 'bundle discount of KES 1,050 computed by server');
  await page.screenshot({ path: `${shots}/2-cart.png` });

  console.log('3. Checkout with In-Store Pickup and pay via M-Pesa');
  await page.getByRole('button', { name: 'Checkout' }).click();
  await page.waitForURL(/checkout/);
  await page.getByRole('button', { name: /In-Store Pickup/ }).click();
  await page.getByLabel('Full name').fill('Wanjiku Kamau');
  await page.getByLabel('M-Pesa phone number').fill('0712 345 678');
  // 2800 (shirt M) + 2800 + 3200 + 4500 - 1050 = 12,250
  await page.getByRole('button', { name: 'Pay KES 12,250 with M-Pesa' }).waitFor();
  check(true, 'pickup total KES 12,250 (no delivery fee)');
  await page.screenshot({ path: `${shots}/3-checkout.png` });
  await page.getByRole('button', { name: 'Pay KES 12,250 with M-Pesa' }).click();
  await page.getByText('Waiting for M-Pesa PIN confirmation…').waitFor({ timeout: 15000 });
  check(true, 'waiting-for-PIN screen shown after STK push');
  await page.screenshot({ path: `${shots}/4-waiting.png` });
  await page.getByText('Payment received').first().waitFor({ timeout: 30000 });
  const success = await page.locator('main').innerText();
  const receipt = success.match(/M-Pesa transaction code\s+([A-Z0-9]{10})/);
  check(!!receipt, `receipt shows M-Pesa code ${receipt?.[1]}`);
  const pin = success.match(/\b(\d{6})\b/)?.[1];
  check(!!pin, `pickup PIN ${pin} issued`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${shots}/5-paid.png`, fullPage: true });
  await page.goto(`${BASE}/cart/`);
  await page.getByText('Your cart is empty').waitFor();
  check(true, 'cart cleared after payment');

  console.log('4. Delivery order: cancelled prompt, then retry succeeds');
  await page.goto(`${BASE}/product/?id=11111111-1111-4111-8111-000000000006`);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByText(/Added/).waitFor();
  await page.goto(`${BASE}/checkout/`);
  await page.locator('select').selectOption({ label: 'Westlands / Parklands — KES 250 (Same day)' });
  await page.getByLabel('Delivery address').fill('Sarit Centre, Westlands');
  await page.getByLabel('Full name').fill('Wanjiku Kamau');
  await page.getByLabel('M-Pesa phone number').fill('0712 340 000'); // mock cancels for ...0000
  await page.getByRole('button', { name: 'Pay KES 1,750 with M-Pesa' }).click();
  await page.getByText('You cancelled the M-Pesa prompt.').waitFor({ timeout: 30000 });
  check(true, 'cancelled STK prompt surfaces a retry screen');
  await page.screenshot({ path: `${shots}/6-cancelled.png` });
  await page.getByLabel('M-Pesa phone number').fill('0712 345 678');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText('Payment received').first().waitFor({ timeout: 30000 });
  check(true, 'retry with another number succeeds');

  console.log('5. Admin verifies pickup by PIN and completes it');
  const admin = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage();
  admin.on('pageerror', (e) => errors.push(e.message));
  await admin.goto(`${BASE}/account/`);
  await admin.getByLabel('Email').fill(ADMIN.email);
  await admin.getByLabel('Password').fill(ADMIN.password);
  await admin.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await admin.getByText('Store admin').waitFor();
  await admin.goto(`${BASE}/admin/`);
  await admin.getByText('Awaiting pickup').waitFor();
  await admin.waitForTimeout(1000);
  await admin.screenshot({ path: `${shots}/7-dashboard.png`, fullPage: true });
  await admin.goto(`${BASE}/admin/scan/`);
  await admin.getByLabel('Pickup PIN').fill(pin);
  await admin.getByRole('button', { name: 'Verify' }).click();
  await admin.getByText('Fully paid ✓').waitFor();
  await admin.screenshot({ path: `${shots}/8-verify.png` });
  await admin.getByRole('button', { name: 'Mark as Picked Up' }).click();
  await admin.getByText(/marked as picked up/).waitFor();
  check(true, 'pickup completed by admin');
  // Customer's order page updates live to Completed
  await page.goto(`${BASE}/orders/`);
  await page.getByText('Completed').first().waitFor({ timeout: 10000 });
  check(true, 'customer sees order Completed');

  console.log('6. Walk-in sale on the inventory screen');
  await admin.goto(`${BASE}/admin/inventory/`);
  const row = admin.locator('li', { hasText: 'One Size' }).first();
  const before = Number(await row.locator('span.tabular-nums').innerText());
  await row.getByRole('button', { name: /Sold one/ }).click();
  await admin.waitForTimeout(800);
  const after = Number(await row.locator('span.tabular-nums').innerText());
  check(after === before - 1, `walk-in sale decremented stock ${before} -> ${after}`);

  check(errors.length === 0, `no uncaught page errors ${errors.join(' | ')}`);
  await browser.close();
  console.log('E2E PASSED');
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});

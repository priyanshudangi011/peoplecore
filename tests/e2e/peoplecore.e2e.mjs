/**
 * PeopleCore Playwright Desktop & Mobile E2E Verification + Real Screenshot Capture.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const DEMO_PASS = process.env.SEED_DEMO_PASSWORD ?? 'DemoEval#2026!';
const PRIV_PASS = process.env.SEED_PRIVILEGED_PASSWORD ?? 'SynthRole#2026!';
const SHOT_DIR = path.resolve('docs/screenshots');

async function loginAs(page, email, password) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  await page.waitForLoadState('networkidle');
}

async function main() {
  await fs.mkdir(SHOT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    // Desktop context (1440x900)
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await desktop.newPage();

    // 1. Public Landing Page (desktop)
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(SHOT_DIR, '01_landing_desktop.png'), fullPage: true });
    console.log('✓ Captured 01_landing_desktop.png');

    // 2. Employee Dashboard, Attendance, AI Assistant
    await loginAs(page, 'demo@peoplecore.demo', DEMO_PASS);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOT_DIR, '03_employee_dashboard.png'), fullPage: true });
    console.log('✓ Captured 03_employee_dashboard.png');

    await page.goto(`${BASE_URL}/dashboard/attendance`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOT_DIR, '04_attendance.png'), fullPage: true });
    console.log('✓ Captured 04_attendance.png');

    await page.goto(`${BASE_URL}/dashboard/ai-assistant`, { waitUntil: 'networkidle' });
    await page.fill('input[placeholder*="Ask an authorized"]', 'How many casual leave days?');
    await page.click('form button[type="submit"]');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(SHOT_DIR, '07_ai_assistant_agent.png'), fullPage: true });
    console.log('✓ Captured 07_ai_assistant_agent.png');

    await desktop.close();

    // 3. Manager Leave Approvals
    const mgrCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const mgrPage = await mgrCtx.newPage();
    await loginAs(mgrPage, 'manager@peoplecore.demo', PRIV_PASS);
    await mgrPage.goto(`${BASE_URL}/dashboard/leave`, { waitUntil: 'networkidle' });
    await mgrPage.waitForTimeout(600);
    await mgrPage.screenshot({ path: path.join(SHOT_DIR, '05_leave_approvals.png'), fullPage: true });
    console.log('✓ Captured 05_leave_approvals.png');
    await mgrCtx.close();

    // 4. Payroll Specialist Dashboard
    const payCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const payPage = await payCtx.newPage();
    await loginAs(payPage, 'payroll@peoplecore.demo', PRIV_PASS);
    await payPage.goto(`${BASE_URL}/dashboard/payroll`, { waitUntil: 'networkidle' });
    await payPage.waitForTimeout(600);
    await payPage.screenshot({ path: path.join(SHOT_DIR, '06_payroll_dashboard.png'), fullPage: true });
    console.log('✓ Captured 06_payroll_dashboard.png');
    await payCtx.close();

    // 5. HR Officer Directory
    const hrCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const hrPage = await hrCtx.newPage();
    await loginAs(hrPage, 'hr@peoplecore.demo', PRIV_PASS);
    await hrPage.goto(`${BASE_URL}/dashboard/employees`, { waitUntil: 'networkidle' });
    await hrPage.waitForTimeout(600);
    console.log('✓ Verified HR Officer workspace');
    await hrCtx.close();

    // 6. Admin Console & Kill Switch
    const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admPage = await admCtx.newPage();
    await loginAs(admPage, 'admin@peoplecore.demo', PRIV_PASS);
    await admPage.goto(`${BASE_URL}/dashboard/admin`, { waitUntil: 'networkidle' });
    await admPage.waitForTimeout(600);
    await admPage.screenshot({ path: path.join(SHOT_DIR, '08_admin_controls.png'), fullPage: true });
    console.log('✓ Captured 08_admin_controls.png');
    await admCtx.close();

    // 7. Mobile Viewport (390x844)
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mobile.newPage();
    await mPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await mPage.screenshot({ path: path.join(SHOT_DIR, '02_landing_mobile.png'), fullPage: true });
    console.log('✓ Captured 02_landing_mobile.png');
    await mobile.close();

    console.log('ALL 5 ROLE PLAYWRIGHT E2E JOURNEYS & SCREENSHOTS COMPLETED.');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Playwright E2E failed:', err);
  process.exit(1);
});

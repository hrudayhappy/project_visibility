// The whole journey, as the people who use it would walk it: administrator, professor, and the student who gets the email.
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import * as X from '@e965/xlsx';

const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : null);
const box = async () => (await (await fetch('http://localhost:2527')).json()) as { to: string; subject: string; text: string; html: string; replyTo?: string; files: { name: string; size: number }[] }[];
const clear = () => fetch('http://localhost:2527', { method: 'DELETE' });
const names = ['ASHA RAO', 'BILAL KHAN', 'CHITRA S', 'DEV PATEL', 'EKTA MENON', 'FARID ALI', 'GEETA NAIR', 'HARI OM'];
const roll = (i: number) => `PGP/90/00${i + 1}`;
const book = (rows: (string | number | null)[][], head: string[]) => {
  const ws = X.utils.aoa_to_sheet([['INDIAN INSTITUTE OF MANAGEMENT LUCKNOW'], ['Academic Year : 2090-91'], ['Term : Term I'], [], ['Course', 'QUANTITATIVE METHODS-I'], ['Section(s)', 'D and E'], [], ['S.No.', 'Roll No', 'Student Name', 'Section', ...head], ...rows]), wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, 'Marks'); return { name: 'QAM-I D,E.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: X.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer };
};
const roster = (marks: (i: number) => (string | number | null)[] = () => []) => names.map((n, i) => [i + 1, roll(i), n, i < 4 ? 'D' : 'E', ...marks(i)]);
async function signIn(page: Page, email: string) { await page.goto('/login'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill('a long password'); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible(); }
let course = '';
// The guide plays by itself on a first visit. One test looks at it, and the others keep it out of the way.
test.beforeEach(async ({ page }, info) => { if (!info.title.includes('guide')) await page.addInitScript(() => localStorage.setItem('guide:off', '1')); });

// Each part starts from what the one before it left behind.
test.describe.configure({ mode: 'serial' });

test('the administrator sets the platform up and adds a professor', async ({ page }) => {
  await page.goto('/'); await expect(page).toHaveURL(/start/); await shot(page, '01-start');
  await page.getByLabel('Setup code').fill('wrong code'); await page.getByLabel('Your name').fill('Admin'); await page.getByLabel('Your email').fill('admin@platform.test'); await page.getByLabel('Choose a password').fill('a long password');
  await page.getByRole('button', { name: 'Create the account' }).click(); await expect(page.getByText('not right')).toBeVisible();
  await page.getByLabel('Setup code').fill('setup-code-for-tests'); await page.getByRole('button', { name: 'Create the account' }).click();
  await page.getByRole('button', { name: 'Add professor' }).click(); await page.getByLabel('Name').fill('Prof. Meera Iyer'); await page.getByLabel('Email').fill('prof@platform.test'); await page.getByRole('dialog').getByRole('button', { name: 'Add professor' }).click();
  const link = await page.getByRole('textbox', { name: 'Sign-in link' }).inputValue(); expect((await box())[0].text).toContain(link); await page.getByRole('button', { name: 'Done' }).click(); await shot(page, '02-people');
  await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page).toHaveURL(/login/); await shot(page, '03-login');
  await page.goto(link); await page.getByLabel('Choose a password').fill('a long password'); await page.getByRole('button', { name: 'Save and open' }).click();
  await expect(page.getByRole('heading', { name: 'Your courses' })).toBeVisible(); await shot(page, '04-first');
  await page.goto(link); await expect(page.getByText('no longer works')).toBeVisible();
});

test('the professor adds a course from the class sheet', async ({ page }) => {
  await signIn(page, 'prof@platform.test'); await page.getByRole('link', { name: 'Add course' }).click(); await shot(page, '05-new');
  await page.locator('input[type=file]').setInputFiles(book(roster(() => [null, null]), ['Quiz 1', 'Total']));
  await expect(page.getByLabel('Course name')).toHaveValue('Quantitative Methods-I'); await expect(page.getByText('Section D, 4 students')).toBeVisible(); await shot(page, '06-new-read');
  await page.waitForTimeout(700); await page.getByRole('button', { name: 'Add course with 8 students' }).click(); await expect(page.getByText('8 students ready for marks')).toBeVisible();
  course = page.url().match(/courses\/([0-9a-f-]+)/)![1];
});

test('an upload stops at every mistake, then saves', async ({ page }) => {
  await signIn(page, 'prof@platform.test'); await page.goto(`/courses/${course}`); await page.getByRole('button', { name: 'Upload spreadsheet' }).click(); await shot(page, '07-upload');
  await page.locator('dialog input[type=file]').setInputFiles(book(roster(i => [i === 0 ? 21 : i === 1 ? null : 10 + i, 30 + i]), ['Quiz 1 (20)', 'Mid Term']));
  const dialog = page.getByRole('dialog'), check = dialog.getByRole('button', { name: 'Check the marks' }); await expect(check).toBeDisabled(); await expect(dialog.getByLabel('Maximum marks for Quiz 1')).toHaveValue('20'); await dialog.getByLabel('Weightage for Quiz 1').fill('10'); await dialog.getByLabel('Maximum marks for Mid Term').fill('40'); await dialog.getByLabel('Weightage for Mid Term').fill('30'); await shot(page, '08-columns');
  await check.click(); await expect(dialog.getByRole('heading', { name: '2 things to settle' })).toBeVisible(); await expect(dialog.getByRole('button', { name: /^Save/ })).toBeDisabled(); await shot(page, '09-settle');
  const open = dialog.locator('.issue.open'); await open.filter({ hasText: 'above the maximum' }).getByLabel('Mark').fill('12'); await open.filter({ hasText: 'above the maximum' }).getByRole('button', { name: 'Use' }).click();
  await open.filter({ hasText: 'no mark in the sheet' }).getByRole('button', { name: 'Absent' }).click(); await dialog.getByRole('button', { name: 'Save 16 marks' }).click();
  await expect(page.getByText('16 marks saved and read back')).toBeVisible(); await expect(page.getByLabel('Quiz 1, ASHA RAO')).toHaveValue('12'); await expect(page.getByLabel('Quiz 1, BILAL KHAN')).toHaveValue('AB');
});

test('typing in the grid saves by itself, and refuses what is not a mark', async ({ page }) => {
  await signIn(page, 'prof@platform.test'); await page.goto(`/courses/${course}`);
  const cell = (n: string) => page.getByLabel(`Quiz 1, ${n}`); await cell('CHITRA S').fill('14.5'); await page.keyboard.press('Enter'); await expect(cell('DEV PATEL')).toBeFocused(); await page.keyboard.type('25'); await page.keyboard.press('Enter');
  await expect(page.getByText('25 is above the maximum of 20')).toBeVisible(); await cell('DEV PATEL').fill('13'); await page.keyboard.press('Enter'); await expect(page.getByText('All marks saved')).toBeVisible();
  await page.waitForTimeout(700); await page.reload(); await expect(cell('CHITRA S')).toHaveValue('14.5'); await expect(cell('DEV PATEL')).toHaveValue('13');
  // Until the page can save, it does not take a mark either.
  let open = () => {}; const slow = new Promise<void>(r => { open = r; }); await page.route(/_next\/static\/.*\.js/, async r => { await slow; await r.continue(); }); await page.goto(page.url(), { waitUntil: 'commit' });
  await expect(page.getByText('Opening the sheet')).toBeVisible(); await expect(cell('DEV PATEL')).not.toBeEditable(); open(); await expect(cell('DEV PATEL')).toBeEditable(); await expect(page.getByText('All marks saved')).toBeVisible(); await page.unroute(/_next\/static\/.*\.js/);
  // A block copied from Excel follows its roll numbers, not its order.
  await cell('EKTA MENON').focus(); await page.evaluate(t => { const d = new DataTransfer(); d.setData('text/plain', t); document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, `${roll(6)}\tGEETA NAIR\t9\n${roll(5)}\tFARID ALI\t8\n`);
  await expect(page.getByRole('heading', { name: 'Paste 2 marks?' })).toBeVisible(); await page.getByRole('button', { name: 'Put in these marks' }).click(); await expect(cell('FARID ALI')).toHaveValue('8'); await expect(cell('GEETA NAIR')).toHaveValue('9');
  await page.getByRole('button', { name: 'Undo' }).click(); await expect(cell('GEETA NAIR')).toHaveValue('16'); await expect(page.getByText('All marks saved')).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click().then(() => page.getByRole('button', { name: 'Excel sheet' }).click())]);
  const out = X.utils.sheet_to_json<unknown[]>(X.read(fs.readFileSync(await file.path())).Sheets.Marks, { header: 1 }), line = out.find(r => r[2] === 'CHITRA S')!; expect(line.slice(1, 6)).toEqual([roll(2), 'CHITRA S', 'D', 14.5, 32]);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click().then(() => page.getByRole('button', { name: 'PDF' }).click())]); expect(pdf.suggestedFilename()).toBe('Quantitative Methods-I marks.pdf'); if (process.env.SHOTS) await pdf.saveAs(`${process.env.SHOTS}/marks.pdf`);
});

test('emails go out once, to the right people, and a correction to one', async ({ page }) => {
  await clear(); await signIn(page, 'prof@platform.test'); await page.goto(`/courses/${course}/send`); await page.getByRole('button', { name: /^Quiz 1/ }).click();
  await expect(page.getByRole('heading', { name: '8 students will get an email' })).toBeVisible(); const go = page.getByRole('button', { name: 'Send to 8 students' }); await expect(go).toBeDisabled(); await page.getByLabel('These match my sheet').check(); await shot(page, '10-send');
  await go.click(); await expect(page.getByRole('heading', { name: '8 emails sent' })).toBeVisible(); await shot(page, '11-sent');
  let mails = await box(); expect(mails.map(m => m.to).sort()).toEqual(names.map((_, i) => `pgp9000${i + 1}@students.test`)); expect(mails.find(m => m.to.includes('90003'))!.text).toContain('Your Quiz 1 mark is 14.5 out of 20'); expect(mails.every(m => m.replyTo!.includes('prof@platform.test'))).toBe(true);
  await page.goto(`/courses/${course}`); await page.getByLabel('Quiz 1, CHITRA S').fill('15'); await page.keyboard.press('Enter'); await page.waitForTimeout(800); await clear();
  await page.goto(`/courses/${course}/send`); await page.getByRole('button', { name: /^Quiz 1/ }).click(); await expect(page.getByRole('heading', { name: '1 corrected mark to send' })).toBeVisible(); await page.getByLabel('These match my sheet').check(); await page.getByRole('button', { name: 'Send to 1 student' }).click(); await expect(page.getByRole('heading', { name: '1 email sent' })).toBeVisible();
  mails = await box(); expect(mails).toHaveLength(1); expect(mails[0].text).toContain('An earlier email said 14.5 out of 20');
  await clear(); await page.goto(`/courses/${course}/send?exam=standing`); await page.getByLabel('These match my sheet').check(); await shot(page, '12-standing'); await page.getByRole('button', { name: 'Send to 8 students' }).click(); await expect(page.getByRole('heading', { name: '8 emails sent' })).toBeVisible(); expect((await box())[0].subject).toBe('Quantitative Methods-I: where you stand so far');
});

test('one sheet sets up a whole course, slips and all, and the guide shows the way', async ({ page }) => {
  await signIn(page, 'prof@platform.test'); await page.goto('/courses/new'); const guide = page.getByRole('dialog', { name: 'Guide' }); await expect(guide.getByText('Drop your Excel sheet here.')).toBeVisible(); await page.keyboard.press('Escape'); await expect(guide).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download a sample sheet' }).click()]);
  await page.locator('input[type=file]').setInputFiles({ name: file.suggestedFilename(), mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: fs.readFileSync(await file.path()) });
  await expect(page.getByRole('heading', { name: 'Reading your sheet' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible();
  await expect(page.getByLabel('Maximum marks for Project')).toHaveValue('25'); await expect(page.getByLabel('Weightage for Project')).toHaveValue('25'); await expect(page.getByText('have no marks yet')).toBeVisible();
  await page.getByRole('button', { name: 'Check the marks' }).click(); await expect(page.getByRole('heading', { name: '2 things to settle' })).toBeVisible(); await expect(page.getByRole('button', { name: /^Add course with/ })).toBeDisabled();
  const open = page.locator('.issue.open'); await open.filter({ hasText: 'Is it typed correctly?' }).getByLabel('Mark').fill('11.5'); await open.filter({ hasText: 'Is it typed correctly?' }).getByRole('button', { name: 'Use' }).click(); await open.getByRole('button', { name: 'Absent' }).click();
  await page.getByRole('button', { name: 'Add course with 192 marks' }).click(); await expect(page.getByText('192 marks saved and read back')).toBeVisible();
  await expect(guide.getByText('This is your marksheet')).toBeVisible(); await guide.getByRole('button', { name: 'Next', exact: true }).click(); await expect(guide.getByText('New marks?')).toBeVisible(); await guide.getByRole('button', { name: 'Skip' }).click(); await expect(guide).toHaveCount(0);
  await page.reload(); await expect(page.getByText('All marks saved')).toBeVisible(); await page.waitForTimeout(1300); await expect(guide).toHaveCount(0); await page.getByRole('button', { name: 'Guide' }).click(); await expect(guide.getByText('This is your marksheet')).toBeVisible(); await page.keyboard.press('Escape'); await expect(guide).toHaveCount(0);
});

test('nobody gets into a course that is not theirs', async ({ page, request }) => {
  await page.goto(`/courses/${course}`); await expect(page).toHaveURL(/login/); await signIn(page, 'admin@platform.test'); await expect(page.getByRole('heading', { name: 'People' })).toBeVisible(); await page.goto(`/courses/${course}`); await expect(page.getByText('Nothing here')).toBeVisible();
  expect((await request.get('/api/nightly')).status()).toBe(401); expect((await request.post(`/api/send/${course}`)).status()).toBe(401);
  await clear(); const night = await request.get('/api/nightly', { headers: { authorization: 'Bearer cron-secret-for-tests' } }); expect(night.status()).toBe(200); expect((await box())[0].files[0].name).toMatch(/\.backup$/);
});

test('the sample course shows statistics, practises emails, and closes into the archive', async ({ page }) => {
  await signIn(page, 'prof@platform.test'); await clear();
  // The sample is offered on an empty home page only, so this second professor has one.
  await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page).toHaveURL(/login/); await signIn(page, 'admin@platform.test'); await page.getByRole('button', { name: 'Add professor' }).click(); await page.getByLabel('Name').fill('Prof. Two'); await page.getByLabel('Email').fill('two@platform.test'); await page.getByRole('dialog').getByRole('button', { name: 'Add professor' }).click(); const link = await page.getByRole('textbox', { name: 'Sign-in link' }).inputValue();
  await page.goto(link); await page.getByLabel('Choose a password').fill('a long password'); await page.getByRole('button', { name: 'Save and open' }).click(); await page.getByRole('button', { name: 'Open a sample course' }).click();
  await expect(page.getByLabel(/^Quiz 1, /)).toHaveCount(128); await shot(page, '14-grid'); await page.goto('/'); await shot(page, '15-home'); await page.getByRole('link', { name: 'Sample: Marketing Management' }).click();
  await page.getByRole('link', { name: 'Statistics' }).click(); await expect(page.getByText('Sections side by side')).toBeVisible(); await shot(page, '16-stats'); await page.getByRole('button', { name: 'Total so far' }).click(); await shot(page, '17-stats-cum');
  for (const type of ['PNG', 'JPEG']) { await page.getByRole('button', { name: 'Save' }).first().click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `${type} picture` }).click()]); if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/chart-${file.suggestedFilename()}`); }
  await clear(); await page.getByRole('link', { name: 'Send out emails' }).click(); await page.getByLabel('These match my sheet').check(); await shot(page, '18-practice'); await page.getByRole('button', { name: 'Send the practice emails to me' }).click(); await expect(page.getByRole('heading', { name: /emails sent to you/ })).toBeVisible();
  expect(new Set((await box()).map(m => m.to))).toEqual(new Set(['two@platform.test']));
  await page.getByRole('link', { name: 'Settings' }).click(); await page.getByRole('button', { name: 'Close the course' }).click(); await expect(page.getByText('This course is closed. Everything')).toBeVisible(); await page.getByRole('link', { name: 'Archive' }).click(); await expect(page.getByRole('link', { name: 'Sample: Marketing Management' })).toBeVisible(); await shot(page, '19-archive');
});

test('someone new gets a login on the sign-in page, and the administrator hears of it', async ({ page }) => {
  await clear(); await page.goto('/login'); await page.getByRole('button', { name: 'Get your login' }).click(); const dialog = page.getByRole('dialog'), email = 'anita.rao@campus.test'; await expect(dialog.getByLabel('Your email ID')).toBeFocused(); await shot(page, '20-get-login');
  await dialog.getByLabel('Your email ID').fill(email); await dialog.getByRole('button', { name: 'Email me my login' }).click(); await expect(dialog.getByRole('heading', { name: 'Check your inbox' })).toBeVisible(); await shot(page, '21-check-inbox');
  await expect.poll(async () => (await box()).length).toBe(2); const mails = await box(), mine = mails.find(m => m.to === email)!, told = mails.find(m => m.to === 'admin@platform.test')!, password = mine.text.match(/Password: (\S+)/)![1];
  expect(told.subject).toBe(`New login: ${email}`); expect(told.text + told.html).not.toContain(password);
  await dialog.getByRole('button', { name: 'Back to sign in' }).click(); await expect(page.getByLabel('Email')).toHaveValue(email); await page.getByLabel('Password').fill(`${password} `); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('heading', { name: 'Your courses' })).toBeVisible();
  await page.goto('/account'); await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Anita Rao'); await page.getByLabel('Name', { exact: true }).fill('Prof. Anita Rao'); await page.getByRole('button', { name: 'Save name' }).click(); await expect(page.getByRole('heading', { name: 'Prof. Anita Rao' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page).toHaveURL(/login/);
  // Asking again changes nothing for an account in use, and nobody can ask without end.
  const ask = async () => { await page.getByRole('button', { name: 'Get your login' }).click(); await dialog.getByLabel('Your email ID').fill(email); await dialog.getByRole('button', { name: 'Email me my login' }).click(); };
  await clear(); for (let i = 0; i < 2; i++) { await ask(); await dialog.getByRole('button', { name: 'Back to sign in' }).click(); } expect((await box()).map(m => m.subject)).toEqual(['You already have a login', 'You already have a login']);
  await ask(); await expect(dialog.getByText('Too many attempts')).toBeVisible(); await dialog.getByRole('button', { name: 'Close' }).click();
  await signIn(page, 'admin@platform.test'); const row = page.getByRole('row').filter({ hasText: email }); await expect(row.getByText('Practice emails only')).toBeVisible(); await shot(page, '22-people'); await row.getByRole('button', { name: 'Allow emails to students' }).click(); await expect(row.getByText('Practice emails only')).toBeHidden();
});

test('a password never ends up in the address bar, even before the page has loaded its code', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage(); await page.goto('/login'); await page.getByLabel('Email').fill('prof@platform.test'); await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible(); expect(page.url()).toMatch(/\/login$/); await page.context().close();
});

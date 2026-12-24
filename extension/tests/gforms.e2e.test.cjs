// End-to-end on a copy of a Google Form's structure (tests/fixtures/gform.html):
// radios and 1-5 scales drawn with divs, tick boxes with an "Other" box, a
// list-box dropdown, date boxes whose own label is "Date", and "Add file"
// opening a file picker in a frame from another origin. Real extension in
// Chrome; the AI is the local fake (tests/fakeAi.cjs). Fictional data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const h = require('./helpers.cjs');
const { startFakeAi } = require('./fakeAi.cjs');

let fixture;
let fake;
let browser;

const SETTINGS = { fillSensitive: true, markFilled: true, relatives: 'no' };
const aiCfg = (over = {}) => ({ provider: 'custom', baseUrl: fake.url, apiKey: 'test-key', model: 'fake-model', minConfidence: 0.75, text: true, ...over });
const barText = (page, sel) => page.locator('jm-bar').evaluate((host, s) => host.shadowRoot.querySelector(s).textContent, sel);
const gstate = (page) => page.evaluate(() => window.gstate);
const checked = (page, box) =>
  page.evaluate((b) => Array.from(document.querySelectorAll(`${b} [aria-checked="true"]`)).map((x) => x.getAttribute('aria-label')), box);
const cityShown = (page) => page.evaluate(() => (document.querySelector('#lb_city .main [aria-selected="true"]') || {}).textContent);
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
};

test.before(async () => {
  fixture = await h.fixtureServer();
  fake = await startFakeAi();
  browser = await h.launchWithExtension();
});

test.after(async () => {
  if (browser) {
    await browser.context.close();
    fs.rmSync(browser.userDataDir, { recursive: true, force: true });
  }
  if (fixture) fixture.server.close();
  if (fake) fake.server.close();
});

test('Google Forms copy: required radios, scales, tick boxes and dates are marked red, answers you give are stored and filled next time', async () => {
  await h.storage.set(browser.sw, { profile: h.TEST_PROFILE, settings: SETTINGS, docs: { resume: h.resumeDoc() }, memory: [], ai: { provider: 'off' } });
  const page = await browser.context.newPage();
  await page.goto(fixture.gformUrl('static', 'upload'));
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.ok, true);

  // red: questions the profile cannot answer, whatever they are drawn with
  for (const box of ['#q_mumbai', '#q_degree', '#q_laptop', '#q_excel', '#q_sql', '#q_exp']) {
    assert.equal(await h.markOf(page, `${box} [role=radio], ${box} [role=checkbox]`), 'req', `${box} is required and empty`);
  }
  assert.equal(await h.markOf(page, '#q_shift input[value="Day"]'), 'req', 'real radios hidden inside their labels are a required question too');
  // a required question the extension cannot read is still outlined red, and counted
  assert.equal(await page.getAttribute('#q_unknown', 'data-jm-mark'), 'req');
  assert.equal(r.totals.unread, 1);
  assert.match(await barText(page, '[data-m]'), /1 of them is a question the extension could not read/);
  await page.click('#q_unknown .slots span:nth-child(2)');
  assert.equal(await page.getAttribute('#q_unknown', 'data-jm-mark'), 'user', 'touching it turns it blue');
  // the upload question: the resume went in, so it is not outlined
  assert.equal(await page.getAttribute('#q_cv', 'data-jm-mark'), null);
  assert.equal(await h.markOf(page, '#d_int'), 'req', 'a date labelled only "Date" still belongs to its required question');
  assert.equal(await page.getAttribute('#q_other', 'data-jm-mark'), null, 'the Other box is not a question of its own');
  // filled from the profile
  assert.equal(await page.inputValue('#d_start'), '2027-01-15', '"Earliest available start date" is the joining date in the profile');
  assert.equal(await h.markOf(page, '#d_start'), 'bot');
  assert.equal(await cityShown(page), 'Vellore', 'the list-box dropdown is filled with the city');
  assert.equal(await h.markOf(page, '#lb_city'), 'bot');
  assert.equal(await page.inputValue('#q_name'), 'Asha Verma');
  // the resume went in through the picker frame
  assert.equal(r.resume, 'attached');
  assert.equal((await gstate(page)).file, 'Asha_Verma_Resume.pdf');
  assert.ok(r.totals.required >= 6, `required: ${r.totals.required}`);

  // you answer them on the page, then store
  await page.click('#q_mumbai [aria-label="No"]');
  await page.click('#q_degree [aria-label="Yes, pre-final year"]');
  await page.click('#q_laptop [aria-label="No"] .zc');
  await page.click('#q_shift label:has-text("Night")');
  await page.click('#q_excel [aria-label="4"]');
  await page.click('#q_sql [aria-label="2"]');
  await page.click('#q_exp [aria-label="Metadata documentation"]');
  await page.click('#q_exp [aria-label="Cloud-based data platforms"]');
  await page.fill('#d_int', '2027-02-01');
  await until(async () => (await h.markOf(page, '#q_excel [role=radio]')) === 'user');
  const stored = await h.storeOn(browser.sw, page);
  assert.ok(stored.added >= 6, `added ${stored.added}`);
  const { memory } = await h.storage.get(browser.sw, 'memory');
  const val = (label) => (memory.find((m) => m.label === label) || {}).value;
  assert.equal(val('Are you willing to work from Mumbai, India for 3-4 months?'), 'No');
  assert.equal(val('Are you currently enrolled in a full-time degree programme?'), 'Yes, pre-final year');
  assert.equal(val('Do you have your own laptop?'), 'No');
  assert.equal(val('Preferred work shift'), 'Night');
  assert.equal(val('Rate your proficiency in MS Excel'), '4');
  assert.equal(val('Do you have experience working with any of the following? (Select all that apply)'), 'Metadata documentation, Cloud-based data platforms');
  assert.equal(val('Preferred interview date'), '2027-02-01', 'stored under the question, not under "Date"');
  assert.ok(!memory.some((m) => /^other/i.test(m.label)), 'the Other box is not stored');
  assert.equal((await gstate(page)).submitted, false);
  await page.close();

  // next time the same form fills from memory
  const again = await browser.context.newPage();
  await again.goto(fixture.gformUrl('static', 'upload'));
  const r2 = await h.startOn(browser.sw, again);
  assert.ok(r2.totals.fromMemory >= 6, `from memory: ${r2.totals.fromMemory}`);
  assert.deepEqual(await checked(again, '#q_mumbai'), ['No']);
  assert.deepEqual(await checked(again, '#q_degree'), ['Yes, pre-final year']);
  assert.deepEqual(await checked(again, '#q_laptop'), ['No']);
  assert.equal(await again.evaluate(() => document.querySelector('#q_shift input:checked').value), 'Night');
  assert.deepEqual(await checked(again, '#q_excel'), ['4']);
  assert.deepEqual(await checked(again, '#q_sql'), ['2']);
  assert.deepEqual(await checked(again, '#q_exp'), ['Metadata documentation', 'Cloud-based data platforms']);
  assert.equal(await again.inputValue('#d_int'), '2027-02-01');
  assert.equal(await h.markOf(again, '#q_exp [role=checkbox]'), 'bot');
  assert.equal(r2.totals.required, 1, 'only the question the extension cannot read is left');
  assert.equal((await gstate(again)).submitted, false, 'never submits');
  await again.close();
});

test('Google Forms copy with AI: radios, scales, tick boxes chosen by AI, best guesses filled and marked, resume through a picker that makes its file box on Browse', async () => {
  fake.requests.length = 0;
  await h.storage.set(browser.sw, {
    profile: h.TEST_PROFILE,
    settings: SETTINGS,
    docs: { resume: h.resumeDoc() },
    resumeText: { name: 'Asha_Verma_Resume.pdf', text: h.RESUME_TEXT },
    memory: [],
    ai: aiCfg(),
  });
  const page = await browser.context.newPage();
  await page.goto(fixture.gformUrl('dynamic', 'recent'));
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.ok, true);
  assert.equal(r.aiError, null);

  assert.deepEqual(await checked(page, '#q_mumbai'), ['Yes'], 'profile says willing to relocate');
  assert.deepEqual(await checked(page, '#q_degree'), ['Yes, pre-final year']);
  assert.deepEqual(await checked(page, '#q_excel'), ['3'], 'a best guess (55%) is filled');
  assert.deepEqual(await checked(page, '#q_sql'), [], 'no basis: left empty');
  assert.deepEqual(await checked(page, '#q_exp'), ['CSV/Excel data management', 'Cloud-based data platforms'], '"None of the above" never goes with other choices');
  for (const box of ['#q_mumbai', '#q_degree', '#q_excel', '#q_exp']) assert.equal(await h.markOf(page, `${box} [role=radio], ${box} [role=checkbox]`), 'ai', `${box} chosen by AI`);
  assert.equal(await h.markOf(page, '#q_sql [role=radio]'), 'req');
  assert.equal(r.aiGuessed, 2, 'the Excel rating (55%) and the tick boxes (70%) are below the 75% bar');
  assert.match(await barText(page, '[data-m]'), /2 of them best guesses/);

  // what was asked: the questions by their titles, with their options
  const req = fake.requests.filter((x) => x.user.questions).pop();
  const q = (t) => req.user.questions.find((x) => x.question === t);
  assert.deepEqual(q('Rate your proficiency in MS Excel').options.map((o) => o.label), ['1', '2', '3', '4', '5']);
  assert.equal(q('Do you have experience working with any of the following? (Select all that apply)').type, 'multi');
  assert.ok(q('Preferred interview date'), 'the date is asked by its question, not as "Date"');
  assert.ok(!req.user.questions.some((x) => /^other/i.test(x.question)), 'the Other box is not asked');

  // the reason shown for a best guess
  let msg = '';
  for (let i = 0; i < 12 && !/MS Excel/.test(msg); i += 1) {
    await page.locator('jm-bar').locator('button[data-a="next"]').click();
    msg = await barText(page, '[data-m]');
  }
  assert.match(msg, /AI’s best guess: “3” \(55% sure/);

  // the picker opened on another tab and makes its file box only on Browse
  assert.equal(r.resume, 'attached');
  assert.equal((await gstate(page)).file, 'Asha_Verma_Resume.pdf');
  assert.equal((await gstate(page)).submitted, false);
  await page.close();
});

test('Google Forms copy: a picker whose file box is in a frame inside its frame still gets the resume', async () => {
  await h.storage.set(browser.sw, { profile: h.TEST_PROFILE, settings: SETTINGS, docs: { resume: h.resumeDoc() }, memory: [], ai: { provider: 'off' } });
  const page = await browser.context.newPage();
  await page.goto(fixture.gformUrl('nested', 'upload'));
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.resume, 'attached');
  assert.equal((await gstate(page)).file, 'Asha_Verma_Resume.pdf');
  await page.close();
});

test('Google Forms copy: a picker that only takes dropped files gets the resume dropped in', async () => {
  await h.storage.set(browser.sw, { profile: h.TEST_PROFILE, settings: SETTINGS, docs: { resume: h.resumeDoc() }, memory: [], ai: { provider: 'off' } });
  const page = await browser.context.newPage();
  await page.goto(fixture.gformUrl('drop', 'upload'));
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.resume, 'attached');
  assert.equal((await gstate(page)).file, 'Asha_Verma_Resume.pdf');
  assert.equal((await gstate(page)).pickerOpened, 1, 'Add file pressed once');
  await page.close();
});

test('Google Forms copy: a resume called "Resume.pdf" (a word the question also uses) goes in through a pop-up that draws late and needs its Upload button', async () => {
  const doc = { ...h.resumeDoc(), name: 'Resume.pdf' };
  await h.storage.set(browser.sw, { profile: h.TEST_PROFILE, settings: SETTINGS, docs: { resume: doc }, memory: [], ai: { provider: 'off' } });
  const page = await browser.context.newPage();
  await page.goto(fixture.gformUrl('inpage'));
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.resume, 'attached', 'the question text "CV/Resume" is not taken for the file');
  assert.equal((await gstate(page)).file, 'Resume.pdf');
  assert.equal(await page.locator('.inpage').count(), 0, 'its Upload button was pressed and the pop-up closed');
  await page.close();
});

test('Copy page details: the questions, options, structure and the resume steps, without the values typed in', async () => {
  await h.storage.set(browser.sw, { profile: h.TEST_PROFILE, settings: SETTINGS, docs: { resume: h.resumeDoc() }, memory: [], ai: { provider: 'off' } });
  const page = await browser.context.newPage();
  await page.goto(fixture.gformUrl('static', 'upload'));
  await h.startOn(browser.sw, page);
  await page.fill('#q_li', 'https://example.com/a-value-typed-in');
  const id = await h.tabId(browser.sw, page.url());
  const d = await browser.sw.evaluate((i) => globalThis.JM.details(i), id);
  assert.equal(d.ok, true);
  assert.match(d.text, /Fields found: 1[0-9]/);
  assert.match(d.text, /"Are you willing to work from Mumbai, India for 3-4 months\?.*" radio\/checked required=true mark=req/);
  assert.match(d.text, /Resume: attached \(file picker\)/);
  assert.match(d.text, /in the frame: gave the resume to its file box/);
  assert.match(d.text, /div\.r role="radio" aria-label="Yes" aria-checked="false" data-value="Yes"/);
  assert.match(d.text, /\^ inside: /);
  assert.ok(!d.text.includes('a-value-typed-in'), 'typed values are not included');
  assert.ok(!d.text.includes('asha.verma@example.com'), 'filled values are not included');
  assert.ok(!/test-key|apiKey/.test(d.text));
  await page.close();
});

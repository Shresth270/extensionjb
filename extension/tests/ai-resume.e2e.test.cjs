// End-to-end: reading the resume, the AI step and resume uploads, with the
// real extension in Chrome. The AI is a local fake that speaks the
// OpenAI-compatible API (tests/fakeAi.cjs), so the answers are exact and no
// key or network is needed. Fictional data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const h = require('./helpers.cjs');
const { startFakeAi } = require('./fakeAi.cjs');

let fixture;
let fake;
let browser;

const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
};
const appState = (page) => page.textContent('#app-state').then(JSON.parse);
const aiCfg = (over = {}) => ({ provider: 'custom', baseUrl: fake.url, apiKey: 'test-key', model: 'fake-model', minConfidence: 0.75, text: true, ...over });
const barText = (page, sel) => page.locator('jm-bar').evaluate((host, s) => host.shadowRoot.querySelector(s).textContent, sel);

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

test('a PDF resume is read on the profile page and fills the empty profile fields (AI)', async () => {
  await h.storage.set(browser.sw, { profile: { personal: { firstName: 'Riya' } }, ai: aiCfg(), docs: {}, memory: [] });
  await browser.sw.evaluate(() => chrome.storage.local.remove('resumeText'));
  const pdf = await h.makeResumePdf(browser.context);
  const page = await browser.context.newPage();
  await page.goto(`chrome-extension://${browser.extensionId}/options/options.html`);
  await page.setInputFiles('[data-doc="resume"] input[type=file]', { name: 'Riya_Kapoor_Resume.pdf', mimeType: 'application/pdf', buffer: pdf });

  const stored = await until(async () => {
    const s = await h.storage.get(browser.sw, ['resumeText', 'profile']);
    return s.profile && s.profile.education && s.profile.education.college ? s : null;
  }, 20000);
  assert.ok(stored, 'profile filled from the resume');
  assert.match(stored.resumeText.text, /Example Institute of Technology/);
  assert.match(stored.resumeText.text, /React \(2 years\)/);
  const p = stored.profile;
  assert.equal(p.personal.firstName, 'Riya', 'what you typed is kept');
  assert.equal(p.personal.lastName, 'Kapoor');
  assert.equal(p.contact.email, 'riya.kapoor@example.com');
  assert.equal(p.education.cgpa, '8.9');
  assert.equal(p.education.graduationDate, '2027-05');
  assert.deepEqual(p.skills, ['React', 'Node.js', 'MongoDB']);
  assert.equal(p.employmentHistory[0].company, 'Sample Labs');
  assert.match(await page.textContent('#resumeMsg'), /Filled \d+ fields? from your resume/);
  assert.equal(await page.$eval('[data-k="education.college"]', (e) => e.classList.contains('from-resume')), true);
  assert.equal(await page.$eval('[data-k="personal.firstName"]', (e) => e.classList.contains('from-resume')), false);
  const req = fake.requests.find((r) => !r.user.questions);
  assert.match(req.user.resume, /B\.Tech in Information Technology/);
  await page.close();
});

test('a .docx resume is read, and without AI the unmistakable details are filled', async () => {
  await h.storage.set(browser.sw, { profile: {}, ai: { provider: 'off' }, docs: {} });
  await browser.sw.evaluate(() => chrome.storage.local.remove('resumeText'));
  const page = await browser.context.newPage();
  await page.goto(`chrome-extension://${browser.extensionId}/options/options.html`);
  await page.setInputFiles('[data-doc="resume"] input[type=file]', { name: 'Riya_Kapoor_Resume.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: h.makeDocx() });
  const s = await until(async () => {
    const x = await h.storage.get(browser.sw, ['resumeText', 'profile']);
    return x.profile && x.profile.contact && x.profile.contact.email ? x : null;
  }, 15000);
  assert.ok(s);
  assert.match(s.resumeText.text, /Sample Labs/);
  assert.equal(s.profile.contact.email, 'riya.kapoor@example.com');
  assert.equal(s.profile.contact.phone, '9000000002');
  assert.equal(s.profile.contact.phoneCountryCode, '+91');
  assert.equal(s.profile.contact.githubUrl, 'https://github.com/riya-kapoor-example');
  assert.equal(s.profile.personal.firstName, 'Riya');
  assert.equal(s.profile.personal.lastName, 'Kapoor');
  assert.equal(s.profile.education.cgpa, '8.9');
  assert.match(await page.textContent('#resumeMsg'), /Turn on AI/);
  await page.close();
});

test('AI settings: checking the key lists the models', async () => {
  await h.storage.set(browser.sw, { ai: aiCfg() });
  const page = await browser.context.newPage();
  await page.goto(`chrome-extension://${browser.extensionId}/options/options.html#ai`);
  await page.click('#aiTest');
  await page.waitForFunction(() => /The key works/.test(document.querySelector('#aiMsg').textContent));
  assert.equal(await page.$$eval('#aiModels option', (o) => o.map((x) => x.value).join(',')), 'fake-model,fake-model-large');
  await page.fill('#aiKey', 'wrong-key');
  await page.click('#aiTest');
  await page.waitForFunction(() => /refused the API key/.test(document.querySelector('#aiMsg').textContent));
  await page.close();
});

test('AI picks dropdown, radio and short answers from the resume; with best guesses off, unsure ones stay empty', async () => {
  fake.requests.length = 0;
  await h.storage.set(browser.sw, {
    // no degree in the profile: the qualification dropdown is the AI's to answer from the resume
    profile: { ...h.TEST_PROFILE, education: { ...h.TEST_PROFILE.education, degree: '' } },
    settings: { fillSensitive: true, markFilled: true, relatives: 'no' },
    docs: { resume: h.resumeDoc() },
    resumeText: { name: 'Asha_Verma_Resume.pdf', text: h.RESUME_TEXT },
    ai: aiCfg({ guesses: false }),
    memory: [
      { id: 'm-other', kind: 'FIELD', label: 'Why do you want to join OtherCorp?', labelKey: 'join othercorp want why', tokens: ['want', 'join', 'othercorp'], value: 'SECRET-OTHER-ANSWER', controlType: 'textarea', companyScope: 'othercorp', timesUsed: 0 },
    ],
  });
  const page = await browser.context.newPage();
  await page.goto(`${fixture.url}/lab`);
  await page.waitForSelector('#gender');
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.ok, true);
  assert.equal(r.aiError, null);
  assert.ok(r.aiAsked >= 6, `asked ${r.aiAsked}`);

  const s = await appState(page);
  assert.equal(s.gender, 'f', 'the profile still settles exact matches');
  assert.equal(s.qualification, 'Bachelor of Technology', 'dropdown chosen by AI: "B.Tech" means this option');
  assert.equal(s.backlogs, 'No', 'Yes / No buttons chosen by AI from the resume');
  assert.equal(s.reactYears, '2', 'number from the resume');
  assert.equal(s.internStart, '15/05/2025', 'date from the resume, in the form’s format');
  assert.equal(s.heard, '', 'not in the facts: left empty');
  assert.equal(s.shifts, '', 'not in the facts: left empty');
  assert.equal(s.prefCity, '', 'AI only 55% sure: left empty');
  assert.equal(s.submitted, false);
  assert.equal(await h.markOf(page, '#qual'), 'ai');
  assert.equal(await h.markOf(page, '#backlogs-field button'), 'ai');
  assert.equal(await h.markOf(page, '#react-years'), 'ai');
  assert.equal(await h.markOf(page, '#pref-input'), 'req');
  assert.equal(await h.markOf(page, '#shifts-field [role=radio]'), 'req');
  assert.ok(Number(await barText(page, '[data-c="ai"]')) >= 4);

  // the reason for an unsure one shows the AI's best guess
  let msg = '';
  for (let i = 0; i < 12 && !/Preferred work location/.test(msg); i += 1) {
    await page.locator('jm-bar').locator('button[data-a="next"]').click();
    msg = await barText(page, '[data-m]');
  }
  assert.match(msg, /not sure enough \(55%\).*“Pune”/);

  // what was sent to the AI
  const req = fake.requests.filter((x) => x.user.questions).pop();
  const asked = req.user.questions.map((q) => q.question);
  assert.ok(asked.includes('Highest qualification'));
  assert.ok(!asked.includes('Gender'), 'questions the profile settled are not sent');
  assert.equal(req.user.questions.find((q) => q.question === 'Highest qualification').options.map((o) => o.label).join('|'), 'Bachelor of Technology|Master of Technology|Diploma');
  assert.match(req.user.resume, /No active backlogs/);
  assert.equal(req.user.profile.personal.firstName, 'Asha');
  assert.equal(JSON.stringify(req.user).includes('SECRET-OTHER-ANSWER'), false, 'answers kept for another company are not sent');
  assert.match(req.system, /never raise a confidence/);

  // you correct an AI answer and store it: the correction is remembered
  await page.click('#qual');
  await page.click('#qual-popup-list [role=option]:has-text("Diploma")');
  await until(async () => (await h.markOf(page, '#qual')) === 'user');
  const stored = await h.storeOn(browser.sw, page);
  assert.ok(stored.added >= 1);
  const { memory } = await h.storage.get(browser.sw, 'memory');
  assert.equal(memory.find((m) => m.label === 'Highest qualification').value, 'Diploma');
  await page.close();
});

test('a wrong AI key: the provider’s message is shown and the questions stay marked', async () => {
  await h.storage.set(browser.sw, { ai: aiCfg({ apiKey: 'wrong-key' }), memory: [] });
  const page = await browser.context.newPage();
  await page.goto(`${fixture.url}/lab`);
  await page.waitForSelector('#gender');
  const r = await h.startOn(browser.sw, page);
  assert.match(r.aiError, /refused the API key/);
  assert.equal(await h.markOf(page, '#qual'), 'req');
  assert.match(await barText(page, '[data-m]'), /AI: .*refused the API key/);
  await page.close();
});

for (const [kind, shown] of [
  ['dynamic', /Uploaded: Asha_Verma_Resume\.pdf/],
  ['modal', /Attached: Asha_Verma_Resume\.pdf/],
  ['drop', /Received Asha_Verma_Resume\.pdf/],
  ['shadow', /Got Asha_Verma_Resume\.pdf/],
]) {
  test(`resume upload: ${kind}`, async () => {
    await h.storage.set(browser.sw, { ai: { provider: 'off' }, docs: { resume: h.resumeDoc() }, profile: h.TEST_PROFILE, memory: [] });
    const page = await browser.context.newPage();
    await page.goto(`${fixture.url}/upload/${kind}`);
    const r = await h.startOn(browser.sw, page);
    assert.equal(r.resume, 'attached', JSON.stringify(r));
    assert.match(await page.textContent('body'), shown);
    assert.match(await barText(page, '[data-resume]'), /Resume attached/);
    if (kind === 'modal') {
      assert.equal(await page.inputValue('#fn'), 'Asha');
      assert.notEqual(await page.title(), 'SUBMITTED', 'never sends the application');
    }
    await page.close();
  });
}

test('resume upload: a box that does not take the file type is reported', async () => {
  const page = await browser.context.newPage();
  await page.goto(`${fixture.url}/upload/wrongtype`);
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.resume, 'wrong-type');
  assert.equal(await page.$eval('#rf', (e) => e.files.length), 0);
  await page.close();
});

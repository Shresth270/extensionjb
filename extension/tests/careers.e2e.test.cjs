// End-to-end on a careers application page built like big-company forms
// (tests/fixtures/careers.html): "Upload résumé ▾" opening a menu of sources,
// Material-style selects whose floating label sits inside the box, separate
// Country / City / State for education and for work, and a skills box that
// collects chips. Real extension in Chrome; fictional data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const h = require('./helpers.cjs');
const e = require('../build/engine.cjs');

let fixture;
let browser;
const SETTINGS = { fillSensitive: true, markFilled: true, relatives: 'no' };
const cstate = (page) => page.evaluate(() => window.cstate);
const values = (page, ids) => page.evaluate((list) => Object.fromEntries(list.map((id) => [id, document.getElementById(id).value])), ids);

test.before(async () => {
  fixture = await h.fixtureServer();
  browser = await h.launchWithExtension();
});

test.after(async () => {
  if (browser) {
    await browser.context.close();
    fs.rmSync(browser.userDataDir, { recursive: true, force: true });
  }
  if (fixture) fixture.server.close();
});

test('careers page: résumé through its upload menu, degree level, separate education / work / home places, skills as chips', async () => {
  const profile = JSON.parse(JSON.stringify(h.TEST_PROFILE));
  profile.education = { ...profile.education, city: 'Singapore', state: 'Central', country: 'Singapore' }; // studied abroad
  const doc = { ...h.resumeDoc(), name: 'Résumé_Asha.pdf' };
  await h.storage.set(browser.sw, { profile, settings: SETTINGS, docs: { resume: doc }, memory: [], ai: { provider: 'off' } });
  const page = await browser.context.newPage();
  await page.goto(`${fixture.url}/careers`);
  const r = await h.startOn(browser.sw, page);
  assert.equal(r.ok, true);

  // the résumé: "Upload résumé ▾" (accents and all) opens a menu; the computer is chosen, never the drive
  assert.equal(r.resume, 'attached');
  const s = await cstate(page);
  assert.equal(s.file, 'Résumé_Asha.pdf');
  assert.equal(s.drive, undefined, 'the cloud drive entry is never chosen');

  // "B.Tech" picks the degree level; the floating label inside the box is not taken for a value
  assert.equal(s.deg, "Bachelor's degree");
  assert.equal(await h.markOf(page, '#deg'), 'bot');

  // where you studied, where you worked, where you live: each from its own part of the profile
  assert.equal(s.edu_country, 'Singapore');
  assert.equal(s.work_country, 'India');
  const v = await values(page, ['homecity', 'edu_city', 'edu_state', 'work_city', 'work_state', 'title', 'employer']);
  assert.deepEqual(v, { homecity: 'Vellore', edu_city: 'Singapore', edu_state: 'Central', work_city: 'Gurugram', work_state: 'Haryana', title: 'Senior Software Engineer', employer: 'Example Tech Pvt Ltd' });

  // skills: each one picked from the suggestions as a chip; the chips already there stay, none twice
  const chips = await page.evaluate(() => window.skillsNow());
  assert.deepEqual(chips, ['Excel', 'SQL', 'Node.js', 'Express.js', 'MongoDB', 'React']);
  assert.equal(r.totals.required, 0);
  assert.equal(s.submitted, false, 'never submits');
  await page.close();
});

test('careers page: a degree your profile words differently comes from the answer you stored', async () => {
  const profile = JSON.parse(JSON.stringify(h.TEST_PROFILE));
  profile.education = { ...profile.education, degree: 'Integrated programme' };
  const memory = [e.memoryStore.makeEntry({ label: 'Degree', profileKey: 'degree', controlType: 'combobox', value: "Master's degree", companyName: null, host: 'example.com' })];
  await h.storage.set(browser.sw, { profile, settings: SETTINGS, docs: {}, memory, ai: { provider: 'off' } });
  const page = await browser.context.newPage();
  await page.goto(`${fixture.url}/careers`);
  const r = await h.startOn(browser.sw, page);
  assert.equal((await cstate(page)).deg, "Master's degree");
  assert.ok(r.totals.fromMemory >= 1);
  await page.close();
});

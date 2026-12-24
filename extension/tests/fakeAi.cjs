// A stand-in AI for the tests: an OpenAI-compatible server on localhost whose
// answers are fixed rules over the facts it is sent (so the tests are exact
// and need no key or network). It also keeps every request so the tests can
// check what the extension sends.
const http = require('http');

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function decide(payload) {
  const resume = norm(payload.resume);
  const earlier = payload.earlierAnswers || [];
  const answers = [];
  for (const q of payload.questions || []) {
    const text = norm(q.question);
    const opts = (q.options || []).map((o) => ({ n: o.n, label: norm(o.label) }));
    const pick = (re) => opts.find((o) => re.test(o.label));
    const prior = earlier.find((e) => norm(e.question) === text);
    let a = { id: q.id, choice: null, confidence: 0.1, basis: 'not in the facts' };
    if (prior && opts.length) {
      const o = opts.find((x) => x.label === norm(prior.answer));
      if (o) a = { id: q.id, choice: o.n, confidence: 0.92, basis: 'earlier answer' };
    } else if (/qualification/.test(text) && resume.includes('b tech')) {
      const o = pick(/bachelor/);
      if (o) a = { id: q.id, choice: o.n, confidence: 0.93, basis: 'resume: B.Tech' };
    } else if (/backlog/.test(text) && resume.includes('no active backlogs')) {
      const o = pick(/^no$/);
      if (o) a = { id: q.id, choice: o.n, confidence: 0.9, basis: 'resume: no active backlogs' };
    } else if (/preferred work location/.test(text)) {
      const o = pick(/pune/);
      if (o) a = { id: q.id, choice: o.n, confidence: 0.55, basis: 'resume mentions Pune' };
      if (!opts.length) a = { id: q.id, text: 'Pune', confidence: 0.55, basis: 'resume mentions Pune' };
    } else if (/years of experience with react/.test(text) && resume.includes('react 2 years')) {
      a = { id: q.id, text: '2', confidence: 0.86, basis: 'resume: React (2 years)' };
    } else if (/internship start/.test(text) && resume.includes('may 2025')) {
      a = { id: q.id, text: '2025-05-15', confidence: 0.8, basis: 'resume: May 2025' };
    } else if (/willing to work from mumbai/.test(text) && payload.profile && payload.profile.preferences && payload.profile.preferences.willingToRelocate) {
      const o = pick(/^yes$/);
      if (o) a = { id: q.id, choice: o.n, confidence: 0.8, basis: 'profile: willing to relocate' };
    } else if (/enrolled in a full time degree/.test(text)) {
      const o = pick(/pre final/);
      if (o) a = { id: q.id, choice: o.n, confidence: 0.78, basis: 'profile: graduating 2027' };
    } else if (/proficiency in ms excel/.test(text)) {
      // an estimate: below the sure bar, above the guess floor
      const o = pick(/^3$/);
      if (o) a = { id: q.id, choice: o.n, confidence: 0.55, basis: 'resume: Excel listed' };
    } else if (/proficiency in sql/.test(text)) {
      a = { id: q.id, choice: null, confidence: 0.2, basis: 'no SQL on the resume' };
    } else if (/experience working with any of the following/.test(text)) {
      // includes "None of the above" on purpose: the extension must drop it
      const picks = [pick(/^csv excel/), pick(/^cloud based/), pick(/^none of the above$/)].filter(Boolean).map((o) => o.n);
      a = { id: q.id, choices: picks, confidence: 0.7, basis: 'resume skills' };
    } else if (/which city are you based/.test(text)) {
      const o = pick(/vellore/);
      if (o) a = { id: q.id, choice: o.n, confidence: 0.9, basis: 'profile: city' };
    }
    answers.push(a);
  }
  return { answers };
}

const PROFILE = {
  profile: {
    personal: { firstName: 'Riya', lastName: 'Kapoor', fullLegalName: 'Riya Kapoor' },
    contact: { email: 'riya.kapoor@example.com', phoneCountryCode: '+91', phone: '9000000002', githubUrl: 'https://github.com/riya-kapoor-example' },
    education: { college: 'Example Institute of Technology', degree: 'B.Tech', branch: 'Information Technology', cgpa: '8.9', graduationDate: '2027-05' },
    skills: ['React', 'Node.js', 'MongoDB'],
    professional: { employmentStatus: 'Student / fresher', totalExperienceMonths: 0 },
    employmentHistory: [{ company: 'Sample Labs', designation: 'Software Engineering Intern', startDate: '2025-05-15', endDate: '2025-07-31', currentlyWorking: false, city: 'Pune', country: 'India' }],
  },
};

async function startFakeAi({ key = 'test-key' } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const send = (code, obj) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      if (req.headers.authorization !== `Bearer ${key}`) return send(401, { error: { message: 'Incorrect API key provided' } });
      if (req.method === 'GET' && req.url === '/v1/models') return send(200, { data: [{ id: 'fake-model' }, { id: 'fake-model-large' }] });
      if (req.method === 'POST' && req.url === '/v1/chat/completions') {
        const parsed = JSON.parse(body);
        const user = JSON.parse(parsed.messages.find((m) => m.role === 'user').content);
        const system = parsed.messages.find((m) => m.role === 'system').content;
        requests.push({ system, user, model: parsed.model });
        const answer = user.questions ? decide(user) : PROFILE;
        return send(200, { choices: [{ message: { role: 'assistant', content: JSON.stringify(answer) } }] });
      }
      return send(404, { error: { message: 'not found' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/v1`, requests };
}

module.exports = { startFakeAi };

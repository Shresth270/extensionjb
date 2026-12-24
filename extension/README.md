# Job Maxxxing — Chrome extension

Fills job application forms from your resume, your profile and the answers you've stored before. It works in your everyday Chrome, on the page you're looking at, and doesn't need the website, backend or MongoDB.

1. **Upload your resume** on the extension's profile page. It reads the text and fills your empty profile fields from it.
2. **Turn on AI** (optional, but needed for most dropdowns and radio buttons): pick a provider and paste your own API key. Google Gemini has a free tier.
3. On an application form, press **Start automation**:
   - Your profile and stored answers fill everything they settle exactly.
   - Your resume is attached.
   - The dropdowns, radio buttons, 1–5 scales, tick-box lists and short questions still open (required and optional) go to the AI, with your resume, profile and earlier answers. The AI picks the matching option. Sure answers are filled, and so are its best guesses (like a 1–5 skill rating judged from your resume), unless you turn those off. Questions with no basis in your facts stay empty and marked.
4. The page is marked:
   - **green**: filled from your profile or memory
   - **violet**: chosen by AI, so check it
   - **red**: required and empty
   - **yellow**: optional and empty
   - **blue**: filled or changed by you
5. Fill the red and yellow fields, then press **Store new field values to memory**. Next time, the same or a similar question is filled for you. If you corrected an AI answer, the correction is stored.
6. Review the form and press the site's **Submit** button yourself. The extension never submits. It never ticks declarations, consent or terms boxes either.

| Resume and AI | AI answers on a form | A Google Form | Popup |
|---|---|---|---|
| ![](../docs/screenshots/ext-6-resume-and-ai.png) | ![](../docs/screenshots/ext-5-ai-answers.png) | ![](../docs/screenshots/ext-7-google-forms.png) | ![](../docs/screenshots/ext-2-popup.png) |

## Install (Windows, macOS, Linux)

The extension is already built, in `extension/dist`. You don't need Node.js for it.

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension\dist` folder (for example `C:\Users\you\job-maxxxing\extension\dist`).
4. Pin it: click the puzzle icon next to the address bar, then the pin next to **Job Maxxxing**.
5. The profile page opens by itself. Upload your resume first, then set up AI.

**Updating from an older version:** replace the files, then click the reload arrow on the extension's card in `chrome://extensions`. If you had saved a resume before, the profile page opens once to read it.

## Setting up AI

On the profile page, under **2. AI**:

1. Pick a **provider**:
   - **Google Gemini** (has a free tier): get a key at aistudio.google.com/apikey → *Create API key*.
   - **OpenAI**: platform.openai.com/api-keys.
   - **Anthropic Claude**: console.anthropic.com.
   - **OpenAI-compatible**: Groq, OpenRouter, or a local Ollama (`http://localhost:11434/v1`, no key).
2. Paste the key and press **Check the key and list models**. The Model box then lists the models your key can use. Leave it empty for the default.
3. Choose from how sure an AI answer counts as sure. The default is 75%.
4. **Also fill the AI's best guesses** (on by default): answers below that bar, down to 45%, are filled too, for example a 1–5 rating judged from how your resume shows the skill. They're violet like every AI answer, and **Next to check** says "AI's best guess" with how sure it was. Turn it off to leave those questions empty.
5. **Also short text questions** lets the AI fill numbers, dates, names and links from your resume, like "Years of experience with React" or "Internship start date". Long written answers are always left for you.

**How the AI decides**
- It only sees questions the profile and memory couldn't settle exactly. It doesn't see fields that are already filled, fields your profile says don't apply (pilot hours, disability details when you have none), passwords, one-time codes, files, declarations, consent boxes or long text boxes.
- It's told to use only your facts (resume, profile, earlier answers) and reasoning on them, such as "B.Tech in IT" meaning the option "Bachelor's degree", dates giving years of experience, or a skill used in a project meaning "experience with" it. It says how sure it is. When your facts give no basis at all, it answers nothing.
- "Select all that apply": it ticks every option your facts support, and never ticks "None of the above" together with others.
- Identity questions (gender, caste or category, religion, disability, date of birth, marital status, nationality…) are answered only when your profile, an earlier answer or a personal-details line in your resume states them. They're never inferred from your name, college or anything else. With "Fill sensitive details" off, they're left to you.
- Every answer is checked before it's used: the option must exist, a number must be a number, and a date must be a real date in the form's format. **Next to check** shows each AI answer, how sure it was and what it was based on, so you can decide. With best guesses off, answers below your bar stay empty and Next to check shows the guess.

## Resume upload

The resume is attached the way the page expects:
- a file input, including hidden ones inside upload areas and ones inside web components (shadow DOM);
- an **Upload resume** button that only creates its file box when clicked: for a few seconds, the page's request to open the file picker gets your resume instead;
- an **upload pop-up**: its file box is used and its own Upload / Attach / OK button is pressed (never a button that sends the application);
- a **drag-and-drop area**: the file is dropped onto it;
- a **file picker in its own frame**, like the one Google Forms opens from **Add file**: the extension works inside the picker (its file box, its Browse button or its "Drag a file here" area), then presses its Upload button. Google's picker saves the file to your Google Drive, as it does when you upload by hand, and needs you signed in to Google;
- a **picker drawn on the page** that appears a moment after the click: its Browse button, drop area and Upload button are used.

After pressing an upload button, the extension watches for 15 seconds for whatever it opens. A file counts as attached only when its name newly appears on the page, so a question that says "Upload your Resume" isn't mistaken for a file called Resume.pdf.

The bar shows the result:
- **Resume attached**: the page shows the file.
- **check it**: it was handed over, but the page doesn't show it.
- **upload it yourself**: none of the ways worked.
- **file type not accepted**: for example, the box takes .docx only and your resume is a PDF.

## Using it

- **Start automation**: the button in the popup, **Fill again** in the bar on the page, or **Alt+Shift+F**.
- **Store new field values to memory**: the popup, the bar, or **Alt+Shift+S**.
- **Next to check** (in the bar) jumps to each red field, then yellow, then violet, and says why: a new question, missing from your profile, the AI wasn't sure (with its best guess), or a declaration.
- New fields are filled as soon as they appear: a follow-up question revealed by an answer, a collapsed section you open, or a block you add with **Add**. The AI is asked about new questions too.
- Forms inside an iframe (common on career sites) are filled too, and the bar counts their fields.
- Dropdowns of every common kind work:
  - normal lists
  - type-to-search boxes (react-select, used by Greenhouse)
  - list buttons (Workday, Headless UI)
  - MUI and SAP UI5 / SuccessFactors-style lists
  - lists that load after another answer (State after Country)
- Radio buttons work the same way as dropdowns, whether they're normal radios, boxes drawn as radios, or Yes / No button pairs.
- A new page (a full page load) needs **Start automation** again. Single-page forms (Workday-style steps) keep going.

**What gets remembered.** Only values you typed or changed after pressing Start automation, including corrections of AI answers. An answer to a question that names the company ("Why do you want to join IndiGo?") is used only for that company. Passwords, one-time codes, CAPTCHAs, files, declarations and consent boxes are never stored. Edit or delete any stored answer under **Memory** on the profile page.

**Settings** (profile page):
- **Fill sensitive details automatically**: on by default.
- **Outline fields the bot filled**: the thin green line.
- **Relatives working at the company**: "No / NA", or leave those questions for you.
- **Backup**: export and import your profile and memory.

## Privacy

Your profile, resume, stored answers, settings and API key are kept in Chrome's extension storage on your computer.

With AI **off**, nothing is sent anywhere. Your resume is read on the profile page itself.

With AI **on**, two things go to the provider you chose, using your key:
- **On every Start automation:** the form's open questions, your profile, your resume text and your earlier answers. Answers kept for other companies are left out, and so are sensitive details when you've turned their filling off.
- **When the profile is filled from your resume:** the resume text.

Nothing else leaves your computer. The extension reads a page only after you press a button on that tab. Chrome warns at install that it can "read and change data on all websites". It needs that to fill forms and reach your AI provider.

## How answers are matched

- **Degree lists:** "B.Tech" in your profile picks "Bachelor's degree" (or "BS", "Bachelor of Technology") in a list of degree levels; "M.Tech" picks the master's level, never "MBA". A degree no list level covers is taken from the answer you stored, then from the AI.
- **Places by section:** a Country / City / State question under **Education** is answered with your college's place (profile → Education → College city / state / country), one under **Work experience** with that job's place (Employment history), and anywhere else with your home address. "Country / Region" counts as Country.
- **Skills boxes** that collect chips ("What skills do you have?"): each skill from your profile is typed and picked from the box's suggestions, or entered when the box takes free text. Skills already shown as chips are skipped, and a skill the box doesn't offer is left out.
- **Upload menus:** an "Upload résumé ▾" button that opens a menu of sources gets "Upload from computer" (never a cloud drive or a link). Words with accents (résumé) count as the plain words.
- **Material-style dropdowns** whose floating label sits inside the box: the label is read as the question, not as a chosen answer.

## Google Forms

Google Forms draws its choices with boxes instead of real form controls. The extension reads them as questions:
- multiple choice and 1–5 linear scales (filled, or marked red when required and empty);
- checkboxes ("Select all that apply"); the **Other:** box is left to you;
- dropdowns;
- date and time boxes, under the question's title (their own label is just "Date");
- required questions, from the red * after the title;
- file upload, through Google's picker (above).

A required question the extension can't read (a kind of control it doesn't know) is still outlined red, so it's never left unmarked. The bar says how many there are; touching anything in one turns it blue.

## Reporting a problem

On a page where something isn't filled or the resume isn't attached, open the extension and press **Copy page details**. It copies what the extension sees: the questions and options it found, how each was marked, the page's structure (tags, roles, labels, sizes), and every step the resume upload tried. It never includes what's typed in the fields or your AI key. Paste it into your problem report.

## Limits

- Chrome doesn't let extensions run on `chrome://` pages or the Chrome Web Store.
- A scanned resume PDF (a picture of text) can't be read. Export it from Word or Google Docs as a PDF. Old binary `.doc` files can't be read either: save them as `.docx`.
- The AI can still be wrong. That's why its answers are violet and you check them before submitting.
- It doesn't solve CAPTCHAs or fill one-time codes. Do those yourself.
- It doesn't hide that it's filling the form, and it doesn't pretend to be a person (no fake mouse movements or random delays). Sites can still have rules about automated tools; check them.

## For developers

```bash
cd extension
npm install
npm run build      # writes dist/ (and build/engine.cjs for the tests)
npm run watch      # rebuild on change
npm test           # unit tests + the real extension in Chrome
```

The form engine is not copied. `build.mjs` bundles it straight from `../backend/services/browser/*` and `../backend/services/memory/memoryMatch.js`, so the website and the extension read and answer forms the same way. The mapper's dictionary and resolvers are swapped for `src/engine/dictionary.js` and `src/engine/resolvers.js`, which add GitHub, address lines, education, skills and location.

```
extension/
├── src/
│   ├── manifest.json        Manifest V3: activeTab, scripting, storage; popup, options page, shortcuts
│   ├── background.js        Start / Store on a tab, AI requests, the in-page upload helper, memory saves
│   ├── content/index.js     In the page: read fields → rules + memory → resume → AI → marks → collect answers
│   ├── content/dom.js       Filling with native setters + events (React-safe), custom dropdowns and radios
│   ├── content/resumeUpload.js  The four ways of attaching the resume, with checks
│   ├── content/bar.js       The bar on the page (shadow DOM)
│   ├── shared/ai.js         Gemini, OpenAI, Anthropic and OpenAI-compatible clients
│   ├── shared/aiPrompts.js  What the AI is asked, and how its answers are checked
│   ├── shared/resumeText.js Resume text from PDF (pdf.js), .docx, .txt, .rtf
│   ├── shared/armUpload.js  Runs in the page for a few seconds to hand over the resume
│   ├── engine/              Extension additions to the shared engine
│   ├── popup/  options/     Toolbar popup; resume, AI, profile, settings, memory, backup
│   └── icons/
├── tests/                   unit tests, e2e tests, a fake AI server, test pages
├── build.mjs
└── dist/                    Built extension (load this folder)
```

**Last run: 47 tests, 47 passed.** The AI in the tests is a local fake that speaks the OpenAI-compatible API, so its answers are exact and no key is needed. Covered:
- reading a real PDF and a .docx resume into the profile, with AI and without
- the key check
- AI choosing a dropdown, a Yes / No pair, a number and a date from the resume, and leaving unsure ones empty with their best guess
- what is, and is not, sent to the AI
- a wrong key
- a corrected AI answer stored to memory
- resume upload through a dynamic upload button, an upload pop-up, a drag-and-drop area, a shadow-DOM input, and a box with the wrong file type
- a copy of a Google Form's structure: radios with and without a group around them, 1–5 scales, tick boxes with an Other box, a list-box dropdown, dates labelled "Date", required marks, answers stored and filled next time, AI choices and best guesses, radios whose own box has no size, real radios hidden inside their labels, a required question it can't read (outlined red), the resume through a picker frame from another origin (file box, Browse-only, drop-only, and a frame inside the frame) and through a picker drawn late on the page, a resume called Resume.pdf, and Copy page details
- a careers page built like big-company application forms: "Upload résumé ▾" with a menu of sources, Material-style selects with the label inside, education and work Country / City / State kept apart from home, degree levels, a degree from a stored answer, and a skills chips box with suggestions
- everything from before: IndiGo-style form, React form, real-site widgets, custom dropdowns, iframes, memory, sensitive setting, profile page

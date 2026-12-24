# Development progress

All 16 phases were built in a single pass, as requested, rather than one at a time with approval between phases. There was no existing codebase in the request, so the project was built from scratch on the MERN stack (with Playwright for the browser automation).

| # | Phase | Status | Main files |
|---|---|---|---|
| 1 | Inspect project / architecture | Done (new project) | `docs/ARCHITECTURE.md` |
| 2 | Central profile and secure profile APIs | Done | `models/ProfessionalProfile.js`, `services/profile`, `validators/profile.js`, `pages/Profile.jsx` |
| 3 | Resume and document management | Done | `models/Resume.js`, `services/documents`, `services/resume`, Resume Analyzer and Optimizer pages |
| 4 | Application creation and job URLs | Done | `applicationHistoryService.js`, `models/JobOpportunity.js`, `utils/urlGuard.js` |
| 5 | Browser foundation, isolated sessions | Done | `browserManager.js`, `sessionManager.js` |
| 6 | Account detection | Done | `accountDetectionService.js` |
| 7 | Account creation detection and mapping | Done | `accountCreationService.js`, `passwordRules.js` |
| 8 | Account verification, email verification, handoff | Done | `accountVerificationService.js`, `humanHandoffService.js`, `ws/handoffSocket.js` |
| 9 | Universal form detection and mapping | Done | `pageInspector.js`, `formDetector.js`, `fieldDictionary.js`, `fieldMapper.js`, `optionMatcher.js`, `profileResolvers.js`, `adapters/*` |
| 10 | Filling, uploads, repeatable sections | Done | `formFiller.js`, `documentUploader.js`, `expandRepeatableSections` |
| 11 | Missing-field dashboard and manual completion | Done | `formValidator.js`, `applicationActionsService.js`, `FieldsPanel.jsx` |
| 12 | CAPTCHA detection and human-in-the-loop | Done | `challengeDetector.js`, `HandoffViewer.jsx` |
| 13 | Review, consent, final submission | Done | workflow handlers, `ActionPanel.jsx` |
| 14 | Submission verification and history | Done | `submissionService.js`, `ApplicationHistory.jsx` |
| 15 | Gmail confirmation tracking | Done | `services/email/*`, `jobs/index.js`, Settings page |
| 16 | End-to-end testing, security review, docs | Done | `tests/**`, `mock-portal/`, `docs/*` |

## Test results (last run)

```
npm test   (backend)
# tests 126
# suites 20
# pass 126
# fail 0
# duration_ms 62700
```

- Unit: 115
- API and Gmail matching: 19
- End-to-end against the mock portal in real Chrome: 18 (manual mode 5, account paths 4, autopilot 4, live tab sync 5, account paths now 5, bot Chrome window 5)
- Total: 173 passed, 0 failed
- A separate UI walkthrough (Playwright driving the React app, the API and the mock portal) completed the whole journey and produced the screenshots in `docs/screenshots/`.

## Changes made from the IndiGo screenshots

- An OTP "Passcode" step follows Create Account. It is detected and handed to the user.
- Terms are accepted through a "Read and accept the data privacy statement" **dialog**, with no checkbox. The bot accepts it only after the user does.
- "Hear more about career opportunities" is **pre-ticked** on the portal. It is un-ticked unless the user opts in.
- Profile visibility uses **radio buttons** laid out in a table. Labels are read from the row's first cell.
- The relatives question is a **free-text box**. "NA" is entered only after the user answers No, and only because the section asks for it.
- Sections start as "There are no items in this section" + Add. The bot clicks that section's own Add button, once per profile record.
- Pilot and cadet blocks marked "Only applicable for…" are removed when they don't apply. Work experience is removed when the form says so and the profile has none.
- "Expand all sections" is clicked before reading the form. Dates use DD/MM/YYYY. "No Selection" placeholders are ignored.
- The password rules (8–18 characters, upper and lower case, a number or punctuation, no spaces or Unicode) are read from the page text.

## Autopilot update

- **Sensitive details** are filled from the profile without confirmation (Settings → Autopilot → "Fill sensitive details", on by default).
- **Bot memory:** any field the bot cannot fill (unknown, ambiguous, or missing from the profile, required *or optional*) is asked once; the answer, or "leave blank", is saved in `LearnedAnswer` and reused for the same or similar questions. Answers are editable under Settings → Bot memory.
- **One portal identity:** the email + password saved in Settings are used to sign in and, when sign-in fails, to register. A portal that rejects the password gets a compliant generated one, saved encrypted under Settings → Portal accounts.
- **Gmail verification:** one-time codes and verification links are read from Gmail and used automatically.
- **Consent:** one authorisation in Settings covers accepting terms, signing declarations and submitting without a final review. Without it the earlier approval steps remain.
- Found and fixed while testing: a field revealed by the user's own answer (passport → expiry date) was not noticed until the next application; validation now re-reads the form for new fields. The singular heading "1 field need your attention" was corrected, and the Settings email box no longer resets while you type.

## Live browser tab

- **Start automation** (and Retry) opens the live browser in its own tab, full-window, in sync both ways with the automated browser and with every other view.
- One shared screencast per session instead of one per viewer. Viewers can connect before the browser starts and stay connected across restarts.
- Full control from the tab: press, drag, release, hover, double- and right-click, ordered typing, paste, Ctrl+A / Z, and native dropdowns (shown as a list in the tab, opening upwards near the bottom edge).
- The step the bot needs from you is shown in the tab's top bar (Done, code box or Retry).

## Real Chrome tab per application

- With `BROWSER_HEADLESS=false`, each application opens as a new tab in the bot's own visible Chrome window (one window and profile per user). The website's live browser mirrors that tab both ways; checked on a real screen: a keypress in the Chrome tab showed up on the website, and a click on the website moved the Chrome tab on.
- Start no longer opens the website's picture tab in this mode; the application page shows the live panel automatically, with **Show Chrome tab** to bring the tab forward.

## Leave blank, remembered

- Every answer you give is kept in the bot's memory, not only answers to new questions: values typed on the website or in the browser, and **Leave blank**, on known fields too (Middle Name, Alternate Phone…). Declarations, passwords, per-portal account choices and files are never kept.
- A field you leave blank moves to **Left blank by you** (marked **remembered**, with **Fill instead**). On the next application, similar fields are left blank by themselves and listed there.
- Errors from a field's buttons now show next to that field.

## Always your installed Google Chrome

- With `BROWSER_EXECUTABLE_PATH` empty, the bot now opens your installed Google Chrome (Playwright's `chrome` channel), not Playwright's test browser or Edge. The startup log and Settings show which browser is in use, with a warning if it isn't Google Chrome.
- Chrome's sandbox stays on on Windows and macOS, so the "--no-sandbox" warning bar is gone.

## One-command setup

- From the top folder, `npm run setup` installs all three parts and creates `backend/.env` (new secrets, visible Chrome, mock portal allowed). `npm run dev` starts all three in one window, and Ctrl+C stops them. Checked on a fresh copy.

## The website matches the portal's controls; edits on the portal sync back

- **Real dropdowns:** custom dropdowns (choices appear only when opened) are detected, opened once to read their choices, then closed. Styled dropdowns with a real `<select>` hidden behind them use the hidden `<select>` and its options. The website shows the same list as the portal, and a **Load the choices** button opens a dropdown on demand.
- **Same controls:** radio buttons, checkboxes, text areas (with the length limit) and dates with the portal's placeholder. Choosing from a dropdown or radio applies straight away.
- **The portal's words:** the field's own hint and placeholder, plus the section's "enter NA…" instruction, with a one-click **NA** (or the portal's own "NA" choice).
- **Two-way sync:** typing or choosing directly on the portal page re-reads the form. The field updates and leaves the attention list, the answer goes to memory, and follow-up fields are added. Answers given on the website also re-read the form, so follow-ups appear at once. The bot's own fills are ignored, and a run never overlaps a re-read.
- **SuccessFactors links:** `career?_s.crb=…` links (which work only in your own browser) are refused when you add the application, with what to copy instead. Session tokens are removed from other links. The "requested operation is not available" page is recovered once by reopening the job.

## Chrome extension

`extension/` is a Manifest V3 extension that runs in your everyday Chrome and works without the website, backend or database.

- You keep your profile, resume and settings on the extension's own page. **Start automation** (popup, bar on the page or Alt+Shift+F) fills the form on the current tab, including sensitive details. Those are on by default and can be turned off.
- Marks on the page: red = required and empty, yellow = optional and empty, green = filled by the bot, blue = yours.
- **Store new field values to memory** (popup, bar or Alt+Shift+S) saves what you typed. The same or a similar question is filled next time.
- It never presses Submit and never ticks declarations, consent or terms boxes.
- The engine is shared, not copied. `build.mjs` bundles the backend's page inspector, field mapper, option matcher, adapters and memory matching. The extension adds GitHub, address, education, skills and location questions.
- New shared module `backend/services/memory/memoryMatch.js`: pure memory matching, now also used by the website. It knows that common screening questions are the same question in different words.
- Also new in the backend: `formDetector.finalizeFields()`, and read-only dropdown inputs are no longer treated as locked.
- Fills React / Angular / UI5 forms through native setters and events, plus custom and hidden dropdowns, file uploads, cross-site form iframes, collapsed sections and Add blocks. Ad, chat, payment and cookie-banner frames are skipped.
- Tests: 16 (engine; the real extension in Chrome against the mock portal, a React form, custom dropdowns and an iframe). Backend still 173/173.

## Extension: dropdowns, radios and resume upload on real sites

Reported: dropdowns left blank (also ones answered and stored before), radios not chosen, resume not uploaded. All reproduced on a test page of real-site widgets, and all fixed. The earlier version fails every one of these; the new one fills them all.

- **Dropdowns:**
  - List buttons (Workday, Headless UI, MUI v4) are now read as dropdowns.
  - A dropdown labelled by its own text keeps the same label with or without a value, so a stored answer matches again. That covers MUI / Headless UI `aria-labelledby` pointing at the control itself, and Workday's "Country Select One Required".
  - Type-to-search boxes (react-select) are read by the value they show, not by their emptied input. Before, the pick looked failed and was never stored.
  - Lists that load after another answer are retried.
  - Icon glyphs and zero-width spaces are ignored.
  - A dropdown left open by the site is closed properly.
- **Radios:**
  - Each choice's words now come from the choice itself (text after the radio). Before, every choice took the group's question or name, so no answer could match.
  - The question is found when it is a plain `<label>` before the choices.
  - `role="radio"` groups and Yes / No toggle buttons are supported.
- **Resume:**
  - File inputs hidden inside an upload area (no `<form>`) are found.
  - A generic upload label ("Attach", "Browse") is read from its heading or surroundings ("Resume/CV" → resume, "Cover Letter" → cover letter).
  - An upload is not reported as failed when the widget empties its input after reading the file.
  - `accept="*/*"` is accepted.
  - The bar says when no resume is saved in the extension.
- **Shared code:** the website uses the same inspector, and the label fixes apply to it too. Website tests: 173/173 (one email test had fixed dates that expired; it now uses times relative to the run).

## Extension rebuilt around the resume and AI

Asked for:
- dropdowns filled from the resume and memory, with AI choosing the valid option, empty when not confident;
- radio buttons the same way;
- resume upload that works;
- the bot taking its data from the resume.

What changed:
- **Resume first.**
  - The profile page reads the resume's text inside the extension: PDF with pdf.js; .docx by unzipping it (fflate); .txt and .rtf directly.
  - It fills the empty profile fields from that text. With AI it reads every section, education and experience included. Without AI it takes the details with an unmistakable form (email, phone, links, name, CGPA, skills).
  - What you typed is never overwritten. Values read from the resume are shaded violet until you edit them.
- **AI step** (`shared/ai.js`, `shared/aiPrompts.js`, `content/index.js`):
  - Providers: Gemini, OpenAI, Anthropic or OpenAI-compatible, with your own key.
  - After the rules and memory, the open dropdowns, radios, multi-selects, tick boxes and short text fields go to the AI. It gets your profile, resume text, earlier answers and the numbered options.
  - It answers only from facts and never infers identity details. Every answer is checked (option exists, number is a number, date is a date) and filled only above your confidence level (default 75%). The rest stay empty with the AI's best guess shown. (Since 20 December: best guesses are filled too, see below.)
  - Violet marks show AI answers. Corrections are stored to memory.
  - Not-applicable fields, declarations, consent, passwords, codes, files and long answers never go to the AI. Answers kept for other companies are not sent. Page text is treated as data, not instructions.
- **Resume upload** (`content/resumeUpload.js`, `shared/armUpload.js`), four ways:
  - the best file input, also hidden ones and ones in shadow DOM;
  - upload buttons that create their file input on click, answered for a few seconds in the page's own context;
  - upload pop-ups, with their Upload button pressed;
  - drag-and-drop areas.
  - Each is checked by the file name appearing on the page. Inputs inside closed pop-ups are not used. Buttons that would send the application or leave the page are never pressed. The bar shows the result.
- **Tests:** 36 extension tests (18 new), with a fake OpenAI-compatible AI server, a real PDF printed by Chrome, a .docx, and five upload styles. Website: 173/173.

### Extension: Google Forms and AI best guesses (20 December 2026)

Reported on a real Google Form: radios and 1–5 scales were not marked red, tick boxes and the dropdown were left alone, a required date ("Earliest available start date *") was marked optional, optional questions were left blank instead of getting the AI's most likely answer, and the resume was not uploaded through "Add file".

What changed:
- **Questions drawn with boxes** (`pageInspector.js`, rich mode only, so the website bot is unchanged):
  - `role="radio"` choices are grouped by their `radiogroup`, or by the smallest box holding them inside one question; linear scales are radios labelled 1–5;
  - `role="checkbox"` lists become one "select all" question; a single one is a tick box; the "Other:" box belongs to its question and is never marked, asked or stored;
  - list-box dropdowns (`role="listbox"` with `aria-expanded`) are dropdowns; their pop-up options are found as the options that appeared after the click;
  - a control whose own label is generic ("Date", "Your answer", "Choose") takes its question's title (one heading inside a one-question box);
  - required also from a * in the title (also one drawn by CSS), a "Required question" mark, a `required` class, or a "This is a required question" line.
- **Rules:** "Which city are you based in?" gives the city from the profile, and "Earliest available start date" the joining date.
- **AI best guesses** (`aiPrompts.js`, `content/index.js`, options page): the AI gives its most likely answer whenever the facts give a basis, with an honest confidence (skill ratings from how the resume shows the skill, "select all" from the resume, never "None of the above" with other choices). Sure answers (default 75%) and best guesses (from 45%) are filled and marked violet; the bar counts the guesses and Next to check says "AI's best guess (55% sure, …)". A setting turns guesses off.
- **Resume through a picker frame** (`resumeUpload.js`, `background.js`): after "Add file", the frame it opened (and frames inside it) gets the content script; there the resume goes into the picker's file box, through its Browse button, or onto its "Drag a file here" area, and its Upload button is pressed. The form then shows the file.
- Choice groups get their outline on a block box (Google Forms wraps choices in an inline span); page changes during Start no longer trigger a second fill pass.
- **Tests:** 42 extension tests, including a copy of a Google Form's structure with a picker on another origin (file box, Browse-only, drop-only, nested frame). Website: 173/173.

Same day, second report from the real form: the Mumbai Yes / No question was still neither red nor yellow, and the resume still wasn't uploaded. The real page can't be opened from here, so the fixes cover the ways it can differ from the copy, and add a report to see the real structure:
- **Choices** (`pageInspector.js`, rich mode): a `role="radio"` whose own box has no size (drawn by a child or its label) counts as shown; real radios and tick boxes hidden for styling inside a visible label count too (not hidden form-post copies marked `aria-hidden`); native radio groups take their question's title and required mark. A native group without a named box is outlined as a whole.
- **Safety net** (`content/index.js`): a required question box (one heading with a * or a "Required question" mark, and a control in it) where nothing was read as a field is outlined red and counted; the bar says the extension couldn't read it. Touching it turns it blue.
- **Resume** (`resumeUpload.js`):
  - the page shows the file only when the name newly appears: before, a question saying "CV/Resume" counted as a file called Resume.pdf, so the upload was skipped as "already there";
  - after an upload button, a 15-second watch for what it opens: the page asking for a file, a new file box, a big new frame (only frames that size or in a dialog), or a pop-up drawn on the page with a Browse button or a drop area, then its Upload button;
  - a pop-up's own Upload button is pressed before trusting a name the pop-up shows;
  - inside a picker frame: up to 10 s for it to load, its Upload tab, its file box, its Browse button, its drop area;
  - every step is recorded.
- **Copy page details** (popup): the fields found and their marks, the structure of choice controls, headings, list items, buttons and frames (tags, classes, roles, ARIA, sizes), and the resume steps. No typed values, no key.
- **Tests:** 44 extension tests. Website: 173/173.

### Extension: big-company application forms (20 December 2026)

Reported on a large company's careers form (behind its sign-in, so not opened from here): the résumé wasn't uploaded, Degree stayed empty though the profile says B.Tech, Country / City / State under Work experience weren't filled and can differ from the university's and from home, and the skills box was ignored.

What changed:
- **Accents** (`backend/utils/normalize.js`, `resumeUpload.js`, `pageInspector.js`): "Résumé" reads as "resume" everywhere, so "Upload résumé" is found as the upload button. "Country / Region" and "State / Province" with spaces read as Country and State.
- **Upload menus** (`resumeUpload.js`): after the upload button, a new menu of sources gets its computer entry ("Upload from computer"), with the file-chooser request answered by the resume; cloud drives, links and profiles are never chosen.
- **Degree levels** (`optionMatcher.js` kind `degree`, extension resolver): B.Tech / B.E. / BSc → bachelor's, M.Tech / MSc → master's (not MBA), PhD → doctorate, 12th → high school; the option naming the level in words wins over abbreviations. Dropdowns read only when opened keep the kind (`fill.optionKind`).
- **Places by section** (extension dictionary and resolvers): Education → `eduCountry` / `eduState` / `eduCity` from new profile fields (College city / state / country, also read from the resume by AI); Work experience → the job's place (existing `workCountry` / `workState` / `workCity`); home country / state / city / location stay out of education sections.
- **Skills chips** (`dom.js` `fillTags`, `content/index.js`): a skills box with suggestions gets each profile skill typed and picked (free-text boxes: Enter); chips already there are skipped; the field reads as the skills it shows. New label patterns ("What skills would you like to add…").
- **Material selects** (`pageInspector.js`, `dom.js`): when aria-labelledby names only nodes inside the box, all but the last are the label and the last is the chosen text; the label is no longer read as a value.
- **Tests:** 47 extension tests (a careers page with all of the above; unit tests for degree levels and section places). Older tests that relied on B.Tech not matching a list now use a degree no level covers. Website: 173/173.

## Known limitations and next steps

1. **Formal Education / Fresher sections:** the requested profile has no education category, so these sections are left empty, with a reason shown. Adding `education[]` to the profile would be the next improvement.
2. **Real portal markup:** the IndiGo adapter was built from screenshots and checked against a faithful local copy, not the live site. Expect small selector or label fixes after the first real run, in `adapters/indigoAdapter.js`.
3. **SuccessFactors upload dialogs:** the live "Upload a CV" tile may open a picker dialog (device, cloud...). If the file input is not reachable directly, the field shows as needing input and you attach the file through the live browser.
4. **Several instances:** the event bus, rate limiter and tickets are in memory, so use Redis to run more than one instance. Browser sessions need sticky routing or a worker queue.
5. **AI field mapping:** unknown fields are asked once and remembered. An optional LLM step could suggest an answer from the profile for the user to accept with one click.
6. **SMS codes:** only codes sent by email are read automatically. A code sent by SMS is still typed by the user.
7. **Sites that sign in only through Google:** Google refuses sign-in inside any automated browser, so careers sites that require a Google account (Google Careers itself) cannot be automated. The run stops with a clear reason; apply on those sites in your normal browser. Portals with their own email + password accounts (SuccessFactors, Workday, Greenhouse, Lever...) are unaffected.
8. **Several applications at once in visible mode:** Chrome only draws the tab in front, so the live picture of a background tab pauses until that tab is shown (the bot keeps working). Use **Show Chrome tab** on the application you are watching.
9. **Very long dropdowns** that only load choices as you scroll or type (some city/college lists) may show only the first part of the list here; use **Load the choices** again, or pick it in the live browser.
10. **Live tab limits:** dropdowns inside iframes, native file pickers and the browser's own dialogs are not shown in the live view. Copying text from the portal goes to the automated browser's clipboard, not yours.

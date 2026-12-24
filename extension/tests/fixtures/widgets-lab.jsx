// Test fixture: the dropdowns, radios and uploads that real application sites
// use, so the extension is tested on the same kinds of controls.
//   - react-select (real library): type-to-search, the input empties after a pick
//   - Headless UI Listbox (real library): a button that opens a list, labelled by itself
//   - MUI-style Select: role="combobox" div labelled by its label AND itself
//   - Workday-style: <button aria-haspopup="listbox" aria-label="Country Select One Required">
//   - SAP UI5-style (SuccessFactors): div combobox, icon-font arrow, picks on mouseup
//   - dependent native selects: State options arrive after Country is chosen
//   - radios whose words are a <span> after each input
//   - role="radio" divs, and Yes / No toggle buttons (aria-pressed)
//   - a hidden file input inside a drop area, not in a <form>, emptied after upload
// Fictional company. No <form> element, like many React apps.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import Select from 'react-select';
import { Field, Label, Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';

function useEscape(open, close) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);
}

function MuiLikeSelect({ id, label, options, value, onChange, required }) {
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  const chosen = options.find((o) => o.value === value);
  return (
    <div className="field mui">
      <label id={`${id}-label`}>
        {label}
        {required ? ' *' : ''}
      </label>
      <div style={{ position: 'relative' }}>
        <div
          role="combobox"
          id={id}
          tabIndex={0}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={`${id}-label ${id}`}
          aria-controls={open ? `${id}-menu` : undefined}
          className="mui-select"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            setOpen((o) => !o);
          }}
        >
          {chosen ? chosen.label : <span className="notranslate">{'\u200b'}</span>}
        </div>
        <input aria-hidden="true" tabIndex={-1} className="nativeInput" value={value} readOnly style={{ opacity: 0, position: 'absolute', bottom: 0, left: 0, width: '100%', pointerEvents: 'none' }} />
      </div>
      {open &&
        createPortal(
          <ul role="listbox" id={`${id}-menu`} aria-labelledby={`${id}-label`} className="menu">
            {options.map((o) => (
              <li key={o.value} role="option" data-value={o.value} aria-selected={o.value === value} onClick={() => (onChange(o.value), setOpen(false))}>
                {o.label}
              </li>
            ))}
          </ul>,
          document.body
        )}
    </div>
  );
}

function WorkdayLikeSelect({ id, label, options, value, onChange }) {
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  return (
    <div className="field" data-automation-id={`formField-${id}`}>
      <label htmlFor={id}>
        {label}
        <abbr title="required">*</abbr>
      </label>
      <button id={id} type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label} ${value || 'Select One'} Required`} onClick={() => setOpen((o) => !o)}>
        {value || 'Select One'}
      </button>
      {open &&
        createPortal(
          <div className="popup">
            <ul role="listbox" aria-label={label}>
              {options.map((o) => (
                <li key={o} role="option" aria-selected={o === value} onClick={() => (onChange(o), setOpen(false))}>
                  <div>{o}</div>
                </li>
              ))}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}

function Ui5LikeSelect({ id, label, options, value, onChange, required }) {
  const [open, setOpen] = useState(false);
  const down = useRef(null);
  useEscape(open, () => setOpen(false));
  return (
    <div className="field">
      <label id={`${id}-lbl`} htmlFor={id}>
        {label}
        {required ? '*' : ''}
      </label>
      <div
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-lbl`}
        aria-required={required}
        aria-owns={open ? `${id}-popup-list` : undefined}
        className="sapMSlt"
        tabIndex={0}
        onMouseDown={() => (down.current = 'self')}
        onMouseUp={() => {
          if (down.current === 'self') setOpen((o) => !o);
          down.current = null;
        }}
      >
        <span className="sapMSltLabel">{value || ''}</span>
        <span className="sapMSltArrow" aria-hidden="true">
          {'\ue1ef'}
        </span>
      </div>
      {open && (
        <ul id={`${id}-popup-list`} role="listbox" className="menu">
          {options.map((o) => (
            <li
              key={o}
              role="option"
              onMouseDown={() => (down.current = o)}
              onMouseUp={() => {
                if (down.current === o) {
                  onChange(o);
                  setOpen(false);
                }
                down.current = null;
              }}
            >
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const STATES = { India: ['Haryana', 'Karnataka', 'Tamil Nadu'], 'Sri Lanka': ['Western', 'Central'] };
const CITIES = ['Chennai', 'Gurugram', 'Pune', 'Vellore'].map((c) => ({ value: c.toLowerCase(), label: c }));

function App() {
  const [s, setS] = useState({ gender: '', country: '', residence: '', state: '', city: '', heard: '', qualification: '', relocate: '', shifts: '', backlogs: '', tshirt: '', prefCity: '', reactYears: '', internStart: '', resumeName: '', coverName: '', submitted: false });
  const set = (k) => (v) => setS((p) => ({ ...p, [k]: v }));
  const [stateOptions, setStateOptions] = useState([]);
  const fileRef = useRef(null);

  useEffect(() => {
    setStateOptions([]);
    if (!s.residence) return undefined;
    const t = setTimeout(() => setStateOptions(STATES[s.residence] || []), 400); // loaded from the server
    return () => clearTimeout(t);
  }, [s.residence]);

  return (
    <main>
      <h1>Graduate Engineer Trainee — Acme Robotics</h1>

      <h2>About you</h2>
      <MuiLikeSelect id="gender" label="Gender" required value={s.gender} onChange={set('gender')} options={[{ value: 'm', label: 'Male' }, { value: 'f', label: 'Female' }, { value: 'x', label: 'Prefer not to say' }]} />
      <WorkdayLikeSelect id="country" label="Country" value={s.country} onChange={set('country')} options={['India', 'Sri Lanka', 'Nepal']} />

      <div className="field">
        <label htmlFor="residence">Country of residence *</label>
        <select id="residence" value={s.residence} onChange={(e) => setS((p) => ({ ...p, residence: e.target.value, state: '' }))}>
          <option value="">Select</option>
          <option>India</option>
          <option>Sri Lanka</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="state">State *</label>
        <select id="state" value={s.state} onChange={(e) => set('state')(e.target.value)}>
          <option value="">Select</option>
          {stateOptions.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="city-input">City *</label>
        <Select inputId="city-input" options={CITIES} value={CITIES.find((c) => c.value === s.city) || null} onChange={(o) => set('city')(o ? o.value : '')} placeholder="Select..." />
      </div>

      <h2>Screening questions</h2>
      <div className="field">
        <label htmlFor="pref-input">Preferred work location *</label>
        <Select inputId="pref-input" options={CITIES} value={CITIES.find((c) => c.value === s.prefCity) || null} onChange={(o) => set('prefCity')(o ? o.value : '')} placeholder="Select..." />
      </div>
      <Field className="field">
        <Label>How did you hear about us? *</Label>
        <Listbox value={s.heard} onChange={set('heard')}>
          <ListboxButton className="lb-button">{s.heard || 'Select…'}</ListboxButton>
          <ListboxOptions anchor="bottom start" className="menu">
            {['LinkedIn', 'Naukri', 'Campus placement cell', 'Referral'].map((x) => (
              <ListboxOption key={x} value={x} className="lb-option">
                {x}
              </ListboxOption>
            ))}
          </ListboxOptions>
        </Listbox>
      </Field>
 <MuiLikeSelect id="tshirt" label="T-shirt size (for the joining kit)" value={s.tshirt} onChange={set('tshirt')} options={['S', 'M', 'L', 'XL'].map((x) => ({ value: x.toLowerCase(), label: x }))} />
      <Ui5LikeSelect id="qual" label="Highest qualification" required value={s.qualification} onChange={set('qualification')} options={['Bachelor of Technology', 'Master of Technology', 'Diploma']} />

      <div className="field" id="relocate-field">
        <label>Are you willing to relocate? *</label>
        <div className="opts">
          <input type="radio" name="relocate" value="1" checked={s.relocate === '1'} onChange={() => set('relocate')('1')} />
          <span>Yes</span>
          <input type="radio" name="relocate" value="0" checked={s.relocate === '0'} onChange={() => set('relocate')('0')} />
          <span>No</span>
        </div>
      </div>

      <div className="field" id="shifts-field">
        <span id="q-shifts" className="q">
          Are you willing to work in rotational shifts? *
        </span>
        <div role="radiogroup" aria-labelledby="q-shifts" aria-required="true">
          {['Yes', 'No'].map((o) => (
            <div key={o} role="radio" aria-checked={s.shifts === o} tabIndex={0} className="pill" onClick={() => set('shifts')(o)}>
              {o}
            </div>
          ))}
        </div>
      </div>

      <div className="field" id="backlogs-field">
        <span className="q">Do you have any active backlogs? *</span>
        <div role="group">
          {['Yes', 'No'].map((o) => (
            <button key={o} type="button" aria-pressed={s.backlogs === o} onClick={() => set('backlogs')(o)}>
              {o}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="react-years">Years of experience with React</label>
        <input id="react-years" type="number" value={s.reactYears} onChange={(e) => set('reactYears')(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="intern-start">Internship start date</label>
        <input id="intern-start" placeholder="DD/MM/YYYY" value={s.internStart} onChange={(e) => set('internStart')(e.target.value)} />
      </div>

      <section>
        <h3>Resume/CV *</h3>
        <div className="dropzone" id="resume-drop" onClick={() => fileRef.current && fileRef.current.click()}>
          Drag and drop a file here, or <u>browse</u>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.doc,.docx"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files[0];
              if (f) set('resumeName')(f.name);
              e.target.value = ''; // like most upload widgets
            }}
          />
        </div>
        {s.resumeName && <div className="uploaded">Uploaded: {s.resumeName}</div>}
      </section>
      <section>
        <h3>Cover Letter</h3>
        <label htmlFor="cl">Attach</label>
        <input id="cl" type="file" onChange={(e) => set('coverName')(e.target.files[0] ? e.target.files[0].name : '')} />
      </section>

      <button type="button" id="submit" onClick={() => set('submitted')(true)}>
        Submit application
      </button>
      <pre id="app-state">{JSON.stringify(s)}</pre>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);

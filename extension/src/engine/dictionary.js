// The extension uses the website's field dictionary (one source of truth in
// backend/services/browser/fieldDictionary.js) plus a few questions that are
// common on other application sites (Workday, Greenhouse, Lever, campus
// portals): GitHub, address lines, education and skills.
const base = require('../../../backend/services/browser/fieldDictionary');

const { S_WORK, S_RELATIVES, S_REFERENCE } = base.SECTION_PATTERNS;
const TEXT = ['text', 'textarea', 'email', 'tel', 'number', 'url', 'combobox', 'date-text', 'date', 'month'];
const CHOICE = ['select', 'radio', 'combobox', 'checkbox', 'multiselect', 'checkbox-group'];
const NOT_MINE = new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}`);
const NOT_MINE_OR_WORK = new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}|${S_WORK.source}`);
// Education sections: their country / city / state are where you studied.
const S_EDU = /\b(education|academic|qualification|school|college|university|degree)s?\b/;
const SCHOOL_MARKS = /\b(10th|12th|x|xii|class 1[02]|ssc|hsc|secondary|matriculation|intermediate|high school)\b/;

const EXTRA = [
  { key: 'githubUrl', patterns: [/github/], types: ['url', 'text'] },
  { key: 'preferredName', patterns: [/^(preferred|nick) ?name$/, /^preferred first name$/], notSections: NOT_MINE, types: TEXT },
  { key: 'addressLine2', patterns: [/address line 2/, /^(address )?line 2$/, /^apartment|^flat|suite/], notSections: NOT_MINE_OR_WORK, types: TEXT },
  {
    key: 'addressLine1',
    patterns: [/^(street|postal|mailing|current|residential|permanent|home)? ?address( line)?( 1)?$/, /address line 1/, /^street( address)?$/],
    exclude: [/email|e mail|ip address|web|line 2/],
    notSections: NOT_MINE_OR_WORK,
    types: TEXT,
  },
  {
    key: 'currentLocation',
    patterns: [
      /^(current )?location( city)?$/,
      /^(current )?city of residence$/,
      /^where are you (currently )?(based|located)$/,
      /\b(which|what) city\b.{0,30}\b(based|live|living|located|reside|residing|stay|staying)\b/,
      /\bwhere (are you|do you)\b.{0,15}\b(based|located|live|stay|staying)\b/,
    ],
    exclude: [/\b(prefer|preferred|willing|relocat|work from|job location|office)\b/],
    notSections: new RegExp(`${NOT_MINE_OR_WORK.source}|education|academic|qualification|school|college|university`),
    types: TEXT.concat(['select', 'radio']),
  },
  {
    key: 'college',
    patterns: [/^(college|university|institute|institution|school)( name)?$/, /name of (the |your )?(college|university|institute|institution)/, /^(current |last )?(college|university)\b/],
    exclude: [SCHOOL_MARKS],
    notSections: NOT_MINE_OR_WORK,
    types: TEXT.concat(['select']),
  },
  {
    key: 'degree',
    patterns: [/^(degree|qualification|course|program|programme)( name)?$/, /^highest (degree|qualification|education)/, /^(current )?degree\b/, /^education (level|qualification)$/],
    exclude: [SCHOOL_MARKS],
    notSections: NOT_MINE_OR_WORK,
    types: TEXT.concat(['select']),
  },
  {
    key: 'fieldOfStudy',
    patterns: [/^(major|branch|discipline|specialization|specialisation|stream|department of study)$/, /field of study/, /^(major|branch|discipline|specialization|specialisation)\b/],
    notSections: NOT_MINE_OR_WORK,
    types: TEXT.concat(['select']),
  },
  { key: 'cgpa', patterns: [/\b(c ?gpa|gpa|cpi|sgpa|grade point average)\b/, /^(college |degree |ug |graduation )?(percentage|aggregate|marks)$/], exclude: [SCHOOL_MARKS], types: TEXT.concat(['select']) },
  {
    key: 'graduationYear',
    patterns: [/(graduation|passing|completion|pass ?out|passout) (year|date|month)/, /year of (graduation|passing|completion)/, /expected (graduation|year of graduation|passing)/, /^batch$/, /^graduat(ion|ing)( year)?$/],
    exclude: [SCHOOL_MARKS],
    types: TEXT.concat(['select']),
  },
  { key: 'class12Score', patterns: [/\b(12th|xii|class 12|hsc|higher secondary|senior secondary|intermediate)\b.*(percent|marks|score|grade|cgpa|%)/, /^(12th|xii|class 12)( standard| grade)?$/], types: TEXT.concat(['select']) },
  { key: 'class10Score', patterns: [/\b(10th|x|class 10|ssc|secondary school|matriculation)\b.*(percent|marks|score|grade|cgpa|%)/, /^(10th|class 10)( standard| grade)?$/], exclude: [/xii|12/], types: TEXT.concat(['select']) },
  {
    key: 'skills',
    patterns: [
      /^(key |technical |primary |core )?skills?( set)?$/,
      /^skill ?set$/,
      /^(list )?(your )?(technical )?skills\b/,
      /\bwhat skills\b/,
      /\bskills?\b.{0,30}\b(you have|do you have|to add|would you like|you know|you possess)\b/,
      /^(add|search|enter|type) (your |a )?skills?\b/,
    ],
    notSections: S_WORK,
    types: TEXT.concat(['multiselect']),
  },
  { key: 'eduCountry', patterns: [/^country$/, /^country of (study|college|university|school)$/], sections: S_EDU, types: CHOICE.concat(TEXT) },
  { key: 'eduState', patterns: [/^(state|province|region)$/], sections: S_EDU, types: CHOICE.concat(TEXT) },
  { key: 'eduCity', patterns: [/^(city|town|city \/ town)$/], sections: S_EDU, types: CHOICE.concat(TEXT) },
];

const EXTRA_PATTERNS = {
  earliestJoiningDate: [/^available (from|to join)$/, /^(availability|available) (date|from)$/, /when can you (join|start)/, /\bearliest\b.{0,25}\b(start|join|joining)\b/, /\bearliest (available|possible) date\b/],
};

// Where you live is not where you studied: home country / city / state stay
// out of education sections.
const NOT_EDU = ['country', 'state', 'city'];

const DICTIONARY = base.DICTIONARY.map((e) => {
  if (e.key === 'portfolioUrl') return { ...e, exclude: [...(e.exclude || []), /github/] };
  if (NOT_EDU.includes(e.key)) return { ...e, notSections: e.notSections ? new RegExp(`${e.notSections.source}|${S_EDU.source}`) : S_EDU };
  if (EXTRA_PATTERNS[e.key]) return { ...e, patterns: [...e.patterns, ...EXTRA_PATTERNS[e.key]] };
  return e;
}).concat(EXTRA);

module.exports = { ...base, DICTIONARY, CHOICE };

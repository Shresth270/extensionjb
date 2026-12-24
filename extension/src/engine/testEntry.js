// Bundle entry for the Node tests: the exact engine the extension ships.
const engine = require('./engine');
const { DICTIONARY } = require('./dictionary');
const resolvers = require('./resolvers');
const memoryStore = require('../shared/memoryStore');
const company = require('../shared/company');
const aiPrompts = require('../shared/aiPrompts');
const ai = require('../shared/ai');

module.exports = { ...engine, DICTIONARY, resolve: resolvers.resolve, memoryStore, company, aiPrompts, ai };

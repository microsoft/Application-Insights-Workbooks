const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..');

function readWorkbook(...segments) {
    return JSON.parse(fs.readFileSync(path.join(repoRoot, 'Workbooks', ...segments), 'utf8'));
}

module.exports = { repoRoot, readWorkbook };

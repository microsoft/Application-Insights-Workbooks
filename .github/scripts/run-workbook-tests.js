const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

// Maps changed files to top-level Workbooks/<Name> folders that contain *.test.js files and runs only those tests.
const repoRoot = path.resolve(__dirname, '..', '..');
const base = process.argv[2];
if (!base) {
    console.error('Usage: node run-workbook-tests.js <base-ref>');
    process.exit(2);
}

const changed = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`], { cwd: repoRoot, encoding: 'utf8' })
    .split('\0').filter(Boolean);

const folders = new Set();
changed.forEach(file => {
    const parts = file.split('/');
    if (parts[0] === 'Workbooks' && parts.length > 2) {
        folders.add(parts[1]);
    }
});

function findTests(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { return findTests(full); }
        return entry.name.endsWith('.test.js') ? [full] : [];
    });
}

const specs = [];
folders.forEach(name => {
    const dir = path.join(repoRoot, 'Workbooks', name);
    if (fs.existsSync(dir)) {
        specs.push(...findTests(dir));
    }
});

if (specs.length === 0) {
    console.log('No workbook-specific tests for the changed workbooks.');
    process.exit(0);
}

console.log(`Running ${specs.length} workbook test file(s) for: ${[...folders].join(', ')}`);
try {
    execFileSync(process.execPath, [require.resolve('mocha/bin/mocha.js'), '--forbid-only', ...specs], { cwd: repoRoot, stdio: 'inherit' });
} catch (e) {
    process.exit(e.status || 1);
}

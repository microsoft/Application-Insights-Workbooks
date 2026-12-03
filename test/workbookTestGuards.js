const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { repoRoot } = require('./helpers/workbook');

const TemplateExtensions = ['.workbook', '.cohort', '.armtemplate'];
const TemplateRoots = ['Workbooks', 'Cohorts', 'gallery'];
const FixtureFolderNames = ['test', 'tests', 'fixture', 'fixtures', '__fixtures__'];

function walk(dir, results = []) {
    if (!fs.existsSync(dir)) { return results; }
    fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walk(full, results);
        } else {
            results.push(full);
        }
    });
    return results;
}

const rel = file => path.relative(repoRoot, file).split(path.sep).join('/');
const templateFiles = TemplateRoots.flatMap(root => walk(path.join(repoRoot, root)));
const testFiles = templateFiles.filter(file => file.endsWith('.test.js'));

describe('Workbook-specific test guards (protect scripts/generateTemplates.js)...', () => {
    it('workbook tests only live under Workbooks/<Name>/', () => {
        const bad = testFiles.map(rel).filter(file => !/^Workbooks\/[^/]+\/.+/.test(file));
        assert.deepEqual(bad, [], `Tests must be inside a Workbooks/<Name> folder, not in Cohorts or gallery: ${bad}`);
    });

    it('no test data (.json or template files) that the generator, analyze or summarize scripts would treat as templates', () => {
        const bad = templateFiles.map(rel).filter(file => {
            const parts = file.split('/');
            const name = parts[parts.length - 1].toLowerCase();
            const isTemplateLike = TemplateExtensions.some(ext => name.endsWith(ext)) || name.endsWith('.json');
            const testNamed = /\.test\.(workbook|cohort|armtemplate|json)$/.test(name);
            const inFixtureFolder = parts.slice(1, -1).some(p => FixtureFolderNames.includes(p.toLowerCase()));
            return (isTemplateLike && inFixtureFolder) || testNamed;
        });
        assert.deepEqual(bad, [], `Test data must not use template extensions (.workbook, .cohort, .armtemplate, gallery .json): ${bad}`);
    });

    it('workbook tests only require built-in modules, relative files or packages from package.json', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
        const allowed = new Set([...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})]);
        const builtins = new Set(require('module').builtinModules);
        const bad = [];
        testFiles.forEach(file => {
            const source = fs.readFileSync(file, 'utf8');
            for (const match of source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
                const name = match[1];
                if (name.startsWith('.') || name.startsWith('node:')) { continue; }
                const pkgName = name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0];
                if (!builtins.has(pkgName) && !allowed.has(pkgName)) {
                    bad.push(`${rel(file)} requires ${name}`);
                }
            }
        });
        assert.deepEqual(bad, []);
    });

    it('generated output is not checked in', () => {
        const git = spawnSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' });
        if (git.status !== 0) { return; }
        const bad = git.stdout.split('\0').filter(file => /^(output|dist|scripts\/dist)\//.test(file));
        assert.deepEqual(bad, []);
    });

    it('workbook and cohort file names are unique per folder ignoring case', () => {
        const seen = new Map();
        const dups = [];
        templateFiles.map(rel).forEach(file => {
            const key = file.toLowerCase();
            if (seen.has(key)) { dups.push(`${seen.get(key)} / ${file}`); }
            seen.set(key, file);
        });
        assert.deepEqual(dups, []);
    });
});

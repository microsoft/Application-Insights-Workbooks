const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');
const { repoRoot, readWorkbook } = require('../../../../test/helpers/workbook');

const workbook = readWorkbook('Windows Virtual Desktop', 'AtScale', 'Connectivity', 'Connectivity.workbook');
const navigationWorkbook = readWorkbook('Windows Virtual Desktop', 'AtScale', 'WVD Insights', 'WVDWorkbookV2.workbook');

function flattenItems(items) {
    return items.flatMap(item => [item, ...flattenItems(item.content.items || [])]);
}

const items = flattenItems(workbook.items);
const parameters = items.filter(item => item.type === 9).flatMap(item => item.content.parameters);

function itemNamed(name) {
    const item = items.find(candidate => candidate.name === name);
    assert.exists(item, `${name} must exist`);
    return item;
}

const byCheck = itemNamed('ConnectivityIssuesByCheck');
const bySlicer = itemNamed('ConnectivityIssuesBySlicer');
const details = itemNamed('ConnectivityDetails');
const grids = [byCheck, bySlicer, details];

function catalogCheckIds() {
    const catalog = byCheck.content.query.match(/let Catalog = datatable\([^)]*\)\r?\n\[\r?\n([\s\S]*?)\r?\n\];/);
    assert.isNotNull(catalog, 'ConnectivityIssuesByCheck must define the check catalog');
    return catalog[1].split(/\r?\n/).map(row => row.match(/^\s*\d+, "([^"]+)"/)[1]);
}

function reportByOptions() {
    const reportBy = parameters.find(parameter => parameter.name === 'ConnectivityReportBy');
    assert.exists(reportBy, 'ConnectivityReportBy must exist');
    return JSON.parse(reportBy.jsonData).map(option => option.value);
}

describe('Connectivity navigation', () => {
    const reportTabs = navigationWorkbook.items.find(item => item.name === 'ReportTabs').content.links;

    it('places the tab between Connection Diagnostics and Connection Performance', () => {
        const labels = reportTabs.map(link => link.linkLabel);
        const index = labels.indexOf('Connectivity');

        assert.deepEqual(labels.slice(index - 1, index + 2),
            ['Connection Diagnostics', 'Connectivity', 'Connection Performance']);
    });

    it('loads the Connectivity template when selected', () => {
        const link = reportTabs.find(tab => tab.linkLabel === 'Connectivity');
        const group = navigationWorkbook.items.find(item =>
            item.type === 12 && item.conditionalVisibility?.value === link.subTarget);

        assert.exists(group, `A template group must be visible when ${link.cellValue} is ${link.subTarget}`);
        assert.equal(group.conditionalVisibility.parameterName, link.cellValue);
        const templateFolder = path.join(repoRoot, ...group.content.loadFromTemplateId.replace(/^community-/, '').split('/'));
        assert.isTrue(fs.existsSync(path.join(templateFolder, 'Connectivity.workbook')),
            `${group.content.loadFromTemplateId} must contain Connectivity.workbook`);
    });
});

describe('Connectivity health check queries', () => {
    it('derives health check results the same way in every grid', () => {
        const derivations = grids.map(grid => {
            const query = grid.content.query;
            const end = query.indexOf(';', query.indexOf('let Results = '));
            assert.isAtLeast(end, 0, `${grid.name} must define Results`);
            return query.slice(0, end + 1);
        });

        for (const [index, derivation] of derivations.entries()) {
            assert.equal(derivation, derivations[0], `${grids[index].name} must derive Results like ${grids[0].name}`);
        }
    });

    for (const checkId of catalogCheckIds()) {
        it(`counts and lists the same ${checkId} issues in every view`, () => {
            const filter = details.content.query
                .match(new RegExp(`SelectedView == "Check" and SelectedKey == "${checkId}", (.+),\\r?\\n`));
            assert.isNotNull(filter, `ConnectivityDetails must list connections for the ${checkId} check`);
            const issue = filter[1];
            const hasIssue = details.content.query.match(/\| extend HasIssue = (.+);/);
            assert.isNotNull(hasIssue, 'Results must define HasIssue');

            assert.include(byCheck.content.query, `bag_pack("CheckId", "${checkId}", "Verdict", ${checkId})`);
            assert.include(bySlicer.content.query, `${checkId}Count = countif(${issue})`);
            assert.include(hasIssue[1], issue, `HasIssue must include ${issue}`);
        });
    }

    for (const option of reportByOptions().filter(value => value !== 'Check')) {
        it(`slices and lists issues by ${option}`, () => {
            assert.include(bySlicer.content.query, `ReportBy == "${option}", `);
            assert.include(bySlicer.content.query, `${option}s = dcount(`,
                `project-away {ConnectivityReportBy}s needs a ${option}s column`);
            assert.include(details.content.query, `SelectedView == "${option}", HasIssue and `);
        });
    }

    it('lists the connections behind the selected row', () => {
        for (const grid of [byCheck, bySlicer]) {
            assert.sameDeepMembers(grid.content.exportedParameters.map(({ fieldName, parameterName }) => ({ fieldName, parameterName })), [
                { fieldName: 'View', parameterName: 'ConnectivityView' },
                { fieldName: 'Key', parameterName: 'ConnectivityKey' },
                { fieldName: 'Label', parameterName: 'ConnectivityLabel' }
            ], `${grid.name} must export its selected row`);
            assert.match(grid.content.query, /\| project View = [^,]+, Key = [^,]+, Label = /,
                `${grid.name} must return the exported View, Key and Label columns`);
        }
        assert.include(details.content.query, 'let SelectedView = "{ConnectivityView:escapejson}";');
        assert.include(details.content.query, 'let SelectedKey = "{ConnectivityKey:escapejson}";');
        assert.deepEqual(details.conditionalVisibility, { parameterName: 'ConnectivityKey', comparison: 'isNotEqualTo' });
    });

    it('declares every parameter it references', () => {
        const declared = new Set([
            ...parameters.map(parameter => parameter.name),
            ...items.flatMap(item => (item.content.exportedParameters || []).map(parameter => parameter.parameterName))
        ]);
        const texts = items.flatMap(item => [
            item.content.query, item.content.title, item.content.json,
            ...(item.content.parameters || []).map(parameter => parameter.query)
        ]).filter(Boolean);

        for (const text of texts) {
            for (const [, name] of text.matchAll(/\{([A-Za-z_]\w*)(?::[^}]*)?\}/g)) {
                assert.isTrue(declared.has(name), `{${name}} must be a declared or exported parameter`);
            }
        }
    });
});

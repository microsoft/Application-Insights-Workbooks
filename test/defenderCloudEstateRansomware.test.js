const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate ATT&CK-mapped assessments', () => {
    const root = path.join('Workbooks', 'Azure Security Center');
    const load = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf8'));
    const flatten = items => items.flatMap(item => [item, ...flatten(item.content?.items || [])]);
    const items = flatten(load('Defender for Cloud Estate', 'DefenderForCloudEstate.workbook').items);
    const find = name => {
        const item = items.find(entry => entry.name === name);
        assert.exists(item, name);
        return item;
    };
    const query = name => {
        const content = find(name).content;
        assert.deepEqual(content.crossComponentResources, ['{subscriptions}'], name);
        assert.equal(content.queryType, 1, name);
        return content.query;
    };

    it('loads the Hunter posture views on demand and places the Manager summary in Remediation', () => {
        const workspace = find('estate_findings').content.items.find(i => i.name === 'findings_ransomware_workspace');
        assert.deepEqual(workspace.conditionalVisibility, {
            parameterName: 'EstateFindingsView', comparison: 'isEqualTo', value: 'ransomware'
        });
        const tabs = find('findings_ransomware_tabs').content.links;
        assert.equal(find('estate_findings_view_tabs').content.links.find(i =>
            i.subTarget === 'ransomware').linkLabel, 'ATT&CK mappings');
        const panels = workspace.content.items.filter(i =>
            i.conditionalVisibility?.parameterName === 'EstateRansomwareView');
        assert.deepEqual(tabs.map(i => i.subTarget), ['tactics', 'techniques', 'recommendations']);
        assert.deepEqual(panels.map(i => [i.conditionalVisibility.value, i.content.loadType]),
            tabs.map(i => [i.subTarget, 'lazy']));
        assert.include(find('findings_ransomware_intro').content.json, 'not a validated ransomware-specific');
        assert.include(find('estate_manager_ransomware_posture').content.title, 'ATT&CK-mapped');
        assert.include(find('estate_manager_remediation').content.items.map(i => i.name), 'estate_manager_ransomware_posture');
    });

    it('uses the dashboard metadata and counts each assessment once per mapping and health state', () => {
        const source = flatten(load('Ransomware', 'Ransomware.workbook').items);
        for (const [kind, column, field] of [['tactic', 'Tactic', 'tactics'], ['technique', 'Technique', 'techniques']]) {
            const metadata = `properties.metadata.${field}`;
            assert.isTrue(source.some(i => i.content?.query?.includes(metadata)));
            const name = `findings_ransomware_${kind}_health`;
            const text = query(name);
            assert.include(text, metadata);
            assert.include(text, 'microsoft.security/assessments');
            assert.include(text, `| distinct id, ${column}, Health\n| summarize Total = count()`);
            const bar = find(name).content.gridSettings.formatters[0].formatOptions.compositeBarSettings;
            assert.deepEqual(bar.columnSettings.map(i => i.columnName), ['Healthy', 'Unhealthy', 'NotApplicable', 'Unknown']);
            for (const state of bar.columnSettings) assert.include(text, `countif(Health == "${state.columnName}")`);
        }
        const manager = query('estate_manager_ransomware_posture');
        assert.include(manager, 'properties.metadata.tactics');
        assert.include(manager, '| where Health == "Unhealthy"\n| distinct id, Tactic');
    });

    it('filters recommendations before the row cap and links only reported Azure Portal URLs', () => {
        const detail = query('findings_ransomware_recommendation_details');
        assert.include(detail, 'properties.metadata.techniques');
        assert.isBelow(detail.indexOf('Health == "{EstateRansomwareStatus:escape}"'), detail.indexOf('| take 250'));
        assert.match(detail, /Technique contains "\{EstateRansomwareSearch:escape\}"[\s\S]+?\| take 250/);
        assert.include(detail, 'properties.links.azurePortal');
        assert.include(detail, '^https://portal[.]azure[.](com|us|cn)([/?#]|$)');
        assert.include(detail, 'coalesce(SubscriptionName, subscriptionId)');
        assert.equal(find('findings_ransomware_filters').content.parameters[0].value, 'Unhealthy');
    });
});

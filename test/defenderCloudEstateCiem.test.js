const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate CIEM', () => {
    const root = path.join('Workbooks', 'Azure Security Center');
    const load = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf8'));
    const flatten = items => items.flatMap(item => [item, ...flatten(item.content?.items || [])]);
    const items = flatten(load('Defender for Cloud Estate', 'DefenderForCloudEstate.workbook').items);
    const source = flatten(load('CIEM', 'CIEM Dashboard.workbook').items);
    const find = name => {
        const item = items.find(entry => entry.name === name);
        assert.exists(item, name);
        return item;
    };
    const scope = name => {
        const content = find(name).content;
        assert.equal(content.queryType, 1, name);
        assert.deepEqual(content.crossComponentResources, ['{subscriptions}'], name);
        return content;
    };

    it('loads CIEM on demand under Hunter Findings and shows only a summary in Manager Remediation', () => {
        assert.equal(find('estate_soc_workspace').content.items.find(i => i.name === 'estate_findings')
            .conditionalVisibility.value, 'findings');
        const ciem = find('estate_findings').content.items.find(i => i.name === 'findings_ciem_workspace');
        assert.deepEqual(ciem.conditionalVisibility, {
            parameterName: 'EstateFindingsView', comparison: 'isEqualTo', value: 'ciem'
        });
        const views = ciem.content.items.filter(i =>
            i.conditionalVisibility?.parameterName === 'EstateCiemView');
        assert.deepEqual(views.map(i => [i.conditionalVisibility.value, i.content.loadType]), [
            ['recommendations', 'lazy'], ['paths', 'lazy']
        ]);
        assert.include(find('estate_manager_remediation').content.items.map(i => i.name), 'estate_manager_ciem_summary');
        assert.include(find('estate_cspm_diagnostics').content.items.map(i => i.name), 'settings_ciem');
    });

    it('uses all six source assessment keys, consistently restricted to unhealthy records', () => {
        const sourceKeys = source.flatMap(i => {
            const match = i.content?.query?.match(/assessmentKey == "([a-f0-9-]+)"/i);
            return match ? [match[1]] : [];
        });
        assert.lengthOf(new Set(sourceKeys), 6);
        const expectedKeys = sourceKeys.slice().sort();
        for (const name of ['findings_ciem_cloud_chart', 'findings_ciem_identity_types',
            'findings_ciem_identity_details', 'estate_manager_ciem_summary']) {
            const {query} = scope(name);
            const filter = query.match(/\| where AssessmentKey in \(([^\n]+)\)/)[1];
            assert.deepEqual([...filter.matchAll(/"([a-f0-9-]+)"/g)].map(m => m[1]).sort(), expectedKeys, name);
            assert.include(query, 'tostring(properties.status.code) =~ "Unhealthy"', name);
        }
        const breakdown = scope('findings_ciem_identity_types').query;
        assert.include(breakdown, 'AssessmentRecords = count() by Cloud, Finding, IdentityType');
        assert.include(breakdown, 'properties.additionalData.ResourceType');
        const details = scope('findings_ciem_identity_details');
        assert.include(details.query, 'Subscription = coalesce(SubscriptionName, subscriptionId)');
        assert.include(details.query, '{CiemSearch:escape}');
        assert.include(details.query, '| take 250');
        assert.include(details.query, 'Recommendations.ReactView');
    });

    it('counts a path record once per reported risk factor and links bounded detail rows', () => {
        for (const name of ['findings_ciem_risk_factors', 'findings_ciem_path_details']) {
            const {query} = scope(name);
            assert.include(query, 'properties.graphComponent.connections');
            assert.include(query, 'tostring(Connection.title) =~ "has permissions to" or Steps contains "has permissions to"');
            assert.include(query, 'by id, name, subscriptionId');
        }
        const risks = scope('findings_ciem_risk_factors').query;
        assert.include(risks, '| summarize by id, RiskFactor');
        assert.match(risks, /\| take 15$/);
        const paths = scope('findings_ciem_path_details').query;
        assert.include(paths, '| take 250');
        assert.include(paths, 'url_encode_component(name)');
        assert.include(paths, 'AttackPathType.ReactView');
    });
});

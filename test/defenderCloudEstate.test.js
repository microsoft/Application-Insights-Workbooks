const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate', () => {
    const workbook = JSON.parse(fs.readFileSync(path.join(
        'Workbooks', 'Azure Security Center', 'Defender for Cloud Estate',
        'DefenderForCloudEstate.workbook'), 'utf8'));
    const entries = [];
    function walk(items, ancestors = []) {
        items.forEach(item => {
            entries.push({ item, ancestors });
            if (item.content.items) walk(item.content.items, [...ancestors, item]);
        });
    }
    walk(workbook.items);
    const find = name => {
        const entry = entries.find(({ item }) => item.name === name);
        assert.exists(entry, name);
        return entry.item;
    };

    it('uses a shared subscription scope and preserves the source selection controls', () => {
        const parameters = entries.filter(({ item }) => item.type === 9)
            .flatMap(({ item }) => item.content.parameters);
        assert.equal(parameters.filter(p => p.type === 6 && p.name === 'subscriptions').length, 1);
        assert.notInclude(parameters.map(p => p.name), 'Subscriptions');
        assert.notInclude(parameters.map(p => p.name), 'Subscription');
        assert.equal(new Set(parameters.map(p => p.name)).size, parameters.length);
        assert.equal(parameters.find(p => p.name === 'EstateSection').value, 'posture');
        assert.equal(parameters.find(p => p.name === 'ShowAdditionalInformation').value, 'On');
        assert.notMatch(JSON.stringify(workbook), /\{(?:Subscription|Subscriptions)(?=[:}])/);
        for (const name of ['subscription_secure_scores', 'queryAzure', 'ComplianceCoverage']) {
            assert.deepEqual(find(name).content.crossComponentResources, ['{subscriptions}'], name);
        }
        assert.deepEqual(workbook.fallbackResourceIds, ['Azure Monitor']);
    });

    it('separates the six investigations and loads the large source dashboards on demand', () => {
        const links = find('estate_sections').content.links;
        assert.deepEqual(links.map(link => link.subTarget),
            ['posture', 'coverage', 'attackpath', 'assessment', 'findings', 'compliance']);
        for (const [name, tab] of [
            ['estate_posture', 'posture'], ['estate_coverage', 'coverage'],
            ['estate_attack_paths', 'attackpath'], ['estate_remediation', 'assessment'],
            ['estate_findings', 'findings'], ['estate_compliance', 'compliance']
        ]) {
            assert.deepEqual(find(name).conditionalVisibility,
                { parameterName: 'EstateSection', comparison: 'isEqualTo', value: tab });
        }
        assert.equal(find('estate_coverage').content.loadType, 'explicit');
        assert.equal(find('estate_compliance').content.loadType, 'explicit');
        assert.equal(find('estate_cspm_diagnostics').content.loadType, 'explicit');
        assert.isFalse(entries.some(({ item }) => item.conditionalVisibility?.parameterName === 'tab'));
    });

    it('retains the source investigations and their local selection guards', () => {
        for (const name of ['queryAzureDetailedCSPM', 'queryAwsDetailedCSPM',
            'queryGcpDetailedCSPM', 'queryGitHub', 'WorkloadResources',
            'SelectedControlAssessmentList', 'ReadinessHistory',
            'attack_path_risk_categories', 'selected_attack_entity_alerts', 'finding_groups']) {
            assert.exists(find(name), name);
        }
        const alerts = find('selected_attack_entity_alerts').content.query;
        assert.include(alerts, 'tostring(Identifier.AzureResourceId) =~ tostring(selected.resource)');
        assert.include(alerts, 'SelectedPaths = make_list_if(properties, name == "{apId:escape}", 2000)');
        assert.include(alerts, '| take 250');
        assert.equal(find('attack_path_risk_categories').content.exportParameterName, 'SelectedAttackRisk');
    });

    it('keeps Resource Graph joins and array expansions within supported limits', () => {
        entries.filter(({ item }) => item.type === 3 && item.content.queryType === 1 &&
            typeof item.content.query === 'string').forEach(({ item }) => {
            const query = item.content.query;
            assert.isAtMost((query.match(/\|\s*mv-expand\b/g) || []).length, 3, item.name);
            assert.isAtMost((query.match(/\|\s*join\b/g) || []).length, 3, item.name);
            const rightTables = [...query.matchAll(/\|\s*join\s+(?:kind=\w+\s*)?\(\s*(\w+)/gi)]
                .map(match => match[1].toLowerCase());
            assert.equal(rightTables.length, new Set(rightTables).size, item.name);
        });
    });

    it('keeps information optional without removing headings or no-data messages', () => {
        const toggle = find('additional_information_toggle').content.links;
        assert.deepEqual(toggle.map(link => link.subTarget), ['On', 'Off']);
        assert.isFalse(entries.some(({ item }) => item.conditionalVisibility?.parameterName === 'info'));
        const guidance = entries.find(({ item }) => item.name === 'cspm_overview_guidance');
        assert.isTrue(guidance.ancestors.some(parent =>
            parent.conditionalVisibility?.parameterName === 'ShowAdditionalInformation'));
        assert.isNotEmpty(find('estate_recommendation_states').content.noDataMessage);
        assert.include(find('estate_recommendation_states').content.query, '| where Records > 0');
    });
});

const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate API Security', () => {
    const root = path.join('Workbooks', 'Azure Security Center');
    const load = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf8'));
    const flatten = items => items.flatMap(item => [item, ...flatten(item.content?.items || [])]);
    const items = flatten(load('Defender for Cloud Estate', 'DefenderForCloudEstate.workbook').items);
    const source = flatten(load('API Security', 'API Security.workbook').items);
    const find = name => {
        const item = items.find(entry => entry.name === name);
        assert.exists(item, name);
        return item;
    };
    const query = name => {
        const content = find(name).content;
        assert.equal(content.queryType, 1, name);
        assert.deepEqual(content.crossComponentResources, ['{subscriptions}'], name);
        return content.query;
    };

    it('loads API-specific findings under Hunter without changing the alert scope default', () => {
        const view = find('estate_findings').content.items.find(i => i.name === 'findings_api_workspace');
        assert.deepEqual(view.conditionalVisibility, {
            parameterName: 'EstateFindingsView', comparison: 'isEqualTo', value: 'api'
        });
        const tabs = view.content.items.filter(i =>
            i.conditionalVisibility?.parameterName === 'EstateApiView');
        assert.deepEqual(tabs.map(i => [i.conditionalVisibility.value, i.content.loadType]), [
            ['coverage', 'lazy'], ['posture', 'lazy'], ['sensitivity', 'lazy']
        ]);
        const filter = find('estate_alert_filters').content.parameters.find(p => p.name === 'EstateAlertScope');
        assert.equal(filter.value, 'All');
        assert.deepEqual(JSON.parse(filter.jsonData).map(row => row.value), ['All', 'API']);
        assert.include(find('estate_manager_remediation').content.items.map(i => i.name), 'estate_manager_api_posture');
    });

    it('keeps subscription plan visibility separate from source-keyed collection onboarding', () => {
        const plan = query('findings_api_plan_coverage');
        assert.match(plan, /^resourcecontainers\n\| where type =~ "microsoft.resources\/subscriptions"/);
        assert.include(plan, 'name =~ "Api"');
        assert.include(plan, 'VisibleApimServices');
        assert.include(plan, 'coalesce(PlanTier, "Not reported")');
        const sourceOnboarding = source.find(i => i.name === 'API Collection Onboarding Status').content.query;
        const key = sourceOnboarding.match(/name == "([a-f0-9-]+)"/)[1];
        const onboarding = query('findings_api_onboarding');
        assert.include(onboarding, `name =~ "${key}"`);
        assert.include(onboarding, `ApiOnboardingRecommendationDetailsBlade/assessmentKey/${key}`);
        assert.include(onboarding, '| take 250');
    });

    it('limits posture to API resources and keeps sensitivity focused on reported metadata', () => {
        const posture = query('findings_api_posture_details');
        assert.include(posture, '"/providers/microsoft.apimanagement/service/"');
        assert.include(posture, '"/providers/microsoft.apisecurity/"');
        assert.include(posture, 'Status =~ "Unhealthy"');
        assert.include(posture, '{ApiPostureSearch:escape}');
        const sensitive = query('findings_api_sensitivity_details');
        assert.include(sensitive, 'union extensibilityresources');
        assert.include(sensitive, 'by ResourceId, type, subscriptionId');
        assert.include(sensitive, 'isnotempty(SensitivityLabel) or array_length(InfoTypes) > 0');
        assert.include(sensitive, 'tostring(Record.unauthenticatedStatus)');
        assert.notMatch(sensitive, /Record\.(uri|payload|requestBody|responseBody)\b/i);
    });

    it('applies the same API scope to alert charts, inventory, and selected evidence', () => {
        const scope = query('estate_alert_api_status').match(/\| where "\{EstateAlertScope:escape\}"[\s\S]+?(?=\n\| where)/)[0];
        assert.include(scope, '== "All"');
        assert.include(scope, 'AlertName !startswith "[SAMPLE ALERT]"');
        assert.include(scope, '"/providers/microsoft.apisecurity/"');
        assert.include(scope, '"/providers/microsoft.apimanagement/"');
        for (const name of ['estate_alert_severity', 'estate_alert_tactics', 'estate_alert_inventory',
            'estate_alert_details', 'estate_alert_resources']) {
            assert.include(query(name), scope, name);
        }
        assert.include(query('estate_alert_api_status'), '| summarize Alerts = count() by Status');
    });
});

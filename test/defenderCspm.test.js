const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender CSPM investigation regressions', () => {
    const workbook = JSON.parse(fs.readFileSync(path.join(
        'Workbooks', 'Azure Security Center', 'Defender CSPM', 'DefenderCSPM.workbook'), 'utf8'));
    const items = [];
    function walk(children, ancestors = []) {
        children.forEach(item => {
            items.push({ item, ancestors });
            if (item.content.items) walk(item.content.items, [...ancestors, item]);
        });
    }
    walk(workbook.items);
    const find = name => {
        const result = items.find(({ item }) => item.name === name);
        assert.exists(result, `Missing workbook item: ${name}`);
        return result.item;
    };

    it('passes a scalar recommendation key, never a resource-ID array, to the bounded resource query', () => {
        const summary = find('recommendation_assignment_status').content;
        const details = find('recommendation_affected_resources').content;
        assert.equal(summary.exportFieldName, 'AssessmentKey');
        assert.equal(summary.exportParameterName, 'SelectedRecommendationKey');
        assert.include(summary.query, 'by AssessmentKey = assessment_id, DisplayName');
        assert.notMatch(summary.query, /make_list|ResourceList/);
        assert.include(details.query, 'name =~ "{SelectedRecommendationKey:escape}"');
        assert.include(details.query, 'properties.status.code =~ "Unhealthy"');
        assert.include(details.query, '| take 250');
        assert.isBelow(details.query.indexOf('| take 250'), details.query.indexOf('| join'));
        assert.equal(details.gridSettings.rowLimit, 250);
        assert.deepEqual(details.crossComponentResources, summary.crossComponentResources);
        for (const content of [summary, details]) {
            assert.include(content.query, 'isnull(remediationDueDate), "No due date"');
            assert.include(content.query, 'tolower(tostring(properties.assignedResourceId))');
        }
    });

    it('guards every row-dependent query and offers an inverse selection prompt under the correct tab', () => {
        const expected = {
            apId: 'attackpath',
            SelectedRecommendationKey: 'assessment',
            SelectedAssessmentId: 'findings',
            SelectedFindingId: 'findings'
        };
        for (const [parameter, tab] of Object.entries(expected)) {
            const consumers = items.filter(({ item }) =>
                item.type === 3 && item.content.query.includes(`{${parameter}:escape}`));
            assert.isNotEmpty(consumers, `No consumers of ${parameter}`);
            consumers.forEach(({ item, ancestors }) => {
                assert.deepEqual(item.conditionalVisibility, {
                    parameterName: parameter, comparison: 'isNotEqualTo', value: ''
                });
                assert.isTrue(ancestors.some(parent =>
                    parent.conditionalVisibility?.parameterName === 'tab' &&
                    parent.conditionalVisibility.value === tab));
                assert.isTrue(ancestors.at(-1).content.items.some(sibling =>
                    sibling.type === 1 && sibling.conditionalVisibility?.parameterName === parameter &&
                    sibling.conditionalVisibility.comparison === 'isEqualTo' &&
                    sibling.conditionalVisibility.value === ''));
            });
        }
    });

    it('labels governance empty states and only treats explicit positive ID conditions as ID matches', () => {
        for (const name of ['recommendation_with_gov_rule', 'recommendation_without_gov_rule']) {
            const content = find(name).content;
            assert.include(content.query, 'conditions[0].property) =~ "$.AssessmentKey"');
            assert.include(content.query, 'conditions[0].operator) =~ "In"');
            assert.include(content.noDataMessage, 'Defender for Cloud');
            assert.include(content.noDataMessage, 'Only the first condition');
            assert.isAtMost((content.query.match(/\|\s*mv-expand\b/g) || []).length, 3);
        }
    });

    it('keeps full selected-record context readable and exportable without a wide single-row grid', () => {
        for (const name of ['selected_recommendation_context', 'selected_finding_context']) {
            const content = find(name).content;
            assert.isBelow(content.query.indexOf('| take 1'), content.query.indexOf('| mv-expand Fields'));
            assert.include(content.query, 'Properties = tostring(properties)');
            assert.include(content.query, 'pack("Field", "Complete remediation", "Value", Remediation)');
            assert.include(content.query, 'pack("Field", "Description", "Value", Description)');
            assert.include(content.query, 'pack("Field", "Complete record properties (JSON)", "Value", Properties)');
            assert.include(content.query, '| project Field = tostring(Fields.Field), Value = tostring(Fields.Value)');
            assert.include(content.query, '"First evaluated (UTC)", "Value", tostring(FirstEvaluated)');
            assert.include(content.query, '"Reported generation time (UTC)", "Value", tostring(TimeGenerated)');
            assert.equal(content.gridSettings.formatters.find(f => f.columnMatch === 'Value')
                .formatOptions.linkTarget, 'CellDetails');
            assert.isTrue(content.showExportToExcel);
            assert.equal(content.exportToExcelOptions, 'all');
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
        }
    });

    it('calculates finding totals and completeness before list limits, using the same scope and filters', () => {
        for (const name of ['findings_counts', 'findings_status_distribution', 'findings_completeness']) {
            const content = find(name).content;
            assert.include(content.query, 'Total = count()');
            assert.notMatch(content.query, /\|\s*take\b/);
            assert.include(content.query, '{FindingStatus:escape}');
            assert.include(content.query, '{FindingSearch:escape}');
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
        }
        assert.equal(find('findings_counts').content.visualization, 'tiles');
        assert.include(find('findings_completeness').content.query, 'Total > DisplayLimit');
        assert.include(find('findings_completeness').content.query, 'Grid search does not search omitted records');
    });

    it('drills into one finding group without a row-limit selector or stale cross-group details', () => {
        const parameters = find('findings_search').content.parameters;
        assert.notInclude(parameters.map(parameter => parameter.name), 'FindingLimit');
        const group = find('finding_groups').content;
        assert.equal(group.exportFieldName, 'FindingGroup');
        assert.equal(group.exportParameterName, 'SelectedFindingGroup');
        assert.equal(group.exportDefaultValue, '');
        assert.include(group.query, 'Recommendations = countif');
        assert.include(group.query, 'DetailedFindings = countif');
        assert.include(group.query, '| take 1000');
        assert.include(find('finding_group_completeness').content.query, 'Count > 1000');
        assert.deepEqual(find('finding_group_selection_prompt').conditionalVisibility, {
            parameterName: 'SelectedFindingGroup', comparison: 'isEqualTo', value: ''
        });
        for (const name of ['findings_completeness', 'all_recommendations', 'detailed_findings',
            'selected_recommendation_context', 'selected_finding_context']) {
            const content = find(name).content;
            assert.include(content.query, '== "{SelectedFindingGroup:escape}"', name);
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
        }
        for (const name of ['all_recommendations', 'detailed_findings']) {
            const item = find(name);
            assert.include(item.content.query, '| take 100');
            assert.equal(item.content.gridSettings.rowLimit, 100);
            assert.deepEqual(item.conditionalVisibility, {
                parameterName: 'SelectedFindingGroup', comparison: 'isNotEqualTo', value: ''
            });
        }
        assert.include(find('findings_completeness').content.query, 'DisplayLimit = 100');
    });

    it('makes the single-instance attack-path drilldown explicit', () => {
        const instance = find('query - 30').content;
        assert.include(instance.title, 'select one');
        assert.equal(instance.exportFieldName, 'apId');
        assert.equal(instance.exportParameterName, 'apId');
        assert.notProperty(instance, 'exportParameters');
    });

    it('retains the raw extension and optional diagnostic fields without inferring operation success', () => {
        const content = find('extension_inventory').content;
        assert.include(content.query, 'RawExtension = tostring(extension), PricingId = id');
        assert.include(content.query, 'isempty(operationCode), "No operation result supplied"');
        assert.include(content.query, 'isempty(rawConfiguration), "No additional settings supplied"');
        assert.include(content.query, 'isempty(rawEnablement), "Not reported"');
        assert.notInclude(content.query, '"Succeeded"');
        assert.equal(content.gridSettings.formatters.find(f => f.columnMatch === 'RawExtension')
            .formatOptions.linkTarget, 'CellDetails');
        assert.equal(content.exportToExcelOptions, 'all');
    });

    it('keeps queries inside Resource Graph join and expansion limits', () => {
        items.filter(({ item }) => item.type === 3 && item.content.queryType === 1)
            .forEach(({ item }) => {
                assert.isAtMost((item.content.query.match(/\|\s*mv-expand\b/g) || []).length, 3, item.name);
                assert.isAtMost((item.content.query.match(/\|\s*join\b/g) || []).length, 3, item.name);
            });
    });

    it('orders subscription scores by lowest secure score before display', () => {
        const content = find('subscription_secure_scores').content;
        assert.include(content.query, '| order by secScore asc nulls last, subscriptionId asc, env asc');
        assert.deepEqual(content.sortBy, [{ itemKey: 'secScore', sortOrder: 1 }]);
        assert.include(content.gridSettings.labelSettings.find(l => l.columnId === 'secScore').label, '%');
    });
});

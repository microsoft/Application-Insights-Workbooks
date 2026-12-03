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
        assert.include(summary.query, 'by assessment_id, DisplayName');
        assert.notMatch(summary.query, /make_list\s*\(\s*(id|resource)|ResourceList/i);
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

    it('offers reported Defender links and describes read-only, bounded resource actions', () => {
        const panel = find('recommendation_affected_resources_panel');
        const table = find('recommendation_affected_resources').content;
        const guidance = find('recommendation_affected_resources_guidance');
        assert.equal(panel.customWidth, '100');
        assert.equal(find('recommendation_assignment_status').customWidth, '100');
        assert.include(table.query, 'ReportedLink = tostring(properties.links.azurePortal)');
        assert.include(table.query, 'ReportedLink startswith "https://", ReportedLink');
        assert.include(table.query, 'ReportedLink startswith "portal.", strcat("https://", ReportedLink)');
        assert.include(table.query, 'Recommendations.ReactView/filters~/');
        assert.include(table.query, 'isGrace, PortalLink');
        assert.equal(table.gridSettings.formatters.find(f => f.columnMatch === 'PortalLink')
            .formatOptions.linkTarget, 'Url');
        assert.isTrue(table.gridSettings.filter);
        assert.include(guidance.content.json, 'read-only');
        assert.include(guidance.content.json, 'filters only these rows');
        assert.deepEqual(guidance.conditionalVisibility, {
            parameterName: 'SelectedRecommendationKey', comparison: 'isNotEqualTo', value: ''
        });
    });

    it('searches recommendation cards server-side and keeps selected resources in the same search', () => {
        assert.equal(find('attack_recommendation_search').content.parameters[0].name, 'AttackRecommendationSearch');
        for (const name of ['recommendation_assignment_status', 'recommendation_affected_resources']) {
            const query = find(name).content.query;
            assert.include(query, 'name contains "{AttackRecommendationSearch:escape}"', name);
            assert.include(query, 'tostring(properties.metadata.displayName), name) contains "{AttackRecommendationSearch:escape}"', name);
            assert.isBelow(query.indexOf('{AttackRecommendationSearch:escape}'), query.indexOf('| join'), name);
        }
        const cards = find('recommendation_assignment_status').content.query;
        assert.notMatch(cards, /\|\s*take\s+100\b/);
        const resources = find('recommendation_affected_resources').content.query;
        assert.include(resources, 'tostring(properties.resourceDetails.nativeResourceId)');
        assert.include(resources, 'tostring(properties.resourceDetails.AzureResourceId)');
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
                const guard = parameter === 'apId' && item.name === 'selected_attack_entity_alerts'
                    ? 'SelectedAttackEntity' : parameter;
                assert.deepEqual(item.conditionalVisibility, {
                    parameterName: guard, comparison: 'isNotEqualTo', value: ''
                });
                assert.isTrue(ancestors.some(parent =>
                    parent.conditionalVisibility?.parameterName === 'tab' &&
                    parent.conditionalVisibility.value === tab));
                if (parameter !== 'SelectedFindingId') {
                    assert.isTrue(ancestors.at(-1).content.items.some(sibling =>
                        sibling.type === 1 && sibling.conditionalVisibility?.parameterName === guard &&
                        sibling.conditionalVisibility.comparison === 'isEqualTo' &&
                        sibling.conditionalVisibility.value === ''));
                }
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
        const matched = find('recommendation_with_gov_rule').content.query;
        assert.include(matched, 'HasPath == 1 and array_length(Payloads) > 0');
        const unmatched = find('recommendation_without_gov_rule').content.query;
        assert.include(unmatched, 'AssessmentKey = tolower(name)');
        assert.include(unmatched, 'AssessmentKey = tolower(tostring(AssessmentKey))');
        assert.include(unmatched, 'HasPath = max(IsPath), HasRule = max(IsRule)');
        assert.include(unmatched, 'HasPath == 1 and HasRule == 0 and array_length(Payloads) > 0');
        assert.notMatch(unmatched, /\|\s*join\b/i);
        for (const name of ['pie_recommedation_mitigation_status', 'query - 3',
            'recommendation_with_gov_rule', 'recommendation_without_gov_rule',
            'recommendation_assignment_status']) {
            const query = find(name).content.query;
            assert.include(query, '| mv-expand keys limit 2000', name);
            assert.include(query, '| mv-expand assessment_object limit 2000', name);
            assert.include(query, 'tolower(substring(assessment_id', name);
        }
    });

    it('links each recommendation in the governance and attack-path tables to Defender', () => {
        for (const name of ['query - 3', 'recommendation_with_gov_rule', 'recommendation_without_gov_rule']) {
            const item = find(name);
            assert.equal(item.customWidth, '100');
            assert.include(item.content.query, 'AssessmentKey, "%22%5D%7D%5D"');
            assert.include(item.content.query, 'Recommendations.ReactView/filters~/');
            assert.include(item.content.query, 'RecommendationUrl');
            assert.equal(item.content.gridSettings.formatters.find(f => f.columnMatch === 'RecommendationUrl')
                .formatOptions.linkTarget, 'Url');
            assert.isTrue(item.content.gridSettings.filter);
        }
        assert.include(find('governance_match_guidance').content.json, 'does not prove');
        assert.include(find('attack_path_recommendations_guidance').content.json, 'not affected resources');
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
        for (const name of ['findings_counts', 'findings_overall_state_counts',
            'findings_overall_state_chart', 'findings_status_distribution', 'findings_completeness']) {
            const content = find(name).content;
            assert.include(content.query, '| summarize');
            assert.notMatch(content.query, /\|\s*take\b/);
            assert.include(content.query, '{FindingStatus:escape}');
            assert.include(content.query, '{FindingSearch:escape}');
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
        }
        assert.equal(find('findings_counts').content.visualization, 'tiles');
        const completeness = find('findings_completeness').content;
        assert.include(completeness.query, 'Total > DisplayLimit');
        assert.include(completeness.query, 'Card lists do not search omitted records');
        assert.include(completeness.query, '| summarize Notices = make_list(Notice)');
        assert.include(completeness.query, '| project Notice = iff(array_length(Notices) == 0');
        assert.include(completeness.query, 'No assessment records matched this scope and search.');
        assert.include(completeness.query, 'strcat(tostring(Notices[0]), iff(array_length(Notices) > 1, strcat("\\n\\n", tostring(Notices[1])), ""))');
        assert.equal(completeness.visualization, 'card');
        assert.include(completeness.noDataMessage, 'No assessment records matched');
    });

    it('omits empty record types and states while preserving nonzero unknown states', () => {
        const totals = find('findings_counts').content.query;
        const states = find('findings_overall_state_counts').content.query;
        const pie = find('findings_overall_state_chart').content;
        const byType = find('findings_status_distribution').content.query;
        assert.include(totals, 'countif(type =~ "microsoft.security/assessments")');
        assert.include(totals, 'countif(type =~ "microsoft.security/assessments/subassessments")');
        for (const state of ['Unhealthy', 'Healthy', 'Not applicable', 'Other or unknown']) {
            assert.include(states, `"${state}"`);
        }
        assert.include(totals, '| where Total > 0');
        assert.include(states, '| where Count > 0');
        assert.equal(pie.visualization, 'piechart');
        assert.include(pie.query, '| where Count > 0');
        for (const label of ['Recommendations', 'Detailed findings']) {
            assert.include(byType, `"${label}"`);
        }
        assert.include(byType, 'DetailTotal = countif(not(IsRecommendation))');
        assert.include(byType, '| where Total > 0');
    });

    it('drills into one finding group without a row-limit selector or stale cross-group details', () => {
        const parameters = find('findings_search').content.parameters;
        assert.notInclude(parameters.map(parameter => parameter.name), 'FindingLimit');
        assert.equal(find('finding_group_search').content.parameters[0].name, 'FindingGroupSearch');
        const group = find('finding_groups').content;
        assert.equal(group.exportFieldName, 'FindingGroup');
        assert.equal(group.exportParameterName, 'SelectedFindingGroup');
        assert.equal(group.exportDefaultValue, '');
        assert.equal(group.visualization, 'tiles');
        assert.include(group.query, 'Recommendations = countif');
        assert.include(group.query, 'DetailedFindings = countif');
        assert.match(group.query, /\|\s*take\s+100\b/);
        for (const name of ['finding_group_completeness', 'finding_groups']) {
            const query = find(name).content.query;
            assert.include(query, 'FindingGroup contains "{FindingGroupSearch:escape}"');
            assert.isBelow(query.indexOf('FindingGroup contains'), query.indexOf('| summarize'));
        }
        assert.include(find('finding_group_completeness').content.query, 'Count > 100');
        assert.include(find('finding_group_completeness').content.query, 'first 100 groups');
        assert.deepEqual(find('finding_group_selection_prompt').conditionalVisibility, {
            parameterName: 'SelectedFindingGroup', comparison: 'isEqualTo', value: ''
        });
        for (const name of ['findings_completeness', 'all_recommendations', 'detailed_findings',
            'selected_recommendation_context', 'selected_finding_context']) {
            const content = find(name).content;
            assert.include(content.query, '== "{SelectedFindingGroup:escape}"', name);
            assert.include(content.query, 'contains "{FindingGroupSearch:escape}"', name);
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
        }
        for (const name of ['all_recommendations', 'detailed_findings']) {
            const item = find(name);
            assert.include(item.content.query, '| take 100');
            assert.equal(item.content.visualization, 'tiles');
            assert.deepEqual(item.conditionalVisibility, {
                parameterName: 'SelectedFindingGroup', comparison: 'isNotEqualTo', value: ''
            });
        }
        assert.include(find('findings_completeness').content.query, 'DisplayLimit = 100');
    });

    it('searches and counts all matching instances before the single-select card limit', () => {
        const instance = find('query - 30').content;
        const count = find('attack_path_instance_completeness').content;
        assert.include(instance.title, 'select one');
        assert.equal(instance.exportFieldName, 'apId');
        assert.equal(instance.exportParameterName, 'apId');
        assert.notProperty(instance, 'exportParameters');
        assert.equal(find('attack_path_instance_search').content.parameters[0].name, 'AttackPathInstanceSearch');
        assert.include(instance.query, 'name contains "{AttackPathInstanceSearch:escape}"');
        assert.include(instance.query, 'tostring(properties.description) contains "{AttackPathInstanceSearch:escape}"');
        assert.isBelow(instance.query.indexOf('{AttackPathInstanceSearch:escape}'), instance.query.indexOf('| take 100'));
        assert.match(instance.query, /\|\s*take\s+100\b/);
        assert.equal(instance.query.split('| project Attack_Path, apId = name')[0], count.query.split('| count')[0]);
        assert.include(count.query, 'Count > 100');
        assert.include(count.query, 'Only the first 100 are shown');
        assert.equal(count.visualization, 'card');
        assert.deepEqual(count.crossComponentResources, instance.crossComponentResources);
        for (const name of ['selected_attack_path', 'attack_path_affected_resources',
            'attack_path_entity_selection', 'attack_path_graph']) {
            const query = find(name).content.query;
            assert.include(query, 'name contains "{AttackPathInstanceSearch:escape}"', name);
            assert.include(query, 'tostring(properties.description) contains "{AttackPathInstanceSearch:escape}"', name);
        }
    });

    it('uses single-select cards for every drilldown and removes unused selection exports', () => {
        for (const name of ['attack_path_list_summary', 'query - 30', 'recommendation_assignment_status',
            'finding_groups', 'all_recommendations', 'detailed_findings', 'attack_path_risk_categories',
            'attack_path_resource_type', 'attack_path_entity_selection']) {
            const content = find(name).content;
            assert.equal(content.visualization, 'tiles', name);
            assert.isString(content.exportParameterName, name);
            assert.isString(content.exportFieldName, name);
            assert.notProperty(content, 'exportParameters', name);
        }
        assert.notProperty(find('attack_path_affected_resources').content, 'exportParameterName');
        assert.isFalse(items.some(({ item }) =>
            ['recommendation_records_table_group', 'detailed_finding_records_table_group'].includes(item.name)));
    });

    it('uses compact resource labels and hides finding details until a finding is selected', () => {
        for (const name of ['all_recommendations', 'detailed_findings']) {
            const content = find(name).content;
            assert.include(content.query, 'GitHubOwner');
            assert.include(content.query, 'strcat(GitHubOwner, "/", GitHubRepo)');
            assert.include(content.query, 'substring(ResourceLabel, 0, 120)');
            assert.include(content.query, 'Resource not reported');
            assert.notInclude(content.query, '" | Record: "');
            assert.notProperty(content.tileSettings, 'bottomContent');
        }
        assert.equal(find('all_recommendations').content.exportFieldName, 'AssessmentId');
        assert.equal(find('detailed_findings').content.exportFieldName, 'FindingId');
        assert.deepEqual(find('selected_finding_details').conditionalVisibility, {
            parameterName: 'SelectedFindingId', comparison: 'isNotEqualTo', value: ''
        });
        assert.isFalse(items.some(({ item }) => item.name === 'selected_finding_details_prompt'));
    });

    it('retains native and legacy IDs and labels workspace-only findings accurately', () => {
        for (const name of ['all_recommendations', 'detailed_findings',
            'selected_recommendation_context', 'selected_finding_context']) {
            const query = find(name).content.query;
            assert.include(query, 'tostring(properties.resourceDetails.NativeResourceId)', name);
            assert.include(query, 'tostring(properties.resourceDetails.nativeResourceId)', name);
            assert.include(query, 'tostring(properties.resourceDetails.AzureResourceId)', name);
            assert.isBelow(query.indexOf('tostring(properties.resourceDetails.nativeResourceId)'),
                query.indexOf('tostring(properties.resourceDetails.AzureResourceId)'), name);
        }
        for (const name of ['detailed_findings', 'selected_finding_context']) {
            const query = find(name).content.query;
            assert.include(query, 'iff(isnotempty(tostring(properties.resourceDetails.workspaceId))', name);
            assert.include(query, 'strcat("Workspace: ", tostring(properties.resourceDetails.workspaceId))', name);
            assert.isBelow(query.indexOf('tostring(properties.resourceDetails.AzureResourceId)'),
                query.indexOf('tostring(properties.resourceDetails.workspaceId)'), name);
        }
        assert.include(find('detailed_findings').content.query, 'ResourceId startswith "Workspace: "');
        const detail = find('selected_finding_context').content.query;
        assert.include(detail, '"Reported workspace (not affected resource)"');
        assert.include(detail, 'tostring(properties.metadata.description), tostring(properties.status.description), "Not reported"');
    });

    it('declares selection parameters as global before links clear or change them', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        const defaults = {
            Attack_Path: 'All',
            apId: '',
            SelectedRecommendationKey: '',
            SelectedFindingGroup: '',
            SelectedEntityType: '',
            SelectedAttackEntity: '',
            SelectedAttackRisk: 'All',
            ShowAdditionalInformation: 'On'
        };
        for (const [name, value] of Object.entries(defaults)) {
            const parameter = parameters.find(candidate => candidate.name === name);
            assert.exists(parameter, name);
            assert.isTrue(parameter.isGlobal, name);
            assert.isTrue(parameter.isHiddenWhenLocked, name);
            assert.equal(parameter.value, value, name);
        }
        for (const name of ['clear_attack_path_risk', 'clear_entity_type', 'clear_recommendation_selection',
            'clear_finding_group', 'additional_information_toggle']) {
            for (const link of find(name).content.links) {
                assert.equal(link.linkTarget, 'parameter');
                assert.property(defaults, link.cellValue);
                if (name !== 'additional_information_toggle') assert.equal(link.subTarget, defaults[link.cellValue]);
            }
        }
        assert.isFalse(items.some(({ item }) => item.name === 'clear_attack_path_selections'));
    });

    it('uses the same eligible attack-path grouping for the total and risk breakdown', () => {
        const total = find('num_of_attack_path').content.query;
        const risk = find('attack_path_risk_categories').content.query;
        const prefix = total.split('| summarize AttackPaths = count()')[0];
        assert.include(prefix, 'coalesce(tostring(properties.correlationId), tostring(properties.attackPathId), name)');
        assert.include(prefix, '| summarize RiskRank = max(RiskRank) by GroupId');
        assert.isBelow(prefix.indexOf('| where mapVersion =='), prefix.indexOf('| summarize RiskRank = max(RiskRank)'));
        assert.isBelow(prefix.indexOf('| summarize RiskRank = max(RiskRank)'), prefix.indexOf('| where RiskRank > 0'));
        assert.isTrue(risk.startsWith(prefix));
        assert.include(find('attack_path_resource_type').content.title.toLowerCase(), 'entity types');
        assert.include(find('attack_path_resource_type').content.query, '| distinct nodeName, nodeType');
        for (const name of ['attack_path_list_summary', 'query - 30', 'selected_attack_path',
            'attack_path_affected_resources', 'attack_path_graph', 'attack_path_entity_selection']) {
            const query = find(name).content.query;
            assert.include(query, '| summarize GroupRank = max(RiskRank) by GroupId', name);
            assert.include(query, '"{SelectedAttackRisk:escape}" == "All" or GroupRisk', name);
        }
        assert.isFalse(items.some(({ item }) => ['query - 24', 'query - 25'].includes(item.name)));
    });

    it('allows optional guidance to be turned off without hiding headings or selection prompts', () => {
        const toggle = find('additional_information_toggle').content.links;
        assert.deepEqual(toggle.map(link => link.subTarget), ['On', 'Off']);
        for (const name of ['cspm_overview_guidance', 'attack_path_risk_filter_guidance',
            'attack_path_entity_guidance', 'all_findings_guidance', 'selected_recommendation_guidance',
            'selected_finding_guidance']) {
            const entry = items.find(({ item }) => item.name === name);
            assert.isTrue(entry.ancestors.some(parent =>
                parent.conditionalVisibility?.parameterName === 'ShowAdditionalInformation' &&
                parent.conditionalVisibility.value === 'On'), name);
        }
        for (const name of ['all_findings_guidance_heading', 'attack_path_resource_selection_prompt',
            'selected_attack_entity_prompt']) {
            const entry = items.find(({ item }) => item.name === name);
            assert.exists(entry, name);
            assert.isFalse(entry.ancestors.some(parent =>
                parent.conditionalVisibility?.parameterName === 'ShowAdditionalInformation'), name);
        }
    });

    it('investigates reported Azure resources and exact-ID active alerts without matching names', () => {
        const resources = find('attack_path_affected_resources').content;
        const cards = find('attack_path_entity_selection').content;
        const alerts = find('selected_attack_entity_alerts').content;
        const alertsPanel = find('attack_path_entity_alerts_panel');
        assert.deepEqual(alertsPanel.conditionalVisibility, {
            parameterName: 'apId', comparison: 'isNotEqualTo', value: ''
        });
        assert.include(alertsPanel.content.items.map(item => item.name), 'selected_attack_entity_prompt');
        assert.include(alertsPanel.content.items.map(item => item.name), 'selected_attack_entity_alerts');
        assert.equal(find('attack_path_entity_search').content.parameters[0].name, 'AttackEntitySearch');
        for (const field of ['EntityName', 'EntityType', 'EntityInternalId', 'ResourceId']) {
            assert.include(cards.query, `${field} contains "{AttackEntitySearch:escape}"`);
        }
        assert.notMatch(cards.query, /\|\s*take\s+100\b/);
        assert.isTrue(resources.gridSettings.filter);
        const resourceLink = resources.gridSettings.formatters.find(f => f.columnMatch === 'ResourceId');
        assert.equal(resourceLink.formatOptions.linkTarget, 'Resource');
        assert.isTrue(resourceLink.formatOptions.showIcon);
        assert.notProperty(resourceLink.formatOptions, 'linkLabel');
        for (const content of [resources, cards, alerts]) {
            assert.include(content.query, 'tostring(Entity.entityIdentifiers.azureResourceId)');
        }
        assert.include(resources.query, 'EntityInternalId startswith "/subscriptions/"');
        assert.include(resources.query, 'EntityJson');
        assert.include(resources.query, '| mv-expand Entity = properties.graphComponent.entities limit 2000');
        assert.notInclude(resources.query, 'join kind=leftouter');
        const entityDetails = resources.gridSettings.formatters.find(f => f.columnMatch === 'EntityJson');
        assert.equal(entityDetails.formatter, 1);
        assert.equal(entityDetails.formatOptions.linkTarget, 'CellDetails');
        assert.isTrue(entityDetails.formatOptions.linkIsContextBlade);
        const path = find('selected_attack_path').content.query;
        assert.include(path, 'url_encode_component(tostring(properties.attackPathType))');
        assert.include(path, 'url_encode_component(tostring(properties.displayName))');
        assert.include(path, 'url_encode_component(name)');
        assert.include(find('attack_path_entities').content.query, 'url_encode_component(PathName)');
        assert.equal(cards.exportParameterName, 'SelectedAttackEntity');
        assert.include(cards.query, '"risk", "{SelectedAttackRisk:escape}"');
        assert.include(cards.query, '"path", name');
        assert.include(cards.query, '"instanceSearch", "{AttackPathInstanceSearch:escape}"');
        assert.include(cards.query, '"entitySearch", "{AttackEntitySearch:escape}"');
        assert.notMatch(alerts.query, /^\s*let\s/i);
        assert.lengthOf(alerts.query.match(/\| extend selected = parse_json\("\{SelectedAttackEntity:escape\}"\)/g), 2);
        assert.include(alerts.query, 'tostring(Identifier.AzureResourceId) =~ tostring(selected.resource)');
        assert.include(alerts.query, 'tostring(selected.path) == "{apId:escape}"');
        assert.include(alerts.query, 'tostring(selected.risk) == "{SelectedAttackRisk:escape}"');
        assert.include(alerts.query, 'tostring(selected.type) == "{Attack_Path:escape}"');
        assert.include(alerts.query, 'tostring(selected.["search"]) == "{AttackPathSearch:escape}"');
        assert.include(alerts.query, 'tostring(selected.instanceSearch) == "{AttackPathInstanceSearch:escape}"');
        assert.include(alerts.query, 'tostring(selected.entitySearch) == "{AttackEntitySearch:escape}"');
        assert.include(alerts.query, 'tostring(SelectedPath.description) contains "{AttackPathInstanceSearch:escape}"');
        assert.include(alerts.query, 'isnotempty(tostring(selected.resource))');
        assert.include(alerts.query, 'SelectedPaths = make_list_if(properties, name == "{apId:escape}", 2000)');
        assert.include(alerts.query, 'GroupRank = max(RiskRank)');
        assert.include(alerts.query, 'tostring(Entity.entityInternalId) == tostring(selected.entity)');
        assert.include(alerts.query, 'ResourceId =~ tostring(selected.resource)');
        assert.include(alerts.query, 'tostring(properties.AlertUri)');
        assert.include(alerts.query, 'TimeGenerated = tostring(properties.TimeGeneratedUtc)');
        assert.include(alerts.query, '| order by todatetime(TimeGenerated) desc');
        assert.include(alerts.query, '| take 250');
        const alertLink = alerts.gridSettings.formatters.find(f => f.columnMatch === 'AlertUrl');
        assert.equal(alertLink.formatter, 7);
        assert.equal(alertLink.formatOptions.linkTarget, 'Url');
    });

    it('summarizes subscription plans without dropping additional workloads and lists DevOps connectors separately', () => {
        const matrix = find('defender_plans_by_subscription').content;
        assert.include(matrix.query, '| summarize Plans = make_bag(pack(name, PlanDetail)) by subscriptionId');
        assert.include(matrix.query, 'bag_remove_keys(Plans');
        assert.include(matrix.query, 'CloudPosture = tostring(Plans.CloudPosture)');
        assert.include(matrix.query, 'properties.resourcesCoverageStatus');
        assert.equal(find('all_plan_detail_group').content.loadType, 'explicit');
        const connectors = find('devops_connectors');
        assert.equal(connectors.conditionalVisibility.value, 'main');
        assert.include(connectors.content.query, 'microsoft.security/securityconnectors');
        assert.include(connectors.content.query, '"AzureDevOps", "Github", "Gitlab"');
        assert.include(connectors.content.query, 'tostring(properties.offerings)');
        assert.notInclude(connectors.content.query, 'securescore');
        assert.include(find('devops_connector_guidance').content.json, 'does not calculate a separate connector score');
        const repos = find('devops_repositories').content;
        assert.include(repos.query, 'properties.repoUrl');
        assert.include(repos.query, '| take 1000');
        assert.equal(repos.gridSettings.formatters.find(f => f.columnMatch === 'RepositoryUrl').formatter, 7);
        assert.equal(find('devops_repository_group').content.loadType, 'explicit');
        assert.include(find('subscription_secure_scores').content.query, 'ScoreScopeId = extract');
        for (const [name, column] of [['devops_connectors', 'Offerings'],
            ['defender_plans_by_subscription', 'OtherPlans']]) {
            const formatter = find(name).content.gridSettings.formatters.find(f => f.columnMatch === column);
            assert.equal(formatter.formatter, 1);
            assert.equal(formatter.formatOptions.linkTarget, 'CellDetails');
            assert.isTrue(formatter.formatOptions.linkIsContextBlade);
        }
    });

    it('keeps CSPM coverage separate from the optional all-plan and subplan inventory', () => {
        const cspm = find('mdc_plans_enabled').content.query;
        const allPlans = find('all_defender_plan_configurations').content.query;
        assert.include(cspm, 'name =~ "CloudPosture"');
        assert.include(cspm, 'Coverage =~ "PartiallyCovered"');
        assert.notInclude(cspm, 'SubPlan');
        assert.include(allPlans, 'SubPlan = tostring(properties.subPlan)');
        assert.equal(find('all_defender_plans_group').content.loadType, 'explicit');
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

    it('keeps queries inside Resource Graph join, union, and expansion limits', () => {
        items.filter(({ item }) => item.type === 3 && item.content.queryType === 1)
            .forEach(({ item }) => {
                assert.isAtMost((item.content.query.match(/\|\s*mv-expand\b/g) || []).length, 3, item.name);
                assert.isAtMost((item.content.query.match(/\|\s*(?:join|union)\b/gi) || []).length, 3, item.name);
                const rightTables = [...item.content.query.matchAll(/\|\s*join\s+(?:kind\s*=\s*\w+\s*)?(?:\(\s*)?(\w+)/gi)]
                    .map(match => match[1].toLowerCase());
                assert.equal(rightTables.length, new Set(rightTables).size, item.name);
            });
    });

    it('orders subscription scores by lowest secure score before display', () => {
        const content = find('subscription_secure_scores').content;
        assert.include(content.query, '| order by secScore asc nulls last, subscriptionId asc, env asc');
        assert.deepEqual(content.sortBy, [{ itemKey: 'secScore', sortOrder: 1 }]);
        assert.include(content.gridSettings.labelSettings.find(l => l.columnId === 'secScore').label, '%');
    });
});

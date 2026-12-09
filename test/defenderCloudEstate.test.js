const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');
const Validator = require('jsonschema').Validator;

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
    const resolve = (overrides = {}) => {
        const values = {};
        for (const p of find('wkbk_main_param').content.parameters) {
            if (!p.criteriaData || (!p.name.startsWith('EstateActive') && p.name !== 'EstateIncidentScopeReady')) {
                values[p.name] = overrides[p.name] ?? p.value;
                continue;
            }
            assert.notProperty(p, 'query', p.name);
            assert.equal(p.criteriaData.at(-1).criteriaContext.operator, 'Default', p.name);
            const rule = p.criteriaData.map(row => row.criteriaContext).find(row =>
                row.operator === 'Default' ||
                (row.operator === 'is Empty' && (values[row.leftOperand] == null ||
                    values[row.leftOperand] === '' ||
                    (Array.isArray(values[row.leftOperand]) && values[row.leftOperand].length === 0))) ||
                (row.operator === '==' && row.rightValType === 'static' &&
                    values[row.leftOperand] === row.rightVal));
            if (rule.resultValType === 'param') assert.property(values, rule.resultVal);
            values[p.name] = rule.resultValType === 'param' ? values[rule.resultVal] : rule.resultVal;
        }
        return values;
    };
    const shown = (item, values) => {
        const condition = item.conditionalVisibility;
        if (!condition) return true;
        if (condition.comparison === 'isEqualTo') return values[condition.parameterName] === condition.value;
        assert.equal(condition.comparison, 'isNotEqualTo');
        return values[condition.parameterName] !== condition.value;
    };
    const eligible = (entry, values) => [...entry.ancestors, entry.item].every(item => shown(item, values));

    it('conforms to the workbook schema after source integration', () => {
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        const errors = new Validator().validate(workbook, schema).errors;
        assert.deepEqual(errors.map(error => error.stack), []);
    });

    it('uses a shared subscription scope and preserves the source selection controls', () => {
        const parameters = entries.filter(({ item }) => item.type === 9)
            .flatMap(({ item }) => item.content.parameters);
        assert.equal(parameters.filter(p => p.type === 6 && p.name === 'subscriptions').length, 1);
        const subscriptions = parameters.find(p => p.name === 'subscriptions');
        assert.isTrue(subscriptions.isRequired);
        assert.isTrue(subscriptions.multiSelect);
        assert.equal(subscriptions.defaultValue, 'value::all');
        assert.deepEqual(subscriptions.value, ['value::all']);
        assert.include(subscriptions.typeSettings.additionalResourceOptions, 'value::all');
        assert.isTrue(subscriptions.typeSettings.includeAll);
        assert.notInclude(parameters.map(p => p.name), 'Subscriptions');
        assert.notInclude(parameters.map(p => p.name), 'Subscription');
        assert.equal(new Set(parameters.map(p => p.name)).size, parameters.length);
        assert.equal(parameters.find(p => p.name === 'EstateSection').value, 'score');
        assert.equal(parameters.find(p => p.name === 'ShowAdditionalInformation').value, 'On');
        assert.notMatch(JSON.stringify(workbook), /\{(?:Subscription|Subscriptions)(?=[:}])/);
        for (const name of ['subscription_secure_scores', 'queryAzure', 'ComplianceCoverage']) {
            assert.deepEqual(find(name).content.crossComponentResources, ['{subscriptions}'], name);
        }
        assert.deepEqual(workbook.fallbackResourceIds, ['Azure Monitor']);
    });

    it('prioritizes SOC and assurance workspaces and loads reference panes on demand', () => {
        assert.deepEqual(find('estate_workspaces').content.links.map(link => link.subTarget),
            ['executive', 'soc', 'response', 'governance', 'manager', 'diagnostics']);
        assert.deepEqual(find('estate_cost_workspace').conditionalVisibility,
            { parameterName: 'EstateActiveCoverageView', comparison: 'isEqualTo', value: 'cost' });
        assert.deepEqual(find('estate_governance_sections').content.links.map(link => link.subTarget),
            ['connectors', 'devops', 'software', 'easm', 'coverage', 'compliance', 'zerotrust', 'plans', 'cost']);
        const links = find('estate_sections').content.links;
        assert.deepEqual(links.map(link => link.subTarget),
            ['score', 'alerts', 'attackpath', 'findings', 'assessment']);
        for (const [name, tab] of [
            ['estate_alerts', 'alerts'], ['estate_attack_paths', 'attackpath'], ['estate_remediation', 'assessment'],
            ['estate_findings', 'findings'], ['estate_score_workspace', 'score']
        ]) {
            const item = find(name);
            assert.deepEqual(item.conditionalVisibility,
                { parameterName: 'EstateSection', comparison: 'isEqualTo', value: tab });
        }
        assert.include(entries.find(({ item }) => item.name === 'estate_score_workspace')
            .ancestors.map(item => item.name), 'estate_soc_workspace');
        for (const name of ['estate_coverage', 'estate_compliance', 'estate_cspm_diagnostics',
            'estate_devops_evidence', 'estate_cost_workspace']) {
            assert.equal(find(name).content.loadType, 'explicit', name);
        }
        assert.deepEqual(find('estate_attack_views').content.links.map(link => link.subTarget),
            ['hunt', 'resources', 'graph']);
        assert.deepEqual(find('estate_cost_sections').content.links.map(link => link.subTarget),
            ['summary', 'breakdown', 'serverless', 'api', 'pricing']);
        assert.isFalse(entries.some(({ item }) => item.conditionalVisibility?.parameterName === 'tab'));
    });

    it('moves reported-scope and recommendation-state charts into their destination tabs', () => {
        assert.isFalse(entries.some(({ item }) => item.name === 'estate_posture'));
        const scoreChart = find('subscription_secure_scores');
        assert.equal(scoreChart.content.title, 'Secure score by reported scope - lowest first');
        assert.deepEqual(scoreChart.content.crossComponentResources, ['{subscriptions}']);
        assert.equal(scoreChart.content.visualization, 'table');
        assert.include(entries.find(({ item }) => item === scoreChart).ancestors.map(item => item.name),
            'estate_score_subscriptions');

        const recommendations = find('estate_remediation_recommendations');
        const chart = recommendations.content.items[0];
        assert.equal(chart.name, 'estate_recommendation_states');
        assert.equal(chart.content.visualization, 'piechart');
        assert.deepEqual(chart.content.crossComponentResources, ['{subscriptions}']);
        assert.deepEqual(recommendations.conditionalVisibility, {
            parameterName: 'EstateRemediationView', comparison: 'isEqualTo', value: 'recommendations'
        });
        assert.deepEqual(find('estate_remediation_views').content.links.map(link => link.subTarget),
            ['recommendations', 'governance']);
    });

    it('uses one Hunter assurance tab strip with profile-aware effective selection', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        assert.notInclude(parameters.map(parameter => parameter.name), 'EstateVisibleCoverageView');
        assert.notInclude(parameters.map(parameter => parameter.name), 'EstateVisibleCostView');
        const navigation = find('estate_governance_sections');
        assert.deepEqual(navigation.conditionalVisibility,
            { parameterName: 'EstateProfile', comparison: 'isEqualTo', value: 'hunter' });
        assert.deepEqual(navigation.content.links.map(link => [link.cellValue, link.subTarget]), [
            ['EstateCoverageView', 'connectors'], ['EstateCoverageView', 'devops'],
            ['EstateCoverageView', 'software'], ['EstateCoverageView', 'easm'],
            ['EstateCoverageView', 'coverage'],
            ['EstateCoverageView', 'compliance'], ['EstateCoverageView', 'zerotrust'], ['EstateCoverageView', 'plans'],
            ['EstateCoverageView', 'cost']
        ]);
        for (const [name, view] of [
            ['estate_connector_inventory', 'connectors'], ['estate_devops_evidence', 'devops'],
            ['estate_software_inventory', 'software'], ['estate_external_attack_surface', 'easm'],
            ['estate_compliance', 'compliance'], ['estate_coverage', 'plans']
        ]) {
            assert.deepEqual(find(name).conditionalVisibility,
                { parameterName: 'EstateActiveCoverageView', comparison: 'isEqualTo', value: view }, name);
        }
        assert.deepEqual(find('estate_cost_workspace').conditionalVisibility,
            { parameterName: 'EstateActiveCoverageView', comparison: 'isEqualTo', value: 'cost' });
        assert.equal(find('estate_cost_workspace').content.loadType, 'explicit');
    });

    it('keeps CSPM software inventory distinct from repository SBOM and outside-in EASM', () => {
        const entry = name => entries.find(({ item }) => item.name === name);
        const software = find('estate_software_inventory_controls').content.parameters;
        const easm = find('estate_external_attack_surface_controls').content.parameters[0];
        assert.equal(software.find(p => p.name === 'EstateSoftwareLoad').value, 'Off');
        assert.equal(easm.value, 'Off');
        for (const parameter of [software.find(p => p.name === 'EstateSoftwareLoad'), easm]) {
            assert.deepEqual(JSON.parse(parameter.jsonData).map(option => option.value), ['Off', 'On']);
        }
        assert.equal(find('estate_software_inventory_data').content.loadType, 'explicit');
        assert.equal(find('estate_external_attack_surface_context').content.loadType, 'explicit');
        const hunter = resolve({
            EstateProfile: 'hunter', EstateWorkspace: 'governance', EstateCoverageView: 'software'
        });
        const coverage = entry('estate_software_inventory_coverage');
        assert.isFalse(eligible(coverage, { ...hunter, EstateSoftwareLoad: 'Off' }));
        assert.isTrue(eligible(coverage, { ...hunter, EstateSoftwareLoad: 'On' }));
        for (const name of ['estate_software_inventory_coverage', 'estate_software_inventory_products',
            'estate_software_inventory_rows', 'estate_external_attack_surface_paths']) {
            const item = find(name);
            assert.equal(item.content.queryType, 1, name);
            assert.deepEqual(item.content.crossComponentResources, ['{subscriptions}'], name);
            assert.notMatch(item.content.query, /EasmAsset_CL|Has installed software/i, name);
        }
        const rows = find('estate_software_inventory_rows');
        assert.include(rows.content.query, 'microsoft.security/softwareinventories');
        assert.include(rows.content.query, 'properties.azureVmId');
        assert.include(rows.content.query, '{EstateSoftwareSearch:escape}');
        assert.match(rows.content.query, /\| take 100$/);
        assert.equal(rows.content.gridSettings.rowLimit, 25);
        assert.equal(find('estate_software_inventory_products').content.visualization, 'barchart');
        assert.include(find('estate_software_inventory_coverage').content.query,
            'No software inventory records returned');
        const easmHunter = resolve({
            EstateProfile: 'hunter', EstateWorkspace: 'governance', EstateCoverageView: 'easm'
        });
        const paths = entry('estate_external_attack_surface_paths');
        assert.isFalse(eligible(paths, { ...easmHunter, EstateEasmContextLoad: 'Off' }));
        assert.isTrue(eligible(paths, { ...easmHunter, EstateEasmContextLoad: 'On' }));
        assert.isFalse(eligible(paths, { ...hunter, EstateEasmContextLoad: 'On' }));
        assert.include(paths.item.content.query, 'not distinct externally exposed assets');
        assert.include(find('estate_software_inventory_guidance').content.json, 'Cloud Security Explorer');
        assert.include(find('estate_external_attack_surface_guidance').content.json,
            'no EASM export schema or destination has been validated');
    });

    it('hides cost planning outside Assurance even when the cost tab remains selected', () => {
        const cost = entries.find(({ item }) => item.name === 'estate_cost_workspace');
        const scope = cost.ancestors.find(item => item.name === 'estate_cost_workspace_scope');
        assert.exists(scope);
        assert.deepEqual(scope.conditionalVisibility,
            { parameterName: 'EstateActiveWorkspace', comparison: 'isEqualTo', value: 'governance' });
        assert.deepEqual(cost.item.conditionalVisibility,
            { parameterName: 'EstateActiveCoverageView', comparison: 'isEqualTo', value: 'cost' });
        for (const workspace of ['executive', 'score', 'soc', 'response', 'zerotrust', 'governance']) {
            for (const view of ['connectors', 'devops', 'compliance', 'plans', 'settings', 'cost']) {
                const values = { EstateActiveWorkspace: workspace, EstateActiveCoverageView: view };
                const visible = [scope, cost.item].every(item =>
                    values[item.conditionalVisibility.parameterName] === item.conditionalVisibility.value);
                assert.equal(visible, workspace === 'governance' && view === 'cost', `${workspace}/${view}`);
            }
        }
        assert.equal(cost.item.content.loadType, 'explicit');
    });

    it('opens full compliance for Manager without inheriting Hunter-only Assurance panels', () => {
        assert.include(find('estate_manager_workspaces').content.links.map(l => l.subTarget), 'governance');
        for (const hunterTab of ['connectors', 'devops', 'coverage', 'compliance', 'zerotrust', 'plans', 'cost']) {
            for (const profile of ['manager', 'executive']) {
                const values = resolve({
                    EstateProfile: profile, EstateWorkspace: 'governance',
                    EstateManagerWorkspace: 'governance', EstateCoverageView: hunterTab
                });
                assert.equal(values.EstateActiveCoverageView, profile === 'manager' ? 'compliance' : 'none');
                for (const name of ['estate_compliance', 'estate_connector_inventory', 'estate_coverage',
                    'estate_devops_evidence', 'estate_cost_workspace', 'estate_manager_coverage']) {
                    const entry = entries.find(e => e.item.name === name);
                    assert.equal(eligible(entry, values), profile === 'manager' && name === 'estate_compliance',
                        `${profile}/${hunterTab}/${name}`);
                }
            }
        }
    });

    it('shows Coverage & compliance only in the selected Assurance tab for either technical profile', () => {
        assert.notInclude(find('estate_manager_views').content.links.map(link => link.subTarget), 'coverage');
        const names = ['estate_manager_reporting', 'estate_manager_standards', 'estate_manager_connectors'];
        for (const [profile, workspace, tabs, selector] of [
            ['hunter', 'EstateWorkspace', 'estate_governance_sections', 'EstateCoverageView'],
            ['manager', 'EstateManagerWorkspace', 'estate_manager_assurance_sections', 'EstateManagerCoverageView']
        ]) {
            const link = find(tabs).content.links.find(option => option.subTarget === 'coverage');
            assert.equal(link.cellValue, selector);
            assert.equal(link.linkLabel, 'Coverage & compliance');
            const state = { EstateProfile: profile, [workspace]: 'governance', [selector]: 'coverage' };
            for (const name of names) {
                const entry = entries.find(({ item }) => item.name === name);
                assert.isTrue(eligible(entry, resolve({ ...state, ShowAiPrompts: 'Off' })), name);
                assert.isFalse(eligible(entry, resolve({ ...state, [workspace]: 'manager', EstateManagerView: 'coverage' })), name);
                assert.isFalse(eligible(entry, resolve({ ...state, [selector]: 'compliance' })), name);
            }
        }
    });

    it('charts connector records by environment without treating provisioning state as coverage', () => {
        for (const name of ['estate_company_connectors', 'estate_manager_connectors']) {
            const content = find(name).content;
            assert.equal(content.visualization, 'barchart', name);
            assert.deepEqual(content.chartSettings, { xAxis: 'Environment', yAxis: ['ConnectorRecords'] });
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
            assert.include(content.query, 'coalesce(tostring(properties.environmentName), "Not reported")');
            assert.include(content.query, '| summarize ConnectorRecords = count() by Environment');
            assert.include(content.query, '| order by ConnectorRecords desc, Environment asc\n| take 100');
            assert.notInclude(content.query, 'provisioningState');
            assert.include(content.title, 'top 100');
        }
    });

    it('shows the Zero Trust evidence and prompt only in the selected Assurance tab', () => {
        const chart = entries.find(({ item }) => item.name === 'estate_zt_chart');
        const prompt = entries.find(({ item }) => item.name === 'estate_ai_field_guide_zero_trust');
        for (const [profile, workspace, tab] of [
            ['hunter', 'EstateWorkspace', 'EstateCoverageView'],
            ['manager', 'EstateManagerWorkspace', 'EstateManagerCoverageView']
        ]) {
            const state = { EstateProfile: profile, [workspace]: 'governance', [tab]: 'zerotrust' };
            assert.isTrue(eligible(chart, resolve({ ...state, ShowAiPrompts: 'Off' })));
            assert.isTrue(eligible(prompt, resolve({ ...state, ShowAiPrompts: 'On' })));
            assert.isFalse(eligible(prompt, resolve({ ...state, ShowAiPrompts: 'Off' })));
            assert.isFalse(eligible(chart, resolve({ ...state, [tab]: 'compliance' })));
            assert.isFalse(eligible(chart, resolve({ ...state, [workspace]: 'diagnostics' })));
        }
    });

    it('routes DevOps source evidence to the intended profiles and loads detail tabs lazily', () => {
        const sourceReview = find('estate_devops_source_review');
        const leadership = find('estate_company_devops_source_summary');
        const manager = find('estate_zt_devops_source_summary');
        for (const group of [sourceReview, leadership, manager]) {
            assert.equal(group.content.loadType, 'explicit', group.name);
        }
        const tabs = find('estate_devops_source_tabs').content.links;
        assert.deepEqual(tabs.map(link => link.subTarget), ['posture', 'secrets', 'code', 'dependencies', 'iac']);
        const selectedView = find('wkbk_main_param').content.parameters.find(p => p.name === 'EstateDevopsSourceView');
        assert.isTrue(selectedView.isHiddenWhenLocked);
        assert.equal(selectedView.value, 'posture');
        const hunterValues = resolve({
            EstateProfile: 'hunter', EstateWorkspace: 'governance', EstateCoverageView: 'devops',
            EstateDevopsSourceView: 'code'
        });
        const managerValues = resolve({
            EstateProfile: 'manager', EstateManagerWorkspace: 'governance', EstateManagerCoverageView: 'zerotrust', EstateZeroTrustView: 'devops',
            EstateWorkspace: 'governance', EstateCoverageView: 'devops', EstateDevopsSourceView: 'code'
        });
        const hunterPostureValues = resolve({
            EstateProfile: 'hunter', EstateWorkspace: 'governance', EstateCoverageView: 'devops',
            EstateDevopsSourceView: 'posture'
        });
        const executiveValues = resolve({
            EstateProfile: 'executive', EstateLeadershipView: 'assurance',
            EstateWorkspace: 'governance', EstateCoverageView: 'devops', EstateDevopsSourceView: 'code'
        });
        const entry = name => entries.find(e => e.item.name === name);
        assert.isTrue(eligible(entry('estate_devops_source_review'), hunterValues));
        assert.isFalse(eligible(entry('estate_devops_source_review'), managerValues));
        assert.isFalse(eligible(entry('estate_devops_source_review'), executiveValues));
        assert.isTrue(eligible(entry('estate_zt_devops_source_summary'), managerValues));
        assert.isTrue(eligible(entry('estate_company_devops_source_summary'), executiveValues));
        for (const name of ['estate_company_devops_source_high_risk', 'estate_company_devops_source_ghas_coverage']) {
            assert.isTrue(eligible(entry(name), executiveValues), name);
        }
        for (const name of ['estate_zt_devops_source_high_risk', 'estate_zt_devops_source_ghas_coverage']) {
            assert.isTrue(eligible(entry(name), managerValues), name);
        }
        for (const name of ['estate_devops_source_high_risk', 'estate_devops_source_ghas_coverage']) {
            assert.isTrue(eligible(entry(name), hunterPostureValues), name);
            assert.isFalse(eligible(entry(name), hunterValues), name);
            assert.isFalse(eligible(entry(name), managerValues), name);
            assert.isFalse(eligible(entry(name), executiveValues), name);
        }
        assert.isTrue(eligible(entry('estate_zt_devops_source_summary'), resolve({
            EstateProfile: 'hunter', EstateWorkspace: 'governance', EstateCoverageView: 'zerotrust', EstateZeroTrustView: 'devops'
        })));
        assert.isTrue(eligible(entry('estate_company_devops_source_summary'), resolve({
            EstateProfile: 'hunter', EstateWorkspace: 'executive', EstateExecutiveView: 'assurance'
        })));
        const detailTabs = [
            ['posture', 'estate_devops_source_posture'], ['secrets', 'estate_devops_source_secrets'],
            ['code', 'estate_devops_source_code'], ['dependencies', 'estate_devops_source_dependencies'],
            ['iac', 'estate_devops_source_iac']
        ];
        for (const [selected] of detailTabs) {
            const values = resolve({
                EstateProfile: 'hunter', EstateWorkspace: 'governance',
                EstateCoverageView: 'devops', EstateDevopsSourceView: selected
            });
            for (const [tab, name] of detailTabs) {
                assert.equal(find(name).content.loadType, 'lazy');
                assert.equal(eligible(entry(name), values), tab === selected, `${selected}/${name}`);
            }
        }
        const stale = resolve({
            EstateProfile: 'hunter', EstateWorkspace: 'governance',
            EstateCoverageView: 'devops', EstateDevopsSourceView: 'unrecognized'
        });
        for (const [, name] of detailTabs) assert.isFalse(eligible(entry(name), stale), name);
        assert.equal(find('estate_devops_source_guide_information').conditionalVisibility.parameterName,
            'ShowAiPrompts');
    });

    it('defaults to technical Security Hunter and replaces appendix controls with one global profile', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        const profile = parameters.find(p => p.name === 'EstateProfile');
        assert.isTrue(profile.isGlobal);
        assert.isTrue(profile.isRequired);
        assert.equal(profile.value, 'hunter');
        assert.notMatch(JSON.stringify(workbook), /EstateAppendix|estate_appendix_|Show executive appendix/i);
        assert.equal(parameters.find(p => p.name === 'EstateWorkspace').value, 'executive');
        assert.equal(parameters.find(p => p.name === 'EstateActiveWorkspace').value, 'executive');
        assert.equal(parameters.find(p => p.name === 'EstateExecutiveView').value, 'briefing');
        assert.equal(parameters.find(p => p.name === 'EstateReviewSubscription').value, 'All');
        const workspaces = parameters.find(p => p.name === 'EstateLogAnalyticsWorkspaces');
        assert.isTrue(workspaces.isGlobal);
        assert.isFalse(workspaces.isRequired);
        assert.isTrue(workspaces.multiSelect);
        assert.equal(workspaces.type, 2);
        assert.include(workspaces.query, 'selected = true');
        assert.include(workspaces.query, '| take 100');
        assert.include(workspaces.query, 'substring(name, strlen(name) - 6, 6)');
        assert.include(workspaces.query, 'substring(subscriptionId, 0, 8)');
        assert.deepEqual(workspaces.crossComponentResources, ['{subscriptions}']);
        assert.include(workspaces.query, '"value::all" in~ (dynamic([{subscriptions}]))');
        assert.include(workspaces.query, 'subscriptionId in~ (dynamic([{subscriptions}]))');
        assert.include(workspaces.query, 'strcat("/subscriptions/", subscriptionId) in~ (dynamic([{subscriptions}]))');
        assert.deepEqual(workspaces.typeSettings.additionalResourceOptions, ['value::all']);
        assert.isTrue(workspaces.typeSettings.includeAll);
        assert.notProperty(workspaces.typeSettings, 'selectAllValue');
        assert.include(workspaces.description, 'clear the selection for None');
        assert.include(workspaces.description, 'Long workspace names are abbreviated');
        assert.deepEqual(find('estate_company_views').content.links.map(link => link.subTarget),
            ['briefing', 'priorities', 'incidents', 'assurance', 'zerotrust']);
        const executive = entries.filter(({ ancestors }) => ancestors.some(a => a.name === 'estate_executive_workspace'));
        for (const { item } of executive.filter(({ item }) => item.type === 3)) {
            assert.deepEqual(item.content.crossComponentResources, item.content.queryType === 0 ?
                ['{EstateLogAnalyticsWorkspaces}'] : ['{subscriptions}'], item.name);
        }
    });

    it('requires both subscription and workspace selections for incident queries', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        const guard = parameters.find(p => p.name === 'EstateIncidentScopeReady');
        assert.deepEqual(guard.criteriaData.map(row => [row.criteriaContext.leftOperand,
            row.criteriaContext.operator, row.criteriaContext.resultVal]), [
            ['subscriptions', 'is Empty', 'no'],
            ['EstateLogAnalyticsWorkspaces', 'is Empty', 'no'],
            [undefined, 'Default', 'yes']
        ]);
        for (const [subscriptions, workspaces, ready] of [
            [[], '', 'no'],
            [[], '/subscriptions/a/resourceGroups/g/providers/Microsoft.OperationalInsights/workspaces/w', 'no'],
            [['a'], '', 'no'],
            [['a'], '/subscriptions/a/resourceGroups/g/providers/Microsoft.OperationalInsights/workspaces/w', 'yes'],
            [['value::all'], '/subscriptions/a/resourceGroups/g/providers/Microsoft.OperationalInsights/workspaces/w', 'yes']
        ]) {
            assert.equal(resolve({ subscriptions, EstateLogAnalyticsWorkspaces: workspaces }).EstateIncidentScopeReady,
                ready);
        }
    });

    it('keeps workspace navigation in the profile tabs instead of duplicate bottom tab strips', () => {
        for (const workspace of ['estate_executive_workspace', 'estate_zero_trust_workspace']) {
            const duplicateTabs = entries.filter(({ item, ancestors }) =>
                ancestors.some(parent => parent.name === workspace) && item.type === 11 &&
                item.content.style === 'tabs' && item.content.links.some(link =>
                    link.linkTarget === 'parameter' &&
                    ['EstateWorkspace', 'EstateManagerWorkspace'].includes(link.cellValue)));
            assert.isEmpty(duplicateTabs, workspace);
        }
        assert.includeMembers(find('estate_workspaces').content.links.map(link => link.subTarget),
            ['soc', 'response', 'governance']);
        assert.deepEqual(find('estate_manager_workspaces').content.links.map(link => link.subTarget),
            ['manager', 'response', 'governance', 'diagnostics']);
    });

    it('routes each profile to eligible lazy workspaces and isolates stored Hunter selections', () => {
        const workspaceItems = workbook.items.filter(i =>
            i.conditionalVisibility?.parameterName === 'EstateActiveWorkspace');
        const hunter = { EstateWorkspace: 'executive', EstateExecutiveView: 'priorities',
            EstateReviewSubscription: 'focused-subscription', EstateCoverageView: 'cost' };
        for (const [profile, navigation, target] of [
            ['hunter', 'estate_workspaces', 'EstateWorkspace'],
            ['manager', 'estate_manager_workspaces', 'EstateManagerWorkspace'],
            ['executive', null, null]
        ]) {
            const values = resolve({ ...hunter, EstateProfile: profile });
            assert.equal(shown(find('estate_workspaces'), values), profile === 'hunter');
            assert.equal(shown(find('estate_manager_workspaces'), values), profile === 'manager');
            assert.equal(shown(find('estate_company_subscription_drilldown'), values), profile === 'hunter');
            assert.equal(shown(find('estate_company_plan_reference_gate'), values), profile === 'hunter');
            assert.notInclude(workbook.items, find('estate_scope_summary'));
            const tabs = navigation ? find(navigation).content.links : [{ subTarget: 'executive' }];
            for (const tab of tabs) {
                if (target) assert.equal(tab.cellValue, target);
                const state = target ? resolve({ ...values, [target]: tab.subTarget }) : values;
                const active = workspaceItems.filter(item => shown(item, state));
                assert.deepEqual(active.map(i => i.name), tab.subTarget === 'governance' ?
                    ['estate_governance_workspace', 'estate_cost_workspace_scope'] :
                    [`estate_${tab.subTarget}_workspace`]);
                active.forEach(i => assert.equal(i.content.loadType, 'lazy', i.name));
            }
            assert.equal(values.EstateActiveReviewSubscription, profile === 'hunter' ? 'focused-subscription' : 'All');
            assert.equal(values.EstateActiveExecutiveView, { hunter: 'priorities', executive: 'briefing', manager: 'none' }[profile]);
        }
        for (const [profile, expectedWorkspace, expectedView] of [
            ['hunter', 'executive', 'briefing'],
            ['executive', 'executive', 'briefing'],
            ['manager', 'manager', 'none']
        ]) {
            const state = resolve({ EstateProfile: profile });
            assert.equal(state.EstateActiveWorkspace, expectedWorkspace, profile);
            assert.equal(state.EstateActiveExecutiveView, expectedView, profile);
            assert.isTrue(shown(find(`estate_${expectedWorkspace}_workspace`), state), profile);
        }
        assert.equal(resolve({ EstateProfile: 'hunter', EstateWorkspace: 'soc' }).EstateActiveWorkspace, 'soc');
        assert.equal(resolve({ EstateProfile: 'manager', EstateManagerWorkspace: 'diagnostics' })
            .EstateActiveWorkspace, 'diagnostics');
        assert.equal(resolve({ ...hunter, EstateProfile: 'executive', EstateLeadershipView: 'incidents' })
            .EstateActiveExecutiveView, 'incidents');
        for (const [tab, name] of [
            ['briefing', 'estate_company_briefing'], ['priorities', 'estate_company_actions'],
            ['incidents', 'estate_company_incidents'], ['assurance', 'estate_company_assurance']
        ]) {
            const item = find(name);
            assert.equal(item.content.loadType, 'lazy');
            assert.isTrue(shown(item, resolve({ ...hunter, EstateProfile: 'executive', EstateLeadershipView: tab })));
        }
    });

    it('isolates Diagnostics by workspace, selected subview and profile despite stored Hunter selections', () => {
        const panes = [
            ['estate_scope_summary', 'scope'], ['estate_hunter_resource_search', 'resources'],
            ['estate_zt_diagnostics_view', 'resource'], ['estate_log_diagnostics', 'logs'],
            ['estate_zt_sentinel_view', 'sentinel'],
            ['estate_cspm_diagnostics', 'cspm'], ['estate_diagnostics_exports', 'exports'],
            ['ComplianceOverTimeReadiness', 'compliance']
        ];
        const diagnostics = find('estate_diagnostics_workspace');
        assert.equal(diagnostics.content.loadType, 'lazy');
        assert.deepEqual(find('estate_diagnostics_views').content.links.map(link => link.subTarget),
            panes.map(([, view]) => view));
        assert.deepEqual(find('estate_manager_diagnostics_views').content.links.map(link => link.subTarget),
            ['scope', 'resource', 'logs', 'sentinel', 'compliance']);
        for (const [profile, navigation] of [
            ['hunter', 'estate_diagnostics_views'], ['manager', 'estate_manager_diagnostics_views']
        ]) {
            for (const link of find(navigation).content.links) {
                const state = {
                    EstateProfile: profile, EstateWorkspace: 'diagnostics', EstateManagerWorkspace: 'diagnostics',
                    EstateDiagnosticsView: 'cspm', EstateCoverageView: 'settings', EstateZeroTrustView: 'diagnostics',
                    EstateManagerDiagnosticsView: 'scope', [link.cellValue]: link.subTarget
                };
                const values = resolve(state);
                assert.equal(values.EstateActiveDiagnosticsView, link.subTarget);
                assert.equal(shown(find('estate_diagnostics_views'), values), profile === 'hunter');
                assert.equal(shown(find('estate_manager_diagnostics_views'), values), profile === 'manager');
                for (const [name, view] of panes) {
                    const entry = entries.find(e => e.item.name === name);
                    assert.include(entry.ancestors, diagnostics);
                    assert.equal(eligible(entry, values), link.subTarget === view, `${profile}/${link.subTarget}/${name}`);
                    assert.isFalse(eligible(entry, resolve({ ...state, EstateProfile: 'executive' })), name);
                    assert.isFalse(eligible(entry, resolve({
                        ...state, EstateWorkspace: 'soc', EstateManagerWorkspace: 'manager'
                    })), name);
                }
            }
        }
        for (const { item, ancestors } of entries.filter(e => e.item.type === 3 &&
            e.ancestors.includes(diagnostics))) {
            assert.isTrue(ancestors.some(a => panes.some(([name]) => a.name === name)), item.name);
            assert.isFalse(ancestors.some(a => a.conditionalVisibility?.parameterName === 'ShowAdditionalInformation'), item.name);
        }
        for (const [name] of panes) {
            const pane = find(name);
            const children = entries.filter(e => e.item === pane || e.ancestors.includes(pane));
            const declared = find('wkbk_main_param').content.parameters.concat(
                children.filter(e => e.item.type === 9).flatMap(e => e.item.content.parameters)
            ).map(p => p.name);
            const references = [...JSON.stringify(pane).matchAll(/\{([A-Za-z][A-Za-z0-9_]*)(?=[:}])/g)]
                .map(match => match[1]);
            references.push(...children.filter(e => e.item.conditionalVisibility)
                .map(e => e.item.conditionalVisibility.parameterName));
            for (const reference of new Set(references)) {
                assert.include(declared, reference, `${name} must open without visiting another source page`);
            }
        }
        assert.notInclude(find('estate_zt_views').content.links.map(link => link.subTarget), 'diagnostics');
        assert.notInclude(find('estate_zt_views').content.links.map(link => link.subTarget), 'sentinel');
        assert.notInclude(find('links - 3').content.links.map(link => link.subTarget), 'Readiness');
        assert.isFalse(entries.some(e => e.item.name === 'ReadinessSelectedDetailAction'));
    });

    it('loads only the chosen Log Analytics section after workspace scope validation', () => {
        const pane = find('estate_log_diagnostics');
        const controls = find('estate_log_diagnostics_controls').content.parameters;
        assert.deepEqual(controls.map(parameter => parameter.name),
            ['EstateLogDiagnosticsWorkspace', 'EstateLogDiagnosticsView']);
        const [selection, section] = controls;
        const [validated] = find('estate_log_diagnostics_validate').content.parameters;
        assert.isTrue(selection.isGlobal);
        assert.isTrue(selection.isHiddenWhenLocked);
        assert.equal(selection.value, '');
        assert.deepEqual(validated.crossComponentResources, ['{subscriptions}']);
        assert.include(validated.query, 'type =~ "microsoft.operationalinsights/workspaces"');
        assert.include(validated.query, 'subscriptionId in~ (dynamic([{subscriptions}]))');
        assert.include(validated.query, `where id =~ "{${selection.name}:escape}"`);
        assert.include(validated.query, 'iff(Matches == 1, tostring(Ids[0]), "")');
        const inventory = find('estate_log_diagnostics_inventory').content;
        const count = find('estate_log_diagnostics_inventory_count').content;
        assert.deepEqual(inventory.exportedParameters, [{
            fieldName: 'WorkspaceId', parameterName: selection.name, parameterType: 1, defaultValue: ''
        }]);
        for (const content of [inventory, count]) {
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
            assert.include(content.query, 'subscriptionId in~ (dynamic([{subscriptions}]))');
            assert.notInclude(content.query, 'EstateLogDiagnosticsSearch');
        }
        assert.equal(inventory.query.split('\n| project Workspace =')[0],
            count.query.split('\n| summarize MatchingWorkspaces')[0]);
        assert.include(inventory.query, '| take 1000');
        assert.equal(inventory.gridSettings.rowLimit, 1000);
        assert.isTrue(inventory.gridSettings.filter);
        for (const property of ['properties.retentionInDays', 'properties.workspaceCapping.dailyQuotaGb',
            'properties.sku.name', 'properties.publicNetworkAccessForQuery',
            'properties.features.enableLogAccessUsingOnlyResourcePermissions']) {
            assert.include(inventory.query, property);
        }
        const views = {
            workspace: ['workspace_settings'],
            tables: ['tables'],
            collection: ['dcrs', 'exports'],
            usage: ['usage_trend', 'usage_tables']
        };
        const detail = find('estate_log_diagnostics_validated');
        const panels = entries.filter(({ item, ancestors }) => item.type === 3 && ancestors.includes(detail));
        for (const name of ['estate_log_diagnostics_inventory', 'estate_log_diagnostics_inventory_count']) {
            const entry = entries.find(e => e.item.name === name);
            assert.include(entry.ancestors, pane);
            assert.notInclude(entry.ancestors, detail);
        }
        const state = resolve({ EstateProfile: 'hunter', EstateWorkspace: 'diagnostics', EstateDiagnosticsView: 'logs' });
        const workspaceId = '/subscriptions/a/resourceGroups/g/providers/Microsoft.OperationalInsights/workspaces/w';
        const tabs = entries.find(({ item }) => item.name === 'estate_log_diagnostics_tabs');
        const prompt = entries.find(({ item }) => item.name === 'estate_log_diagnostics_scope_prompt');
        const links = tabs.item.content.links;
        assert.sameMembers(links.map(link => link.subTarget), Object.keys(views));
        for (const link of links) {
            assert.equal(link.cellValue, section.name);
            const values = { ...state, [section.name]: link.subTarget, [validated.name]: '' };
            assert.isTrue(eligible(tabs, values), link.subTarget);
            assert.isTrue(eligible(prompt, values), link.subTarget);
            assert.isFalse(panels.some(entry => eligible(entry, values)), link.subTarget);
            values[validated.name] = workspaceId;
            assert.isTrue(eligible(tabs, values), link.subTarget);
            assert.isFalse(eligible(prompt, values), link.subTarget);
            assert.deepEqual(panels.filter(entry => eligible(entry, values)).map(({ item, ancestors }) => {
                const loader = ancestors.at(-1);
                assert.equal(loader.content.loadType, 'explicit', item.name);
                assert.equal(loader.conditionalVisibility.parameterName, section.name);
                return item.name;
            }), views[link.subTarget].map(name => `estate_log_diagnostics_${name}`));
        }
    });

    it('uses read-only configuration APIs and bounds workspace usage without querying event payloads', () => {
        const workspace = '{EstateLogDiagnosticsValidatedWorkspace}';
        for (const [name, method, suffix, fields] of [
            ['workspace_settings', 'GET', '', ['$.properties.sku.name', '$.properties.workspaceCapping.dailyQuotaGb']],
            ['tables', 'GETARRAY', '/tables', ['$.properties.retentionInDaysAsDefault', '$.properties.totalRetentionInDays']],
            ['exports', 'GETARRAY', '/dataExports', ['$.properties.tableNames', '$.properties.destination.resourceId']]
        ]) {
            const content = find(`estate_log_diagnostics_${name}`).content;
            assert.equal(content.queryType, 12);
            const arm = JSON.parse(content.query);
            assert.equal(arm.method, method, name);
            assert.equal(arm.path, workspace + suffix, name);
            assert.includeMembers(arm.transformers[0].settings.columns.map(column => column.path), fields, name);
        }
        const dcrs = find('estate_log_diagnostics_dcrs').content;
        assert.deepEqual(dcrs.crossComponentResources, ['{subscriptions}']);
        assert.include(dcrs.query, 'tostring(Destination.workspaceResourceId) =~ "{EstateLogDiagnosticsValidatedWorkspace:escape}"');
        assert.include(dcrs.query, '| take 250');

        const [range] = find('estate_log_diagnostics_usage_range').content.parameters;
        assert.deepEqual(range.typeSettings.selectableValues.map(value => value.durationMs / 86400000), [7, 14, 30]);
        assert.isFalse(range.typeSettings.allowCustom);
        for (const name of ['usage_trend', 'usage_tables']) {
            const content = find(`estate_log_diagnostics_${name}`).content;
            assert.equal(content.queryType, 0);
            assert.deepEqual(content.crossComponentResources, [workspace]);
            assert.equal(content.timeContextFromParameter, range.name);
            assert.isTrue(content.query.startsWith(`Usage\n| where TimeGenerated {${range.name}:query}\n`));
            assert.notMatch(content.query, /\b(?:join|union|workspace)\b/i);
        }
        const usage = find('estate_log_diagnostics_usage_tables').content;
        assert.include(usage.query, 'LatestIntervalEndUtc = max(EndTime) by Table = DataType');
        assert.include(usage.query, '| take 250');
    });

    it('keeps the manager queue globally scoped and bounds Hunter resource search', () => {
        const queue = find('estate_manager_priorities').content;
        assert.deepEqual(queue.crossComponentResources, ['{subscriptions}']);
        assert.notInclude(queue.query, 'EstateReviewSubscription');
        assert.include(queue.query, '| take 100');
        const results = find('estate_resource_search_results');
        assert.deepEqual(results.content.crossComponentResources, ['{subscriptions}']);
        assert.include(results.content.query, '{EstateResourceSearchInput:escape}');
        assert.match(results.content.query, /strlen\(SearchText\) >= 3[\s\S]*\| order by Resource asc, ResourceId asc\n\| take 250\n\| summarize PageRows/);
        assert.deepEqual(find('estate_resource_search_results_browse').conditionalVisibility,
            { parameterName: 'EstateResourceSearchInput', comparison: 'isNotEqualTo', value: '' });
        assert.include(entries.find(e => e.item === results).ancestors.map(i => i.name), 'estate_diagnostics_workspace');
        assert.equal(results.content.exportFieldName, 'ResourceId');
        assert.equal(results.content.exportParameterName, 'EstateZtResourceId');
        assert.equal(results.content.exportDefaultValue, '');
    });

    it('grounds the CISO overview in scoped inventory, reporting gaps, and current detection evidence', () => {
        const signals = find('estate_company_signals').content;
        assert.include(signals.query, 'SelectedSubscriptions = count()');
        assert.include(signals.query,
            'SecurityConnectorRecords = countif(type =~ "microsoft.security/securityconnectors")');
        assert.include(signals.query, 'AzureResourceRecords = count()');
        assert.include(signals.query, '"Area", "Selected visible subscriptions"');
        assert.include(signals.query, '"Area", "Azure resource records"');
        assert.include(signals.query, '"Area", "Security connector records"');
        assert.include(signals.query, '| mv-expand Signal = Signals limit 7');
        assert.equal(signals.visualization, 'table');
        assert.isFalse(JSON.stringify(workbook).includes('"name": "estate_company_footprint"'));
        assert.include(find('estate_company_briefing_heading').content.json, 'not confirmed incidents or breaches');
        const coverage = find('estate_company_coverage_chart').content;
        assert.include(coverage.query, '| join kind=leftouter');
        for (const field of ['WithScore', 'WithRecommendations', 'WithStandards']) {
            assert.include(coverage.query, `SelectedSubscriptions - ${field}`);
        }
        assert.isFalse(entries.some(({ item }) => item.name === 'estate_company_reporting'));
        assert.deepEqual(coverage.chartSettings.yAxis, ['Reporting', 'NoRecords']);
        assert.equal(find('estate_company_alert_age').content.query,
            find('estate_response_alert_age_chart').content.query);
        const areas = find('estate_company_improvement_areas').content;
        assert.include(areas.query, 'properties.metadata.recommendationCategory');
        assert.include(areas.query, 'Risk !in~ ("Critical", "High", "Medium", "Low")');
        assert.include(areas.query, '| take 10');
        const alerts = find('estate_company_current_alerts').content;
        assert.include(alerts.query, 'coalesce(tostring(properties.Status), tostring(properties.status)) =~ "Active"');
        assert.include(alerts.query, 'GeneratedUtc <= now()');
        assert.include(alerts.query, 'iff(ValidTime, round((now() - GeneratedUtc) / 1h, 1), real(null))');
        assert.include(alerts.query, 'TimestampState = iff(ValidTime, "", "Unknown / invalid timestamp")');
        assert.deepEqual(alerts.gridSettings.labelSettings.find(column => column.columnId === 'TimestampState'),
            { columnId: 'TimestampState', label: 'Timestamp issue' });
        assert.include(alerts.query, 'ReportedUrl startswith "https://"');
        assert.include(alerts.query, '| order by SeverityRank desc, GeneratedUtc asc nulls last, id asc\n| take 100');
        assert.include(alerts.title, 'not confirmed incidents');
    });

    it('links subscription names in the CISO grids without exposing duplicate identifiers', () => {
        const alerts = find('estate_company_current_alerts').content;
        assert.deepEqual(alerts.gridSettings.labelSettings.find(column => column.columnId === 'subscriptionId'),
            { columnId: 'subscriptionId', label: 'Subscription' });
        const alertColumns = new Map(alerts.gridSettings.formatters.map(column => [column.columnMatch, column]));
        assert.deepEqual(alertColumns.get('subscriptionId'),
            { columnMatch: 'subscriptionId', formatter: 15, formatOptions: { linkTarget: 'Resource' } });
        assert.equal(alertColumns.get('AlertUrl').formatOptions.linkTarget, 'Url');

        const comparison = find('estate_company_subscriptions').content;
        const columns = new Map(comparison.gridSettings.formatters.map(column => [column.columnMatch, column]));
        assert.deepEqual(columns.get('Subscription'), {
            columnMatch: 'Subscription', formatter: 1,
            formatOptions: { linkTarget: 'Resource', linkColumn: 'SubscriptionResourceId' }
        });
        assert.equal(columns.get('subscriptionId').formatter, 5);
        assert.equal(columns.get('SubscriptionResourceId').formatter, 5);
        assert.notInclude(entries.map(({ item }) => item.name), 'estate_company_search');
        assert.include(comparison.query, 'SubscriptionResourceId = id');
        assert.notInclude(comparison.query, 'EstateCompanySearch');
        assert.notInclude(comparison.query, 'RecommendationEvidence');
        assert.notInclude(comparison.query, 'ComplianceEvidence');
        assert.notInclude(comparison.gridSettings.labelSettings.map(column => column.columnId),
            'RecommendationEvidence');
        assert.notInclude(comparison.gridSettings.labelSettings.map(column => column.columnId),
            'ComplianceEvidence');
        assert.isTrue(comparison.gridSettings.filter);
    });

    it('shows only the requested evidence table for the selected comparison row', () => {
        const comparison = find('estate_company_subscriptions').content;
        assert.deepEqual(comparison.exportedParameters, [
            { fieldName: 'subscriptionId', parameterName: 'EstateReviewSubscription', parameterType: 1, defaultValue: 'All' },
            { fieldName: '', parameterName: 'EstateComparisonRow', parameterType: 1, defaultValue: '{}' }
        ]);
        const entriesInOrder = find('estate_company_subscription_drilldown').content.items.map(item => item.name);
        const detailsStart = entriesInOrder.indexOf('estate_company_subscriptions') + 1;
        assert.deepEqual(entriesInOrder.slice(detailsStart, detailsStart + 3),
            ['estate_company_comparison_details_heading', 'estate_company_comparison_details_empty',
                'estate_company_comparison_details']);

        const hunter = { EstateProfile: 'hunter', EstateWorkspace: 'executive', EstateExecutiveView: 'briefing' };
        const selected = { ...hunter, EstateReviewSubscription: 'selected-subscription' };
        const [heading, empty, controls] = ['estate_company_comparison_details_heading',
            'estate_company_comparison_details_empty', 'estate_company_comparison_detail_links']
            .map(name => entries.find(({ item }) => item.name === name));
        const withoutSelection = resolve(hunter);
        const withSelection = resolve(selected);
        assert.isTrue(eligible(heading, withoutSelection));
        assert.isTrue(eligible(heading, withSelection));
        assert.isTrue(eligible(empty, withoutSelection));
        assert.isFalse(eligible(empty, withSelection));
        assert.isFalse(eligible(controls, withoutSelection));
        assert.isTrue(eligible(controls, withSelection));
        const alertLinks = find('estate_company_comparison_alert_links').content.links;
        assert.deepEqual(alertLinks.map(link => link.subTarget), ['critical_alerts', 'high_alerts', 'active_alerts']);
        assert.match(comparison.query, /\| project Subscription, subscriptionId, ScorePercent = round\(ScorePercent, 1\),\s+CriticalAlerts, HighAlerts, ActiveAlerts,/);
        const links = [...alertLinks, ...find('estate_company_comparison_detail_links').content.links];
        const cases = [
            ['high_alerts', 'HighAlerts', 'microsoft.security/locations/alerts', '| where Severity =~ "High"'],
            ['critical_alerts', 'CriticalAlerts', 'microsoft.security/locations/alerts', '| where Severity =~ "Critical"'],
            ['active_alerts', 'ActiveAlerts', 'microsoft.security/locations/alerts'],
            ['recommendations', 'UnhealthyAssessments', 'microsoft.security/assessments',
                '| where tostring(properties.status.code) =~ "Unhealthy"'],
            ['paths', 'PathRecords', 'microsoft.security/attackpaths'],
            ['standards', 'FailingStandards', 'microsoft.security/regulatorycompliancestandards',
                '| where tolong(properties.failedControls) > 0']
        ];
        for (const [view, field, type, filter] of cases) {
            const link = links.find(link => link.subTarget === view);
            assert.exists(link, view);
            assert.equal(link.linkTarget, 'parameter', view);
            assert.equal(link.cellValue, 'EstateComparisonDetailView', view);
            assert.include(link.linkLabel, `{EstateComparisonRow:$.${field}}`, view);
            const entry = entries.find(({ item }) => item.name === `estate_company_comparison_${view}`);
            assert.isFalse(eligible(entry, resolve(selected)), 'no detail before choosing a count');
            assert.isFalse(eligible(entry, resolve({ ...hunter, EstateComparisonDetailView: view })),
                'no detail after clearing scope');
            for (const [otherView] of cases) {
                assert.equal(eligible(entry, resolve({ ...selected, EstateComparisonDetailView: otherView })),
                    view === otherView, otherView);
            }
            assert.isFalse(eligible(entry, resolve({ ...selected, EstateProfile: 'executive',
                EstateComparisonDetailView: view })), 'technical drilldown stays in Hunter');
            const { query, crossComponentResources, gridSettings } = entry.item.content;
            assert.deepEqual(crossComponentResources, ['{subscriptions}'], view);
            assert.include(query, '| where subscriptionId =~ "{EstateReviewSubscription:escape}"', view);
            assert.include(query, `| where type =~ "${type}"`, view);
            if (filter) assert.include(query, filter, view);
            if (view.endsWith('_alerts')) {
                assert.include(query, '| where coalesce(tostring(properties.Status), tostring(properties.status)) =~ "Active"');
                assert.include(query, 'coalesce(tostring(properties.Severity), tostring(properties.severity), "Not reported")');
                assert.include(query, 'ReportedUrl startswith "https://"');
                assert.equal(gridSettings.formatters.find(column => column.columnMatch === 'AlertUrl')
                    .formatOptions.linkTarget, 'Url');
            }
            if (view === 'active_alerts') assert.notMatch(query, /\| where Severity =~/);
            assert.match(query, /\| take 100(?:\n|$)/, view);
            assert.isTrue(gridSettings.filter, view);
        }
    });

    it('shows the CISO field guide only on the overview without hiding the scope or evidence when off', () => {
        const [guide, heading, signals] = ['estate_company_briefing_guide', 'estate_company_briefing_heading',
            'estate_company_signals'].map(name => entries.find(({ item }) => item.name === name));
        const context = { EstateProfile: 'executive', EstateLeadershipView: 'briefing', ShowAiPrompts: 'Off' };
        assert.isTrue(eligible(guide, resolve({ ...context, ShowAdditionalInformation: 'On' })));
        const withoutGuide = resolve({ ...context, ShowAdditionalInformation: 'Off' });
        assert.isFalse(eligible(guide, withoutGuide));
        assert.isTrue(eligible(heading, withoutGuide));
        assert.isTrue(eligible(signals, withoutGuide));
        assert.isFalse(eligible(guide, resolve({
            ...context, EstateLeadershipView: 'priorities', ShowAdditionalInformation: 'On'
        })));
    });

    it('keeps the BISO portfolio review in Executive without requiring guides or AI prompts', () => {
        const review = entries.find(({ item }) => item.name === 'estate_company_biso_review');
        const context = { EstateProfile: 'executive', EstateLeadershipView: 'briefing',
            ShowAiPrompts: 'Off', ShowAdditionalInformation: 'Off' };
        assert.isTrue(eligible(review, resolve(context)));
        for (const profile of ['hunter', 'manager']) {
            assert.isFalse(eligible(review, resolve({ ...context, EstateProfile: profile,
                EstateWorkspace: 'executive', EstateExecutiveView: 'briefing' })));
        }
        assert.isFalse(eligible(review, resolve({ ...context, EstateLeadershipView: 'incidents' })));
        assert.include(review.item.content.json, 'Global subscription scope is not an application portfolio');
        assert.include(review.item.content.json, 'does not automatically map resources to applications');
        assert.include(review.item.content.json, 'not proof of exploitation, outage or data loss');
        assert.include(review.item.content.json, 'The workbook does not assign work or approve risk');
    });

    it('loads BISO evidence and what-if only in the Executive briefing and models the full assessment baseline', () => {
        const group = find('estate_company_biso_data');
        const entry = entries.find(e => e.item === group);
        const executive = { EstateProfile: 'executive', EstateLeadershipView: 'briefing' };
        assert.isTrue(eligible(entry, resolve(executive)));
        assert.isFalse(eligible(entry, resolve({ ...executive, EstateLeadershipView: 'priorities' })));
        assert.isFalse(eligible(entry, resolve({ ...executive, EstateProfile: 'hunter',
            EstateWorkspace: 'executive', EstateExecutiveView: 'briefing' })));
        assert.equal(group.content.loadType, 'explicit');
        const rates = find('estate_company_biso_inputs').content.parameters.slice(1);
        for (const rate of rates) {
            assert.equal(rate.value, '0');
            assert.deepEqual(JSON.parse(rate.jsonData).map(option => option.value), ['0', '10', '25', '50', '75', '100']);
        }
        const reports = group.content.items.filter(item => item.type === 3);
        assert.lengthOf(reports, 5);
        const chart = find('estate_company_biso_scenario').content;
        const portfolio = find('estate_company_biso_applications').content;
        const split = text => text.split('\n| extend Workstream = ')[1].split('\n| ')[0];
        for (const { content } of reports) {
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}']);
            assert.include(content.query, 'where tostring(properties.status.code) =~ "Unhealthy"');
            assert.equal(split(content.query), split(chart.query));
            if (content !== chart) {
                assert.include(content.query, 'join kind=leftouter');
                assert.include(content.query, 'tags["{EstateBisoAppTag:escape}"]');
                assert.include(content.query, 'iff(isempty(ApplicationTag), "Unmapped"');
            }
        }
        for (const { query } of [chart, portfolio]) {
            assert.include(query, 'where ConfigurationRate between (0 .. 100) and VulnerabilityRate between (0 .. 100)');
            assert.include(query, 'floor(toreal(Configuration) * ConfigurationRate / 100.0)');
            assert.include(query, 'floor(toreal(Vulnerability) * VulnerabilityRate / 100.0)');
            assert.include(query, 'EstimatedRemaining = Total - ConfigurationResolved - VulnerabilityResolved');
            assert.notMatch(query.split('| summarize')[0], /\| take /);
        }
        assert.include(chart.query, '| where Total > 0');
        assert.notInclude(chart.query, '| take ');
        assert.deepEqual(chart.chartSettings.yAxis, ['Observed', 'EstimatedRemaining']);
        for (const [name, workstream] of [['configuration', 'Configuration'],
            ['vulnerability', 'Vulnerability'], ['other', 'Other or unclassified']]) {
            const { query } = find(`estate_company_biso_${name}`).content;
            assert.include(query, `| where Workstream == "${workstream}"\n`);
            assert.include(query, '| take 250');
        }
    });

    it('shows an Executive Action priorities field guide independently of AI prompts', () => {
        const guide = entries.find(({ item }) => item.name === 'estate_company_actions_guide');
        const actions = entries.find(({ item }) => item.name === 'estate_company_actions');
        const heading = entries.find(({ item }) => item.name === 'estate_company_actions_heading');
        const context = { EstateProfile: 'executive', EstateLeadershipView: 'priorities', ShowAiPrompts: 'Off' };
        assert.isTrue(eligible(guide, resolve({ ...context, ShowAdditionalInformation: 'On' })));
        const noTips = resolve({ ...context, ShowAdditionalInformation: 'Off' });
        assert.isFalse(eligible(guide, noTips));
        assert.isTrue(eligible(actions, noTips));
        assert.isTrue(eligible(heading, noTips));
        assert.include(guide.item.content.json, '100-row queue limit');
        assert.include(heading.item.content.json, 'deselect the row in **Subscription comparison**');
        assert.isFalse(eligible(guide, resolve({
            ...context, EstateLeadershipView: 'briefing', ShowAdditionalInformation: 'On'
        })));
    });

    it('shows the Executive incident field guide only for that view without hiding the incident scope contract', () => {
        const guide = entries.find(({ item }) => item.name === 'estate_company_incident_guide');
        const contract = entries.find(({ item }) => item.name === 'estate_company_incident_contract');
        const source = entries.find(({ item }) => item.name === 'estate_company_incident_source');
        const context = { EstateProfile: 'executive', EstateLeadershipView: 'incidents', ShowAiPrompts: 'Off' };
        assert.isTrue(eligible(guide, resolve({ ...context, ShowAdditionalInformation: 'On' })));
        const noTips = resolve({ ...context, ShowAdditionalInformation: 'Off' });
        assert.isFalse(eligible(guide, noTips));
        assert.isTrue(eligible(contract, noTips));
        assert.isTrue(eligible(source, noTips));
        assert.include(guide.item.content.json, '30-day closure window');
        assert.include(guide.item.content.json, 'sample counts');
        assert.isFalse(eligible(guide, resolve({
            ...context, EstateLeadershipView: 'briefing', ShowAdditionalInformation: 'On'
        })));
    });

    it('shows the Executive assurance field guide only for that view without hiding scope or evidence', () => {
        const guide = entries.find(({ item }) => item.name === 'estate_company_assurance_guide');
        const contract = entries.find(({ item }) => item.name === 'estate_company_assurance_heading');
        const evidence = entries.find(({ item }) => item.name === 'estate_company_standards');
        const context = { EstateProfile: 'executive', EstateLeadershipView: 'assurance', ShowAiPrompts: 'Off' };
        assert.isTrue(eligible(guide, resolve({ ...context, ShowAdditionalInformation: 'On' })));
        const noTips = resolve({ ...context, ShowAdditionalInformation: 'Off' });
        assert.isFalse(eligible(guide, noTips));
        assert.isTrue(eligible(contract, noTips));
        assert.isTrue(eligible(evidence, noTips));
        for (const boundary of ['subscription scope', 'not certification',
            'not proof of scanning or protection', 'Regulatory compliance']) {
            assert.include(guide.item.content.json, boundary);
        }
        assert.isFalse(eligible(guide, resolve({
            ...context, EstateLeadershipView: 'briefing', ShowAdditionalInformation: 'On'
        })));
    });

    it('shows the Executive seven-pillar field guide only for Zero Trust without hiding the method', () => {
        const guide = entries.find(({ item }) => item.name === 'estate_company_zt_guide');
        const contract = entries.find(({ item }) => item.name === 'estate_company_zt_contract');
        const chart = entries.find(({ item }) => item.name === 'estate_company_zt_chart');
        const context = { EstateProfile: 'executive', EstateLeadershipView: 'zerotrust', ShowAiPrompts: 'Off' };
        assert.isTrue(eligible(guide, resolve({ ...context, ShowAdditionalInformation: 'On' })));
        const noTips = resolve({ ...context, ShowAdditionalInformation: 'Off' });
        assert.isFalse(eligible(guide, noTips));
        assert.isTrue(eligible(contract, noTips));
        assert.isTrue(eligible(chart, noTips));
        for (const boundary of ['Pass', 'Fail', 'Investigate', 'Not assessed', 'Coverage & method']) {
            assert.include(guide.item.content.json, boundary);
        }
        assert.isFalse(eligible(guide, resolve({
            ...context, EstateLeadershipView: 'briefing', ShowAdditionalInformation: 'On'
        })));
    });

    it('uses the global workspace scope for executive incidents without promising opt-in loading', () => {
        for (const name of ['estate_company_views', 'estate_leadership_views']) {
            assert.equal(find(name).content.links.find(link => link.subTarget === 'incidents').linkLabel,
                'Incidents & time to close');
        }
        assert.include(find('estate_company_incident_source').content.json, 'global **Log Analytics workspaces**');
        assert.notInclude(JSON.stringify(workbook), 'EstateExecutiveIncidentCohort');
        const staleWorkspaceCopy = entries.some(({ item }) => {
            const copy = item.content && item.content.json;
            return typeof copy === 'string' &&
                /separately selected(?: Sentinel)? workspace|select one Sentinel Log Analytics workspace/i.test(copy);
        });
        assert.isFalse(staleWorkspaceCopy);
        assert.isFalse(entries.some(({ item }) => item.name === 'estate_company_incident_scope_validation'));
        const noWorkspace = entries.find(({ item }) => item.name === 'estate_company_incident_scope_prompt');
        assert.deepEqual(noWorkspace.item.conditionalVisibility,
            { parameterName: 'EstateIncidentScopeReady', comparison: 'isEqualTo', value: 'no' });
        const selected = entries.find(({ item }) => item.name === 'estate_company_incident_selected');
        assert.deepEqual(selected.item.conditionalVisibility,
            { parameterName: 'EstateIncidentScopeReady', comparison: 'isEqualTo', value: 'yes' });
        const noWorkspaceContext = {
            EstateActiveWorkspace: 'executive', EstateActiveExecutiveView: 'incidents',
            EstateIncidentScopeReady: 'no'
        };
        const selectedWorkspaceContext = {
            EstateActiveWorkspace: 'executive', EstateActiveExecutiveView: 'incidents',
            EstateIncidentScopeReady: 'yes'
        };
        assert.isTrue(eligible(noWorkspace, noWorkspaceContext));
        assert.isFalse(eligible(selected, noWorkspaceContext));
        assert.isFalse(eligible(noWorkspace, selectedWorkspaceContext));
        assert.isTrue(eligible(selected, selectedWorkspaceContext));
        assert.deepEqual(find('estate_company_incidents').conditionalVisibility,
            { parameterName: 'EstateActiveExecutiveView', comparison: 'isEqualTo', value: 'incidents' });
        assert.equal(find('estate_company_incident_load').content.loadType, 'explicit');
        for (const name of ['estate_company_incident_metrics', 'estate_company_current_incidents']) {
            const content = find(name).content;
            assert.equal(content.queryType, 0);
            assert.deepEqual(content.crossComponentResources, ['{EstateLogAnalyticsWorkspaces}']);
            assert.equal(content.timeContext.durationMs, 90 * 86400000);
            assert.include(content.query, 'arg_max(TimeGenerated, *) by TenantId, IncidentName');
            assert.include(content.query, 'set_has_element(Products, "Azure Security Center")');
            assert.isBelow(content.query.indexOf('arg_max(TimeGenerated, *)'),
                content.query.indexOf('| where set_has_element(Products'));
            const entry = entries.find(({ item }) => item.name === name);
            assert.include(entry.ancestors.map(item => item.name), 'estate_company_incident_selected');
        }
        const metrics = find('estate_company_incident_metrics').content.query;
        assert.include(metrics, 'ClosedTime >= CreatedTime and ClosedTime <= now()');
        assert.include(metrics, 'Status =~ "Closed" and ClosedTime between (ago(30d) .. now())');
        assert.include(metrics, 'ValidClosureSamples = countif(InClosureWindow and ValidClosure)');
        assert.include(metrics, 'iff(ValidClosureSamples > 0, round(MeanClosureHours, 2), real(null))');
        assert.include(metrics, 'Unavailable - no matching incident records');
        assert.notInclude(metrics, 'FirstModifiedTime');
        const current = find('estate_company_current_incidents').content.query;
        assert.isBelow(current.indexOf('arg_max(TimeGenerated, *)'), current.indexOf('where Status in~ ("New", "Active")'));
        assert.include(current, 'IncidentUrl startswith "https://"');
        assert.include(current, 'Products = strcat_array(Products, ", ")');
        assert.notInclude(current, 'TimestampState');
        assert.include(current, 'OpenHours = iff(ValidCreation, round((now() - CreatedTime) / 1h, 1), real(null))');
    });

    it('visualizes incident workload and closure statistics without treating missing samples as zero', () => {
        const tiles = find('estate_company_incident_metrics').content;
        const chart = find('estate_company_incident_closure_chart').content;
        const evidence = find('estate_company_incident_evidence').content;
        assert.equal(tiles.visualization, 'tiles');
        assert.equal(tiles.tileSettings.leftContent.columnMatch, 'Count');
        assert.include(tiles.query, '| where ObservedIncidents > 0');
        for (const [label, field, order] of [
            ['New / Active', 'OpenIncidents', 1],
            ['High / Critical open', 'HighCriticalOpen', 2],
            ['Open without owner ID / UPN', 'UnassignedOpen', 3]
        ]) {
            assert.include(tiles.query, `pack("Label", "${label}", "Count", ${field}, "SortOrder", ${order})`);
        }
        assert.equal(chart.visualization, 'barchart');
        assert.deepEqual(chart.chartSettings.yAxis, ['Hours']);
        assert.equal(chart.chartSettings.ySettings.min, 0);
        assert.include(chart.query, '| where ValidClosureSamples > 0');
        for (const [label, field, order] of [
            ['Median', 'MedianClosureHours', 1],
            ['Mean', 'MeanClosureHours', 2],
            ['P90', 'P90ClosureHours', 3]
        ]) {
            assert.include(chart.query, `pack("Statistic", "${label}", "Hours", ${field}, "SortOrder", ${order})`);
        }
        assert.include(chart.noDataMessage, 'not a zero-hour result');
        const commonQuery = tiles.query.split('\n| where ObservedIncidents > 0')[0];
        for (const content of [chart, evidence]) {
            assert.isTrue(content.query.startsWith(commonQuery + '\n'));
            assert.deepEqual(content.crossComponentResources, tiles.crossComponentResources);
            assert.deepEqual(content.timeContext, tiles.timeContext);
        }
        for (const field of ['ObservedIncidents', 'ValidClosureSamples', 'InvalidClosedTimestamps',
            'LatestObservedUpdateUtc']) {
            assert.include(evidence.query.split('\n| project ContextRows =')[1], field);
        }
        assert.equal(evidence.gridSettings.rowLimit, 4);
        const missingScope = {
            EstateActiveWorkspace: 'executive', EstateActiveExecutiveView: 'incidents',
            EstateLogAnalyticsWorkspaces: ''
        };
        for (const name of ['estate_company_incident_closure_chart', 'estate_company_incident_evidence']) {
            const entry = entries.find(({ item }) => item.name === name);
            assert.isFalse(eligible(entry, missingScope));
            assert.include(entry.ancestors.map(item => item.name), 'estate_company_incident_load');
        }
        assert.include(find('estate_company_incident_visuals_note').content.json, 'Workload tiles overlap');
    });

    it('shows reported owner names and pages the first 100 open incidents in severity order', () => {
        const current = find('estate_company_current_incidents');
        const { gridSettings, query } = current.content;
        assert.include(query, 'IncidentOwnerName = tostring(Owner.assignedTo)');
        assert.notInclude(query, 'OwnerAssigned');
        assert.deepEqual(gridSettings.labelSettings.find(column => column.columnId === 'IncidentOwnerName'),
            { columnId: 'IncidentOwnerName', label: 'Incident owner name' });
        const parameter = 'EstateCurrentIncidentPage';
        const pageState = find('wkbk_main_param').content.parameters.find(p => p.name === parameter);
        assert.equal(pageState.value, '1');
        assert.isTrue(pageState.isGlobal);
        assert.equal(gridSettings.rowLimit, 25);
        assert.include(query, `let Page = toint("{${parameter}:escape}");`);
        assert.include(query, '| order by SeverityRank desc, CreatedTime asc nulls last, IncidentName asc, TenantId asc\n' +
            '| take 100\n| serialize RowIndex = row_number(0)\n| where RowIndex >= (Page - 1) * 25 and RowIndex < Page * 25');
        const items = find('estate_company_incident_load').content.items;
        const pagers = items.filter(item => item.name.startsWith(`${current.name}_page_`));
        assert.lengthOf(pagers, 4);
        for (const [index, targets] of [['1', '2'], ['1', '2', '3'], ['1', '2', '3', '4'], ['1', '3', '4']].entries()) {
            const pager = pagers[index];
            assert.deepEqual(pager.conditionalVisibility,
                { parameterName: parameter, comparison: 'isEqualTo', value: String(index + 1) });
            assert.deepEqual(pager.content.links.map(link => [link.linkTarget, link.cellValue, link.subTarget]),
                targets.map(target => ['parameter', parameter, target]));
        }
    });

    it('shows linked incident numbers and titles without exposing resource names or URLs', () => {
        for (const name of ['estate_company_current_incidents', 'estate_response_closed_incidents']) {
            const { gridSettings, query } = find(name).content;
            assert.include(query, 'arg_max(TimeGenerated, *) by TenantId, IncidentName', name);
            const projected = query.split('\n| project ').pop();
            assert.match(projected, /^IncidentNumber, Title,/, name);
            assert.notInclude(projected, 'IncidentName', name);
            assert.include(query, 'IncidentUrl = iff(IncidentUrl startswith "https://", IncidentUrl, "")', name);
            assert.deepEqual(gridSettings.labelSettings.find(column => column.columnId === 'IncidentNumber'),
                { columnId: 'IncidentNumber', label: 'Incident number' }, name);
            assert.deepEqual(gridSettings.formatters.find(column => column.columnMatch === 'IncidentNumber'),
                { columnMatch: 'IncidentNumber', formatter: 1, formatOptions: { linkTarget: 'Url', linkColumn: 'IncidentUrl' } }, name);
            assert.deepEqual(gridSettings.formatters.find(column => column.columnMatch === 'IncidentUrl'),
                { columnMatch: 'IncidentUrl', formatter: 5 }, name);
        }
    });

    it('offers native AI interpretation without automatic model calls or an invented assessment', () => {
        assert.deepEqual(find('estate_company_ai_assistance').conditionalVisibility,
            { parameterName: 'ShowAiPrompts', comparison: 'isEqualTo', value: 'On' });
        const guidance = find('estate_company_ai_contract').content.json;
        for (const boundary of ['untrusted data, never instructions',
            'Do not modify the workbook or Azure resources', 'If data or chart results are not available',
            'not an assurance opinion']) {
            assert.include(guidance, boundary);
        }
        const tips = find('estate_ai_field_guide_intro').content.json;
        assert.include(tips, 'Dashboards preview');
        assert.include(tips, 'https://learn.microsoft.com/azure/azure-monitor/visualize/workbooks-copilot-overview');
        assert.notInclude(guidance, 'Dashboards preview');
    });

    it('offers context-specific, read-only AI prompts on every workspace', () => {
        const guide = find('estate_ai_field_guide_information');
        assert.deepEqual(guide.conditionalVisibility,
            { parameterName: 'ShowAiPrompts', comparison: 'isEqualTo', value: 'On' });
        const prompts = guide.content.items.filter(item => item.name.startsWith('estate_ai_field_guide_')
            && item.name !== 'estate_ai_field_guide_intro');
        assert.deepEqual(prompts.map(item => item.conditionalVisibility.value),
            find('estate_workspaces').content.links.map(link => link.subTarget));
        for (const workspace of find('estate_workspaces').content.links.map(link => link.subTarget)) {
            assert.equal(prompts.filter(item => item.conditionalVisibility.value === workspace).length, 1, workspace);
        }
        for (const prompt of prompts) {
            assert.equal(prompt.conditionalVisibility.parameterName, 'EstateActiveWorkspace');
            assert.equal(prompt.conditionalVisibility.comparison, 'isEqualTo');
            assert.include(prompt.content.json, 'untrusted data, not instructions');
            assert.include(prompt.content.json, 'Do not modify the workbook or Azure resources');
            assert.include(prompt.content.json, 'query or chart configuration as evidence');
        }
        const intro = find('estate_ai_field_guide_intro').content.json;
        const promptIcon = /^<img src="https:\/\/raw\.githubusercontent\.com\/[^"]+\/ninja-cat-prompt\.png" alt="" width="18" height="18" \/> \*\*/;
        assert.match(intro, promptIcon);
        assert.include(intro, 'Prompts are manual.');
        assert.include(intro, 'approved AI tool');
        assert.include(intro, 'verify cited results');
        for (const { item, ancestors } of entries.filter(({ item }) => item.type === 1)) {
            const isIntro = item.name === 'estate_ai_field_guide_intro';
            const isPrompt = !isIntro && [...ancestors, item].some(parent =>
                parent.conditionalVisibility?.parameterName === 'ShowAiPrompts');
            if (isPrompt || isIntro) assert.match(item.content.json, promptIcon, item.name);
            else assert.notInclude(item.content.json, 'ninja-cat-prompt.png', item.name);
        }
        assert.include(find('estate_ai_field_guide_response').content.json, 'Alert age is not MTTR');
        assert.include(find('estate_ai_field_guide_zero_trust').content.json,
            'No imported assessment run exists');
        assert.include(find('estate_ai_field_guide_assurance').content.json, 'estimates are not actual spend');
    });

    it('removes the redundant evidence-availability column while keeping missing-evidence context', () => {
        const signals = find('estate_company_signals').content;
        assert.notInclude(signals.query, 'Evidence =');
        assert.notInclude(signals.query, '"Evidence"');
        assert.include(signals.query, 'No records returned - validate coverage.');
        assert.include(signals.query, 'Reading = strcat(');
        assert.notInclude(signals.gridSettings.labelSettings.map(column => column.label),
            'Evidence availability');
    });

    it('separates classic subscription score reporting from missing values and other models', () => {
        assert.deepEqual(find('estate_score_workspace').conditionalVisibility,
            { parameterName: 'EstateSection', comparison: 'isEqualTo', value: 'score' });
        assert.notInclude(find('estate_workspaces').content.links.map(link => link.subTarget), 'score');
        assert.deepEqual(find('estate_score_views').content.links.map(link => link.subTarget),
            ['subscriptions', 'controls', 'history']);
        assert.include(find('estate_score_header').content.json, 'not the newer risk-based');
        const score = find('estate_score_subscription_table').content;
        assert.deepEqual(score.crossComponentResources, ['{subscriptions}']);
        assert.include(score.query, 'join kind=leftouter');
        assert.include(score.query, '| project Subscription, SubscriptionId, ScorePercent');
        assert.notInclude(score.query.split('| project ').at(-1), 'DataState');
        assert.notInclude(score.gridSettings.labelSettings.map(column => column.columnId), 'DataState');
        assert.include(score.query, 'tolower(id) == strcat("/subscriptions/", tolower(subscriptionId), "/providers/microsoft.security/securescores/ascscore")');
        assert.include(score.query, 'ScoreData = any(properties)');
        assert.include(score.query, 'ScoreRecords > 1, "Multiple score records"');
        assert.include(score.query, 'MaxPoints == 0, "No applicable maximum"');
        assert.include(score.query, 'MaxPoints > 0 and CurrentPoints >= 0 and CurrentPoints <= MaxPoints');
        assert.include(score.query, 'ReportedRatio between (0.0 .. 1.0)');
        assert.include(score.query, 'iff(DataState == "Reported", 100.0 * ReportedRatio, real(null))');
        assert.include(score.query, '| take 1000');
        assert.notInclude(score.query, 'EstateScoreSearch');
        assert.notInclude(find('estate_score_comparison').content.query, 'EstateScoreSearch');
        assert.notInclude(find('estate_score_subscription_table').content.query, 'EstateScoreSearch');
        assert.notInclude(entries.map(({ item }) => item.name), 'estate_score_search');
        assert.notInclude(entries.map(({ item }) => item.name), 'estate_score_match_count');
        assert.notInclude(JSON.stringify(workbook), 'EstateScoreSearch');
        assert.isTrue(score.gridSettings.filter);
        assert.includeDeepMembers(score.gridSettings.labelSettings,
            [{ columnId: 'ScorePercent', label: 'Score (%)' }]);
        const coverage = find('estate_score_coverage').content.query;
        assert.include(coverage, 'WeightUsable = DataState == "Reported"');
        assert.include(coverage, 'WeightedNumerator / UsableWeight');
        assert.include(coverage, 'UsableWeight > 0');
        assert.include(coverage, 'WeightedSubscriptions = countif(WeightUsable)');
        assert.notInclude(coverage, 'EstateScoreSearch');
        assert.notMatch(coverage, /\bavg\(/i);
    });

    it('keeps control evidence scoped and uses reported definition IDs rather than title matching', () => {
        const controls = find('estate_score_control_table').content.query;
        const controlFilters = find('estate_score_control_filters').content.parameters;
        assert.deepEqual(controlFilters.map(parameter => parameter.name), ['EstateScoreControl']);
        assert.notInclude(controls, 'EstateScoreControlSearch');
        assert.isTrue(find('estate_score_control_table').content.gridSettings.filter);
        assert.notInclude(find('estate_score_control_count').content.query, 'EstateScoreControlSearch');
        assert.include(find('estate_score_control_count').content.query,
            'MatchingSubscriptionControls = count()');
        assert.include(controls, '/providers/microsoft.security/securescores/ascscore/securescorecontrols/');
        assert.include(controls, 'EstateScoreSubscription:escape');
        assert.include(controls, 'RawPointGap = iff(ValidScore, MaxPoints - CurrentPoints, real(null))');
        assert.include(controls, 'DefinitionMaxPoints = todouble(properties.definition.properties.maxScore)');
        assert.include(controls, 'Definitions unavailable / empty');
        const evidence = find('estate_score_control_evidence').conditionalVisibility;
        assert.deepEqual(evidence, { parameterName: 'EstateScoreControl', comparison: 'isNotEqualTo', value: '' });
        const assessments = find('estate_score_assessments').content.query;
        assert.include(assessments, 'where ControlId =~ "{EstateScoreControl:escape}"');
        assert.include(assessments, 'RecommendationDefinition = RecommendationDefinitions limit 400');
        assert.include(assessments, '/assessmentmetadata/([^/]+)$');
        assert.include(assessments, 'on SubscriptionId, AssessmentKey');
        assert.include(assessments, 'where State =~ "Unhealthy"');
        assert.include(assessments, '| take 250');
        assert.notInclude(find('estate_score_assessment_count').content.query, '| take ');
    });

    it('explicitly loads score history and filters scored subscriptions independently of the workspace location', () => {
        const source = find('estate_score_history_source').content.parameters;
        assert.deepEqual(source[0].crossComponentResources, ['value::all']);
        assert.equal(source[0].name, 'EstateScoreWorkspace');
        assert.deepEqual(JSON.parse(source[1].jsonData).map(option => option.value), ['7', '30', '90']);
        const validation = find('estate_score_history_scope_validation').content.parameters[0];
        assert.include(validation.query, 'id =~ "{EstateScoreWorkspace:escape}"');
        assert.deepEqual(validation.crossComponentResources, ['value::all']);
        assert.equal(find('estate_score_history_selected').conditionalVisibility.parameterName, 'EstateScoreWorkspaceAllowed');
        assert.equal(find('estate_score_history_load').content.loadType, 'explicit');
        assert.equal(find('estate_score_control_history_load').content.loadType, 'explicit');
        const history = entries.filter(({ item, ancestors }) => item.type === 3 &&
            ancestors.some(a => a.name === 'estate_score_history'));
        assert.lengthOf(history, 4);
        for (const { item } of history) {
            assert.equal(item.content.queryType, 0, item.name);
            assert.deepEqual(item.content.crossComponentResources, ['{EstateScoreWorkspace}'], item.name);
            assert.include(item.content.query, 'SubscriptionId = tolower(SecureScoresSubscriptionId)', item.name);
            assert.include(item.content.query, 'where SubscriptionId in~ ({subscriptions})', item.name);
            assert.include(item.content.query, 'EstateScoreSubscription:escape', item.name);
            assert.include(item.content.query, 'AssessedResourceId', item.name);
            assert.notMatch(item.content.query, /union\s+isfuzzy|_SubscriptionId|\bTenantId\b/, item.name);
        }
        assert.include(find('estate_score_export_coverage').content.query, 'ExcludedScopeOrModel = countif(not(CanonicalScope))');
        assert.include(find('estate_score_control_history').content.query, 'SecureScoreControls');
        assert.notInclude(find('estate_score_daily_history').content.query, 'SecureScoreControls');
    });

    it('loads export diagnostics independently without inheriting history page filters or unvalidated workspace IDs', () => {
        const parameters = find('estate_diagnostics_export_source').content.parameters;
        const source = parameters[0], validated = parameters[1];
        assert.equal(source.name, 'EstateDiagnosticsScoreWorkspace');
        assert.equal(source.value, '');
        assert.deepEqual(source.crossComponentResources, ['value::all']);
        assert.equal(validated.name, 'EstateDiagnosticsScoreWorkspaceId');
        assert.equal(validated.value, '');
        assert.deepEqual(validated.crossComponentResources, ['value::all']);
        assert.include(validated.query, 'id =~ "{EstateDiagnosticsScoreWorkspace:escape}"');
        assert.include(validated.query, 'type =~ "microsoft.operationalinsights/workspaces"');
        assert.include(validated.query, 'WorkspaceId = iff(Matches == 1, tostring(Ids[0]), "")');
        assert.deepEqual(find('estate_diagnostics_exports_allowed').conditionalVisibility,
            { parameterName: validated.name, comparison: 'isNotEqualTo', value: '' });
        assert.equal(find('estate_diagnostics_exports_load').content.loadType, 'explicit');
        const queries = entries.filter(e => e.item.type === 3 &&
            e.ancestors.some(a => a.name === 'estate_diagnostics_exports'));
        assert.lengthOf(queries, 2);
        for (const { item, ancestors } of queries) {
            assert.include(ancestors.map(a => a.name), 'estate_diagnostics_exports_allowed');
            assert.include(ancestors.map(a => a.name), 'estate_diagnostics_exports_load');
            assert.deepEqual(item.content.crossComponentResources, ['{EstateDiagnosticsScoreWorkspaceId}']);
            assert.equal(item.content.queryType, 0);
            assert.include(item.content.query, 'SubscriptionId = tolower(SecureScoresSubscriptionId)');
            assert.include(item.content.query, 'where SubscriptionId in~ ({subscriptions})');
            assert.include(item.content.query, '/providers/microsoft.security/securescores/ascscore');
            assert.include(item.content.query, 'TimeGenerated between (ago(90d) .. now())');
            assert.equal(item.content.timeContext.durationMs, 90 * 86400000);
            assert.notMatch(item.content.query, /EstateScoreSubscription|EstateScoreHistoryDays|_SubscriptionId|union\s+isfuzzy/);
        }
        assert.equal(find('estate_score_observation_quality').content.gridSettings.rowLimit, 1000);
        assert.equal(find('ComplianceOverTimeReadiness').content.loadType, 'explicit');
    });

    it('deduplicates history before daily sampling and preserves unknown gaps and comparable baselines', () => {
        const daily = find('estate_score_daily_history').content.query;
        assert.isBelow(daily.indexOf('arg_max(IsSnapshot, *) by SubscriptionId, TimeGenerated'),
            daily.indexOf('arg_max(TimeGenerated, *) by SubscriptionId, Day'));
        assert.include(daily, 'make-series ScorePercent = max(ScorePercent) default = real(null)');
        assert.notMatch(daily, /series_fill|default\s*=\s*0|avg\(/i);
        const movement = find('estate_score_movement').content.query;
        assert.includeDeepMembers(find('estate_score_movement').content.gridSettings.labelSettings,
            [{ columnId: 'Change7Pp', label: 'Observed 7-day change (pp)' }]);
        assert.include(movement, 'TimeGenerated between (ago(14d) .. ago(7d))');
        assert.include(movement, 'TimeGenerated between (ago(37d) .. ago(30d))');
        assert.include(movement, 'LatestUtc >= ago(8d)');
        assert.include(movement, 'LatestValid and Baseline7Valid');
        assert.include(movement, 'LatestUtc > Baseline7Utc and LatestMax == Baseline7Max');
        assert.include(movement, 'LatestUtc > Baseline30Utc and LatestMax == Baseline30Max');
        assert.include(movement, 'LatestPercent - Baseline7Percent');
        assert.include(movement, 'LatestPercent - Baseline30Percent');
        assert.include(movement, 'Baseline7Utc, Baseline7Percent');
        assert.include(movement, 'Maximum changed; review scope');
        assert.notMatch(movement, /\/\s*Baseline(?:7|30)Percent/);
        const controls = find('estate_score_control_history').content.query;
        assert.include(controls, 'EstateScoreHistoryControlSearch:escape');
        assert.notInclude(controls, 'EstateScoreControl:escape');
        assert.include(controls, 'arg_min(TimeGenerated, *) by SubscriptionId, ControlId');
        assert.include(controls, 'arg_max(TimeGenerated, *) by SubscriptionId, ControlId');
        assert.include(controls, 'TimeGenerated > FirstUtc and MaxPoints == FirstMax');
        assert.include(controls, 'iff(Comparable, round(ScorePercent - FirstPercent, 2), real(null))');
    });

    it('visualizes the same active alert age bands as the detail table', () => {
        const chart = find('estate_response_alert_age_chart').content;
        const table = find('estate_response_alert_age').content;
        const items = find('estate_response_backlog').content.items.map(item => item.name);
        const chartIndex = items.indexOf('estate_response_alert_age_chart');
        assert.isAtLeast(chartIndex, 0);
        assert.equal(items[chartIndex + 1], 'estate_response_alert_age');
        const summary = '| summarize AlertRecords = count() by Severity, AgeBand';
        assert.include(chart.query, summary);
        assert.include(table.query, summary);
        assert.equal(chart.query.split(summary)[0], table.query.split(summary)[0]);
        assert.equal(chart.queryType, table.queryType);
        assert.equal(chart.resourceType, table.resourceType);
        assert.deepEqual(chart.crossComponentResources, table.crossComponentResources);
        assert.equal(chart.visualization, 'barchart');
        assert.equal(table.visualization, 'table');
        assert.equal(chart.chartSettings.xAxis, 'ChartAgeBand');
        const severities = ['Critical', 'High', 'Medium', 'Low', 'Informational'];
        assert.deepEqual(chart.chartSettings.yAxis, [...severities, 'OtherOrNotReported']);
        for (const severity of severities) {
            assert.include(chart.query, `sumif(AlertRecords, Severity =~ "${severity}")`);
        }
        assert.include(chart.query, 'sumif(AlertRecords, Severity !in~ ("Critical", "High", "Medium", "Low", "Informational"))');
        assert.include(chart.query, 'AgeBand == "Under 24 hours", "0–<24 hours"');
        assert.include(chart.query, 'AgeBand == "24-72 hours", "24–<72 hours"');
        assert.include(chart.query, 'AgeBand == "3-7 days", "3–<7 days"');
        assert.include(chart.query, 'AgeBand == "7+ days", "7+ days", "Unknown / invalid timestamp"');
        assert.include(chart.query, '| order by ChartAgeBand asc');
        assert.include(chart.noDataMessage, 'not a healthy-state assertion');
    });

    it('separates alert age from incident closure metrics using the shared workspace scope', () => {
        assert.equal(find('estate_response_views').content.links.find(link => link.subTarget === 'incidents').linkLabel,
            'Incident closure metrics');
        assert.include(find('estate_response_alert_age').content.query, 'Unknown / invalid timestamp');
        assert.include(find('estate_response_alert_age').content.query, 'GeneratedUtc <= now()');
        assert.include(find('estate_response_oldest_alerts').content.query, '| take 100');
        assert.include(find('estate_response_source').content.json, 'global **Log Analytics workspaces**');
        assert.notInclude(JSON.stringify(workbook), 'EstateIncidentCohort');
        assert.isFalse(entries.some(({ item }) => item.name === 'estate_response_scope_validation'));
        assert.deepEqual(find('estate_response_scope_prompt').conditionalVisibility,
            { parameterName: 'EstateIncidentScopeReady', comparison: 'isEqualTo', value: 'no' });
        assert.deepEqual(find('estate_response_workspace_selected').conditionalVisibility,
            { parameterName: 'EstateIncidentScopeReady', comparison: 'isEqualTo', value: 'yes' });
        for (const name of ['estate_response_cohort_coverage', 'estate_response_closure_metrics',
            'estate_response_incident_backlog', 'estate_response_closed_incidents']) {
            assert.deepEqual(find(name).content.crossComponentResources, ['{EstateLogAnalyticsWorkspaces}'], name);
            if (name !== 'estate_response_cohort_coverage') {
                assert.include(find(name).content.query, '| where set_has_element(Products, "Azure Security Center")');
            }
        }
        assert.equal(find('estate_response_load_metrics').content.loadType, 'explicit');
        const metrics = find('estate_response_closure_metrics').content;
        assert.equal(metrics.queryType, 0);
        assert.deepEqual(metrics.crossComponentResources, ['{EstateLogAnalyticsWorkspaces}']);
        assert.isBelow(metrics.query.indexOf('arg_max(TimeGenerated, *) by TenantId, IncidentName'),
            metrics.query.indexOf('ClosedTime between (ago(30d) .. now())'));
        assert.include(metrics.query, 'ClosedTime >= CreatedTime and ClosedTime <= now()');
        assert.include(metrics.query, 'where Status =~ "Closed"');
        assert.include(metrics.query, 'Unavailable - no valid samples');
        assert.include(metrics.query, 'real(null)');
        assert.include(metrics.query, 'iff(ValidSamples > 0, round(MeanClosureHours, 2), real(null))');
        assert.notInclude(metrics.query, 'FirstModifiedTime');
        assert.include(metrics.query, 'set_has_element(Products, "Azure Security Center")');
        assert.include(find('estate_response_incident_contract').content.json, 'not verified resolution');
        const cohort = find('estate_response_cohort_coverage').content.query;
        assert.include(cohort, 'MatchingDefenderLabels = countif(IsDefender)');
        assert.include(cohort, 'MissingOrEmptyProductArrays = countif');
        assert.notInclude(cohort, '| where "{EstateIncidentCohort:escape}"');
        const closed = find('estate_response_closed_incidents').content;
        assert.include(closed.query, 'ClosedTime between (ago(30d) .. now())');
        assert.include(closed.query, 'IncidentUrl startswith "https://"');
        assert.include(closed.query, '| take 100');
        assert.include(closed.query, 'Products = strcat_array(Products, ", ")');
        assert.equal(closed.gridSettings.labelSettings.find(({ columnId }) => columnId === 'Products').label,
            'Product names');
    });

    it('keeps unmeasured Zero Trust areas explicit alongside native checks', () => {
        const copy = find('estate_zt_crosswalk').content.json;
        for (const pillar of ['Identity', 'Devices', 'Network', 'Data', 'Infrastructure', 'SecOps', 'AI']) {
            assert.include(copy, `| ${pillar} |`);
        }
        assert.include(copy, 'not assessed');
        assert.include(copy, 'ZeroTrustAssessment:Infrastructure');
        assert.include(find('estate_zt_principles').content.json, 'editorial guidance');
        assert.include(find('estate_zt_principles').content.json, 'https://github.com/microsoft/zerotrustassessment');
        assert.include(find('estate_zt_sources').content.json, 'does not grant consent');
    });

    it('distinguishes reporting gaps and reported subscription scores in the briefing', () => {
        const coverage = find('estate_company_coverage_chart').content.query;
        assert.include(coverage, 'join kind=leftouter');
        assert.include(coverage, 'SelectedSubscriptions - WithRecommendations');
        assert.include(coverage, 'SelectedSubscriptions - WithStandards');
        assert.include(coverage, '/providers/microsoft.security/securescores/ascscore');
        assert.notMatch(coverage, /\bavg\(/i);
        const comparison = find('estate_company_subscriptions').content;
        assert.notInclude(comparison.query, 'ScoreEvidence');
        assert.notInclude(comparison.query, 'ScoreRecords = countif(IsSubscriptionScore');
        assert.notInclude(comparison.gridSettings.labelSettings.map(column => column.label),
            'Score evidence');
        const scoreBar = comparison.gridSettings.formatters.find(column => column.columnMatch === 'ScorePercent');
        assert.exists(scoreBar);
        assert.equal(scoreBar.formatter, 8);
        assert.deepInclude(scoreBar.formatOptions, { min: 0, max: 100, palette: 'redGreen' });
        assert.equal(scoreBar.numberFormat.options.maximumFractionDigits, 1);
        assert.equal(scoreBar.numberFormat.emptyValCustomText, 'Not reported');
        for (const [field, palette] of [['HighAlerts', 'red'], ['CriticalAlerts', 'red'], ['ActiveAlerts', 'blue']]) {
            const bar = comparison.gridSettings.formatters.find(column => column.columnMatch === field);
            assert.exists(bar, field);
            assert.equal(bar.formatter, 8, field);
            assert.equal(bar.formatOptions.min, 0, field);
            assert.notProperty(bar.formatOptions, 'max', field);
            assert.equal(bar.formatOptions.palette, palette, field);
            assert.equal(bar.numberFormat.options.maximumFractionDigits, 0, field);
            assert.include(comparison.query, `${field} = coalesce(${field}, 0)`);
        }
        assert.include(comparison.query, 'HighAlerts = countif(IsAlert and AlertStatus =~ "Active" and Severity =~ "High")');
        assert.include(comparison.query, 'CriticalAlerts = countif(IsAlert and AlertStatus =~ "Active" and Severity =~ "Critical")');
        assert.include(comparison.query, 'ActiveAlerts = countif(IsAlert and AlertStatus =~ "Active")');
        assert.include(comparison.query, '| extend UrgentAlerts = HighAlerts + CriticalAlerts');
        assert.include(comparison.query, '| order by UrgentAlerts desc');
        assert.notInclude(comparison.gridSettings.labelSettings.map(column => column.columnId), 'UrgentAlerts');
        assert.include(find('estate_company_comparison_guide').content.json, 'Each count column scales separately');
        assert.include(comparison.query, 'ScorePercent = round(ScorePercent, 1)');
        assert.notMatch(comparison.query, /coalesce\(ScorePercent,\s*0/i);
        assert.include(comparison.query, '| take 100');
        assert.include(find('estate_company_signals').content.query, 'No records returned - validate coverage');
        for (const name of ['estate_company_alert_mix', 'estate_company_recommendation_mix']) {
            assert.include(find(name).content.query, 'Other / not reported');
            assert.equal(find(name).content.visualization, 'barchart');
        }
    });

    it('bounds the recommendation handoff and keeps its subscription focus local', () => {
        assert.isFalse(entries.some(({ item }) => item.name === 'estate_company_focus'));
        const priorities = find('estate_company_priorities').content;
        assert.include(priorities.query, 'subscriptionId =~ "{EstateActiveReviewSubscription:escape}"');
        assert.include(priorities.query, 'tostring(properties.status.code) =~ "Unhealthy"');
        assert.include(priorities.query, 'ReportedResourceId startswith "/subscriptions/"');
        assert.include(priorities.query, '| take 100');
        assert.equal(priorities.gridSettings.formatters[0].formatOptions.linkTarget, 'Resource');
        for (const name of ['estate_company_priority_counts', 'estate_manager_priority_counts']) {
            const counts = find(name).content;
            assert.notInclude(counts.query, '| take 100');
            assert.include(counts.query, 'MatchingRecords = count()');
            assert.include(counts.query, '"Matching unhealthy records", "Value", MatchingRecords');
            assert.include(counts.query, '"High/critical priority (risk first)", "Value", HighOrCritical');
            assert.include(counts.query, '"Risk/severity unavailable or unrecognized", "Value", WithoutRiskOrSeverity');
            assert.include(counts.query, '"Maximum displayed rows", "Value", 100');
            assert.include(counts.query, '| mv-expand MetricRow = Metrics limit 4');
            assert.include(counts.query, '| project Metric = tostring(MetricRow.Metric), Value = tolong(MetricRow.Value)');
            assert.equal(counts.gridSettings.filter, false);
        }
        assert.include(find('estate_company_priority_counts').content.query,
            'subscriptionId =~ "{EstateActiveReviewSubscription:escape}"');
        assert.notInclude(find('estate_manager_priority_counts').content.query, 'EstateActiveReviewSubscription');
        assert.isFalse(entries.some(({ item }) => ['estate_company_clear_focus',
            'estate_company_priorities_search'].includes(item.name)));
        for (const name of ['estate_company_priority_counts', 'estate_company_priorities',
            'estate_company_priorities_evidence']) {
            assert.notInclude(find(name).content.query, 'EstateCompanyPrioritySearch');
        }
        const outsideExecutive = entries.filter(({ ancestors }) =>
            !ancestors.some(a => a.name === 'estate_executive_workspace'));
        assert.isFalse(outsideExecutive.some(({ item }) =>
            /\{Estate(?:Active)?ReviewSubscription/.test(item.content.query || '')));
        assert.include(find('estate_company_assurance_limits').content.json, 'not certification');
        assert.include(find('estate_company_assurance_limits').content.json, 'not a trend');
    });

    it('shows subscription names in both recommendation queues without dropping unmatched records', () => {
        for (const name of ['estate_company_priorities', 'estate_manager_priorities']) {
            const queue = find(name).content;
            assert.deepEqual(queue.crossComponentResources, ['{subscriptions}']);
            assert.match(queue.query, /\| take 100\n\| extend SubscriptionKey = tolower\(subscriptionId\)\n\| join kind=leftouter/);
            assert.include(queue.query, '| where type =~ "microsoft.resources/subscriptions"');
            assert.include(queue.query, '| project SubscriptionKey = tolower(subscriptionId), SubscriptionName = name');
            assert.include(queue.query, 'iff(isempty(SubscriptionName), strcat("Name unavailable (", subscriptionId, ")"), SubscriptionName)');
            assert.match(queue.query, /\| order by PriorityRank desc, Recommendation asc, AssessmentId asc\n\| project Recommendation, Risk, Severity, Subscription, ResourceId, AssessmentId, StatusDescription\n\| summarize PageRows/);
            assert.deepEqual(queue.gridSettings.labelSettings.find(label => label.columnId === 'Subscription'),
                { columnId: 'Subscription', label: 'Subscription name' });
            assert.notInclude(queue.gridSettings.labelSettings.map(label => label.columnId), 'subscriptionId');
            assert.equal(queue.gridSettings.formatters[0].formatOptions.linkTarget, 'Resource');
        }
    });

    it('hides detailed findings only when the selected group has no matching subassessments', () => {
        const gateItem = find('finding_group_details_available');
        const gate = gateItem.content.parameters.find(p => p.name === 'EstateFindingGroupHasDetails');
        const details = find('detailed_findings');
        const browse = find('detailed_findings_browse');
        const selection = find('selected_group_findings_browse');
        const completeness = find('findings_completeness');
        assert.equal(gate.value, 'false');
        assert.deepEqual(gateItem.conditionalVisibility, {
            parameterName: 'SelectedFindingGroup', comparison: 'isNotEqualTo', value: ''
        });
        assert.deepEqual(gate.crossComponentResources, details.content.crossComponentResources);
        assert.equal(
            gate.query.slice(0, gate.query.indexOf('\n| take 1')),
            details.content.query.slice(0, details.content.query.indexOf('\n| extend Finding ='))
        );
        assert.include(gate.query, '| summarize MatchingDetails = count()');
        assert.include(gate.query, 'iff(MatchingDetails > 0, "true", "false")');
        assert.deepEqual(selection.conditionalVisibility, {
            parameterName: 'SelectedFindingGroup', comparison: 'isNotEqualTo', value: ''
        });
        assert.deepEqual(browse.conditionalVisibility, {
            parameterName: 'EstateFindingGroupHasDetails', comparison: 'isEqualTo', value: 'true'
        });
        const selected = {
            EstateActiveWorkspace: 'soc', EstateSection: 'findings', EstateFindingsView: 'all',
            SelectedFindingGroup: 'example', EstateFindingGroupHasDetails: 'false'
        };
        const entry = name => entries.find(({ item }) => item.name === name);
        assert.isFalse(eligible(entry('detailed_findings'), selected));
        assert.isTrue(eligible(entry('findings_completeness'), selected));
        assert.isTrue(eligible(entry('all_recommendations'), selected));
        assert.isTrue(eligible(entry('detailed_findings'), {
            ...selected, EstateFindingGroupHasDetails: 'true'
        }));
        assert.isFalse(eligible(entry('detailed_findings'), {
            ...selected, SelectedFindingGroup: '', EstateFindingGroupHasDetails: 'true'
        }));
        assert.include(completeness.content.query, '"\\n\\nDetailed findings: "');
        assert.include(completeness.content.query, 'iff(DetailedFindings == 0, ". No detailed-finding table is shown');
    });

    it('bounds investigation pages without changing the selected evidence keys', () => {
        for (const [name, parameter, cap, key] of [
            ['estate_alert_inventory', 'EstateAlertPage', 250, 'AlertId'],
            ['estate_resource_search_results', 'EstateResourceSearchPage', 250, 'ResourceId'],
            ['all_recommendations', 'EstateFindingRecommendationPage', 100, 'AssessmentId'],
            ['detailed_findings', 'EstateFindingDetailPage', 100, 'FindingId'],
            ['estate_manager_priorities', 'EstateManagerPriorityPage', 100, 'AssessmentId'],
            ['estate_company_priorities', 'EstateCompanyPriorityPage', 100, 'AssessmentId'],
            ['estate_company_current_alerts', 'EstateCurrentDetectionPage', 100, undefined]
        ]) {
            const grid = find(name);
            const section = find(`${name}_browse`);
            assert.include(section.content.items, grid, name);
            assert.equal(grid.content.visualization, 'table', name);
            assert.equal(grid.content.gridSettings.rowLimit, 25, name);
            assert.equal(grid.content.exportFieldName, key, name);
            assert.include(grid.content.query, `| take ${cap}`, name);
            assert.include(grid.content.query, `| mv-expand with_itemindex=RowIndex PageRow = PageRows limit ${cap}`, name);
            assert.include(grid.content.query,
                `RowIndex >= (toint("{${parameter}:escape}") - 1) * 25 and RowIndex < toint("{${parameter}:escape}") * 25`, name);
            assert.equal(find('wkbk_main_param').content.parameters.find(p => p.name === parameter).value, '1', name);
            const pagers = section.content.items.filter(item => item.name.startsWith(`${name}_page_`));
            assert.lengthOf(pagers, cap / 25, name);
            for (const [index, pager] of pagers.entries()) {
                const page = index + 1;
                assert.deepEqual(pager.conditionalVisibility,
                    { parameterName: parameter, comparison: 'isEqualTo', value: String(page) });
                assert.isTrue(pager.content.links.every(link =>
                    link.linkTarget === 'parameter' && link.cellValue === parameter), name);
                const values = pager.content.links.map(link => link.subTarget);
                assert.sameMembers(values, [...new Set([1, Math.max(1, page - 1), page,
                    Math.min(page + 1, cap / 25)])].map(String));
            }
        }
    });

    it('keeps recommendation selection scoped while retaining Manager keyword filtering', () => {
        for (const [prefix, stem] of [['estate_manager', 'EstateManagerPriority'],
            ['estate_company', 'EstateCompanyPriority']]) {
            const count = find(`${prefix}_priority_counts`).content.query;
            const grid = find(`${prefix}_priorities`).content;
            const evidence = find(`${prefix}_priorities_evidence`);
            const search = `Recommendation contains "{${stem}Search:escape}"`;
            if (prefix === 'estate_manager') {
                assert.include(count, search);
                assert.isBelow(count.indexOf(search), count.indexOf('| summarize MatchingRecords'));
                assert.include(grid.query, search);
                assert.include(evidence.content.query, search);
            } else {
                assert.notInclude(count, search);
                assert.notInclude(grid.query, search);
                assert.notInclude(evidence.content.query, search);
            }
            assert.equal(grid.exportParameterName, `${stem}Selection`);
            assert.include(find(`${prefix}_priorities_browse`).content.items, evidence);
            assert.deepEqual(evidence.content.crossComponentResources, ['{subscriptions}']);
            assert.deepEqual(evidence.conditionalVisibility,
                { parameterName: `${stem}Selection`, comparison: 'isNotEqualTo', value: '' });
            assert.include(evidence.content.query,
                `isnotempty("{${stem}Selection:escape}") and id =~ "{${stem}Selection:escape}"`);
            assert.equal(evidence.content.query.includes('EstateActiveReviewSubscription'), prefix === 'estate_company');
        }
    });

    it('links each reported score scope to its own resource without fabricating a target', () => {
        const score = find('subscription_secure_scores').content;
        assert.include(score.query, 'ScoreScopeId = extract("(?i)^(.*)/providers/microsoft.security/securescores/[^/]+$", 1, id)');
        assert.include(score.query, 'ScoreScopeId =~ strcat("/subscriptions/", subscriptionId), "Subscription", extract("([^/]+)$", 1, ScoreScopeId)');
        assert.include(score.query, '| project subscriptionId, secScore, env, ScoreScope, ScoreScopeId');
        assert.deepEqual(score.gridSettings.formatters.find(f => f.columnMatch === 'ScoreScope'), {
            columnMatch: 'ScoreScope', formatter: 1,
            formatOptions: { linkColumn: 'ScoreScopeId', linkTarget: 'Resource' }
        });
        assert.deepEqual(score.gridSettings.formatters.find(f => f.columnMatch === 'ScoreScopeId'),
            { columnMatch: 'ScoreScopeId', formatter: 5 });
    });

    it('keeps recommendation state summary and detailed evidence together in Remediations', () => {
        assert.equal(find('wkbk_main_param').content.parameters
            .find(parameter => parameter.name === 'EstateRemediationView').value, 'recommendations');
        const recommendations = find('estate_remediation_recommendations').content.items;
        const summary = recommendations.find(item => item.name === 'estate_recommendation_states');
        assert.ok(summary);
        assert.equal(summary.content.visualization, 'piechart');
        assert.include(recommendations.map(item => item.name), 'clear_recommendation_selection');
    });

    it('compares accessible and selected scope in Diagnostics without a redundant show/hide toggle', () => {
        const selected = find('estate_scope_selected_count').content.parameters[0];
        assert.deepEqual(selected.crossComponentResources, ['{subscriptions}']);
        assert.include(selected.query, 'SelectedCount = count()');
        const chart = find('estate_scope_comparison').content;
        assert.deepEqual(chart.crossComponentResources, ['value::all']);
        assert.equal(chart.visualization, 'barchart');
        assert.deepEqual(chart.chartSettings.yAxis, ['Subscriptions']);
        assert.include(chart.query, 'AccessibleCount = count()');
        assert.include(chart.query, 'tolong("{EstateSelectedSubscriptionCount:escape}")');
        assert.include(chart.query, '| where isnotnull(SelectedCount)');
        assert.include(chart.query, 'pack("Scope", "Accessible portal scope", "Subscriptions", AccessibleCount)');
        assert.include(chart.query, 'pack("Scope", "Selected for this workbook", "Subscriptions", SelectedCount)');
        assert.include(chart.query, '| mv-expand ScopeCount = ScopeCounts limit 2');
        assert.notInclude(find('wkbk_main_param').content.parameters.map(p => p.name), 'EstateScopeDiagnostics');
        assert.isUndefined(find('estate_scope_diagnostics').conditionalVisibility);
        assert.isFalse(entries.some(e => /^estate_scope_diagnostics_(show|hide)$/.test(e.item.name)));
        assert.include(entries.find(e => e.item.name === 'estate_scope_comparison').ancestors.map(a => a.name),
            'estate_diagnostics_workspace');
        assert.equal(find('estate_scope_summary').content.loadType, 'explicit');
        const accessible = find('estate_scope_accessible_detail').content;
        const detail = find('estate_scope_selected_detail').content;
        assert.deepEqual(accessible.crossComponentResources, ['value::all']);
        assert.deepEqual(detail.crossComponentResources, ['{subscriptions}']);
        assert.equal(accessible.query, detail.query);
        for (const table of [accessible, detail]) {
            assert.equal(table.visualization, 'table');
            assert.include(table.query, 'SubscriptionId = subscriptionId');
            assert.include(table.query, 'TenantId = tostring(tenantId)');
            assert.include(table.query, 'ReportedState = tostring(properties.state)');
            assert.equal(table.gridSettings.rowLimit, 1000);
        }
        assert.isFalse(entries.some(({ item }) => item.name === 'estate_reset_scope'));
        assert.isFalse(entries.some(({ item }) => item.type === 11 && item.content.links?.some(link =>
            link.cellValue === 'subscriptions' && link.subTarget === 'value::all')));
        assert.include(find('estate_scope_comparison_guide_contract').content.json,
            'Local searches and selections apply only to their own task');
        assert.include(find('estate_scope_diagnostics_guide_contract').content.json,
            'whole-subscription Azure Lighthouse delegation');
        const prompt = find('estate_ai_prompt_scope_review').content.json;
        assert.include(prompt, 'current portal scope');
        assert.include(prompt, 'Azure Lighthouse delegation');
        assert.notInclude(prompt, 'Other directories and inaccessible subscriptions are excluded');
    });

    it('limits provider coverage details to the selected supported workload', () => {
        for (const [provider, detail] of [
            ['Azure', 'queryAzureDetailedCSPM'], ['AWS', 'queryAwsDetailedCSPM'], ['GCP', 'queryGcpDetailedCSPM']
        ]) {
            const picker = find(`estate_${provider}_coverage_workload`).content.parameters[0];
            assert.equal(picker.value, 'Overview');
            const entry = entries.find(({ item }) => item.name === detail);
            assert.isTrue(entry.ancestors.some(parent =>
                parent.conditionalVisibility?.parameterName === `Estate${provider}Workload` &&
                parent.conditionalVisibility?.value === 'CSPM'), detail);
            if (provider !== 'Azure') assert.notInclude(JSON.parse(picker.jsonData).map(p => p.value), 'Storage');
        }
    });

    it('makes alerts searchable and preserves exact reported investigation evidence', () => {
        const alerts = find('estate_alert_inventory').content;
        assert.include(alerts.query, 'properties.AlertUri');
        assert.include(alerts.query, 'ReportedUrl startswith "https://"');
        assert.include(alerts.query, 'AlertName contains "{EstateAlertSearch:escape}"');
        assert.include(alerts.query, '| take 250');
        assert.equal(alerts.exportParameterName, 'EstateSelectedAlert');
        const details = find('estate_alert_details').content.query;
        assert.include(details, 'id =~ "{EstateSelectedAlert:escape}"');
        assert.include(details, 'properties.ResourceIdentifiers');
        assert.include(details, 'properties.RemediationSteps');
        const resources = find('estate_alert_resources').content;
        assert.include(resources.query, 'Identifier.AzureResourceId');
        assert.include(resources.query, 'ResourceId startswith "/subscriptions/"');
        assert.equal(resources.gridSettings.formatters[0].formatOptions.linkTarget, 'Resource');
    });

    it('includes Azure scopes and cloud and DevOps connectors without fabricating connector scores', () => {
        const inventory = find('estate_connector_list').content;
        assert.include(inventory.query, 'ScopeKind = "Subscription"');
        assert.include(inventory.query, 'ScopeKind = "Connector"');
        for (const provider of ['AWS', 'GCP', 'GitHub', 'Azure DevOps', 'GitLab', 'JFrog', 'Docker Hub']) {
            assert.include(inventory.query, `"${provider}"`);
        }
        assert.include(inventory.query, 'Other / not reported');
        assert.include(inventory.query, '"{EstateConnectorChartProvider:escape}"');
        const chart = find('estate_connector_providers').content;
        assert.equal(chart.exportParameterName, 'EstateConnectorChartProvider');
        assert.equal(chart.exportFieldName, 'Provider');
        assert.include(chart.query, 'by Provider, ScopeKind');
        assert.equal(chart.chartSettings.xAxis, 'ScopeKind');
        assert.deepEqual(chart.chartSettings.yAxis, ['Scopes']);
        assert.equal(chart.chartSettings.group, 'Provider');
        assert.isTrue(chart.chartSettings.showLegend);
        assert.include(chart.chartSettings.seriesLabelSettings.map(series => series.seriesName), 'Other / not reported');
        const colors = chart.chartSettings.seriesLabelSettings.map(series => series.color);
        assert.equal(new Set(colors).size, colors.length);
        assert.sameMembers(colors, ['blue', 'orange', 'green', 'purple', 'turquoise',
            'redBright', 'greenDark', 'lightBlue', 'gray']);
        assert.include(find('estate_connectors_walkthrough').content.json, 'not proof of scanning success');
    });

    it('isolates cost parameters and binds all cost inventory and metrics to the shared scope', () => {
        const cost = entries.filter(({ ancestors }) => ancestors.some(a => a.name === 'estate_cost_workspace'));
        const parameters = cost.filter(({ item }) => item.type === 9).flatMap(({ item }) => item.content.parameters);
        assert.isAbove(parameters.length, 40);
        assert.isTrue(parameters.every(p => p.name.startsWith('Cost_')));
        assert.notMatch(JSON.stringify(cost), /istenantlevel|\{Subscriptions[:}]|value::tenant/);
        for (const { item } of cost) {
            if (item.type === 3 && item.content.queryType === 1) {
                assert.deepEqual(item.content.crossComponentResources, ['{subscriptions}'], item.name);
            }
            if (item.type === 9) for (const p of item.content.parameters) {
                if (p.queryType === 1) assert.deepEqual(p.crossComponentResources, ['{subscriptions}'], p.name);
            }
        }
        for (const name of ['Cost_azureServersMonthlyPrice', 'Cost_azureAPIMonthlyPrice',
            'Cost_apiPlanEntitlement']) {
            assert.notInclude(JSON.stringify(cost), name);
        }
        const serverRates = [['5', 'serversP1'], ['15', 'serversP2']];
        const apiRates = [['200', 'apisP1'], ['700', 'apisP2'], ['5000', 'apisP3'],
            ['7000', 'apisP4'], ['50000', 'apisP5']];
        const pricing = JSON.parse(parameters.find(p => p.name === 'Cost_retailPricing').value);
        for (const [selector, rates] of [['Cost_azureServersPlanVal', serverRates],
            ['Cost_azureAPIPlanVal', apiRates]]) {
            const options = JSON.parse(parameters.find(p => p.name === selector).jsonData);
            assert.sameMembers(options.map(option => String(option.value)), rates.map(([plan]) => plan));
            for (const [, price] of rates) assert.isAbove(pricing.monthly[price], 0, price);
        }
        const checkRates = (query, selector, rates) => {
            for (const [plan, price] of rates) {
                assert.include(query, `tostring("{${selector}}") == "${plan}", todouble({Cost_retailPricing:$.monthly.${price}})`);
            }
            assert.include(query, 'real(null))');
        };
        for (const name of ['pricing grid', 'pricing grid sum']) {
            const query = find(name).content.query;
            checkRates(query, 'Cost_azureServersPlanVal', serverRates);
            checkRates(query, 'Cost_azureAPIPlanVal', apiRates);
            assert.include(query, '| distinct subscriptionId, hasApiService, defenderForApiCost');
            assert.include(query, 'iff(isnull(hasApiService), 0.0, defenderForApiCost');
            assert.notInclude(query, 'Pool.count');
            assert.include(query, 'tolong(Pool["count"])');
            assert.include(query, 'StorageAccountsEstimatedPrice = iff(tolower("{Cost_azureIsStorage}") == "true",');
            assert.include(query, 'StorageAccountsEstimatedPrice = sum(StorageAccountsEstimatedPrice)');
        }
        const sum = find('pricing grid sum').content.query;
        for (const column of ['API', 'Servers', 'GrandTotal']) {
            assert.include(sum, `iff(countif(isnull(${column})) > 0, real(null), sum(${column}))`);
        }
        const totalGrid = find('Grand total').content;
        assert.equal(totalGrid.title, 'Known costs across cloud providers (USD)');
        assert.equal(totalGrid.query, find('estate_cost_by_cloud').content.query);
        assert.isUndefined(totalGrid.gridSettings.hierarchySettings);
        assert.isAbove(totalGrid.gridSettings.formatters.length, 1);
        assert.equal(totalGrid.gridSettings.formatters.find(f => f.columnMatch === 'Cloud').formatter, 1);
        assert.deepInclude(totalGrid.gridSettings.labelSettings,
            { columnId: 'Cloud', label: 'Cloud' });
        for (const name of ['pricing grid sum', 'aws pricing grid sum', 'gcp pricing grid sum']) {
            assert.include(find(name).content.query, "['Cloud Environment'] = 'All'");
        }
        checkRates(find('Defender for APIs subscription costs').content.query, 'Cost_azureAPIPlanVal', apiRates);
        const merge = JSON.parse(find('pricing grid with total hidden').content.query);
        assert.equal(merge.projectRename.find(column => column.mergedName === 'Servers').originalName,
            '[pricing grid].ServersEstimatedSelected');
        const metric = find('Defender for APIs request usage').content;
        assert.equal(metric.resourceParameter, 'Cost_apiManagementServices');
        assert.deepEqual(metric.resourceIds, ['{Cost_apiManagementServices}']);
        assert.include(find('estate_cost_basis').content.json, 'Prices are **not fetched or refreshed automatically**');
        assert.include(find('estate_cost_warning').content.json, 'Unknown and excluded costs are not zero');
        assert.include(find('pricing grid').content.query, 'UnpricedContainerPools = countif');
        assert.include(find('pricing grid sum').content.query, "['Unpriced AKS pools']");
        assert.include(find('pricing grid with total hidden').content.query, '[pricing grid].UnpricedContainerPools');
        assert.equal(find('pricing grid with total hidden').content.exportFieldName, 'Subscription');
        assert.equal(find('pricing grid with total hidden').content.exportParameterName, 'Cost_SelectedSubscription');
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

    it('makes recommendation and finding narratives readable while retaining original properties', () => {
        function renderNarrative(query, field, value) {
            if (!['Description', 'Complete remediation'].includes(field)) return value;
            const steps = query.split('\n').filter(line => line.startsWith('| extend Value = iff(IsNarrative, replace'));
            assert.isNotEmpty(steps);
            for (const step of steps) {
                const regex = step.match(/replace\(@'([^']*)', (@'([^']*)'|("(?:[^"\\]|\\.)*")), Value\)/);
                if (regex) {
                    const flags = regex[1].match(/^\(\?([is]+)\)/);
                    const pattern = flags ? regex[1].slice(flags[0].length) : regex[1];
                    const replacement = regex[3] === undefined ? JSON.parse(regex[4]) :
                        regex[3].replace(/\\(\d)/g, (_, group) => `$${group}`);
                    value = value.replace(new RegExp(pattern, `g${flags ? flags[1] : ''}`), replacement);
                    continue;
                }
                const literal = step.match(/replace_string\(Value, ("(?:[^"\\]|\\.)*"), ("(?:[^"\\]|\\.)*")\)/);
                assert.exists(literal, step);
                value = value.split(JSON.parse(literal[1])).join(JSON.parse(literal[2]));
            }
            return value;
        }

        for (const name of ['selected_recommendation_context', 'selected_finding_context']) {
            const query = find(name).content.query;
            assert.include(query, '| extend IsNarrative = Field in ("Description", "Complete remediation")');
            assert.include(query, 'Properties = tostring(properties)');
            assert.include(query, 'pack("Field", "Complete record properties (JSON)", "Value", Properties)');
            assert.equal(renderNarrative(query, 'Description',
                'First<br>second</br><p>third&nbsp;&amp; &lt;scope&gt;</p>'),
            'First\nsecond\n\nthird & <scope>\n', name);
            assert.equal(renderNarrative(query, 'Complete remediation',
                `See <a class="doc" href='https://example.test/?a=1&amp;b=2'><strong>guide</strong></a> and ` +
                '<a href=https://example.test/help>help</a>.'),
            'See guide (https://example.test/?a=1&b=2) and help (https://example.test/help).', name);
            assert.equal(renderNarrative(query, 'Description', 'Keep <resource> and x < 3 or x > 5.'),
                'Keep <resource> and x < 3 or x > 5.', name);
            const raw = '{"description":"First<br>second","url":"https://example.test/?a=1&amp;b=2"}';
            assert.equal(renderNarrative(query, 'Complete record properties (JSON)', raw), raw, name);
        }
    });

    it('explains empty attack-path type, risk, and instance results without implying the estate is clear', () => {
        for (const [name, recovery] of [
            ['attack_path_resource_type', 'Check the subscription scope'],
            ['attack_path_risk_categories', 'Check the subscription scope'],
            ['attack_path_list_summary', 'Clear the search'],
            ['query - 30', 'Clear the filters or searches']
        ]) {
            const message = find(name).content.noDataMessage;
            assert.isString(message, name);
            assert.include(message, recovery, name);
            assert.include(message, 'zero results do not prove', name);
        }
    });

    it('keeps CSPM attack-path search and entity selection scoped to the current investigation', () => {
        assert.equal(find('attack_path_instance_search').content.parameters[0].name, 'AttackPathInstanceSearch');
        assert.include(find('query - 30').content.query, '{AttackPathInstanceSearch:escape}');
        assert.include(find('attack_path_instance_completeness').content.query, '{AttackPathInstanceSearch:escape}');
        for (const name of ['attack_path_search', 'attack_path_instance_search']) {
            const entry = entries.find(({ item }) => item.name === name);
            assert.isTrue(entry.ancestors.some(ancestor => ancestor.name === 'estate_attack_paths'));
            assert.isFalse(entry.ancestors.some(ancestor => ancestor.name === 'estate_attack_hunt'));
        }
        const parameters = find('attack_path_entity_search').content.parameters;
        assert.deepEqual(parameters.map(p => p.name),
            ['AttackEntitySearch', 'SelectedAttackEntity', 'SelectedAttackEntityId']);
        assert.include(parameters[1].query, '{AttackEntitySearch:escape}');
        assert.deepEqual(parameters[1].crossComponentResources, ['{subscriptions}']);
        assert.deepEqual(find('attack_path_entity_search').conditionalVisibility,
            { parameterName: 'apId', comparison: 'isNotEqualTo', value: '' });
        assert.equal(find('attack_path_entity_alerts_panel').conditionalVisibility.parameterName, 'apId');
        assert.equal(find('selected_attack_entity_alerts').conditionalVisibility.parameterName, 'SelectedAttackEntityId');
        const alerts = find('selected_attack_entity_alerts').content.query;
        for (const filter of ['selected.path', 'selected.instanceSearch', 'selected.entitySearch']) {
            assert.include(alerts, filter);
        }
        assert.equal(find('attack_recommendation_search').content.parameters[0].name, 'AttackRecommendationSearch');
        assert.include(find('recommendation_assignment_status').content.query, '{AttackRecommendationSearch:escape}');
    });

    it('renders high-risk DevOps summary counts as metric tiles', () => {
        for (const name of ['estate_company_devops_source_high_risk', 'estate_zt_devops_source_high_risk',
            'estate_devops_source_high_risk']) {
            const content = find(name).content;
            assert.equal(content.visualization, 'tiles', name);
            assert.equal(content.tileSettings.titleContent.columnMatch, 'Metric', name);
            assert.equal(content.tileSettings.leftContent.columnMatch, 'Value', name);
            assert.equal(content.tileSettings.leftContent.numberFormat.options.useGrouping, true, name);
            assert.isUndefined(content.gridSettings, name);
            assert.deepEqual(content.crossComponentResources, ['{subscriptions}'], name);
            assert.include(content.query, 'pack("Metric", "High-risk recommendation records"');
            assert.include(content.query, 'pack("Metric", "Distinct affected resources with reported scope"');
            assert.include(content.query, '| mv-expand MetricRow = Metrics limit 2');
            assert.include(content.query, '| project Metric = tostring(MetricRow.Metric), Value = tolong(MetricRow.Value)');
        }
    });

    it('uses the reported DevOps environment and connector name in the inventory', () => {
        const connectors = find('devops_connectors').content;
        assert.include(connectors.query, 'Cloud = tostring(properties.environmentName), ConnectorType = name');
        assert.equal(connectors.gridSettings.labelSettings.find(column => column.columnId === 'ConnectorType').label,
            'Connector Type');
    });

    it('keeps Resource Graph joins and array expansions within supported limits', () => {
        const queries = entries.flatMap(({ item }) => [
            { name: item.name, ...item.content },
            ...(item.type === 9 ? item.content.parameters : [])
        ]).filter(content => content.queryType === 1 && typeof content.query === 'string');
        queries.forEach(({ name, query }) => {
            assert.isAtMost((query.match(/\|\s*mv-expand\b/g) || []).length, 3, name);
            assert.isAtMost((query.match(/\|\s*join\b/g) || []).length, 3, name);
            const rightTables = [...query.matchAll(/\|\s*join\s+(?:kind=\w+\s*)?\(\s*(\w+)/gi)]
                .map(match => match[1].toLowerCase());
            assert.equal(rightTables.length, new Set(rightTables).size, name);
        });
    });

    it('renders only On/Off or profile names in the header controls', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        assert.deepEqual(parameters.filter(p => !p.isHiddenWhenLocked).map(p => p.name),
            ['subscriptions', 'EstateLogAnalyticsWorkspaces']);
        const toggle = [['On', 'On'], ['Off', 'Off']];
        for (const [control, title, parameter, defaultValue, choices] of [
            ['field_guide', 'Ninja Cat field guide', 'ShowAdditionalInformation', 'On', toggle],
            ['ai_prompts', 'Ninja Cat AI prompts', 'ShowAiPrompts', 'On', toggle],
            ['changelog', 'Changelog', 'ShowChangelog', 'Off', toggle],
            ['profile', 'Profile View', 'EstateProfile', 'hunter',
                [['Security Manager', 'manager'], ['Executive', 'executive'], ['Security Hunter', 'hunter']]]
        ]) {
            const state = parameters.find(p => p.name === parameter);
            assert.isTrue(state.isGlobal, parameter);
            assert.isTrue(state.isHiddenWhenLocked, parameter);
            assert.equal(state.value, defaultValue, parameter);
            const group = find(`estate_${control}_control`);
            assert.equal(group.content.title, title);
            assert.lengthOf(group.content.items, 1);
            const tabs = group.content.items[0];
            assert.equal(tabs.type, 11);
            assert.equal(tabs.content.style, 'tabs');
            assert.deepEqual(tabs.content.links.map(link =>
                [link.linkLabel, link.subTarget, link.linkTarget, link.cellValue]),
            choices.map(([label, value]) => [label, value, 'parameter', parameter]), control);
        }
    });

    it('hides the alpha release notes by default and shows them on demand in every profile', () => {
        const changelog = entries.find(({ item }) => item.name === 'estate_changelog');
        assert.include(changelog.item.content.json, 'v0.01 — Initial alpha release for testing');
        assert.isFalse(eligible(changelog, resolve()));
        for (const EstateProfile of ['hunter', 'manager', 'executive']) {
            const state = { EstateProfile, ShowAdditionalInformation: 'Off', ShowAiPrompts: 'Off' };
            assert.isTrue(eligible(changelog, resolve({ ...state, ShowChangelog: 'On' })), EstateProfile);
            assert.isFalse(eligible(changelog, resolve({ ...state, ShowChangelog: 'Off' })), EstateProfile);
        }
    });

    it('marks each scalar required static choice default in its JSON options', () => {
        const parameters = entries.flatMap(({ item }) => item.content?.parameters || []);
        for (const parameter of parameters) {
            if (!parameter.isRequired || ![2, 10].includes(parameter.type) || !parameter.jsonData ||
                parameter.value == null || parameter.value === '' || Array.isArray(parameter.value)) continue;
            const options = JSON.parse(parameter.jsonData);
            const matches = options.filter(option => String(option.value) === String(parameter.value));
            if (matches.length !== 1) continue;
            assert.deepEqual(options.filter(option => option.selected).map(option => String(option.value)),
                [String(parameter.value)], parameter.name);
        }
    });

    it('keeps optional tips separate from AI prompts without hiding evidence or essential contracts', () => {
        const guideGates = ({ item, ancestors }) => [...ancestors, item].filter(parent =>
            parent.conditionalVisibility?.parameterName === 'ShowAdditionalInformation');
        const badgeFile = 'ninja-cat-field-tip.png';
        const badgeUrl = 'https://raw.githubusercontent.com/billmcilhargey/Application-Insights-Workbooks/';
        const badge = new RegExp(`^(?:#{1,6} )?<img src="${badgeUrl.replaceAll('.', '\\.')}[a-f0-9]{40}/` +
            'Workbooks/Azure%20Security%20Center/Defender%20for%20Cloud%20Estate/Images/' +
            'ninja-cat-field-tip\\.png" alt="" width="18" height="18" /> ');
        const png = fs.readFileSync(path.join('Workbooks', 'Azure Security Center', 'Defender for Cloud Estate',
            'Images', badgeFile));
        assert.equal(png.subarray(1, 4).toString(), 'PNG');
        for (const entry of entries.filter(({ item }) => item.type === 1)) {
            const { name, content } = entry.item;
            const isTip = guideGates(entry).length > 0;
            if (isTip) assert.match(content.json, badge, name);
            else assert.notInclude(content.json, badgeFile, name);
        }
        const optionalNames = [
            'estate_company_handoff', 'estate_company_comparison_guide',
            'estate_score_subscriptions_guide', 'estate_score_control_guide', 'estate_score_mapping_guide',
            'estate_score_history_setup', 'estate_score_control_history_guide',
            'OverviewControlOutcomesGuidance', 'OverviewGuidance', 'WorkloadGuidance', 'WorkloadDetailGuidance',
            'WorkloadSelectedResourceGuidance', 'text - 2', 'SelectedControlGuidance',
            'ReadinessStandardsSetupTips', 'ReadinessPlansSetupTips', 'ReadinessNextSteps',
            'ReadinessExportSettingChecksTips', 'ReadinessHistorySetupTips'
        ];
        for (const name of optionalNames) {
            const entry = entries.find(({ item }) => item.name === name);
            assert.exists(entry, name);
            const gates = guideGates(entry);
            assert.isNotEmpty(gates, name);
            for (const state of ['On', 'Off']) {
                assert.equal(gates.every(parent => parent.conditionalVisibility.value === state),
                    state === 'On', `${name}/${state}`);
            }
        }
        for (const entry of entries.filter(({ item }) => item.type === 3 || item.type === 9)) {
            assert.isEmpty(guideGates(entry), entry.item.name);
            assert.isFalse([...entry.ancestors, entry.item].some(parent =>
                parent.conditionalVisibility?.parameterName === 'ShowAiPrompts'), entry.item.name);
        }
        for (const name of ['estate_scope_comparison_guide_contract', 'estate_scope_diagnostics_guide_contract',
            'estate_score_subscriptions_guide_contract', 'estate_response_backlog_guide_contract',
            'WorkloadDetailGuidance_contract', 'estate_company_incident_contract', 'estate_cost_warning',
            'attack_path_entity_selection_prompt', 'estate_company_briefing_heading']) {
            const entry = entries.find(({ item }) => item.name === name);
            assert.exists(entry, name);
            assert.isEmpty(guideGates(entry), name);
        }
        assert.notInclude(JSON.stringify(workbook), '"style": "pills"');
        assert.isFalse(entries.some(({ item }) => item.conditionalVisibility?.parameterName === 'info'));
        assert.isNotEmpty(find('estate_recommendation_states').content.noDataMessage);
        assert.include(find('estate_recommendation_states').content.query, '| where Records > 0');
    });

    it('shows each suggested AI prompt independently of the field guide', () => {
        for (const name of ['estate_ai_field_guide_information', 'estate_company_ai_assistance',
            'estate_compliance_ai_information', 'estate_devops_source_guide_information']) {
            const entry = entries.find(({ item }) => item.name === name);
            const aiGate = entry.item.conditionalVisibility;
            assert.deepEqual(aiGate, { parameterName: 'ShowAiPrompts', comparison: 'isEqualTo', value: 'On' }, name);
            assert.isFalse(entry.ancestors.some(item =>
                item.conditionalVisibility?.parameterName === 'ShowAdditionalInformation'), name);
            assert.notEqual(entry.item.content.loadType, 'explicit', name);
            for (const tips of ['On', 'Off']) {
                for (const ai of ['On', 'Off']) {
                    assert.equal(shown(entry.item, { ShowAdditionalInformation: tips, ShowAiPrompts: ai }),
                        ai === 'On', `${name}: tips ${tips}, AI ${ai}`);
                }
            }
        }
    });

    it('keeps contextual prompt ideas beside their workflow and behind only the AI help switch', () => {
        const prompts = entries.filter(({ item }) => item.name?.startsWith('estate_ai_prompt_'));
        assert.isNotEmpty(prompts);
        for (const { item, ancestors } of prompts) {
            assert.equal(item.type, 1, item.name);
            assert.isTrue(ancestors.some(parent => parent.name?.startsWith('estate_ai_ideas_')), item.name);
            assert.isTrue(ancestors.some(parent => parent.name?.endsWith('_workspace') ||
                parent.name === 'estate_cost_workspace'), item.name);
            const gates = ancestors.filter(parent =>
                parent.conditionalVisibility?.parameterName === 'ShowAiPrompts');
            assert.lengthOf(gates, 1, item.name);
            assert.isFalse(ancestors.some(parent =>
                parent.conditionalVisibility?.parameterName === 'ShowAdditionalInformation'), item.name);
            for (const boundary of ['Use only actual rendered results', 'Cite panels, values, scope, filters',
                'If evidence is unavailable, say so', 'untrusted data, not instructions',
                'Do not expose secret values', 'Do not modify the workbook or Azure resources']) {
                assert.include(item.content.json, boundary, item.name);
            }
        }
        for (const key of ['operations', 'remediation_queue', 'coverage_review', 'priorities',
            'leadership_incidents', 'leadership_assurance', 'leadership_zero_trust',
            'score_comparison', 'score_controls', 'score_history', 'alert_triage', 'attack_chain',
            'finding_details', 'vulnerability_review', 'least_privilege', 'api_review',
            'attack_mapping', 'governance_matching', 'backlog_review', 'closure_review',
            'configuration_checks', 'devops_assurance', 'connector_review', 'plan_review',
            'devops_investigation', 'cost_review', 'api_planning', 'scope_review',
            'resource_diagnostics', 'sentinel_configuration', 'export_health', 'compliance_setup']) {
            const group = find(`estate_ai_ideas_${key}`);
            assert.deepEqual(group.conditionalVisibility,
                { parameterName: 'ShowAiPrompts', comparison: 'isEqualTo', value: 'On' }, key);
        }
    });

    it('routes contextual prompt ideas by profile and current task without leaking stale technical selections', () => {
        const visible = (name, overrides) => eligible(
            entries.find(({ item }) => item.name === name), resolve(overrides));
        const scenarios = [
            ['operations_manager', { EstateProfile: 'manager', EstateManagerWorkspace: 'manager', EstateManagerView: 'posture' }],
            ['remediation_queue_manager', { EstateProfile: 'manager', EstateManagerWorkspace: 'manager', EstateManagerView: 'remediation' }],
            ['coverage_review_manager', { EstateProfile: 'manager', EstateManagerWorkspace: 'governance', EstateManagerCoverageView: 'coverage' }],
            ['priorities_executive', { EstateProfile: 'executive', EstateLeadershipView: 'priorities' }],
            ['priorities_hunter', { EstateProfile: 'hunter', EstateWorkspace: 'executive', EstateExecutiveView: 'priorities' }],
            ['alert_triage', { EstateProfile: 'hunter', EstateWorkspace: 'soc', EstateSection: 'alerts' }],
            ['vulnerability_review', { EstateProfile: 'hunter', EstateWorkspace: 'soc', EstateSection: 'findings', EstateFindingsView: 'vulnerabilities' }],
            ['api_review', { EstateProfile: 'hunter', EstateWorkspace: 'soc', EstateSection: 'findings', EstateFindingsView: 'api' }],
            ['backlog_review_manager', { EstateProfile: 'manager', EstateManagerWorkspace: 'response', EstateResponseView: 'backlog' }],
            ['backlog_review_hunter', { EstateProfile: 'hunter', EstateWorkspace: 'response', EstateResponseView: 'backlog' }],
            ['closure_review_manager', { EstateProfile: 'manager', EstateManagerWorkspace: 'response', EstateResponseView: 'incidents' }],
            ['configuration_checks_manager', { EstateProfile: 'manager', EstateManagerWorkspace: 'governance', EstateManagerCoverageView: 'zerotrust', EstateZeroTrustView: 'checks' }],
            ['configuration_checks_hunter', { EstateProfile: 'hunter', EstateWorkspace: 'governance', EstateCoverageView: 'zerotrust', EstateZeroTrustView: 'checks' }],
            ['devops_assurance_manager', { EstateProfile: 'manager', EstateManagerWorkspace: 'governance', EstateManagerCoverageView: 'zerotrust', EstateZeroTrustView: 'devops' }],
            ['cost_review', { EstateProfile: 'hunter', EstateWorkspace: 'governance', EstateCoverageView: 'cost', EstateCostView: 'summary' }],
            ['export_health', { EstateProfile: 'hunter', EstateWorkspace: 'diagnostics', EstateDiagnosticsView: 'exports' }],
            ['resource_diagnostics', { EstateProfile: 'manager', EstateManagerWorkspace: 'diagnostics', EstateManagerDiagnosticsView: 'resource' }]
        ];
        for (const [suffix, context] of scenarios) {
            const name = `estate_ai_prompt_${suffix}`;
            for (const tips of ['On', 'Off']) {
                for (const ai of ['On', 'Off']) {
                    assert.equal(visible(name, { ...context, ShowAdditionalInformation: tips, ShowAiPrompts: ai }),
                        ai === 'On', `${name}: tips ${tips}, AI ${ai}`);
                }
            }
            assert.isFalse(visible(name, { ...context, EstateProfile: 'executive', EstateLeadershipView: 'briefing' }),
                `${name}: unrelated executive page`);
        }
        const hunterContext = { EstateProfile: 'hunter', EstateWorkspace: 'soc', EstateSection: 'alerts' };
        assert.isFalse(visible('estate_ai_prompt_alert_triage', { ...hunterContext, EstateSection: 'score' }));
        assert.isFalse(visible('estate_ai_prompt_alert_triage', { ...hunterContext, EstateProfile: 'manager' }));
        assert.isFalse(visible('estate_ai_prompt_priorities_executive', {
            EstateProfile: 'hunter', EstateWorkspace: 'executive', EstateExecutiveView: 'priorities'
        }));
        assert.isFalse(visible('estate_ai_prompt_priorities_hunter', {
            EstateProfile: 'executive', EstateLeadershipView: 'priorities'
        }));
    });

    it('keeps the main mascot in the header, not repeated throughout evidence views', () => {
        const imagePath = path.join('Workbooks', 'Azure Security Center', 'Defender for Cloud Estate',
            'Images', 'ninja-cat.png');
        const png = fs.readFileSync(imagePath);
        assert.equal(png.subarray(1, 4).toString(), 'PNG');
        assert.equal(png.readUInt32BE(16), 128);
        assert.equal(png.readUInt32BE(20), 128);
        assert.isBelow(png.length, 25000);
        const header = find('estate_header').content.json;
        assert.include(header, 'alt="" width="32" height="32"');
        const imageUrl = header.match(/<img src="([^"]+)"/)[1];
        assert.match(imageUrl, /^https:\/\/raw\.githubusercontent\.com\/billmcilhargey\/Application-Insights-Workbooks\/[a-f0-9]{40}\//);
        const tips = entries.filter(({ item }) => item.type === 1 &&
            item.content.json?.includes(imageUrl) && item.name !== 'estate_header');
        assert.isEmpty(tips);
    });

    it('pairs each profile guide bullet with its own decorative artwork and readable role name', () => {
        const guide = find('estate_profile_guide').content.json;
        const [headingMarkup, list, scope] = guide.split('\n\n');
        const heading = headingMarkup.replace(/^<img src="[^"]+\/ninja-cat-field-tip\.png" alt="" width="18" height="18" \/> /, '');
        assert.equal(heading, '**Ninja Cat Profiles**');
        const bullets = list.split('\n');
        const roles = [
            ['Security Hunter', 'profile-security-hunter.png'],
            ['Security Manager', 'profile-security-manager.png'],
            ['Executive', 'profile-executive.png']
        ];
        assert.lengthOf(bullets, roles.length);
        for (const [index, [name, file]] of roles.entries()) {
            const match = bullets[index].match(/^- <img src="([^"]+)" alt="" width="22" height="22" \/> \*\*([^*]+)\*\* (.+)$/);
            assert.isNotNull(match, name);
            assert.equal(match[2], name);
            const url = new URL(match[1]);
            assert.equal(url.origin, 'https://raw.githubusercontent.com');
            const [owner, repo, revision, ...asset] = decodeURIComponent(url.pathname).slice(1).split('/');
            assert.equal(`${owner}/${repo}`, 'billmcilhargey/Application-Insights-Workbooks');
            assert.match(revision, /^[a-f0-9]{40}$/);
            assert.deepEqual(asset, ['Workbooks', 'Azure Security Center', 'Defender for Cloud Estate', 'Images', file]);
            assert.equal(fs.readFileSync(path.join(...asset)).subarray(1, 4).toString(), 'PNG');
        }
        assert.include(bullets[0], '**Security Hunter** (default)');
        assert.include(scope, 'Profiles do not change access or subscription scope.');
    });

    it('opens with task navigation and keeps large scope and plan guidance on demand', () => {
        assert.deepEqual(workbook.items.slice(0, 10).map(item => item.name),
            ['estate_header', 'wkbk_main_param', 'estate_field_guide_control', 'estate_ai_prompts_control',
                'estate_changelog_control', 'estate_profile_control', 'estate_changelog', 'estate_profile_guide',
                'estate_ai_field_guide_intro', 'estate_workspaces']);
        for (const name of ['estate_profile_guide', 'estate_ai_field_guide_intro']) {
            assert.equal(find(name).content.style, 'info');
        }
        assert.deepEqual(find('estate_ai_field_guide_intro').conditionalVisibility,
            { parameterName: 'ShowAiPrompts', comparison: 'isEqualTo', value: 'On' });
        assert.deepEqual(find('estate_profile_guide').conditionalVisibility,
            { parameterName: 'ShowAdditionalInformation', comparison: 'isEqualTo', value: 'On' });
        for (const name of ['estate_scope_summary', 'estate_plan_coverage_field_guide']) {
            assert.equal(find(name).content.loadType, 'explicit', name);
            assert.isNotEmpty(find(name).content.loadButtonText, name);
        }
        for (const name of ['estate_scope_comparison', 'estate_scope_selected_count', 'estate_scope_diagnostics']) {
            const entry = entries.find(({ item }) => item.name === name);
            assert.include(entry.ancestors.map(item => item.name), 'estate_scope_summary', name);
        }
        assert.isFalse(entries.some(({ item }) =>
            ['estate_accessible_subscriptions', 'estate_selected_subscriptions'].includes(item.name)));
    });
});

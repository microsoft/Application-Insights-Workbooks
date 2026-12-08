const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate native Zero Trust checks', () => {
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
        const entry = entries.find(e => e.item.name === name);
        assert.exists(entry, name);
        return entry.item;
    };
    const query = name => find(name).content.query;
    const catalog = JSON.parse(JSON.parse(query('estate_zt_catalog')).content);
    const configuration = query('estate_zt_check_results');
    const configBase = configuration.slice(0, configuration.indexOf('\n| where "{EstateZtPillar:escape}"'));
    const pillars = ['Identity', 'Devices', 'Network', 'Data', 'Infrastructure', 'SecOps', 'AI'];
    const newQueries = entries.filter(({ item }) => item.type === 3 &&
        /^(estate_zt_|estate_company_zt_|estate_devops_assessment_)/.test(item.name));

    it('keeps seven locally defined pillars and reference provenance without impersonating upstream tests', () => {
        assert.equal(new Set(entries.map(e => e.item.name)).size, entries.length);
        const parameters = entries.filter(e => e.item.type === 9).flatMap(e => e.item.content.parameters);
        assert.equal(new Set(parameters.map(p => p.name)).size, parameters.length);
        assert.sameMembers([...new Set(catalog.map(c => c.Pillar))], pillars);
        assert.equal(new Set(catalog.map(c => c.CheckId)).size, catalog.length);
        assert.isAtLeast(catalog.length, 21);
        assert.sameMembers(catalog.filter(c => c.Reference).map(c => c.CheckId), ['NET-01', 'NET-02', 'SOC-01']);
        for (const check of catalog) {
            assert.match(check.CheckId, /^(ID|DEV|NET|DATA|INFRA|SOC|AI)-\d\d$/);
            assert.match(check.ResourceType, /^microsoft\./);
            assert.match(check.Source, /^https:\/\/learn\.microsoft\.com\//);
            if (check.Reference) assert.include(check.Reference, '5937610702ecd8dc1cb7200f6d9f5246585ac24d');
        }
        assert.include(find('estate_zt_principles').content.json, 'local');
        assert.include(find('estate_zt_crosswalk').content.json, 'not an eighth pillar');
    });

    it('requires explicit positive and contrary values while retaining missing or unknown properties for investigation', () => {
        for (const check of catalog) {
            assert.include(configBase, `CheckId == "${check.CheckId}"`, check.CheckId);
            assert.include(configBase, `tostring(properties.${check.Property})`, check.CheckId);
            assert.isEmpty(check.PassValues.filter(v => check.FailValues.includes(v)), check.CheckId);
            for (const value of [...check.PassValues, ...check.FailValues]) assert.isNotEmpty(value);
            if (check.PassValues.length) {
                const values = list => list.map(JSON.stringify).join(', ');
                assert.include(configBase,
                    `CheckId == "${check.CheckId}", case(tostring(properties.${check.Property}) in~ (${values(check.PassValues)}), "Pass", tostring(properties.${check.Property}) in~ (${values(check.FailValues)}), "Fail", "Investigate")`);
            }
        }
        assert.include(configBase, 'tostring(properties.policySettings.state) =~ "Disabled" or tostring(properties.policySettings.mode) =~ "Detection", "Fail"');
        assert.include(configBase, 'tostring(properties.policySettings.state) =~ "Enabled" and tostring(properties.policySettings.mode) =~ "Prevention", "Pass", "Investigate"');
        assert.include(configBase, 'tostring(properties.policySettings.enabledState) =~ "Enabled" and tostring(properties.policySettings.mode) =~ "Prevention", "Pass", "Investigate"');
        assert.include(configBase, 'isnull(tolong(properties.retentionInDays)) or tolong(properties.retentionInDays) < 0, "Investigate"');
        assert.include(configBase, 'tolong(properties.retentionInDays) >= 90, "Pass", "Fail"');
        assert.include(configBase, 'Status = iff(ProvisioningState !in~ ("", "Succeeded"), "Investigate", RawStatus)');
        assert.notMatch(configBase, /coalesce\([^)]*,\s*(true|false|0)\)/);
    });

    it('uses the same predicates for chart, coverage, matching counts and bounded details', () => {
        for (const name of ['estate_zt_chart', 'estate_zt_coverage', 'estate_company_zt_chart',
            'estate_company_zt_coverage', 'estate_zt_check_count']) {
            assert.include(query(name), configBase, name);
        }
        for (const name of ['estate_zt_chart', 'estate_company_zt_chart']) {
            const overview = query(name);
            assert.include(overview, 'dynamic(["Identity","Devices","Network","Data","Infrastructure","SecOps","AI"])');
            assert.include(overview, 'join kind=leftouter');
            assert.include(overview, 'iff(isnull(Evaluations), "Not assessed - no matching visible resource evidence"');
            assert.include(overview, 'RetrievedUtc = now()');
            assert.notMatch(overview, /\|\s*(take|limit)\s+\d/);
            assert.deepEqual(find(name).content.chartSettings.yAxis, ['Pass', 'Fail', 'Investigate']);
        }
        const count = query('estate_zt_check_count');
        assert.include(count, 'MatchingEvaluations = count()');
        assert.notMatch(count, /\|\s*take\s+/);
        assert.match(configuration, /order by Priority asc, Pillar asc, CheckId asc, ResourceId asc\n\| take 250/);
        for (const p of ['EstateZtPillar', 'EstateZtStatus', 'EstateZtSearch']) {
            assert.include(configuration, `{${p}:escape}`);
            assert.include(count, `{${p}:escape}`);
        }
        for (const filtered of [count, configuration]) {
            assert.include(filtered, 'or CheckId contains "{EstateZtSearch:escape}"');
        }
        assert.isBelow(configuration.indexOf('or CheckId contains "{EstateZtSearch:escape}"'),
            configuration.indexOf('| take 250'));
        assert.equal(find('estate_zt_check_results').content.exportFieldName, 'ResourceId');
        assert.equal(find('estate_zt_check_results').content.exportParameterName, 'EstateZtResourceId');
        assert.include(query('estate_zt_chart'), 'kind in~ ("OpenAI", "AIServices")');
    });

    it('scopes every live ARG panel and leaves service failures visible instead of implying healthy evidence', () => {
        for (const { item } of newQueries) {
            if (item.content.queryType !== 1) continue;
            assert.deepEqual(item.content.crossComponentResources, ['{subscriptions}'], item.name);
            assert.equal(item.content.resourceType, 'microsoft.resourcegraph/resources');
            assert.include(item.content.noDataMessage, 'not a Pass', item.name);
            assert.notInclude(item.content.query, 'value::all');
            assert.notMatch(item.content.query, /\blet\b|\bdatatable\s*\(/);
        }
        const contract = find('estate_zt_contract').content.json;
        for (const boundary of ['not a tenant-wide', 'not unique assets', 'not source freshness',
            'Stale', 'No historical run', 'No collector']) assert.include(contract, boundary);
        assert.include(find('estate_zt_crosswalk').content.json, 'ZeroTrustAssessment:Infrastructure');
    });

    it('exposes a summary to Executive without making ARM reviews or Hunter-only details eligible', () => {
        const executive = find('estate_company_zero_trust');
        assert.deepEqual(executive.conditionalVisibility,
            { parameterName: 'EstateActiveExecutiveView', comparison: 'isEqualTo', value: 'zerotrust' });
        for (const name of ['estate_company_views', 'estate_leadership_views']) {
            assert.include(find(name).content.links.map(l => l.subTarget), 'zerotrust');
        }
        assert.equal(executive.content.loadType, 'lazy');
        for (const { item, ancestors } of newQueries.filter(e => e.item.content.queryType === 12)) {
            assert.include(ancestors.map(i => i.name), 'estate_diagnostics_workspace', item.name);
            assert.isTrue(ancestors.some(i => i.content.loadType === 'explicit'), item.name);
            assert.notInclude(ancestors.map(i => i.name), 'estate_executive_workspace', item.name);
        }
        for (const name of ['estate_zt_infrastructure_view', 'estate_zt_devops_view',
            'estate_zt_ai_plan', 'estate_zt_coverage_load', 'estate_company_zt_coverage_load']) {
            assert.equal(find(name).content.loadType, 'explicit', name);
        }
        assert.deepEqual(find('estate_zero_trust_workspace').conditionalVisibility,
            { parameterName: 'EstateActiveCoverageView', comparison: 'isEqualTo', value: 'zerotrust' });
        assert.include(find('estate_governance_workspace').content.items, find('estate_zero_trust_workspace'));
        assert.deepEqual(find('estate_manager_assurance_sections').content.links.map(l => [l.cellValue, l.subTarget]),
            [['EstateManagerCoverageView', 'compliance'], ['EstateManagerCoverageView', 'zerotrust']]);
    });

    it('revalidates resource IDs into fresh server-derived values before any explicit ARM request', () => {
        const selectedResource = workbook.items.find(i => i.name === 'wkbk_main_param')
            .content.parameters.find(p => p.name === 'EstateZtResourceId');
        assert.isTrue(selectedResource.isGlobal, 'the selected check must reach the sibling Diagnostics tab');
        assert.equal(selectedResource.value, '');
        for (const [validation, selected, validated, gate] of [
            ['estate_zt_sentinel_validate', 'EstateZtSentinelWorkspace', 'EstateZtValidatedWorkspace', 'estate_zt_sentinel_allowed'],
            ['estate_zt_diagnostics_validate', 'EstateZtResourceId', 'EstateZtValidatedResource', 'estate_zt_diagnostics_allowed']
        ]) {
            const p = find(validation).content.parameters[0];
            assert.equal(p.name, validated);
            assert.equal(p.value, '');
            assert.deepEqual(p.crossComponentResources, ['{subscriptions}']);
            assert.include(p.query, `id =~ "{${selected}:escape}"`);
            assert.include(p.query, 'summarize Matches = count(), Ids = make_list(id, 2)');
            assert.include(p.query, 'ValidatedId = iff(Matches == 1, tostring(Ids[0]), "")');
            assert.deepEqual(find(gate).conditionalVisibility,
                { parameterName: validated, comparison: 'isNotEqualTo', value: '' });
        }
        for (const { item } of newQueries.filter(e => e.item.content.queryType === 12)) {
            const endpoint = JSON.parse(item.content.query);
            assert.match(endpoint.path, /^\{EstateZtValidated(Workspace|Resource)\}/);
            assert.notMatch(endpoint.path, /EstateZtResourceId|EstateZtSentinelWorkspace/);
            assert.isNull(endpoint.data);
            assert.deepEqual(endpoint.headers, []);
            assert.oneOf(endpoint.method, ['GET', 'GETARRAY']);
            assert.equal(endpoint.transformers[0].settings.tablePath, '$');
            assert.equal(item.content.gridSettings.rowLimit, 250);
            assert.include(item.content.noDataMessage, 'API errors are not Pass');
            assert.equal(endpoint.method, item.name === 'estate_zt_sentinel_workspace' ? 'GET' : 'GETARRAY');
        }
    });

    it('keeps Sentinel configuration manual, independent of MTTR and partitioned into selected explicit loads', () => {
        const sentinel = entries.find(e => e.item.name === 'estate_zt_sentinel_view');
        const params = entries.filter(e => e.ancestors.includes(sentinel.item) && e.item.type === 9)
            .flatMap(e => e.item.content.parameters);
        assert.include(params.map(p => p.name), 'EstateZtSentinelWorkspace');
        assert.notInclude(params.map(p => p.name), 'EstateSentinelWorkspace');
        assert.notInclude(params.map(p => p.name), 'EstateExecutiveSentinelWorkspace');
        assert.deepEqual(find('estate_zt_sentinel_tabs').content.links.map(l => l.subTarget),
            ['onboarding', 'rules', 'connectors', 'automation', 'retention', 'ueba', 'packages']);
        const contract = find('estate_zt_sentinel_contract').content.json;
        for (const caveat of ['manual Investigate evidence', 'Fusion alone', 'GETARRAY',
            'not ingestion', '90 days', '365 days', 'independent of incident/MTTR']) assert.include(contract, caveat);
        for (const name of ['onboarding', 'rules', 'connectors', 'automation', 'retention', 'ueba', 'packages']) {
            const load = find(`estate_zt_sentinel_${name}_load`);
            assert.equal(load.content.loadType, 'explicit');
            assert.deepEqual(load.conditionalVisibility,
                { parameterName: 'EstateZtSentinelView', comparison: 'isEqualTo', value: name });
        }
        assert.include(query('estate_zt_sentinel_dcrs'), 'Destination.workspaceResourceId');
        assert.include(query('estate_zt_sentinel_dcrs'), 'properties.dataFlows');
        const settings = JSON.parse(query('estate_zt_sentinel_settings'));
        assert.equal(settings.urlParams.find(p => p.key === 'api-version').value, '2025-07-01-preview');
        assert.include(settings.path, '/providers/Microsoft.SecurityInsights/settings');
    });

    it('keeps DevOps evidence traceable without treating onboarding, annotations or no findings as secure code', () => {
        for (const prefix of ['estate_zt_devops', 'estate_devops_assessment']) {
            const search = prefix === 'estate_zt_devops' ? 'EstateZtDevopsSearch' : 'EstateAssuranceDevopsSearch';
            const repos = query(prefix + '_repos');
            for (const family of ['azuredevopsorgs/projects/repos', 'githubowners/repos', 'gitlabgroups/projects']) {
                assert.include(repos, 'microsoft.security/securityconnectors/devops/' + family);
            }
            assert.include(repos, 'Onboarding =~ "Onboarded", "Pass"');
            assert.include(repos, 'Onboarding =~ "NotApplicable", "Not applicable", "Investigate"');
            const categories = query(prefix + '_categories');
            assert.include(categories, 'properties.metadata.recommendationCategory');
            assert.include(categories, 'id contains "/devops/default/"');
            assert.notInclude(categories, '| take');
            const enablement = query(prefix + '_advanced_security');
            assert.include(enablement, 'AssessmentKey =~ "c7a934bf-7be6-407a-84d9-4f20e6e49592"');
            assert.isBelow(enablement.indexOf('AssessmentKey =~'), enablement.indexOf('| take'));
            for (const suffix of ['_repo_counts', '_repos', '_categories', '_findings', '_advanced_security', '_finding_count']) {
                const filtered = query(prefix + suffix);
                assert.include(filtered, `{${search}:escape}`);
                if (filtered.includes('| take')) assert.isBelow(filtered.indexOf(`{${search}:escape}`), filtered.indexOf('| take'));
            }
            assert.include(query(prefix + '_finding_count'), 'MatchingRecords = count()');
            assert.notInclude(query(prefix + '_finding_count'), '| take');
            assert.notMatch(query(prefix + '_findings'), /properties\.additionalData|\.SecretValue|\.secretValue/);
            assert.include(find(prefix + '_contract').content.json, 'do not prove');
            assert.include(find(prefix + '_contract').content.json, 'not assessed');
        }
        assert.include(query('estate_zt_recommendations'), 'AssessmentKey, AssessmentId');
        assert.include(query('estate_zt_mcsb'), 'StandardId =~ "Microsoft-cloud-security-benchmark"');
    });

    it('breaks down scoped DevOps assessment evidence without inventing scan coverage', () => {
        for (const prefix of ['estate_zt_devops', 'estate_devops_assessment']) {
            const search = prefix === 'estate_zt_devops' ? 'EstateZtDevopsSearch' : 'EstateAssuranceDevopsSearch';
            const category = query(prefix + '_categories');
            const base = category.slice(0, category.indexOf('\n| summarize Records = count()'));
            assert.include(category, 'by Category, Status\n');
            for (const suffix of ['_severity_chart', '_state_chart', '_category_detail', '_recommendation_detail']) {
                const panel = find(prefix + suffix).content;
                assert.include(panel.query, base);
                assert.include(panel.query, `{${search}:escape}`);
                assert.deepEqual(panel.crossComponentResources, ['{subscriptions}']);
            }
            assert.include(query(prefix + '_severity_chart'), '| where Status == "Fail"');
            assert.include(query(prefix + '_severity_chart'), '"Other / not reported"');
            assert.include(query(prefix + '_state_chart'), 'by Status');
            assert.include(query(prefix + '_category_detail'), 'by Category, Status, Severity');
            assert.include(query(prefix + '_recommendation_detail'), 'by Category, Recommendation, AssessmentKey, Status, Severity');
            for (const suffix of ['_category_detail', '_recommendation_detail']) {
                assert.include(query(prefix + suffix), '| take 250');
            }
            assert.include(find(prefix + '_breakdowns_contract').content.json, 'Onboarding is not scan coverage');
        }
    });

    it('retains absent AI plans for investigation and only accepts canonical subscription-level records', () => {
        const ai = query('estate_zt_ai_plan_results');
        assert.include(ai, 'join kind=leftouter');
        assert.include(ai, 'kind in~ ("OpenAI", "AIServices")');
        assert.include(ai, '"/providers/microsoft.security/pricings/ai"');
        assert.include(ai, 'Status = case(PricingTier =~ "Standard", "Pass", PricingTier =~ "Free", "Fail", "Investigate")');
        assert.notMatch(ai, /coalesce\(PricingTier,\s*"Free"/);
        assert.notInclude(query('estate_zt_ai_plan_count'), '| take');
        assert.include(find('estate_zt_ai_plan_contract').content.json, 'per-resource overrides');
        assert.include(find('estate_zt_ai_plan_contract').content.json, 'new Defender portal plan semantics');
    });

    it('documents the unsupported workbook host migration without guessing Defender asset URLs or consent', () => {
        const handoff = find('estate_zt_portal_handoff').content.json;
        for (const boundary of ['not a native Defender XDR dashboard', 'not in Defender portal',
            'Native ID', 'Advanced Hunting', 'Unified RBAC', 'Workload Unit', 'classic subscription ascScore']) {
            assert.include(handoff, boundary);
        }
        assert.include(handoff, 'https://security.microsoft.com/');
        assert.notMatch(handoff, /security\.microsoft\.com\/.*\{Estate/);
        assert.include(find('estate_cost_defender_migration_contract').content.json, 'not actual spend or a Defender Workload Unit estimate');
        assert.include(find('estate_zt_sources').content.json, 'does not grant consent');
        for (const { item } of newQueries) {
            assert.notMatch(item.content.query, /graph\.microsoft\.com|ZeroTrustAssessmentReport\.json|ingest-.*kusto/);
        }
    });
});

const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate DevOps source integration', () => {
    const root = path.join('Workbooks', 'Azure Security Center');
    const workbook = JSON.parse(fs.readFileSync(path.join(root, 'Defender for Cloud Estate',
        'DefenderForCloudEstate.workbook'), 'utf8'));
    const source = JSON.parse(fs.readFileSync(path.join(root, 'DevOps Security',
        'DevOps Security.workbook'), 'utf8'));
    function flatten(items, ancestors = []) {
        return items.flatMap(item => [
            { item, ancestors },
            ...flatten(item.content.items || [], [...ancestors, item])
        ]);
    }
    const entries = flatten(workbook.items);
    const sourceEntries = flatten(source.items);
    const find = name => {
        const entry = entries.find(e => e.item.name === name);
        assert.exists(entry, name);
        return entry.item;
    };
    const findSource = name => {
        const entry = sourceEntries.find(e => e.item.name === name);
        assert.exists(entry, name);
        return entry.item;
    };
    const query = name => find(name).content.query;
    const keys = text => {
        const list = text.match(/(?:assessmentKey in|name in~) \(([^)]+)\)/i);
        assert.isNotNull(list);
        return [...list[1].matchAll(/"([0-9a-f-]{36})"/gi)].map(match => match[1]);
    };

    it('uses the exact source posture keys and Advanced Security key, without title matching', () => {
        const sourceKeys = keys(findSource('Posture Management').content.query);
        assert.lengthOf(sourceKeys, 19);
        for (const name of ['estate_zt_devops_source_posture_states',
            'estate_devops_source_posture_states', 'estate_devops_source_posture_groups',
            'estate_devops_source_posture_details']) {
            const text = query(name);
            assert.sameMembers(keys(text), sourceKeys, name);
            assert.notInclude(text, 'id contains "/devops/default/"');
            assert.notMatch(text, /where\s+(?:Recommendation|displayName)\s*(?:==|=~)/i);
        }
        const sourceAdvanced = findSource('GHAzDO Coverage Active').content.query;
        const key = sourceAdvanced.match(/name == "([0-9a-f-]{36})"/i)[1];
        for (const name of ['estate_devops_source_advanced_counts', 'estate_devops_source_advanced_details']) {
            const text = query(name);
            assert.include(text, `name =~ "${key}"`);
            assert.include(text, 'ReportedStatus =~ "Unhealthy"');
            assert.notInclude(text, 'id contains "/devops/default/"');
            assert.include(text, '{EstateAssuranceDevopsSearch:escape}');
        }
        assert.notInclude(query('estate_devops_source_advanced_counts'), '| take 250');
    });

    it('uses source-reported scanning categories and preserves unknown severity', () => {
        const sourceScan = findSource('DevOpsScanningBySeverity').content.query;
        const categories = ['CodeVulnerabilities', 'ApiVulnerabilities', 'IacVulnerabilities',
            'SoftwareUpdate', 'ExposedSecrets'];
        for (const category of categories) assert.include(sourceScan, `"${category}"`);
        for (const name of ['estate_company_devops_source_workstreams', 'estate_zt_devops_source_workstreams']) {
            const text = query(name);
            for (const category of categories) assert.include(text, `"${category}"`);
            assert.include(text, 'ReportedStatus =~ "Unhealthy"');
            assert.include(text, 'OtherOrNotReported = countif(Severity !in~');
            assert.notMatch(text, /\|\s*take\s+\d/);
        }
        assert.notInclude(query('estate_company_devops_source_workstreams'), 'EstateZtDevopsSearch');
        assert.include(query('estate_zt_devops_source_workstreams'), '{EstateZtDevopsSearch:escape}');
    });

    it('matches the requested risk and Advanced Security summaries to source fields and scope', () => {
        const postureKeys = keys(query('estate_devops_source_posture_states'));
        const advancedKey = query('estate_devops_source_advanced_counts').match(/name =~ "([^"]+)"/i)[1];
        const variants = [
            ['estate_company_devops_source_high_risk', 'estate_company_devops_source_ghas_coverage', null],
            ['estate_zt_devops_source_high_risk', 'estate_zt_devops_source_ghas_coverage', 'EstateZtDevopsSearch'],
            ['estate_devops_source_high_risk', 'estate_devops_source_ghas_coverage', 'EstateAssuranceDevopsSearch']
        ];
        for (const [riskName, coverageName, searchParameter] of variants) {
            const risk = find(riskName).content;
            assert.sameMembers(keys(risk.query), postureKeys);
            assert.include(risk.query, 'properties.risk.level');
            assert.include(risk.query, 'ReportedStatus =~ "Unhealthy" and RiskLevel =~ "High"');
            assert.include(risk.query, '| summarize AssessmentRecords = count() by ScopeId');
            assert.include(risk.query, 'HighRiskRecommendationRecords = coalesce(sum(AssessmentRecords), 0)');
            assert.include(risk.query, 'HighRiskResourcesWithReportedScope = countif(isnotempty(ScopeId))');
            assert.notInclude(risk.query, 'dcountif(');
            assert.equal(risk.visualization, 'tiles');
            assert.equal(risk.tileSettings.titleContent.columnMatch, 'Metric');
            assert.equal(risk.tileSettings.leftContent.columnMatch, 'Value');
            assert.include(risk.query, 'pack("Metric", "High-risk recommendation records"');
            assert.include(risk.query, 'pack("Metric", "Distinct affected resources with reported scope"');
            assert.deepEqual(risk.crossComponentResources, ['{subscriptions}']);

            const coverage = find(coverageName).content;
            assert.include(coverage.query, `name =~ "${advancedKey}"`);
            assert.include(coverage.query, '| where isnotempty(ScopeId)');
            assert.include(coverage.query, '| summarize HealthyStatusRows = countif(ReportedStatus =~ "Healthy")');
            assert.include(coverage.query, '| summarize AssessedResources = count()');
            assert.include(coverage.query, 'HealthyResources = countif(HealthyStatusRows > 0 and UnhealthyStatusRows == 0 and OtherStatusRows == 0)');
            assert.include(coverage.query, 'UnhealthyResources = countif(UnhealthyStatusRows > 0 and HealthyStatusRows == 0 and OtherStatusRows == 0)');
            assert.include(coverage.query, 'OtherOrConflictingStatusResources');
            assert.include(coverage.query, 'HealthyOfAssessed = strcat');
            assert.include(coverage.query, '| project Source, HealthyOfAssessed, HealthyResources, UnhealthyResources, OtherOrConflictingStatusResources, AssessedResources');
            assert.notInclude(coverage.query, 'OtherOrUnreportedStatusResources');
            assert.deepEqual(coverage.gridSettings.labelSettings.find(label =>
                label.columnId === 'OtherOrConflictingStatusResources'), {
                columnId: 'OtherOrConflictingStatusResources',
                label: 'Other, conflicting or unreported status'
            });
            assert.deepEqual(coverage.crossComponentResources, ['{subscriptions}']);
            assert.equal(coverage.visualization, 'table');
            if (searchParameter) {
                assert.include(risk.query, `{${searchParameter}:escape}`);
                assert.include(coverage.query, `{${searchParameter}:escape}`);
            } else {
                assert.notMatch(risk.query, /Estate(?:Zt)?DevopsSearch/);
                assert.notMatch(coverage.query, /Estate(?:Zt)?DevopsSearch/);
            }
        }
    });

    it('scopes every source panel and uses the selected parent search in technical views', () => {
        const panels = entries.filter(({ item }) => item.type === 3 &&
            /^(estate_devops_source_|estate_zt_devops_source_|estate_company_devops_source_)/.test(item.name));
        assert.isAtLeast(panels.length, 20);
        for (const { item } of panels) {
            assert.equal(item.content.queryType, 1, item.name);
            assert.equal(item.content.resourceType, 'microsoft.resourcegraph/resources', item.name);
            assert.deepEqual(item.content.crossComponentResources, ['{subscriptions}'], item.name);
            assert.include(item.content.noDataMessage, 'not a Pass', item.name);
            assert.notMatch(item.content.query, /\blet\b|\bdatatable\s*\(/, item.name);
            if (item.name.startsWith('estate_devops_source_')) {
                assert.include(item.content.query, '{EstateAssuranceDevopsSearch:escape}', item.name);
            }
            if (item.name.startsWith('estate_zt_devops_source_')) {
                assert.include(item.content.query, '{EstateZtDevopsSearch:escape}', item.name);
            }
        }
    });

    it('keeps scan workstreams separate and ranks reported scopes, not inferred repositories', () => {
        for (const [view, categories] of [
            ['secret', ['ExposedSecrets']],
            ['code', ['CodeVulnerabilities', 'ApiVulnerabilities']],
            ['dependency', ['SoftwareUpdate']],
            ['iac', ['IacVulnerabilities']]
        ]) {
            const details = query(`estate_devops_source_${view}_details`);
            const filter = `| where Category in~ (${categories.map(value => `"${value}"`).join(', ')})`;
            assert.include(details, filter);
            assert.include(details, '| take 250');
            assert.notMatch(details, /default branch|scan.?coverage.?percent/i);
            const hotspots = query(`estate_devops_source_${view}_scopes`);
            assert.include(hotspots, filter);
            assert.include(hotspots, 'Scope not reported');
            assert.include(hotspots, 'by Source, ReportedScope');
            assert.include(hotspots, '| take 25');
            assert.notInclude(hotspots, 'join kind=');
        }
        assert.include(query('estate_devops_source_code_tools'), 'properties.additionalData.ToolName');
        assert.include(query('estate_devops_source_iac_tools'), 'properties.additionalData.ToolName');
        assert.include(query('estate_devops_source_iac_details'), 'properties.additionalData.RuleId');
        assert.include(query('estate_devops_source_secret_types'), 'properties.additionalData.SecretTypeDisplayName');
    });

    it('bounds expanded finding and CVE details, keeping absent and truncated lists explicit', () => {
        for (const [view, element, state, count] of [
            ['code', 'Finding', 'FindingListState', 'FindingCount'],
            ['dependency', 'Cve', 'CveListState', 'CveCount']
        ]) {
            const text = query(`estate_devops_source_${view}_details`);
            assert.include(text, `isnull(${count}) or ${count} == 0, dynamic([{}])`);
            assert.match(text, new RegExp(`\\| mv-expand ${element} = .* limit 50`));
            assert.include(text, 'Not reported / unrecognized');
            assert.include(text, `${count} > 50, "Truncated at 50"`);
            assert.include(text, state);
            assert.include(text, '| take 250');
            const counts = query(`estate_devops_source_${view}_count`);
            assert.include(counts, `countif(isnull(${count}))`);
            assert.include(counts, `countif(${count} > 50)`);
            assert.notInclude(counts, '| take 250');
        }
        assert.include(query('estate_devops_source_dependency_details'), 'Cve.CveId');
        assert.include(query('estate_devops_source_dependency_details'), 'properties.additionalData.SoftwareName');
        assert.include(query('estate_devops_source_code_details'), 'Finding.BranchName');
    });

    it('shows linked subscription names in bounded details without dropping unmatched assessments', () => {
        for (const name of ['estate_devops_source_posture_details', 'estate_devops_source_advanced_details',
            'estate_devops_source_secret_details', 'estate_devops_source_code_details',
            'estate_devops_source_dependency_details', 'estate_devops_source_iac_details']) {
            const panel = find(name).content;
            assert.match(panel.query, /\| take 250\n\| extend SubscriptionKey = tolower\(subscriptionId\)\n\| join kind=leftouter/);
            assert.include(panel.query, '| where type =~ "microsoft.resources/subscriptions"');
            assert.include(panel.query, '| project SubscriptionKey = tolower(subscriptionId), SubscriptionName = name');
            assert.include(panel.query, 'strcat("Name unavailable (", subscriptionId, ")")');
            assert.include(panel.query, 'SubscriptionScopeId = iff(isempty(subscriptionId), "", strcat("/subscriptions/", subscriptionId))');
            const projection = panel.query.slice(panel.query.lastIndexOf('\n| project '));
            assert.include(projection, 'Subscription, SubscriptionScopeId');
            assert.notMatch(projection, /\bsubscriptionId\b/);
            assert.deepEqual(panel.gridSettings.labelSettings.find(label => label.columnId === 'Subscription'),
                { columnId: 'Subscription', label: 'Subscription name' });
            assert.deepEqual(panel.gridSettings.formatters.find(f => f.columnMatch === 'Subscription'), {
                columnMatch: 'Subscription', formatter: 1,
                formatOptions: { linkColumn: 'SubscriptionScopeId', linkTarget: 'Resource' }
            });
            assert.deepEqual(panel.gridSettings.formatters.find(f => f.columnMatch === 'SubscriptionScopeId'),
                { columnMatch: 'SubscriptionScopeId', formatter: 5 });
        }
    });

    it('does not expose raw property bags or secret values in the new detail tables', () => {
        for (const name of ['estate_devops_source_posture_details', 'estate_devops_source_advanced_details',
            'estate_devops_source_secret_details', 'estate_devops_source_code_details',
            'estate_devops_source_dependency_details', 'estate_devops_source_iac_details']) {
            const text = query(name);
            const projection = text.slice(text.lastIndexOf('\n| project '));
            assert.notMatch(projection, /\bproperties\b|additionalData|resourceAdditionalData|SecretValue|NativeResourceId/i, name);
            assert.notInclude(text, 'Finding.HtmlUrl', name);
        }
        const secret = query('estate_devops_source_secret_details');
        assert.include(secret, 'properties.additionalData.SecretTypeDisplayName');
        assert.notMatch(secret, /SecretValue|properties\.additionalData\.(?!SecretTypeDisplayName)/i);
        assert.include(find('estate_devops_source_contract').content.json, 'No secret values');
    });
});

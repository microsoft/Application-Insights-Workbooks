const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate vulnerability source integration', () => {
    const root = path.join('Workbooks', 'Azure Security Center');
    const workbook = JSON.parse(fs.readFileSync(path.join(root, 'Defender for Cloud Estate',
        'DefenderForCloudEstate.workbook'), 'utf8'));
    const source = JSON.parse(fs.readFileSync(path.join(root, 'Vulnerabilities',
        'Vulnerabilities.workbook'), 'utf8'));
    function flatten(items, ancestors = []) {
        return items.flatMap(item => [
            { item, ancestors },
            ...flatten(item.content?.items || [], [...ancestors, item])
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

    it('preserves Hunter Findings and adds a shared, lazy vulnerability workspace', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        assert.equal(parameters.find(p => p.name === 'EstateFindingsView').value, 'all');
        assert.isTrue(parameters.find(p => p.name === 'EstateFindingsView').isHiddenWhenLocked);
        assert.equal(parameters.find(p => p.name === 'EstateVulnerabilityView').value, 'overview');
        assert.isTrue(parameters.find(p => p.name === 'EstateVulnerabilityView').isHiddenWhenLocked);
        assert.deepEqual(find('estate_findings_view_tabs').content.links.map(link =>
            [link.cellValue, link.subTarget]), [
            ['EstateFindingsView', 'all'],
            ['EstateFindingsView', 'vulnerabilities'],
            ['EstateFindingsView', 'ciem'],
            ['EstateFindingsView', 'api'],
            ['EstateFindingsView', 'ransomware']
        ]);
        assert.deepEqual(find('findings_standard_view').conditionalVisibility, {
            parameterName: 'EstateFindingsView', comparison: 'isEqualTo', value: 'all'
        });
        assert.deepEqual(find('findings_vulnerability_workspace').conditionalVisibility, {
            parameterName: 'EstateActiveVulnerabilityView', comparison: 'isEqualTo', value: 'vulnerabilities'
        });
        assert.include(workbook.items, find('findings_vulnerability_workspace'));
        assert.equal(find('findings_vulnerability_workspace').content.loadType, 'lazy');
        assert.deepEqual(find('estate_findings_vulnerability_tabs').content.links.map(link =>
            link.subTarget), ['overview', 'explorer', 'machines', 'containers', 'runtime', 'sql', 'devops']);
        assert.equal(find('findings_vulnerability_search').content.parameters[0].name,
            'VulnerabilitySearch');
        assert.equal(find('findings_search').content.parameters.find(p =>
            p.name === 'FindingSearch').value, '');
    });

    it('maps the source workbook workload types and keeps its distinct evidence types separate', () => {
        assert.include(findSource('Overview-VMCount').content.query, 'SoftwareUpdate');
        assert.include(findSource('Overview-ContainersPie').content.query, '.containerimage');
        assert.include(findSource('Overview-SQLPie').content.query, 'SQL Vulnerability Assessment');
        const summary = query('findings_vulnerability_workload_counts');
        for (const fragment of [
            'Microsoft.Compute/virtualMachines', 'Microsoft.HybridCompute/machines',
            'ResourceType =~ \".containerimage\"', 'ResourceType =~ \"K8s-container\"',
            'properties.resourceDetails.Source', 'SQL Vulnerability Assessment', 'Unhealthy',
            'Environment', 'Surface', 'AssessmentRecords'
        ]) assert.include(summary, fragment);
        assert.notInclude(summary, 'value::tenant');
        assert.notInclude(summary, '{Subscription:subid}');
        assert.notInclude(query('findings_vulnerability_cve_severity'), 'microsoft.security/cvedetails');
        assert.include(query('findings_vulnerability_cve_severity'), 'DistinctCVEs');
        assert.include(query('findings_vulnerability_cve_severity'), '\"Unknown\"');
        assert.include(query('findings_vulnerability_cve_severity'), 'K8s-container');
        assert.include(query('findings_vulnerability_cve_severity'), '.containerimage');
        assert.include(query('findings_vulnerability_sql_severity'), 'RuleId');
        assert.include(query('findings_vulnerability_sql_severity'), 'DistinctRuleIds');
        assert.include(query('findings_vulnerability_sql_severity'), '| where isnotempty(RuleId)');
        assert.notInclude(query('findings_vulnerability_sql_severity'), 'CveId');
    });

    it('routes Manager and Executive vulnerability views without activating stale Hunter selections', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        const resolve = overrides => {
            const values = {};
            for (const p of parameters) {
                if (!p.criteriaData) {
                    values[p.name] = overrides[p.name] ?? p.value;
                    continue;
                }
                const rule = p.criteriaData.map(row => row.criteriaContext).find(row =>
                    row.operator === 'Default' || values[row.leftOperand] === row.rightVal);
                values[p.name] = rule.resultValType === 'param' ? values[rule.resultVal] : rule.resultVal;
            }
            return values.EstateActiveVulnerabilityView === 'vulnerabilities';
        };
        const staleHunter = {
            EstateWorkspace: 'soc', EstateSection: 'findings', EstateFindingsView: 'vulnerabilities'
        };
        assert.isFalse(resolve({}));
        assert.isTrue(resolve({ ...staleHunter, EstateProfile: 'hunter' }));
        assert.isFalse(resolve({ ...staleHunter, EstateProfile: 'hunter', EstateSection: 'alerts' }));
        assert.isFalse(resolve({ ...staleHunter, EstateProfile: 'hunter', EstateWorkspace: 'diagnostics' }));
        for (const [profile, navigation, parameter, defaultTab] of [
            ['manager', 'estate_manager_views', 'EstateManagerView', 'posture'],
            ['executive', 'estate_leadership_views', 'EstateLeadershipView', 'briefing']
        ]) {
            const route = find(navigation).content.links.find(link => link.subTarget === 'vulnerabilities');
            assert.equal(route.cellValue, parameter);
            assert.isTrue(resolve({ ...staleHunter, EstateProfile: profile, [parameter]: 'vulnerabilities' }));
            assert.isFalse(resolve({ ...staleHunter, EstateProfile: profile, [parameter]: defaultTab }));
        }
        assert.isFalse(resolve({
            ...staleHunter, EstateProfile: 'manager', EstateManagerView: 'vulnerabilities',
            EstateManagerWorkspace: 'response'
        }));
    });

    it('pages a bounded prioritized CVE queue and keeps source filtering ahead of aggregation', () => {
        const queue = find('findings_vulnerability_cve_queue').content;
        assert.equal(queue.exportFieldName, 'CveId');
        assert.equal(queue.exportParameterName, 'SelectedVulnerabilityCve');
        assert.equal(queue.exportDefaultValue, '');
        assert.equal(queue.gridSettings.rowLimit, 25);
        const q = queue.query;
        assert.include(q, 'by CveId, AssetKey');
        assert.include(q, 'ReportedAssetIds = countif(isnotempty(AssetKey))');
        assert.include(q, 'ObservationsWithoutAssetId');
        assert.include(q, '| order by ExploitSignal desc, HighestSeverity desc, ReportedAssetIds desc, CveId asc');
        assert.include(q, 'make_list(pack(');
        assert.include(q, 'mv-expand with_itemindex=RowIndex Row = Rows limit 250');
        assert.include(q, 'RowIndex >= (toint("{EstateVulnerabilityPage:escape}") - 1) * 25');
        assert.include(q, 'RowIndex < toint("{EstateVulnerabilityPage:escape}") * 25');
        assert.isBelow(q.indexOf('{VulnerabilitySearch:escape}'), q.indexOf('| summarize'));
        assert.isBelow(q.indexOf('| summarize'), q.indexOf('| take 250'));
        assert.include(q, 'or tostring(Cve) contains "{VulnerabilitySearch:escape}"');
        assert.notInclude(q, 'or tostring(properties.additionalData) contains "{VulnerabilitySearch:escape}"');
        for (let page = 1; page <= 10; page++) {
            const pager = find(`findings_vulnerability_page_${page}`);
            assert.deepEqual(pager.conditionalVisibility, {
                parameterName: 'EstateVulnerabilityPage', comparison: 'isEqualTo', value: String(page)
            });
            const links = pager.content.links;
            assert.equal(links.find(link => link.linkLabel === 'First page').subTarget, '1');
            assert.equal(links.find(link => link.linkLabel === '< Previous')?.subTarget,
                page > 1 ? String(page - 1) : undefined);
            assert.equal(links.find(link => link.linkLabel === 'Next >')?.subTarget,
                page < 10 ? String(page + 1) : undefined);
        }
        const count = query('findings_vulnerability_cve_matches');
        assert.include(count, 'MatchingCVEs = count()');
        assert.notMatch(count, /\|\s*take\b/);
    });

    it('revalidates selected CVEs in the same scope and filters before returning bounded safe details', () => {
        const selected = find('findings_vulnerability_selected');
        assert.deepEqual(selected.conditionalVisibility, {
            parameterName: 'SelectedVulnerabilityCve', comparison: 'isNotEqualTo', value: ''
        });
        for (const name of ['findings_vulnerability_selected_assets', 'findings_vulnerability_selected_count']) {
            const item = find(name).content;
            assert.deepEqual(item.crossComponentResources, ['{subscriptions}']);
            assert.include(item.query, 'isnotempty(CveId) and CveId == "{SelectedVulnerabilityCve:escape}"');
            for (const filter of ['Search', 'Surface', 'Severity', 'Fix']) {
                assert.include(item.query, `{Vulnerability${filter}:escape}`);
            }
            assert.notMatch(item.query, /SelectedVulnerabilityCve[^}\n]*\}.*\bor\b/);
        }
        const details = query('findings_vulnerability_selected_assets');
        assert.isBelow(details.indexOf('CveId == "{SelectedVulnerabilityCve:escape}"'),
            details.indexOf('| take 250'));
        for (const field of ['Package', 'FixedVersion', 'DetectedVersions', 'ExploitStepsPublished',
            'ExploitStepsVerified', 'InExploitKit', 'ClusterName', 'Namespace', 'Branch', 'Remediation']) {
            assert.include(details, field);
        }
        assert.include(details, 'tolower(AssetId) !contains "/securityentitydata/"');
        assert.notMatch(details, /\| project[^\n]*(?:properties|additionalData)/);
    });

    it('keeps new exposure charts honest about zero-days, closure, missing IDs and evaluation age', () => {
        const contract = find('findings_vulnerability_scope_note').content.json;
        for (const phrase of ['zero-day status', 'not proof of patch deployment', 'cannot measure new/closed CVEs']) {
            assert.include(contract, phrase);
        }
        const age = query('findings_vulnerability_assessment_age');
        assert.include(age, 'summarize FirstEvaluationUtc = min(FirstEvaluationUtc) by AssessmentId');
        assert.include(age, 'FirstEvaluationUtc > now()');
        assert.include(age, 'Not reported / invalid');
        const states = query('findings_vulnerability_current_states');
        for (const category of ['SoftwareUpdate', 'CodeVulnerabilities', 'ApiVulnerabilities',
            'IacVulnerabilities', 'ExposedSecrets']) assert.include(states, category);
        assert.notInclude(states, '| where tostring(properties.status.code) =~ "Unhealthy"');
        const boundary = find('findings_vulnerability_tracking_boundary').content.json;
        assert.include(boundary, 'disappearing record');
        assert.include(boundary, 'not a timeline');
        assert.notProperty(find('findings_vulnerability_scope_note'), 'conditionalVisibility');
        assert.notProperty(find('findings_vulnerability_tracking_boundary'), 'conditionalVisibility');
    });

    it('does not reference new aliases inside the same extend in CVE detail queries', () => {
        for (const name of ['findings_vulnerability_machine_details', 'findings_vulnerability_container_details',
            'findings_vulnerability_runtime_details', 'findings_vulnerability_cve_queue',
            'findings_vulnerability_selected_assets']) {
            const q = query(name);
            for (const match of q.matchAll(/\|\s*extend\s+([\s\S]*?)(?=\n\||$)/g)) {
                const assignments = [...match[1].matchAll(/(?:^|,\s*)([A-Za-z]\w*)\s*=(?![=~])/g)];
                const assigned = new Set();
                for (let i = 0; i < assignments.length; i++) {
                    const expression = match[1].slice(assignments[i].index + assignments[i][0].length,
                        assignments[i + 1]?.index ?? match[1].length);
                    for (const alias of assigned) {
                        assert.notMatch(expression, new RegExp(`(?<![\\w.])${alias}\\b`), `${name}: ${alias}`);
                    }
                    assigned.add(assignments[i][1]);
                }
            }
        }
        assert.include(query('findings_vulnerability_container_details'),
            'RepositoryDetails = parse_json(tostring(ResourceAdditional.RepositoryDetails))\n| extend ImageUri');
    });

    it('applies shared subscription scope, server-side search, and explicit CVE-list limits', () => {
        const names = [
            'findings_vulnerability_workload_counts', 'findings_vulnerability_cve_severity',
            'findings_vulnerability_cve_coverage', 'findings_vulnerability_sql_severity',
            'findings_vulnerability_machine_details', 'findings_vulnerability_container_details',
            'findings_vulnerability_sql_details'
        ];
        for (const name of names) {
            const item = find(name);
            assert.equal(item.content.queryType, 1, name);
            assert.equal(item.content.resourceType, 'microsoft.resourcegraph/resources', name);
            assert.deepEqual(item.content.crossComponentResources, ['{subscriptions}'], name);
            assert.include(item.content.query, '{VulnerabilitySearch:escape}', name);
            assert.include(item.content.query, 'Unhealthy', name);
            assert.include(item.content.noDataMessage, 'not evidence of healthy coverage', name);
        }
        for (const name of ['findings_vulnerability_cve_severity',
            'findings_vulnerability_machine_details', 'findings_vulnerability_container_details']) {
            assert.match(query(name), /mv-expand Cve = CveRows limit 50/);
        }
        for (const name of ['findings_vulnerability_machine_details',
            'findings_vulnerability_container_details']) {
            assert.include(query(name), 'CveListState');
            assert.include(query(name), 'Truncated at 50');
            assert.match(query(name), /\| take 250/);
            assert.equal(find(name).content.gridSettings.rowLimit, 250);
        }
        for (const name of ['findings_vulnerability_machine_details',
            'findings_vulnerability_container_details', 'findings_vulnerability_runtime_details']) {
            const details = query(name);
            for (const filter of ['Surface', 'Severity', 'Fix']) {
                assert.include(details, `{Vulnerability${filter}:escape}`);
            }
            assert.include(details, 'Severity = iff(isempty(InlineSeverity), "Unknown", InlineSeverity)');
            assert.include(details, 'Cve.Description');
            assert.include(details, 'Cve.Remediation');
            assert.include(details, 'Description, Remediation, CveImpact');
            assert.notInclude(details, 'CveSummary');
            assert.notInclude(details, 'CveRemediation');
            assert.notInclude(details, 'microsoft.security/cvedetails');
            assert.notMatch(details, /\|\s*join\b/i);
        }
        const coverage = query('findings_vulnerability_cve_coverage');
        for (const field of ['MissingOrUnrecognizedCveLists', 'EmptyCveLists', 'ArraysOver50']) {
            assert.include(coverage, field);
        }
        assert.notMatch(coverage, /\|\s*take\s+\d/);
    });

    it('keeps SQL rule details resource-scoped and excludes query text', () => {
        const details = query('findings_vulnerability_sql_details');
        assert.include(details, 'SQL Vulnerability Assessment');
        assert.include(details, 'ParentResource');
        assert.include(details, 'RuleId');
        assert.include(details, 'DatabaseId');
        assert.include(details, '| project Severity, RuleId, Description, Category, ResourceGroup, ResourceScopeId');
        assert.include(details, 'Remediation');
        assert.include(details, 'Impact');
        assert.notInclude(details, 'ResourceGroup = resourceGroup');
        assert.notMatch(details, /properties\.additionalData\.(?:Query|query)/);
        assert.notMatch(details, /,\s*Query\s*(?:=|,)/);
        assert.match(details, /\|\s*take 250\s*\n\| project/);
        assert.deepEqual(find('findings_vulnerability_sql_details').content.crossComponentResources,
            ['{subscriptions}']);
    });
});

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

    it('adds an isolated Hunter Findings view and preserves the existing all-findings page', () => {
        const parameters = find('wkbk_main_param').content.parameters;
        assert.equal(parameters.find(p => p.name === 'EstateFindingsView').value, 'all');
        assert.isTrue(parameters.find(p => p.name === 'EstateFindingsView').isHiddenWhenLocked);
        assert.equal(parameters.find(p => p.name === 'EstateVulnerabilityView').value, 'machines');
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
            parameterName: 'EstateFindingsView', comparison: 'isEqualTo', value: 'vulnerabilities'
        });
        assert.include(entries.find(e => e.item.name === 'findings_vulnerability_workspace')
            .ancestors.map(item => item.name), 'estate_soc_workspace');
        assert.deepEqual(find('estate_findings_vulnerability_tabs').content.links.map(link =>
            link.subTarget), ['machines', 'containers', 'runtime', 'sql']);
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
        assert.include(query('findings_vulnerability_cve_severity'), 'microsoft.security/cvedetails');
        assert.include(query('findings_vulnerability_cve_severity'), 'DistinctCVEs');
        assert.include(query('findings_vulnerability_cve_severity'), '\"Unknown\"');
        assert.include(query('findings_vulnerability_cve_severity'), 'K8s-container');
        assert.include(query('findings_vulnerability_cve_severity'), '.containerimage');
        assert.include(query('findings_vulnerability_sql_severity'), 'RuleId');
        assert.include(query('findings_vulnerability_sql_severity'), 'DistinctRuleIds');
        assert.include(query('findings_vulnerability_sql_severity'), '| where isnotempty(RuleId)');
        assert.notInclude(query('findings_vulnerability_sql_severity'), 'CveId');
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

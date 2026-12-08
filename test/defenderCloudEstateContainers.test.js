const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate container-security source integration', () => {
    const root = path.join('Workbooks', 'Azure Security Center');
    const workbook = JSON.parse(fs.readFileSync(path.join(root, 'Defender for Cloud Estate',
        'DefenderForCloudEstate.workbook'), 'utf8'));
    const source = JSON.parse(fs.readFileSync(path.join(root, 'Containers Security',
        'Containers Security.workbook'), 'utf8'));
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

    it('adapts the source cloud/surface and top-package summaries to the shared scope', () => {
        const sourceSurfaces = findSource('ov_cloud').content.query;
        const sourcePackages = findSource('ov_top').content.query;
        assert.include(sourceSurfaces, '\".containerimage\"');
        assert.include(sourceSurfaces, '\"K8s-container\"');
        assert.include(sourceSurfaces, 'by Source, ResourceType');
        assert.include(sourcePackages, 'SoftwareName');
        assert.include(sourcePackages, '| take 15');

        const summary = find('findings_vulnerability_workload_counts').content;
        assert.deepEqual(summary.crossComponentResources, ['{subscriptions}']);
        for (const fragment of ['\".containerimage\"', '\"K8s-container\"', 'Environment', 'Surface',
            'AssessmentRecords', '{VulnerabilitySearch:escape}']) {
            assert.include(summary.query, fragment);
        }
        assert.include(query('findings_vulnerability_cve_severity'), 'Series');
        assert.include(query('findings_vulnerability_cve_severity'), 'K8s-container');
        assert.include(query('findings_vulnerability_cve_coverage'), 'ArraysOver50');

        const packages = find('findings_vulnerability_container_packages').content;
        assert.deepEqual(packages.crossComponentResources, ['{subscriptions}']);
        assert.include(packages.query, 'SoftwareName');
        assert.include(packages.query, 'Environment');
        assert.include(packages.query, 'Surface');
        assert.include(packages.query, 'DistinctCVEs');
        assert.include(packages.query, 'Critical');
        assert.include(packages.query, '{VulnerabilitySearch:escape}');
        assert.match(packages.query, /mv-expand Cve = CveRows limit 50/);
        assert.match(packages.query, /\|\s*take 15$/);
        assert.equal(packages.gridSettings.rowLimit, 15);
    });

    it('separates multi-cloud registry images from Kubernetes runtime containers', () => {
        const tabs = find('estate_findings_vulnerability_tabs').content.links;
        assert.deepEqual(tabs.map(link => link.subTarget),
            ['overview', 'explorer', 'machines', 'containers', 'runtime', 'sql', 'devops']);
        const runtime = find('findings_vulnerability_runtime');
        assert.deepEqual(runtime.conditionalVisibility, {
            parameterName: 'EstateVulnerabilityView', comparison: 'isEqualTo', value: 'runtime'
        });
        assert.equal(runtime.content.loadType, 'lazy');
        assert.include(entries.find(e => e.item === runtime).ancestors.map(item => item.name),
            'findings_vulnerability_workspace');

        for (const name of ['findings_vulnerability_container_details',
            'findings_vulnerability_runtime_details']) {
            const details = find(name).content;
            assert.deepEqual(details.crossComponentResources, ['{subscriptions}'], name);
            assert.equal(details.queryType, 1, name);
            assert.include(details.query, '{VulnerabilitySearch:escape}', name);
            assert.include(details.query, 'Unhealthy', name);
            assert.include(details.query, 'CveListState', name);
            assert.match(details.query, /mv-expand Cve = CveRows limit 50/, name);
            assert.match(details.query, /\|\s*take 250/, name);
            assert.equal(details.gridSettings.rowLimit, 250, name);
            assert.include(details.query, 'Environment');
            assert.notMatch(details.query, /\|\s*where\s+.*properties\.resourceDetails\.Source/i);
        }
        const registry = query('findings_vulnerability_container_details');
        assert.include(registry, 'ResourceType) =~ \".containerimage\"');
        assert.notInclude(registry, 'Source) =~ \"Azure\"');
        assert.include(registry, 'RegistryHost');
        assert.include(registry, 'RepositoryName');
        assert.include(registry, 'ImageUri');
        assert.include(registry, 'Environment =~ \"Azure\" and tolower(ResourceId) startswith');

        const runtimeDetails = query('findings_vulnerability_runtime_details');
        assert.include(runtimeDetails, 'ResourceType) =~ \"K8s-container\"');
        for (const field of ['ClusterName', 'Namespace', 'ContainerName', 'Controller', 'ImageUri']) {
            assert.include(runtimeDetails, field);
        }
        assert.include(runtimeDetails, 'Environment =~ \"Azure\" and tolower(ResourceId) startswith');
    });

    it('surfaces reported container exploitability signals without interpreting missing values', () => {
        for (const name of ['findings_vulnerability_container_details',
            'findings_vulnerability_runtime_details']) {
            const text = query(name);
            for (const field of ['ExploitStepsPublished', 'InExploitKit', 'ExploitStepsVerified']) {
                assert.include(text, field, name);
            }
            assert.notInclude(text, 'IsExploitable');
        }
        const coverage = query('findings_vulnerability_cve_coverage');
        for (const field of ['MissingOrUnrecognizedCveLists', 'EmptyCveLists', 'ArraysOver50']) {
            assert.include(coverage, field);
        }
    });

    it('adds source-reported ATT&CK intent/tactics to the shared alert investigation', () => {
        assert.include(findSource('Overview_Alert_Mitre').content.query, 'properties.["Intent"]');
        const tactics = find('estate_alert_tactics').content;
        assert.deepEqual(tactics.crossComponentResources, ['{subscriptions}']);
        assert.equal(tactics.visualization, 'barchart');
        for (const fragment of ['microsoft.security/locations/alerts', 'properties.Intent',
            'properties.Tactics', 'EstateAlertStatus', 'EstateAlertSeverity',
            'EstateAlertSearch', 'split(Tactic, \",\")', 'mv-expand Tactic = Tactics',
            'summarize Alerts = dcount(id) by Tactic']) {
            assert.include(tactics.query, fragment);
        }
        for (const name of ['estate_alert_severity', 'estate_alert_inventory',
            'estate_alert_details', 'estate_alert_resources']) {
            assert.include(query(name), 'Tactic');
            assert.include(query(name), '{EstateAlertSearch:escape}');
        }
        assert.include(query('estate_alert_inventory'), 'Status, Tactic, GeneratedUtc');
        assert.include(query('estate_alert_details'), '| project AlertName, Severity, Status, Tactic,');
        assert.include(find('settings_kubernetes_api_access').content.query,
            'AgentlessDiscoveryForKubernetes');
        assert.include(find('settings_registry_access').content.query,
            'ContainerRegistriesVulnerabilityAssessments');
    });
});

const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');
const Validator = require('jsonschema').Validator;

describe('Defender for Cloud Coverage workbook', () => {
    const workbook = JSON.parse(fs.readFileSync(path.join(
        'Workbooks', 'Azure Security Center', 'Coverage', 'Coverage.workbook'
    ), 'utf8'));
    const findItem = (name, items = workbook.items) => {
        for (const item of items) {
            if (item.name === name) return item;
            const found = findItem(name, item.content?.items || []);
            if (found) return found;
        }
    };

    describe('coverage overview reporting', () => {
        const pricingGuard =
            '| where id =~ strcat("/subscriptions/", subscriptionId, "/providers/Microsoft.Security/pricings/", name)';
        const azurePlans = [
            ['CloudPosture', 'CSPM', 'CSPM1'],
            ['VirtualMachines', 'Servers', 'Servers1'],
            ['AppServices', 'AppSrv', 'AppSrv1'],
            ['SqlServers', 'SqlServers', 'SQL1'],
            ['SqlServerVirtualMachines', 'SqlServerVirtualMachines', "['SQL Server on machines']"],
            ['OpenSourceRelationalDatabases', 'OpenSourceRelationalDatabases', "['Open-source relational DBs']"],
            ['CosmosDbs', 'CosmosDB', "['Cosmos DB']"],
            ['StorageAccounts', 'StorageAccounts', 'Storage1'],
            ['Containers', 'Containers', 'Containers1'],
            ['AI', 'AI', 'AI1'],
            ['Api', 'Api', 'API1'],
            ['KeyVaults', 'KeyVaults', "['Key Vaults']"],
            ['Arm', 'Arm', "['Resource Manager']"],
            ['Dns', 'DNS', 'DNS'],
            ['KubernetesService', 'KubernetesService', 'KubernetesService'],
            ['ContainerRegistry', 'ContainerRegistry', 'ContainerRegistry']
        ];

        it('calculates each Azure percentage from reported subscription-level plan tiers', () => {
            const { query } = findItem('Azure percentage').content;
            assert.include(query, pricingGuard);
            assert.notInclude(query, 'properties.subPlan');
            assert.include(query, '| extend planName = tolower(name)');
            assert.include(query, 'PricingSubscriptions = count()');
            assert.include(query, '| where PricingSubscriptions > 0');
            assert.include(findItem('Azure percentage').content.noDataMessage,
                'No subscription-level Defender plan pricing was returned');
            for (const [property, count, output] of azurePlans) {
                assert.include(query,
                    `${count}Reported = countif(tostring(defenderPlans.${property.toLowerCase()}) in~ ("Standard", "Free"))`);
                assert.include(query,
                    `${count}Enabled = countif(tostring(defenderPlans.${property.toLowerCase()}) =~ "Standard")`);
                assert.include(query,
                    `${output} = iff(${count}Reported > 0, 100.0 * ${count}Enabled / todouble(${count}Reported), real(null))`);
            }
        });

        it('retains selected subscriptions with no pricing and shows missing basic plan tiers as not reported', () => {
            const { query, gridSettings } = findItem('queryAzure').content;
            assert.match(query, /^resourcecontainers\n\| where type =~ "microsoft\.resources\/subscriptions"/);
            assert.include(query, '| union (\n    securityresources');
            assert.include(query, pricingGuard);
            assert.include(query, '| extend planName = tolower(name)');
            assert.include(query, 'iff(isnotempty(name), pack(planName, pricingTier), dynamic({}))');
            for (const column of ['CloudPosture', 'AppServices', 'Containers', 'AI']) {
                const rules = gridSettings.formatters.find(formatter =>
                    formatter.columnMatch === column).formatOptions.thresholdsGrid;
                assert.equal(rules.find(rule => rule.thresholdValue === 'Standard').text, 'on', column);
                assert.equal(rules.find(rule => rule.thresholdValue === 'Free').text, 'off', column);
                const fallback = rules.find(rule => rule.operator === 'Default');
                assert.equal(fallback.text, 'Not reported', column);
                assert.equal(fallback.representation, 'gray', column);
            }
        });

        it('limits Azure CSPM and storage details to subscription-level pricing', () => {
            for (const name of ['queryAzureDetailedCSPM', 'queryAzureDetailedStorage']) {
                assert.include(findItem(name).content.query, pricingGuard, name);
            }
        });

        for (const environment of ['AWS', 'GCP']) {
            it(`distinguishes reported and missing ${environment} offerings in both overviews`, () => {
                const postfix = environment === 'AWS' ? 'Aws' : 'Gcp';
                const absolute = findItem(`query${environment}`).content;
                const numbers = findItem(`${environment} numbers`).content.query;
                const common = absolute.query.slice(0, absolute.query.lastIndexOf('\n| project id,'));
                assert.isTrue(numbers.startsWith(`${common}\n| summarize totalConnectors`));
                assert.include(common, 'OfferingCount = array_length(properties.offerings)');
                assert.include(common, 'OfferingsReported = take_any(isnotnull(OfferingCount))');
                assert.include(common, 'IncompleteOfferings = countif(coalesce(OfferingCount, 0) > 0');
                assert.include(common,
                    `ServersP1 = countif(tostring(offering.offeringType) =~ "DefenderForServers${postfix}" and tostring(offering.subPlan.type) =~ "P1")`);
                assert.include(common,
                    `ServersP2 = countif(tostring(offering.offeringType) =~ "DefenderForServers${postfix}" and tostring(offering.subPlan.type) =~ "P2")`);
                assert.include(common, 'ServersFound > 0, "Enabled (plan not reported)"');
                assert.include(common, 'OfferingsReported and IncompleteOfferings == 0, "Disabled", "Not reported"');
                assert.notMatch(common, /offerings\s+has/i);
                assert.include(numbers, '\n| where totalConnectors > 0\n| project totalConnectors');
                for (const plan of ['CSPM', 'Servers', 'Databases', 'Containers']) {
                    assert.include(numbers,
                        `${plan}Reported = countif(${plan} startswith "Enabled" or ${plan} == "Disabled")`);
                    assert.include(numbers,
                        `${plan}1 = iff(${plan}Reported > 0, 100.0 * ${plan} / todouble(${plan}Reported), real(null))`);
                    const rules = absolute.gridSettings.formatters.find(formatter =>
                        formatter.columnMatch === plan).formatOptions.thresholdsGrid;
                    assert.exists(rules.find(rule => rule.thresholdValue === 'Disabled'), plan);
                    assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray', plan);
                }
                const relative = findItem(`${environment} percentage`).content;
                assert.notInclude(relative.title, 'reported plans only');
                const merge = JSON.parse(relative.query);
                for (const column of merge.projectRename) {
                    assert.equal(column.fromId, merge.merges[0].id, column.mergedName);
                    assert.equal(column.originalName, `[${environment} numbers].${column.mergedName}`);
                    assert.notProperty(column, 'isNewItem');
                }
            });
        }
    });

    it('places Additional information immediately after DevOps scanner settings', () => {
        const parameters = findItem('info').content.parameters.map(parameter => parameter.name);
        assert.deepEqual(parameters, ['Subscriptions', 'DevOpsScannerSettingsMode', 'info']);
    });

    it('uses an inline Resource Graph join for Arc SQL host diagnostics', () => {
        const item = findItem('queryAzureArcSqlRemediation');
        assert.exists(item);
        const query = item.content.query;
        assert.notMatch(query, /^\s*let\s/m);
        assert.include(query, [
            '| join kind=leftouter (',
            '    resources',
            '    | where type =~ "microsoft.hybridcompute/machines"',
            '    | project HostResourceId = tolower(id), HostName = name,',
            '        ArcConnectionStatus = tostring(properties.status),',
            '        HostOS = tostring(properties.osName), HostAgentVersion = tostring(properties.agentVersion)',
            ') on HostResourceId'
        ].join('\n'));
    });

    it('uses concise labels for Defender for Storage activity estimates', () => {
        const labels = findItem('queryAzureStorageActivity').content.gridSettings.labelSettings;
        assert.deepEqual(labels.map(setting => setting.label), [
            'Subscription', 'Storage account', 'Estimated monthly transactions (transactions)', 'Estimated monthly upload'
        ]);
        assert.equal(findItem('queryAzureStorageActivity').content.title, 'Estimated storage activity');
    });

    it('automatically sizes the transactions column while retaining automatic unit scaling', () => {
        const { gridSettings } = findItem('queryAzureStorageActivity').content;
        for (const [column, unit] of [
            ['MonthlyTransactions', 17], ['MonthlyUploadedBytes', 2]
        ]) {
            const formatter = gridSettings.formatters.find(entry => entry.columnMatch === column);
            assert.equal(formatter.numberFormat.unit, unit);
        }
        const transactions = gridSettings.formatters.find(entry => entry.columnMatch === 'MonthlyTransactions');
        assert.notProperty(transactions.formatOptions || {}, 'customColumnWidthSetting');
        const upload = gridSettings.formatters.find(entry => entry.columnMatch === 'MonthlyUploadedBytes');
        assert.equal(upload.formatOptions.customColumnWidthSetting, '30ch');
        const account = gridSettings.formatters.find(entry => entry.columnMatch === 'Name');
        assert.isAtLeast(parseInt(account.formatOptions.customColumnWidthSetting, 10), 24);
    });

    it('hides the storage resource scope and removes the modeled malware scanning cap', () => {
        const parameters = findItem('storageActivityParameters').content.parameters;
        assert.lengthOf(parameters, 1);
        assert.equal(parameters[0].name, 'Storage');
        assert.isTrue(parameters[0].isHiddenWhenLocked);
        assert.deepEqual(parameters[0].crossComponentResources, ['{Subscriptions}']);
        assert.notInclude(JSON.stringify(workbook), 'ModeledScanningCapGB');
        assert.notInclude(JSON.stringify(workbook), 'ModeledMonthlyMalwareScanningBytes');
        assert.include(findItem('storageActivityEstimateNote').content.json,
            'not whether Defender malware scanning is enabled or has completed');
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        const items = ['storageActivityParameters', 'storageActivityEstimateNote', 'queryAzureStorageActivity']
            .map(name => findItem(name));
        const result = new Validator().validate({ version: workbook.version, items }, schema);
        assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
    });

    it('adds Kubernetes posture and scanning checks to Azure Containers details', () => {
        const azureItems = findItem('Azure').content.items;
        const names = [
            'queryAzureContainersAgentlessDiscovery',
            'queryAzureContainersRegistryScanning',
            'queryAzureContainersMissingDefenderProfile',
            'queryAzureContainersMissingPolicy'
        ];
        const gate = { parameterName: 'planName', comparison: 'isEqualTo', value: 'Containers' };
        const items = names.map(name => findItem(name, azureItems));
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        const result = new Validator().validate({ version: workbook.version, items }, schema);

        assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        for (const item of items) {
            assert.exists(item, item.name);
            assert.deepEqual(item.conditionalVisibilities, [gate], item.name);
            assert.deepEqual(item.content.crossComponentResources, ['{Subscriptions}'], item.name);
            assert.notInclude(item.content.query, '{Subscriptions}', item.name);
        }

        for (const [name, extension] of [
            ['queryAzureContainersAgentlessDiscovery', 'AgentlessDiscoveryForKubernetes'],
            ['queryAzureContainersRegistryScanning', 'ContainerRegistriesVulnerabilityAssessments']
        ]) {
            const item = findItem(name, azureItems);
            assert.include(item.content.query, extension);
            assert.include(item.content.query, '"Not reported"');
            assert.include(item.content.query,
                'id =~ strcat("/subscriptions/", subscriptionId, "/providers/Microsoft.Security/pricings/", name)');
            assert.include(item.content.query, 'tostring(properties.pricingTier) =~ "Standard"');
            assert.include(item.content.query,
                'coalesce(Enabled, long(0)) > 0 and coalesce(Disabled, long(0)) > 0, "Mixed"');
            const rules = item.content.gridSettings.formatters
                .find(formatter => formatter.columnMatch === 'Status').formatOptions.thresholdsGrid;
            assert.equal(rules.find(rule => rule.thresholdValue === 'Enabled').representation, 'green');
            assert.equal(rules.find(rule => rule.thresholdValue === 'Disabled').representation, 'redBright');
            assert.equal(rules.find(rule => rule.thresholdValue === 'Mixed').representation, 'yellow');
            assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            assert.equal(item.customWidth, '50');
        }

        const missingProfile = findItem('queryAzureContainersMissingDefenderProfile', azureItems);
        const missingPolicy = findItem('queryAzureContainersMissingPolicy', azureItems);
        assert.include(missingProfile.content.query, 'Unhealthy');
        assert.include(missingProfile.content.query, 'should have Defender Profile enabled');
        assert.include(missingPolicy.content.query, 'Unhealthy');
        assert.include(missingPolicy.content.query, 'Policy add-on for Kubernetes installed');
        assert.notInclude(missingProfile.content.noDataMessage, 'All clusters have');
        assert.notInclude(missingPolicy.content.noDataMessage, 'All clusters have');
        for (const item of [missingProfile, missingPolicy]) {
            assert.notProperty(item.content, 'noDataMessageStyle');
            assert.include(item.content.noDataMessage, 'does not confirm that all clusters were assessed');
        }
    });

    it('hides SQL explanatory text when additional information is off without hiding the section', () => {
        const databases = { parameterName: 'planName', comparison: 'isEqualTo', value: 'Databases' };
        const info = { parameterName: 'info', comparison: 'isEqualTo', value: 'On' };
        const heading = findItem('sqlMachinesHeading');
        const explanation = findItem('sqlMachinesInfo');
        assert.equal(heading.content.json, '### SQL servers on machines');
        assert.deepEqual(heading.conditionalVisibilities, [databases]);
        assert.deepEqual(explanation.conditionalVisibilities, [databases, info]);
        assert.include(explanation.content.json, 'Installation success is not a guarantee of Defender protection.');
        assert.notExists(findItem('sqlMachineSubscriptions'));
        assert.include(explanation.content.json, 'global subscription selection');
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        const result = new Validator().validate({ version: workbook.version, items: [heading, explanation] }, schema);
        assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
    });

    it('uses the global subscription scope for SQL machine diagnostics', () => {
        const names = [
            'queryAzureSqlMachinesSummary', 'queryAzureSqlVmRemediation',
            'queryAzureArcSqlExtensions', 'queryAzureArcSqlRemediation'
        ];
        assert.notInclude(JSON.stringify(workbook), 'SqlSubscriptions');
        for (const name of names) {
            const { content } = findItem(name);
            assert.equal(content.queryType, 1, name);
            assert.deepEqual(content.crossComponentResources, ['{Subscriptions}'], name);
            assert.notInclude(content.query, '{SqlSubscriptions}', name);
        }
    });

    it('hides Hybrid Arc explanatory text when additional information is off without hiding the section', () => {
        const hybridArc = { parameterName: 'planName', comparison: 'isEqualTo', value: 'HybridArc' };
        const info = { parameterName: 'info', comparison: 'isEqualTo', value: 'On' };
        const heading = findItem('hybridArcHeading');
        const explanation = findItem('hybridArcInfo');
        assert.equal(heading.content.json, '### Hybrid / Azure Arc coverage');
        assert.deepEqual(heading.conditionalVisibilities, [hybridArc]);
        assert.deepEqual(explanation.conditionalVisibilities, [hybridArc, info]);
        assert.include(explanation.content.json, 'Machines with missing or unrecognized provider metadata are excluded');
        assert.deepEqual(findItem('queryHybridArcScope').conditionalVisibilities, [hybridArc]);
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        const result = new Validator().validate({ version: workbook.version, items: [heading, explanation] }, schema);
        assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
    });

    it('places concise contextual guidance beside its relevant section and gates it on additional information', () => {
        const info = { parameterName: 'info', comparison: 'isEqualTo', value: 'On' };
        const tips = [
            ['Azure', 'azureCspmInfo', 'queryAzureDetailedCSPM', 'planName', 'DCSPM'],
            ['Azure', 'azureContainersInfo', 'queryAzureDetailedContainers', 'planName', 'Containers'],
            ['Azure', 'azureStorageInfo', 'queryAzureDetailedStorage', 'planName', 'Storage'],
            ['AWS', 'awsCspmInfo', 'queryAwsDetailedCSPM', 'planName_mc', 'DCSPM'],
            ['AWS', 'awsServersInfo', 'queryAwsDetailedServers', 'planName_mc', 'Servers'],
            ['GCP', 'gcpCspmInfo', 'queryGcpDetailedCSPM', 'planName_mc', 'DCSPM'],
            ['GitHub', 'gitHubInfo', 'queryGitHubRelative'],
            ['AzureDevOps', 'azureDevOpsInfo', 'queryAzureDevOpsRelative'],
            ['GitLab', 'gitLabInfo', 'queryGitLabRelative'],
            ['JFrog', 'jfrogInfo', 'queryJFrogRelative'],
            ['DockerHub', 'dockerHubInfo', 'queryDockerHubRelative']
        ];
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        for (const [group, name, target, parameter, value] of tips) {
            const items = findItem(group).content.items;
            const index = items.findIndex(item => item.name === name);
            assert.isAtLeast(index, 0, name);
            assert.equal(items[index + 1].name, target, name);
            assert.deepEqual(items[index].conditionalVisibilities, [
                ...(parameter ? [{ parameterName: parameter, comparison: 'isEqualTo', value }] : []),
                info
            ], name);
            const result = new Validator().validate({ version: workbook.version, items: [items[index]] }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        }
        const releaseNotes = findItem('releaseNotesGroup');
        assert.deepEqual(releaseNotes.conditionalVisibility, info);
        assert.isFalse(releaseNotes.content.expanded);
        assert.include(findItem('releaseNotes', releaseNotes.content.items).content.json, '| v1.0 |');
        const result = new Validator().validate({ version: workbook.version, items: [releaseNotes] }, schema);
        assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
    });

    it('includes successful SQL VM hosts instead of filtering to remediation cases', () => {
        const { query } = findItem('queryAzureSqlVmRemediation').content;
        assert.notMatch(query, /^\| where .*?(HostStatus|DefenderSqlStatus|AMAStatus)/m);
        assert.include(query, '| where isnotempty(tostring(Inventory.sqlVm.id))');
        assert.include(query, 'DefenderSqlVersion = tostring(Inventory.defender.properties.typeHandlerVersion)');
        assert.include(query, 'AMAVersion = tostring(Inventory.ama.properties.typeHandlerVersion)');
        assert.include(query, 'by subscriptionId, HostResourceId');
    });

    it('omits the Action to review column from the SQL VM extension overview', () => {
        const { query, gridSettings } = findItem('queryAzureSqlVmRemediation').content;
        assert.notInclude(query, 'NextAction');
        assert.notInclude(query, 'Action to review');
        assert.notInclude(gridSettings.labelSettings.map(setting => setting.columnId).join('\n'), 'NextAction');
        assert.notInclude(gridSettings.labelSettings.map(setting => setting.label).join('\n'), 'Action to review');
    });

    it('removes coverage visibility controls and leaves their sections unconditionally visible', () => {
        const controls = ['relativeCoverage', 'absoluteCoverage', 'detailedCoverage'];
        const parameterNames = [];
        const checkVisibility = item => {
            parameterNames.push(...(item.content?.parameters || []).map(parameter => parameter.name));
            const conditions = [
                ...(item.conditionalVisibility ? [item.conditionalVisibility] : []),
                ...(item.conditionalVisibilities || [])
            ];
            for (const condition of conditions) {
                assert.notInclude(controls, condition.parameterName, item.name);
            }
            for (const child of item.content?.items || []) checkVisibility(child);
        };
        workbook.items.forEach(checkVisibility);
        for (const control of controls) assert.notInclude(parameterNames, control);
    });

    it('orders environment tabs to match Defender for Cloud', () => {
        const { links } = findItem('menu').content;
        const expected = [
            ['Microsoft Azure', 'Azure'], ['Amazon Web Services (AWS)', 'AWS'],
            ['Google Cloud Platform (GCP)', 'GCP'], ['GitHub', 'GitHub'],
            ['Azure DevOps', 'AzureDevOps'], ['GitLab', 'GitLab'],
            ['Docker Hub', 'DockerHub'], ['JFrog Artifactory', 'JFrog']
        ];
        assert.deepEqual(links.map(link => [
            link.linkLabel, link.cellValue, link.linkTarget, link.subTarget
        ]), expected.map(([label, value]) => [label, 'environment', 'parameter', value]));
    });

    it('shows the Azure coverage heading above the plan submenu', () => {
        const headingIndex = workbook.items.findIndex(item => item.name === 'headingAzure');
        const submenuIndex = workbook.items.findIndex(item => item.name === 'planNames');
        assert.isAtLeast(headingIndex, 0);
        assert.isBelow(headingIndex, submenuIndex);
        assert.equal(workbook.items[headingIndex].content.json,
            '## Defender for Cloud coverage by Azure subscriptions');
        assert.deepEqual(workbook.items[headingIndex].conditionalVisibility, {
            parameterName: 'environment', comparison: 'isEqualTo', value: 'Azure'
        });
        assert.notExists(findItem('headingAzure', findItem('Azure').content.items));
    });

    it('shows Azure relative and absolute coverage above the plan submenu with hidden parameters available first', () => {
        const heading = workbook.items.findIndex(item => item.name === 'headingAzure');
        const parameter = workbook.items.findIndex(item => item.name === 'deprecatedAzureColumns');
        const relative = workbook.items.findIndex(item => item.name === 'Azure percentage');
        const absolute = workbook.items.findIndex(item => item.name === 'queryAzure');
        const submenu = workbook.items.findIndex(item => item.name === 'planNames');
        assert.isAtLeast(heading, 0);
        assert.isAbove(parameter, heading);
        assert.isAbove(relative, parameter);
        assert.isAbove(absolute, relative);
        assert.isAbove(submenu, absolute);
        for (const index of [parameter, relative, absolute]) {
            assert.deepEqual(workbook.items[index].conditionalVisibility, {
                parameterName: 'environment', comparison: 'isEqualTo', value: 'Azure'
            });
            assert.notExists(findItem(workbook.items[index].name, findItem('Azure').content.items));
        }
        assert.equal(workbook.items[relative].content.title,
            'Relative coverage across Azure subscriptions');
        assert.equal(workbook.items[absolute].content.title, 'Absolute coverage across Azure subscriptions');
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        const result = new Validator().validate({
            version: workbook.version, items: [workbook.items[parameter], workbook.items[relative], workbook.items[absolute]]
        }, schema);
        assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
    });

    it('shows AWS and GCP overall coverage above their shared plan submenu', () => {
        const submenu = workbook.items.findIndex(item => item.name === 'planNames multicloud');
        assert.isAtLeast(submenu, 0);
        const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
        for (const environment of ['AWS', 'GCP']) {
            const overviewIndex = workbook.items.findIndex(item => item.name === `${environment} overview`);
            const detailIndex = workbook.items.findIndex(item => item.name === environment);
            assert.isAtLeast(overviewIndex, 0, environment);
            assert.isBelow(overviewIndex, submenu, environment);
            assert.isAbove(detailIndex, submenu, environment);
            const overview = workbook.items[overviewIndex];
            const detail = workbook.items[detailIndex];
            assert.deepEqual(overview.conditionalVisibility, {
                parameterName: 'environment', comparison: 'isEqualTo', value: environment
            });
            assert.deepEqual(overview.conditionalVisibility, detail.conditionalVisibility);
            const names = [`heading${environment}`, `${environment} numbers`, `${environment} percentage`, `query${environment}`];
            assert.deepEqual(overview.content.items.map(item => item.name), names);
            for (const name of names) assert.notExists(findItem(name, detail.content.items), name);
            assert.notInclude(JSON.stringify(overview.content.items), 'planName_mc');
            const numbers = findItem(`${environment} numbers`, overview.content.items);
            const relative = findItem(`${environment} percentage`, overview.content.items);
            assert.deepEqual(numbers.content.crossComponentResources, ['{Subscriptions}']);
            assert.deepEqual(numbers.conditionalVisibility, { parameterName: 'blank', comparison: 'isNotEqualTo' });
            assert.equal(JSON.parse(relative.content.query).merges[0].leftTable, `${environment} numbers`);
            assert.deepEqual(findItem(`query${environment}`, overview.content.items).content.crossComponentResources, ['{Subscriptions}']);
            const result = new Validator().validate({ version: workbook.version, items: [overview] }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        }
    });

    it('shows JFrog and Docker Hub overall coverage before their plan submenus', () => {
        for (const [environment, heading, relative, absolute, submenu, detail] of [
            ['JFrog', 'headingJFrog', 'queryJFrogRelative', 'queryJFrog', 'planNames JFrog', 'queryJFrogDetailed'],
            ['DockerHub', 'headingDockerHub', 'queryDockerHubRelative', 'queryDockerHub', 'planNames Docker Hub', 'queryDockerHubDetailed']
        ]) {
            const group = findItem(environment);
            assert.deepEqual(group.conditionalVisibility, {
                parameterName: 'environment', comparison: 'isEqualTo', value: environment
            });
            const positions = [heading, relative, absolute, submenu, detail].map(name => {
                const index = group.content.items.findIndex(item => item.name === name);
                assert.isAtLeast(index, 0, name);
                return index;
            });
            for (let i = 1; i < positions.length; i++) {
                assert.isAbove(positions[i], positions[i - 1], environment);
            }
        }
    });

    it('keeps overall coverage before connector details where no plan submenu exists', () => {
        for (const [environment, heading, relative, absolute, detail] of [
            ['GitHub', 'headingGitHub', 'queryGitHubRelative', 'queryGitHub', 'GitHub details layout'],
            ['AzureDevOps', 'headingAzureDevOps', 'queryAzureDevOpsRelative', 'queryAzureDevOps', 'Azure DevOps details layout'],
            ['GitLab', 'headingGitLab', 'queryGitLabRelative', 'queryGitLab', 'queryGitLabDetails']
        ]) {
            const items = findItem(environment).content.items;
            const positions = [heading, relative, absolute, detail].map(name => {
                const index = items.findIndex(item => item.name === name);
                assert.isAtLeast(index, 0, name);
                return index;
            });
            for (let i = 1; i < positions.length; i++) {
                assert.isAbove(positions[i], positions[i - 1], environment);
            }
        }
    });

    describe('GitLab coverage', () => {
        it('scopes GitLab connector coverage and keeps missing capability values unreported', () => {
            const group = findItem('GitLab');
            assert.deepEqual(group.conditionalVisibility, {
                parameterName: 'environment', comparison: 'isEqualTo', value: 'GitLab'
            });
            for (const name of ['queryGitLabRelative', 'queryGitLab']) {
                const { query, crossComponentResources } = findItem(name, group.content.items).content;
                assert.deepEqual(crossComponentResources, ['{Subscriptions}']);
                assert.include(query, 'tostring(properties.environmentName) =~ "GitLab"');
                assert.include(query, 'tostring(properties.environmentData.environmentType) =~ "GitlabScope"');
                assert.include(query, 'CapabilityUnknown = countif(');
                assert.include(query, '"Not reported"');
            }
        });

        it('shows reported GitLab project states without treating unknowns as success', () => {
            const { query, gridSettings, crossComponentResources } = findItem('queryGitLabProjects').content;
            assert.deepEqual(crossComponentResources, ['{Subscriptions}']);
            assert.include(query, 'microsoft.security/securityconnectors/devops/gitlabgroups/projects');
            assert.include(query, 'coalesce(tostring(properties.onboardingState), "Not reported")');
            assert.include(query, 'coalesce(tostring(properties.provisioningState), "Not reported")');
            for (const [column, success, failure] of [
                ['Onboarding', 'Onboarded', 'NotOnboarded'],
                ['Provisioning', 'Succeeded', 'Failed']
            ]) {
                const rules = gridSettings.formatters.find(formatter => formatter.columnMatch === column)
                    .formatOptions.thresholdsGrid;
                assert.equal(rules.find(rule => rule.thresholdValue === success).representation, 'green');
                assert.equal(rules.find(rule => rule.thresholdValue === failure).representation, 'redBright');
                assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            }
        });

        it('lists GitLab connector details and reported project recommendations', () => {
            const details = findItem('queryGitLabDetails').content;
            assert.deepEqual(details.crossComponentResources, ['{Subscriptions}']);
            assert.include(details.query, 'tostring(properties.environmentName) =~ "GitLab"');
            for (const column of ['ConnectorName', 'subscriptionId', 'ResourceGroup', 'Region', 'ConnectorId']) {
                assert.exists(details.gridSettings.labelSettings.find(label => label.columnId === column));
            }
            const recommendations = findItem('queryGitLabRecommendations').content;
            assert.deepEqual(recommendations.crossComponentResources, ['{Subscriptions}']);
            assert.include(recommendations.query, 'microsoft.security/securityconnectors/devops/gitlabgroups/projects');
            assert.include(recommendations.query, 'type =~ "microsoft.security/assessments"');
            assert.include(recommendations.query, 'join kind=inner');
            for (const category of ['CodeVulnerabilities', 'IacVulnerabilities', 'ExposedSecrets', 'SoftwareUpdate']) {
                assert.include(recommendations.query, category);
            }
            const rules = recommendations.gridSettings.formatters.find(f => f.columnMatch === 'Status')
                .formatOptions.thresholdsGrid;
            assert.equal(rules.find(rule => rule.thresholdValue === 'Healthy').representation, 'green');
            assert.equal(rules.find(rule => rule.thresholdValue === 'Unhealthy').representation, 'redBright');
            assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            assert.include(recommendations.noDataMessage, 'do not establish');
            const guidance = findItem('gitLabInfo').content.json;
            assert.include(guidance, 'GitLab Ultimate');
            assert.include(guidance, 'not GitLab');
        });

        it('validates the GitLab workbook group against the workbook schema', () => {
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const result = new Validator().validate({
                version: workbook.version, items: [findItem('GitLab')]
            }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        });
    });

    it('uses tabs to switch detailed coverage plans without an Apply step', () => {
        const selectors = [
            ['planNames', 'planName', [
                ['CSPM', 'DCSPM'], ['Servers', 'Servers'], ['Hybrid / Arc', 'HybridArc'], ['Databases', 'Databases'],
                ['Storage', 'Storage'], ['Containers', 'Containers'], ['AI Services', 'AI'],
                ['APIs', 'APIs']
            ]],
            ['planNames multicloud', 'planName_mc', [
                ['CSPM', 'DCSPM'], ['Servers', 'Servers'], ['Databases', 'Databases'],
                ['Containers', 'Containers']
            ]],
            ['planNames JFrog', 'planName_jfrog', [
                ['CSPM', 'DCSPM'], ['Containers', 'Containers']
            ]],
            ['planNames Docker Hub', 'planName_dockerhub', [
                ['CSPM', 'DCSPM'], ['Containers', 'Containers']
            ]]
        ];

        for (const [name, parameterName, expectedTabs] of selectors) {
            const item = findItem(name);
            assert.exists(item, name);
            assert.equal(item.type, 11, name);
            assert.equal(item.content.version, 'LinkItem/1.0', name);
            assert.equal(item.content.style, 'tabs', name);
            assert.deepEqual(item.content.links.map(link => [
                link.linkLabel, link.cellValue, link.linkTarget, link.subTarget
            ]), expectedTabs.map(([label, value]) => [label, parameterName, 'parameter', value]), name);
        }
    });

    it('shows multicloud plan tabs only for AWS and GCP, not GitLab or other environments', () => {
        const conditions = findItem('planNames multicloud').conditionalVisibilities;
        const environments = findItem('menu').content.links.map(link => link.subTarget);
        const visible = environments.filter(environment => conditions.every(condition => {
            assert.equal(condition.parameterName, 'environment');
            assert.equal(condition.comparison, 'isNotEqualTo');
            return environment !== condition.value;
        }));
        assert.deepEqual(visible, ['AWS', 'GCP']);
    });

    describe('DevOps configured scanner columns', () => {
        const scanners = [
            ['ScannerESLint', 'ESLint', 'eslint'],
            ['ScannerBandit', 'Bandit', 'bandit'],
            ['ScannerTemplateAnalyzer', 'Template Analyzer', 'templateanalyzer'],
            ['ScannerCheckov', 'Checkov', 'checkov'],
            ['ScannerTrivy', 'Trivy', 'trivy']
        ];

        for (const [groupName, prefix] of [['GitHub', 'GitHub'], ['AzureDevOps', 'AzureDevOps']]) {
            it(`shows individual scanner columns without assuming missing settings are disabled for ${groupName}`, () => {
                const group = findItem(groupName);
                const caveat = findItem(`${prefix}ScannerReportingCaveat`, group.content.items);
                assert.include(caveat.content.json, 'the list was not reported');
                assert.deepEqual(caveat.conditionalVisibilities, [
                    { parameterName: `${prefix}DetailsLayout`, comparison: 'isNotEqualTo', value: '0' },
                    { parameterName: `${prefix}DetailsLayout`, comparison: 'isNotEqualTo', value: '' }
                ]);
                const items = group.content.items.filter(item =>
                    item.name.startsWith(`query${prefix}Inline`) ||
                    item.name === `query${prefix}AgentlessSettings`);
                assert.isAtLeast(items.length, 7);
                for (const item of items) {
                    const query = JSON.parse(item.content.query);
                    if (query.version === 'ARMEndpoint/1.0') {
                        const columns = query.transformers.find(t => t.type === 'jsonpath').settings.columns;
                        assert.notInclude(columns.map(column => column.columnid), 'ConfiguredScanners', item.name);
                        assert.notInclude(columns.map(column => column.columnid), 'ManualScopeMode', item.name);
                        assert.notInclude(columns.map(column => column.path).join('\n'), 'inventoryListType', item.name);
                        for (const [columnId, , scanner] of scanners) {
                            const column = columns.find(value => value.columnid === columnId);
                            assert.exists(column, `${item.name}: ${columnId}`);
                            assert.include(column.path, `[?(@ == '${scanner}')][0]`);
                            assert.equal(column.substringRegexMatch, '.+');
                            assert.equal(column.substringReplace, 'Enabled');
                        }
                    } else {
                        assert.equal(query.version, 'Merge/1.0', item.name);
                        assert.notInclude(query.projectRename.map(value => value.mergedName), 'ManualScopeMode', item.name);
                        assert.notInclude(query.projectRename.map(value => value.mergedName), 'ConfiguredScanners', item.name);
                        for (const [columnId] of scanners) {
                            assert.include(query.projectRename.map(value => value.mergedName), columnId, item.name);
                        }
                    }

                    const settings = item.content.gridSettings;
                    if (!settings?.labelSettings) continue;
                    assert.notInclude(settings.labelSettings.map(value => value.columnId), 'ConfiguredScanners', item.name);
                    assert.notInclude(settings.labelSettings.map(value => value.columnId), 'ManualScopeMode', item.name);
                    for (const [columnId, label] of scanners) {
                        assert.deepInclude(settings.labelSettings, { columnId, label }, item.name);
                    }
                    const color = settings.formatters.find(value =>
                        value.columnMatch === scanners.map(([columnId]) => columnId).join('|'));
                    assert.exists(color, item.name);
                    assert.equal(color.formatOptions.thresholdsGrid.find(rule =>
                        rule.thresholdValue === 'Enabled').representation, 'green');
                    const notListed = color.formatOptions.thresholdsGrid.find(rule => rule.operator === 'Default');
                    assert.equal(notListed.representation, 'redBright');
                    assert.equal(notListed.text, 'Not listed');
                }
                const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
                const result = new Validator().validate({ version: workbook.version, items: [group] }, schema);
                assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
            });
        }
    });

    it('shows AWS RDS and the SQL subscription prerequisite without conflating the connector switch', () => {
        const detail = findItem('queryAwsDetailedDatabases').content;
        assert.deepEqual(detail.crossComponentResources, ['{Subscriptions}']);
        assert.include(detail.query, 'tostring(offering.rds.enabled)');
        assert.include(detail.query, '| join kind=leftouter (');
        assert.include(detail.query, '/providers/Microsoft.Security/pricings/SqlServerVirtualMachines');
        assert.include(detail.query, 'coalesce(sqlServersOnMachines, "unknown")');
        assert.deepInclude(detail.gridSettings.labelSettings, {
            columnId: 'sqlServersOnMachines', label: 'SQL servers on machines (Azure subscription plan)'
        });
        for (const column of ['rds', 'sqlServersOnMachines']) {
            const rules = detail.gridSettings.formatters.find(f => f.columnMatch === column).formatOptions.thresholdsGrid;
            assert.equal(rules.find(rule => rule.thresholdValue === 'true').representation, 'green');
            assert.equal(rules.find(rule => rule.thresholdValue === 'false').representation, 'redBright');
            assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
        }
        assert.include(findItem('awsSqlMachinesInfo').content.json, 'does not confirm the separate AWS connector switch');
    });

    describe('GCP server diagnostics', () => {
        const names = ['queryGcpDetailedServers', 'gcpServersArcHeading', 'gcpServersArcInfo',
            'queryGcpServerArcInventory', 'queryGcpServerMdeExtensions', 'queryGcpServerArcExtensions',
            'queryGcpServerArcRecommendations'];
        const gate = { parameterName: 'planName_mc', comparison: 'isEqualTo', value: 'Servers' };
        const infoGate = { parameterName: 'info', comparison: 'isEqualTo', value: 'On' };

        it('shows the server diagnostics on the GCP Servers tab and gates only guidance on additional information', () => {
            const gcp = findItem('GCP');
            for (const name of names) {
                const item = findItem(name, gcp.content.items);
                assert.exists(item, name);
                assert.deepInclude(item.conditionalVisibilities, gate, name);
                if (name === 'gcpServersArcInfo') assert.deepInclude(item.conditionalVisibilities, infoGate);
                else assert.notDeepInclude(item.conditionalVisibilities, infoGate, name);
            }
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const result = new Validator().validate({ version: workbook.version, items: names.map(name => findItem(name)) }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        });

        it('shows connector scanning, Arc, MDE and VA settings separately without assuming missing values are disabled', () => {
            const content = findItem('queryGcpDetailedServers').content;
            for (const property of ['vmScanners', 'arcAutoProvisioning', 'mdeAutoProvisioning', 'vaAutoProvisioning']) {
                assert.include(content.query, `offering.${property}.enabled`);
                const rules = content.gridSettings.formatters.find(f => f.columnMatch === property).formatOptions.thresholdsGrid;
                assert.equal(rules.find(rule => rule.thresholdValue === 'true').representation, 'green');
                assert.equal(rules.find(rule => rule.thresholdValue === 'false').representation, 'redBright');
                assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            }
            assert.include(content.query, 'mdeAutoProvisioning = mdeState');
            assert.include(content.query, 'vaAutoProvisioning = vaState');
            assert.include(content.query, 'offering.vmScanners.configuration.scanningMode');
            assert.include(content.query, 'offering.vmScanners.configuration.exclusionTags');
            assert.include(content.query, 'offering.vaAutoProvisioning.configuration.type');
            assert.include(content.query, '1 not reported');
            assert.include(content.query, 'GCPProjectId = tostring(properties.environmentData.projectDetails.projectId)');
            assert.deepInclude(content.gridSettings.labelSettings, {
                columnId: 'vmScannerScanningMode', label: 'Agentless scanning mode'
            });
            assert.deepInclude(content.gridSettings.labelSettings, {
                columnId: 'vmScannerExclusionTags', label: 'Agentless scanning exclusion tags'
            });
            assert.deepInclude(content.gridSettings.labelSettings, {
                columnId: 'vaSolution', label: 'Vulnerability assessment solution'
            });
            const extensionSummary = content.gridSettings.formatters
                .find(f => f.columnMatch === 'arcAdditionalExtensions').formatOptions.thresholdsGrid;
            assert.equal(extensionSummary.find(rule => rule.thresholdValue === '2/2 enabled').representation, 'green');
        });

        it('uses explicit GCP host metadata and keeps missing MDE records and failed states visible', () => {
            for (const name of names.slice(3)) {
                const content = findItem(name).content;
                assert.deepEqual(content.crossComponentResources, ['{Subscriptions}']);
                assert.include(content.query, 'cloudMetadata.provider');
                assert.include(content.query, 'in~ ("gcp", "google", "google cloud", "google cloud platform", "google cloud platform (gcp)")');
                assert.notInclude(content.query, 'DefenderForServersGcp');
                assert.notMatch(content.query, /on (HostName|name)\b/);
            }
            const mde = findItem('queryGcpServerMdeExtensions').content;
            assert.include(mde.query, '| join kind=leftouter');
            assert.include(mde.query, 'Microsoft.Azure.AzureDefenderForServers');
            assert.include(mde.query, '("MDE.Windows", "MDE.Linux")');
            assert.include(mde.query, '"No extension returned"');
            const rules = mde.gridSettings.formatters.find(f => f.columnMatch === 'ProvisioningState').formatOptions.thresholdsGrid;
            assert.equal(rules.find(rule => rule.thresholdValue === 'Succeeded').representation, 'green');
            assert.equal(rules.find(rule => rule.thresholdValue === 'Failed').representation, 'redBright');
            assert.equal(rules.find(rule => rule.thresholdValue === 'Updating').representation, 'yellow');
            assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            const guidance = findItem('gcpServersArcInfo').content.json;
            assert.include(guidance, 'two additional Arc extension settings');
            assert.include(guidance, 'vulnerability-assessment auto-provisioning');
        });
    });

    describe('multicloud Arc server inventory', () => {
        const gate = { parameterName: 'planName_mc', comparison: 'isEqualTo', value: 'Servers' };
        const inventories = [
            ['AWS', 'queryAwsServerArcInventory', '"aws", "amazon", "amazon web services", "amazon web services (aws)"'],
            ['GCP', 'queryGcpServerArcInventory', '"gcp", "google", "google cloud", "google cloud platform", "google cloud platform (gcp)"']
        ];

        it('shows matching Arc details on each provider Servers tab in the selected subscriptions', () => {
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            for (const [provider, name] of inventories) {
                const group = findItem(provider);
                const item = findItem(name, group.content.items);
                assert.exists(item, name);
                assert.deepEqual(group.conditionalVisibility, {
                    parameterName: 'environment', comparison: 'isEqualTo', value: provider
                });
                assert.deepEqual(item.conditionalVisibilities, [gate]);
                assert.equal(item.content.queryType, 1);
                assert.deepEqual(item.content.crossComponentResources, ['{Subscriptions}']);
                assert.include(item.content.noDataMessage, 'Missing provider metadata');
                const result = new Validator().validate({ version: workbook.version, items: [item] }, schema);
                assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
            }
            const aws = findItem('queryAwsServerArcInventory').content.gridSettings;
            const gcp = findItem('queryGcpServerArcInventory').content.gridSettings;
            assert.deepEqual(aws.labelSettings, findItem('queryHybridArcInventory').content.gridSettings.labelSettings);
            assert.deepEqual(aws, gcp);
        });

        it('uses reported provider metadata and preserves connection states and unknowns', () => {
            for (const [, name, aliases] of inventories) {
                const { query, gridSettings } = findItem(name).content;
                assert.include(query, 'tostring(properties.cloudMetadata.provider)');
                assert.include(query, `tolower(ReportedProvider) in~ (${aliases})`);
                assert.include(query, 'coalesce(RawStatus, "Not reported")');
                for (const field of ['ComputerName', 'CloudProvider', 'OSName', 'AgentVersion', 'LastStatusChange']) {
                    assert.include(query, `${field} =`);
                }
                const rules = gridSettings.formatters.find(f => f.columnMatch === 'ConnectionStatus').formatOptions.thresholdsGrid;
                for (const [state, color] of [
                    ['Connected', 'green'], ['Disconnected', 'redBright'], ['Connecting', 'yellow']
                ]) {
                    assert.equal(rules.find(rule => rule.thresholdValue === state).representation, color);
                }
                assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            }
        });
    });

    describe('multicloud Arc AMA heartbeat', () => {
        const gate = { parameterName: 'planName_mc', comparison: 'isEqualTo', value: 'Servers' };
        const providers = [
            ['AWS', 'Aws', '"aws", "amazon", "amazon web services", "amazon web services (aws)"'],
            ['GCP', 'Gcp', '"gcp", "google", "google cloud", "google cloud platform", "google cloud platform (gcp)"']
        ];

        it('shows seven-day heartbeats for each provider in the selected workspaces', () => {
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            for (const [provider, prefix, aliases] of providers) {
                const items = findItem(provider).content.items;
                const item = findItem(`query${prefix}ServerArcHeartbeat`, items);
                const info = findItem(`${prefix.toLowerCase()}ServerArcHeartbeatInfo`, items);
                const limits = findItem(`${prefix.toLowerCase()}ServerArcHeartbeatLimits`, items);
                assert.exists(item);
                assert.deepEqual(item.conditionalVisibilities, [gate]);
                assert.deepEqual(limits.conditionalVisibilities, [gate]);
                assert.include(limits.content.json, '100 workspaces');
                assert.include(limits.content.json, '1,000 Resource Graph records');
                assert.isBelow(items.indexOf(limits), items.indexOf(item));
                assert.deepEqual(info.conditionalVisibilities, [
                    gate, { parameterName: 'info', comparison: 'isEqualTo', value: 'On' }
                ]);
                assert.isAbove(items.indexOf(item), items.indexOf(findItem(`query${prefix}ServerArcInventory`, items)));
                assert.equal(item.content.queryType, 0);
                assert.deepEqual(item.content.crossComponentResources, ['{LogAnalyticsWorkspaces}']);
                assert.include(item.content.query, `tolower(ReportedProvider) in~ (${aliases})`);
                assert.include(item.content.query, 'strcat("/subscriptions/", subscriptionId) in~ ({Subscriptions})');
                assert.notInclude(item.content.query, 'or subscriptionId in~ ({Subscriptions})');
                assert.include(item.content.query, 'TimeGenerated >= ago(7d)');
                assert.include(item.content.query, 'on $left.ArcResourceId == $right.HeartbeatResourceId');
                assert.include(item.content.query, 'by HeartbeatResourceId, WorkspaceId = tostring(TenantId)');
                assert.include(item.content.query, 'iff(isnull(LastAMAHeartbeat), "Not reported", "Reported")');
                assert.equal(item.content.title, 'Azure Monitor Agent heartbeat');
                assert.include(item.content.noDataMessage, provider);
                assert.include(info.content.json, '**Not reported**');
                assert.deepEqual(item.content.gridSettings, findItem('queryHybridArcHeartbeat').content.gridSettings);
                const result = new Validator().validate({ version: workbook.version, items: [info, item] }, schema);
                assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
            }
        });
    });

    describe('multicloud Arc server extension inventory', () => {
        const gate = { parameterName: 'planName_mc', comparison: 'isEqualTo', value: 'Servers' };
        const inventories = [
            ['AWS', 'queryAwsServerArcExtensions', '"aws", "amazon", "amazon web services", "amazon web services (aws)"'],
            ['GCP', 'queryGcpServerArcExtensions', '"gcp", "google", "google cloud", "google cloud platform", "google cloud platform (gcp)"']
        ];

        it('shows one provider-specific inventory on each Servers tab within the selected subscriptions', () => {
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            for (const [provider, name] of inventories) {
                const group = findItem(provider);
                const item = findItem(name, group.content.items);
                assert.exists(item, name);
                assert.deepEqual(group.conditionalVisibility, {
                    parameterName: 'environment', comparison: 'isEqualTo', value: provider
                });
                assert.lengthOf(group.content.items.filter(entry => entry.name === name), 1);
                assert.deepEqual(item.conditionalVisibilities, [gate]);
                assert.equal(item.content.queryType, 1);
                assert.deepEqual(item.content.crossComponentResources, ['{Subscriptions}']);
                assert.include(item.content.noDataMessage, 'Missing provider metadata');
                const result = new Validator().validate({ version: workbook.version, items: [item] }, schema);
                assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
            }
        });

        it('joins extensions by Arc resource ID and retains missing or unreported states', () => {
            for (const [, name, aliases] of inventories) {
                const { query } = findItem(name).content;
                assert.include(query, 'tostring(properties.cloudMetadata.provider)');
                assert.include(query, `tolower(ReportedProvider) in~ (${aliases})`);
                assert.include(query, '| join kind=leftouter (');
                assert.include(query, 'tostring(split(tolower(id), "/extensions/")[0])');
                assert.include(query, 'ExtensionName = coalesce(ExtensionName, "No extension returned")');
                assert.include(query, 'coalesce(RawState, "Not reported")');
                assert.notMatch(query, /on (HostName|name)\b/);
            }
        });

        it('uses the same extension columns and status colors for AWS and GCP', () => {
            const aws = findItem('queryAwsServerArcExtensions').content.gridSettings;
            const gcp = findItem('queryGcpServerArcExtensions').content.gridSettings;
            assert.deepEqual(aws.labelSettings, gcp.labelSettings);
            const rules = aws.formatters.find(f => f.columnMatch === 'ProvisioningState').formatOptions.thresholdsGrid;
            for (const [state, color] of [
                ['Succeeded', 'green'], ['Failed', 'redBright'], ['Canceled', 'redBright'], ['Updating', 'yellow']
            ]) {
                assert.equal(rules.find(rule => rule.thresholdValue === state).representation, color);
            }
            assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            assert.deepEqual(aws.formatters, gcp.formatters);
        });
    });

    describe('AWS database diagnostics', () => {
        const names = [
            'queryAwsDetailedDatabases', 'awsSqlMachinesHeading',
            'awsSqlMachinesInfo', 'queryAwsArcSqlExtensions', 'queryAwsArcSqlInstances'
        ];
        const gate = { parameterName: 'planName_mc', comparison: 'isEqualTo', value: 'Databases' };

        it('shows AWS SQL diagnostics on the Databases tab and gates only guidance on additional information', () => {
            const aws = findItem('AWS');
            for (const name of names) {
                const item = findItem(name, aws.content.items);
                assert.exists(item, name);
                assert.deepInclude(item.conditionalVisibilities, gate, name);
                const infoGate = { parameterName: 'info', comparison: 'isEqualTo', value: 'On' };
                if (name === 'awsSqlMachinesInfo') {
                    assert.deepInclude(item.conditionalVisibilities, infoGate);
                } else {
                    assert.notDeepInclude(item.conditionalVisibilities, infoGate, name);
                }
            }
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const result = new Validator().validate({
                version: workbook.version, items: names.map(name => findItem(name))
            }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        });

        it('uses explicit AWS provider metadata and host IDs without connector or name matching', () => {
            const extensions = findItem('queryAwsArcSqlExtensions').content;
            const instances = findItem('queryAwsArcSqlInstances').content;
            for (const content of [extensions, instances]) {
                assert.deepEqual(content.crossComponentResources, ['{Subscriptions}']);
                assert.include(content.query, 'cloudMetadata.provider');
                assert.include(content.query, 'in~ ("aws", "amazon", "amazon web services", "amazon web services (aws)")');
                assert.notInclude(content.query, '{SqlSubscriptions}');
                assert.notInclude(content.query, 'DefenderForDatabasesAws');
                assert.notMatch(content.query, /on (HostName|name)\b/);
            }
            assert.include(extensions.query, 'Inventory.machine.properties.cloudMetadata.provider');
            assert.include(extensions.query, '"No extension returned"');
            assert.notInclude(extensions.query, '"Not installed"');
            assert.include(instances.query, '| join kind=inner (\n    resources');
            assert.include(instances.query, 'tolower(tostring(properties.containerResourceId))');
            assert.notInclude(instances.query, '| where ProtectionStatus != "Protected"');
            const guidance = findItem('awsSqlMachinesInfo').content.json;
            assert.include(guidance, 'not filtered to a particular AWS account or connector');
            assert.include(guidance, 'does not confirm the separate AWS connector switch');
        });

        it('separates connector and subscription settings from extension and SQL protection states', () => {
            const plan = findItem('queryAwsDetailedDatabases').content;
            assert.deepInclude(plan.gridSettings.labelSettings, {
                columnId: 'sqlServersOnMachines', label: 'SQL servers on machines (Azure subscription plan)'
            });
            assert.deepInclude(plan.gridSettings.labelSettings, {
                columnId: 'arcAutoProvisioning', label: 'Azure Arc agent auto-provisioning (connector)'
            });
            const planRules = plan.gridSettings.formatters.find(f => f.columnMatch === 'arcAutoProvisioning').formatOptions.thresholdsGrid;
            assert.equal(planRules.find(rule => rule.thresholdValue === 'true').representation, 'green');
            assert.equal(planRules.find(rule => rule.thresholdValue === 'false').representation, 'redBright');
            assert.equal(planRules.find(rule => rule.operator === 'Default').representation, 'gray');
            const extensions = findItem('queryAwsArcSqlExtensions').content;
            for (const [column, kind] of [
                ['SQLServerExtensionStatus', 'sqlServer'],
                ['DefenderSqlExtensionStatus', 'defender'], ['AMAExtensionStatus', 'ama']
            ]) {
                assert.include(extensions.query,
                    `${column} = iff(isempty(tostring(Inventory.${kind}.id)), "No extension returned", coalesce(tostring(Inventory.${kind}.properties.provisioningState), "Not reported"))`);
                const rules = extensions.gridSettings.formatters.find(f => f.columnMatch === column).formatOptions.thresholdsGrid;
                assert.equal(rules.find(rule => rule.thresholdValue === 'Succeeded').representation, 'green');
                assert.equal(rules.find(rule => rule.thresholdValue === 'Failed').representation, 'redBright');
                assert.equal(rules.find(rule => rule.thresholdValue === 'Updating').representation, 'yellow');
                assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            }
            const instances = findItem('queryAwsArcSqlInstances').content;
            const rules = instances.gridSettings.formatters.find(f => f.columnMatch === 'ProtectionStatus').formatOptions.thresholdsGrid;
            assert.equal(rules.find(rule => rule.thresholdValue === 'Protected').representation, 'green');
            assert.equal(rules.find(rule => rule.thresholdValue === 'Unprotected').representation, 'redBright');
            assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
        });
    });

    describe('GCP database diagnostics', () => {
        const names = [
            'queryGcpDetailedDatabases - Copy', 'gcpSqlMachinesHeading',
            'gcpSqlMachinesInfo', 'queryGcpArcSqlExtensions', 'queryGcpArcSqlInstances'
        ];
        const gate = { parameterName: 'planName_mc', comparison: 'isEqualTo', value: 'Databases' };

        it('scopes GCP SQL diagnostics to the Databases tab and hides only guidance with additional information', () => {
            const gcp = findItem('GCP');
            for (const name of names) {
                const item = findItem(name, gcp.content.items);
                assert.exists(item, name);
                assert.deepInclude(item.conditionalVisibilities, gate, name);
                const infoGate = { parameterName: 'info', comparison: 'isEqualTo', value: 'On' };
                if (name === 'gcpSqlMachinesInfo') {
                    assert.deepInclude(item.conditionalVisibilities, infoGate);
                } else {
                    assert.notDeepInclude(item.conditionalVisibilities, infoGate, name);
                }
            }
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const result = new Validator().validate({
                version: workbook.version, items: names.map(name => findItem(name))
            }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        });

        it('uses explicit GCP host metadata and resource identities rather than connector or name matching', () => {
            const extensions = findItem('queryGcpArcSqlExtensions').content;
            const instances = findItem('queryGcpArcSqlInstances').content;
            for (const content of [extensions, instances]) {
                assert.deepEqual(content.crossComponentResources, ['{Subscriptions}']);
                assert.include(content.query, 'cloudMetadata.provider');
                assert.include(content.query, 'in~ ("gcp", "google", "google cloud", "google cloud platform", "google cloud platform (gcp)")');
                assert.notInclude(content.query, '{SqlSubscriptions}');
                assert.notInclude(content.query, 'DefenderForDatabasesGcp');
                assert.notMatch(content.query, /on (HostName|name)\b/);
            }
            assert.include(extensions.query, 'Inventory.machine.properties.cloudMetadata.provider');
            assert.include(extensions.query, '"No extension returned"');
            assert.notInclude(extensions.query, '"Not installed"');
            assert.include(instances.query, '| join kind=inner (\n    resources');
            assert.include(instances.query, 'tolower(tostring(properties.containerResourceId))');
            assert.notInclude(instances.query, '| where ProtectionStatus != "Protected"');
            const guidance = findItem('gcpSqlMachinesInfo').content.json;
            assert.include(guidance, 'not filtered to a particular GCP project or connector');
            assert.include(guidance, 'has no verified Resource Graph source');
        });

        it('separates subscription configuration from extension deployment and reported SQL protection', () => {
            const plan = findItem('queryGcpDetailedDatabases - Copy').content;
            assert.deepInclude(plan.gridSettings.labelSettings, {
                columnId: 'sqlServersOnMachines', label: 'SQL servers on machines (Azure subscription plan)'
            });
            assert.include(plan.query, 'coalesce(sqlServersOnMachines, "unknown")');
            const extensionContent = findItem('queryGcpArcSqlExtensions').content;
            for (const [column, kind] of [
                ['SQLServerExtensionStatus', 'sqlServer'],
                ['DefenderSqlExtensionStatus', 'defender'], ['AMAExtensionStatus', 'ama']
            ]) {
                assert.include(extensionContent.query,
                    `${column} = iff(isempty(tostring(Inventory.${kind}.id)), "No extension returned", coalesce(tostring(Inventory.${kind}.properties.provisioningState), "Not reported"))`);
                const rules = extensionContent.gridSettings.formatters.find(f => f.columnMatch === column).formatOptions.thresholdsGrid;
                assert.equal(rules.find(rule => rule.thresholdValue === 'Succeeded').representation, 'green');
                assert.equal(rules.find(rule => rule.thresholdValue === 'Failed').representation, 'redBright');
                assert.equal(rules.find(rule => rule.thresholdValue === 'Updating').representation, 'yellow');
                assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            }
            const instances = findItem('queryGcpArcSqlInstances').content;
            const rules = instances.gridSettings.formatters.find(f => f.columnMatch === 'ProtectionStatus').formatOptions.thresholdsGrid;
            assert.equal(rules.find(rule => rule.thresholdValue === 'Protected').representation, 'green');
            assert.equal(rules.find(rule => rule.thresholdValue === 'Unprotected').representation, 'redBright');
            assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
        });
    });

    describe('Hybrid / Arc coverage', () => {
        const queryNames = [
            'queryHybridArcScope', 'queryHybridArcPlans', 'queryHybridArcInventory',
            'queryHybridArcExtensions', 'queryHybridArcRecommendations'
        ];
        const itemNames = ['hybridArcHeading', 'queryHybridArcHeartbeat', ...queryNames];
        const gate = { parameterName: 'planName', comparison: 'isEqualTo', value: 'HybridArc' };

        it('shows reported Arc SQL instances in the Databases section', () => {
            const sql = findItem('queryHybridArcSql');
            const databases = { parameterName: 'planName', comparison: 'isEqualTo', value: 'Databases' };
            assert.deepEqual(sql.conditionalVisibilities, [databases]);
            assert.equal(sql.content.title, 'Arc SQL instances on servers with other reported providers');
            assert.include(sql.content.noDataMessage, 'other than AWS or GCP');
            assert.include(sql.content.noDataMessage, 'Missing or unrecognized providers are excluded');
            assert.include(sql.content.query, 'microsoft.azurearcdata/sqlserverinstances');
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const result = new Validator().validate({ version: workbook.version, items: [sql] }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        });

        it('scopes every step to the Azure Hybrid / Arc tab', () => {
            const azure = findItem('Azure');
            assert.deepEqual(azure.conditionalVisibility, {
                parameterName: 'environment', comparison: 'isEqualTo', value: 'Azure'
            });
            for (const name of itemNames) {
                const item = findItem(name, azure.content.items);
                assert.exists(item, name);
                assert.deepEqual(item.conditionalVisibilities, [gate], name);
            }
            for (const name of queryNames) {
                const content = findItem(name).content;
                assert.equal(content.queryType, 1, name);
                assert.deepEqual(content.crossComponentResources, ['{Subscriptions}'], name);
                assert.notMatch(content.query, /^\s*let\s/m, name);
            }
        });

        it('omits the Arc capabilities explainer and SQL shortcut from the tab', () => {
            const azureItems = findItem('Azure').content.items;
            assert.notExists(findItem('hybridArcCapabilities', azureItems));
            assert.notExists(findItem('hybridArcSqlDetailsLink', azureItems));
        });

        it('validates the new steps against the workbook schema', () => {
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const result = new Validator().validate({
                version: workbook.version, items: itemNames.map(name => findItem(name))
            }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        });

        it('correlates recent AMA heartbeats to Arc resource IDs across selected workspaces', () => {
            const selector = findItem('LogAnalyticsWorkspaces');
            const workspace = selector.content.parameters[0];
            assert.equal(workbook.items.indexOf(selector), workbook.items.indexOf(findItem('info')) + 1);
            assert.notProperty(selector, 'conditionalVisibilities');
            assert.equal(selector.content.style, 'pills');
            assert.equal(workspace.type, 5);
            assert.isTrue(workspace.isRequired);
            assert.isTrue(workspace.multiSelect);
            assert.equal(workspace.defaultValue, 'value::all');
            assert.deepEqual(workspace.value, ['value::all']);
            assert.include(workspace.typeSettings.additionalResourceOptions, 'value::all');
            assert.isTrue(workspace.typeSettings.includeAll);
            assert.isTrue(workspace.typeSettings.resourceTypeFilter['microsoft.operationalinsights/workspaces']);
            assert.equal(workspace.queryType, 1);
            assert.equal(workspace.resourceType, 'microsoft.resourcegraph/resources');
            assert.deepEqual(workspace.crossComponentResources, ['{Subscriptions}']);
            assert.include(workspace.query, 'type =~ "microsoft.operationalinsights/workspaces"');
            assert.include(workspace.query, 'project value = id');
            assert.include(workspace.description, 'at most 100 workspaces');
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const validation = new Validator().validate({
                version: workbook.version, items: [selector]
            }, schema);
            assert.isEmpty(validation.errors, validation.errors.map(error => error.toString()).join('\n'));

            const heartbeat = findItem('queryHybridArcHeartbeat');
            const { content } = heartbeat;
            assert.deepEqual(heartbeat.conditionalVisibilities, [gate]);
            assert.equal(content.queryType, 0);
            assert.equal(content.resourceType, 'microsoft.operationalinsights/workspaces');
            assert.deepEqual(content.crossComponentResources, ['{LogAnalyticsWorkspaces}']);
            assert.include(content.query, 'arg("").Resources');
            assert.include(content.query, 'strcat("/subscriptions/", subscriptionId) in~ ({Subscriptions})');
            assert.notInclude(content.query, 'or subscriptionId in~ ({Subscriptions})');
            assert.include(content.query, 'Category =~ "Azure Monitor Agent"');
            assert.include(content.query, 'TimeGenerated >= ago(7d)');
            assert.include(content.query, 'tolower(tostring(coalesce(_ResourceId, ResourceId)))');
            assert.include(content.query, '| join kind=leftouter hint.remote=right (');
            assert.include(content.query, 'on $left.ArcResourceId == $right.HeartbeatResourceId');
            assert.include(content.query, 'HeartbeatStatus = iff(isnull(LastAMAHeartbeat), "Not reported", "Reported")');
            assert.include(content.query, 'by HeartbeatResourceId, WorkspaceId = tostring(TenantId)');
            assert.include(content.query, 'WorkspaceId = coalesce(WorkspaceId, "Not reported")');
            assert.notInclude(content.query, '{LogAnalyticsWorkspaces}');
            assert.exists(content.gridSettings.labelSettings.find(label => label.columnId === 'WorkspaceId'));
            assert.include(content.noDataMessage, 'workspace selection');

            const statusFormatter = content.gridSettings.formatters.find(
                formatter => formatter.columnMatch === 'HeartbeatStatus'
            );
            const thresholds = statusFormatter.formatOptions.thresholdsGrid;
            assert.equal(thresholds.find(rule => rule.thresholdValue === 'Reported').representation, 'green');
            assert.equal(thresholds.find(rule => rule.operator === 'Default').representation, 'gray');

            const info = findItem('hybridArcHeartbeatInfo');
            const limits = findItem('hybridArcHeartbeatLimits');
            assert.deepEqual(info.conditionalVisibilities, [
                gate, { parameterName: 'info', comparison: 'isEqualTo', value: 'On' }
            ]);
            assert.deepEqual(limits.conditionalVisibilities, [gate]);
            assert.include(info.content.json, 'not hostnames');
            assert.include(info.content.json, 'global Log Analytics workspaces filter follows the selected subscriptions');
            assert.include(info.content.json, 'none was found in the selected workspaces');
            assert.include(limits.content.json, '100 workspaces');
            assert.include(limits.content.json, '1,000 Resource Graph records');
        });

        it('excludes AWS, GCP, missing, and unrecognized providers from every detail query', () => {
            const summary = findItem('queryHybridArcScope').content.query;
            const start = summary.indexOf('| extend ReportedProvider');
            const end = summary.indexOf('\n| extend ArcStatus', start);
            assert.isAtLeast(start, 0);
            assert.isAbove(end, start);
            const classification = summary.slice(start, end);
            assert.include(classification, 'tostring(properties.cloudMetadata.provider)');
            assert.match(classification, /"Other reported provider",\s*"Unclassified"\)/);
            const valuesByClass = Object.fromEntries([...classification.matchAll(
                /ProviderKey in~ \(([\s\S]*?)\),\s*"(AWS|GCP|Other reported provider)"/g
            )].map(([, values, category]) => [
                category, [...values.matchAll(/"([^"]+)"/g)].map(([, value]) => value)
            ]));
            const classify = value => {
                const normalized = (value || '').replace(/^ +| +$/g, '').toLowerCase();
                return Object.entries(valuesByClass).find(([, values]) =>
                    values.includes(normalized))?.[0] || 'Unclassified';
            };
            for (const [provider, expected] of [
                [' AWS ', 'AWS'], ['Amazon Web Services (AWS)', 'AWS'],
                ['gcp', 'GCP'], [' Google Cloud Platform ', 'GCP'],
                ['Azure', 'Other reported provider'], ['OCI', 'Other reported provider'],
                ['On-premises', 'Other reported provider'],
                ['', 'Unclassified'], [null, 'Unclassified'], ['Unknown', 'Unclassified'],
                ['N/A', 'Unclassified'], ['Unrecognized provider', 'Unclassified'],
                ['AWS EC2', 'Unclassified']
            ]) {
                assert.equal(classify(provider), expected, String(provider));
            }
            assert.include(summary, 'OtherProviderServers = countif(ProviderClass == "Other reported provider")');
            assert.include(summary, 'UnclassifiedExcluded = countif(ProviderClass == "Unclassified")');
            for (const name of [...queryNames.slice(1), 'queryHybridArcSql']) {
                const query = findItem(name).content.query;
                assert.include(query, classification, name);
                assert.include(query, '| where ProviderClass == "Other reported provider"', name);
            }
        });

        it('retains missing and failed extension states without asserting protection', () => {
            const { query, noDataMessage } = findItem('queryHybridArcExtensions').content;
            assert.include(query, '| join kind=leftouter (');
            assert.include(query, 'tostring(split(tolower(id), "/extensions/")[0])');
            assert.include(query, 'ExtensionName = coalesce(ExtensionName, "No extension returned")');
            assert.include(query, 'coalesce(RawState, "Not reported")');
            assert.notInclude(query, '"Not installed"');
            assert.include(noDataMessage, 'Unclassified providers are excluded');
            const explanation = findItem('hybridArcInfo').content.json;
            assert.include(explanation, 'unrecognized');
            assert.include(explanation, 'may therefore be missing');
            assert.include(explanation, 'does not by itself prove');
        });

        it('limits plans, SQL instances, and recommendations to eligible Arc hosts', () => {
            const plans = findItem('queryHybridArcPlans').content.query;
            assert.include(plans, '| summarize ArcServers = count() by subscriptionId');
            assert.include(plans, 'name in~ ("CloudPosture", "VirtualMachines")');
            assert.include(plans, 'CSPMTier =~ "Free", "Disabled", "Not reported"');
            assert.include(plans, 'ServersTier =~ "Free", "Disabled", "Not reported"');
            const sql = findItem('queryHybridArcSql').content.query;
            assert.include(sql, '| join kind=inner (');
            assert.include(sql, 'tolower(tostring(properties.containerResourceId))');
            assert.include(sql, 'coalesce(RawProtection, "Not reported")');
            const recommendations = findItem('queryHybridArcRecommendations').content.query;
            assert.include(recommendations, '| join kind=inner (');
            assert.include(recommendations, 'type =~ "microsoft.security/assessments"');
            assert.include(recommendations, 'coalesce(RawStatus, "Not reported")');
            assert.include(findItem('queryHybridArcRecommendations').content.noDataMessage,
                'do not establish that servers are healthy');
        });

        it('colors reported successes, failures, and transitions while leaving unknowns gray', () => {
            const cases = [
                ['queryHybridArcPlans', 'CSPMStatus', [['Enabled', 'green'], ['Disabled', 'redBright']]],
                ['queryHybridArcPlans', 'ServersStatus', [['Enabled', 'green'], ['Disabled', 'redBright']]],
                ['queryHybridArcInventory', 'ConnectionStatus', [['Connected', 'green'], ['Disconnected', 'redBright']]],
                ['queryHybridArcExtensions', 'ProvisioningState', [
                    ['Succeeded', 'green'], ['Failed', 'redBright'], ['Updating', 'yellow']
                ]],
                ['queryHybridArcSql', 'ProtectionStatus', [['Protected', 'green'], ['Unprotected', 'redBright']]],
                ['queryHybridArcRecommendations', 'AssessmentStatus', [['Healthy', 'green'], ['Unhealthy', 'redBright']]]
            ];
            for (const [name, column, states] of cases) {
                const formatter = findItem(name).content.gridSettings.formatters.find(f => f.columnMatch === column);
                const rules = formatter.formatOptions.thresholdsGrid;
                for (const [state, expected] of states) {
                    assert.equal(rules.find(rule => rule.thresholdValue === state).representation, expected, `${name}: ${state}`);
                }
                assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray', name);
            }
        });

    });

    describe('Defender for APIs', () => {
        const apiItemNames = [
            'apiCoverageHeading', 'queryAzureApiSubscriptionCoverage', 'apiSelectedServiceParameters',
            'queryAzureApiServices', 'apiServiceSelectionHint',
            'apiLiveSources', 'apiLivePaginationNote', 'queryAzureApiInventory'
        ];
        const apiGate = { parameterName: 'planName', comparison: 'isEqualTo', value: 'APIs' };
        const readyGate = {
            parameterName: 'CoverageApiSingleReady', comparison: 'isEqualTo', value: '1'
        };

        it('validates the new API workbook steps against the workbook schema', () => {
            const schema = JSON.parse(fs.readFileSync(path.join('schema', 'workbook.json'), 'utf8'));
            const items = apiItemNames.map(name => findItem(name));
            const result = new Validator().validate({ version: workbook.version, items }, schema);
            assert.isEmpty(result.errors, result.errors.map(error => error.toString()).join('\n'));
        });

        it('shows the API explanation only when additional information is on', () => {
            const infoGate = { parameterName: 'info', comparison: 'isEqualTo', value: 'On' };
            const conditions = findItem('apiCoverageHeading').conditionalVisibilities;
            assert.deepEqual(conditions, [apiGate, infoGate]);
            for (const name of apiItemNames.filter(name => name !== 'apiCoverageHeading')) {
                assert.notDeepInclude(findItem(name).conditionalVisibilities, infoGate, name);
            }
        });

        it('omits the reported API onboarding assessments table', () => {
            assert.notExists(findItem('queryAzureApiAssessments'));
            assert.notInclude(findItem('infoText').content.json,
                'lists reported onboarding assessments across the selected scope');
            assert.include(findItem('apiCoverageHeading').content.json,
                'summarizes reported assessment availability by subscription and API Management service');
        });

        it('scopes API detail to the Azure APIs tab and gates live lookups on one resolved service', () => {
            const azure = findItem('Azure');
            assert.deepInclude(azure.conditionalVisibility, {
                parameterName: 'environment', comparison: 'isEqualTo', value: 'Azure'
            });
            for (const name of apiItemNames) {
                const item = findItem(name, azure.content.items);
                assert.exists(item, name);
                assert.deepInclude(item.conditionalVisibilities, apiGate, name);
            }
            for (const name of ['apiLiveSources', 'apiLivePaginationNote', 'queryAzureApiInventory']) {
                assert.deepInclude(findItem(name).conditionalVisibilities, readyGate, name);
            }
            assert.notExists(findItem('apiServiceSelection'));
            const { parameters } = findItem('apiSelectedServiceParameters').content;
            const ready = parameters.find(parameter => parameter.name === 'CoverageApiSingleReady');
            const services = findItem('queryAzureApiServices').content;
            assert.equal(services.exportParameterName, 'selectedApiRow');
            assert.equal(services.exportDefaultValue, '{"Kind":"Unselected"}');
            assert.notEqual(services.exportMultipleValues, true);
            assert.equal(ready.value, '0');
            const selectedApim = parameters.find(parameter => parameter.name === 'CoverageApiSelectedApim');
            const selectedSubscription = parameters.find(parameter => parameter.name === 'CoverageApiSubscription');
            assert.include(selectedApim.query, '| extend SelectedId = iff(IsSelected == 1, tostring(id),');
            assert.include(selectedApim.query, '| summarize arg_max(IsSelected, SelectedId)');
            assert.include(selectedApim.query, 'coalesce(SelectedId, "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/unselected/providers/Microsoft.ApiManagement/service/unselected")');
            assert.include(selectedSubscription.query, '| extend SelectedSubscription = iff(IsSelected == 1, tostring(subscriptionId),');
            assert.include(selectedSubscription.query, '| summarize arg_max(IsSelected, SelectedSubscription)');
            assert.include(selectedSubscription.query, 'coalesce(SelectedSubscription, "00000000-0000-0000-0000-000000000000")');
            assert.include(ready.query, '| summarize matchingServices = count()');
            assert.include(ready.query, 'iff(matchingServices == 1, "1", "0")');
            for (const parameter of parameters) {
                assert.match(parameter.query, /^resources\n/);
                assert.notMatch(parameter.query, /^\s*let\s/m);
                assert.include(parameter.query, '| extend selected = dynamic({selectedApiRow})');
                assert.include(parameter.query, 'id =~ tostring(selected.ServiceId) and subscriptionId =~ tostring(selected.subscriptionId)');
                if (parameter.name === 'CoverageApiSingleReady') {
                    assert.include(parameter.query, '| where id =~ tostring(selected.ServiceId)');
                } else {
                    assert.include(parameter.query, '| extend IsSelected = iff(');
                }
                assert.include(parameter.query, 'strcat("/subscriptions/", subscriptionId) in~ ({Subscriptions})');
                assert.deepEqual(parameter.crossComponentResources, ['{Subscriptions}']);
            }
        });

        it('counts API relative coverage only for explicitly reported subscription pricing', () => {
            const { query, gridSettings } = findItem('Azure percentage').content;
            assert.include(query,
                '| where id =~ strcat("/subscriptions/", subscriptionId, "/providers/Microsoft.Security/pricings/", name)');
            assert.include(query, 'ApiReported = countif(tostring(defenderPlans.api) in~ ("Standard", "Free"))');
            assert.include(query, 'ApiEnabled = countif(tostring(defenderPlans.api) =~ "Standard")');
            assert.include(query, 'API1 = iff(ApiReported > 0, 100.0 * ApiEnabled / todouble(ApiReported), real(null))');
            assert.exists(gridSettings.formatters.find(formatter => formatter.columnMatch === 'API1'));
            assert.deepInclude(gridSettings.labelSettings, { columnId: 'API1', label: 'APIs' });
        });

        it('separates subscription pricing from reported API onboarding assessments', () => {
            const { query, crossComponentResources, gridSettings } = findItem('queryAzureApiSubscriptionCoverage').content;
            assert.equal(findItem('queryAzureApiSubscriptionCoverage').content.title,
                'Defender for APIs subscription coverage');
            assert.deepEqual(crossComponentResources, ['{Subscriptions}']);
            assert.include(query, '/providers/Microsoft.Security/pricings/Api');
            assert.include(query, 'PricingTier =~ "Standard", "Enabled", PricingTier =~ "Free", "Disabled", "Not reported"');
            assert.include(query, 'name =~ "1c0ba94f-e732-43c7-bf3a-05e80f45d642"');
            assert.include(query, 'AssessmentRecords = countif(type =~ "microsoft.security/assessments")');
            assert.include(query, 'ReturnedAssessments = coalesce(AssessmentRecords, long(0))');
            for (const column of ['Eligible', 'Onboarded', 'NotOnboarded', 'NotApplicable']) {
                assert.notInclude(query, `${column} =`);
                assert.notInclude(gridSettings.labelSettings.map(label => label.columnId), column);
            }
            assert.include(gridSettings.labelSettings.map(label => label.columnId), 'Evidence');
            assert.include(query, 'No assessments returned - onboarding not reported');
        });

        it('keeps API service assessment summaries compact and displays zero when no assessments are returned', () => {
            const { query, gridSettings } = findItem('queryAzureApiServices').content;
            assert.equal(findItem('queryAzureApiServices').content.title,
                'Select an API Management service to view its API inventory and Defender collection details');
            assert.include(query, '| summarize ReportedAssessments = count() by ServiceId');
            assert.include(query, 'ReportedAssessments = coalesce(ReportedAssessments, long(0))');
            for (const column of ['Onboarded', 'NotOnboarded', 'NotApplicable']) {
                assert.notInclude(gridSettings.labelSettings.map(label => label.columnId), column);
                assert.notMatch(query, new RegExp(`\\b${column}\\s*=`));
            }
            assert.include(gridSettings.labelSettings.map(label => label.columnId), 'Evidence');
        });

        it('reads API and collection pages as complete JSON responses, including empty arrays', () => {
            const parameters = findItem('apiLiveSources').content.parameters;
            const expected = [
                ['CoverageApiInventory', '{CoverageApiSelectedApim}/apis', '2024-05-01'],
                ['CoverageApiCollections', '{CoverageApiSelectedApim}/providers/Microsoft.Security/apiCollections', '2023-11-15']
            ];
            assert.lengthOf(parameters, expected.length);
            for (const [name, path, version] of expected) {
                const parameter = parameters.find(entry => entry.name === name);
                assert.isTrue(parameter.isRequired, name);
                assert.equal(parameter.queryType, 12, name);
                const request = JSON.parse(parameter.query);
                assert.equal(request.method, 'GET', name);
                assert.equal(request.path, path, name);
                assert.deepInclude(request.urlParams, { key: 'api-version', value: version }, name);
            }
            assert.include(findItem('apiLivePaginationNote').content.json, 'first response page');
        });

        it('lists API details and never treats incomplete or ambiguous collection data as not onboarded', () => {
            const { query, gridSettings, crossComponentResources } = findItem('queryAzureApiInventory').content;
            assert.deepEqual(crossComponentResources, ['{Subscriptions}']);
            assert.include(query, 'subscriptionId =~ "{CoverageApiSubscription}"');
            assert.include(query, 'arg_max(CurrentRevision, Api)');
            assert.include(query, 'CollectionRecords = count() by ApiKey');
            assert.include(query, 'ApiItems = RawApis.value, CollectionItems = RawCollections.value');
            assert.include(query, 'gettype(RawCollections.value) == "array"');
            assert.include(query, 'array_length(CollectionItems) <= 2000');
            assert.include(query, 'isempty(tostring(RawCollections.nextLink))');
            assert.include(query, 'array_length(CollectionItems) == 0 or isnotempty(tostring(CollectionItems[0].name))');
            const incomplete = query.indexOf('isnull(CollectionRecords) and not(CollectionInventoryComplete), "Not reported"');
            const absent = query.indexOf('isnull(CollectionRecords), "Not onboarded"');
            assert.isAtLeast(incomplete, 0);
            assert.isAbove(absent, incomplete);
            assert.include(query, 'CollectionRecords > 1, "Not reported"');
            assert.deepEqual(gridSettings.labelSettings.slice(0, 4).map(label => label.columnId), [
                'ApiName', 'ApiIdentifier', 'Onboarding', 'ProvisioningState'
            ]);
            for (const field of [
                'ApiName', 'ApiIdentifier', 'ApiType', 'ApiPath', 'ApiVersion', 'ApiRevision',
                'Online', 'Onboarding', 'ProvisioningState', 'Endpoints', 'ExternalEndpoints',
                'UnauthenticatedEndpoints', 'SensitiveEndpoints', 'InactiveEndpoints',
                'SensitivityLabel', 'ApiResourceId'
            ]) {
                assert.exists(gridSettings.labelSettings.find(label => label.columnId === field), field);
            }
            assert.include(query, 'iff(CollectionRecords == 1, tolong(Collection.properties.numberOfApiEndpoints), long(null))');
        });

        it('colors API onboarding results while leaving unknown states gray', () => {
            for (const name of ['queryAzureApiInventory']) {
                const formatter = findItem(name).content.gridSettings.formatters.find(entry => entry.columnMatch === 'Onboarding');
                const rules = formatter.formatOptions.thresholdsGrid;
                assert.equal(rules.find(rule => rule.thresholdValue === 'Onboarded').representation, 'green');
                assert.equal(rules.find(rule => rule.thresholdValue === 'Not onboarded').representation, 'redBright');
                assert.equal(rules.find(rule => rule.operator === 'Default').representation, 'gray');
            }
        });
    });

    for (const [name, columns] of [
        ['queryAzureSqlVmRemediation', [
            ['DefenderSqlStatus', 'defender'], ['AMAStatus', 'ama']
        ]],
        ['queryAzureArcSqlExtensions', [
            ['SQLServerExtensionStatus', 'sqlServer'],
            ['DefenderSqlExtensionStatus', 'defender'],
            ['AMAExtensionStatus', 'ama']
        ]]
    ]) {
        it(`${name} distinguishes absent extensions from unreported provisioning states`, () => {
            const { query } = findItem(name).content;
            for (const [column, kind] of columns) {
                assert.include(query,
                    `${column} = iff(isempty(tostring(Inventory.${kind}.id)), "Not installed", coalesce(tostring(Inventory.${kind}.properties.provisioningState), "Not reported"))`);
            }
        });

        it(`${name} colors actual extension results without treating unknowns as success`, () => {
            const { gridSettings } = findItem(name).content;
            for (const [column] of columns) {
                const formatter = gridSettings.formatters.find(f => f.columnMatch === column);
                assert.exists(formatter, column);
                assert.equal(formatter.formatter, 18);
                assert.equal(formatter.formatOptions.thresholdsOptions, 'colors');
                const rules = formatter.formatOptions.thresholdsGrid;
                for (const [state, expectedColor] of [
                    ['Succeeded', 'green'], ['Failed', 'redBright'], ['Canceled', 'redBright'],
                    ['Creating', 'yellow'], ['Updating', 'yellow'], ['Deleting', 'yellow'],
                    ['Not installed', 'gray'], ['Not reported', 'gray'], ['Unexpected state', 'gray']
                ]) {
                    const rule = rules.find(r => r.operator === '==' && r.thresholdValue === state)
                        || rules.find(r => r.operator === 'Default');
                    assert.equal(rule.representation, expectedColor, `${column}: ${state}`);
                    assert.equal(rule.text, '{0}', 'Preserve the reported state instead of hiding it');
                }
            }
        });
    }

    it('does not prefix the Arc SQL host extension overview with a row count', () => {
        assert.equal(
            findItem('queryAzureArcSqlExtensions').content.title,
            'Arc-enabled SQL server hosts - extension overview'
        );
    });

    it('does not prefix the Arc SQL attention table with a row count', () => {
        assert.equal(
            findItem('queryAzureArcSqlRemediation').content.title,
            'Arc SQL instances needing attention'
        );
    });

    it('recognizes Windows and Linux Arc SQL extensions and retains resource IDs for missing-state detection', () => {
        const { query } = findItem('queryAzureArcSqlExtensions').content;
        assert.include(query, 'ExtensionType in~ ("windowsagent.sqlserver", "linuxagent.sqlserver")');
        assert.include(query, 'pack(Kind, pack("id", ResourceId, "name", name');
    });

    it('identifies Defender SQL and AMA by extension type as well as publisher', () => {
        const summary = findItem('queryAzureSqlMachinesSummary').content.query;
        assert.include(summary, 'tostring(properties.type) =~ "AdvancedThreatProtection.Windows"');
        assert.include(summary, 'tostring(properties.type) in~ ("AzureMonitorWindowsAgent", "AzureMonitorLinuxAgent")');
        for (const name of ['queryAzureSqlVmRemediation', 'queryAzureArcSqlExtensions']) {
            const { query } = findItem(name).content;
            assert.include(query, 'Publisher == "microsoft.azure.azuredefenderforsql" and ExtensionType == "advancedthreatprotection.windows"');
            assert.include(query, 'Publisher == "microsoft.azure.monitor" and ExtensionType in~ ("azuremonitorwindowsagent", "azuremonitorlinuxagent")');
        }
    });

    it('directs users to review canceled Arc extension deployments', () => {
        const arc = findItem('queryAzureArcSqlExtensions').content.query;
        for (const field of ['SQLServerExtensionStatus', 'DefenderSqlExtensionStatus', 'AMAExtensionStatus']) {
            assert.include(arc, `${field} in~ ("Failed", "Canceled")`);
        }
    });

    it('renders SQL and Arc resource IDs as resource links, not subscription links', () => {
        for (const [name, columns] of [
            ['queryAzureSqlVmRemediation', ['SQLVMResourceId', 'HostResourceId']],
            ['queryAzureArcSqlExtensions', ['HostResourceId']],
            ['queryAzureArcSqlRemediation', ['SQLInstanceResourceId', 'HostResourceId']]
        ]) {
            const { formatters } = findItem(name).content.gridSettings;
            for (const column of columns) {
                const formatter = formatters.find(f => f.columnMatch === column);
                assert.equal(formatter.formatter, 13, `${name}: ${column}`);
                assert.equal(formatter.formatOptions.linkTarget, 'Resource');
            }
        }
    });

    it('shows subscription extension successes and associations against the SQL VM host count', () => {
        const { query } = findItem('queryAzureSqlMachinesSummary').content;
        for (const column of ['DefenderSqlExtensionSucceeded', 'AMAExtensionSucceeded', 'SQLDCRA']) {
            assert.include(query, `${column} = strcat(${column}, "/", SQLVMHosts)`);
        }
    });

    describe('deprecated Azure plans', () => {
        const plans = [
            ['dns', 'DNS'],
            ['kubernetesservice', 'KubernetesService'],
            ['containerregistry', 'ContainerRegistry']
        ];
        const parameter = findItem('deprecatedAzureColumns').content.parameters[0];

        it('calculates visibility from subscription-level pricing in the selected scope', () => {
            assert.isTrue(parameter.isHiddenWhenLocked);
            assert.equal(parameter.queryType, 1);
            assert.deepEqual(parameter.crossComponentResources, ['{Subscriptions}']);
            assert.include(parameter.query, 'resourcecontainers\n| where type =~ "microsoft.resources/subscriptions"');
            assert.include(parameter.query, '| join kind=leftouter (');
            assert.include(parameter.query, '/providers/Microsoft.Security/pricings/');
            assert.include(parameter.query, 'by subscriptionId');
            assert.equal(parameter.value, '__DeprecatedSentinel');
        });

        it('hides each plan only when all selected subscriptions explicitly report it as off', () => {
            const counts = [...parameter.query.matchAll(
                /(\w+) = countif\(tostring\(planTiers\.(\w+)\) =~ "Free"\)/g
            )];
            const rules = [...parameter.query.matchAll(
                /iff\(totalSubscriptions > 0 and (\w+) == totalSubscriptions, ", (\w+)", ""\)/g
            )];
            assert.lengthOf(counts, 3);
            assert.lengthOf(rules, 3);

            const hiddenFor = subscriptions => {
                const offCounts = Object.fromEntries(counts.map(([, count, property]) => [
                    count,
                    subscriptions.filter(subscription =>
                        (subscription[property] || '').toLowerCase() === 'free').length
                ]));
                return rules.filter(([, count]) =>
                    subscriptions.length > 0 && offCounts[count] === subscriptions.length
                ).map(([, , column]) => column);
            };
            const off = { dns: 'Free', kubernetesservice: 'FREE', containerregistry: 'free' };
            assert.deepEqual(hiddenFor([off, off]), plans.map(([, column]) => column));
            assert.deepEqual(hiddenFor([
                off,
                { dns: 'Standard', kubernetesservice: '', containerregistry: 'Free' }
            ]), ['ContainerRegistry']);
            assert.deepEqual(hiddenFor([{
                dns: 'Standard', kubernetesservice: 'Standard', containerregistry: 'Unknown'
            }]), []);
            assert.deepEqual(hiddenFor([]), []);
            assert.deepEqual(hiddenFor([off]), plans.map(([, column]) => column));
            for (const [property, visibleColumn] of plans) {
                for (const tier of ['Standard', '', null, 'Unknown']) {
                    assert.deepEqual(
                        hiddenFor([off, { ...off, [property]: tier }]),
                        plans.filter(([, column]) => column !== visibleColumn).map(([, column]) => column)
                    );
                }
            }
        });

        it('applies the same dynamic column list to both coverage grids', () => {
            for (const name of ['Azure percentage', 'queryAzure']) {
                const { query, queryType, crossComponentResources, gridSettings } = findItem(name).content;
                assert.equal(queryType, 1, name);
                assert.deepEqual(crossComponentResources, ['{Subscriptions}']);
                assert.include(query, '| extend __DeprecatedSentinel = 1\n| project-away {DeprecatedAzureColumnsToHide}');
                assert.include(query,
                    '| where id =~ strcat("/subscriptions/", subscriptionId, "/providers/Microsoft.Security/pricings/", name)');
                for (const [, column] of plans) {
                    assert.exists(gridSettings.formatters.find(f => f.columnMatch === column), `${name}: ${column}`);
                }
            }
        });

        it('labels DNS without the deprecated qualifier in both Azure coverage grids', () => {
            for (const name of ['Azure percentage', 'queryAzure']) {
                const dns = findItem(name).content.gridSettings.labelSettings.find(
                    setting => setting.columnId === 'DNS'
                );
                assert.deepEqual(dns, { columnId: 'DNS', label: 'DNS' }, name);
            }
        });

        it('does not present missing or unrecognized plan states as off', () => {
            const { query, gridSettings } = findItem('queryAzure').content;
            for (const [property, column] of plans) {
                assert.include(query, `${column} = case(tostring(defenderPlans.${property})`);
                const rules = gridSettings.formatters.find(f => f.columnMatch === column).formatOptions.thresholdsGrid;
                assert.equal(rules.find(r => r.thresholdValue === 'Standard').text, 'on');
                assert.equal(rules.find(r => r.thresholdValue === 'Free').text, 'off');
                assert.equal(rules.find(r => r.operator === 'Default').text, 'Not reported');
            }
        });
    });
});

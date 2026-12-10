const assert = require('assert');
const fs = require('fs');
const path = require('path');

function loadSecureScore() {
    const file = path.join(__dirname, '..', 'Workbooks', 'Azure Security Center',
        'Defender for Cloud Estate', 'DefenderForCloudEstate.workbook');
    const workbook = JSON.parse(fs.readFileSync(file, 'utf8'));
    const flatten = items => items.flatMap(item => [item, ...flatten(item.content?.items || [])]);
    const workspace = flatten(workbook.items).find(item => item.name === 'estate_score_workspace');
    const items = new Map(flatten(workspace.content.items).map(item => [item.name, item.content]));
    return { workbook, items };
}

function loadWorkbookItems() {
    const file = path.join(__dirname, '..', 'Workbooks', 'Azure Security Center',
        'Defender for Cloud Estate', 'DefenderForCloudEstate.workbook');
    const workbook = JSON.parse(fs.readFileSync(file, 'utf8'));
    const flatten = items => items.flatMap(item => [item, ...flatten(item.content?.items || [])]);
    return new Map(flatten(workbook.items).map(item => [item.name, item]));
}

describe('Defender estate overview', function () {
    it('shares compliance reporting and connector inventory across both technical profiles', function () {
        const items = loadWorkbookItems();
        for (const [name, parameter] of [
            ['estate_governance_sections', 'EstateCoverageView'],
            ['estate_manager_assurance_sections', 'EstateManagerCoverageView']
        ]) {
            const links = items.get(name).content.links;
            assert.deepStrictEqual(links.filter(link => link.subTarget === 'compliance')
                .map(link => [link.linkLabel, link.cellValue]), [['Compliance & reporting', parameter]]);
            assert.ok(links.some(link => link.subTarget === 'connectors' && link.cellValue === parameter));
            assert.ok(!links.some(link => link.subTarget === 'coverage'));
        }
        assert.strictEqual(items.get('estate_connector_inventory').conditionalVisibility.value, 'connectors');
        assert.ok(!items.has('estate_manager_standards'));
    });

    it('shows subscription-wide reporting gaps before the standard-specific coverage', function () {
        const items = loadWorkbookItems();
        const [reporting, standard] = items.get('RegulatoryComplianceOverview').content.items;
        const { query, visualization, crossComponentResources, noDataMessage } = reporting.content;
        assert.strictEqual(visualization, 'tiles');
        assert.deepStrictEqual(crossComponentResources, ['{subscriptions}']);
        assert.match(query, /resourcecontainers[\s\S]*join kind=leftouter[\s\S]*Subscriptions = count\(\)/);
        assert.match(query, /where Subscriptions > 0/);
        for (const count of ['WithScore', 'WithRecommendations', 'WithStandards']) {
            assert.ok(query.includes(`strcat(${count}, "/", Subscriptions)`));
            assert.ok(query.includes(`Subscriptions - ${count}`));
        }
        assert.match(noDataMessage, /No visible subscriptions/);
        assert.doesNotMatch(query, /EstateComplianceStandard/);
        assert.match(standard.content.query, /EstateComplianceStandard/);
    });

    it('keeps compliance detail scope options readable without dropping their subscription and standard names', function () {
        const items = loadWorkbookItems();
        const scope = items.get('estate_compliance').content.items
            .flatMap(item => item.content?.parameters || [])
            .find(parameter => parameter.name === 'EstateComplianceDetailScope');
        assert.ok(scope);
        assert.match(scope.query, /coalesce\(SubscriptionName, subscriptionId\), ' - ', name/);
        assert.doesNotMatch(scope.query, /name, ' \(', subscriptionId/);
        assert.match(scope.query, /pack\('subscriptionId', subscriptionId, 'name', name\)/);
    });

    it('opens provider plan coverage by provider and workload without manual coverage switches', function () {
        const items = loadWorkbookItems();
        const coverage = items.get('estate_coverage');
        assert.strictEqual(coverage.conditionalVisibility.value, 'plans');
        assert.notStrictEqual(coverage.content.loadType, 'explicit');
        const providers = coverage.content.items.find(item => item.name === 'menu').content.links;
        assert.deepStrictEqual(providers.map(link => link.subTarget),
            ['Azure', 'AWS', 'GCP', 'GitHub', 'AzureDevOps', 'GitLab', 'DockerHub', 'JFrog']);
        for (const { subTarget } of providers) {
            assert.strictEqual(coverage.content.items.find(item => item.name === subTarget)
                .conditionalVisibility.value, subTarget);
        }
        const azurePlans = coverage.content.items.find(item => item.name === 'planNames').content.links;
        assert.ok(azurePlans.some(link => link.subTarget === 'HybridArc'));
        assert.ok(azurePlans.some(link => link.subTarget === 'APIs'));
        assert.doesNotMatch(JSON.stringify(coverage), /"(?:relativeCoverage|absoluteCoverage|detailedCoverage)"/);
    });

    it('uses the estate scopes for coverage and gates live evidence on its required selection', function () {
        const coverage = loadWorkbookItems().get('estate_coverage');
        const flatten = items => items.flatMap(item => [item, ...flatten(item.content?.items || [])]);
        const panels = new Map(flatten(coverage.content.items).map(item => [item.name, item]));
        assert.doesNotMatch(JSON.stringify(coverage), /\{(?:Subscriptions|LogAnalyticsWorkspaces)\}/);
        for (const name of ['Azure percentage', 'queryAzure', 'queryGitLab', 'queryAzureApiServices']) {
            assert.deepStrictEqual(panels.get(name).content.crossComponentResources, ['{subscriptions}']);
        }
        for (const name of ['queryHybridArcHeartbeat', 'queryAwsServerArcHeartbeat', 'queryGcpServerArcHeartbeat']) {
            const heartbeat = panels.get(name);
            assert.deepStrictEqual(heartbeat.content.crossComponentResources, ['{EstateLogAnalyticsWorkspaces}']);
            assert.ok(heartbeat.conditionalVisibilities.some(condition =>
                condition.parameterName === 'EstateIncidentScopeReady' && condition.value === 'yes'));
            assert.match(heartbeat.content.query, /subscriptionId in~ \(\{subscriptions\}\)/);
        }
        assert.ok(panels.get('apiLiveSources').conditionalVisibilities.some(condition =>
            condition.parameterName === 'CoverageApiSingleReady' && condition.value === '1'));
    });

    it('drills from a selected subscription to its classic score controls and mapped resources', function () {
        const file = path.join(__dirname, '..', 'Workbooks', 'Azure Security Center',
            'Defender for Cloud Estate', 'DefenderForCloudEstate.workbook');
        const workbook = JSON.parse(fs.readFileSync(file, 'utf8'));
        const items = new Map();
        function visit(list) {
            for (const item of list) {
                items.set(item.name, item);
                visit(item.content?.items || []);
            }
        }
        visit(workbook.items);
        const tabs = items.get('estate_company_comparison_detail_links').content.links;
        assert.ok(tabs.some(link => link.subTarget === 'secure_score'));
        const group = items.get('estate_company_comparison_secure_score');
        assert.strictEqual(group.conditionalVisibility.value, 'secure_score');
        const summary = items.get('estate_company_comparison_score_summary').content;
        assert.match(summary.query, /subscriptionId =~ "\{EstateReviewSubscription:escape\}"/);
        assert.match(summary.query, /securescores\/ascscore/);
        assert.strictEqual(summary.visualization, 'barchart');
        assert.deepStrictEqual(summary.chartSettings.ySettings, { min: 0, max: 100 });
        assert.match(summary.query, /MaxPoints > 0.*Ratio between \(0\.0 \.\. 1\.0\)/);
        assert.match(summary.query, /pack\("Label", "Current \(reported\)", "Ratio", Ratio\)/);
        assert.match(summary.query, /pack\("Label", "What-if \(25% of gap closed\)", "Ratio", Ratio \+ \(1\.0 - Ratio\) \* 0\.25\)/);
        assert.match(summary.noDataMessage, /not a zero or healthy score/);
        const priorities = items.get('estate_company_comparison_score_priorities').content;
        assert.strictEqual(priorities.visualization, 'barchart');
        assert.match(priorities.query, /subscriptionId =~ "\{EstateReviewSubscription:escape\}"/);
        assert.match(priorities.query, /MaxPoints > 0.*CurrentPoints <= MaxPoints/);
        assert.match(priorities.query, /PointGap = MaxPoints - CurrentPoints\n\| where PointGap > 0\n\| order by PointGap desc, Control asc, id asc\n\| take 5/);
        const controls = items.get('estate_company_comparison_score_controls').content;
        assert.match(controls.query, /subscriptionId =~ "\{EstateReviewSubscription:escape\}"/);
        assert.match(controls.query, /securescores\/ascscore\/securescorecontrols/);
        assert.ok(controls.exportedParameters.some(p => p.fieldName === 'ControlRecordId' &&
            p.parameterName === 'EstateComparisonScoreControl'));
        const recommendations = items.get('estate_company_comparison_score_recommendations').content;
        assert.match(recommendations.query, /id =~ "\{EstateComparisonScoreControl:escape\}"/);
        assert.match(recommendations.query, /subscriptionId =~ "\{EstateReviewSubscription:escape\}"/);
        assert.match(recommendations.query, /assessmentDefinitions limit 400/);
        assert.match(recommendations.query, /join kind=inner/);
        assert.match(recommendations.query, /properties\.links\.azurePortal/);
        assert.match(recommendations.query, /\| project Recommendation, Severity, RecommendationLink\n/);
        assert.doesNotMatch(recommendations.query, /ReportedResourceId|ResourceId =|\| project .*AssessmentId$/);
        assert.match(recommendations.noDataMessage, /does not prove no recommendations/);
        assert.ok(recommendations.gridSettings.formatters.every(f =>
            !['Resource', 'ResourceId'].includes(f.columnMatch)));
        const guide = items.get('estate_company_comparison_score_priority_guide').content.json;
        assert.match(guide, /Workbook selection does not carry/);
        assert.match(guide, /not interchangeable/);
        assert.match(items.get('estate_company_comparison_details_scope').content.json, /Critical alerts \(\{EstateComparisonRow:\$\.CriticalAlerts\}\)/);
        assert.match(items.get('estate_company_comparison_details_scope').content.json, /Unhealthy recommendations \(\{EstateComparisonRow:\$\.UnhealthyAssessments\}\)/);
        for (const name of ['estate_reset_all_local_filters', 'estate_reset_all_local_filters_alternate',
            'estate_reset_workbook', 'estate_reset_workbook_alternate']) {
            const reset = items.get(name).content;
            const [row] = JSON.parse(JSON.parse(reset.query).content);
            assert.strictEqual(row.EstateComparisonScoreControl, '');
            assert.ok(reset.exportedParameters.some(p => p.parameterName === 'EstateComparisonScoreControl'));
        }
    });

    it('uses the global subscription scope for Secure Score without a second picker', function () {
        const { workbook, items } = loadSecureScore();

        assert.doesNotMatch(JSON.stringify(workbook), /EstateScoreSubscription/);
        for (const name of ['estate_score_coverage', 'estate_score_subscription_table', 'estate_score_control_count',
            'estate_score_control_table', 'estate_score_assessment_count', 'estate_score_assessments']) {
            assert.deepStrictEqual(items.get(name).crossComponentResources, ['{subscriptions}'], name);
        }
        const control = items.get('estate_score_control_filters').parameters.find(p => p.name === 'EstateScoreControl');
        assert.deepStrictEqual(control.crossComponentResources, ['{subscriptions}']);
        for (const name of ['estate_score_daily_history', 'estate_score_movement',
            'estate_score_control_history_count', 'estate_score_control_history']) {
            const content = items.get(name);
            assert.deepStrictEqual(content.crossComponentResources, ['{EstateScoreWorkspace}'], name);
            assert.match(content.query, /\| where SubscriptionId in~ \(\{subscriptions\}\)/, name);
        }
    });

    it('shows coverage, score gaps, and observed weight separately while retaining subscription details', function () {
        const { items } = loadSecureScore();
        const summary = items.get('estate_score_coverage');
        assert.strictEqual(summary.visualization, 'tiles');
        assert.strictEqual(summary.size, 3);
        assert.strictEqual(items.get('estate_score_subscription_table').visualization, 'table');
        assert.match(summary.query, /"Score reporting coverage \(%\)", "Value", ReportingCoveragePercent/);
        assert.match(summary.query, /"Subscriptions without a valid score", "Value", SelectedSubscriptions - ReportedScores/);
        assert.match(summary.query, /"Observed weighted score \(%\)", "Value", ObservedWeightedPercent/);
        assert.match(summary.query, /\| where SelectedSubscriptions > 0/);
        assert.match(summary.query, /iff\(UsableWeight > 0, round\(WeightedNumerator \/ UsableWeight, 2\), real\(null\)\)/);
        assert.match(summary.query, /mv-expand Tile = Tiles limit 3/);
    });

    it('visualizes control-match counts in separate tiles above the detailed table', function () {
        const { items } = loadSecureScore();
        const summary = items.get('estate_score_control_count');
        const query = summary.query;
        assert.strictEqual(summary.visualization, 'tiles');
        assert.strictEqual(summary.size, 3);
        assert.strictEqual(summary.tileSettings.titleContent.columnMatch, 'Metric');
        assert.strictEqual(summary.tileSettings.leftContent.columnMatch, 'Value');
        assert.strictEqual(summary.tileSettings.secondaryContent.columnMatch, 'Detail');
        assert.strictEqual(summary.tileSettings.bottomContent.columnMatch, 'Note');
        assert.strictEqual(summary.gridSettings, undefined);
        assert.match(query, /"Matching subscription-controls", "Value", MatchingSubscriptionControls/);
        assert.match(query, /"Reported scores", "Value", ReportedScores/);
        assert.match(query, /"No applicable maximum", "Value", ZeroMaximum/);
        assert.match(query, /"Invalid \/ missing score values", "Value", InvalidValues/);
        assert.match(query, /"Definitions unavailable \/ empty", "Value", MissingOrEmptyMappings/);
        assert.match(query, /"Can overlap the score states above"/);
        assert.match(query, /\| where MatchingSubscriptionControls > 0/);
        assert.match(query, /mv-expand Tile = Tiles limit 5/);
        assert.strictEqual(items.get('estate_score_control_table').visualization, 'table');
        assert.match(items.get('estate_score_control_table').query, /\| take 1000/);
    });

    it('shows control and subscription names while keeping the scoped evidence picker', function () {
        const { items } = loadSecureScore();
        const controls = items.get('estate_score_control_table');
        assert.match(controls.query, /join kind=leftouter \(\n    resourcecontainers/);
        assert.match(controls.query, /Subscription = coalesce\(SubscriptionName, SubscriptionId\), SubscriptionId/);
        assert.doesNotMatch(controls.query.split('\n').at(-1), /\bDataState\b/);
        assert.doesNotMatch(controls.query.split('\n').at(-1), /\bMappingState\b/);
        assert.ok(!controls.gridSettings.labelSettings.some(f => f.columnId === 'DataState'));
        assert.ok(!controls.gridSettings.labelSettings.some(f => f.columnId === 'MappingState'));
        assert.ok(controls.gridSettings.formatters.some(f => f.columnMatch === 'SubscriptionId' && f.formatter === 5));
        assert.ok(controls.gridSettings.formatters.some(f => f.columnMatch === 'ControlId' && f.formatter === 5));
        assert.ok(!controls.gridSettings.labelSettings.some(f => f.columnId === 'ControlId'));
        const picker = items.get('estate_score_control_filters').parameters.find(p => p.name === 'EstateScoreControl');
        assert.match(picker.query, /summarize label = any\(Control\) by value = ControlId/);
        assert.match(items.get('estate_score_assessments').query, /ControlId =~ "\{EstateScoreControl:escape\}"/);
        assert.match(items.get('estate_score_control_guide_contract').json, /Switch to classic view/);
    });

    it('previews both mapped evidence tables without querying or showing counts before a control is selected', function () {
        const items = loadWorkbookItems();
        const empty = items.get('estate_score_control_evidence_empty');
        const evidence = items.get('estate_score_control_evidence');
        assert.deepStrictEqual(empty.conditionalVisibility, {
            parameterName: 'EstateScoreControl', comparison: 'isEqualTo', value: ''
        });
        assert.deepStrictEqual(evidence.conditionalVisibility, {
            parameterName: 'EstateScoreControl', comparison: 'isNotEqualTo', value: ''
        });
        assert.ok(empty.content.items.every(item => item.type === 1));
        const intro = items.get('estate_score_control_evidence_empty_intro');
        assert.strictEqual(intro.conditionalVisibility, undefined);
        assert.match(intro.content.json, /No control selected\. Use \*\*Control for recommendation evidence\*\*/);
        const tip = items.get('estate_score_control_evidence_empty_tip');
        assert.strictEqual(tip.conditionalVisibility.parameterName, 'ShowAdditionalInformation');
        assert.match(tip.content.json, /ninja-cat-field-tip\.png.*nonzero \*\*Reported definition IDs\*\*/);
        const tables = items.get('estate_score_control_evidence_empty_tables').content.json.split('\n\n');
        for (const [index, name] of ['estate_score_assessment_count', 'estate_score_assessments'].entries()) {
            const table = items.get(name);
            assert.ok(evidence.content.items.includes(table));
            assert.match(table.content.query, /ControlId =~ "\{EstateScoreControl:escape\}"/);
            assert.strictEqual(tables[index * 2], `##### ${table.content.title}`);
            assert.match(tables[index * 2 + 1], /^\|[^\n]+\|\n\|(?: --- \|)+$/);
        }
    });

    it('shows subscription names and a compact entity preview without changing alert pagination', function () {
        const alerts = loadWorkbookItems().get('estate_alert_inventory').content;
        assert.match(alerts.query, /join kind=leftouter \(\n    resourcecontainers/);
        assert.match(alerts.query, /Subscription = coalesce\(SubscriptionName, subscriptionId\)/);
        assert.match(alerts.query, /"Subscription", Subscription/);
        assert.match(alerts.query, /Subscription = tostring\(PageRow\.Subscription\)/);
        assert.ok(alerts.gridSettings.labelSettings.some(c =>
            c.columnId === 'Subscription' && c.label === 'Subscription'));
        assert.match(alerts.query, /isnull\(EntityCount\) or EntityCount == 0, "Not reported"/);
        assert.match(alerts.query, /EntityCount > 1, strcat\(Preview, " \(\+"/);
        assert.match(alerts.query, /EntitySummary = tostring\(PageRow\.EntitySummary\), AlertEvidence$/);
        assert.doesNotMatch(alerts.query, /"ReportedEntities",/);
        assert.strictEqual((alerts.query.match(/\| mv-expand\b/g) || []).length, 1);
        assert.match(alerts.query, /\| order by GeneratedUtc desc, AlertId asc\n\| take 250/);
        assert.match(alerts.query, /RowIndex >= \(toint\("\{EstateAlertPage:escape\}"\) - 1\) \* 25 and RowIndex < toint\("\{EstateAlertPage:escape\}"\) \* 25/);
        assert.strictEqual(alerts.gridSettings.rowLimit, 25);
        assert.strictEqual(alerts.exportFieldName, 'AlertId');
        assert.strictEqual(alerts.exportParameterName, 'EstateSelectedAlert');
        assert.ok(alerts.gridSettings.formatters.some(f => f.columnMatch === 'AlertUrl' &&
            f.formatOptions.linkTarget === 'Url'));
        assert.ok(alerts.gridSettings.formatters.some(f => f.columnMatch === 'AlertEvidence' &&
            f.formatOptions.linkTarget === 'CellDetails' && f.formatOptions.linkIsContextBlade));
        assert.ok(alerts.query.indexOf('RowIndex < toint') < alerts.query.indexOf('AlertEvidence = pack('));
        for (const field of ['Description', 'Remediation steps', 'Reported entities', 'Reported resource identifiers']) {
            assert.ok(alerts.query.includes(`"${field}"`), field);
        }
    });

    it('opens parsed and original entity evidence only for the selected alert in scope', function () {
        const items = loadWorkbookItems();
        const entities = items.get('estate_alert_entities');
        const resources = items.get('estate_alert_resources');
        const links = items.get('estate_alert_selected_links');
        const { query, gridSettings } = entities.content;
        const filterStart = '\n| where "{EstateAlertScope:escape}"';
        const filterEnd = '\n| where id =~ "{EstateSelectedAlert:escape}" and isnotempty("{EstateSelectedAlert:escape}")';
        const alertFilters = q => q.split(filterStart)[1].split(filterEnd)[0];
        assert.deepStrictEqual(entities.conditionalVisibility, resources.conditionalVisibility);
        assert.deepStrictEqual(entities.conditionalVisibility, links.conditionalVisibility);
        assert.strictEqual(links.content.loadType, 'explicit');
        assert.deepStrictEqual(entities.content.crossComponentResources, ['{subscriptions}']);
        assert.strictEqual(alertFilters(query), alertFilters(resources.content.query));
        assert.ok(query.includes(filterEnd));
        assert.ok(query.indexOf(filterEnd) < query.indexOf('| mv-expand'));
        assert.match(query, /parse_json\(coalesce\(tostring\(properties\.Entities\), tostring\(properties\.entities\)\)\)/);
        assert.match(query, /iff\(isnotnull\(array_length\(EntityPayload\)\), EntityPayload, pack_array\(EntityPayload\)\)/);
        assert.match(query, /tostring\(Entity\.ResourceName\), tostring\(Entity\.resourceName\)/);
        assert.match(query, /"Unrecognized entry"[\s\S]*"RBAC scope metadata"[\s\S]*"No name reported"/);
        assert.match(query, /\| mv-expand with_itemindex=EntityIndex ReportedEntry = EntityList limit 250/);
        assert.match(query, /\| order by EntityIndex asc\n\| project Entry = EntityIndex \+ 1, EntryLabel, EntityType, ReportedEntry$/);
        assert.strictEqual(gridSettings.rowLimit, 250);
        assert.ok(gridSettings.formatters.some(f => f.columnMatch === 'ReportedEntry' &&
            f.formatOptions.linkTarget === 'CellDetails'));
        assert.ok(!items.has('estate_alert_details'));
        assert.match(resources.content.query, /ResourceId startswith "\/subscriptions\/"/);
    });

    it('drills into explicitly reported ATT&CK mappings without implying detection coverage', function () {
        const items = loadWorkbookItems();
        const techniques = items.get('findings_ransomware_technique_health').content;
        assert.strictEqual(techniques.exportParameterName, 'EstateSelectedTechnique');
        assert.strictEqual(techniques.exportFieldName, 'Technique');
        assert.strictEqual(techniques.gridSettings.filter, true);
        const assessments = items.get('estate_technique_assessments');
        const alerts = items.get('estate_technique_alerts');
        for (const item of [assessments, alerts]) {
            assert.deepStrictEqual(item.content.crossComponentResources, ['{subscriptions}']);
            assert.strictEqual(item.conditionalVisibility.parameterName, 'EstateSelectedTechnique');
            assert.match(item.content.query, /\| take 250/);
        }
        assert.match(assessments.content.query, /properties\.metadata\.techniques/);
        assert.match(assessments.content.query, /tostring\(Mapping\)\) =~ "\{EstateSelectedTechnique:escape\}"/);
        assert.match(alerts.content.query, /properties\.Techniques/);
        assert.match(alerts.content.query, /properties\.SubTechniques/);
        assert.match(alerts.content.query, /tostring\(Mapping\) =~ "\{EstateSelectedTechnique:escape\}"/);
        assert.match(items.get('estate_technique_guide').content.json, /no mapped alerts does not mean no detection coverage/);
    });

    it('drills into recommendation and resource groups without conflating records with asset counts', function () {
        const items = loadWorkbookItems();
        const groups = items.get('estate_company_recurring_priorities').content;
        assert.strictEqual(groups.exportParameterName, 'EstateSelectedPriorityGroup');
        assert.strictEqual(groups.exportFieldName, 'AssessmentKey');
        assert.match(groups.query, /make_set_if\(tolower\(ReportedResourceId\), ReportedResourceId startswith "\/subscriptions\/", 1000\)/);
        assert.match(groups.query, /TotalUnhealthyRecords = count\(\)/);
        const details = items.get('estate_priority_group_details');
        assert.match(details.content.query, /name =~ "\{EstateSelectedPriorityGroup:escape\}"/);
        assert.match(details.content.query, /properties\.links\.azurePortal/);
        const assets = items.get('estate_priority_assets').content;
        const assetDetails = items.get('estate_priority_asset_details');
        assert.strictEqual(assets.exportParameterName, 'EstateSelectedPriorityAsset');
        assert.match(assets.query, /ResourceId startswith "\/subscriptions\/"/);
        assert.match(assetDetails.content.query, /=~ "\{EstateSelectedPriorityAsset:escape\}"/);
        for (const item of [details, assetDetails]) {
            assert.match(item.content.query, /EstateActiveReviewSubscription:escape/);
            assert.match(item.content.query, /properties\.status\.code\) =~ "Unhealthy"/);
            assert.ok(item.content.gridSettings.formatters.some(f =>
                f.columnMatch === 'RecommendationUrl' && f.formatOptions.linkTarget === 'Url'));
        }
    });

    it('keeps vulnerability, path and DevOps snapshots bounded and reports unsupported coverage', function () {
        const items = loadWorkbookItems();
        const snapshot = items.get('estate_company_vulnerability_snapshot').content;
        assert.strictEqual(snapshot.visualization, 'tiles');
        assert.strictEqual(snapshot.size, 3);
        assert.match(snapshot.query, /mv-expand Cve = Cves limit 50/);
        assert.match(snapshot.query, /summarize Critical = max\(Critical\), High = max\(High\), Exploit = max\(Exploit\) by AssessmentId = id/);
        assert.match(snapshot.query, /\| where ReportingRecords > 0/);
        assert.match(items.get('estate_company_vulnerability_snapshot_guide').content.json, /not proof of exploitation/);
        const paths = items.get('estate_company_path_names').content;
        assert.match(paths.query, /\| order by TotalRecords desc, PathName asc/);
        const rollup = items.get('estate_devops_repository_rollup').content;
        assert.match(rollup.query, /by subscriptionId, Platform, Connector, Organization, Project/);
        assert.match(rollup.query, /OtherOrUnknown/);
        assert.match(items.get('estate_devops_rollup_guide').content.json, /not inferred from names/);
        for (const reset of ['estate_reset_all_local_filters', 'estate_reset_all_local_filters_alternate',
            'estate_reset_workbook', 'estate_reset_workbook_alternate']) {
            const content = items.get(reset).content;
            const [row] = JSON.parse(JSON.parse(content.query).content);
            for (const key of ['EstateSelectedTechnique', 'EstateSelectedPriorityGroup', 'EstateSelectedPriorityAsset']) {
                assert.strictEqual(row[key], '');
                assert.ok(content.exportedParameters.some(p => p.parameterName === key));
            }
        }
    });

    it('makes the seven workload crosswalk available in the workbook guide', function () {
        const file = path.join(__dirname, '..', 'Workbooks', 'Azure Security Center',
            'Defender for Cloud Estate', 'DefenderForCloudEstate.workbook');
        const workbook = JSON.parse(fs.readFileSync(file, 'utf8'));
        const items = [];
        function visit(list) {
            for (const item of list) {
                items.push(item);
                visit(item.content?.items || []);
            }
        }
        visit(workbook.items);
        const guides = items.filter(item => item.name === 'estate_company_cloud_workload_guide');
        assert.strictEqual(guides.length, 1);
        assert.strictEqual(guides[0].type, 1);
        assert.strictEqual(guides[0].conditionalVisibility.parameterName, 'ShowAdditionalInformation');
        for (const workload of ['Compute', 'Data', 'Containers', 'AI', 'API', 'DevOps', 'CIEM']) {
            assert.ok(guides[0].content.json.includes(`| ${workload} |`));
        }
        assert.match(guides[0].content.json, /not the portal's workload counts/);
    });

    it('shows scoped attack-path records without classifying missing risk as low', function () {
        const file = path.join(__dirname, '..', 'Workbooks', 'Azure Security Center',
            'Defender for Cloud Estate', 'DefenderForCloudEstate.workbook');
        const workbook = JSON.parse(fs.readFileSync(file, 'utf8'));
        const items = [];
        function visit(list) {
            for (const item of list) {
                items.push(item);
                visit(item.content?.items || []);
            }
        }
        visit(workbook.items);
        const charts = items.filter(item => item.name === 'estate_company_path_risk');
        assert.strictEqual(charts.length, 1);
        const chart = charts[0].content;
        assert.deepStrictEqual(chart.crossComponentResources, ['{subscriptions}']);
        assert.match(chart.query, /microsoft\.security\/attackpaths/);
        assert.match(chart.query, /coalesce\(tostring\(properties\.RiskLevel\), tostring\(properties\.riskLevel\)\)/);
        assert.match(chart.query, /"Other \/ not reported"/);
        assert.match(chart.query, /summarize Records = count\(\) by Risk/);
        assert.match(chart.title, /not unique paths/);
        assert.match(chart.noDataMessage, /not proof of no exposure/);
    });

    it('loads the external attack surface risk chart and path details on tab entry', function () {
        const items = loadWorkbookItems();
        const tab = items.get('estate_external_attack_surface');
        const context = items.get('estate_external_attack_surface_context');
        assert.deepStrictEqual(tab.conditionalVisibility, {
            parameterName: 'EstateActiveCoverageView', comparison: 'isEqualTo', value: 'easm'
        });
        assert.ok(tab.content.items.includes(context));
        assert.ok(tab.content.items.every(item => item.type !== 9));
        assert.strictEqual(context.conditionalVisibility, undefined);
        assert.notStrictEqual(context.content.loadType, 'explicit');
        const chart = items.get('estate_external_attack_surface_risk');
        const details = items.get('estate_external_attack_surface_path_details');
        for (const item of [chart, details]) {
            assert.ok(context.content.items.includes(item));
            assert.deepStrictEqual(item.content.crossComponentResources, ['{subscriptions}']);
            assert.match(item.content.query, /microsoft\.security\/attackpaths/);
            assert.match(item.content.query, /"Other \/ not reported"/);
        }
        assert.strictEqual(chart.content.visualization, 'barchart');
        assert.match(chart.content.query, /summarize Records = count\(\) by Risk/);
        assert.match(details.content.query, /order by RiskRank desc, AttackPath asc, id asc\n\| take 100/);
        assert.match(details.content.query, /\/attackPathId\/", url_encode_component\(name\)\), ""\)/);
        assert.strictEqual(details.content.gridSettings.rowLimit, 100);
        assert.ok(details.content.gridSettings.formatters.some(f =>
            f.columnMatch === 'PathUrl' && f.formatOptions.linkTarget === 'Url'));
    });

    it('loads software inventory on tab entry without a separate switch or load button', function () {
        const items = loadWorkbookItems();
        const tab = items.get('estate_software_inventory');
        const filters = items.get('estate_software_inventory_controls');
        const inventory = items.get('estate_software_inventory_data');
        assert.deepStrictEqual(tab.conditionalVisibility, {
            parameterName: 'EstateActiveCoverageView', comparison: 'isEqualTo', value: 'software'
        });
        assert.ok(tab.content.items.includes(filters));
        assert.ok(tab.content.items.includes(inventory));
        assert.deepStrictEqual(filters.content.parameters.map(p => p.name), ['EstateSoftwareSearch']);
        assert.strictEqual(inventory.conditionalVisibility, undefined);
        assert.notStrictEqual(inventory.content.loadType, 'explicit');
        for (const name of ['coverage', 'products', 'rows']) {
            const query = items.get(`estate_software_inventory_${name}`);
            assert.ok(inventory.content.items.includes(query));
            assert.deepStrictEqual(query.content.crossComponentResources, ['{subscriptions}']);
        }
    });

    it('drills from an exact attack-path name to its records in the same subscription scope', function () {
        const items = loadWorkbookItems();
        const overview = items.get('estate_company_briefing').content.items;
        const summary = items.get('estate_company_path_names');
        const empty = items.get('estate_company_path_details_empty');
        const browse = items.get('estate_company_path_details');
        const details = items.get('estate_company_path_name_details');
        assert.deepStrictEqual(overview.slice(overview.indexOf(summary) + 1, overview.indexOf(summary) + 3),
            [empty, browse]);
        assert.strictEqual(browse.content.items.at(-1), details);
        assert.ok(summary.content.exportedParameters.some(p => p.fieldName === 'PathName' &&
            p.parameterName === 'EstateCompanyPathName' && p.defaultValue === ''));
        assert.deepStrictEqual(browse.conditionalVisibility, {
            parameterName: 'EstateCompanyPathName',
            comparison: 'isNotEqualTo',
            value: ''
        });
        const content = details.content;
        assert.deepStrictEqual(content.crossComponentResources, summary.content.crossComponentResources);
        assert.match(content.query, /ReportedPathName = coalesce\(tostring\(properties\.displayName\), tostring\(properties\.DisplayName\)\)/);
        assert.match(content.query, /PathName = coalesce\(ReportedPathName, "Not reported"\)\n\| where PathName == "\{EstateCompanyPathName:escapejson\}"/);
        assert.match(content.query, /RiskRank = case\(Risk =~ "Critical", 4, Risk =~ "High", 3,.*\n\| order by RiskRank desc, id asc\n\| take 100/);
        assert.match(content.query, /project Subscription = coalesce\(SubscriptionName, subscriptionId\), Risk, Description/);
        assert.match(content.query, /PathUrl = iff\(isnotempty\(PathType\) and isnotempty\(ReportedPathName\) and isnotempty\(name\),/);
        assert.match(content.query, /"\/attackPathId\/", url_encode_component\(name\)\), ""\)/);
        const link = content.gridSettings.formatters.find(f => f.columnMatch === 'PathUrl');
        assert.strictEqual(link.formatter, 13);
        assert.deepStrictEqual(link.formatOptions, { linkTarget: 'Url', linkLabel: 'Investigate path' });
    });

    it('shows blank path records and selection guidance before a repeated path is selected', function () {
        const empty = loadWorkbookItems().get('estate_company_path_details_empty');
        assert.deepStrictEqual(empty.conditionalVisibility, {
            parameterName: 'EstateCompanyPathName', comparison: 'isEqualTo', value: ''
        });
        const [intro, tip, table] = empty.content.items;
        assert.deepStrictEqual(empty.content.items.map(item => item.type), [1, 1, 1]);
        assert.strictEqual(intro.conditionalVisibility, undefined);
        assert.match(intro.content.json, /Select a row in \*\*Repeated attack-path names\*\* above/);
        assert.deepStrictEqual(tip.conditionalVisibility, {
            parameterName: 'ShowAdditionalInformation', comparison: 'isEqualTo', value: 'On'
        });
        assert.match(tip.content.json, /ninja-cat-field-tip\.png.*Pick a path above/);
        assert.strictEqual(table.content.json,
            '| Subscription | Reported risk | Description | Investigate path |\n| --- | --- | --- | --- |');
    });

    it('browses each capped executive detail table in four scoped pages of 25 records', function () {
        const items = loadWorkbookItems();
        const compare = 'estate_company_comparison';
        for (const [group, page, scope, tables] of [
            ['estate_company_path_details', 'EstateCompanyPathPage',
                ['subscriptions', 'EstateCompanyPathName'], ['estate_company_path_name_details']],
            [`${compare}_browse`, 'EstateComparisonPage',
                ['subscriptions', 'EstateReviewSubscription', 'EstateComparisonDetailView'],
                ['high_alerts', 'critical_alerts', 'active_alerts', 'recommendations', 'paths', 'standards', 'score_controls']
                    .map(table => `${compare}_${table}`)],
            [`${compare}_score_recommendation_browse`, 'EstateComparisonScoreRecommendationPage',
                ['subscriptions', 'EstateReviewSubscription', 'EstateComparisonScoreControl'], [`${compare}_score_recommendations`]]
        ]) {
            const params = items.get(`${group}_paging`).content.parameters;
            const context = params.find(p => p.name === `${page}Context`);
            assert.strictEqual(context.criteriaData[0].criteriaContext.resultVal,
                scope.map(p => `{${p}:base64}`).join('.'));
            const resolver = params.find(p => p.name === page).criteriaData.map(rule => rule.criteriaContext);
            assert.ok(resolver.some(rule => rule.leftOperand === `${page}SavedContext` &&
                rule.operator === '==' && rule.rightVal === `${page}Context` && rule.resultVal === `{${page}Cursor:$.page}`));
            assert.strictEqual(resolver.find(rule => rule.operator === 'Default').resultVal, '1');
            for (let n = 1; n <= 4; n++) {
                const step = items.get(`${group}_page_${n}`);
                assert.deepStrictEqual(step.conditionalVisibility, {
                    parameterName: page, comparison: 'isEqualTo', value: `${n}`
                });
                const links = step.content.links.map(link => {
                    assert.strictEqual(link.cellValue, `${page}Cursor`);
                    const target = JSON.parse(link.subTarget);
                    if (target.page) assert.strictEqual(target.context, `{${page}Context}`);
                    return Number(target.page ?? 1);
                });
                assert.deepStrictEqual(links, [[1], [1, 2], [1, 2, 3], [1, 3, 4]][n - 1]);
            }
            for (const table of tables) {
                const {title, query, gridSettings} = items.get(table).content;
                const pageNumber = `toint("{${page}:escape}")`;
                assert.strictEqual(gridSettings.rowLimit, 25, table);
                assert.doesNotMatch(title, /first 25|up to 25/, table);
                assert.match(query, /\| order by [^\n]+\n\| take 100\n/, table);
                assert.match(query, /make_list\(pack\([^\n]+\), 100\)\n\| mv-expand with_itemindex=RowIndex PageRow = PageRows limit 100/, table);
                assert.ok(query.includes(`| where RowIndex >= (${pageNumber} - 1) * 25 and RowIndex < ${pageNumber} * 25\n| order by RowIndex asc`), table);
            }
        }

        const hasNext = items.get(`${compare}_browse_paging`).content.parameters
            .find(parameter => parameter.name === 'EstateComparisonHasNextPage');
        assert.ok(hasNext);
        assert.match(hasNext.query, /MatchingRecords > CurrentPage \* 25/);
        for (const [view, type] of [
            ['secure_score', 'securescores/securescorecontrols'],
            ['high_alerts', 'locations/alerts'],
            ['critical_alerts', 'locations/alerts'],
            ['active_alerts', 'locations/alerts'],
            ['recommendations', 'assessments'],
            ['paths', 'attackpaths'],
            ['standards', 'regulatorycompliancestandards']
        ]) {
            assert.ok(hasNext.query.includes(`DetailView == "${view}"`));
            assert.ok(hasNext.query.includes(`microsoft.security/${type}`));
        }
        for (let page = 1; page <= 3; page++) {
            const next = items.get(`${compare}_browse_next_${page}`);
            assert.deepStrictEqual(next.conditionalVisibilities, [
                {parameterName: 'EstateComparisonPage', comparison: 'isEqualTo', value: `${page}`},
                {parameterName: 'EstateComparisonHasNextPage', comparison: 'isEqualTo', value: 'yes'}
            ]);
            assert.deepStrictEqual(next.content.links.map(link => link.linkLabel), ['Next >']);
        }
    });

    it('only links forward when the browse query has records beyond the current page and within its cap', function () {
        const items = loadWorkbookItems();
        for (const [prefix, tableName = prefix] of [
            ['estate_manager_priorities'],
            ['estate_company_path_details', 'estate_company_path_name_details'],
            ['estate_company_current_alerts'],
            ['estate_company_comparison_score_recommendation_browse', 'estate_company_comparison_score_recommendations'],
            ['estate_company_priorities'],
            ['estate_company_current_incidents'],
            ['estate_alert_inventory'],
            ['all_recommendations'],
            ['detailed_findings'],
            ['findings_vulnerability', 'findings_vulnerability_cve_queue'],
            ['estate_resource_search_results']
        ]) {
            const table = items.get(tableName).content;
            const first = items.get(`${prefix}_page_1`);
            const pageParameter = first.conditionalVisibility.parameterName;
            const pageSize = table.gridSettings.rowLimit;
            const [, rows, cap] = table.query.match(/^([\s\S]*?)\n\s*\| order by [^\n]+\n\| take (100|250)\n/);
            const probe = items.get(`${prefix}_next_page_parameter`).content.parameters[0];
            const next = items.get(`${prefix}_next_page`);
            const page = `toint("{${pageParameter}:escape}")`;

            assert.deepStrictEqual(probe.crossComponentResources, table.crossComponentResources, tableName);
            assert.strictEqual(probe.queryType, table.queryType, tableName);
            assert.deepStrictEqual(probe.timeContext, table.timeContext, tableName);
            assert.ok(probe.query.startsWith(`${rows.replace(/^let Page = [^\n]+;\n/, '')}\n| take ${cap}\n`), tableName);
            assert.ok(probe.query.endsWith(
                `| project NextPage = iff(MatchingRecords > ${page} * ${pageSize}, tostring(${page} + 1), "")`), tableName);
            assert.strictEqual(probe.value, '');
            assert.deepStrictEqual(next.conditionalVisibility, {
                parameterName: probe.name, comparison: 'isNotEqualTo', value: ''
            });
            const [link] = next.content.links;
            assert.strictEqual(link.linkLabel, 'Next >');
            if (link.cellValue === `${pageParameter}Cursor`) {
                assert.deepStrictEqual(JSON.parse(link.subTarget), {
                    page: `{${probe.name}}`, context: `{${pageParameter}Context}`
                });
            } else {
                assert.strictEqual(link.cellValue, pageParameter);
                assert.strictEqual(link.subTarget, `{${probe.name}}`);
            }
            for (let n = 1; n <= Number(cap) / pageSize; n++) {
                assert.ok(items.get(`${prefix}_page_${n}`).content.links.every(link => link.linkLabel !== 'Next >'),
                    `${prefix} page ${n}`);
            }
        }
    });

    it('pages recurring priority groups above the ranking and not by individual assessment count', function () {
        const items = loadWorkbookItems();
        const name = 'estate_company_recurring_priorities';
        const prefix = `${name}_browse`;
        const actions = items.get('estate_company_actions').content.items.map(item => item.name);
        const table = items.get(name).content;
        const [sort, context, savedContext, page] = items.get(`${prefix}_paging`).content.parameters;
        const [probe] = items.get(`${prefix}_next_page_parameter`).content.parameters;
        const next = items.get(`${prefix}_next_page`);
        const pageNumber = `toint("{${page.name}:escape}")`;

        assert.strictEqual(context.criteriaData[0].criteriaContext.resultVal,
            `{subscriptions:base64}.{EstateActiveReviewSubscription:base64}.{${sort.name}}`);
        assert.strictEqual(savedContext.criteriaData[0].criteriaContext.resultVal, '{EstateRecurringPriorityPageCursor:$.context}');
        assert.strictEqual(page.criteriaData[1].criteriaContext.rightVal, context.name);
        assert.strictEqual(page.criteriaData.at(-1).criteriaContext.resultVal, '1');
        assert.strictEqual(table.gridSettings.rowLimit, 25);
        assert.match(table.query, /\| order by CriticalRecords desc, HighRecords desc, TotalUnhealthyRecords desc, AssessmentKey asc\n\| take 100\n/);
        assert.ok(table.query.includes(`| where RowIndex >= (${pageNumber} - 1) * 25 and RowIndex < ${pageNumber} * 25\n| order by RowIndex asc`));
        assert.deepStrictEqual(probe.crossComponentResources, table.crossComponentResources);
        assert.strictEqual(probe.queryType, table.queryType);
        assert.deepStrictEqual(probe.query.match(/^\| where .+$/gm).slice(0, 3), table.query.match(/^\| where .+$/gm).slice(0, 3));
        assert.strictEqual(probe.query.match(/\| extend PriorityRank = [^\n]+\n[^\n]+/)[0], table.query.match(/\| extend PriorityRank = [^\n]+\n[^\n]+/)[0]);
        assert.ok(probe.query.endsWith([
            '| where PriorityRank >= 3',
            '| distinct AssessmentKey = tolower(name)',
            '| take 100',
            '| summarize MatchingGroups = count()',
            `| project NextPage = iff(MatchingGroups > ${pageNumber} * 25, tostring(${pageNumber} + 1), "")`
        ].join('\n')));
        assert.deepStrictEqual(next.conditionalVisibility, {
            parameterName: probe.name, comparison: 'isNotEqualTo', value: ''
        });
        const [link] = next.content.links;
        assert.strictEqual(link.linkLabel, 'Next >');
        assert.strictEqual(link.cellValue, 'EstateRecurringPriorityPageCursor');
        assert.deepStrictEqual(JSON.parse(link.subTarget), {page: `{${probe.name}}`, context: `{${context.name}}`});
        assert.deepStrictEqual(actions.slice(actions.indexOf(`${prefix}_page_1`), actions.indexOf(name)), [
            ...[1, 2, 3, 4].map(number => `${prefix}_page_${number}`), next.name
        ]);
        for (let number = 2; number <= 4; number++) {
            const previous = items.get(`${prefix}_page_${number}`).content.links.find(link => link.linkLabel === '< Previous');
            assert.strictEqual(previous.cellValue, 'EstateRecurringPriorityPageCursor');
            assert.deepStrictEqual(JSON.parse(previous.subTarget), number === 2 ? {} : {
                page: String(number - 1), context: `{${context.name}}`
            });
        }
    });

    it('sorts the same recurring priority groups before slicing them into pages', function () {
        const items = loadWorkbookItems();
        const name = 'estate_company_recurring_priorities';
        const [sort] = items.get(`${name}_browse_paging`).content.parameters;
        const {query} = items.get(name).content;
        const [, globalSort] = query.match(/\| take 100\n([\s\S]+?)\n\| summarize PageRows = make_list/);
        const options = JSON.parse(sort.jsonData);
        assert.strictEqual(options.find(option => option.selected).value, sort.value);
        assert.strictEqual(sort.value, 'priority');
        assert.ok(globalSort.includes(`SortChoice = "{${sort.name}:escape}"`));
        assert.match(globalSort, /NameAscending = iff\(SortChoice == "name-asc", tolower\(Recommendation\), ""\)/);
        assert.match(globalSort, /NameDescending = iff\(SortChoice == "name-desc", tolower\(Recommendation\), ""\)/);
        assert.match(globalSort, /CountSort = iff\(SortChoice endswith "-asc", -CountSort, CountSort\)/);
        for (const [key, column] of [
            ['critical', 'CriticalRecords'], ['high', 'HighRecords'],
            ['unhealthy', 'TotalUnhealthyRecords'], ['azure-ids', 'ReportedAzureResources']
        ]) {
            assert.ok(globalSort.includes(`SortChoice startswith "${key}-", ${column}`));
            assert.ok(['asc', 'desc'].every(direction => options.some(option => option.value === `${key}-${direction}`)));
        }
        assert.ok(['asc', 'desc'].every(direction => options.some(option => option.value === `name-${direction}`)));
        assert.match(globalSort, /\| order by NameAscending asc, NameDescending desc, CountSort desc, CriticalRecords desc, HighRecords desc, TotalUnhealthyRecords desc, AssessmentKey asc$/);
        assert.match(query, /\| summarize Recommendation = max\(Recommendation\)/);
    });

    it('clears executive detail selections and browse cursors on local and workbook resets', function () {
        const items = loadWorkbookItems();
        for (const name of ['estate_reset_all_local_filters', 'estate_reset_all_local_filters_alternate',
            'estate_reset_workbook', 'estate_reset_workbook_alternate']) {
            const reset = items.get(name).content;
            const [row] = JSON.parse(JSON.parse(reset.query).content);
            for (const [parameter, value] of Object.entries({
                EstateCompanyPathName: '',
                EstateCompanyPathPageCursor: '{}',
                EstateComparisonPageCursor: '{}',
                EstateComparisonScoreRecommendationPageCursor: '{}',
                EstateRecurringPriorityPageCursor: '{}',
                EstateRecurringPrioritySort: 'priority'
            })) {
                assert.strictEqual(row[parameter], value, `${name}: ${parameter}`);
                assert.ok(reset.exportedParameters.slice(0, -1).some(p => p.fieldName === parameter &&
                    p.parameterName === parameter && p.defaultValue === value), `${name}: ${parameter}`);
            }
        }
    });

    it('hides opaque alert evidence record IDs from review tables', function () {
        const items = loadWorkbookItems();
        for (const name of ['estate_company_current_alerts', 'estate_company_comparison_high_alerts',
            'estate_company_comparison_critical_alerts', 'estate_company_comparison_active_alerts']) {
            const content = items.get(name).content;
            assert.doesNotMatch(content.query, /AlertRecordId/);
            assert.ok((content.gridSettings.labelSettings || []).every(label =>
                label.columnId !== 'AlertRecordId' && label.label !== 'Evidence record ID'));
        }
    });

    it('links subscription recommendations only to supported reported Azure portal URLs', function () {
        const content = loadWorkbookItems().get('estate_company_comparison_recommendations').content;
        assert.match(content.query, /ReportedUrl = tostring\(properties\.links\.azurePortal\)/);
        assert.match(content.query, /Report(?:edUrl) matches regex '\(\?i\)\^https:\/\/portal\[\.\]azure\[\.\]\(com\|us\|cn\)\(\[\/\?#\]\|\$\)'/);
        assert.match(content.query, /Report(?:edUrl) matches regex '\(\?i\)\^portal\[\.\]azure\[\.\]\(com\|us\|cn\)\(\[\/\?#\]\|\$\)', strcat\("https:\/\/", ReportedUrl\), ""/);
        assert.match(content.query, /\| project Recommendation, Risk, Severity, RecommendationUrl(?:\n|$)/);
        assert.ok(content.gridSettings.labelSettings.some(label =>
            label.columnId === 'RecommendationUrl' && label.label === 'Investigate recommendation'));
        const formatter = content.gridSettings.formatters.find(f => f.columnMatch === 'RecommendationUrl');
        assert.strictEqual(formatter.formatter, 13);
        assert.strictEqual(formatter.formatOptions.linkTarget, 'Url');
        assert.strictEqual(formatter.formatOptions.linkLabel, 'Investigate recommendation');
        assert.doesNotMatch(content.query, /ReportedResourceId|ResourceId|StatusDescription|properties\.status\.description/);
        assert.ok(!content.gridSettings.labelSettings.some(label =>
            label.label === 'Reported status details' || label.label === 'Resource'));
        assert.ok(!content.gridSettings.formatters.some(formatter =>
            formatter.columnMatch === 'Resource' || formatter.columnMatch === 'ResourceId'));
    });

    it('shows failed, passed, and skipped counts without a redundant standard state column', function () {
        const content = loadWorkbookItems().get('estate_company_comparison_standards').content;
        assert.match(content.query, /Failed = tolong\(properties\.failedControls\)/);
        assert.match(content.query, /Passed = tolong\(properties\.passedControls\)/);
        assert.match(content.query, /Skipped = tolong\(properties\.skippedControls\)/);
        assert.doesNotMatch(content.query, /\bState\b|properties\.state/);
    });

    it('replaces the subscription comparison Path ID with an external path investigation link', function () {
        const content = loadWorkbookItems().get('estate_company_comparison_paths').content;
        assert.match(content.query, /PathUrl = iff\(isnotempty\(PathType\) and isnotempty\(name\),/);
        assert.match(content.query, /AttackPathType\.ReactView\/attackPathType\/",\s*url_encode_component\(PathType\), "\/attackPathTypeName\/", url_encode_component\(AttackPath\),\s*"\/attackPathId\/", url_encode_component\(name\)\), ""\)/);
        assert.doesNotMatch(content.query, /PathId =/);
        assert.ok(content.gridSettings.labelSettings.some(label =>
            label.columnId === 'PathUrl' && label.label === 'Investigate path'));
        const formatter = content.gridSettings.formatters.find(f => f.columnMatch === 'PathUrl');
        assert.strictEqual(formatter.formatter, 13);
        assert.deepStrictEqual(formatter.formatOptions, {
            linkTarget: 'Url',
            linkLabel: 'Investigate path'
        });
    });
});

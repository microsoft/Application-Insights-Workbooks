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
        assert.match(controls.query, /\| take 25/);
        assert.strictEqual(controls.gridSettings.rowLimit, 25);
        assert.ok(controls.exportedParameters.some(p => p.fieldName === 'ControlRecordId' &&
            p.parameterName === 'EstateComparisonScoreControl'));
        const recommendations = items.get('estate_company_comparison_score_recommendations').content;
        assert.match(recommendations.query, /id =~ "\{EstateComparisonScoreControl:escape\}"/);
        assert.match(recommendations.query, /subscriptionId =~ "\{EstateReviewSubscription:escape\}"/);
        assert.match(recommendations.query, /assessmentDefinitions limit 400/);
        assert.match(recommendations.query, /join kind=inner/);
        assert.match(recommendations.query, /properties\.links\.azurePortal/);
        assert.match(recommendations.query, /\| take 25/);
        assert.match(recommendations.query, /\| project Recommendation, Severity, RecommendationLink$/);
        assert.doesNotMatch(recommendations.query, /ReportedResourceId|ResourceId =|\| project .*AssessmentId$/);
        assert.strictEqual(recommendations.gridSettings.rowLimit, 25);
        assert.match(recommendations.noDataMessage, /does not prove no recommendations/);
        assert.ok(recommendations.gridSettings.formatters.every(f =>
            !['Resource', 'ResourceId'].includes(f.columnMatch)));
        const guide = items.get('estate_company_comparison_score_priority_guide').content.json;
        assert.match(guide, /Workbook selection does not carry/);
        assert.match(guide, /not interchangeable/);
        for (const [name, titleText] of [
            ['estate_company_comparison_high_alerts', 'first 25'],
            ['estate_company_comparison_critical_alerts', 'first 25'],
            ['estate_company_comparison_active_alerts', 'first 25'],
            ['estate_company_comparison_recommendations', 'first 25'],
            ['estate_company_comparison_paths', 'first 25'],
            ['estate_company_comparison_standards', 'first 25']
        ]) {
            const table = items.get(name).content;
            assert.match(table.title, new RegExp(titleText));
            assert.match(table.query, /\| take 25/);
            assert.strictEqual(table.gridSettings.rowLimit, 25);
        }
        assert.match(items.get('estate_company_comparison_details_scope').content.json, /up to 25 current records/);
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
        assert.match(content.query, /\| project Recommendation, Risk, Severity, RecommendationUrl,/);
        assert.ok(content.gridSettings.labelSettings.some(label =>
            label.columnId === 'RecommendationUrl' && label.label === 'Investigate recommendation'));
        const formatter = content.gridSettings.formatters.find(f => f.columnMatch === 'RecommendationUrl');
        assert.strictEqual(formatter.formatter, 13);
        assert.strictEqual(formatter.formatOptions.linkTarget, 'Url');
        assert.strictEqual(formatter.formatOptions.linkLabel, 'Investigate recommendation');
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

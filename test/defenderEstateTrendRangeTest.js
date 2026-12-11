const assert = require('assert');
const fs = require('fs');
const path = require('path');

describe('Defender estate global trend range', function () {
    const file = path.join(__dirname, '..', 'Workbooks', 'Azure Security Center',
        'Defender for Cloud Estate', 'DefenderForCloudEstate.workbook');
    let workbook;
    let items;

    before(function () {
        workbook = JSON.parse(fs.readFileSync(file, 'utf8'));
        items = new Map();
        function visit(list) {
            for (const item of list) {
                if (item.name) items.set(item.name, item);
                visit(item.content?.items || []);
            }
        }
        visit(workbook.items);
    });

    it('declares one global selector before the reset actions and trends', function () {
        const parameters = workbook.items.find(item => item.name === 'wkbk_main_param').content.parameters;
        const range = parameters.find(parameter => parameter.name === 'EstateAlertTrendRange');
        const workspaces = parameters.find(parameter => parameter.name === 'EstateLogAnalyticsWorkspaces');
        assert.strictEqual(range.isGlobal, true);
        assert.strictEqual(range.value, '7d');
        assert.strictEqual(range.typeSettings.showDefault, false);
        assert.strictEqual(workspaces.typeSettings.showDefault, false);
        assert.deepStrictEqual(JSON.parse(range.jsonData).map(option => option.value),
            ['7d', '14d', '30d', '3mo', '6mo']);
        const order = [...items.keys()];
        assert.ok(order.indexOf('wkbk_main_param') < order.indexOf('estate_reset_workbook'));
    });

    it('hides the header picker and sets the global range from Settings tabs', function () {
        const definitions = [...items.values()].flatMap(item => item.content?.parameters || [])
            .filter(parameter => parameter.name === 'EstateAlertTrendRange');
        assert.strictEqual(definitions.length, 1);
        const [range] = definitions;
        assert.strictEqual(range.isHiddenWhenLocked, true);
        const controls = items.get('estate_workbook_settings_workspace').content.items;
        const choices = controls.find(item => item.name === 'estate_settings_trend_range_choices').content;
        assert.strictEqual(choices.style, 'tabs');
        assert.deepStrictEqual(choices.links.map(link => [link.linkTarget, link.cellValue, link.subTarget, link.linkLabel]),
            JSON.parse(range.jsonData).map(option => ['parameter', range.name, option.value, option.label]));
    });

    it('connects each historical view to the same range without clipping six-month data', function () {
        const names = ['estate_score_daily_history', 'estate_score_control_history_count',
            'estate_score_control_history', 'estate_log_diagnostics_usage_trend',
            'estate_log_diagnostics_usage_tables', 'HistoryWeeklyPassRate', 'HistoryWeeklyCoverage'];
        for (const name of names) {
            const content = items.get(name).content;
            assert.match(content.query, /\{EstateAlertTrendRange:escape\}/, name);
            assert.match(content.query, /TimeGenerated between \(TrendStart \.\. now\(\)\)/, name);
            assert.ok(content.timeContext.durationMs >= 185 * 86400000, name);
            for (const fragment of ['"14d"', '"30d"', '"3mo"', '"6mo"',
                "datetime_add('month', -3", "datetime_add('month', -6"]) {
                assert.ok(content.query.includes(fragment), `${name}: ${fragment}`);
            }
        }
        assert.match(items.get('estate_company_alert_trend').content.query,
            /\{EstateAlertTrendRange:escape\}/);
        assert.match(items.get('estate_score_daily_history').content.query, /from TrendStart to now\(\)/);
        assert.match(items.get('HistoryWeeklyPassRate').content.query, /startofweek\(TrendStart\)/);
        const compliance = items.get('estate_compliance_history_trends').content.items;
        assert.ok(compliance.some(item => item.name === 'estate_compliance_history_trend_range_note'));
        assert.doesNotMatch(items.get('estate_company_incident_metrics').content.query,
            /EstateAlertTrendRange/);
        assert.doesNotMatch(items.get('estate_score_movement').content.query,
            /EstateAlertTrendRange/);
    });

    it('preserves the global range on page reset and restores it on workbook reset', function () {
        for (const name of ['estate_score_controls_page_reset', 'estate_score_controls_page_reset_alternate',
            'estate_reset_workbook', 'estate_reset_workbook_alternate']) {
            const content = items.get(name).content;
            const exported = content.exportedParameters.find(p => p.parameterName === 'EstateAlertTrendRange');
            const [row] = JSON.parse(JSON.parse(content.query).content);
            if (name.startsWith('estate_reset_workbook')) {
                assert.strictEqual(exported.defaultValue, '7d');
                assert.strictEqual(row[exported.fieldName], '7d');
            } else {
                assert.strictEqual(exported, undefined);
                assert.strictEqual(row.EstateAlertTrendRange, undefined);
            }
        }
    });

    it('resets profile and presentation controls only on full workbook reset', function () {
        const defaults = {
            EstateProfile: 'hunter',
            ShowAdditionalInformation: 'On',
            ShowAiPrompts: 'On',
            ShowChangelog: 'Off'
        };
        for (const name of ['estate_reset_workbook', 'estate_reset_workbook_alternate']) {
            const content = items.get(name).content;
            const query = JSON.parse(content.query);
            const [row] = JSON.parse(query.content);
            for (const [parameterName, defaultValue] of Object.entries(defaults)) {
                assert.strictEqual(row[parameterName], defaultValue, `${name}: ${parameterName}`);
                const exported = content.exportedParameters.find(p => p.parameterName === parameterName);
                assert.strictEqual(exported.fieldName, parameterName, `${name}: ${parameterName}`);
                assert.strictEqual(exported.defaultValue, defaultValue, `${name}: ${parameterName}`);
            }
            assert.strictEqual(Object.keys(row).at(-1), 'NextAction', name);
            assert.strictEqual(content.exportedParameters.at(-1).parameterName,
                'EstateMasterResetAction', name);
        }
    });

    it('resets the range without making the reset action depend on the changing range parameter', function () {
        const parameters = items.get('wkbk_main_param').content.parameters;
        const range = parameters.find(parameter => parameter.name === 'EstateAlertTrendRange');
        for (const name of ['estate_reset_workbook', 'estate_reset_workbook_alternate']) {
            const content = items.get(name).content;
            const query = JSON.parse(content.query);
            const [template] = JSON.parse(query.content);
            assert.strictEqual(template.EstateAlertTrendRange, range.value, name);
            assert.ok(!Object.hasOwn(template, 'CurrentTrendRange'), name);
            assert.doesNotMatch(query.content, /\{EstateAlertTrendRange(?::escape)?\}/, name);
            const exported = content.exportedParameters.find(p => p.parameterName === range.name);
            assert.strictEqual(template[exported.fieldName], range.value, name);
            assert.strictEqual(exported.defaultValue, range.value, name);
        }
    });

    it('exports the reset toggle after the other workbook defaults', function () {
        for (const name of ['estate_reset_workbook', 'estate_reset_workbook_alternate']) {
            const content = items.get(name).content;
            const query = JSON.parse(content.query);
            const [row] = JSON.parse(query.content);
            assert.strictEqual(Object.keys(row).at(-1), 'NextAction', name);
            assert.strictEqual(content.exportedParameters.at(-1).parameterName,
                'EstateMasterResetAction', name);
        }
    });
});

const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Defender for Cloud Estate Active Alerts', () => {
    const workbook = JSON.parse(fs.readFileSync(path.join(
        'Workbooks', 'Azure Security Center', 'Defender for Cloud Estate', 'DefenderForCloudEstate.workbook'
    ), 'utf8'));
    const flatten = items => items.flatMap(item => [item, ...flatten(item.content?.items || [])]);
    const items = flatten(workbook.items);
    const find = name => {
        const item = items.find(entry => entry.name === name);
        assert.exists(item, name);
        return item;
    };
    const query = name => {
        const content = find(name).content;
        assert.equal(content.queryType, 1, name);
        assert.deepEqual(content.crossComponentResources, ['{subscriptions}'], name);
        return content.query;
    };
    const names = [
        'estate_alert_resource_groups',
        'estate_alert_tag_keys',
        'estate_alert_top_resources',
        'estate_alert_top_types',
        'estate_alert_new_24h'
    ];

    it('adds Active Alerts breakdowns to the existing shared Alerts task', () => {
        const alertTask = find('estate_alerts').content.items;
        const taskNames = alertTask.map(item => item.name);
        for (const name of names) assert.include(taskNames, name);
        assert.isBelow(taskNames.indexOf('estate_alert_resource_groups'), taskNames.indexOf('estate_alert_inventory_browse'));
        assert.equal(find('estate_alert_top_resources').content.gridSettings.rowLimit, 5);
    });

    it('applies shared alert scope, status, severity and search filters to every new view', () => {
        for (const name of names) {
            const text = query(name);
            for (const parameter of [
                'EstateAlertScope', 'EstateAlertStatus', 'EstateAlertSeverity', 'EstateAlertSearch'
            ]) assert.include(text, `{${parameter}:escape}`, name);
            assert.include(text, 'microsoft.security/locations/alerts', name);
            assert.equal(find(name).content.resourceType, 'microsoft.resourcegraph/resources', name);
        }
    });

    it('summarizes Azure resource groups and tag keys without exposing tag values', () => {
        const groups = query('estate_alert_resource_groups');
        assert.include(groups, 'join kind=inner');
        assert.include(groups, 'resources');
        assert.include(groups, 'ResourceGroup');
        assert.include(groups, 'dcount(AlertId)');
        assert.include(groups, '| take 15');

        const tags = query('estate_alert_tag_keys');
        assert.include(tags, 'bag_keys(');
        assert.include(tags, 'by TagKey');
        assert.notInclude(tags, 'TagValue');
    });

    it('limits the high-severity resource list and opens the reported Azure resource', () => {
        const text = query('estate_alert_top_resources');
        assert.include(text, 'Severity =~ "High"');
        assert.include(text, 'resourcecontainers');
        assert.include(text, '| take 5');
        assert.equal(find('estate_alert_top_resources').content.gridSettings.formatters[0].formatter, 13);
    });

    it('bounds alert-type results and limits recent alerts to the previous 24 hours', () => {
        assert.include(query('estate_alert_top_types'), '| take 5');
        const recent = query('estate_alert_new_24h');
        assert.include(recent, 'GeneratedUtc >= ago(24h)');
        assert.include(recent, 'GeneratedUtc <= now()');
        assert.include(recent, '| take 25');
    });
});

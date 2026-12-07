const assert = require('chai').assert;
const fs = require('fs');
const path = require('path');

describe('Cost estimation workbook refinements', () => {
    const workbook = JSON.parse(fs.readFileSync(path.join(
        'Workbooks', 'Azure Security Center', 'Cost Estimation', 'CostEstimation.workbook'), 'utf8'));
    const parameters = new Map();
    const collect = items => items.forEach(item => {
        (item.content.parameters || []).forEach(parameter => parameters.set(parameter.name, parameter));
        if (item.content.items) collect(item.content.items);
    });
    collect(workbook.items);

    const resolve = (name, overrides = {}) => {
        const values = {
            pricingEnvironmentOverride: 'auto', detectedAzureCloud: '', ...overrides,
        };
        const read = key => {
            if (Object.prototype.hasOwnProperty.call(values, key)) return values[key];
            const parameter = parameters.get(key);
            assert.exists(parameter, key);
            if (!parameter.criteriaData) return parameter.value ?? '';
            const expand = text => text.replace(/\{([^}:]+)(?::\$\.([^}]+))?\}/g, (_, reference, jsonPath) => {
                const value = read(reference);
                return jsonPath
                    ? jsonPath.split('.').reduce((result, part) => result[part], JSON.parse(value))
                    : value ?? '';
            });
            const match = parameter.criteriaData.map(entry => entry.criteriaContext).find(criteria => {
                if (criteria.operator === 'Default') return true;
                const left = read(criteria.leftOperand);
                switch (criteria.operator) {
                    case '==': return left === criteria.rightVal;
                    case '!=': return left !== criteria.rightVal;
                    case 'is Empty': return left === undefined || left === null || left === '';
                    case 'regex': return new RegExp(criteria.rightVal).test(String(left));
                    default: assert.fail(`Unsupported operator: ${criteria.operator}`);
                }
            });
            assert.exists(match, key);
            const result = expand(match.resultVal);
            if (match.resultValType === 'expression') {
                const expression = /^([0-9.eE+-]+)(?: \* (\d+))?$/.exec(result);
                assert.isNotNull(expression, result);
                return Number(expression[1]) * Number(expression[2] || 1);
            }
            return result;
        };
        return read(name);
    };
    it('uses the embedded Commercial snapshot without a live pricing switch or requests', () => {
        const controls = workbook.items.find(item => item.name === 'Pricing and additional information').content.parameters;
        assert.notInclude(controls.map(parameter => parameter.name), 'pricingMode');
        assert.notExists(workbook.items.find(item => item.name === 'Environment-specific live price lookups'));
        assert.isFalse([...parameters.keys()].some(name => name.startsWith('livePrice_')));
        const environment = controls.find(parameter => parameter.name === 'pricingEnvironmentOverride');
        assert.strictEqual(environment.value, 'auto');
        assert.deepEqual(JSON.parse(environment.jsonData).map(option => option.value),
            ['auto', 'commercial', 'azureGovernment', 'usDoD', 'governmentSecret', 'governmentTopSecret', 'azureChina']);
        const setup = workbook.items.find(item => item.name === 'Additional Information details');
        const guidance = setup.content.items.find(item => item.name === 'main text').content.json;
        assert.include(guidance, 'not live pricing');
        assert.include(guidance, 'not a Microsoft quote');
        assert.include(guidance, '{retailPricing:$.verifiedDate}');
        assert.include(guidance, 'azure.microsoft.com/en-us/pricing/details/defender-for-cloud/');
        assert.include(guidance, 'requires manual verification and updates');
    });

    it('defaults failed or unrecognized auto-detection to Commercial without overriding explicit choices', () => {
        const detect = workbook.items.find(item => item.name === 'Azure cloud detection').content.parameters[0];
        const query = JSON.parse(detect.query);
        assert.strictEqual(detect.queryType, 12);
        assert.strictEqual(query.path, '/metadata/endpoints');
        assert.deepEqual(query.urlParams, [{ key: 'api-version', value: 'latest' }]);
        assert.deepEqual(query.transformers[0].settings.columns, [{ path: '$.name', columnid: 'name' }]);
        assert.isFalse(detect.isRequired);
        assert.strictEqual(detect.value, '');
        [
            ['AzureCloud', 'commercial'],
            ['AzureUSGovernment', 'azureGovernment'],
            ['AzureChinaCloud', 'azureChina'],
        ].forEach(([detectedAzureCloud, expected]) => {
            assert.strictEqual(resolve('pricingEnvironment', { detectedAzureCloud }), expected);
            assert.strictEqual(resolve('pricingDetectionFallback', { detectedAzureCloud }), '0');
        });
        [undefined, null, '', 'UnexpectedCloud'].forEach(detectedAzureCloud => {
            assert.strictEqual(resolve('pricingEnvironment', { detectedAzureCloud }), 'commercial');
            assert.strictEqual(resolve('pricingDetectionFallback', { detectedAzureCloud }), '1');
        });
        ['commercial', 'azureGovernment', 'usDoD', 'governmentSecret', 'governmentTopSecret', 'azureChina']
            .forEach(pricingEnvironmentOverride => {
                assert.strictEqual(resolve('pricingEnvironment', {
                    detectedAzureCloud: 'AzureCloud', pricingEnvironmentOverride,
                }), pricingEnvironmentOverride);
                assert.strictEqual(resolve('pricingDetectionFallback', { pricingEnvironmentOverride }), '0');
            });
        const warning = workbook.items.find(item => item.name === 'Cloud detection fallback warning');
        assert.strictEqual(warning.content.style, 'warning');
        assert.include(warning.content.json, 'not a confirmed cloud detection');
        assert.deepEqual(warning.conditionalVisibility, {
            parameterName: 'pricingDetectionFallback', comparison: 'isEqualTo', value: '1',
        });
    });

    it('uses all snapshot prices only for Commercial and withholds incomplete snapshots', () => {
        const prices = [...parameters.entries()].filter(([name]) => name.startsWith('price_'));
        assert.lengthOf(prices, 24);
        assert.strictEqual(resolve('pricingReady', { pricingEnvironmentOverride: 'commercial' }), '1');
        prices.forEach(([name]) => {
            assert.notEqual(resolve(name, { pricingEnvironmentOverride: 'commercial' }), '', name);
            assert.strictEqual(resolve('pricingReady', { pricingEnvironmentOverride: 'commercial', [name]: '' }), '0', name);
        });
        ['azureGovernment', 'usDoD', 'governmentSecret', 'governmentTopSecret', 'azureChina', 'otherSovereign', 'unknown']
            .forEach(pricingEnvironmentOverride => {
                assert.strictEqual(resolve('pricingReady', { pricingEnvironmentOverride }), '0');
                prices.forEach(([name]) => assert.strictEqual(resolve(name, { pricingEnvironmentOverride }), '', name));
            });
        assert.strictEqual(resolve('price_storage', { pricingEnvironmentOverride: 'commercial' }), '10');
        assert.strictEqual(resolve('price_apisOverageP1', { pricingEnvironmentOverride: 'commercial' }), '0.0002');
    });

    it('shows only one cloud scope and plan filter at a time', () => {
        const tabs = workbook.items.find(item => item.name === 'Cloud scope tabs');
        assert.strictEqual(tabs.content.style, 'tabs');
        assert.deepEqual(tabs.content.links.map(link => link.linkLabel), ['Azure', 'AWS', 'GCP']);

        const expected = {
            subscriptionGroup: {
                Azure: ['Subscriptions', 'azurePlans'],
                AWS: ['AWSSecurityConnectors', 'awsPlans'],
                GCP: ['GCPSecurityConnectors', 'gcpPlans'],
            },
            tenantGroup: {
                Azure: ['azureTenantPlans'],
                AWS: ['awsTenantPlans'],
                GCP: ['gcpTenantPlans'],
            },
        };
        Object.entries(expected).forEach(([groupName, clouds]) => {
            const tenant = groupName === 'tenantGroup';
            const group = workbook.items.find(item => item.name === groupName);
            assert.deepEqual(group.conditionalVisibility, {
                parameterName: 'istenantlevel',
                comparison: 'isEqualTo',
                value: tenant ? '1' : '0',
            });
            const setup = group.content.items
                .find(item => item.name === 'Scope and plan setup');
            assert.notProperty(setup, 'conditionalVisibility');
            Object.entries(clouds).forEach(([cloud, parameterNames]) => {
                const filters = setup.content.items.find(item => item.name === `${cloud} scope filters`);
                assert.deepEqual(filters.content.parameters.map(parameter => parameter.name), parameterNames);
                assert.deepEqual(filters.conditionalVisibilities.map(condition =>
                    [condition.parameterName, condition.value]), [
                    ['istenantlevel', tenant ? '1' : '0'],
                    ['cloudFilterTab', cloud],
                ]);
            });
        });
    });

    it('uses each subscription API plan without an entered-usage comparison', () => {
        ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
            const group = workbook.items.find(item => item.name === groupName);
            const estimate = group.content.items.find(item => item.name === 'Defender for API estimate');
            const serialized = JSON.stringify(estimate);
            assert.notInclude(serialized, 'WhatIf');
            assert.notInclude(serialized, 'azureAPIPlanVal');
            assert.notInclude(serialized, 'azureAPIMonthlyPrice');
            assert.notInclude(serialized, 'Apply plan to overall estimate');
            assert.notInclude(serialized, 'what-if dropdown');
            assert.notInclude(serialized, 'Subscription requests (last 30 days)');
            const setup = group.content.items.find(item => item.name === 'Scope and plan setup');
            assert.notInclude(setup.content.items.map(item => item.name), 'Applied Defender for API plan');
            const costs = estimate.content.items.find(item => item.name === 'Defender for APIs subscription costs');
            assert.include(costs.content.query, 'properties.subPlan');
            assert.include(costs.content.query, 'price_apisP1');
            assert.include(costs.content.query, 'price_apisP5');
            assert.lengthOf(costs.content.query.match(/\|\s*join\b/gi) || [], 2);
            assert.include(costs.content.query, 'resourcecontainers');
            assert.include(costs.content.query, '| project SubscriptionName, Subscription, ApiManagementServices');
            const costLabels = costs.content.gridSettings.labelSettings;
            assert.deepEqual(costLabels.slice(0, 2).map(label => [label.columnId, label.label]), [
                ['SubscriptionName', 'Subscription Name'],
                ['Subscription', 'Subscription ID'],
            ]);
            assert.include(costs.content.query, '| order by SubscriptionName asc, Subscription asc');
            assert.strictEqual(costs.content.title, 'Defender for API - Summary');
            assert.notInclude(estimate.content.items.map(item => item.name),
                'Defender for API planning usage');
            assert.notInclude(estimate.content.items.map(item => item.name),
                'Defender for API plan comparison');
            assert.isFalse(parameters.has('apiPlanningRequests'));
            const usage = estimate.content.items.find(item =>
                item.name.startsWith('Defender for APIs request usage'));
            assert.exists(usage);
            assert.isBelow(estimate.content.items.indexOf(costs), estimate.content.items.indexOf(usage));
            const usageFormats = usage.content.gridSettings.formatters;
            const requestFormat = usageFormats.find(formatter =>
                formatter.columnMatch === 'microsoft.apimanagement/service-Gateway Requests-Requests');
            assert.notProperty(requestFormat.formatOptions, 'customColumnWidthSetting');
            assert.strictEqual(requestFormat.formatOptions.aggregation, 'Sum');
            assert.strictEqual(requestFormat.numberFormat.options.maximumFractionDigits, 0);
            const serviceFormat = usageFormats.find(formatter => formatter.columnMatch === 'Name');
            assert.notProperty(serviceFormat.formatOptions, 'customColumnWidthSetting');
            const guidance = estimate.content.items.find(item =>
                item.name === 'Defender for APIs usage and billing guidance').content.json;
            assert.notInclude(guidance, 'Usage comparison');
            assert.include(guidance, 'embedded Azure Commercial snapshot');
            const overallGuidance = setup.content.items.find(item =>
                item.type === 1 && item.content?.json?.includes('Defender for APIs uses one selected entitlement plan'));
            assert.notInclude(overallGuidance.content.json, 'lower planning comparison');
            assert.include(overallGuidance.content.json, 'APIM request table is usage context only');
            const gridName = groupName === 'tenantGroup' ? 'pricing grid - tenant' : 'pricing grid';
            const pricingGrid = group.content.items.find(item => item.name === gridName);
            assert.include(pricingGrid.content.query, 'ApiPricingTier');
            assert.include(pricingGrid.content.query, 'ApiSubPlan');
            assert.include(pricingGrid.content.query, 'real(null)');
            ['pricing grid sum', gridName].forEach(name => {
                const query = group.content.items.find(item => item.name === name).content.query;
                const plans = groupName === 'tenantGroup' ? 'azureTenantPlans' : 'azurePlans';
                assert.match(query, new RegExp(`selectedPlans\\s*=\\s*tolower\\('\\{${plans}\\}'\\)`));
                assert.match(query, new RegExp(
                    `tolower\\('\\{${plans}\\}'\\)\\s*contains\\s*"microsoft\\.resources/subscriptions"`));
                assert.notInclude(query, `tolower('${plans}')`);
                assert.lengthOf(query.match(/\|\s*join\b/gi) || [], 1);
                assert.lengthOf(query.match(/\|\s*union\b/gi) || [], 1);
                assert.include(query, '| union resourcecontainers');
                assert.include(query, 'sum(apiServiceCount)');
                assert.include(query, 'subscriptions/[^/]+/providers/microsoft\\.security/pricings/api$');
            });
        });
    });

    it('keeps calculated prices optional while readiness gates every estimate', () => {
        const calculatedPrices = [...parameters.entries()].filter(([name]) =>
            name.startsWith('price_') || /^azureServersMonthlyPrice(?:Tenant)?$/.test(name));
        assert.lengthOf(calculatedPrices, 26);
        calculatedPrices.forEach(([name, parameter]) => {
            assert.isFalse(parameter.isRequired, name);
        });
        calculatedPrices.filter(([name]) => name.startsWith('azureServersMonthlyPrice'))
            .forEach(([name, parameter]) => {
                assert.strictEqual(parameter.label, 'Calculated monthly price (USD)', name);
                assert.include(parameter.description, 'This is not a manual override.', name);
            });
        assert.strictEqual(resolve('pricingReady', { price_serversP1: '' }), '0');
    });

    it('gates all cloud cost panels and totals on complete environment-specific rates', () => {
        const priceGate = { parameterName: 'pricingReady', comparison: 'isEqualTo', value: '1' };
        const assertPriceGate = item => {
            assert.exists(item);
            if (item.conditionalVisibilities) {
                assert.notProperty(item, 'conditionalVisibility', item.name);
                assert.deepInclude(item.conditionalVisibilities, priceGate, item.name);
            } else {
                assert.deepEqual(item.conditionalVisibility, priceGate, item.name);
            }
        };
        ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
            const items = workbook.items.find(item => item.name === groupName).content.items;
            const find = name => items.find(item => item.name === name);
            const azureGrid = find(groupName === 'tenantGroup' ? 'pricing grid - tenant' : 'pricing grid');
            const azureTotal = find(groupName === 'tenantGroup'
                ? 'pricing grid with total - tenant' : 'pricing grid with total hidden');
            [azureGrid, azureTotal, find('Grand total'),
                find('Known cost completeness'), find('Defender for API estimate')].forEach(assertPriceGate);
            assert.isFalse(items.some(item => item.name === 'Grand total combined'));
            items.filter(item => item.name.includes('pricing grid')).forEach(assertPriceGate);
            assert.deepInclude(azureGrid.conditionalVisibilities, {
                parameterName: 'istenantlevel', comparison: 'isEqualTo',
                value: groupName === 'tenantGroup' ? '1' : '0',
            });
            const serverless = find('Environment-priced serverless CSPM estimates');
            assertPriceGate(serverless);
            assert.strictEqual(serverless.content.items[0].conditionalVisibility.parameterName,
                'serverlessComponentsIncluded');
            const storage = find('Environment-priced Defender for Storage estimate');
            assertPriceGate(storage);
            assert.strictEqual(storage.content.items[0].conditionalVisibility.parameterName, 'azureIsStorage');
        });
    });

    it('keeps Azure estimate queries compact and preserves their serverless totals', () => {
        ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
            const items = workbook.items.find(item => item.name === groupName).content.items;
            const azureQueryName = groupName === 'tenantGroup' ? 'pricing grid - tenant' : 'pricing grid';
            const azureQuery = items.find(item => item.name === azureQueryName).content.query;
            const sumQuery = items.find(item => item.name === 'pricing grid sum').content.query;

            assert.isBelow(azureQuery.length, 9000, `${groupName} Azure estimate query`);
            assert.isBelow(sumQuery.length, 9000, `${groupName} Azure total query`);
            assert.include(sumQuery, '{serverlessInventory:escapejson}');
            assert.include(sumQuery, 'ServerlessKnownCost');
            assert.include(sumQuery, 'ServerlessUnpricedInputs');
            assert.include(sumQuery, "['Grand total']");
        });
    });

    it('uses bracket access for AKS pool counts in Azure Resource Graph', () => {
        ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
            const items = workbook.items.find(item => item.name === groupName).content.items;
            const gridName = groupName === 'tenantGroup' ? 'pricing grid - tenant' : 'pricing grid';
            [gridName, 'pricing grid sum'].forEach(name => {
                const query = items.find(item => item.name === name).content.query;
                assert.include(query, 'toint(Pool["count"])', `${groupName}: ${name}`);
                assert.notInclude(query, 'Pool.count', `${groupName}: ${name}`);
            });
        });
    });

    it('links subscription IDs to their Azure subscription resources', () => {
        ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
            const items = workbook.items.find(item => item.name === groupName).content.items;
            const tenant = groupName === 'tenantGroup';
            const sourceName = tenant ? 'pricing grid - tenant' : 'pricing grid';
            const detailName = tenant ? 'pricing grid with total - tenant' : 'pricing grid with total hidden';
            const source = items.find(item => item.name === sourceName).content.query;
            assert.include(source, 'Subscription = subscriptionId, SubscriptionResourceId = strcat("/subscriptions/", subscriptionId)');
            const detail = items.find(item => item.name === detailName).content;
            const merge = JSON.parse(detail.query);
            assert.deepInclude(merge.projectRename, {
                originalName: `[${sourceName}].SubscriptionResourceId`,
                mergedName: 'SubscriptionResourceId',
                fromId: merge.merges[0].id,
            });
            const formats = detail.gridSettings.formatters;
            assert.strictEqual(formats.find(f => f.columnMatch === 'SubscriptionResourceId').formatter, 5);
            (tenant ? ['Subscription'] : ['Subscription', 'subscriptionId']).forEach(column => {
                const format = formats.find(f => f.columnMatch === column);
                assert.strictEqual(format.formatter, 15);
                assert.strictEqual(format.formatOptions.linkTarget, 'Resource');
                assert.strictEqual(format.formatOptions.linkColumn, 'SubscriptionResourceId');
            });
        });
    });

    it('shows ungrouped cloud costs without a separate grand-total stat', () => {
        const costColumns = ['Defender CSPM', 'Defender for ARM', 'Defender for API',
            'Defender for Key Vault', 'Servers', 'App Services', 'SQL Databases', 'OSS DBs',
            'Storage', 'Containers', 'Grand total'];
        ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
            const items = workbook.items.find(item => item.name === groupName).content.items;
            const grid = items.find(item => item.name === 'Grand total');
            assert.isFalse(items.some(item => item.name === 'Grand total combined'));
            assert.isFalse(items.some(item => item.content?.title === 'Grand total (known costs)'));
            assert.strictEqual(grid.content.gridSettings.labelSettings.find(label =>
                label.columnId === 'Defender for API').label, 'Defender for API');
            assert.notProperty(grid.content.gridSettings, 'hierarchySettings');
            const formatters = grid.content.gridSettings.formatters;
            assert.includeMembers(formatters.map(formatter => formatter.columnMatch), costColumns);
            assert.isFalse(formatters.some(formatter =>
                formatter.columnMatch === 'Cloud' && formatter.formatter === 5), groupName);
            ['Unpriced serverless inputs', 'Unpriced API subscriptions'].forEach(column => {
                assert.strictEqual(formatters.find(formatter =>
                    formatter.columnMatch === column)?.formatter, 5, `${groupName}: ${column}`);
            });
            formatters.forEach(formatter => {
                assert.notProperty(formatter.formatOptions || {}, 'aggregation');
                if (formatter.numberFormat?.options?.style === 'currency') {
                    assert.isAtLeast(formatter.numberFormat.options.maximumFractionDigits, 4);
                }
            });
            costColumns.forEach(column => {
                const format = formatters.find(formatter => formatter.columnMatch === column);
                assert.deepInclude(format.formatOptions.thresholdsGrid,
                    { operator: 'is Empty', representation: 'Blank', text: '' }, `${groupName}: ${column}`);
                assert.strictEqual(format.formatOptions.thresholdsGrid.find(rule =>
                    rule.operator === 'Default').text, '{0}', `${groupName}: ${column}`);
            });
            assert.include(items.find(item => item.name === 'Known cost completeness').content.json,
                'unresolved Defender for API plans are excluded');
            assert.notInclude(items.find(item => item.name === 'Known cost completeness').content.json,
                'unpriced columns');

        });
    });

    it('retains known costs and flags subscriptions when their API plan is unresolved', () => {
        ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
            const items = workbook.items.find(item => item.name === groupName).content.items;
            const tenant = groupName === 'tenantGroup';
            const source = items.find(item => item.name === (tenant ? 'pricing grid - tenant' : 'pricing grid'));
            assert.include(source.content.query, 'coalesce(defenderForApiCost, 0.0)');
            assert.include(source.content.query, 'iff(isnull(defenderForApiCost), "Unpriced", "")');

            const detail = items.find(item => item.name === (tenant
                ? 'pricing grid with total - tenant' : 'pricing grid with total hidden')).content;
            const apiFormat = detail.gridSettings.formatters.find(formatter =>
                formatter.columnMatch === 'defenderForApiCost');
            assert.deepInclude(apiFormat.formatOptions.thresholdsGrid,
                { operator: 'is Empty', representation: 'Blank', text: '' });
            assert.strictEqual(apiFormat.formatOptions.thresholdsGrid.find(rule =>
                rule.operator === 'Default').text, '{0}');
            const columns = JSON.parse(detail.query).projectRename;
            assert.include(columns.map(column => column.mergedName), 'defenderForApiKnownCost');
            assert.notInclude(columns.map(column => column.mergedName), 'ApiEstimateStatus');
            const expression = columns.find(column => column.mergedName === 'Total for subscription')
                .newItemData[0].criteriaContext.resultVal;
            assert.include(expression, '["defenderForApiKnownCost"]');
            assert.notInclude(expression, '["defenderForApiCost"]');
            const labels = detail.gridSettings.labelSettings;
            assert.notInclude(labels.map(label => label.columnId), 'ApiEstimateStatus');
            assert.strictEqual(labels.find(label => label.columnId === 'defenderForApiCost').label,
                'Microsoft Defender for API');

            const query = items.find(item => item.name === 'pricing grid sum').content.query;
            const totalExpression = /\| extend GrandTotal=([^\r\n]+)/.exec(query)[1];
            const evaluate = values => totalExpression.split('+').reduce((total, term) => {
                const coalesced = /^coalesce\((\w+),0\.0\)$/.exec(term);
                const name = coalesced ? coalesced[1] : term;
                assert.property(values, name);
                const value = coalesced ? values[name] ?? 0 : values[name];
                return total === null || value === null ? null : total + value;
            }, 0);
            const costs = {
                DefenderCSPM: 10, ARM: 20, KeyVault: 0, API: null, Servers: 30,
                AppServices: 0, SQLDatabases: 0, OSSDBs: 0, Storage: 0, Containers: 0,
            };
            assert.strictEqual(evaluate(costs), 60);
            assert.strictEqual(evaluate({ ...costs, API: 0 }), 60);
            assert.strictEqual(evaluate({ ...costs, API: 5 }), 65);
            assert.include(query, 'api_missing=countif(isnull(API))');
            assert.include(query, "['Unpriced API subscriptions']=api_missing");
            assert.include(query, 'iff(api_missing>0 and azure_sum_API==0,real(null),azure_sum_API)');
            ['aws pricing grid sum', 'gcp pricing grid sum'].forEach(name => {
                assert.include(items.find(item => item.name === name).content.query,
                    "['Unpriced API subscriptions'] = long(null)");
            });
        });
    });

    ['subscriptionGroup', 'tenantGroup'].forEach(groupName => {
        const items = workbook.items.find(item => item.name === groupName).content.items;
        const find = name => items.find(item => item.name === name);
        const tenant = groupName === 'tenantGroup';

        it(`${groupName} defaults serverless to included and preserves the CSPM subtotal`, () => {
            const setup = find('Scope and plan setup');
            assert.strictEqual(setup.content.loadType, 'always');
            assert.isTrue(setup.content.exportParameters);
            const setupItems = setup.content.items;
            const apiIndex = setupItems.findIndex(item => item.name === 'Defender for APIs inclusion');
            const controls = setupItems.find(item => item.name === 'CSPM serverless controls');
            assert.strictEqual(setupItems[apiIndex + 1], controls);
            controls.content.parameters.forEach(parameter => {
                assert.strictEqual(parameter.value, '1');
                assert.strictEqual(JSON.parse(parameter.jsonData).find(option => option.selected).value, '1');
            });
            const grid = find(tenant ? 'pricing grid - tenant' : 'pricing grid').content.query;
            assert.include(grid, 'SLPKnown / 8.0');
            assert.include(grid, 'SLCKnown / 2.0');
            assert.include(grid, 'CspmEstimatedPriceFull = coalesce(todouble(CspmEstimatedPriceFull), 0.0) + ServerlessKnownCost');
            assert.include(grid, 'ServerlessEstimateStatus = iff(SLPMissing + SLCMissing > 0, "Incomplete", "")');
            assert.include(grid,
                'ServerlessProtectionBillableUnits = SLPKnown / 8.0, ServerlessContainersBillableUnits = SLCKnown / 2.0');
            const visible = find(tenant ? 'pricing grid with total - tenant' : 'pricing grid with total hidden').content;
            const columns = JSON.parse(visible.query).projectRename;
            assert.includeMembers(columns.map(column => column.mergedName),
                ['Defender CSPM', 'ServerlessProtectionCost', 'ServerlessContainersCost']);
            ['ServerlessProtection', 'ServerlessContainers'].forEach(component => {
                const costColumn = `${component}Cost`;
                const unitsColumn = `${component}BillableUnits`;
                assert.include(columns.map(column => column.mergedName), unitsColumn);
                const formatter = visible.gridSettings.formatters.find(f => f.columnMatch === costColumn);
                assert.include(formatter.formatOptions.thresholdsGrid.find(rule =>
                    rule.operator === 'Default').text, `["${unitsColumn}"] billable units`);
            });
            const total = columns.find(column => column.mergedName === 'Total for subscription');
            const expression = total.newItemData[0].criteriaContext.resultVal;
            assert.include(expression, '["Defender CSPM"]');
            assert.notInclude(expression, 'ServerlessProtectionCost');
            assert.notInclude(expression, 'ServerlessContainersCost');
        });

        it(`${groupName} keeps unavailable AWS inventory distinct from a zero cost`, () => {
            const source = find(tenant ? 'aws pricing grid - tenant' : 'aws pricing grid').content.query;
            assert.include(source, 'ServerlessProtectionCost = real(null), ServerlessContainersCost = real(null)');
            assert.include(source, 'ServerlessUnpricedInputs = SLPMissing + SLCMissing');
            const grid = find(tenant ? 'aws pricing grid with total - tenant' : 'aws pricing grid with total hidden').content;
            const format = grid.gridSettings.formatters.find(f => f.columnMatch === 'Defender CSPM');
            assert.strictEqual(format.formatOptions.thresholdsGrid[0].thresholdValue, '0');
            assert.isAtLeast(format.numberFormat.options.maximumFractionDigits, 4);
            assert.include(find('aws pricing grid sum').content.query,
                "['Unpriced serverless inputs'] = tolong(aws_sum_ServerlessUnpricedInputs)");
        });

        it(`${groupName} omits serverless estimate status from cost grids`, () => {
            const grids = items.filter(item => item.name.includes('pricing grid with total'));
            assert.lengthOf(grids, 3);
            grids.forEach(item => {
                const content = item.content;
                const columns = JSON.parse(content.query).projectRename.map(column => column.mergedName);
                assert.notInclude(columns, 'ServerlessEstimateStatus', item.name);
                assert.notInclude(columns, 'ServerlessUnpricedInputs', item.name);
                assert.notInclude(content.gridSettings.labelSettings.map(label => label.label),
                    'Serverless estimate status', item.name);
            });
            const serverless = find('Environment-priced serverless CSPM estimates').content.items[0].content.items;
            const guidance = serverless.find(item => item.name === 'Serverless inventory and known-total guidance');
            assert.notInclude(guidance.content.json, 'unpriced serverless inputs in Known costs by cloud');
            const details = serverless.find(item => item.name === 'Serverless protection cost breakdown');
            assert.include(details.content.query, 'UnpricedInputs > 0');
        });

        it(`${groupName} shows separate serverless resource cost breakdowns`, () => {
            const estimates = find('Environment-priced serverless CSPM estimates').content.items[0];
            assert.strictEqual(estimates.name, 'Serverless CSPM estimates');
            assert.notInclude(estimates.content.items.map(item => item.name), 'Serverless resource detail options');
            [
                ['protection', 'serverlessProtection', '8.0'],
                ['containers', 'serverlessContainers', '2.0'],
            ].forEach(([component, parameter, divisor]) => {
                const details = estimates.content.items.find(item => item.name === `Serverless ${component} cost breakdown`);
                assert.strictEqual(details.conditionalVisibility.parameterName, parameter);
                assert.strictEqual(details.conditionalVisibility.value, '1');
                assert.include(details.content.query, `| where Component == "${component}"`);
                assert.include(details.content.query, `Quantity / ${divisor} * todouble({price_cspm}) * {discountToMultiplyVal}`);
                assert.include(details.content.query, 'iff(isnull(Quantity), real(null)');
                assert.include(details.content.query, 'Runtime/inventory quantity unavailable');
                assert.include(details.content.gridSettings.labelSettings.map(label => label.columnId), 'EstimatedMonthlyCost');
            });
            assert.notInclude(JSON.stringify(estimates), 'showServerlessResourceDetails');
        });

        it(`${groupName} uses configured scanning settings and separates associated charges`, () => {
            const storage = find('Environment-priced Defender for Storage estimate').content.items[0];
            assert.strictEqual(storage.conditionalVisibility.parameterName, 'azureIsStorage');
            const steps = storage.content.items;
            const guidance = steps.find(item => item.name === 'Defender for Storage cost guidance').content.json;
            assert.include(guidance, 'not included');
            const metrics = steps.find(item => item.name === 'Shared activity metrics');
            assert.deepEqual(metrics.conditionalVisibility, {
                parameterName: 'storageEstimateAccounts', comparison: 'isNotEqualTo',
            });
            assert.strictEqual(metrics.content.resourceParameter, 'storageEstimateAccounts');
            assert.strictEqual(metrics.content.metrics.length, 4);
            assert.strictEqual(metrics.content.metrics.find(metric => metric.columnName === 'eventgrid').metric,
                'microsoft.storage/storageaccounts/blobservices-Transaction-Transactions');
            [
                ['microsoft.storage/storageaccounts/blobservices-Transaction-Transactions', 'Blob transactions', 0],
                ['microsoft.storage/storageaccounts/fileservices-Transaction-Transactions', 'File transactions', 0],
                ['microsoft.storage/storageaccounts/blobservices-Transaction-Ingress', 'Blob ingress', 2],
                ['eventgrid', 'Event Grid events', 0],
            ].forEach(([column, label, unit]) => {
                const format = metrics.content.gridSettings.formatters.find(f => f.columnMatch === column);
                assert.notProperty(format.formatOptions || {}, 'customColumnWidthSetting');
                assert.strictEqual(format.numberFormat.unit, unit);
                assert.strictEqual(metrics.content.gridSettings.labelSettings.find(l => l.columnId === column).label, label);
            });
            assert.strictEqual(metrics.content.gridSettings.formatters.find(
                formatter => formatter.columnMatch === 'eventgrid Timeline').formatter, 5);
            const comparison = steps.find(item => item.name === 'Storage cost estimates');
            [
                ['EstimatedMonthlyTransactions', 'Est. transactions/mo', 0],
                ['OverageTransactions', 'Overage transactions', 0],
                ['StorageAccountCost', 'Account cost/mo', 17],
                ['OverageFee', 'Est. overage cost/mo', 17],
                ['EstimatedMonthlyCost', 'Activity cost/mo', 17],
                ['EstimatedMonthlyUploadedBytes', 'Est. upload/mo', 2],
                ['Estimated malware scanning cost', 'Est. scan cost/mo', 17],
            ].forEach(([column, label, unit]) => {
                const format = comparison.content.gridSettings.formatters.find(f => f.columnMatch === column);
                assert.notProperty(format.formatOptions || {}, 'customColumnWidthSetting');
                assert.strictEqual(format.numberFormat.unit, unit);
                assert.strictEqual(comparison.content.gridSettings.labelSettings.find(l => l.columnId === column).label, label);
            });
            const columns = JSON.parse(comparison.content.query).projectRename;
            assert.notInclude(columns.map(column => column.mergedName), 'Metrics status');
            assert.notInclude(comparison.content.gridSettings.formatters.map(formatter => formatter.columnMatch),
                'Metrics status');
            assert.notInclude(comparison.content.gridSettings.labelSettings.map(label => label.columnId),
                'Metrics status');
            const formula = name => columns.find(column => column.mergedName === name)
                .newItemData.at(-1).criteriaContext.resultVal;
            assert.notInclude(JSON.stringify(steps), 'storageEstimateScanningCapGB');
            const scanningSettings = steps.find(item => item.name === 'Storage scanning configuration');
            assert.include(scanningSettings.content.query, 'type =~ "microsoft.security/pricings"');
            assert.include(scanningSettings.content.query, 'name =~ "StorageAccounts"');
            assert.include(scanningSettings.content.query, 'OnUploadMalwareScanning');
            assert.include(scanningSettings.content.query, 'CapGBPerMonthPerStorageAccount');
            assert.include(scanningSettings.content.query, 'isEnabled');
            assert.include(scanningSettings.content.query, 'StorageSubPlan =~ "DefenderForStorageV2", "applicable"');
            assert.include(scanningSettings.content.query, '"not applicable"');
            assert.include(scanningSettings.content.query, '"Unknown - storage plan not reported"');
            assert.notMatch(scanningSettings.content.query, /\blet\s+\w+\s*=/i);
            assert.include(scanningSettings.content.query, '| join kind=leftouter (');
            assert.include(scanningSettings.content.query, '| where id in~ ({storageEstimateAccounts})');
            assert.include(scanningSettings.content.query,
                'Extensions = array_concat(properties.extensions, dynamic([{}]))');
            assert.include(scanningSettings.content.query, 'take_anyif(tostring(Extension.isEnabled)');
            assert.include(scanningSettings.content.query,
                'take_anyif(tostring(Extension.additionalExtensionProperties.CapGBPerMonthPerStorageAccount)');
            assert.include(scanningSettings.content.query, 'ConfiguredScanningCapGB = todouble(ConfiguredScanningCapGB)');
            assert.include(scanningSettings.content.query, 'DefenderForStorageV2');
            assert.notInclude(scanningSettings.content.query, 'id matches regex');
            const picker = steps.find(item => item.name === 'Defender for Storage planning parameters')
                .content.parameters.find(parameter => parameter.name === 'storageEstimateAccounts');
            assert.deepEqual(picker.value, ['value::all']);
            assert.notProperty(picker, 'defaultValue');
            assert.exists(steps.find(item => item.name === 'Storage selection required'));
            assert.strictEqual(steps.find(item => item.name === 'Storage cost estimates')
                .conditionalVisibility.parameterName, 'storageEstimateAccounts');
            const billableScan = columns.find(column => column.mergedName === 'Estimated billable scanning GB')
                .newItemData.map(entry => entry.criteriaContext);
            assert.include(billableScan.map(rule => rule.operator), 'Default');
            assert.isTrue(billableScan.some(rule => rule.leftOperand === 'Malware scanning enabled'
                && rule.rightVal === 'false' && rule.resultVal === '0'));
            assert.isTrue(billableScan.some(rule => rule.leftOperand === 'Configured scanning cap GB/month'
                && rule.operator === 'is Empty'));
            const unknownScanState = billableScan.find(rule => rule.leftOperand === 'Malware scanning enabled'
                && rule.operator === '!=');
            assert.strictEqual(unknownScanState.resultValType, 'static');
            assert.strictEqual(unknownScanState.resultVal, '');
            const scanningFormat = comparison.content.gridSettings.formatters.find(formatter =>
                formatter.columnMatch === 'Malware scanning enabled');
            assert.strictEqual(scanningFormat.formatter, 5);
            const configurationFormat = comparison.content.gridSettings.formatters.find(formatter =>
                formatter.columnMatch === 'Scanning configuration status');
            assert.strictEqual(configurationFormat.formatter, 5);
            assert.notInclude(comparison.content.gridSettings.labelSettings.map(label => label.columnId),
                'Malware scanning enabled');
            assert.notInclude(comparison.content.gridSettings.labelSettings.map(label => label.columnId),
                'Scanning configuration status');
            assert.include(formula('EstimatedMonthlyTransactions'), '30');
            const overage = columns.find(column => column.mergedName === 'OverageTransactions').newItemData;
            assert.strictEqual(overage.find(entry => entry.criteriaContext.operator === '>=').criteriaContext.rightVal, '73000000');
            assert.include(overage.find(entry => entry.criteriaContext.operator === '>=').criteriaContext.resultVal, '73000000');
            assert.include(formula('StorageAccountCost'), '{price_storage}');
            assert.include(formula('OverageFee'), '{price_storageOverage} * {discountToMultiplyVal}');
            assert.include(formula('Estimated malware scanning cost'), '{price_storageScan} * {discountToMultiplyVal}');
            assert.include(formula('EstimatedMonthlyGigaBytes'), '1073741824');

            const indexMetrics = steps.find(item => item.name === 'Index tag metrics');
            assert.strictEqual(indexMetrics.content.resourceParameter, 'storageEstimateAccounts');
            assert.strictEqual(indexMetrics.content.metrics[0].columnName, 'indextags');
            const scanning = steps.find(item => item.name === 'Malware Protection Associated Costs');
            assert.deepEqual(scanning.conditionalVisibilities, [
                { parameterName: 'storageEstimateAccounts', comparison: 'isNotEqualTo' },
                { parameterName: 'pricingEnvironment', comparison: 'isEqualTo', value: 'commercial' },
            ]);
            const scanningQuery = JSON.parse(scanning.content.query);
            assert.deepEqual(scanningQuery.merges.map(merge => [merge.leftTable, merge.rightTable]),
                [['Shared activity metrics', 'Index tag metrics']]);
            const scanningColumns = scanningQuery.projectRename;
            assert.notInclude(scanningColumns.map(column => column.mergedName), 'Metrics status');
            assert.notInclude(scanning.content.gridSettings.formatters.map(formatter => formatter.columnMatch),
                'Metrics status');
            assert.notInclude(scanning.content.gridSettings.labelSettings.map(label => label.columnId),
                'Metrics status');
            assert.includeMembers(scanningColumns.map(column => column.mergedName), [
                'Event Grid Associated Cost', 'Read Operations Associated Cost',
                'Index Tags Associated Cost', 'Total Estimated Associated Cost',
            ]);
            assert.include(JSON.stringify(scanningColumns), '0.60');
            assert.include(JSON.stringify(scanningColumns), '0.005');
            assert.include(JSON.stringify(scanningColumns), '0.03');
            assert.include(guidance, 'not live Azure Retail Prices API results');
            assert.include(guidance, 'Event Grid is gross');
        });

        it(`${groupName} reports trial status by subscription and workload`, () => {
            const trials = find('Defender plan trial availability');
            const table = trials.content.items.find(item =>
                item.name === 'Trial availability by subscription and workload');
            const query = table.content.query;
            assert.include(query, 'freeTrialRemainingTime');
            assert.notInclude(query, 'EnablementTime');
            assert.include(query, 'TrialDaysValue == 0.0, "No time remaining"');
            assert.include(query, 'Available - remaining time reported');
            assert.include(query, 'Unknown - verify in portal');
            assert.include(query, 'not(TrialDurationValid) or TrialDaysValue > 30.0');
            assert.include(query, 'TrialDaysRemaining = iff(TrialAvailability != "Unknown - verify in portal", TrialDaysValue, real(null))');
            assert.notInclude(query, 'TrialDaysElapsed');
            const isoPattern = new RegExp(/TrialIso matches regex @"([^"]+)"/.exec(query)[1]);
            const days = value => {
                if (value !== '00:00:00' && (!isoPattern.test(value) || ['P', 'PT'].includes(value) || value.endsWith('T'))) return null;
                const part = pattern => Number((value.match(pattern) || [])[1] || 0);
                const result = part(/([0-9]+)D/) + part(/([0-9]+)H/) / 24
                    + part(/([0-9]+)M/) / 1440 + part(/([0-9]+([.][0-9]+)?)S/) / 86400;
                return result <= 30 ? result : null;
            };
            [['P30D', 30], ['PT0S', 0], ['P1DT12H', 1.5], ['PT90M', 0.0625],
                ['P1DT', null], ['invalid', null], ['P31D', null]].forEach(([value, expected]) => {
                assert.strictEqual(days(value), expected, value);
            });
            const formats = table.content.gridSettings.formatters;
            const subscriptionLink = formats.find(format => format.columnMatch === 'SubscriptionId');
            assert.strictEqual(subscriptionLink.formatter, 1);
            assert.strictEqual(subscriptionLink.formatOptions.linkTarget, 'OpenBlade');
            assert.deepEqual(subscriptionLink.formatOptions.bladeOpenContext, {
                bladeName: 'PolicyPricingWithBundlesBlade',
                extensionName: 'Microsoft_Azure_Security',
                bladeParameters: [{ name: 'subscriptionId', source: 'column', value: 'SubscriptionId' }],
            });
            assert.include(query, 'SubscriptionId = subscriptionId');
            assert.deepInclude(table.content.gridSettings.labelSettings,
                { columnId: 'SubscriptionId', label: 'Subscription ID' });
            const status = formats.find(format => format.columnMatch === 'PlanStatus');
            assert.deepInclude(status.formatOptions.thresholdsGrid, {
                operator: '==', thresholdValue: 'Enabled', representation: 'green', text: 'Enabled',
            });
            assert.deepInclude(status.formatOptions.thresholdsGrid, {
                operator: '==', thresholdValue: 'Disabled', representation: 'red', text: 'Disabled',
            });
            const remainingFormat = formats.find(item => item.columnMatch === 'TrialDaysRemaining');
            assert.strictEqual(remainingFormat.formatter, 4);
            assert.strictEqual(remainingFormat.formatOptions.min, 0);
            assert.strictEqual(remainingFormat.formatOptions.max, 30);
            assert.notInclude(formats.map(item => item.columnMatch), 'TrialDaysElapsed');
            assert.notInclude(table.content.gridSettings.labelSettings.map(item => item.columnId),
                'TrialDaysElapsed');
            assert.notInclude(table.content.gridSettings.labelSettings.map(item => item.columnId),
                'EnablementTime');
            assert.deepInclude(table.content.gridSettings.labelSettings,
                { columnId: 'TrialDaysRemaining', label: 'Trial days remaining' });
            assert.include(query, 'storageaccounts');
            assert.include(query, 'opensourcerelationaldatabases');
            assert.include(query, 'containerregistry');
            assert.include(query, 'WorkloadKey == "virtualmachines" and SubPlan =~ "P1", "Plan 1 (P1)"');
            assert.include(query, 'WorkloadKey == "virtualmachines" and SubPlan =~ "P2", "Plan 2 (P2)"');
            [1, 2, 3, 4, 5].forEach(plan => {
                assert.include(query, `WorkloadKey == "api" and SubPlan =~ "P${plan}"`);
                assert.include(query, `{retailPricing:$.apiPlanning.entitlements.p${plan}}`);
            });
            assert.include(query, 'SubPlan =~ "PerStorageAccount", "Per storage account"');
            assert.include(query, 'SubPlan =~ "PerTransaction", "Per transaction"');
            assert.include(query, 'isempty(SubPlan), ""');
            assert.include(query, '    SubPlan)\n| project');
            assert.deepInclude(table.content.gridSettings.labelSettings,
                { columnId: 'SubPlanDisplay', label: 'Sub-plan details' });
            assert.notMatch(query, /\blet\s+\w+\s*=/i);
            assert.notInclude(query, 'datatable(');
            assert.include(query, '| mv-expand WorkloadItem = Workloads');
            assert.lengthOf(query.match(/\|\s*join\b/gi) || [], 1);
            assert.include(trials.content.items[0].content.json, 'AWS trials are per account');
            assert.include(trials.content.items[0].content.json, 'GCP trials per project');
            assert.include(trials.content.items[0].content.json, 'usage limits can end a trial sooner');
            if (tenant) {
                assert.deepEqual(table.content.crossComponentResources, ['value::tenant']);
            } else {
                assert.deepEqual(table.content.crossComponentResources, ['{Subscriptions}']);
            }
        });

        it(`${groupName} applies the corresponding database meter to each database type`, () => {
            const query = find(tenant ? 'pricing grid - tenant' : 'pricing grid').content.query;
            assert.include(query, 'sumif(ossDatabaseCount, type startswith "microsoft.dbformysql/")');
            assert.include(query, 'coalesce(MySqlCount, 0) * todouble({price_mysql})');
            assert.include(query, 'coalesce(PostgresCount, 0) * todouble({price_postgresql})');
            assert.include(query, 'coalesce(MariaCount, 0) * todouble({price_mariadb})');
        });
    });
});

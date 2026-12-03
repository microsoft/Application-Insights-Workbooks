# Defender for Cloud Estate workbook

[DefenderForCloudEstate.workbook](./DefenderForCloudEstate.workbook) brings posture, coverage, attack-path investigation, remediation, findings, and regulatory compliance into one read-only workbook. The standalone source workbooks remain available.

Select subscriptions once at the top. **Security posture** shows reported Secure Score scopes, DevOps connectors, and recommendation state mix. **Coverage** opens the Azure, AWS, GCP, GitHub, JFrog, Azure DevOps, and Docker Hub coverage views, with additional subscription CSPM diagnostics available on demand. **Attack paths** contains risk and entity drilldowns; **Remediation** and **Findings** provide recommendation and finding investigations. **Regulatory compliance** contains overview, workloads, controls, configuration, and opt-in history views. Coverage and compliance are explicitly loaded after selecting their tabs.

**Additional information** is on by default and controls the optional CSPM and coverage walkthroughs. Compliance configuration and history have their own controls. Headings, selection prompts, and no-data messages remain visible when optional information is off.

Secure Score is shown at its reported scope, not calculated for a connector. Plan settings and connector offerings are reported configuration, not proof of protection or scanning success. Recommendation and finding charts count records, not distinct resources. Missing data can reflect scope, access, unsupported fields, or reporting delays; it does not establish a healthy or disabled state.

For attack paths, select risk, type, and instance cards to investigate. The entity table links to a resource only when its Azure resource ID is reported. Select an entity to see active alerts matched by exact resource ID, not name; the alert list is limited to 250 and local search filters only returned rows. Findings and other inventories also contain bounded lists and display scope and limit guidance in their respective sections. The workbook never makes assignments or changes Defender settings.

## Source snapshots

- Defender CSPM: [#3258](https://github.com/microsoft/Application-Insights-Workbooks/pull/3258), including the in-progress local checkpoint `e73df3eed7c7d72d0d7077eb0b3ee1c941a8f38b`. The standalone PR is being finished separately.
- Coverage: [#3254](https://github.com/microsoft/Application-Insights-Workbooks/pull/3254), revision `537b31dfbb87bc1a0fe9d76765921f1e7524b5d6`.
- Regulatory compliance: [Azure/Microsoft-Defender-for-Cloud#1069](https://github.com/Azure/Microsoft-Defender-for-Cloud/pull/1069), revision `0918273dafc17f79709678884adadde2016a8667`.

The source repositories use the MIT license; the copyright and permission notice is in the repository [LICENSE](../../../LICENSE). Source workbooks are snapshots, so later changes to their separate PRs are not automatically incorporated.

## Validation

From the repository root:

```shell
npm test -- test/defenderCloudEstate.test.js test/jsonValidationTest.js --grep "Defender for Cloud Estate|Validating Workbooks" --timeout 30000
```

Use the [testing guide](../../../Documentation/Testing.md) to import the workbook in Advanced Mode. Test subscription changes across all sections, on-demand loading, information toggles, risk and entity selection, resource/alert links, coverage provider and connector drilldowns, and compliance scope, controls, and history. Access, available data, and supported capabilities vary by tenant. Do not publish tenant findings or resource identifiers in screenshots.

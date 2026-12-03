# Defender CSPM workbook

[DefenderCSPM.workbook](./DefenderCSPM.workbook) is the native Defender CSPM gallery template. It retains the secure-score overview, attack-path investigation, and attack-path remediation views, and adds complete subscription-level configuration diagnostics and broader findings views.

The subscription overview defaults to **Secure Score ascending** (lowest scores first), with full-width percentage bars and a readable attack-path risk breakdown. The attack-path total and risk breakdown use the same correlation-ID grouping, falling back to attack-path ID or name, and include supported paths with a reported risk level. Each group uses its highest reported eligible risk level. Type cards count reported instances instead; entity-type bars count distinct reported name/type pairs, not necessarily distinct Azure resources.

Single-item drilldowns use selectable cards instead of grid checkboxes. Select one attack-path type, instance, recommendation, finding group, or record; selecting another replaces it. The type search filters all returned attack-path types. Clear links reset attack-path, recommendation, and finding-group selections. The unselected state shows instructions rather than an unset-parameter error.

## Settings page order

The **Defender CSPM** tab shows plan configurations followed by eight compact **Settings & monitoring** tables, one per component. Each panel shows just **Subscription** and its color-coded **Status**. The first four panels form the first row and the remaining four form the second row. Read left to right, then down, to follow the Defender CSPM Settings page:

| Order | Settings component | Extension API name |
| --- | --- | --- |
| 1 | Agentless scanning for machines | `AgentlessVmScanning` |
| 2 | Kubernetes API access | `AgentlessDiscoveryForKubernetes` |
| 3 | Registry access | `ContainerRegistriesVulnerabilityAssessments` |
| 4 | Sensitive data discovery | `SensitiveDataDiscovery` |
| 5 | Cloud Infrastructure and Entitlements Management (CIEM) | `EntraPermissionsManagement` |
| 6 | API Security Posture Management | `ApiPosture` |
| 7 | Serverless protection | `AgentlessServerlessPosture` |
| 8 | Serverless containers | `ServerlessContainers` |

Each Settings panel uses subscription-level `CloudPosture` configurations only. Each selected Azure subscription remains in every panel even when its plan or extension settings are missing. Settings on shared plans such as Servers, Containers, or Storage cannot turn a disabled CSPM setting green. Resource-level pricing overrides are excluded.

Only an explicit enabled value under a Standard plan is green. Disabled plans, failed or unrecognized enablement operations, conflicting declarations, missing extensions, missing plans, and unknown values have distinct states. **CIEM** is the compact panel title for Cloud Infrastructure and Entitlements Management.

The compact plan table shows the reported subscription-level CloudPosture status and provider-reported resource coverage without duplicating the eight component panels. Partial coverage can indicate resource-level overrides; it is not proof of scanning health. Select **Show all Defender plans and subplans** for the separate inventory of every reported subscription-level pricing plan. Pricing tier, subplan, and reported resource coverage remain separate fields; a stale paid subplan cannot make a Free plan appear enabled. Missing plan configurations are not assumed to be disabled.

Select **Show advanced extension diagnostics** below the panels to load the raw extension inventory. The action updates an initially false hidden global parameter so it can hide itself while revealing the inventory query. Reopening the template starts with diagnostics hidden. This detail stays hidden until requested and preserves source plans, subplans, exclusions, additional configuration, operation details, and every emitted extension name, including capabilities beyond the eight-component layout. Raw enablement is not proof of effective coverage.

The compact diagnostic table shows source plan, tier, extension, raw enablement, reported-field availability, and **Inspect reported extension**. That link opens the complete returned extension JSON in a details pane. A plan with no extensions still has one **No extensions reported** row; an emitted entry without a name is labelled **Name not reported**. Missing raw enablement remains **Not reported**. Boolean `false`, empty `{}` objects, and `[]` arrays are retained.

Subplan, additional settings, and operation results are optional pricing API fields, not scanning-health indicators. Missing subplans are labelled **Optional field not supplied**, rather than guessed. Absent settings and operation results are labelled **No additional settings supplied** and **No operation result supplied**; an absent operation code is never assumed to be Succeeded. **Not applicable** applies only to extension fields on a plan with no extensions. These optional columns are hidden in the compact grid but retained in **Export to CSV**, together with the source pricing resource ID and complete extension JSON. To investigate a discrepancy, compare that pricing resource with [Pricings - Get](https://learn.microsoft.com/rest/api/defenderforcloud/pricings/get) and Environment settings in Defender for Cloud; the workbook cannot recover fields that Resource Graph did not return. The grid remains capped at 1,000 rows. A raw True value on a Free plan is not paid coverage.

## Remediation and governance

The **Recommendation status** cards export only the selected recommendation key, not a JSON array containing every affected resource ID. Their counts cover all matching unhealthy resources linked to attack-path recommendation keys. The affected-resource query runs only after a selection, filters assessments by that key and the current subscriptions, and retrieves the first 250 resources in stable ID order before joining governance assignments. Narrow subscriptions for larger recommendations. This avoids oversized selection parameters and the previous resource-by-resource array expansion. An assignment without a due date is labelled **No due date**, not on time.

Governance tables have actionable empty-state messages. They inspect explicit `$.AssessmentKey` / `In` conditions in the first condition of the first condition set, not every possible rule expression, exclusion, or inherited scope. They must not be interpreted as proof that no governance rule applies. Use resource-level assignment status and the Defender for Cloud Governance view for authoritative investigation.

## Findings

The **All findings** tab queries both Resource Graph assessment types:

- `microsoft.security/assessments`: all reported recommendation types, including newer individual vulnerability recommendations.
- `microsoft.security/assessments/subassessments`: detailed-finding types and their parent recommendation keys.

Neither table uses a fixed recommendation-ID or title list, nor does it exclude non-Azure records or healthy, not-applicable, or unknown statuses. Records from connected clouds are included when Defender for Cloud publishes them at the selected subscription scopes. Findings are not attributed to an extension by guessing from recommendation titles.

The server-side status selector defaults to all states and can select unhealthy, healthy, not-applicable, or other/unknown records exactly. The server-side findings search matches the reported ID and properties. For example, narrow by a resource ID, recommendation name, or vulnerability identifier. The separate **Search all group names** box sits directly above the group inventory and searches names before the 1,000-group display limit. Clear it to browse the largest groups again. All text parameters use the workbook `escape` formatter. Search boxes in the optional record tables filter only rows already returned.

### Compact lists and selected-record context

Select one finding-group card to drill into matching recommendation and detailed-finding records. Groups combine records with the same reported display name and show their counts by record type; a group can contain more than one recommendation key. The inventory shows at most 1,000 groups, with a count and a warning when more match. Search group names or narrow the server-side filters to find omitted groups. Each selected-group card list shows the first 100 records in a stable order; narrow subscriptions, status, or server-side findings search to investigate additional records. Optional on-demand tables retain sortable columns for those same records, without selection checkboxes. Large raw metadata, risk, resource-detail, and additional-data objects are not included in every card.

Select a recommendation or detailed-finding card to load its complete reported context below that list. Each context query is scoped to the selected record ID, the selected subscriptions, and the same server-side status/search filters, and retrieves at most one source record. Its fields are displayed vertically as a **Detail / Reported value** sheet: name, status, severity, risk, description, complete remediation, affected resource, dates, subscription, record ID, portal link, and complete properties. **Click a reported value** to read or copy it in the details pane, without horizontally scrolling through a wide single-row grid.

**Complete record properties (JSON)** contains the entire reported `properties` object, including scanner-specific fields and all nested metadata/status/risk/resource/additional data. **Export to CSV** exports the 13 detail/value rows, including complete remediation and JSON, rather than a single wide record. A stale selection that no longer matches the server-side filters returns no record rather than unrelated data. Selection prompts remain visible until a card is chosen. A recommendation need not have child subassessments: its own description and remediation are still available in this sheet.

Recommendation severity uses metadata first, then `additionalData.Severity` and `additionalData.severity`, so individual SQL recommendations retain their reported severity. Remediation uses the reported metadata and SQL additional-data fallbacks. Cards show a labelled **512-character preview** and a truncation flag; complete remediation remains in selected context and is included in its export. The reported `status.firstEvaluationDate` is exposed as **First evaluated (UTC)** in cards, tables, and context. Table date renderers use UTC; cards, detail sheets, and CSVs use source UTC datetime strings, avoiding browser-local conversion. Reported generation times are also shown where available; missing dates remain empty rather than being inferred.

### Completeness and interpretation

- Record-type totals, four state-count tiles, the overall state pie, and the state-by-type chart cover the entire server-side scope and search, before selecting a group. The overall pie combines recommendation and detailed-finding records; it is not a count of distinct resources. Zero states and both record types remain visible in the count tiles. The assessment-status filter also filters these charts.
- The selected-group completeness message separately counts matching records and warns when either list exceeds 100. These are bounded lists, not a complete paginated export. Narrow subscriptions, assessment status, or server-side search when more records match.
- Each Settings panel has one row per selected Azure subscription and displays at most 1,000 subscriptions. The combined eight-rows-per-subscription table is no longer used. Narrow the scope if a panel or another inventory exceeds its limit.
- No results, a missing extension, or missing severity/risk information does not mean disabled, supported, scanned, or healthy. Verify permissions, scope, reporting delay, configuration, and product availability.
- These are Resource Graph views, not a complete export of the Cloud Security Graph, API inventory, runtime alerts, or every Defender portal finding. API endpoint sensitive-information details and some serverless vulnerability experiences require the relevant product portal.
- If opening an exported CSV in Excel, cells are limited to 32,767 characters. Verify very long remediation or JSON values against Resource Graph.
- Subscription configuration does not establish multicloud connector configuration, effective resource-level settings, entitlement, or scanning success.
- API sensitive-data insights also require Sensitive data discovery. Full Serverless containers features require Registry access. Some initial discovery takes up to 24 hours. Cloud, region, resource, and hosting-tier support varies.
- Additional data can contain sensitive security context. Review access and content before exporting.

See the current [Defender CSPM component requirements](https://learn.microsoft.com/azure/defender-for-cloud/tutorial-enable-cspm-plan#enable-the-components-of-the-defender-cspm-plan), [API posture and findings](https://learn.microsoft.com/azure/defender-for-cloud/enable-api-security-posture), [serverless protection](https://learn.microsoft.com/azure/defender-for-cloud/serverless-protection), [serverless container posture](https://learn.microsoft.com/azure/defender-for-cloud/posture-for-serverless-containers), and [pricing API](https://learn.microsoft.com/rest/api/defenderforcloud/pricings/list).

## Access and validation

Use an account with Reader access to the selected subscription scopes and permission to read the relevant security resources. The workbook only reads data; changing Defender settings or provisioning Azure resources is not required.

Run the existing repository workbook validators from the repository root:

```shell
npm test -- test/defenderCspm.test.js test/jsonValidationTest.js --grep "Defender CSPM investigation regressions|Validating Workbooks" --timeout 30000
```

Use [the workbook testing guide](../../../Documentation/Testing.md) to import the template through Advanced Mode. Verify all four tabs, subscription selection, the two rows of four Settings panels, per-component missing/disabled states, the advanced diagnostics button and JSON inspection, findings status/search and group drilldown, totals versus list rows, and retained attack-path drilldowns. Check group-name search for a group beyond the initial 1,000, zero-state totals, optional tables, and single-card selection without checkboxes. Test unselected and cleared-selection states, switching between finding groups, an identity recommendation with tens of thousands of affected resources, and an empty governance scope. Check selected detail sheets and full-value panes, including a recommendation with no subassessments. Check that reported timestamps display the source UTC time, including in a non-UTC browser time zone. Check the diagnostic inventory and populated selected-context tables' **Export to CSV** actions and inspect the downloaded fields. Use an appropriately authorized account and do not publish tenant findings or resource identifiers in screenshots.

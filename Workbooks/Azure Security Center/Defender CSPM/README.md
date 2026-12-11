# Defender CSPM workbook

[DefenderCSPM.workbook](./DefenderCSPM.workbook) is the native Defender CSPM gallery template. It retains the secure-score overview, attack-path investigation, and attack-path remediation views, and adds complete subscription-level configuration diagnostics and broader findings views.

The Secure Score table defaults to ascending (lowest scores first) and shows each reported score scope in the final column. Resource scopes retain their resource links; subscription-only and unreported scopes remain text. DevOps connectors are listed separately with the reported environment name under **Cloud** and the connector resource name under **Connector Type**. The **Offering** column shows each reported offering type directly, with one row per offering (up to 2,000 per connector and 1,000 rows in the grid); the optional details link retains the complete reported offerings JSON. Missing offerings remain visible as **Not reported**. An optional repository inventory is also available. The inventory does not calculate a connector-level score; the Secure Score table shows such a scope only if Resource Graph reports it. Connector provisioning and offerings do not establish effective scanning coverage. Repository links are shown only when supplied by the provider.

**Additional information** is on by default and can be turned off at the top. It controls optional walkthrough text; section headings, selection prompts, and no-data messages remain visible.

Single-item drilldowns use selectable cards instead of grid checkboxes. Select one attack-path type, instance, recommendation, finding group, or record; selecting another replaces it. Click a selected attack-path type or instance card again to clear it. The type search filters all returned attack-path types. Separate clear links remain for risk, entity-type, recommendation, and finding-group selections. The unselected state shows instructions rather than an unset-parameter error.

## Attack-path investigation

The attack-path total and risk breakdown use the same correlation-ID grouping, falling back to attack-path ID or name, and include supported paths with a reported risk level. Each group uses its highest reported eligible risk level. Select a risk card to filter the type and instance lists and their selected-path details. Type cards count reported instances instead, so their totals can differ. Each tile list shows at most 100 entries. Search type names or instance IDs and descriptions on the server to find omitted entries; the instance inventory reports when more than 100 match. Changing or clearing an instance also clears its selected entity. If a risk filter hides a selected type, clear the risk filter to find and deselect that type.

Entity-type bars count distinct reported name/type pairs, not necessarily distinct Azure resources. Resource Graph expands up to 2,000 entities per path and up to 2,000 connections for the selected graph. Select a type card to see up to 250 reported entity/path pairs and links to the related attack paths. For an individual selected path, the searchable entity table displays up to 1,000 rows and links directly to Azure resources only when a full Azure resource ID is reported; inspect the entity JSON when it is not. The entity selector shows at most 100 options with a reported internal ID; search names, types, or IDs on the server to find omitted options. Select an entity to list up to 250 active alerts linked by exact Azure resource ID, and open a reported alert link to investigate. Names alone are not used to associate alerts, and an unavailable ID, missing access, or an empty result does not mean there are no alerts. Search in the bounded tables filters returned rows only.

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

The compact plan table shows the reported subscription-level CloudPosture status and provider-reported resource coverage without duplicating the eight component panels. Partial coverage can indicate resource-level overrides; it is not proof of scanning health. Select **Show all Defender plans and subplans** for one row per subscription, with common workloads in columns. Cells show the reported tier, subplan, and coverage when supplied; **Other reported plans** preserves additional workloads. Expand **Show plan details by workload** for the complete row-based inventory. A stale paid subplan cannot make a Free plan appear enabled. Missing plan configurations are not assumed to be disabled.

Select **Show advanced extension diagnostics** below the panels to load the raw extension inventory. The action updates an initially false hidden global parameter so it can hide itself while revealing the inventory query. Reopening the template starts with diagnostics hidden. This detail stays hidden until requested and preserves source plans, subplans, exclusions, additional configuration, operation details, and every emitted extension name, including capabilities beyond the eight-component layout. Raw enablement is not proof of effective coverage.

The compact diagnostic table shows source plan, tier, extension, raw enablement, reported-field availability, and **Inspect reported extension**. That link opens the complete returned extension JSON in a details pane. A plan with no extensions still has one **No extensions reported** row; an emitted entry without a name is labelled **Name not reported**. Missing raw enablement remains **Not reported**. Boolean `false`, empty `{}` objects, and `[]` arrays are retained.

Subplan, additional settings, and operation results are optional pricing API fields, not scanning-health indicators. Missing subplans are labelled **Optional field not supplied**, rather than guessed. Absent settings and operation results are labelled **No additional settings supplied** and **No operation result supplied**; an absent operation code is never assumed to be Succeeded. **Not applicable** applies only to extension fields on a plan with no extensions. These optional columns are hidden in the compact grid but retained in **Export to CSV**, together with the source pricing resource ID and complete extension JSON. To investigate a discrepancy, compare that pricing resource with [Pricings - Get](https://learn.microsoft.com/rest/api/defenderforcloud/pricings/get) and Environment settings in Defender for Cloud; the workbook cannot recover fields that Resource Graph did not return. The grid remains capped at 1,000 rows. A raw True value on a Free plan is not paid coverage.

## Remediation and governance

The **Recommendation status** cards export only the selected recommendation key, not a JSON array containing every affected resource ID. Their counts cover matching unhealthy resources linked to the attack-path recommendation keys that Resource Graph expands. Cards show at most 100 recommendations; search names or keys on the server to find omitted cards. The affected-resource query runs only after a selection, filters assessments by that key, the recommendation search, and the current subscriptions, and retrieves the first 250 resources in stable ID order before joining governance assignments. Its local table search filters only these 250 rows; narrow subscriptions to investigate other resources. **Open in Defender** uses the provider-supplied HTTPS link, adding the scheme to reported portal links when needed; otherwise it opens the filtered recommendation list. The workbook is read-only. This avoids oversized selection parameters and the previous resource-by-resource array expansion. An assignment without a due date is labelled **No due date**, not on time.

The attack-path recommendation and governance-match tables link each recommendation key to the filtered Defender for Cloud Recommendations view. The count in the attack-path recommendation table is affected attack paths, not resources. Governance tables have actionable empty-state messages. They inspect explicit `$.AssessmentKey` / `In` conditions in the first condition of the first condition set, not every possible rule expression, exclusion, or inherited scope. A matching rule in the selected scope is not proof that it applies to a particular resource. Attack-path assessment mappings and rule values are each expanded to at most 2,000 entries per row, so additional keys can be omitted. These views must not be interpreted as proof that no governance rule applies. Use resource-level assignment status and the Defender for Cloud Governance view for authoritative investigation and changes.

## Findings

The **All findings** tab queries both Resource Graph assessment types:

- `microsoft.security/assessments`: all reported recommendation types, including newer individual vulnerability recommendations.
- `microsoft.security/assessments/subassessments`: detailed-finding types and their parent recommendation keys.

Neither table uses a fixed recommendation-ID or title list, nor does it exclude non-Azure records or healthy, not-applicable, or unknown statuses. Records from connected clouds are included when Defender for Cloud publishes them at the selected subscription scopes. Findings are not attributed to an extension by guessing from recommendation titles.

The server-side status selector defaults to all states and can select unhealthy, healthy, not-applicable, or other/unknown records exactly. The server-side findings search matches the reported ID and properties. For example, narrow by a resource ID, recommendation name, or vulnerability identifier. The separate **Search all group names** box sits directly above the group inventory and searches names before the 100-group display limit. Clear it to browse the largest groups again. All text parameters use the workbook `escape` formatter.

### Compact lists and selected-record context

Select one finding-group card to drill into matching recommendation and detailed-finding records. Groups combine records with the same reported display name and show their counts by record type; a group can contain more than one recommendation key. The inventory shows at most 100 groups, with a count and a warning when more match. Search group names or narrow the server-side filters to find omitted groups. Each selected-group card list shows the first 100 records in a stable order; narrow subscriptions, status, or server-side findings search to investigate additional records. Cards use a short resource label, including GitHub owner/repository where reported, and a concise status and scope summary. Full resource and record IDs remain in the selected detail sheet; a workspace-only identifier is explicitly labeled as a workspace rather than the affected resource.

Select a recommendation or detailed-finding card to load its complete reported context below that list. Each context query is scoped to the selected record ID, the selected subscriptions, and the same server-side status/search filters, and retrieves at most one source record. Its fields are displayed vertically as a **Detail / Reported value** sheet: name, status, severity, risk, description, complete remediation, affected resource, dates, subscription, record ID, portal link, and complete properties. **Click a reported value** to read or copy it in the details pane, without horizontally scrolling through a wide single-row grid.

**Complete record properties (JSON)** contains the entire reported `properties` object, including scanner-specific fields and all nested metadata/status/risk/resource/additional data. **Export to CSV** exports the 13 detail/value rows, including complete remediation and JSON, rather than a single wide record. A stale selection that no longer matches the server-side filters returns no record rather than unrelated data. A recommendation need not have child subassessments: its own description and remediation are still available in this sheet.

Recommendation severity uses metadata first, then `additionalData.Severity` and `additionalData.severity`, so individual SQL recommendations retain their reported severity. Remediation uses the reported metadata and SQL additional-data fallbacks. Complete remediation appears in selected context and is included in its export. Cards show the reported first-evaluated UTC date; detail sheets and CSVs show the source UTC datetime strings, avoiding browser-local conversion. Reported generation times are also shown where available; missing dates remain empty rather than being inferred.

### Completeness and interpretation

- Record-type totals, state-count tiles, the overall state pie, and the state-by-type chart cover the entire server-side scope and search, before selecting a group. The overall pie combines recommendation and detailed-finding records; it is not a count of distinct resources. Zero-count categories are hidden; other or unknown statuses remain visible when reported. The assessment-status filter also filters these charts.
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
npm test -- test/jsonValidationTest.js --grep "Validating Workbooks" --timeout 30000
```

Use [the workbook testing guide](../../../Documentation/Testing.md) to import the template through Advanced Mode. Verify all four tabs, the information toggle, subscription selection, the plan matrix and other-plan details, DevOps connectors and repository links, the two rows of four Settings panels, per-component missing/disabled states, and advanced diagnostics. Check risk-card filtering, changing and clearing path selections, instance searches beyond the first 100, exact-ID resource and alert links, and entities without reported Azure IDs. Verify findings status/search and group drilldown, totals versus list rows, a group beyond the initial 100, hidden zero-count categories, and single-card selection without checkboxes. Test unselected and cleared-selection states, switching between finding groups, an identity recommendation with tens of thousands of affected resources, and an empty governance scope. Check selected detail sheets and full-value panes, including a recommendation with no subassessments. Check that reported timestamps display the source UTC time, including in a non-UTC browser time zone. Check the diagnostic inventory and populated selected-context tables' **Export to CSV** actions and inspect the downloaded fields. Use an appropriately authorized account and do not publish tenant findings or resource identifiers in screenshots.

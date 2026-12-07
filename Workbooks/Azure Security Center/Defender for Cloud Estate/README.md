# Defender for Cloud Estate workbook

[DefenderForCloudEstate.workbook](./DefenderForCloudEstate.workbook) is a read-only security operations and executive assurance report. It connects reported posture, alerts, attack paths, remediation, findings, regulatory compliance, response performance, and Zero Trust evidence. Native Azure Workbook controls inherit the portal theme. The primary navigation follows the Coverage workbook's shared-scope and task-tab approach, but prioritizes security decisions rather than plans and pricing. Configuration and financial planning remain optional references, hidden by default. Standalone source workbooks remain available.

All accessible subscriptions in the current directory are selected by default. Use the **Subscriptions** picker to narrow the scope or select **All** again. Separate counts show accessible and selected subscriptions. These scopes respect the signed-in account's access and do not enumerate other directories. Changing subscription scope does not reset local task filters or cost assumptions.

| Workspace | Task tabs |
|---|---|
| **Executive briefing** (default) | Company briefing, Action priorities, Evidence & assurance |
| **Posture & investigations** | Security posture, Alerts, Attack paths, Findings, Remediation |
| **Response performance** | Defender alert backlog, optional Sentinel incident closure metrics |
| **Zero Trust evidence** | Principles & decisions, Pillar crosswalk & gaps |
| **Assurance & inventory** | Connected estate, DevOps evidence, Regulatory compliance |
| **Optional appendix** (off by default) | Provider plans, CSPM settings, Cost planning reference |

Attack paths has **Hunt**, **Resources & alerts**, and **Graph** views that preserve the selected path. Remediation separates affected-resource investigation from governance matching. Provider coverage adds a workload selector to avoid rendering every Azure, AWS, and GCP detail table at once. Regulatory compliance retains its overview, workloads, controls, configuration, and opt-in history views. Larger source dashboards and cost estimation are explicitly loaded on demand.

## From leadership briefing to investigation

Start with **Executive briefing** to assess the selected, accessible estate without treating missing data as healthy or combining unrelated signals into an invented company score.

- **Company briefing** separates active detections, unhealthy recommendations, attack-path records, and subscription-standard records with failed controls. Reporting counts use selected visible subscriptions as the denominator. The subscription comparison shows only the exact reported subscription `ascScore`, not an average of cloud or connector scores. It shows the first 100 subscriptions, ordered by high/critical active alert records and unhealthy recommendation records; server-side name/ID search filters this comparison only.
- **Action priorities** shows an unhealthy-recommendation queue, bounded to 100 records with an uncapped matching-record count. Selecting a subscription in the comparison focuses this queue; clearing focus uses all globally selected subscriptions. Recognized risk levels take precedence over severity for ordering. Exact reported Azure resource IDs are linked; missing or non-Azure IDs never become guessed Azure links.
- **Evidence & assurance** brings together reported standard failures, Azure pricing configuration, and connector provisioning. It explains overlap, missing-data interpretation, and the difference between reported configuration, scanning effectiveness, certification, and business risk.

The CISO can use the briefing to identify decisions and evidence gaps; a SOC analyst can continue into alert, path, finding, and resource investigation; and a platform owner can validate connector configuration. Workspace changes preserve local task filters. The executive subscription focus does not change the global scope or other workspaces. Enable **Show appendix** only when configuration or financial references are needed; it does not change Defender settings.

The core report is a current Resource Graph snapshot, not an independent security audit, complete company inventory, business-impact assessment, or historical trend. Retrieval time is not source freshness. Counts overlap and must not be added as unique incidents, resources, or controls. Missing score/recommendation/compliance records require scope, access, and reporting checks. Validate ownership, exceptions, business criticality, and due dates in your authoritative systems; the workbook creates no assignments.

## Response performance and MTTR boundaries

**Defender alert backlog** uses the global subscription scope, independent of the local Alerts filters. It reports active alert age bands, missing/invalid generation timestamps, and the oldest 100 valid timestamps with reported HTTPS investigation links. Age since reported alert generation is not MTTR, time to detect, human response, or remediation duration.

**Incident closure metrics** is opt-in. Select one Log Analytics workspace, choose the incident cohort, and explicitly load queries. The picker discovers workspaces in selected subscriptions; a separate Resource Graph membership check hides the metric group if a stale workspace leaves the selected scope. The workspace must have Sentinel `SecurityIncident` data and the user must have Logs access. Discovery is not proof that Sentinel or the table is enabled.

**Incident scope is separate:** records belong to the selected workspace, not necessarily the globally selected Defender resources. The report does not join incidents to affected subscriptions. The default cohort requires exact `AdditionalData.alertProductNames` values `Azure Security Center` or `Microsoft Defender for Cloud`; unlabeled, differently labeled, or missing-product incidents are excluded. Mixed-product incidents are included if either label is present. Choosing **All workspace incidents** intentionally broadens the cohort and is not a Defender-only measure.

The [documented incident-metric model](https://learn.microsoft.com/azure/sentinel/manage-soc-with-incident-metrics) is used with these explicit boundaries:

- Read update records from the last 90 days and select the latest observed row per `TenantId` and `IncidentName` before applying the closure filter.
- Measure elapsed wall-clock hours from `CreatedTime` to last `ClosedTime` for latest-state Closed incidents whose closure is in the last 30 days. Report sample count, mean, median, P90, and invalid/missing timestamp counts.
- Exclude negative, future, or missing timestamps from durations. With no valid samples, durations are null and status is unavailable, not zero. Reopened incidents whose latest state is open are excluded from closure metrics.
- Report the observed New/Active backlog, missing owner ID/UPN, and age over seven days separately. Older untouched incidents outside retained update history are absent; this is not a complete backlog.
- Inspect the first 100 recent closed incident records and their reported HTTPS links. A time-to-close proxy often called MTTR is not proof of resolution, containment, recovery, resource remediation, or analyst effort. `FirstModifiedTime` may be automation and is not presented as human triage time.

Retention, late ingestion, missing integrations, product labels, and the 90-day history window can bias all incident measures. Query/table/access failures must be resolved, not treated as zero. Scope, cohort and window are shown next to the explicit load control.

## Zero Trust alignment

The workbook links to [microsoft/zerotrustassessment](https://github.com/microsoft/zerotrustassessment), using **verify explicitly**, **least privilege**, and **assume breach** as review questions. Its seven current pillars (Identity, Devices, Network, Data, Infrastructure, SecOps, AI) are an editorial evidence crosswalk, not imported assessment results, test mappings, maturity grades, or certification.

Cloud posture and SOC evidence cannot establish all identity, device, data-governance, network, or AI controls. The crosswalk calls out authoritative systems and unassessed gaps rather than marking them healthy. The reference assessment's Infrastructure scope uses accessible subscriptions tagged `ZeroTrustAssessment:Infrastructure`; this workbook instead uses its subscription selector. The project is community-maintained, not a supported Microsoft product. No module is installed, script executed, consent granted, subscription tagged, or assessment report uploaded/imported. Review the linked project's current prerequisites, scope and permissions before running it separately.

**Additional information** is on by default and controls optional walkthroughs across all workspaces, including compliance setup tips and cost guidance. Headings, safety and pricing caveats, selection prompts, and no-data messages remain visible when optional information is off.

Secure Score is shown at its reported scope, not calculated for a connector. Plan settings and connector offerings are reported configuration, not proof of protection or scanning success. Recommendation and finding charts count records, not distinct resources. Missing data can reflect scope, access, unsupported fields, or reporting delays; it does not establish a healthy or disabled state.

For attack paths, select risk, type, and instance cards to investigate; use the instance search to narrow large result sets. The entity table links to a resource only when its Azure resource ID is reported. Search and select a path entity in the picker to see active alerts matched by exact resource ID, not name; that alert list is limited to 250 and local grid search filters only returned rows. The separate **Alerts** task supports server-side name/ID search, status and severity filters, and selected-alert evidence. Findings and other inventories also contain bounded lists and display scope and limit guidance in their respective sections. The workbook never makes assignments or changes Defender settings.

**Connected estate** includes Azure subscription rows and reported AWS, GCP, GitHub, Azure DevOps, GitLab, JFrog, Docker Hub, and other connector rows. A selectable provider chart filters the searchable 250-row inventory. Connector counts are not counts of every external account or repository. Scope links open exact reported Azure resource IDs; raw offerings remain inspectable. Secure Score stays at its reported scope rather than being fabricated per connector.

## Optional configuration and cost appendix

The cost integration uses the subscription-scoped engine from #3255, with namespaced `Cost_` parameters. Its tenant-wide fallback is intentionally excluded so cost inventory cannot bypass the shared subscription selector. Select smaller subscription batches if Resource Graph limits prevent a full-estate estimate.

Plan, server plan, serverless, API, and discount inputs model a scenario; they are not an enabled-plan inventory. Known serverless amounts remain included in the CSPM and overall known subtotal and must not be added again. Unknown inputs remain explicitly unpriced. The API lab includes observed APIM requests and an entered-usage comparison; **Apply plan to overall estimate** changes workbook calculations only.

Prices are a pinned commercial-cloud USD retail snapshot, not automatically refreshed rates, actual billing, or a quote. The verification date, source links, hourly conversion, and exclusions are visible in the workbook. Review **Pricing & assumptions** before making financial decisions. Sovereign-cloud rates, negotiated rates (unless explicitly modeled), trials, overages, and excluded products can materially change actual charges.

Azure inventory aggregation replaces repeated resource self-joins from the source with a per-subscription aggregation, retaining the pricing and serverless expressions. AKS vCPU estimation infers cores from VM-size names and reported pool counts. Unrecognized or missing pool quantities are reported as **Unpriced AKS pools** in the summary and Azure breakdown; the known subtotal remains partial.

## Source snapshots

- Defender CSPM: [#3258](https://github.com/microsoft/Application-Insights-Workbooks/pull/3258), baseline checkpoint `e73df3eed7c7d72d0d7077eb0b3ee1c941a8f38b` with subsequent investigation, findings, governance, and DevOps changes integrated through `7940bc2ab632220705d8d3813c19e3c6c04ecaf0`. The standalone PR remains separate.
- Coverage: [#3254](https://github.com/microsoft/Application-Insights-Workbooks/pull/3254), revision `537b31dfbb87bc1a0fe9d76765921f1e7524b5d6`.
- Regulatory compliance: [Azure/Microsoft-Defender-for-Cloud#1069](https://github.com/Azure/Microsoft-Defender-for-Cloud/pull/1069), revision `0918273dafc17f79709678884adadde2016a8667`.
- Cost estimation: [#3255](https://github.com/microsoft/Application-Insights-Workbooks/pull/3255), revision `e9c214ac395b3aa8c599f086201426974a461cbf`, subscription-scoped mode only.

The source repositories use the MIT license; the copyright and permission notice is in the repository [LICENSE](../../../LICENSE). Source workbooks are snapshots, so later changes to their separate PRs are not automatically incorporated.

## Validation

From the repository root:

```shell
npm test -- test/defenderCloudEstate.test.js test/jsonValidationTest.js --grep "Defender for Cloud Estate|Validating Workbooks" --timeout 30000
```

Use the [testing guide](../../../Documentation/Testing.md) to import the workbook in Advanced Mode into a new unsaved workbook, preserving existing work. Test the default All subscription scope, narrowing and reselecting All in the picker, all primary tabs, appendix off/on, information toggles, existing investigations, and compliance. In Executive briefing, test missing/zero/populated evidence, search, focus/clear and resource links. In Response performance, test missing/future alert timestamps, absent/unauthorized Logs tables, both product cohorts, empty/valid/invalid closure samples, duplicate incident updates, reopened incidents, scope changes removing a selected workspace, and reported incident links. Verify the displayed closure definition and counts against raw incident records; never substitute alert age for MTTR. For the optional appendix, compare cost summary/breakdown and unpriced inputs without changing Azure configuration. Schema and synthetic Kusto binding do not prove service execution, rendering, numerical accuracy, or responsiveness. Access, available data, retention and supported capabilities vary by tenant. Do not publish tenant findings or resource identifiers in screenshots.

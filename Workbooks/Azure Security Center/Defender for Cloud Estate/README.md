# <img src="./Images/ninja-cat.png" alt="" width="40" height="40" /> Defender for Cloud Estate

Bring cloud security posture, investigation, response, and assurance evidence together in one read-only Azure Workbook. Explore reported Microsoft Defender for Cloud data across the subscriptions you can access, then follow supported links to investigate in the source portal.

The workbook queries Azure Resource Graph, Azure Resource Manager, and, for selected log-backed views, Log Analytics. It does not change resources, configure protection, or assign work. Results depend on your permissions, selected scope, source data, and retention.

> [!IMPORTANT]
> This is a view of **reported evidence**, not a complete inventory, an independent audit, or a business-impact assessment. Missing or inaccessible data does not mean an estate is healthy. Verify important findings and scope in the source service.

## Get started

1. Open [DefenderForCloudEstate.workbook](./DefenderForCloudEstate.workbook). In Azure Workbooks, create an empty workbook, open **Advanced Editor**, paste the definition, and select **Apply**. See the [testing guide](../../../Documentation/Testing.md) for detailed import guidance.
2. Open **Settings → Scope** and review **Subscriptions** and **Log Analytics workspaces**. The initial **All** scope may include every accessible subscription and up to 100 listed workspaces. Select a narrower scope when appropriate.
3. In **Settings**, choose a **Profile View** and review the current values under **Verify settings**. Choose the trend range and paging limits for your investigation.
4. Open a relevant view, select a row where prompted, and follow supported investigation links. Confirm the tenant and scope again in the destination portal; workbook selections do not carry over.

Use an account with permission to read the selected subscriptions, Defender for Cloud information, and any Log Analytics workspaces and tables you want to query. Some features require Defender plans, connectors, Sentinel data, continuous exports, or sufficient retained history. The workbook does not grant those permissions or enable these services.

## Choose a profile

The header changes its badge and subtitle with the selected profile. Change profiles in **Settings → Profile View**; the selector changes navigation and query eligibility, not permissions or subscription scope.

| Profile | Designed for | Explore |
|---|---|---|
| <img src="./Images/profile-security-hunter.png" alt="" width="28" height="28" /> **Security Hunter** | Investigators following alerts and findings | Executive briefing, Secure Score, alerts, attack paths, findings, remediation, response, assurance, and diagnostics. |
| <img src="./Images/profile-security-manager.png" alt="" width="28" height="28" /> **Security Manager** | Teams prioritizing operational work | Operational posture, remediation queue, vulnerability management, response performance, assurance, and diagnostics. |
| <img src="./Images/profile-executive.png" alt="" width="28" height="28" /> **Executive** | Leaders reviewing priorities and evidence gaps | Executive overview, action priorities, incident evidence, assurance, Zero Trust assessment, and vulnerability exposure. |

The Executive portfolio adds BISO engagement guidance, application grouping by an Azure resource tag, and an illustrative posture what-if. It is not a forecast.

## Explore the workbook

| Capability | What you can do | Keep in mind |
|---|---|---|
| **Executive briefing** | Review estate-wide posture, repeated attack-path names, action priorities, incident evidence, and a subscription comparison. | Reported records and snapshots are not unique asset totals or a risk-based Cloud Secure Score. |
| **Secure Score** | Compare subscription scores and reported controls, inspect mapped recommendations, and review exported history. | The classic score differs from Defender's newer risk-based score; history requires continuous export. |
| **Alerts and response** | Filter alerts, inspect reported entities and evidence, and review alert backlog and Sentinel incident closure metrics. | Defender alerts and Sentinel incidents are separate datasets with different scopes and time windows. |
| **Attack paths and findings** | Search paths, investigate reported records, browse assessments, and explore CIEM, API security, and reported ATT&CK mappings. | Technique mappings and path records do not establish detection coverage or unique exposed assets. |
| **Vulnerability management** | Explore CVEs and workload observations for machines, images, containers, SQL, and DevOps dependencies. | Observations and assessment records are not a complete inventory or unique vulnerability counts. |
| **Assurance and inventory** | Review compliance and reporting, connected estate, DevOps evidence, software inventory, attack-path evidence, Zero Trust, and provider plans. | Reporting and plan configuration do not prove protection, scan success, compliance, or certification. |
| **Cost planning reference** | Explore estimate summaries, cloud and serverless breakdowns, and API planning assumptions. | Estimates are planning aids, not invoices or guaranteed prices. |
| **Diagnostics** | Inspect subscription scope, resource and Log Analytics diagnostics, exports, Sentinel and compliance configuration, and filter guidance. | Available diagnostic views vary by profile and require access to their source data. |

## <img src="./Images/ninja-cat-field-tip.png" alt="" width="22" height="22" /> Settings and scope

Open **Settings** immediately before **Diagnostics** in the technical profiles, or next to **Executive briefing** in Executive. The scope pickers are followed by **Verify settings**, which displays current values and suggested checks.

| Setting | Purpose and default |
|---|---|
| **Subscriptions** | Scope Defender for Cloud and other subscription-based views. Defaults to **All** available in the portal's current scope. |
| **Log Analytics workspaces** | Scope incident and log-backed views. Defaults to **All** in the current subscription scope; the list contains at most 100 workspaces. Select individual workspaces or clear the selection for none. |
| **Profile View** | Switch the workbook's navigation and header. Defaults to **Security Hunter**. |
| <img src="./Images/ninja-cat-field-tip.png" alt="" width="18" height="18" /> **Ninja Cat field guide** | Show optional tips about controls and interpretation. Defaults to **On**; essential caveats remain visible when tips are off. |
| <img src="./Images/ninja-cat-prompt.png" alt="" width="18" height="18" /> **Ninja Cat AI prompts** | Show suggested prompts on supported pages. Defaults to **On**. Prompts are copied and used manually in an approved AI experience; the workbook does not run them automatically. |
| **Global trend time range** | Set the History tabs to 7 days (default), 14 days, 30 days, 3 months, or 6 months. Applies to the specified alert, Secure Score, compliance-history, and workspace-usage trends. |
| **Paged table limit** | Cap the total browsable rows per supported table at 100 (default), 250, or 500. |
| **Rows per page** | Show 10, 25 (default), 50, or 100 rows at a time in supported paged tables. |
| <img src="./Images/ninja-cat-changelog.png" alt="" width="18" height="18" /> **Changelog** | Show or hide the workbook's release notes. Defaults to **Off**. |

**All** subscriptions can include Azure Lighthouse delegations visible in the portal. The workbook does not switch directories, create delegations, grant access, or guarantee single-tenant scope. Review the workspace selection after changing subscriptions: previously selected workspaces can be retained or removed when the list refreshes. Clearing it disables log-backed incident panels.

Longer trend ranges require retained source data; the first compliance week may be partial. Current-state views, fixed incident and diagnostic windows, and 7/30-day score comparisons remain independent. Paging settings do not change fixed detail previews, charts, or totals. A page readout and navigation buttons appear when results span multiple pages; **Next** appears only when a later page exists, and **First page** returns directly from any later page. Grid search and column-header sorting apply only to the displayed page; where available, **Sort all pages** sorts the complete browsable result before paging.

**Reset page filters** clears the current page's filters, selections, and saved page position without changing global scope, profile, or settings. **Reset workbook** in Settings restores workbook defaults, including scope, filters, views, settings, and paging. Resetting scope to **All** can query every accessible subscription and workspace. Neither action clears browser-native grid search or column sorting.

Changing scope does not clear local filter inputs. A saved page applies only when its filters and subscription scope match; the Executive incident list also checks the Log Analytics workspace selection. **Diagnostics → Filter guide** lists the defaults and shows the current global scope.

## Investigation and evidence guide

### Alerts, findings, and action priorities

In **Alerts**, **View details** opens a context pane with the reported description, remediation, entities, resource identifiers and additional alert properties. **Reported entities** previews the first entry and indicates when more are available. To inspect parsed entries or open reported Azure resources, select the row and load **Entity and resource links**. The optional table shows up to 250 entries in source order, distinguishes RBAC metadata and unrecognized entries from named entities, and opens source fields through **View source entry**. Entry counts are not affected-resource counts; resource links require a reported Azure ID. Opening the pane does not itself select the row.

In **Findings → ATT&CK-mapped assessment posture → Techniques**, search and select a reported technique to see its assessment records and separately reported alerts. Alert matching uses explicitly reported technique and subtechnique IDs, not inferred resource relationships. No mapped alerts does not mean no detection coverage. Use Microsoft Sentinel's MITRE view for workspace-specific active and simulated rules and incident trends; workbook selections do not carry over.

In **Action priorities**, browse recurring high-priority recommendations up to the configured limit. Use **Sort all pages** to reorder those same groups by recommendation name or any displayed count; column headers only sort the current page. Saved pages apply only when the subscription scope, sort, and paging settings match. Select a recommendation to see up to 250 unhealthy assessment records, with reported status, remediation, Azure resource IDs and supported service-reported recommendation links. The separate distinct Azure ID count is capped at 1,000 and excludes missing and non-Azure IDs. Load **Resource-first recommendation review** to select a reported Azure ID and review its unhealthy records. These records and IDs are not Defender's exposed-asset totals.

### Executive posture and attack paths

**Executive overview** includes an initiative crosswalk, repeated attack-path names and a vulnerability evidence snapshot. Vulnerability tiles count unhealthy assessment records with reported Critical, High or positive exploit signals; categories can overlap, at most 50 CVEs per assessment are examined, and missing CVE lists are excluded. They are not unique CVEs, affected-asset counts or the initiative's risk-based score.

Select a row in **Repeated attack-path names** to browse records with that exact name in the current subscription scope, highest reported risk first. Until a row is selected, **Path records** shows only headers and selection guidance; no detail query runs. **Investigate path** opens the individual record in Defender for Cloud when the required link fields are reported. Both reset actions clear the selection.

### Assurance, coverage, and inventory

**Assurance & inventory → DevOps evidence** groups reported repository and GitLab project records by connector, organization and project, with onboarding states. Organizations or projects with no reported child records are not included. Onboarding is not scan success or coverage. Pipeline inventory, scan freshness, repository-level finding presence and repository-to-runtime mapping remain unassessed; use the linked Defender guidance rather than inferring them from names.

**Assurance & inventory → Software inventory & SBOM** loads reported installed-software inventory for the selected subscriptions when you open the tab. Search by vendor, product, version, or machine ID. This does not enable scanning or retrieve repository SBOMs.

**Assurance & inventory → External attack surface** loads Defender attack-path records when you open the tab. The risk chart counts reported records across selected subscriptions, and the searchable table shows the first 100 by risk with investigation links where available. Neither view identifies the outside-in EASM asset population or proves these paths start on the internet. Use Cloud Security Explorer for that evidence.

**Assurance & inventory → Compliance & reporting** is available in both technical profiles. Its **Overview** starts with four compact tiles: selected visible subscriptions and the reporting ratios and missing counts for classic Secure Score, recommendations, and regulatory standards. These tiles follow subscription scope, not the standard filter. Reporting means records were returned, not that controls passed. **Selected standard coverage** and the workload, control, recommendation, and history views retain the standard-specific workflow. Both profiles can open **Connected estate** for connector inventory.

In **Security Hunter → Assurance & inventory → Provider plans**, choose a provider tab for Azure, AWS, GCP, GitHub, Azure DevOps, GitLab, Docker Hub, or JFrog. The provider overview shows relative coverage among reported plan states and absolute status by subscription or connector. Where available, nested plan tabs show detailed settings. Azure includes **Hybrid / Arc** and **APIs**; Arc heartbeat evidence uses the global Log Analytics workspace selection, and live API details require selecting an API Management service. Plan configuration does not prove that a resource is protected or that a scan ran. Use **Connected estate** for connector inventory, **DevOps evidence** for repository observations, and **Compliance & reporting** for control results.

### Application portfolio and Secure Score

Set the application ID tag key in **Executive → Executive overview → Load Executive portfolio evidence and what-if**. The default is `ApplicationId`; the tag key must match its exact casing. A resource without a matching, nonblank tag is **Unmapped**. Verify your resource tags and authoritative application inventory before using the rollup as portfolio coverage. Counts represent unhealthy assessment records, not unique vulnerabilities, assets, or applications.

In **Security Hunter → Executive briefing → Executive overview**, load **Subscription comparison** and select a row. **Subscription details** shows the selected subscription's counts above the detail tabs. Use **Previous** and **Next** when more than one page is available. Saved pages apply only when the subscription scope, detail tab, and paging settings match. Grid search and sort apply to the current page. The recommendations table includes **Investigate recommendation** when Defender reports a supported Azure portal link. The **Attack paths** tab offers **Investigate path** instead of the raw path ID when the record includes a path type and ID. Select **Overview** to close the table without clearing the subscription focus.

Choose **Secure Score** in the detail tabs to compare the reported score with an illustrative scenario that closes 25% of the gap to 100%, assuming the applicable maximum stays unchanged. This is not a forecast or an estimate from the ranked controls. The five largest positive control gaps show where to investigate for classic score improvement, not which work is most urgent. Check the reported unhealthy resource counts and confirm ownership and effort before committing work.

The table lists classic `ascScore` controls for the selected subscription. Select one to browse unhealthy assessment records joined by its reported definition IDs (at most 400 IDs) and open service-reported recommendation links where available. Both tables use the configured paged limit. Reselect the control when changing subscriptions. Missing controls or mappings do not establish that no recommendations exist, and raw point gaps are not guaranteed score gains. Use the portal links for deeper investigation, selecting the subscription again there: workbook filters do not carry over. The classic Azure score differs from Defender's newer risk-based Cloud Secure Score.

In **Controls & improvement**, five summary tiles show subscription/control matches, score states and definition-mapping availability before the 1,000-row detail-table limit. Definition-mapping availability can overlap the score-state counts; a zero applicable maximum is not a 0% score. The detail table shows control names instead of GUIDs, and falls back to the subscription ID if a subscription name is unavailable. The mapped assessment coverage and unhealthy records tables show headers without data until a control is selected. Find a control with a nonzero **Reported definition IDs** count, then choose it in **Control for recommendation evidence** to load records across the selected subscriptions. For native control details, follow the Azure handoff and select the subscription and control in classic view; there is no per-control deep link.

The **Executive Posture what-if** is a planning scenario, not a forecast. It assumes no new findings, unchanged scope, and successful reassessment; it does not predict Secure Score, incidents, or business loss. At 0%, the estimate remains at the observed baseline. Other and unclassified findings are not reduced by the configuration and vulnerability assumptions.

### Incident and response data

Incident metrics use the global **Log Analytics workspaces** selection and require access to Sentinel `SecurityIncident` data. They cover incidents reported in those workspaces, not necessarily the selected Defender resources. The selector can include up to 100 workspaces; narrow subscription scope and review workspace selection when necessary. **Default items** is hidden; choose **All**, individual workspaces, or clear the selection to disable log-backed incident panels.

**Known limitation:** incident queries have been observed starting when the incident tab opens despite an explicit run control. To defer these queries, clear the workspace selection before opening the tab; the explicit control is not currently a reliable default-off gate.

## Comparing with Defender portal reports

The Defender portal's **CNAPP Executive summary** and **Cloud posture** reports help frame the same questions, but their scope and metric definitions can differ. Use this crosswalk when reconciling the two surfaces:

| Report area | Workbook evidence | Important difference |
|---|---|---|
| Secure score and trends | **Posture & investigations → Secure Score**: subscription scores, control evidence, and exported history when configured | Classic subscription Secure Score is not Defender's newer risk-based score or its workload trend. |
| Recommendations and remediation | **Executive → Action priorities**: ranked recurring high-priority recommendations and evidence for individual records, with handoff links to Exposure Management and Software inventory; **Remediation**: assignment and due-date evidence | Groups count current unhealthy assessment records, not unique assets or completed remediation. |
| Vulnerability management | **Vulnerability exposure** and the **CVE explorer**: workload, severity, patch and exploit evidence, and affected observations | Current observations do not establish historical CVE counts. |
| Coverage and compliance | **Assurance & inventory**: **Compliance & reporting** for subscription reporting and control-level evidence, **Connected estate** for connectors, and **Provider plans** for plan settings | Plan settings and visible inventory are not the portal's covered/partially covered/not covered asset counts. Regulatory evidence is not certification. |
| Investigation and response | **Executive → Incidents & time to close**: visible Defender alert records by severity using the global trend range, alongside separate Sentinel incident and closure evidence | Alert counts use UTC generation dates and include all reported statuses. Longer ranges do not extend available alert history or change the Sentinel incident windows. |

**Executive → Executive overview** links to the [Cloud domain initiative in Exposure Management](https://security.microsoft.com/cloud-initiative?viewid=Overview). Use **Action priorities** and **Vulnerability exposure** for the selected subscriptions' remediation evidence, **Evidence & assurance** for reporting gaps, and **Posture & investigations → Attack paths** for reported cloud paths. These are related views, not a reconstruction of initiative membership or score. Use Defender for the initiative's score, target, score history, and associated metrics and recommendations. Confirm the tenant in Defender; the workbook's filters are not passed to the portal.

### Defender Cloud overview

The [Cloud overview](https://security.microsoft.com/cloud-overview) walkthrough on 2026-12-10 showed posture, alert and coverage cards; top actions for critical recommendations, high alerts and critical attack paths; daily score, recommendation and alert trends; and seven workload tiles. **Executive overview** includes reported recommendation and alert distributions and attack-path records by risk; **Action priorities** ranks recurring recommendations, **Incidents & time to close** charts Defender alerts, and **Posture & investigations → Attack paths** has grouped risk and path investigations. The global range applies only to the explicitly identified historical views, not current-state cards.

| Defender workload tile | Related workbook evidence | Important gap |
|---|---|---|
| Compute | Machine CVEs, configuration checks and reported recommendations | No asset-level covered/partial/not-covered or complete machine-secret inventory. |
| Data | Data-pillar configuration, SQL vulnerability evidence and reported recommendations | No Defender-wide protected data-asset counts or AI-grounding classification. |
| Containers | Registry-image and runtime-container CVE observations, and reported plan evidence | Plan records and CVE observations are not protected-asset counts. |
| AI | AI account configuration and subscription-plan evidence in **Zero Trust evidence** | No portal-equivalent counts of assets used for AI or grounding. |
| API | API posture, onboarding and reported sensitivity/traffic metadata in **Findings** | No complete anonymous/external/sensitive API asset counts; an observed traffic date is not a continuous exposure assessment. |
| DevOps | **Assurance & inventory → DevOps evidence**: code, IaC, dependency and secret assessment metadata | Onboarding is not scan coverage; pipeline and protected-repository denominators are not established. |
| CIEM | **Findings → CIEM**: unused and over-provisioned identity assessment records and permission-related paths | These are reported assessment/path records, not all inactive or over-provisioned identities. |

The workload tiles' covered/partially covered/not covered counts, risk-based Cloud Secure Score and recommendation history are not reproduced from Azure plan settings, classic Secure Score or current assessments. Connector records are not external asset counts. Attack-path records can overlap and are not unique paths or Defender's critical-path count. Scope, access, source retention and definitions can differ; absent data is not zero risk. Use Defender for its native values, trends and workload drilldowns.

### Cloud recommendations handoff

**Action priorities** and **Findings** link to [Exposure Management → Recommendations → Cloud](https://security.microsoft.com/exposure-recommendations?tabId=CloudAssets), and **Action priorities** also links to [Defender Vulnerability Management → Software inventory](https://security.microsoft.com/vulnerability-management-inventories/applications). The [documented Defender view](https://learn.microsoft.com/en-us/azure/defender-for-cloud/review-security-recommendations?pivots=defender-portal) overlaps with these workbook views, but the rankings and counts are not interchangeable:

| Cloud recommendation signal | Workbook coverage |
|---|---|
| Misconfigurations and remediation | **Findings** shows reported assessments, status, affected-resource IDs, and remediation guidance. **Action priorities** groups recurring unhealthy records; severity is a fallback when risk is missing, not Defender's effective-risk calculation. |
| Vulnerabilities | **Vulnerability exposure** and the **CVE explorer** show reported workload, patch, and affected-resource evidence. These are current observations, not affected-asset totals for the portal catalog. |
| Exposed secrets | **DevOps evidence** includes repository secret-finding metadata. It is not a cloud-wide exposed-secrets inventory or a reason to treat other workloads as clear. |
| Per-asset exposure, risk factors, and related initiatives | The workbook shows selected assessment evidence and separate attack-path views. Defender remains the source for catalog groupings and filters, effective asset risk, recommendation-linked path previews, and initiative membership. |

During the transition from grouped to individual recommendations, parent assessments and detailed findings can overlap. Do not add them together or compare workbook record counts to portal exposed-asset totals. Confirm the tenant and filters in Defender; workbook scope does not carry over.

### Zero Trust initiative handoff

**Executive → Zero Trust assessment** and **Zero Trust evidence → Seven-pillar overview** link to [Zero Trust (Foundational)](https://security.microsoft.com/exposure-initiative?initiativeId=zero_trust_v2&viewid=overview), a cross-domain initiative distinct from the Cloud domain initiative. **Zero Trust evidence → Coverage & method** identifies all 16 metric names reviewed on 2026-12-10 and marks each as related evidence only or not assessed. Entra, endpoint, SaaS and Purview controls are not inferred from Azure configuration checks. Initiative membership can change; the crosswalk is editorial, not a live assessment.

The live review covered Overview, Security metrics, a cloud-patching metric's overview and recommendation drilldown, Security recommendations, and History. The cloud-patching drilldown showed no matching recommendations despite a nonzero count; exact recommendation membership was therefore not verified. The workbook does not import initiative scores, targets, progress, weights, asset denominators, trends or history. Use the linked Defender views for those values and confirm tenant/scope; workbook filters do not carry over.

## Validation and known limitations

Test-tenant checks confirmed profile navigation and subtitles, Settings scope controls, workbook reset defaults, and the Alerts page reset. Follow-up checks of the v0.05 scope repair cleared the original subscription-binding errors in representative Hunter, Manager, and Executive views with **All** and an explicit subscription. The corrected Executive priority-count query ran successfully. The repaired Alerts pager showed page numbers, changed the displayed results, hid **Next** at the final page, and returned to the original results through **First page**. These targeted checks do not certify every query, workspace combination, or source-data total; validate those against the authoritative services in your environment.

The Executive open-incidents table waits for its page count before it runs. In the test tenant, **All** workspaces returned a page count and incident rows; a workspace without `SecurityIncident` showed the unavailable notice instead. If the count remains unavailable, check for that table and verify Logs read access. A missing table or query failure is not evidence of zero incidents.

The Executive incident pager can stay on the old page after a click. If this happens, switch to another Executive tab and reopen **Incidents & time to close** to see whether the page changed. This limitation is separate from the Alerts pager.

In an earlier test-tenant run, the Executive what-if and Application groups panels rendered without query errors. Changing the assumptions changed the estimate, and restoring them to 0% restored the baseline. Application groups returned **Unmapped** for that test scope; this is a scope-specific tag-mapping result, not evidence that the workbook-wide mapping is broken or complete. No tenant-specific counts or resource identifiers are published here.

## <img src="./Images/ninja-cat-changelog.png" alt="" width="24" height="24" /> Changelog

### v0.05 — Scope and paging reliability

- Fixes shared subscription and workspace scope for reports outside Settings. The controls remain in **Settings → Scope**, above **Verify settings**, while their declarations use workbook-level scope.
- Replaces paging tabs with navigation buttons and a separate page readout. **First page** no longer behaves as an already-selected tab, and page labels no longer show parameter placeholders.
- Fixes the Executive recurring-priority page-count query by computing the normalized recommendation key before applying `distinct`.

### v0.04 — Profile-aware experience and configurable Settings

- Adds distinct Security Hunter, Security Manager, and Executive header badges and concise profile-specific subtitles.
- Brings subscription and Log Analytics workspace scope into **Settings**; workspace scope defaults to **All** within the selected subscriptions, with up to 100 workspaces listed.
- Adds **Verify settings** with current values and practical checks, plus Ninja Cat field-guide, AI-prompt, and changelog artwork.
- Adds a global trend-range selector and configurable paging: 100, 250, or 500 rows per table and 10, 25, 50, or 100 rows per page.
- Adds **Reset page filters** for the active page and **Reset workbook** for restoring workbook-wide defaults, including scope, filters, profile, selections, and settings.

The entries below describe behavior at the time of each release; current controls are documented under [Settings and scope](#settings-and-scope).

### v0.03 — Recommendation browsing and compliance reporting

- Browse recurring high-priority recommendation groups with an adjustable page size and table limit in **Settings** (25 per page, 100 total by default). **Sort all pages** reorders the full list by name or count; **Next** appears only when more results are available within the table's limit.
- Combines regulatory compliance and reporting coverage in **Compliance & reporting**. Reporting tiles show which subscriptions returned data, not which passed. **Provider plans** groups coverage by provider and workload.
- Adds investigation links for reported recommendations and attack paths. **Path records** stays empty until you select a path group.
- Adds page-specific **Reset page filters** actions and moves **Reset workbook** into **Settings**. Workbook reset restores all workbook parameters to their defaults, including scope and paging; setting scope to All can query every accessible subscription and workspace.

### v0.02 — Filter reset scope clarified

- Renames the header action to **Reset listed filters** and updates **Diagnostics → Filter guide**. The reset restores defaults and page 1 for Alerts, Findings, and the CVE explorer without changing subscriptions, Log Analytics workspaces, or profile.
- The Manager remediation queue and Zero Trust configuration filters are outside this reset and must be restored individually. In the test tenant, the Zero Trust Pillar and Status selections stayed in place after the header reset.

### v0.01 — Initial alpha release for testing

- Introduces read-only Security Hunter, Security Manager, and Executive views for posture, investigations, assurance, and diagnostics.
- Adds Executive posture what-if scenarios and tag-based application grouping.
- Adds local filter summaries and per-view resets for Alerts, Findings, and the CVE explorer, plus a header action to reset all three without changing scope.
- Follow-up test-tenant validation confirmed the header reset clears the CVE keyword. The Security Hunter link to Security Manager now switches the selected profile instead of showing Manager content under the Hunter profile.
- Test-tenant validation confirms the two Executive panels render and the scenario responds to its assumptions. The tested application grouping was **Unmapped**; configure and validate application tags in each environment.

## Source and license

This workbook adapts material from the repository's Defender CSPM, Coverage, Regulatory compliance, and cost-planning workbooks. The Provider plans queries and tab definitions are embedded here, not loaded from a version-pinned URL. Later source changes are not automatically incorporated. See the repository [LICENSE](../../../LICENSE) for license terms and notices.

The Ninja Cat mascot and profile badges are original artwork for this project, not official Microsoft Ninja Cat or Defender logos. The workbook loads images from pinned public GitHub URLs; workbook content and controls remain available if images do not load.

## Contributor validation

From the repository root, validate workbook structure with:

```shell
npm test -- test/jsonValidationTest.js --grep "Validating Workbooks" --timeout 30000
```

Schema validation does not establish Azure query execution, data completeness, numerical accuracy, or tenant-specific behavior. For manual import and testing guidance, see the repository [testing guide](../../../Documentation/Testing.md).

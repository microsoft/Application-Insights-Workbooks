# Log4j workbook: organization overview and environment investigation

Reviewed against current Microsoft Learn and Apache documentation on **2026-10-29**.
The [updated workbook](./Log4j.workbook) is an importable community template,
not a change to an already deployed Azure workbook or the published gallery.

## Recommendation

**Use an organization overview and environment tabs, not scanner or licensing
tabs.** The default view combines whatever findings and coverage evidence are
visible across the selected subscriptions in the intended signed-in tenant.
Azure, AWS, GCP, Hybrid/Arc, and DevOps reuse the same findings surface.
Unclassified environments remain visible in the overview. Workload is a filter,
not another navigation hierarchy.

Foundational CSPM, paid Defender CSPM, and workload protection are evidence and
coverage layers. They do not gate which reported findings the workbook displays.
Defender CSPM includes supported agentless assessment and risk/attack-path context;
its integrated machine/image scanner is MDVM, not a second scanner to count
separately. Runtime and dependency evidence are complementary, not interchangeable.

The most important newer additions are:

- **Agentless code scanning and SBOM (Preview):** connected Azure DevOps/GitHub
  repositories can be assessed for supported dependencies, including Maven/Gradle.
  Cloud Security Explorer can locate repositories using a package and version.
- **Serverless protection:** eligible Web Apps, Functions, and Lambda packages
  have vulnerability-assessment capabilities, with portal and eligibility limits.
- **Serverless Containers:** supported ACA, ACI, and ECS/Fargate workloads gain
  posture/image assessment context, not runtime EDR.
- **2026 schema migration:** individual recommendations replaced the grouped
  model; detailed CVE metadata is now consumed through a tenant-scoped ARG table.

## Review of the original workbook

| Issue | Impact | Update |
| --- | --- | --- |
| TVM/Qualys presented as the current integrated choices | Obsolete product/provider model | Use MDVM terminology; explain that supported Qualys/Rapid7 BYOL is distinct from retired integrated Qualys. |
| Queries depend on old grouped recommendation IDs and subassessments | Current findings can be absent even when resources are vulnerable | Query individual `microsoft.security/assessments` in `SoftwareUpdate` and `ServiceUpgrade`, expanding `CvesDetails.CveId`. |
| Detailed CVE properties assumed to be inline | Missing or incomplete CVE metadata after the August 2026 change | Left-join `microsoft.security/cvedetails` at tenant scope; filter the assessment side to selected subscriptions. |
| TVM machine widget used `value::all` instead of the selected subscription scope | Findings could be inconsistent with the visible subscription filter | Every ARG query now explicitly filters selected subscription IDs. |
| The Qualys machine query did not actually filter to Qualys | MDVM findings could be mislabeled as Qualys | Remove the misleading provider split; do not infer scan provenance from old source strings. |
| Default CVEs omitted CVE-2021-44832 | Incomplete 2021 Log4j 2 family | Include 44228, 45046, 45105, and 44832. |
| Static 2021-only view | Newer Log4j issues cannot be investigated | Add an all-reported-Log4j scope using whole software-name terms plus the explicit 2021 family; avoid substring matches to unrelated packages such as log4js. |
| Registry-level CVE aggregation | Individual packages/images and remediation context were obscured | Preserve recommendation ID, package/version, image URI, repository, and published workload details. |
| “No unhealthy machines found” implied reassurance without coverage checks | Disabled scans, unsupported packaging, stale data, and permission gaps looked safe | Add plan and software-inventory evidence, scan limitations, and explicit unknown/no-data messages. |
| No code, PaaS, exposure, or incident-response context | Important investigation surfaces were missing | Combine reported evidence with environment-led investigation, connector/plan context, and optional runtime guidance. |
| Capability/provider tabs obscure the organizational picture | Users must reconcile several overlapping screens | Default to Organization overview, then use environment tabs and a workload filter over a single unified findings table. |

Grouped recommendations were deprecated on **2026-07-31**. The **2026-08-21**
release notes describe the CVE detail change. These are functional query changes,
not merely new product labels. See the [transition guidance][transition],
[machine export examples][machine-findings], and [release notes][release-notes].

## What can identify Log4j in Azure?

| Capability | What it can tell you | Prerequisites and important limits |
| --- | --- | --- |
| **MDVM through Defender for Servers / Defender for Endpoint** | Vulnerable software; supported Log4j JAR/uber-JAR and device/file evidence | Servers P1/P2 for the integrated agent-based path; supported sensor/OS and onboarding. File coverage differs by platform. [Machine scanning][machine-scan], [Log4Shell guidance][log4shell]. |
| **Defender CSPM or Servers P2 agentless machine scanning** | Reported vulnerable software on supported Azure/AWS/GCP machine disks | Enable the component, permissions, and supported disk/machine configurations. Scans are periodic, normally every 24 hours; this is not EDR and not automatic on-premises disk scanning. [Agentless coverage][agentless]. |
| **Defender for Containers / supported Defender CSPM image assessment** | Vulnerabilities in supported registry images and images mapped to running Kubernetes workloads | Registry access and appropriate discovery/sensor settings. Language-package registry scanning is **Linux-only**, so do not promise Java coverage for Windows images. Runtime image scanning is not a scan of every writable runtime layer. [Container VA][container-va]. |
| **Defender CSPM contextual risk** | Which reported findings have high risk, internet exposure, sensitive-target relationships, or reported attack-path references | Paid Defender CSPM and adequate underlying telemetry. No visible risk context does not mean low risk. [Security graph][graph]. |
| **Defender for Cloud DevOps agentless code scanning (Preview)** | Supported open-source dependency vulnerabilities and a generated SBOM in connected Azure DevOps/GitHub repositories | Enable the relevant scanners and repository scope. Default-branch, repository-size, permissions, region, and cadence limitations apply. Java dependency analysis is not the same as Java SAST. [Code scanning][code-scan]. |
| **Defender CSPM SBOM exploration** | Which scanned repositories contain a package/version, even before a particular CVE finding is published | Initial scan must complete. Search the real normalized package names in Cloud Security Explorer. Presence is not proof of vulnerability. [SBOM queries][sbom]. |
| **GitHub Dependabot/dependency review and relevant Advanced Security capabilities** | Vulnerable dependencies and risky dependency changes in supported ecosystems | Enable/configure the relevant feature; entitlement and private-repository support differ. Do not assume SAST or secret scanning supplies SCA. [DevOps support][devops-support]. |
| **GitHub Advanced Security dependency scanning for Azure DevOps** | Dependency vulnerabilities in supported Azure DevOps builds/repositories | Appropriate entitlement, configured dependency scanning, and connector integration where required. Basic DevOps connectivity is not equivalent to a completed dependency scan. [DevOps support][devops-support]. |
| **Defender CSPM Serverless protection** | Eligible Web App/Function/Lambda package/dependency assessment plus posture and risk context | Separate component and billing. Current docs place VA in the **Defender portal**. Stopped apps, apps with public network access disabled, and listed app kinds are excluded. Do not weaken network controls to obtain a scan. [Serverless protection][serverless]. |
| **Defender CSPM Serverless Containers** | Supported ACA/ACI/ECS-Fargate inventory, image-related vulnerabilities, and attack-path context | Separate component; Registry access for full coverage. **Posture-only**, not runtime threat detection or active response. [Serverless containers][serverless-containers]. |
| **Defender for Endpoint/XDR and workload protection alerts** | Suspicious activity and evidence relevant to attempted exploitation or compromise | Required workload plans, sensors, alert coverage, and retention. A vulnerable package does not prove compromise; no alert does not disprove it. [Log4Shell investigation][log4shell]. |
| **Front Door / Application Gateway WAF** | Covered exploit-request patterns; blocking when effective prevention settings apply | Correct managed rules, effective enabled rules/paranoia level, policy mode, exclusions, TLS/inspection visibility, and logs. Not a software inventory. Front Door's newer DRS lists Log4Shell rule `944240` at paranoia level 2; verify the effective policy. [Front Door rules][waf]. |
| **Azure Firewall Premium IDPS** | Signature-based suspicious network activity on inspected/routed traffic | IDPS policy/signatures and, where applicable, supported TLS inspection. Not an exhaustive application dependency scan. [Firewall Premium][firewall]. |
| **Microsoft Sentinel / Log Analytics** | Correlated alerts and ingested endpoint, workload, WAF, firewall, and DNS evidence | Connectors, diagnostic settings/continuous export, retention, and detection rules. It does not automatically scan unobserved JARs. [SecurityAlert table][security-alert]. |
| **Qualys / Rapid7 BYOL or external SCA/container scanners** | Additional findings within that tool's actual scan scope | Separate licensing, integration, and supported export/schema. The retired built-in Qualys integration must not be confused with supported BYOL. [BYOL and integrated scanning][machine-scan]. |

Azure Policy, Azure Update Manager, Defender for SQL VA, and Defender for Storage
malware scanning should **not** be presented as generic Log4j application-JAR
inventories. They address different control, patching, database, or malware
problems. OS patch compliance does not establish that an application bundled with
an old Log4j library has been rebuilt.

## Log4Shell is not every Log4j vulnerability

The default workbook view tracks four **2021 Log4j 2 CVEs**. CVE-2021-45105 is a
denial-of-service issue, and CVE-2021-44832 has configuration-related prerequisites;
they should not all be described as identical unauthenticated Log4Shell RCE.

Choose **All reported Log4j package CVEs** to include additional CVEs when the
service identifies a `log4j` or `log4j2` term in the software name. This also allows
reported Log4j 1.x/bridge/API findings to surface, but does not claim exhaustive
coverage of differently named, shaded, vendor-repackaged, unreported, or
unsupported components. Use SBOM and supported binary/file analysis to investigate
those gaps.

Apache's current advisories include later issues such as **CVE-2025-68161** and
**CVE-2026-34477** (TLS hostname verification), **CVE-2026-34481**, and
**CVE-2026-49844** (invalid JSON/log integrity). These are not new names for the
2021 Log4Shell exploit. Check the affected artifact, version, configuration, and
remediation in the [Apache security advisories][apache].

Do not treat “upgrade to 2.17.1” or an old environment-variable mitigation as a
universal current fix. Use the supported, currently patched vendor/application
release for the relevant Java/runtime branch; rebuild and redeploy images and
applications, then verify the effective running artifact and updated findings.
Suspected compromise requires investigation in addition to patching.

## Organization overview and environment navigation

| Tab | Purpose |
| --- | --- |
| **Organization overview** (default) | Combine visible environments, unified Log4j findings, wider posture evidence, discovered connectors, Azure subscription plan evidence, and Azure/Arc inventory gaps. |
| **Azure** | Native Azure machine, container/Kubernetes, application, and serverless findings, plus Azure VM software-inventory evidence. The external-connector inventory is intentionally not shown as Azure coverage; the Azure environment connector preview in the Defender portal is separate. |
| **AWS** | AWS findings and account-connector context, including Arc machines with reported AWS provenance in findings; an AWS connector is not an EC2 inventory. |
| **GCP** | GCP findings and connector context, including Arc machines with reported GCP provenance in findings. |
| **Hybrid / Arc** | Other Arc/hybrid findings; not a claim that every resource is on-premises. |
| **DevOps** | GitHub, Azure DevOps, GitLab, Docker Hub, and JFrog findings and connectors, including connectors without a Log4j finding. |

Unclassified findings and connectors remain in the organization overview rather
than being silently dropped or assigned Azure provenance.

**Additional Information** is on by default and shows short, section-specific
investigation tips. Turn it off to hide the tips without changing the tables,
filters, or runtime investigation. The scope and empty-result warning remains
visible.

The shared dashboard has:

- A Log4j recommendation/CVE breakdown by environment and workload.
- **One unified findings table** with risk, CVE, resource, package/version,
  readable risk factors, and a count of reported attack-path references. Select
  **View** for the full references, scanner, image/repository, source, resource,
  recommendation, and CVE evidence. A missing risk or attack-path field is not
  proof of no risk or attack paths. Raw `ScannersDetails`, `ImageUri`,
  `Repository`, `RiskFactors`, and `AttackPathReferences` are not grid columns;
  they remain in row details where useful. No duplicate agentless/agent-based
  totals.
- **DevOps repository Log4j findings** are listed separately by source,
  repository, package, reported version, CVE, and finding severity. This is a
  filtered view of unhealthy `SoftwareUpdate` assessment records, **not a full
  SBOM**. A missing row does not establish that the repository is free of
  Log4j; check connector/scanner scope, initial scan completion, filters, and
  permissions. Use the workbook's **Repository SBOM guide** link to search
  package names and versions in Cloud Security Explorer.
- **Broader posture evidence**, deliberately labeled as not Log4j verdicts. This
  can expose foundational posture data even where Log4j VA is unavailable.
- Connector inventory independent of finding volume, with readable platform,
  scope-type, and reported-offering summaries. Long scope/connector IDs and the
  original offering configuration stay behind **View** in the Details column.
  Raw `EnvironmentType`, `ConnectedScope`, or `Offerings` columns indicate an
  older saved workbook.
  It is hidden on the Azure tab because this connector-resource query is not an
  Azure subscription onboarding or vulnerability-coverage check. The Azure
  environment connector preview in the Defender portal is a separate workflow
  and is not reported by this inventory. Discovery does not claim connector
  health, complete scope, or completed scans.
- Organization-level Azure subscription plan evidence that starts from visible
  subscriptions and left-joins reported pricing. Missing records stay **Unknown**;
  only explicitly reported Free/Standard is labeled Foundational/paid. The grid
  uses readable product labels and keeps the original pricing JSON behind
  **View**; reported plan settings do not prove effective resource coverage.
- Azure VM/Arc inventory evidence in **Organization overview**, retaining
  disconnected Arc machines, and a focused native Azure VM view in **Azure**.
  The overview grid is limited to environment, linked machine, inventory
  evidence, and **View**; resource IDs, Arc status/provider, subscription, and
  resource type remain in the details. No matching row is **unknown**, not a
  scan verdict.
  Showing it as an AWS/GCP/DevOps inventory can be
  misleading: a native AWS account connector alone does not establish Arc
  onboarding, and these records do not identify runner hosts. The check excludes
  AKS node resource groups and does not enumerate all VMSS, native AWS/GCP machines,
  never-onboarded assets, or containers. Its software-inventory match uses
  the reported `properties.azureVmId`; no matching row is not proof of an
  unscanned machine, and a matching row is not proof of a complete Log4j scan.
- **Runtime investigation** is a separate control and is on by default.
  Detailed alert queries run only after a workspace is selected.

Detected versions prefer the assessment's top-level value, then the preferred
scanner entry (`mdvm`, or the first available scanner). Arrays are displayed as
comma-separated versions; scalar version strings retain their original
precision. Each expanded CVE's fixed version takes precedence over the
assessment-level and preferred-scanner fallback. The full `ScannersDetails`
object remains available in each finding's **View** details, preserving other
scanner evidence without expanding scanner entries into duplicate finding rows.

### Classification and coverage rules

In Azure, compare a selected VM's rows with Defender for Cloud **Inventory >
Installed applications**. For a missing match, verify subscription/RBAC scope,
Defender plan and scanner configuration, supported OS/disks, machine power state,
and freshness. Agentless scanning runs daily; allow up to 24 hours after enabling
it or changing permissions. Defender for Endpoint integration is a separate
software-inventory path. Neither an inventory row nor its absence establishes a
specific Log4j scan outcome. The earlier workbook version matched the inventory
record's ID path rather than the documented `azureVmId`; re-import the updated
template before comparing results.

Assessment source/provider metadata determines environment, not the Azure
subscription that hosts a connector. A left-joined context lookup reads
recognized AWS/GCP provenance from available [Arc cloud metadata][arc-schema],
detected cloud provider, or Arc machine kind for an Arc machine, or the
reported connector's platform metadata for other resources. This avoids
separate repeated ARG lookups while recognizing AWS/GCP Arc machines and
connected code/external platforms.
Recognized native AWS/GCP provenance takes precedence over Arc representation.
Code-specific source/provider names and Docker Hub/JFrog identify DevOps;
missing/new provenance remains **Other** in the overview. External or unresolved
connectors are not labeled native Azure merely because a generic Azure source
or Azure-hosted connector ID is present. Raw connector platform/ID and source
remain available in finding details for investigation.

The same classifier and environment/workload filters are used by the Log4j
summary, unified findings, and broader posture evidence. Docker Hub/JFrog
findings retain their resource-type-based workload instead of being labeled as
code repositories solely because they appear in DevOps. Unknown workload types
remain visible. Container/image findings can be attached to an image rather than
the consuming app; retain the raw resource type and published workload context.

Connector discovery uses the documented [security connector schema][connector-schema]
and preserves all connector rows, including those without offerings or findings.
GitHub, Azure DevOps, GitLab, Docker Hub, and JFrog appear in DevOps. Reported
offerings describe connector configuration, not verified health or scanning;
unrecognized offering families are shown as reported. Feature support and scanner
entitlements are not assumed identical across these platforms.

Plan/license data is context, never a condition for showing a finding. Azure
anchor subscription pricing is not an entitlement verdict for AWS/GCP/DevOps.
Inspect native component settings, connector offerings, resource overrides,
scan results, and portal-specific availability separately.

For AWS, [Defender's AWS account connector][aws-onboarding] discovers an account
scope; it does not prove that EC2 software inventory or Log4j scanning ran.
[Agentless machine scanning][agentless] can cover eligible EC2 instances without
Arc. Arc onboarding is a separate path that the Defender for Servers offering
can auto-provision when configured and permitted. Compare the selected AWS
account and regions with native Defender for Cloud inventory/assessments and
[software inventory][software-inventory]; verify plan, agentless setting, scan
timing, permissions, and support limits. The distinct [Arc multicloud
connector][arc-multicloud] may project AWS resources into ARG, but its inventory
solution is not implied by a Defender security connector. An empty Azure VM/Arc
subset is neither an AWS coverage failure nor a clean result. Live records in
the intended tenant still need reconciliation before making a coverage claim.

All ARG queries explicitly filter `{Subscription:subid}`. Queries joining
`microsoft.security/cvedetails` run at **tenant scope**, because Microsoft
documents that subscription-scoped queries do not return that global table.
The global CVE lookup is not subscription-filtered; the assessment side is.
A left join preserves findings without metadata and labels missing severity.

The runtime alert query is deliberately **workspace/time scoped**, not narrowed
by the Subscription, Environment, Workload, or Finding scope controls. Alert ingestion does not always
retain a reliable resource subscription. This difference is called out beside
the picker and in the table title. Keyword filtering is a triage aid, not a
complete exploitation detector. Missing tables and permission failures remain
visible query errors, not synthetic empty results.

These are current-state reports, not a historical vulnerability timeline.
Counts by environment/workload are recommendation/CVE counts, not scanner totals or an
exact census of vulnerable machines. ARG expansion and result limits apply;
use paginated ARG/API exports for an exhaustive inventory. Plan records do not
enumerate every resource override or connected-cloud setting. Consult native
coverage/scan results before declaring remediation complete.

## Native DevOps/SBOM investigation

The workbook's DevOps-only repository table is a vulnerability-finding view,
not the complete SBOM. For the generated package inventory and packages that
don't currently have a matching finding, use the linked
[Cloud Security Explorer SBOM query][sbom]. It requires the appropriate
connected repository scanner and a completed initial scan; Cloud Security
Explorer provides CSV export for its query results.

1. Enable the appropriate repository scanners through the Azure DevOps/GitHub
   connector and verify completion of the initial scan.
2. In **Defender for Cloud > Cloud Security Explorer**, select the code repository
   type and add **Application > Has installed software**.
3. Filter **Name** and **Version** using package names actually present in the
   generated SBOM. Investigate `log4j`, `log4j-core`, `log4j-api`, and applicable
   bridge/legacy packages; Maven coordinates can include
   `org.apache.logging.log4j:log4j-core`.
4. Inspect the package's CVEs and dependency ownership. Package presence alone is
   not proof that a vulnerable version/configuration is in use.
5. For images, follow [code-to-runtime mapping][code-to-runtime] to the source
   repository/pipeline. Supported mappings include connectors, Docker/OCI labels,
   and GitHub attestations. Do not equate provenance with vulnerability assessment.
6. Update, rebuild, redeploy, and verify both source and running image/package.

Microsoft currently documents agentless code scanning as **Preview**. Queryable
SBOM and advanced contextual DevOps features have Defender CSPM requirements;
basic repository inventory/recommendations and third-party scanning entitlements
are separate. Check the current [platform/feature matrix][devops-support] rather
than assuming all capabilities are included in every plan.

### Self-hosted runners and Azure Arc

Self-hosted runners or build agents can run on Azure VMs or [Arc-enabled
servers][arc-servers], but connector and VM/Arc inventory do not identify which
machines host them. Match runner/agent inventory to host identities separately;
then investigate those machines in the overview. Ephemeral and containerized
[self-hosted runners][runners] can be missed by the VM/Arc check.

## Defender advanced-hunting examples

Run these in **Microsoft Defender advanced hunting**, not ARG or an arbitrary
Log Analytics workspace. Access depends on product entitlement and table coverage.

Vulnerable-software evidence:

```kusto
DeviceTvmSoftwareVulnerabilities
| where CveId in~ (
    "CVE-2021-44228", "CVE-2021-45046",
    "CVE-2021-45105", "CVE-2021-44832"
)
| project DeviceId, DeviceName, SoftwareVendor, SoftwareName, SoftwareVersion, CveId
```

File-path evidence, where the documented Beta table is available:

```kusto
DeviceTvmSoftwareEvidenceBeta
| mv-expand DiskPaths
| where DiskPaths contains "log4j"
| project DeviceId, SoftwareName, SoftwareVendor, SoftwareVersion, DiskPaths
```

The second query locates evidence; matching a file path alone does not confirm
a vulnerable version, reachability, or compromise. Review actual device timeline,
process, network, alert, and incident evidence in the native investigation
experience. Do not enable active device-discovery probes without authorization.

## Import and validate

1. In Azure Monitor or Defender for Cloud **Workbooks**, create a new workbook or
   a copy of the existing workbook.
2. Open **Edit > Advanced Editor** and use the contents of
   [Log4j.workbook](./Log4j.workbook).
3. Apply and save as a new workbook. Select the intended subscriptions.
4. Verify plan/component configuration and a known finding in the native
   recommendation experience. Compare the recommendation ID and CVE with the
   unified findings table before relying on counts.
5. Test one subscription, multiple subscriptions, and All. Test both finding
   scopes, a known resource without inventory evidence, and restricted CVE-detail
   access. Exercise every environment tab and workload filter; reconcile native
   AWS/GCP Arc provenance, unknown types, and connector rows without findings
   against Organization overview. For AWS, compare a known EC2 instance and its
   native Defender results separately from the Azure VM/Arc subset. If the
   imported workbook still shows raw `EnvironmentType`, `ConnectedScope`,
   `Offerings`, `PlanRecords`,
   `ServersTier`, `ServersSubPlan`, `ContainersTier`, `AppServiceTier`,
   `ScannersDetails`, `ImageUri`,
   `Repository`, `RiskFactors`, or `AttackPathReferences` columns, the old
   connector title, an empty external-connector panel in Azure, the Arc panel in
   AWS, or the old Azure VM inventory message `Missing - investigate scan
   coverage` or its raw Arc/resource columns, update it from this template
   before evaluating the new layout.
6. Toggle **Additional Information** off and on to check that section tips hide
   and reappear without hiding tables or runtime controls. **Runtime
   investigation** is on by default. Select a workspace with actual
   `SecurityAlert` ingestion, then validate the time range against native logs
   before relying on alert results.
7. For live browser review, use an isolated Playwright context and explicitly
   confirm the intended tenant/account before reading subscriptions or importing
   a draft. Complete sign-in/MFA directly in the browser, never in tool arguments
   or source files. Do not silently use a default CLI/corporate session. Compare
   rendered query results and errors with native Defender/ARG views; local schema
   or browser-startup checks alone do not prove live workbook correctness.

No Azure configuration, paid plan, connector, scanner, active probe, workbook
deployment, or telemetry ingestion is enabled by importing the JSON itself.
Executing its queries can still have normal data-source access/cost implications.
Review current plan/component prices before enabling additional protection.

The repository's format intentionally differs from Sentinel solution workbook
packaging: these gallery `.workbook` files must **not** include `fromTemplateId`.

Repository validation:

```powershell
npm test -- --grep 'Validating Workbooks|Validating Gallery' --timeout 15000
```

The existing repository validators check workbook and gallery template
conventions. No standalone Log4j test file is included. These format checks do
not substitute for KQL validation, live ARG/Log Analytics execution, or Azure
portal rendering in the intended environment.

## Sources

These references were retrieved for this review; capability availability can
change. Verify Preview status, region, plan entitlement, exclusions, and portal
availability for the specific environment.

- [Recommendation/schema transition][transition]
- [Machine findings and tenant-scoped CVE export][machine-findings]
- [2026 Defender for Cloud release notes][release-notes]
- [Integrated machine scanning and BYOL][machine-scan]
- [Agentless machine scanning coverage][agentless]
- [MDVM Log4Shell software and file guidance][log4shell]
- [Container vulnerability assessment][container-va]
- [Cloud security graph and attack paths][graph]
- [Reported risk fields and ARG examples][risk-schema]
- [Agentless code scanning (Preview)][code-scan]
- [Queryable SBOM][sbom]
- [DevOps support, feature prerequisites, and entitlements][devops-support]
- [Container code-to-runtime mapping][code-to-runtime]
- [Serverless protection and exclusions][serverless]
- [Serverless container posture and limitations][serverless-containers]
- [Front Door WAF managed rules][waf]
- [Azure Firewall Premium IDPS][firewall]
- [SecurityAlert schema][security-alert]
- [Security connector platforms, scope, and offerings][connector-schema]
- [Azure environment connector preview in the Defender portal][azure-portal-connector]
- [Arc cloud metadata and machine properties][arc-schema]
- [AWS account onboarding and Arc prerequisites][aws-onboarding]
- [Defender software-inventory ARG schema][software-inventory]
- [Separate Arc multicloud connector inventory][arc-multicloud]
- [Azure Arc-enabled servers][arc-servers] and [self-hosted runners][runners]
- [Apache security advisories][apache]

[transition]: https://learn.microsoft.com/azure/defender-for-cloud/transition-grouped-individual-recommendations
[machine-findings]: https://learn.microsoft.com/azure/defender-for-cloud/remediate-vulnerability-findings-vm
[release-notes]: https://learn.microsoft.com/azure/defender-for-cloud/release-notes
[machine-scan]: https://learn.microsoft.com/azure/defender-for-cloud/auto-deploy-vulnerability-assessment
[agentless]: https://learn.microsoft.com/azure/defender-for-cloud/enable-agentless-scanning-vms
[log4shell]: https://learn.microsoft.com/defender-vulnerability-management/tvm-manage-log4shell-guidance
[container-va]: https://learn.microsoft.com/azure/defender-for-cloud/agentless-vulnerability-assessment-azure
[graph]: https://learn.microsoft.com/azure/defender-for-cloud/concept-attack-path
[risk-schema]: https://learn.microsoft.com/azure/defender-for-cloud/add-data-power-bi#query-defender-for-cloud-data-into-power-bi
[code-scan]: https://learn.microsoft.com/azure/defender-for-cloud/agentless-code-scanning
[sbom]: https://learn.microsoft.com/azure/defender-for-cloud/query-software-bill-of-materials
[devops-support]: https://learn.microsoft.com/azure/defender-for-cloud/devops-support
[code-to-runtime]: https://learn.microsoft.com/azure/defender-for-cloud/container-image-mapping
[serverless]: https://learn.microsoft.com/azure/defender-for-cloud/serverless-protection
[serverless-containers]: https://learn.microsoft.com/azure/defender-for-cloud/posture-for-serverless-containers
[waf]: https://learn.microsoft.com/azure/web-application-firewall/afds/waf-front-door-drs
[firewall]: https://learn.microsoft.com/azure/firewall/premium-features#idps
[security-alert]: https://learn.microsoft.com/azure/azure-monitor/reference/tables/securityalert
[connector-schema]: https://learn.microsoft.com/azure/templates/microsoft.security/securityconnectors
[azure-portal-connector]: https://learn.microsoft.com/azure/defender-for-cloud/defender-portal/connect-azure-environments-defender-portal
[arc-schema]: https://learn.microsoft.com/rest/api/hybridcompute/machines/get
[aws-onboarding]: https://learn.microsoft.com/azure/defender-for-cloud/quickstart-onboard-aws
[software-inventory]: https://learn.microsoft.com/azure/defender-for-cloud/software-inventory
[arc-multicloud]: https://learn.microsoft.com/azure/azure-arc/multicloud-connector/overview
[arc-servers]: https://learn.microsoft.com/azure/azure-arc/servers/overview
[runners]: https://docs.github.com/actions/concepts/runners/self-hosted-runners
[apache]: https://logging.apache.org/security.html

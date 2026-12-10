# Defender for Cloud Estate

[Open the workbook definition](./DefenderForCloudEstate.workbook) in Azure Monitor Workbooks. This read-only workbook brings Defender for Cloud posture and investigation evidence into one estate-level view. It reads reported Azure Resource Graph, Azure Resource Manager, and—where selected—Log Analytics data; it does not change Azure resources or assign work.

The workbook uses original artwork for this project. The Ninja Cat mascot and profile images are not official Microsoft Ninja Cat or Defender logos. Artwork is loaded from pinned public GitHub URLs; workbook content and controls remain available if images do not load.

## What's included

- **Security Hunter** — security investigations, alerts, attack paths, findings, Secure Score, vulnerability and connected-estate views, diagnostics, and assurance. Its **Security Manager** navigation link switches the selected profile to Security Manager.
- **Security Manager** — operational posture and remediation, vulnerability management, compliance, Zero Trust evidence, and core diagnostics.
- **Executive** — CISO overview, action priorities, incident evidence, assurance, Zero Trust summary, and vulnerability exposure.
- **Executive application portfolio** — BISO engagement guidance, application groups based on an Azure resource tag, and a posture what-if for configuration and vulnerability remediation assumptions.

The profile selector changes navigation and query eligibility, not access or subscription scope. The workbook is a current reported-data view, not a complete inventory, independent audit, or business-impact assessment. Missing or inaccessible evidence must not be interpreted as healthy.

## Scope and use

The workbook starts with the subscriptions available in the Azure portal’s current scope. Review **Subscriptions** before interpreting results. Azure Lighthouse subscriptions may be available when delegated and exposed in the portal; select the intended subscriptions explicitly. The workbook does not switch directories, create delegations, grant access, or guarantee single-tenant scope when **All** includes delegated subscriptions.

Use **Reset listed filters** below the scope controls to restore defaults and page 1 in Alerts, Findings, and the CVE explorer, including the CVE keyword. The Manager remediation queue and Zero Trust configuration filters are not included; restore those controls individually. The header reset clearing the CVE keyword was verified in the test tenant.

Resets do not target subscriptions, Log Analytics workspaces, or the profile. Grid search, row selection, and filters in other views are separate. Changing scope does not clear local filter inputs. A saved page applies only when its filters and subscription scope match; the Executive incident list also checks the Log Analytics workspace selection. **Diagnostics → Filter guide** lists the defaults and shows the current global scope.

Set the application ID tag key in **Executive → CISO overview → Load Executive portfolio evidence and what-if**. The default is `ApplicationId`; the tag key must match its exact casing. A resource without a matching, nonblank tag is **Unmapped**. Verify your resource tags and authoritative application inventory before using the rollup as portfolio coverage. Counts represent unhealthy assessment records, not unique vulnerabilities, assets, or applications.

The **Executive Posture what-if** is a planning scenario, not a forecast. It assumes no new findings, unchanged scope, and successful reassessment; it does not predict Secure Score, incidents, or business loss. At 0%, the estimate remains at the observed baseline. Other and unclassified findings are not reduced by the configuration and vulnerability assumptions.

Incident metrics use the global **Log Analytics workspaces** selection and require access to Sentinel `SecurityIncident` data. They cover incidents reported in those workspaces, not necessarily the selected Defender resources. The selector can include up to 100 workspaces; narrow subscription scope and review workspace selection when necessary. Clearing the selection disables log-backed incident panels.

**Known limitation:** incident queries have been observed starting when the incident tab opens despite an explicit run control. To defer these queries, clear the workspace selection before opening the tab; the explicit control is not currently a reliable default-off gate.

## Test-tenant validation

The Executive what-if and Application groups panels rendered without query errors in the tested tenant. Changing both what-if assumptions changed the estimate, and restoring them to 0% restored the baseline. Application groups returned **Unmapped** for that test scope; this is a scope-specific tag-mapping result, not evidence that the workbook-wide mapping is broken or complete. No tenant-specific counts or resource identifiers are published here.

## Changelog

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

This workbook adapts material from the repository's Defender CSPM, Coverage, Regulatory compliance, and cost-planning workbooks. These are snapshots; later changes to their source workbooks are not automatically incorporated. See the repository [LICENSE](../../../LICENSE) for license terms and notices.

## Contributor validation

From the repository root, validate workbook structure with:

```shell
npm test -- test/jsonValidationTest.js --grep "Validating Workbooks" --timeout 30000
```

Schema validation does not establish Azure query execution, data completeness, numerical accuracy, or tenant-specific behavior. For manual import and testing guidance, see the repository [testing guide](../../../Documentation/Testing.md).

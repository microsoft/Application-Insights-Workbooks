# <img src="./Images/ninja-cat.png" alt="" width="40" height="40" /> Defender for Cloud Estate

See what Microsoft Defender for Cloud reports across the subscriptions you can access. Pick a profile for your role, narrow the scope to the resources you care about, and follow links to Azure to investigate. The workbook is read-only: it doesn't change protection settings, dismiss alerts, or assign work.

## Get started

1. Open **Defender for Cloud Estate** in Azure Workbooks if it's available in your gallery. To import the files yourself, [follow the manual import steps](#manual-import).
2. In **Settings → Scope**, check your **Subscriptions** and **Log Analytics workspaces**. **All** means everything you can see within the current selection, not necessarily every resource your organization owns. Review your workspace selection after changing subscriptions.
3. Choose a **Profile View** in Settings. **Verify settings**, just below **Scope**, shows what is selected. Profiles change the header and navigation, not your access.
4. Open a view, select a row to see more detail where indicated, and confirm the scope again when following a link to another Azure page.

You need read access to the selected subscriptions and the workspaces you want to query. Some views also need the relevant Defender plans, connectors, or Sentinel incident data. Historical views depend on exports and retained data.

## Choose a profile

| Profile | Who it's for | Where to start |
|---|---|---|
| <img src="./Images/profile-security-hunter.png" alt="" width="28" height="28" /> **Security Hunter** | Analysts investigating alerts and exposure | **Posture & investigations** for alerts, attack paths, and findings. Use **Security operations** for operational follow-up and **Assurance & inventory** for reporting and provider plans. |
| <img src="./Images/profile-security-manager.png" alt="" width="28" height="28" /> **Security Manager** | Teams prioritizing remediation and tracking response | **Security operations → Overview** for a status check, then open the remediation queue, vulnerability views, or response metrics. |
| <img src="./Images/profile-executive.png" alt="" width="28" height="28" /> **Executive** | Leaders deciding what needs attention | **Executive overview** for reported risks and evidence gaps, **Action priorities** for recurring issues, and **Incidents & time to close** for response evidence. |

## Settings

| Setting | Default | What you can change |
|---|---|---|
| **Subscriptions** | All | Review all subscriptions you can see in the current Azure scope or choose specific subscriptions. |
| **Log Analytics workspaces** | All | Review the workspaces found in the selected subscriptions (up to 100), select specific workspaces, or clear the selection to disable log-backed incident views. |
| **Profile View** | Security Hunter | Switch between Security Hunter, Security Manager, and Executive. |
| <img src="./Images/ninja-cat-field-tip.png" alt="" width="18" height="18" /> **Ninja Cat field guide** | On | Show or hide optional tips. Essential guidance stays visible. |
| <img src="./Images/ninja-cat-prompt.png" alt="" width="18" height="18" /> **Ninja Cat AI prompts** | On | Show or hide suggested prompts. The workbook never runs them; use an approved AI tool and don't paste sensitive data. |
| **Global trend time range** | Last 7 days | Choose 7, 14, or 30 days, or 3 or 6 months. Applies to supported history views, not fixed incident and diagnostic windows. |
| **Paged table limit** | 100 | Browse up to 100, 250, or 500 rows in supported tables. This doesn't change totals, charts, or fixed previews. |
| **Rows per page** | 25 | Choose 10, 25, 50, or 100 rows per page. Use the paging buttons or, for open incidents, the page picker. |
| <img src="./Images/ninja-cat-changelog.png" alt="" width="18" height="18" /> **Changelog** | Off | Show the workbook's release notes. |

**Security operations** is a section available in both technical profiles. Opening it does not switch profiles; use **Profile View** in Settings to switch profiles. Its **Overview**, **Remediation queue**, and **Vulnerability management** tabs appear below the main menu.

Use **Reset page filters** where available, or **Reset what-if inputs** for Executive planning assumptions. **Reset workbook** restores shared settings such as the profile, trend range, and paging without changing the selected subscriptions or workspaces. To change those selections, use **Settings → Scope**. None of these actions clears built-in grid search or column sorting. Use **Sort all pages** where offered.

## What the workbook can tell you

| View | Use it to |
|---|---|
| **Posture and recommendations** | Compare subscription scores, review reported controls, and identify recurring high-priority recommendations. The classic Secure Score shown here is not Defender's newer risk-based Cloud Secure Score. |
| **Alerts, attack paths, and findings** | Follow reported alerts to their evidence, investigate connected exposures, and review vulnerability observations across machines, containers, and other supported workloads. |
| **Response and incidents** | Review open incidents and creation-to-closure times from selected Sentinel workspaces. This is separate from the Defender alert backlog and doesn't establish resolution time or SLA performance. |
| **Assurance and inventory** | Check compliance reporting, connected providers, plan settings, reported software, DevOps evidence, and Zero Trust indicators. A plan or connector record doesn't establish that a scan ran, a resource is protected, or a control passed. |
| **Planning and diagnostics** | Try posture what-if scenarios, review cost planning estimates, and check scope or log and export setup. Scenarios are not forecasts; estimates are not bills. |

An empty result may mean the source is missing, inaccessible, or outside your selection. Verify important findings in [Defender for Cloud](https://learn.microsoft.com/azure/defender-for-cloud/defender-for-cloud-introduction) or [Microsoft Sentinel](https://learn.microsoft.com/azure/sentinel/overview) before acting.

In **Security Hunter → Assurance & inventory → DevOps evidence**, choose **Repository platform → GitHub** to see GitHub records in **Application delivery evidence** and **Show reported DevOps repositories**. Choose **All** to see every reported platform. If a platform is empty, check its connector and the selected subscriptions in **Settings → Scope**.

In **Cost planning reference**, use **Reset estimate inputs** to restore plan, connector, and discount defaults. In **API planning lab**, **Reset API what-if inputs** resets the comparison without changing the plan applied to the overall estimate. Check **Unpriced AKS pools** before relying on the subtotal: it excludes pools whose VM size or node count the workbook can't price.

### Manual import

Use the [Azure Workbooks Advanced Editor](https://learn.microsoft.com/azure/azure-monitor/visualize/workbooks-create-workbook) to paste and apply [DefenderForCloudEstate.workbook](./DefenderForCloudEstate.workbook). **Provider plans** loads separately. If its gallery template isn't available, import [ProviderPlans.workbook](./Provider%20Plans/ProviderPlans.workbook) into a separate workbook and save it as a **shared workbook**. Then edit the **Provider plans** group in the main workbook, choose **From a template**, replace its template ID with the shared workbook's full Azure resource ID, and select **Load**. Give readers access to the shared workbook as well as the data sources. The other views don't require this companion.

## <img src="./Images/ninja-cat-changelog.png" alt="" width="22" height="22" /> Changelog

| Version | What's changed |
|---|---|
| **v0.10** | Keeps the selected profile and main menu when opening **Security operations**, and places its submenus directly below the main navigation. |
| **v0.09** | Improves high-severity alert and API plan coverage views, corrects AKS vCPU estimates for recognized VM sizes, keeps AWS accounts with unpriced serverless usage visible, and gives cost planning and Provider plans their own resets. |
| **v0.08** | Fixes DevOps platform labels and adds a **Repository platform** picker for GitHub, Azure DevOps, and GitLab inventory. **All** is the default. |
| **v0.07** | Makes **Reset workbook** repeatable without changing scope, adds **Reset what-if inputs**, moves Zero Trust resets next to their filters, and explains how to link Provider plans after a manual import. |
| **v0.06** | Adds an open-incidents page picker and fixes subscription details, connector chart selection, and the Manager queue search reset. Shows the full 100-row software preview and counts each container package CVE once at its highest reported severity. Provider plans loads separately. |
| **v0.05** | Makes the Settings scope apply across views and adds paging buttons to supported tables. |
| **v0.04** | Introduces profile-specific headers, shared scope and settings, Ninja Cat tips and prompts, and separate workbook and page resets. |

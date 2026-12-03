# How to test your changes

Testing changes to a template can be done in two primary ways:

1. [**Using Advanced Mode**](#using-advanced-mode): Works locally in your browser, exclusively for you.
2. [**Redirecting to a GitHub Branch**](#redirecting-the-gallery-to-a-github-branch): Allows anyone with the URL to test changes temporarily; slightly more complicated but widely accessible.

## Using Advanced Mode

If you're only modifying a workbook, you can test your changes locally without any usage of Git. Follow these steps:

1. **Create an empty workbook.**
2. **Access Advanced Mode.**
3. **Paste the contents of the `.workbook` template file into Advanced Mode.**
4. **Click on the `Apply` button.**

> [!TIP]
> If your template content is valid, it will appear in the view. If not, you'll receive an error notification explaining why your content is invalid.

## Redirecting the Gallery to a GitHub Branch
  
> [!IMPORTANT]
> This feature flag is intended for short-term testing and not as a permanent solution.

To test changes in an existing template without merging to master or altering galleries, you can use the `feature.workbookGalleryBranch` setting. This setting instructs the Workbooks view to fetch content from a specific GitHub branch for testing purposes. Other users can also view these changes.

### Steps

1. **Make Changes to Your Branch**: Implement the desired modifications on your branch.
2. **Push to GitHub**: Once changes are made, push the branch to our GitHub repository.
3. **Update Portal URL**: Append `?feature.workbookGalleryBranch=[name of branch]` to the portal URL. For example: `https://portal.azure.com/?feature.workbookGalleryBranch=master`.

   If this worked, a banner will display in the gallery indicating the redirection:

   ![Workbook gallery branch message](./Images/GalleryRedirectWarning.png)

   If it did not work, you will see an error banner indicating why it did not work. Most commonly this is a typo in the branch name, or invalid JSON content in your gallery or template files.

### Limitations

- **Performance**: Loading workbooks from GitHub may slow down loading times and lead to throttling errors if too many items are loaded in a short succession of time.

### Troubleshooting

1. How do I know if content is being served from my GitHub branch?
    - Press on `F12` or `Ctrl+Shift+I` to bring up the developer console.
    - Switch to the network tab, and filter by the "GitHub" keyword.
    - Navigate to a workbook gallery (For example: Azure Monitor -> Workbooks)
    - Inspect that the gallery file loaded is from your own gallery:
    ![Troubleshooting image](./Images/TestDeployTroubleshooting.png)
    - Visit your modified workbooks and galleries. Ensure your changes are being reflected.

2. For other general template troubleshooting, see [Template troubleshooting](./Contributing.md#troubleshooting) in the contributing guide.

If after trying these steps you can't deploy your gallery or templates, [file an issue](https://github.com/microsoft/Application-Insights-Workbooks/issues) and we'll help debug the problem.

## "feature.workbookGalleryRedirect" No longer available

> [!WARNING]
> As of June 2024, a previous third testing option, for uploading an entire template gallery package to an external site or storage account for testing, is no longer available. 
>
> Passing the `feature.workbookGalleryRedirect` feature flag will be ignored. Use the [Redirecting to a GitHub branch](#redirecting-the-gallery-to-a-github-branch) instructions above instead.

## Workbook-specific automated tests

You can add automated tests for your workbook. The PR build runs them **only when a file in your top-level workbook folder changes**. If a test fails, the PR build fails.

### How to add a test
1. Create a `*.test.js` file in your workbook folder, for example `Workbooks/SDKStats/SDKStats.test.js`. Do not use the root `/test` folder.
2. Use `mocha` and `chai`. Load your workbook with `readWorkbook` from `test/helpers/workbook.js`, or build paths from `__dirname`.
3. Run it locally: `npx mocha --forbid-only "Workbooks/<YourFolder>/**/*.test.js"`.

### Rules
These rules keep `scripts/generateTemplates.js` working. The checks in `test/workbookTestGuards.js` run on every PR. They fail the build for the location, test data and `require` rules. You must follow the other rules yourself. This includes the file name: a file that does not end in `.test.js` is never run.

- Test files go in `Workbooks/<YourFolder>/`. **Do not put workbook tests in the root `/test` folder.** Tests there run on every PR, for every workbook. Do not put tests in `Cohorts/` or `gallery/` either.
- Name test files `*.test.js`.
- Do not add test data ending in `.workbook`, `.cohort`, `.armtemplate` or `.json` in folders named `test`, `tests`, `fixture`, `fixtures` or `__fixtures__`. The scripts read them as real templates. Keep test data inside the test file.
- Only `require` Node built-ins, relative files, or packages in the root `package.json`.
- Do not generate extra files when your tests run (for example logs or output files) inside `Workbooks/`, `Cohorts/` or `gallery/`.
- Do not use `.only`. It fails the build when your workbook tests run.

### Best practices
- **Test behavior that can break.** Check parameters, query filters, conditional visibility, links between workbooks and other things a change could break by mistake. Skip checks that only repeat the workbook content.
- **Find items by name, not by position.** Look up a step by its `name` (like `SDKStats.test.js` does). Index lookups break when someone adds a step.
- **Check the important part.** Use `assert.include` for the part of a query that matters, such as one filter line. Avoid comparing a full query or the full JSON.
- **Give clear failure messages.** Say what was expected, for example `assert.exists(chart, 'Failed Telemetry Chart must exist')`.
- **Keep tests small.** One test checks one thing. Use a loop to cover similar cases, such as each chart or each parameter.
- **Load the workbook once.** Read the file at the top of the test file, or use `readWorkbook`, and do not change it.
- **Keep tests fast and offline.** Do not call Azure or the network. Read local files only.
- **Make tests stable.** Do not depend on dates, order of files or the current folder. Build paths from `__dirname`.
- **Run the test before you push.** Break the workbook on purpose to confirm the test fails, then fix it.
### What runs when
| Change | What runs |
|---|---|
| Any PR | Global tests in `test/` (`npm test`) |
| PR touching `Workbooks/<YourFolder>/` | Your `*.test.js` files, in addition |
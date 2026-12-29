# Installation and setup

Written for: a non-developer who needs to load the extension in Chrome and use it on a people list.

## 1. Build the extension

Requirements: Node.js 20 or newer, npm, Google Chrome 116 or newer.

```bash
cd afterquery-xray-finder
npm install
npm test        # 33 unit tests (LinkedIn parsing, queries, imports, matching, exports, repository)
npm run build   # type-check, then produce ./dist
```

`dist/` contains `manifest.json`, `sidepanel.html`, `service-worker.js` and the assets.

## 2. Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `dist/` folder (not the project root).
4. Pin the extension. Click its icon to open the side panel.

After each rebuild, click the reload icon on the extension card.

To update to the latest version from GitHub, run `npm run update`. It pulls the latest code, installs dependencies, and rebuilds `dist/`. Then reload the extension in `chrome://extensions`. Chrome never updates an unpacked extension by itself.

## 3. Google Sheets sign-in (optional, needed only for Sheets import/export)

Chrome needs an OAuth client for the extension itself.

1. In Google Cloud Console, create a project and enable the **Google Sheets API**.
2. Under **Google Auth Platform → Clients**, create a client of type **Chrome App** (Application type "Chrome extension") and enter the extension ID shown on `chrome://extensions`.
3. Copy the client ID into `dist/manifest.json` (or into `public/manifest.json` before building), replacing `REPLACE_WITH_YOUR_OAUTH_CLIENT_ID.apps.googleusercontent.com`:

   ```json
   "oauth2": {
     "client_id": "1234567890-abc.apps.googleusercontent.com",
     "scopes": ["https://www.googleapis.com/auth/spreadsheets"]
   }
   ```

4. Reload the extension. In **Settings → Test Google Sign-In**, approve access.
5. In **Settings**, paste the spreadsheet ID (the long string in the sheet URL between `/d/` and `/edit`) and the sheet name.

Until step 3 is done, everything else still works; only the Google Sheets buttons fail with a sign-in error.

## 4. Optional AI analyzers

The default **rule-based** analyzer needs nothing and sends no data anywhere.

| Option         | Setup                                                                                               | Notes                                                 |
| -------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Ollama (local) | Install Ollama, run `ollama pull llama3.1`, then `OLLAMA_ORIGINS=chrome-extension://* ollama serve` | Settings: URL `http://localhost:11434`, model name.   |
| Claude API     | Anthropic API key                                                                                   | Settings: key and model (default `claude-haiku-5-5`). |
| OpenAI API     | OpenAI API key                                                                                      | Settings: key and model (default `gpt-4o-mini`).      |

AI analyzers send job descriptions and the captured public snippets to the provider you choose. Keys are stored in the extension's local storage on this computer only.

## 5. Daily workflow

1. **People tab**: upload the CSV/XLSX, paste TSV rows, add one person, or import from Google Sheets. The list shows each person with a **Remove** button, and **Remove All People** clears everyone. Required columns: `User ID` and either `Full Name` or both `First Name` and `Last Name` (the full name is built from them). Optional: `Issue URL`, `Country`, `Age`. Each new person gets a search query automatically.
2. **Jobs tab**: upload the job file. Required column: `Description`. Optional: `Job ID`, `Job Title`, `Issue URL`. The list shows each job with a **Remove** button, and **Remove All Jobs** clears them all. Removing a job also removes its results.
3. **Search**:
   - **Open Search** opens the Google query in a new tab (only when you click).
   - **Copy Query** copies the query text.
   - On a Google results page, each LinkedIn profile result gets a **Save to finder** button. Clicking it saves that one result's link and snippet for the current person and analyzes it. Only the result you click is read.
   - In the side panel, **Collect LinkedIn Results From This Page** reads every LinkedIn profile result on the Google search page in the active tab and also follow the loop pages, once, when you click. It must visit other pages. Results are analyzed as one batch.
   - Or, in the Google results, copy LinkedIn profile links. Then either:
     - right-click a LinkedIn profile link and choose **Save LinkedIn Profile**, or
     - paste one or more links into the **Paste profile links** box and click **Save Links and Analyze**.
   - Right-click selected text on a result and choose **Save selected text as X-ray evidence** to store it as evidence for the current person.
4. Each capture is validated, normalized and de-duplicated, then compared against every imported job automatically.
5. **Mark Search Complete** moves to the next person. **Skip Person** skips the current one. **Next Search** opens the next pending search without completing the current one.
6. **Results**: download CSV or Excel, or **Append New to Sheets**. Only rows not yet sent to the sheet are appended, so repeated clicks do not duplicate rows.

## Export format

Every export has exactly six columns, in this order:

`Full Name, User ID, LinkedIn URL, Job ID, Job Title, Match Score`

`Match Score` is an integer from 0 to 100. The CSV includes a UTF-8 byte-order mark so Excel shows accented names correctly. When the sheet is empty, the header row is written first.

## Troubleshooting

| Symptom                                               | Fix                                                                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Could not read Google Sheet" or sign-in error        | Check the OAuth client ID and that the extension ID matches the client; reload the extension.                                                              |
| "Missing required column(s)"                          | Include `User ID` and either `Full Name` or both `First Name` and `Last Name`.                                                                             |
| Right-click capture says "No pending search"          | Import a people list first.                                                                                                                                |
| Right-click capture says "Not a LinkedIn profile URL" | Only `linkedin.com/in/<name>` links are accepted (company, job and feed pages are not).                                                                    |
| Ollama errors                                         | Make sure `ollama serve` is running and `OLLAMA_ORIGINS` allows the extension.                                                                             |
| A result was rejected as "name not in result"         | The result text did not contain both the first and last name from your list. Check the name matches LinkedIn, or right-click the link to save it directly. |
| No matches appear                                     | Lower the **Minimum score** slider in Settings, or check that the job description states concrete qualifications (degrees, skills, certifications, years). |

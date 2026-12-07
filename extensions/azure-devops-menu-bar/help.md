# Connect Azure DevOps

1. In Azure DevOps, open **User settings → Personal access tokens → New Token**. Choose your organization or collection and a short expiration. Enable **Code (Read)**, **Identity (Read)**, and **Build (Read)**. Use **Show all scopes** if necessary. Never use Full access.
2. Choose Services or Server. For Services enter the organization (for example, `contoso`) and leave the Server Base URL blank.
3. For Server 2022.1+, enter the HTTPS installation URL before the collection (for example, `https://devops.example.com/tfs`) and the collection in **Organization or Collection**. A trusted certificate and PAT authentication are required.
4. Enter the exact project name or GUID and paste the PAT into the password field. Leave the REST overrides blank unless troubleshooting.
5. Optional: enter comma-separated project names or GUIDs in **PR-Only Projects** to monitor additional projects in the same organization or collection. Only PRs assigned to one of your groups appear from these projects; direct-only assignments do not. Pipelines and approvals stay in the main project. After changing or clearing this field, open **Browse Pull Requests** and let it finish syncing the setting to the menu.

**Release (Read)** is optional for classic releases. **Graph (Read)** is optional on Services. Missing Release access does not stop PR and build monitoring. See the README for scope details and troubleshooting.

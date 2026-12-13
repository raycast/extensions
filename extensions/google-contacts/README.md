# Google Contacts

Search, create, edit and delete your Google Contacts from Raycast.

![Detail View](media/detail-view.png)

![Grid View](media/gallery-view.png)

## Setup

The extension uses your own Google Cloud OAuth Client ID.

1. **Enable the People API.** Open the [People API page](https://console.cloud.google.com/apis/library/people.googleapis.com) and click **Enable**. [Create a project](https://console.cloud.google.com/projectcreate) first if you don't have one.
2. **Set up the consent screen.** Open [Google Auth Platform](https://console.cloud.google.com/auth/overview), choose **External**, and fill in the required fields. Under **Audience**, add your Google account as a test user.
3. **Create a Client ID.** Open [Clients](https://console.cloud.google.com/auth/clients), create a client with application type **iOS** and bundle ID `com.raycast`, then copy the Client ID.
4. **Add it to Raycast.** Open any Google Contacts command and paste the Client ID when asked.

## Commands

- **Search Contacts:** browse and search your contacts in List, Detail or Grid view. Search ignores accents and matches names, email addresses, companies and phone numbers. Filter by label, star contacts and switch between first-name and last-name sorting from the Action Panel.
- **Create Contact:** add a contact with the full form. Edit Contact uses the same form.
- **Quick Add Contact:** add a contact from the root search with a first name, and optionally a last name and email address.
- **Google Contacts (AI):** lets Raycast AI search, create, update and delete contacts. Changes ask for confirmation first.

## Preferences

- **Default View:** List, Detail or Grid.
- **Sort Contacts By:** first name or last name.

## FAQ

**Why the iOS application type?**
Raycast signs in through the `com.raycast` redirect, which Google only allows for iOS clients.

**I get `Error 403: access_denied` when I sign in.**
Add your Google account as a test user under **Audience**. Apps in Testing mode only let listed test users sign in, including the account that created the project.

**Should I publish the OAuth app?**
No. Contacts is a restricted scope, so publishing needs Google's verification. Testing mode is enough for signing in to your own data.

**"Google People API is not enabled in your project"**
Enable the [People API](https://console.cloud.google.com/apis/library/people.googleapis.com) in the same project as your Client ID. If you just enabled it, wait a minute and try again.

**Is my data safe?**
Raycast handles sign-in locally with OAuth PKCE and stores your tokens securely. The extension only talks to Google's APIs.

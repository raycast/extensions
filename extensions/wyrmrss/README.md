# WyrmRSS for Raycast

Browse unread articles and your Read Later list from a self-hosted WyrmRSS instance. Use **Browse Feeds** to open those views for a specific subscription. Open a preview to mark an article read or unread, save it for later, or open the original page. Search filters the articles currently loaded.

Inspired by [Semyon Surkov’s FreshRSS extension](https://github.com/raycast/extensions/tree/main/extensions/freshrss). See [LICENSE](LICENSE).

## Set up in Raycast

1. Use a self-hosted WyrmRSS instance running v0.43.0 or later. An instance admin enables Fever in **Settings → Integrations → Fever**.
2. Set a Fever password in the same section. Use your WyrmRSS username and the separate Fever password.
3. Open an extension command in Raycast and enter the instance base URL (for example, `https://rss.example.com`), username, and Fever password.
4. Open **Browse Articles** for unread and saved posts, or **Browse Feeds** to choose a subscription.

See the [WyrmRSS Fever setup guide](https://github.com/wyrmrss/WyrmRSS/blob/main/site/src/content/docs/integrations/fever.md).

## Test in Floe

1. Enable Fever on a test WyrmRSS instance and set a Fever password for your test account. Subscribe to a feed with an unread post.
2. From this checkout, copy the extension into Floe and install its dependencies.

   ```sh
   ./scripts/install-floe.sh
   ```

3. Open Floe Settings → Commands → WyrmRSS. Enter the WyrmRSS base URL, your username, and the Fever password.
4. Launch **Browse Articles**. Preview an unread article and use the action menu to mark it read, mark it unread again, and save it for later. Switch the dropdown to **Read Later**. Confirm that the article appears there and that changes also appear in WyrmRSS.
5. Try an invalid Fever password and check that the command reports a sign-in failure. Record the Floe and WyrmRSS versions when reporting a result.

Rerun the script to sync edits into Floe. If Floe uses a custom extensions directory, pass it as the first argument. See the [Floe development guide](https://www.getthaw.app/docs/floe/development#adding-an-extension) for local extension paths.

## Public release

Run `npm ci`, `npm run lint`, and `npm run build`, then smoke-test both commands in Raycast. Capture the article list, an article preview, and the feed list with Raycast’s **Capture Window** command using sample data. Submit the extension through [Raycast’s publishing workflow](https://developers.raycast.com/basics/publish-an-extension).

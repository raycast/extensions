# Graph Tools for Apollo GraphOS

Find a graph across your GraphOS organizations, browse its schema, check a launch, or run a GraphQL operation without leaving Raycast. You can also open the graph in Apollo Studio or copy its graph ref, such as `storefront@staging`.

Created by an Apollo engineer and maintained as a community project. This is not an official GraphOS product, and Apollo does not endorse or provide technical support for this extension.

The free GraphOS plan includes the schema registry and one day of history for checks and insights. Paid plans keep that history longer. Access to proposals and contracts depends on your plan. See [Apollo GraphOS pricing](https://www.apollographql.com/pricing) for details.

## Connect to GraphOS

Open Explore Graphs in Raycast. By default, the extension prompts you to sign in with GraphOS in your browser.

To use a Personal API key instead, paste only the key into the Personal API Key field in the extension preferences. The extension does not accept graph API keys. Clear the field to use Sign in with GraphOS again.

## Ask Raycast AI

Open **Ask Graph Tools for Apollo GraphOS** in Raycast. The AI tools use the same Sign in with GraphOS or Personal API key as Explore Graphs. If you are not signed in, open Explore Graphs to connect first.

Try these prompts with a graph ref you can access:

- “Find the staging variant for Storefront. What arguments does its `Query.product` field take?”
- “Does this GraphQL operation match the published schema for `storefront@staging`?”
- “Why did the latest failed schema check for `storefront@staging` fail?”
- “What changed in the latest launch? What schema proposals are open?”
- “Which operations had the most errors last hour? Which clients use `Product.price`?”
- “Compare p90 latency for the busiest subgraphs on `storefront@staging` in the last complete hour with the previous hour.”

When an answer includes **Open in Raycast**, follow the link to see the check, launch, proposal, or published schema item. Raycast loads the details from GraphOS when you open the link. A schema link shows the current publication, not a saved copy.

Raycast AI receives the GraphOS data returned by these tools. It does not receive your GraphOS credentials. Use Explore Graphs instead if you do not want to share graph data with Raycast AI.

The AI tools do not run operations, start checks, or make changes in GraphOS.

## Explore a variant

A variant is a named environment for a graph, such as `staging` or `prod`. Explore Graphs groups variants by organization and shows one row per variant.

If you belong to several organizations, use the menu beside the search field to filter by organization. You can also search for a graph ref such as `storefront@staging`.

Choose Pin Variant from the Actions menu to move a variant to Favorites. Favorites stay on this device and respect the organization filter and search. Choose Unpin Variant to move it back.

To skip the graph list next time, select a variant and choose **Create Quicklink** from Actions. You can also create a Quicklink from the Browse Operations or Schema Checks row in Explore Variant. Each link opens that view for the selected variant. It does not run an operation or start a check.

Select a variant and press Enter to explore it in Raycast. Type a few letters to find a tool. For example, type `checks` and press Enter to see schema checks.

In Explore Graphs and Explore Variant, you can also use these shortcuts:

| Action           | macOS   | Windows    |
| ---------------- | ------- | ---------- |
| Open in Studio   | ⌘ Enter | Ctrl Enter |
| Open in Explorer | ⌥ Enter | Alt Enter  |
| Copy Graph Ref   | ⌘ C     | Ctrl C     |

## Browse a schema

1. In Explore Variant, choose Browse Schema.
2. Search for a type, a field, or both, such as `Product.price`.
3. Select a field to see its arguments, return type, description, and any deprecation reason.

If a field returns an object, press Enter to browse its fields. Choose Copy Field Coordinate to copy a name such as `Product.price`.

Choose **Browse Deprecated Fields** in Explore Variant to search by field name or deprecation reason. Select a field and choose View Field Usage to check traffic and recent clients. For output fields you can also choose View Contributing Subgraphs.

Raycast reads the latest published schema from GraphOS without contacting the endpoint. If someone publishes a new schema, choose Refresh Schema from the main schema list.

To start a query or mutation, select a root field and choose Create Starter Operation. Replace the `null` values in Variables with the required inputs. For an object result, add the fields you want alongside `__typename`. Raycast opens the form without sending a request.

## Check a schema change

In Explore Variant, look under Schema Delivery.

- **Schema Checks** show the latest 25 checks. Choose Filter by Branch to narrow the list. On a failed check, choose View Check Errors to see the available details. Choose Copy Errors to copy them.
- **Launches** show recent builds and publications. Open a failed launch to read or copy build errors. For a published launch, choose View Schema Changes to compare it with the previous publication.
- **Schema Changelog** shows changes in the latest publication, grouped by severity.
- **Compare Schemas** compares the selected variant with another variant of the same graph. Raycast compares type definitions locally. It does not check changes against production traffic.
- **Proposals** show proposals for the selected source variant, their revisions, and active reviews.

For the variant README, federation version, contract filters, and linked persisted query list, choose Variant and Subgraphs in Explore Variant. Select an active subgraph to view or copy its published schema.

## Investigate traffic

In Explore Variant, choose Operation Insights or Subgraph Insights to see request or fetch counts, error rates, and p90 latency. At p90, 90% of requests finished within the time shown. Select an operation to see which client versions sent it. These reports show observed traffic, not saved operations.

The default window covers the last complete hour. GraphOS requires the 24-hour and 7-day reports to end at least a day ago. Check the Window row for the exact times.

In Operation Insights or Subgraph Insights, choose **Compare with Previous Window** to compare the current results with the preceding window of the same length. Changes show the difference in counts, error rates in percentage points (pp), and p90 latency in milliseconds. Each report covers up to 50 rows. A missing match does not mean zero traffic.

In Browse Schema, select a field and choose View Field Usage to see requests and errors. View Recent Field Clients covers the start of the selected window through the present. Raycast flags partial results when the report reaches 1,000 rows across fields. Missing data does not mean a field is unused. For federated graphs, choose View Contributing Subgraphs to see which subgraphs supply the field.

## Run an operation

1. In Explore Graphs, select a variant and press Enter.
2. Choose Browse Operations.
3. Open a personal or shared operation collection and select a saved operation. To start from scratch, choose New Operation from Actions instead.
4. Review the endpoint, operation, JSON variables, and headers. If the document contains several operations, choose one by name.
5. Choose Run Operation.

If you already have a GraphQL document on the clipboard, choose **New Operation from Clipboard** in Browse Operations. Raycast opens the form without sending a request. Replace the `null` entries for variables required by the selected operation.

Choose **Validate Against Published Schema** to check the document and the selected operation's JSON variables locally without contacting the endpoint. Only the server can enforce custom scalar rules. Raycast AI validates documents only.

Copy Operation and Copy Variables keep placeholders such as `{{token}}` intact. They also copy any literal values you typed.

**Copy as Curl** creates a template for a POSIX shell. It strips URL parameters and fragments, redacts literal header values, and never inserts remembered values. Review the endpoint path, operation, and variables for secrets before copying or sharing. Replace placeholders and redacted headers before running it.

To try a query without knowing the schema, choose New Operation and enter:

```graphql
query RootType {
  __typename
}
```

The response shows the name of the root query type, usually `Query`.

The endpoint is the URL that receives the request. Raycast uses the URL from Studio if available. You can change it for one run, for example to `http://localhost:4000/graphql`. Running an operation does not save your edits or change the endpoint in Studio.

The response view distinguishes HTTP errors, GraphQL errors, and partial data. It also shows the HTTP status and elapsed time. Choose Copy Response to copy the full body, even if the preview cuts it off. Open Response in Editor writes the full body to a temporary file on your computer.

Raycast stops waiting for a response after 30 seconds and does not retry. The endpoint can still finish the operation. Before you run a mutation again, make sure that it did not already take effect.

## Manage operation collections

In **Explore Graphs**, select a variant and choose **Browse Operations**. Open Actions to create a collection, even if the list is empty. You can also create one from **Save as New Operation** without leaving your draft.

Collections are personal by default. If you have permission, select **Share with my organization** when you create a collection. Review the variant and visibility before confirming. If you manage a collection, you can rename it or edit its description.

Choose **Favorite Collection** to move it to the top of its personal or shared section. This updates your favorites in GraphOS Studio. **Unfavorite Collection** removes the star. Pinned variants stay local to Raycast.

## Save a new operation

1. In the run form, choose **Save as New Operation** (⌘ S on macOS or Ctrl S on Windows).
2. Enter a new name and choose a personal or shared operation collection you can edit.
3. Review the destination, document, and variables. Choose **Save New Operation** and confirm.

This creates a copy in GraphOS. It does not run the operation or change the original. If the document contains several operations, the copy includes the entire document and the selected operation's variables. Raycast AI cannot save operations.

Raycast keeps placeholders such as `{{token}}` intact. It does not include headers, the endpoint, or remembered placeholder values in the copy. **Replace any secrets you typed directly with placeholders before saving.** Raycast checks for common credential fields but cannot identify every secret. Other members can read operations in a shared collection.

## Change a saved operation

Open a collection and select a saved operation.

- **Duplicate Operation** opens a copy of the saved document and variables. Choose a new name and a destination collection. The copy does not include headers.
- **Rename Operation** changes the name in the collection, not the GraphQL document.
- **Delete Operation** removes the operation for everyone who uses that collection. Check the name and collection before you confirm. You cannot undo this in Raycast.

To update an operation you can edit, open it and change the document or variables. Choose **Review Changes** in Actions. Lines marked `−` show the saved version. Lines marked `+` show your edits. Choose **Update Saved Operation** and confirm to replace the entire document and variables without running it. The update preserves the headers saved in Studio and ignores changes to headers in the run form. **Save as New Operation** still creates a separate copy.

Raycast checks for changes before it updates, renames, or deletes an operation. If someone else changed it, reopen the operation and review the latest version. The check does not lock the operation. If GraphOS does not confirm a change, choose **Refresh Collections** or **Refresh Saved Operations** before trying again. Raycast never retries a write automatically. Raycast AI remains read-only.

## Supply headers and placeholder values

Raycast sends the request directly from your computer to the endpoint. It does not forward your GraphOS sign-in credentials or Personal API key. If the endpoint requires authentication, supply its credentials separately.

For example, to send a bearer token with every operation on a variant:

1. In Explore Graphs, select the variant and press Enter.
2. Under Settings, choose Manage Variant Headers.
3. Enter `Authorization` as the header name and `Bearer {{token}}` as the value.
4. Choose Save Variant Headers.
5. In the run form, enter the token in the `token` field without the `Bearer` prefix.

A placeholder such as `{{token}}` creates one field even if it appears several times in the operation, variables, or headers. Raycast stores placeholder values and variant headers locally for each variant. A header in the run form overrides a variant header with the same name for that run.

To remove remembered values for this variant, choose Clear Placeholder Values in the run form. This keeps the variant headers.

Before you run an operation, make sure that you trust the endpoint. If you change its scheme, host, or port, Raycast shows the new destination and leaves out variant headers. You can choose to include them for that run only. Raycast still sends the operation, variables, and headers from the form, including their placeholder values.

Raycast does not run Studio scripts or import default headers or environment variables from Studio. For operations that require scripts, subscriptions, or file uploads, choose Open in Explorer from Explore Graphs.

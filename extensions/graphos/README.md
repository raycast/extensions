# Graph Tools for Apollo GraphOS

Find a graph across your GraphOS organizations, browse its schema, check a launch, or run a GraphQL operation without leaving Raycast. You can also open the graph in Apollo Studio or copy its graph ref, such as `storefront@staging`.

Created by an Apollo engineer and maintained as a community project. This is not an official GraphOS product, and Apollo does not endorse or provide technical support for this extension.

The free GraphOS plan includes the schema registry and one day of history for checks and insights. Paid plans keep that history longer. Access to proposals and contracts depends on your plan. See [Apollo GraphOS pricing](https://www.apollographql.com/pricing) for details.

## Connect to GraphOS

Open Search Graphs in Raycast. By default, the extension prompts you to sign in with GraphOS in your browser.

To use a Personal API key instead, paste only the key into the Personal API Key field in the extension preferences. The extension does not accept graph API keys. Clear the field to use Sign in with GraphOS again.

## Ask Raycast AI

Open **Ask Graph Tools for Apollo GraphOS** in Raycast. The AI tools use the same Sign in with GraphOS or Personal API key as Search Graphs. If you are not signed in, open Search Graphs to connect first.

Try these prompts with a graph ref you can access:

- “Find the staging variant for Storefront. What arguments does its `Query.product` field take?”
- “Does this GraphQL operation match the published schema for `storefront@staging`?”
- “Why did the latest failed schema check for `storefront@staging` fail?”
- “What changed in the latest launch? What schema proposals are open?”
- “Which operations had the most errors last hour? Which clients use `Product.price`?”

When an answer includes **Open in Raycast**, follow the link to see the check, launch, proposal, or published schema item. Raycast loads the details from GraphOS when you open the link. A schema link shows the current publication, not a saved copy.

Raycast AI receives the GraphOS data returned by these tools. It does not receive your GraphOS credentials. Use Search Graphs instead if you do not want to share graph data with Raycast AI.

The AI tools do not run operations, start checks, or make changes in GraphOS.

## Explore a variant

A variant is a named environment for a graph, such as `staging` or `prod`. Search Graphs groups variants by organization and shows one row per variant.

If you belong to several organizations, use the menu beside the search field to filter by organization. You can also search for a graph ref such as `storefront@staging`.

Choose Pin Variant from the Actions menu to move a variant to Favorites. Favorites stay on this device and respect the organization filter and search. Choose Unpin Variant to move it back.

Open **Favorite Variants** from Raycast to search just your pinned variants. Press Enter to explore one. You can assign a hotkey to this command in Raycast Settings.

Select a variant and press Enter to explore it in Raycast. Type a few letters to find a tool. For example, type `checks` and press Enter to see schema checks.

In Search Graphs and Explore Variant, you can also use these shortcuts:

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

In Browse Schema, select a field and choose View Field Usage to see requests and errors. View Recent Field Clients covers the start of the selected window through the present. Raycast flags partial results when the report reaches 1,000 rows across fields. Missing data does not mean a field is unused. For federated graphs, choose View Contributing Subgraphs to see which subgraphs supply the field.

## Run an operation

1. In Search Graphs, select a variant and press Enter.
2. Choose Browse Operations.
3. Open a personal or shared operation collection and select a saved operation. To start from scratch, choose New Operation from Actions instead.
4. Review the endpoint, operation, JSON variables, and headers. If the document contains several operations, choose one by name.
5. Choose Run Operation.

Choose Validate Against Published Schema to check the document locally without contacting the endpoint. This does not validate the values in Variables. Copy Operation and Copy Variables keep placeholders such as `{{token}}` intact. They also copy any literal values you typed.

To try a query without knowing the schema, choose New Operation and enter:

```graphql
query RootType {
  __typename
}
```

The response shows the name of the root query type, usually `Query`.

The endpoint is the URL that receives the request. Raycast uses the URL from Studio if available. You can change it for one run, for example to `http://localhost:4000/graphql`. Edits in the run form do not change the saved operation or the endpoint in Studio.

The response view distinguishes HTTP errors, GraphQL errors, and partial data. It also shows the HTTP status and elapsed time. Choose Copy Response to copy the full body, even if the preview cuts it off. Open Response in Editor writes the full body to a temporary file on your computer.

Raycast stops waiting for a response after 30 seconds and does not retry. The endpoint can still finish the operation. Before you run a mutation again, make sure that it did not already take effect.

## Supply headers and placeholder values

Raycast sends the request directly from your computer to the endpoint. It does not forward your GraphOS sign-in credentials or Personal API key. If the endpoint requires authentication, supply its credentials separately.

For example, to send a bearer token with every operation on a variant:

1. In Search Graphs, select the variant and press Enter.
2. Under Settings, choose Manage Variant Headers.
3. Enter `Authorization` as the header name and `Bearer {{token}}` as the value.
4. Choose Save Variant Headers.
5. In the run form, enter the token in the `token` field without the `Bearer` prefix.

A placeholder such as `{{token}}` creates one field even if it appears several times in the operation, variables, or headers. Raycast stores placeholder values and variant headers locally for each variant. A header in the run form overrides a variant header with the same name for that run.

To remove remembered values for this variant, choose Clear Placeholder Values in the run form. This keeps the variant headers.

Before you run an operation, make sure that you trust the endpoint. If you change its scheme, host, or port, Raycast shows the new destination and leaves out variant headers. You can choose to include them for that run only. Raycast still sends the operation, variables, and headers from the form, including their placeholder values.

Raycast does not run Studio scripts or import default headers or environment variables from Studio. For operations that require scripts, subscriptions, or file uploads, choose Open in Explorer from Search Graphs.

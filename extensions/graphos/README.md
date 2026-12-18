# Apollo GraphOS for Raycast

Find a graph across your GraphOS organizations and run a GraphQL query or mutation without leaving Raycast. You can also open the graph in Apollo Studio or copy its graph ref, such as `storefront@staging`.

An Apollo engineer created this community-maintained extension. It is not an official Apollo product.

## Connect to GraphOS

Open Search Graphs in Raycast. By default, the extension prompts you to sign in with GraphOS in your browser.

To use a Personal API key instead, paste only the key into the Personal API Key field in the extension preferences. The extension does not accept graph API keys. Clear the field to use Sign in with GraphOS again.

## Browse a schema

A variant is a named environment for a graph, such as `staging` or `prod`. Search Graphs groups variants by organization and shows one row per variant.

1. Select a variant and choose Browse Schema from Actions.
2. Search for a type, a field, or both, such as `Product.price`.
3. Select a field to see its arguments, return type, description, and any deprecation reason.

If a field returns an object, press Enter to browse its fields. Choose Copy Field Coordinate to copy a name such as `Product.price`.

Raycast reads the latest published schema from GraphOS without contacting the endpoint. If someone publishes a new schema, choose Refresh Schema from the main schema list.

## Run an operation

1. Select a variant and open Actions (`⌘ K` on macOS).
2. Choose Browse Operations.
3. Open a personal or shared operation collection and select a saved operation. To start from scratch, choose New Operation from Actions instead.
4. Review the endpoint, operation, JSON variables, and headers. If the document contains several operations, choose one by name.
5. Choose Run Operation.

To try a query without knowing the schema, choose New Operation and enter:

```graphql
query RootType {
  __typename
}
```

The response shows the name of the root query type, usually `Query`.

The endpoint is the URL that receives the request. Raycast uses the URL from Studio if available. You can change it for one run, for example to `http://localhost:4000/graphql`. Edits in the run form do not change the saved operation or the endpoint in Studio.

The response view shows the HTTP status, elapsed time, and any GraphQL errors. If the preview cuts off a large response, choose Copy Response to copy the full body. Open Response in Editor writes the full body to a temporary file on your computer.

## Supply headers and placeholder values

Raycast sends the request directly from your computer to the endpoint. It does not forward your GraphOS sign-in credentials or Personal API key. If the endpoint requires authentication, supply its credentials separately.

For example, to send a bearer token with every operation on a variant:

1. Select the variant in Search Graphs.
2. Open Actions and choose Manage Variant Headers.
3. Enter `Authorization` as the header name and `Bearer {{token}}` as the value.
4. Choose Save Variant Headers.
5. In the run form, enter the token in the `token` field without the `Bearer` prefix.

A placeholder such as `{{token}}` creates one field even if it appears several times in the operation, variables, or headers. Raycast stores placeholder values and variant headers locally for each variant. A header in the run form overrides a variant header with the same name for that run.

Before you run an operation, make sure that you trust the endpoint. If you change the URL, Raycast sends the variant headers and any placeholder values in the request to the new URL.

Raycast does not run Studio scripts or import default headers or environment variables from Studio. For operations that require scripts, subscriptions, or file uploads, choose Open in Explorer from Search Graphs.

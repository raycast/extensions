import {
  print,
  getNamedType,
  isCompositeType,
  isRequiredArgument,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isIntrospectionType,
  isObjectType,
  isScalarType,
  isSpecifiedScalarType,
  isUnionType,
  type GraphQLArgument,
  type GraphQLField,
  type GraphQLInputField,
  type GraphQLNamedType,
  buildSchema,
} from "graphql";

export type CoordinateKind = "OBJECT_FIELD" | "INPUT_OBJECT_FIELD" | "ENUM_VALUE";

export type SchemaItem = {
  kind?: CoordinateKind;
  starter?: { query: string; variables: string };
  coordinate: string;
  signature: string;
  description?: string | null;
  deprecationReason?: string | null;
  target?: string;
};

type Section = { title: string; items: SchemaItem[] };

function inputSignature(input: GraphQLArgument | GraphQLInputField) {
  const value = input.astNode?.defaultValue;
  return `${input.name}: ${input.type}${value ? ` = ${print(value)}` : ""}`;
}

function starterOperation(operation: "query" | "mutation", field: GraphQLField<unknown, unknown>) {
  const args = field.args.filter(isRequiredArgument);
  const definitions = args.map((arg) => `$${arg.name}: ${arg.type}`);
  const inputs = args.map((arg) => `${arg.name}: $${arg.name}`);
  const params = (parts: string[]) => (parts.length ? `(${parts.join(", ")})` : "");
  const selection = isCompositeType(getNamedType(field.type)) ? " {\n    __typename\n  }" : "";
  return {
    query: `${operation} ${field.name}${params(definitions)} {\n  ${field.name}${params(inputs)}${selection}\n}`,
    variables: args.length ? JSON.stringify(Object.fromEntries(args.map((arg) => [arg.name, null])), null, 2) : "",
  };
}

function members(type: GraphQLNamedType, operation?: "query" | "mutation"): SchemaItem[] {
  if (isUnionType(type)) {
    return type.getTypes().map(typeItem);
  }
  if (isEnumType(type)) {
    return type.getValues().map((value) => ({
      coordinate: `${type.name}.${value.name}`,
      signature: value.name,
      kind: "ENUM_VALUE",
      description: value.description,
      deprecationReason: value.deprecationReason,
    }));
  }
  if (!isObjectType(type) && !isInterfaceType(type) && !isInputObjectType(type)) {
    return [];
  }
  const fields: (GraphQLField<unknown, unknown> | GraphQLInputField)[] = Object.values(type.getFields());
  return fields.map((field) => {
    const target = getNamedType(field.type);
    const args = "args" in field && field.args.length ? `(${field.args.map(inputSignature).join(", ")})` : "";
    return {
      coordinate: `${type.name}.${field.name}`,
      kind: isInputObjectType(type) ? "INPUT_OBJECT_FIELD" : "OBJECT_FIELD",
      starter: operation && "args" in field ? starterOperation(operation, field) : undefined,
      signature: "args" in field ? `${field.name}${args}: ${field.type}` : inputSignature(field),
      description: field.description,
      deprecationReason: field.deprecationReason,
      target: isSpecifiedScalarType(target) ? undefined : target.name,
    };
  });
}

function typeKind(type: GraphQLNamedType) {
  if (isObjectType(type)) return "type";
  if (isInputObjectType(type)) return "input";
  if (isInterfaceType(type)) return "interface";
  if (isUnionType(type)) return "union";
  if (isEnumType(type)) return "enum";
  return "scalar";
}

function typeItem(type: GraphQLNamedType): SchemaItem {
  return {
    coordinate: type.name,
    signature: `${typeKind(type)} ${type.name}`,
    description: type.description,
    target: isScalarType(type) ? undefined : type.name,
  };
}

export function indexSchema(document: string) {
  const schema = buildSchema(document, { noLocation: true });
  const roots = new Map([
    [schema.getQueryType(), "Queries"],
    [schema.getMutationType(), "Mutations"],
    [schema.getSubscriptionType(), "Subscriptions"],
  ]);
  const types: SchemaItem[] = [];
  const fields: SchemaItem[] = [];
  const byType = new Map<string, SchemaItem[]>();
  for (const type of Object.values(schema.getTypeMap())) {
    if (isIntrospectionType(type) || isSpecifiedScalarType(type)) continue;
    const definition = typeItem(type);
    types.push(definition);
    const operation =
      type === schema.getQueryType() ? "query" : type === schema.getMutationType() ? "mutation" : undefined;
    const items = members(type, operation);
    byType.set(type.name, isScalarType(type) ? [definition] : items);
    if (isUnionType(type) || (isObjectType(type) && roots.has(type))) continue;
    for (const item of items) fields.push(item);
  }
  const sections: Section[] = [];
  for (const [root, title] of roots) {
    if (root) sections.push({ title, items: byType.get(root.name) ?? [] });
  }
  sections.push({ title: "Types", items: types });
  return { sections, fields, byType };
}

export type SchemaIndex = ReturnType<typeof indexSchema>;

export function deprecatedFields(index: SchemaIndex, search: string) {
  const term = search.trim().toLowerCase();
  return [...index.byType.values()].flatMap((items) =>
    items.filter(
      (item) =>
        (item.kind === "OBJECT_FIELD" || item.kind === "INPUT_OBJECT_FIELD") &&
        item.deprecationReason != null &&
        (item.coordinate.toLowerCase().includes(term) || item.deprecationReason.toLowerCase().includes(term)),
    ),
  );
}

export function searchSchema(index: SchemaIndex, search: string, typeName?: string) {
  const term = search.trim().toLowerCase();
  const sections = typeName ? [{ title: typeName, items: index.byType.get(typeName) ?? [] }] : index.sections;
  if (!term) return sections;
  const all = typeName ? sections : [...sections, { title: "Fields and Values", items: index.fields }];
  const exact: SchemaItem[] = [];
  const matches = all.map(({ title, items }) => {
    const partial: SchemaItem[] = [];
    for (const item of items) {
      const coordinate = item.coordinate.toLowerCase();
      if (coordinate === term) exact.unshift(item);
      else if (coordinate.endsWith(`.${term}`)) exact.push(item);
      else if (coordinate.includes(term)) partial.push(item);
    }
    return { title, items: partial };
  });
  return [{ title: "Exact Matches", items: exact }, ...matches];
}

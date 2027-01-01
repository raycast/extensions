import { Client, collectPaginatedAPI } from "@notionhq/client";
import type { BlockObjectRequest } from "@notionhq/client/build/src/api-endpoints";
import { type Form, showToast, Toast } from "@raycast/api";
import { markdownToBlocks } from "@tryfabric/martian";

import { isMarkdownPageContent, isReadableProperty } from "..";
import { prependDateDivider } from "../block";
import { handleError, isNotNullOrUndefined, pageMapper } from "../global";
import { getNotionClient } from "../oauth";
import type { Page } from "../page";
import { formValueToPropertyValue } from "../page/property";
import { standardize } from "../standardize";

import { DatabaseProperty } from "./property";

export type { PropertyConfig } from "./property";
export type { DatabaseProperty };

async function resolveDataSourceId(notion: Client, databaseOrDataSourceId: string): Promise<string> {
  try {
    await notion.dataSources.retrieve({
      data_source_id: databaseOrDataSourceId,
    });
    return databaseOrDataSourceId;
  } catch {
    // Fall through and try resolving from database metadata.
  }

  try {
    const database = await notion.databases.retrieve({
      database_id: databaseOrDataSourceId,
    });

    if ("data_sources" in database && database.data_sources[0]?.id) {
      return database.data_sources[0].id;
    }
  } catch {
    // Fall back to the provided id if it cannot be resolved.
  }

  return databaseOrDataSourceId;
}

export async function fetchDatabase(pageId: string, silent: boolean = true) {
  try {
    const notion = getNotionClient();
    const dataSourceId = await resolveDataSourceId(notion, pageId);
    const page = await notion.dataSources.retrieve({
      data_source_id: dataSourceId,
    });

    return pageMapper(page);
  } catch (err) {
    if (!silent) return handleError(err, "Failed to fetch database", undefined);
  }
}

export async function fetchDatabases() {
  try {
    const notion = getNotionClient();
    const databases = await collectPaginatedAPI(notion.search, {
      sort: {
        direction: "descending",
        timestamp: "last_edited_time",
      },
      filter: { property: "object", value: "data_source" },
    });
    return databases
      .map((x) => (x.object === "data_source" && "last_edited_time" in x ? x : undefined))
      .filter(isNotNullOrUndefined)
      .map(
        (x) =>
          ({
            id: x.id,
            last_edited_time: new Date(x.last_edited_time).getTime(),
            title: x.title.map((text) => text.plain_text).join("") || "Untitled",
            icon_emoji: x.icon?.type === "emoji" ? x.icon.emoji : null,
            icon_file: x.icon?.type === "file" ? x.icon.file.url : null,
            icon_external: x.icon?.type === "external" ? x.icon.external.url : null,
          }) as Database,
      );
  } catch (err) {
    return handleError(err, "Failed to fetch databases", []);
  }
}

export async function fetchDatabaseProperties(databaseId: string) {
  try {
    const notion = getNotionClient();
    const dataSourceId = await resolveDataSourceId(notion, databaseId);
    const dataSource = await notion.dataSources.retrieve({
      data_source_id: dataSourceId,
    });

    if (!("properties" in dataSource)) return [];

    const propertyNames = Object.keys(dataSource.properties).reverse();

    const databaseProperties: DatabaseProperty[] = [];

    propertyNames.forEach((name) => {
      const property = dataSource.properties[name];
      if (isReadableProperty(property)) {
        if (property.type == "select")
          property.select.options.unshift({
            id: "_select_null_",
            name: "No Selection",
            color: "default",
            description: "No selection",
          });

        databaseProperties.push(standardize(property, "config"));
      }
    });

    return databaseProperties;
  } catch (err) {
    return handleError(err, "Failed to fetch database properties", []);
  }
}

export async function queryDatabase(
  databaseId: string,
  query: string | undefined,
  sort: "last_edited_time" | "created_time" = "last_edited_time",
) {
  try {
    const notion = getNotionClient();
    const dataSourceId = await resolveDataSourceId(notion, databaseId);
    const pages = await collectPaginatedAPI(notion.dataSources.query, {
      data_source_id: dataSourceId,
      page_size: 100,
      sorts: [
        {
          direction: "descending",
          timestamp: sort,
        },
      ],
      filter: query
        ? {
            and: [
              {
                property: "title",
                title: {
                  contains: query,
                },
              },
            ],
          }
        : undefined,
    });

    return pages.map(pageMapper);
  } catch (err) {
    return handleError(err, "Failed to query database", []);
  }
}

export const RELATION_PAGE_LIMIT = 100;

// Relation pickers only need a title and an icon. Querying every page of every
// related database with all of its properties exhausts the extension's memory,
// so only the most recently edited pages are loaded.
export async function queryRelationPages(databaseId: string): Promise<{ pages: Page[]; hasMore: boolean }> {
  try {
    const notion = getNotionClient();
    const dataSourceId = await resolveDataSourceId(notion, databaseId);
    const { results, has_more } = await notion.dataSources.query({
      data_source_id: dataSourceId,
      page_size: RELATION_PAGE_LIMIT,
      filter_properties: ["title"],
      sorts: [
        {
          direction: "descending",
          timestamp: "last_edited_time",
        },
      ],
    });

    return { pages: results.map(pageMapper), hasMore: has_more };
  } catch (err) {
    return handleError(err, "Failed to query database", { pages: [], hasMore: false });
  }
}

type CreateRequest = Parameters<Client["pages"]["create"]>[0];

export async function createDatabasePage(values: Form.Values) {
  try {
    const notion = getNotionClient();
    const { database, content, addDateDivider = false, ...props } = values;
    const dataSourceId = await resolveDataSourceId(notion, database);

    const arg: CreateRequest = {
      parent: { data_source_id: dataSourceId },
      properties: {},
    };

    if (content) {
      const children = isMarkdownPageContent(content)
        ? // casting because converting from the `Block` type in martian to the `BlockObjectRequest` type in notion
          (markdownToBlocks(content) as BlockObjectRequest[])
        : content;
      arg.children = addDateDivider ? prependDateDivider(children) : children;
    }

    Object.keys(props).forEach((formId) => {
      const type = formId.match(/(?<=property::).*(?=::)/g)?.[0] as DatabaseProperty["type"] | null;
      if (!type) return;
      const propId = formId.match(new RegExp("(?<=property::" + type + "::).*", "g"))?.[0];
      const value = values[formId];
      if (value == "_select_null_") return;
      if (!propId || value == null || value === "") return;

      const formatted = formValueToPropertyValue(type, value);
      if (formatted) arg.properties![propId] = formatted;
    });

    const page = await notion.pages.create(arg);

    return pageMapper(page);
  } catch (err) {
    throw new Error("Failed to create page", { cause: err });
  }
}

export async function deleteDatabase(databaseId: string) {
  try {
    const notion = getNotionClient();
    const dataSourceId = await resolveDataSourceId(notion, databaseId);

    await showToast({
      style: Toast.Style.Animated,
      title: "Deleting database",
    });

    await notion.dataSources.update({
      data_source_id: dataSourceId,
      in_trash: true,
    });

    await showToast({
      style: Toast.Style.Success,
      title: "Database deleted",
    });
  } catch (err) {
    return handleError(err, "Failed to delete database", undefined);
  }
}

export interface Database {
  id: string;
  last_edited_time: number;
  title: string | null;
  icon_emoji: string | null;
  icon_file: string | null;
  icon_external: string | null;
}

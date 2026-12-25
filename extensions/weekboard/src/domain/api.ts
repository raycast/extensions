import { Context, Schema } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
  HttpApiSecurity,
} from "effect/http-api";
import {
  ApiToken,
  ApiTokenCreate,
  ApiTokenCreated,
  Archive,
  AuthOptions,
  Daily,
  DailyQuery,
  Forbidden,
  History,
  HistoryQuery,
  Invalid,
  Me,
  Note,
  NoteCreate,
  NotFound,
  NoteUpdate,
  PublicLinkRequest,
  PublicNote,
  RetroPoint,
  RetroPointCreate,
  RetroPrep,
  RetroQuery,
  RolloverRequest,
  RolloverResult,
  SavedView,
  SettingsUpdate,
  SharedBoard,
  ShareRequest,
  Task,
  TaskCreate,
  TaskEvent,
  TaskUpdate,
  ViewCreate,
  ViewUpdate,
} from "./model";

export const SESSION_COOKIE = "wb_session";

export class CurrentUser extends Context.Service<
  CurrentUser,
  { readonly id: string; readonly email: string; readonly name: string }
>()("weekboard/CurrentUser") {}

export class Unauthorized extends Schema.TaggedError<Unauthorized>()(
  "Unauthorized",
  { message: Schema.String },
  {
    httpApiStatus: 401,
  },
) {}

const sessionCookie = HttpApiSecurity.apiKey({ key: SESSION_COOKIE, in: "cookie" });

// The browser signs in with the session cookie; scripts and agents send a personal access token as a bearer.
export class Authentication extends HttpApiMiddleware.Service<
  Authentication,
  { provides: CurrentUser; requires: never }
>()("weekboard/Authentication", {
  security: { session: sessionCookie, bearer: HttpApiSecurity.bearer },
  error: Unauthorized,
}) {}

// Managing tokens takes a browser session: a token must not be able to mint or revoke tokens.
export class SessionAuthentication extends HttpApiMiddleware.Service<
  SessionAuthentication,
  { provides: CurrentUser; requires: never }
>()("weekboard/SessionAuthentication", {
  security: { session: sessionCookie },
  error: Unauthorized,
}) {}

const id = { id: Schema.String };

export class MeApi extends HttpApiGroup.make("me")
  .add(
    HttpApiEndpoint.get("get", "/", { success: Me }),
    HttpApiEndpoint.patch("settings", "/settings", { payload: SettingsUpdate, success: Me }),
  )
  .middleware(Authentication)
  .prefix("/api/me") {}

export class TasksApi extends HttpApiGroup.make("tasks")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(Task) }),
    HttpApiEndpoint.get("history", "/history", { query: HistoryQuery, success: History, error: Invalid }),
    HttpApiEndpoint.get("events", "/:id/events", { params: id, success: Schema.Array(TaskEvent), error: NotFound }),
    HttpApiEndpoint.post("create", "/", { payload: TaskCreate, success: Task, error: Invalid }),
    HttpApiEndpoint.patch("update", "/:id", {
      params: id,
      payload: TaskUpdate,
      success: Task,
      error: [NotFound, Invalid],
    }),
    HttpApiEndpoint.delete("remove", "/:id", { params: id, success: HttpApiSchema.NoContent, error: NotFound }),
    HttpApiEndpoint.post("rollover", "/rollover", { payload: RolloverRequest, success: RolloverResult }),
  )
  .middleware(Authentication)
  .prefix("/api/tasks") {}

export class NotesApi extends HttpApiGroup.make("notes")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(Note) }),
    HttpApiEndpoint.post("create", "/", { payload: NoteCreate, success: Note }),
    HttpApiEndpoint.patch("update", "/:id", {
      params: id,
      payload: NoteUpdate,
      success: Note,
      error: [NotFound, Forbidden, Invalid],
    }),
    HttpApiEndpoint.delete("remove", "/:id", {
      params: id,
      success: HttpApiSchema.NoContent,
      error: [NotFound, Forbidden],
    }),
    HttpApiEndpoint.get("tasks", "/:id/tasks", { params: id, success: Schema.Array(Task), error: NotFound }),
    HttpApiEndpoint.post("share", "/:id/shares", {
      params: id,
      payload: ShareRequest,
      success: Note,
      error: [NotFound, Forbidden, Invalid],
    }),
    HttpApiEndpoint.post("unshare", "/:id/shares/remove", {
      params: id,
      payload: ShareRequest,
      success: Note,
      error: [NotFound, Forbidden],
    }),
    HttpApiEndpoint.post("publicLink", "/:id/public", {
      params: id,
      payload: PublicLinkRequest,
      success: Note,
      error: [NotFound, Forbidden],
    }),
  )
  .middleware(Authentication)
  .prefix("/api/notes") {}

// The daily stand-up and the sprint retro: always work, always the caller's own.
export class RitualsApi extends HttpApiGroup.make("rituals")
  .add(
    HttpApiEndpoint.get("daily", "/daily", { query: DailyQuery, success: Daily }),
    HttpApiEndpoint.get("retro", "/retro", {
      query: RetroQuery,
      success: RetroPrep,
      error: [NotFound, Forbidden, Invalid],
    }),
    HttpApiEndpoint.get("points", "/retro/points", { success: Schema.Array(RetroPoint) }),
    HttpApiEndpoint.post("addPoint", "/retro/points", {
      payload: RetroPointCreate,
      success: RetroPoint,
      error: Invalid,
    }),
    HttpApiEndpoint.delete("removePoint", "/retro/points/:id", {
      params: id,
      success: HttpApiSchema.NoContent,
      error: NotFound,
    }),
  )
  .middleware(Authentication)
  .prefix("/api/rituals") {}

export class ViewsApi extends HttpApiGroup.make("views")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(SavedView) }),
    HttpApiEndpoint.post("create", "/", { payload: ViewCreate, success: SavedView }),
    HttpApiEndpoint.patch("update", "/:id", {
      params: id,
      payload: ViewUpdate,
      success: SavedView,
      error: [NotFound, Forbidden],
    }),
    HttpApiEndpoint.delete("remove", "/:id", {
      params: id,
      success: HttpApiSchema.NoContent,
      error: [NotFound, Forbidden],
    }),
    HttpApiEndpoint.get("board", "/:id/board", { params: id, success: SharedBoard, error: NotFound }),
    HttpApiEndpoint.post("share", "/:id/shares", {
      params: id,
      payload: ShareRequest,
      success: SavedView,
      error: [NotFound, Forbidden, Invalid],
    }),
    HttpApiEndpoint.post("unshare", "/:id/shares/remove", {
      params: id,
      payload: ShareRequest,
      success: SavedView,
      error: [NotFound, Forbidden],
    }),
    HttpApiEndpoint.post("publicLink", "/:id/public", {
      params: id,
      payload: PublicLinkRequest,
      success: SavedView,
      error: [NotFound, Forbidden],
    }),
  )
  .middleware(Authentication)
  .prefix("/api/views") {}

export class ArchiveApi extends HttpApiGroup.make("archive")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Archive }),
    HttpApiEndpoint.post("restoreTask", "/tasks/:id/restore", { params: id, success: Task, error: NotFound }),
    HttpApiEndpoint.delete("purgeTask", "/tasks/:id", {
      params: id,
      success: HttpApiSchema.NoContent,
      error: NotFound,
    }),
    HttpApiEndpoint.post("restoreNote", "/notes/:id/restore", { params: id, success: Note, error: NotFound }),
    HttpApiEndpoint.delete("purgeNote", "/notes/:id", {
      params: id,
      success: HttpApiSchema.NoContent,
      error: NotFound,
    }),
    HttpApiEndpoint.delete("empty", "/", { success: HttpApiSchema.NoContent }),
  )
  .middleware(Authentication)
  .prefix("/api/archive") {}

export class TokensApi extends HttpApiGroup.make("tokens")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(ApiToken) }),
    HttpApiEndpoint.post("create", "/", { payload: ApiTokenCreate, success: ApiTokenCreated, error: Invalid }),
    HttpApiEndpoint.delete("revoke", "/:id", { params: id, success: HttpApiSchema.NoContent, error: NotFound }),
  )
  .middleware(SessionAuthentication)
  .prefix("/api/tokens") {}

export class PublicApi extends HttpApiGroup.make("public")
  .add(
    HttpApiEndpoint.get("note", "/notes/:token", {
      params: { token: Schema.String },
      success: PublicNote,
      error: NotFound,
    }),
    HttpApiEndpoint.get("board", "/views/:token", {
      params: { token: Schema.String },
      success: SharedBoard,
      error: NotFound,
    }),
    HttpApiEndpoint.get("health", "/health", {
      success: Schema.Struct({ ok: Schema.Boolean, version: Schema.String }),
    }),
    HttpApiEndpoint.get("auth", "/auth", { success: AuthOptions }),
  )
  .prefix("/api/public") {}

export class WeekboardApi extends HttpApi.make("weekboard")
  .add(MeApi)
  .add(TasksApi)
  .add(NotesApi)
  .add(RitualsApi)
  .add(ViewsApi)
  .add(ArchiveApi)
  .add(TokensApi)
  .add(PublicApi) {}

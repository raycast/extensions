import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { Effect } from "effect";
import { act, createElement } from "react";
import { isolatedRoot } from "./atomRoot";
import { seedTeakSignIn } from "./raycastApiMock";
import {
  confirmation,
  mockRaycastUi,
  navigation,
  setFormValues,
} from "./raycastUiMock";

const transportGlobals = {
  Response,
  Request,
  Headers,
  ReadableStream,
  WritableStream,
  TransformStream,
};
GlobalRegistrator.register();
Object.assign(globalThis, transportGlobals);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const originalFetch = globalThis.fetch;
mockRaycastUi();
const { confirmAndDeleteTag, RenameTagForm } =
  await import("../components/TagForms");
const { teakAccessToken } = await import("../lib/oauth");

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let starts: unknown[];

const serve = (refuse = false) => {
  starts = [];
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    starts.push(init?.body ? JSON.parse(String(init.body)) : null);
    if (refuse) {
      return Promise.resolve(
        Response.json(
          { code: "TAG_EXISTS", error: "A tag with that name exists" },
          { status: 409 },
        ),
      );
    }
    return Promise.resolve(
      Response.json({
        changed: 3,
        id: "op_1",
        kind: "rename",
        status: "completed",
        total: 3,
      }),
    );
  }) as typeof fetch;
};
const settle = () =>
  act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const renameButton = () =>
  Array.from(container.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === "Rename Tag",
  );
const render = async () => {
  await act(() => {
    root.render(
      createElement(RenameTagForm, {
        onFinished: () => undefined,
        tag: { count: 3, name: "design" },
      }),
    );
    return Promise.resolve();
  });
};

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = isolatedRoot(createRoot(container));
  navigation.pops = 0;
});
afterEach(async () => {
  await act(() => {
    root.unmount();
    return Promise.resolve();
  });
  container.remove();
  globalThis.fetch = originalFetch;
});
afterAll(() => GlobalRegistrator.unregister());

test("a rename that only changes capitals goes to Teak", async () => {
  serve();
  setFormValues({ name: "Design" });
  await render();
  await act(async () => renameButton()?.click());
  await settle();
  expect(starts).toHaveLength(1);
  expect(JSON.stringify(starts[0])).toContain("Design");
  expect(navigation.pops).toBe(1);
});

test("a second submit while the rename starts sends nothing more", async () => {
  serve();
  setFormValues({ name: "Research" });
  await render();
  await act(() => {
    renameButton()?.click();
    renameButton()?.click();
    return Promise.resolve();
  });
  await settle();
  expect(starts).toHaveLength(1);
  expect(navigation.pops).toBe(1);
});

test("a rename Teak refuses keeps the form open", async () => {
  serve(true);
  setFormValues({ name: "Research" });
  await render();
  await act(async () => renameButton()?.click());
  await settle();
  expect(starts).toHaveLength(1);
  expect(navigation.pops).toBe(0);
});

test("leaving the form before Teak answers closes nothing else", async () => {
  starts = [];
  let answer: (response: Response) => void = () => undefined;
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    starts.push(init?.body ? JSON.parse(String(init.body)) : null);
    return new Promise<Response>((resolve) => {
      answer = resolve;
    });
  }) as typeof fetch;
  setFormValues({ name: "Research" });
  await render();
  await act(async () => renameButton()?.click());
  await act(() => {
    root.render(null);
    return Promise.resolve();
  });
  await act(() => {
    answer(
      Response.json({
        changed: 3,
        id: "op_1",
        kind: "rename",
        status: "completed",
        total: 3,
      }),
    );
    return Promise.resolve();
  });
  await settle();
  expect(starts).toHaveLength(1);
  expect(navigation.pops).toBe(0);
});

describe("another account signing in", () => {
  const signInAsAnother = () =>
    seedTeakSignIn({ accessToken: "second", ownerId: "user_2" });
  const seeAccount = () => Effect.runPromise(teakAccessToken);
  const tag = { count: 3, name: "design" };

  beforeEach(async () => {
    await seedTeakSignIn();
    await seeAccount();
  });
  afterEach(async () => {
    confirmation.answer = () => Promise.resolve(true);
    await seedTeakSignIn();
    await seeAccount();
  });

  test("while the question is open deletes no tag", async () => {
    serve();
    confirmation.answer = async () => {
      await signInAsAnother();
      return true;
    };
    expect(await confirmAndDeleteTag(tag, () => undefined)).toBe(false);
    expect(starts).toEqual([]);
  });

  test("while a rename is open closes it and renames nothing", async () => {
    serve();
    setFormValues({ name: "Research" });
    await render();
    await signInAsAnother();
    await act(async () => renameButton()?.click());
    await settle();
    expect(starts).toEqual([]);
    expect(navigation.pops).toBe(1);
  });
});

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const test = require("node:test");
const ts = require("typescript");

// The fixtures never read Raycast preferences or send authenticated requests.
function loadSource(entry, stubs, deadline = AbortSignal) {
  const modules = new Map();
  function load(filename) {
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const nativeRequire = createRequire(filename);
    const requireSource = (name) => {
      if (Object.hasOwn(stubs, name)) return stubs[name];
      if (name.startsWith(".")) {
        const base = path.resolve(path.dirname(filename), name);
        const source = [base + ".ts", base + ".tsx"].find(fs.existsSync);
        if (source) return load(source);
      }
      return nativeRequire(name);
    };
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    });
    new Function("require", "module", "exports", "AbortSignal", outputText)(
      requireSource,
      module,
      module.exports,
      deadline,
    );
    return module.exports;
  }
  return load(path.resolve(__dirname, "..", entry));
}

const profile = {
  id: 1,
  login: "fixture-user",
  name: "Fixture User",
  bio: "This biography has loaded.",
  followers: 4,
  following: 2,
  public_repos: 1,
  created_at: "2020-01-01T00:00:00Z",
  html_url: "https://github.com/fixture-user",
};
const repositories = [
  { id: 2, name: "loaded-repository", html_url: "https://github.com/fixture-user/loaded-repository" },
];
const contributions = { contributionCalendar: { totalContributions: 0, weeks: [] } };
const ready = (data) => ({ data, isLoading: false });
const pending = { isLoading: true };
const failed = (message) => ({ isLoading: false, error: new Error(message) });

function render(states) {
  const element = (type, props) => ({ type, props });
  const Action = Object.assign(() => {}, { OpenInBrowser: "open", CopyToClipboard: "copy", Push: "push" });
  const { default: Command } = loadSource("src/show-github-profile.tsx", {
    "react/jsx-runtime": { jsx: element, jsxs: element },
    "@raycast/api": {
      Action,
      ActionPanel: "actions",
      Detail: "detail",
      Icon: {},
      environment: { appearance: "light" },
      getPreferenceValues: () => ({ username: "fixture-user" }),
      openExtensionPreferences: () => {},
    },
    "@raycast/utils": {
      useCachedPromise: (fn) => ({ ...states[fn.name], revalidate: async () => {} }),
    },
  });
  return Command();
}

test("A stalled contribution request does not hide the profile or repositories.", () => {
  const view = render({
    fetchUserProfile: ready(profile),
    fetchUserRepositories: ready(repositories),
    fetchContributionData: pending,
  });
  assert.match(view.props.markdown, /This biography has loaded/);
  assert.match(view.props.markdown, /loaded-repository/);
});

test("A stalled profile request does not hide repositories that have loaded.", () => {
  const view = render({
    fetchUserProfile: pending,
    fetchUserRepositories: ready(repositories),
    fetchContributionData: ready(contributions),
  });
  assert.match(view.props.markdown, /loaded-repository/);
});

test("A refresh keeps previously loaded content visible.", () => {
  const view = render({
    fetchUserProfile: { ...ready(profile), isLoading: true },
    fetchUserRepositories: { ...ready(repositories), isLoading: true },
    fetchContributionData: { ...ready(contributions), isLoading: true },
  });
  assert.match(view.props.markdown, /This biography has loaded/);
  assert.match(view.props.markdown, /loaded-repository/);
});

test("A failed refresh keeps cached sections visible alongside their errors.", () => {
  const cachedContributions = {
    contributionCalendar: {
      totalContributions: 7,
      weeks: [{ contributionDays: [{ date: "2026-11-13", count: 7, level: 4 }] }],
    },
  };
  const view = render({
    fetchUserProfile: { ...ready(profile), error: new Error("The profile refresh failed.") },
    fetchUserRepositories: { ...ready(repositories), error: new Error("The repository refresh failed.") },
    fetchContributionData: { ...ready(cachedContributions), error: new Error("The contribution refresh failed.") },
  });

  assert.match(view.props.markdown, /This biography has loaded/);
  assert.match(view.props.markdown, /The profile refresh failed/);
  assert.match(view.props.markdown, /loaded-repository/);
  assert.match(view.props.markdown, /The repository refresh failed/);

  const heatmap = view.props.markdown.match(/src="(data:image\/svg\+xml[^"]+)"/);
  assert.ok(heatmap, "The cached contribution heatmap must remain visible.");
  const svg = decodeURIComponent(heatmap[1].slice(heatmap[1].indexOf(",") + 1));
  assert.match(svg, /7 contributions on 2026-11-13/);
  assert.match(svg, />7<\/text>/);
  assert.match(view.props.markdown, /The contribution refresh failed/);
  assert.equal(view.props.isLoading, false);
});

test("An optional request failure leaves successful sections visible.", () => {
  const view = render({
    fetchUserProfile: ready(profile),
    fetchUserRepositories: failed("The repository request timed out."),
    fetchContributionData: failed("The contribution request timed out."),
  });
  assert.match(view.props.markdown, /This biography has loaded/);
  assert.match(view.props.markdown, /The repository request timed out/);
  assert.match(view.props.markdown, /The contribution request timed out/);
  assert.doesNotMatch(view.props.markdown, /total 0/);
  assert.equal(view.props.isLoading, false);
});

test("The main profile does not load third-party chart images.", () => {
  const view = render({
    fetchUserProfile: ready(profile),
    fetchUserRepositories: ready(repositories),
    fetchContributionData: ready(contributions),
  });
  assert.doesNotMatch(view.props.markdown, /thumbnail\.png/);
  assert.ok(view.props.actions.props.children.some((child) => child?.props?.title === "Show Public Activity Charts"));
});

function loadApi(axios, preferences = { githubToken: "fixture-only" }) {
  return loadSource(
    "src/api/github.ts",
    {
      "@raycast/api": { getPreferenceValues: () => preferences },
      "@raycast/utils": { showFailureToast: () => {} },
      axios,
    },
    {
      timeout: (milliseconds) => {
        assert.equal(milliseconds, 15000);
        return AbortSignal.timeout(10);
      },
    },
  );
}

for (const operation of ["fetchUserProfile", "fetchUserRepositories", "fetchContributionData"]) {
  test(`A stalled ${operation} request terminates with a retryable timeout.`, async () => {
    const stalled = (...args) =>
      new Promise((resolve, reject) => {
        const config = args.at(-1);
        assert.equal(config.timeout, 15000);
        config.signal?.addEventListener("abort", () => reject({ isAxiosError: true, code: "ERR_CANCELED" }));
      });
    const api = loadApi({ get: stalled, post: stalled, isAxiosError: (error) => error.isAxiosError === true });
    let timer;
    try {
      await Promise.race([
        assert.rejects(api[operation]("fixture-user"), /15 seconds/),
        new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error("The request did not terminate.")), 100);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  });
}

test("A missing token never produces fabricated contribution data.", async () => {
  const api = loadApi({}, {});
  await assert.rejects(api.fetchContributionData("fixture-user"), /token/i);
});

test("GraphQL failures do not become a successful zero-contribution calendar.", async () => {
  const api = loadApi({
    post: async () => ({ data: { errors: [{ message: "The fixture query failed." }] } }),
    isAxiosError: () => false,
  });
  await assert.rejects(api.fetchContributionData("fixture-user"), /contribution/i);
});

test("Successful GitHub responses preserve profile, repository, and contribution values.", async () => {
  const calendar = {
    totalContributions: 7,
    weeks: [{ contributionDays: [{ date: "2026-11-13", contributionCount: 7, color: "#216e39" }] }],
  };
  const api = loadApi({
    get: async (url) => ({ data: url.includes("/repos?") ? repositories : profile }),
    post: async (url, body) => {
      assert.deepEqual(body.variables, { username: "fixture-user" });
      return { data: { data: { user: { contributionsCollection: { contributionCalendar: calendar } } } } };
    },
    isAxiosError: () => false,
  });
  assert.deepEqual(await api.fetchUserProfile("fixture-user"), profile);
  assert.deepEqual(await api.fetchUserRepositories("fixture-user"), repositories);
  assert.deepEqual(await api.fetchContributionData("fixture-user"), {
    contributionCalendar: {
      totalContributions: 7,
      weeks: [{ contributionDays: [{ date: "2026-11-13", count: 7, level: 4 }] }],
    },
  });
});

test("Authentication failures produce recovery instructions without raw request details.", async () => {
  const api = loadApi({
    get: async () => {
      throw { isAxiosError: true, response: { status: 401 }, message: "Raw request details." };
    },
    isAxiosError: (error) => error.isAxiosError === true,
  });
  await assert.rejects(api.fetchUserProfile("fixture-user"), (error) => {
    assert.match(error.message, /token.*preferences/);
    assert.doesNotMatch(error.message, /Raw request details/);
    return true;
  });
});

test("The contribution heatmap appears before the profile and repositories.", () => {
  const calendar = {
    contributionCalendar: {
      totalContributions: 7,
      weeks: [{ contributionDays: [{ date: "2026-11-13", count: 7, level: 4 }] }],
    },
  };
  const view = render({
    fetchUserProfile: ready(profile),
    fetchUserRepositories: ready(repositories),
    fetchContributionData: ready(calendar),
  });
  assert.match(view.props.markdown.trimStart(), /^<img alt="Contribution Heatmap"/);
  assert.ok(view.props.markdown.indexOf("Contribution Heatmap") < view.props.markdown.indexOf("This biography"));
  assert.ok(view.props.actions.props.children.some((child) => child?.props?.title === "Browse Repositories"));
});

const { summarizeContributions } = loadSource("src/utils/contributionStats.ts", {});
const day = (date, count) => ({ date, count, level: count ? 1 : 0 });

test("Contribution summaries exclude future dates and use an inclusive 30-day window.", () => {
  const summary = summarizeContributions(
    [
      { contributionDays: [day("2026-10-14", 100), day("2026-10-15", 10)] },
      { contributionDays: [day("2026-11-11", 2), day("2026-11-12", 3), day("2026-11-13", 0), day("2026-11-14", 999)] },
    ],
    new Date("2026-11-13T12:00:00Z"),
  );
  assert.deepEqual(summary, { total: 115, last30Days: 15, activeDays: 4, currentStreak: 2, longestStreak: 2 });
});

test("A missing day breaks a streak even when adjacent records have contributions.", () => {
  const summary = summarizeContributions(
    [{ contributionDays: [day("2026-11-10", 1), day("2026-11-12", 1), day("2026-11-13", 1)] }],
    new Date("2026-11-13T12:00:00Z"),
  );
  assert.equal(summary.currentStreak, 2);
  assert.equal(summary.longestStreak, 2);
});

test("A completed inactive day ends the current streak.", () => {
  const summary = summarizeContributions(
    [{ contributionDays: [day("2026-11-10", 1), day("2026-11-11", 1), day("2026-11-12", 0)] }],
    new Date("2026-11-13T12:00:00Z"),
  );
  assert.equal(summary.currentStreak, 0);
  assert.equal(summary.longestStreak, 2);
});

test("A partial calendar week keeps Wednesday in the Wednesday row.", () => {
  const { generateContributionSVG } = loadSource("src/utils/contributionUtils.ts", {});
  const svg = decodeURIComponent(generateContributionSVG([{ contributionDays: [day("2026-11-11", 2)] }]).split(",")[1]);
  assert.match(svg, /<rect x="50" y="180" width="9" height="9"/);
  assert.match(svg, /viewBox="0 0 720 270"/);
});

test("Profile text cannot introduce additional image requests through Markdown.", () => {
  const view = render({
    fetchUserProfile: ready({ ...profile, bio: "![External image](https://example.invalid/image.png)" }),
    fetchUserRepositories: ready(repositories),
    fetchContributionData: ready(contributions),
  });
  assert.doesNotMatch(view.props.markdown, /!\[External image\]\(/);
  assert.match(view.props.markdown, /External image/);
});

const { summarizeActivityBreakdown, generateActivityChartsSVG, formatActivityCharts } = loadSource(
  "src/components/ActivityCharts.ts",
  {},
);

test("Activity breakdown aggregates monthly and weekday totals while excluding future dates.", () => {
  const breakdown = summarizeActivityBreakdown(
    [
      {
        contributionDays: [
          day("2026-10-31", 4), // Saturday
          day("2026-11-01", 6), // Sunday
          day("2026-11-02", 2), // Monday
          day("2026-11-05", 3), // Thursday
          day("2026-11-06", 99), // Future relative to 2026-11-05
        ],
      },
    ],
    new Date("2026-11-05T12:00:00Z"),
  );
  assert.equal(breakdown.total, 15);
  assert.deepEqual(breakdown.months, [
    { key: "2026-10", label: "Oct", count: 4 },
    { key: "2026-11", label: "Nov", count: 11 },
  ]);
  assert.deepEqual(breakdown.weekdays, [
    { label: "Sun", count: 6 },
    { label: "Mon", count: 2 },
    { label: "Tue", count: 0 },
    { label: "Wed", count: 0 },
    { label: "Thu", count: 3 },
    { label: "Fri", count: 0 },
    { label: "Sat", count: 4 },
  ]);
});

test("Public Activity Charts render self-contained SVG charts without third-party OSS Insight images.", () => {
  const weeks = [{ contributionDays: [day("2026-11-11", 5), day("2026-11-12", 2)] }];
  const svgUrl = generateActivityChartsSVG(weeks, "dark", new Date("2026-11-13T12:00:00Z"));
  assert.match(svgUrl, /^data:image\/svg\+xml;charset=utf-8,/);
  const svg = decodeURIComponent(svgUrl.split(",")[1]);
  assert.match(svg, /Monthly contributions/);
  assert.match(svg, /Contributions by day of week/);

  const md = formatActivityCharts({
    username: "fixture-user",
    weeks,
    repositories: [{ ...repositories[0], language: "TypeScript", stargazers_count: 12, forks_count: 3 }],
    appearance: "light",
  });
  assert.doesNotMatch(md, /ossinsight\.io/i);
  assert.match(md, /data:image\/svg\+xml;charset=utf-8,/);
  assert.match(md, /TypeScript \(1\)/);
  assert.match(md, /loaded-repository/);

  const unavailableMd = formatActivityCharts({ username: "fixture-user", weeks: [], repositories: [] });
  assert.match(unavailableMd, /Contribution calendar data is not available yet/);
});

test("Both charts use the same 12 calendar months when a rolling year spans 13 months.", () => {
  const weeks = [
    {
      contributionDays: [
        day("2025-11-20", 9),
        day("2025-12-01", 4),
        day("2026-01-01", 0),
        day("2026-02-01", 0),
        day("2026-03-01", 0),
        day("2026-04-01", 0),
        day("2026-05-01", 0),
        day("2026-06-01", 0),
        day("2026-07-01", 0),
        day("2026-08-01", 0),
        day("2026-09-01", 0),
        day("2026-10-01", 0),
        day("2026-11-12", 11),
      ],
    },
  ];
  const today = new Date("2026-11-13T12:00:00Z");
  const { months, weekdays, total } = summarizeActivityBreakdown(weeks, today);
  assert.equal(months.length, 12);
  assert.equal(months[0].key, "2025-12");
  assert.equal(total, 15);
  assert.equal(months.reduce((sum, month) => sum + month.count, 0), total);
  assert.equal(weekdays.reduce((sum, weekday) => sum + weekday.count, 0), total);
  const svgUrl = generateActivityChartsSVG(weeks, "light", today);
  const svg = decodeURIComponent(svgUrl.split(",")[1]);
  assert.match(svg, />15 total<\/text>/);
  assert.doesNotMatch(svg, />24 total<\/text>/);
});

test("ActivityChartsDetail reads cached requests and updates once contributions and repositories load.", () => {
  const view = render({
    fetchUserProfile: ready(profile),
    fetchUserRepositories: pending,
    fetchContributionData: pending,
  });
  const pushAction = view.props.actions.props.children.find(
    (child) => child?.props?.title === "Show Public Activity Charts",
  );
  assert.ok(pushAction);
  const ActivityChartsDetail = pushAction.props.target.type;
  assert.equal(typeof ActivityChartsDetail, "function");

  const statesByRender = [
    { fetchUserRepositories: pending, fetchContributionData: pending },
    {
      fetchUserRepositories: ready([{ ...repositories[0], language: "TypeScript", stargazers_count: 5, forks_count: 1 }]),
      fetchContributionData: ready({
        contributionCalendar: {
          totalContributions: 3,
          weeks: [{ contributionDays: [day("2026-11-12", 3)] }],
        },
      }),
    },
  ];

  const element = (type, props) => ({ type, props });
  const Action = Object.assign(() => {}, { OpenInBrowser: "open", CopyToClipboard: "copy", Push: "push" });
  let currentStates = statesByRender[0];
  const { ActivityChartsDetail: LoadedDetail } = loadSource("src/components/ActivityChartsDetail.tsx", {
    "react/jsx-runtime": { jsx: element, jsxs: element },
    "@raycast/api": {
      Action,
      ActionPanel: "actions",
      Detail: "detail",
      Icon: {},
      environment: { appearance: "light" },
    },
    "@raycast/utils": {
      useCachedPromise: (fn) => ({ ...currentStates[fn.name], revalidate: async () => {} }),
    },
  });

  const loadingView = LoadedDetail(pushAction.props.target.props);
  assert.equal(loadingView.props.isLoading, true);
  assert.match(loadingView.props.markdown, /Loading contribution calendar/);
  assert.match(loadingView.props.markdown, /Loading repositories/);

  currentStates = statesByRender[1];
  const loadedView = LoadedDetail(pushAction.props.target.props);
  assert.equal(loadedView.props.isLoading, false);
  assert.match(loadedView.props.markdown, /data:image\/svg\+xml;charset=utf-8,/);
  assert.match(loadedView.props.markdown, /loaded-repository/);
});

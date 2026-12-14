const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { test } = require("node:test");
const ts = require("typescript");

// SubmitForm only sends mounted controls. Temperature is not mounted, so the
// key is absent. This runs ModelForm's real useForm handleSubmit on those values.
const calls = [];
const validationErrors = [];
const nav = {
  popped: false,
  pop() {
    nav.popped = true;
  },
};
const models = {
  isLoading: false,
  async add(model) {
    calls.push({ op: "add", model });
  },
  async update(model) {
    calls.push({ op: "update", model });
  },
};

function useState(init) {
  const slot = { value: typeof init === "function" ? init() : init };
  return [
    slot.value,
    (next) => {
      const value = typeof next === "function" ? next(slot.value) : next;
      slot.value = value;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const messages = Object.values(value).filter((item) => typeof item === "string");
        if (messages.length > 0) validationErrors.push(value);
      }
    },
  ];
}

const reactHooks = {
  useState,
  useRef: (init) => ({ current: init }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useEffect() {},
  useLayoutEffect() {},
  createElement(type, props, ...children) {
    return { type, props: { ...props, children } };
  },
  Fragment: Symbol.for("react.fragment"),
};

function installReactHooks(origLoad) {
  Module._load = function (request, parent, isMain) {
    if (request === "react") return reactHooks;
    if (request === "@raycast/api") {
      return new Proxy(
        { __esModule: true },
        { get: (target, key) => (key in target ? target[key] : function stub() {}) },
      );
    }
    return origLoad.apply(this, arguments);
  };
}

function loadModelForm() {
  const origLoad = Module._load;
  installReactHooks(origLoad);
  try {
    const utils = require("@raycast/utils");
    const filename = path.join(__dirname, "../src/views/model/form.tsx");
    const js = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
      fileName: filename,
    }).outputText;
    const formModule = new Module(filename);
    formModule.filename = filename;
    formModule.paths = Module._nodeModulePaths(path.dirname(filename));
    const mocks = {
      "@raycast/api": {
        Action: Object.assign(function Action() {}, { SubmitForm: function SubmitForm() {} }),
        ActionPanel: function ActionPanel() {},
        Form: Object.assign(function Form() {}, {
          TextField() {},
          TextArea() {},
          Checkbox() {},
          Dropdown: Object.assign(function Dropdown() {}, { Item() {} }),
        }),
        Icon: { SaveDocument: "save" },
        getPreferenceValues: () => ({ reasoningEffort: "none" }),
        useNavigation: () => nav,
      },
      "@raycast/utils": {
        FormValidation: utils.FormValidation,
        useForm: utils.useForm,
        useFetch: () => ({ isLoading: false, data: [] }),
      },
      react: reactHooks,
      uuid: { v4: () => "fixed-id" },
      "csv-parse/sync": { parse: () => [] },
      "../../hooks/useModel": { useModel: () => models },
      "./model-field": { ModelField: function ModelField() {} },
    };
    formModule.require = function (id) {
      if (Object.prototype.hasOwnProperty.call(mocks, id)) return mocks[id];
      if (id.startsWith(".")) {
        const base = path.resolve(path.dirname(filename), id);
        for (const ext of ["", ".ts", ".tsx", ".js", ".cjs", ".json"]) {
          const candidate = base + ext;
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile())
            return origLoad(candidate, formModule, false);
        }
      }
      return origLoad(id, formModule, false);
    };
    formModule._compile(`var React = require("react");\n${js}`, filename);
    return formModule.exports.ModelForm;
  } finally {
    Module._load = origLoad;
  }
}

const ModelForm = loadModelForm();

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  if (!node.props) return;
  for (const value of Object.values(node.props)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else walk(value, visit);
  }
}

// Mounted controls other than temperature. SubmitForm omits the missing field.
function submittedValues() {
  return {
    name: "Writer",
    prompt: "You are a helpful assistant.",
    option: "gpt-6-luna",
    enableReasoningEffortChange: false,
    vision: false,
    pinned: false,
  };
}

async function submit(model) {
  calls.length = 0;
  validationErrors.length = 0;
  nav.popped = false;
  const tree = ModelForm({ model });
  let handleSubmit;
  let temperatureControl = false;
  walk(tree, (node) => {
    if (node.type && node.type.name === "SubmitForm") handleSubmit = node.props.onSubmit;
    const label = node.props && (node.props.id || node.props.title);
    if (label === "temperature" || label === "Temperature") temperatureControl = true;
  });
  assert.equal(typeof handleSubmit, "function");
  const values = submittedValues();
  assert.equal(Object.hasOwn(values, "temperature"), false);
  const accepted = await handleSubmit(values);
  const stored = calls[0];
  return {
    accepted,
    closed: nav.popped,
    storage: stored ? stored.op : null,
    temperature: stored ? stored.model.temperature : undefined,
    errors: validationErrors[0] || {},
    temperatureControl,
  };
}

const saved = (storage, temperature) => ({
  accepted: true,
  closed: true,
  storage,
  temperature,
  errors: {},
  temperatureControl: false,
});

let tail = Promise.resolve();
function testSerialized(name, fn) {
  test(name, () => {
    const run = tail.then(fn);
    tail = run.then(
      () => {},
      () => {},
    );
    return run;
  });
}

testSerialized("creating a model without a temperature field saves and uses 1", async () => {
  assert.deepEqual(await submit(undefined), saved("add", "1"));
});

testSerialized("editing a model without a temperature field saves and keeps 0.4", async () => {
  assert.deepEqual(
    await submit({
      id: "m1",
      name: "Writer",
      prompt: "You are a helpful assistant.",
      option: "gpt-6-luna",
      temperature: "0.4",
      enableReasoningEffortChange: false,
      reasoningEffort: "medium",
      pinned: false,
      vision: false,
      created_at: "2020-01-01T00:00:00.000Z",
      updated_at: "2020-01-01T00:00:00.000Z",
    }),
    saved("update", "0.4"),
  );
});

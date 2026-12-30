/* Runs one command once, in a process of its own, and prints how long it took. Started by benchmark.mjs. */
/* eslint-disable @typescript-eslint/no-require-imports -- it replaces modules as they load, which needs require. */
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
process.env.NODE_ENV = "production";
const React = require("react");
const jsxRuntime = require("react/jsx-runtime");
const renderer = require("react-test-renderer");

const [, , build, name, mode, playlistId, supportPath] = process.argv;

/** The only requests that reach Sonora. Any other could change something, so it's swapped for the last one. */
const READS = [
  { playback: "current-track" },
  { playback: { volume: null } },
  { playback: { mute: null } },
  { playback: { shuffle: null } },
  { playback: { repeat: null } },
  { like: null },
  { queue: "snapshot" },
  { playlists: "list" },
  { provider: "list" },
  { provider: { current: null } },
].map((body) => JSON.stringify(body));
const HARMLESS = READS.at(-1);

let start;
let swapped = 0;
let usedCommandLine = false;

/** Prints the time, and stops before the command does anything after its message. */
function finish(result, isFailure = false) {
  const time = performance.now() - start;
  fs.writeSync(1, JSON.stringify({ time, result, isFailure, swapped, usedCommandLine }));
  process.exit(0);
}

/** Sonora's socket, without the requests that change something. */
function safeNet(net) {
  return {
    ...net,
    connect(...args) {
      const socket = net.connect(...args);
      const write = socket.write.bind(socket);
      const on = socket.on.bind(socket);
      let request;
      socket.write = (line) => {
        const { v, body } = JSON.parse(line);
        request = JSON.stringify(body);
        if (READS.includes(request)) return write(line);
        swapped++;
        return write(`${JSON.stringify({ v, body: JSON.parse(HARMLESS) })}\n`);
      };
      // Removing a song needs one that plays from a playlist, so that command is told it does.
      socket.on = (event, listener) => {
        if (event !== "data" || name !== "remove-from-playlist") return on(event, listener);
        let answer = "";
        return on(event, (part) => {
          answer += part;
          if (!answer.endsWith("\n")) return;
          const reply = JSON.parse(answer);
          const current = request === READS[0] && Object.values(reply.body.value ?? {})[0];
          if (current) current.origin = { kind: "playlist", id: playlistId, name: null };
          listener(`${JSON.stringify(reply)}\n`);
        });
      };
      return socket;
    },
  };
}

/** Sonora's command line, which commands fall back to, also without changes. */
function safeChildProcess(childProcess) {
  return {
    ...childProcess,
    execFile(file, args, ...rest) {
      usedCommandLine = true;
      const isRead = args[0] === "--json" && args[1] !== "search";
      if (!isRead) swapped++;
      return childProcess.execFile(file, isRead ? args : ["--json", "provider"], ...rest);
    },
  };
}

// Raycast's side: it draws nothing, and only notes when it's asked to show something.
const nothing = () => null;
const names = new Proxy({}, { get: (_, key) => key });
const container = (props) => React.createElement("group", null, props.children);
const List = (props) => {
  React.useEffect(() => {
    if (!props.isLoading) finish("list");
  });
  return React.createElement("list", null, props.children);
};
const Detail = Object.assign(container, { Metadata: Object.assign(container, { Label: nothing }) });
const Item = Object.assign(() => React.createElement("item"), { Detail });
const Dropdown = Object.assign(nothing, { Item: nothing, Section: nothing });
Object.assign(List, { Item, Section: container, EmptyView: nothing, Dropdown });
const raycast = {
  List,
  Action: Object.assign(() => null, { Style: names, CopyToClipboard: nothing, OpenInBrowser: nothing }),
  ActionPanel: Object.assign(() => null, { Section: nothing, Submenu: nothing }),
  Alert: { ActionStyle: names },
  Icon: names,
  Image: { Mask: names },
  Color: names,
  Keyboard: { Shortcut: { Common: names } },
  LaunchType: { UserInitiated: "userInitiated", Background: "background" },
  PopToRootType: names,
  Toast: { Style: { Success: "success", Failure: "failure", Animated: "animated" } },
  LocalStorage: { getItem: async () => playlistId, setItem: async () => {}, removeItem: async () => {} },
  environment: { launchType: "userInitiated", supportPath },
  getPreferenceValues: () => ({}),
  updateCommandMetadata: async () => {},
  showHUD: async (message) => finish(message),
  showToast: async ({ style, title }) => style !== "animated" && finish(title, style === "failure"),
  launchCommand: async ({ name: other, type }) => type === "userInitiated" && finish(`opens ${other}`),
  open: async () => finish("opens"),
  confirmAlert: async () => false,
  useNavigation: () => ({ push() {}, pop() {} }),
};

// Raycast has React loaded before a command starts. Node's own modules count towards the command's time.
const load = Module._load;
Module._load = function (id, parent, ...rest) {
  if (id === "@raycast/api") return raycast;
  if (id === "react") return React;
  if (id === "react/jsx-runtime") return jsxRuntime;
  const loaded = load.call(this, id, parent, ...rest);
  if (!parent?.filename?.startsWith(build)) return loaded;
  if (/^(node:)?net$/.test(id)) return safeNet(loaded);
  if (/^(node:)?child_process$/.test(id)) return safeChildProcess(loaded);
  return loaded;
};

start = performance.now();
const command = require(path.join(build, `${name}.js`)).default;
const props = { arguments: { level: "50", name: "Benchmark" } };
if (mode === "view") renderer.create(React.createElement(command, props));
else command(props);

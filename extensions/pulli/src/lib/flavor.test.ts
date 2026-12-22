import { afterEach, describe, expect, test } from "bun:test";

import { environment, mockRaycastApi, resetRaycastEnvironment } from "../../test-support/fake-raycast-api";

mockRaycastApi();

const { getConnectedAppsURL, getSchedulerSettingsURL, getSocketPath, getWakeURL } = await import("./flavor");

// The socket path and URL schemes are the Mac app's, so they are pinned here.
describe("the Pulli build the extension talks to", () => {
	afterEach(resetRaycastEnvironment);

	test.each([
		{ isDevelopment: true, socket: "/Pulli-dev/pulli-api.sock", scheme: "pulli-dev" },
		{ isDevelopment: false, socket: "/Pulli/pulli-api.sock", scheme: "pulli" },
	])("is $scheme when isDevelopment is $isDevelopment", ({ isDevelopment, socket, scheme }) => {
		environment.isDevelopment = isDevelopment;

		expect(getSocketPath()).toEndWith(socket);
		expect(getWakeURL()).toBe(`${scheme}://`);
		expect(getConnectedAppsURL()).toBe(`${scheme}://settings/connected-apps`);
		expect(getSchedulerSettingsURL()).toBe(`${scheme}://settings/scheduler`);
	});
});

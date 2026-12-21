import raycastConfig from "@raycast/eslint-config";

export default [...raycastConfig.flat(), { ignores: ["dist/**"] }];

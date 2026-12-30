import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { buildSync } from "esbuild";

test.each(["crypto", "srp"])("%s initializes libsodium without global Web Crypto", (entry) => {
	// Keep the entry's imports even though the test doesn't call its exported functions.
	const { outputFiles, metafile } = buildSync({
		stdin: {
			resolveDir: resolve(__dirname, "../src/cloud"),
			contents: `
				import "./${entry}";
				import sodium from "libsodium-wrappers-sumo";
				sodium.ready.then(() => console.log(sodium.randombytes_buf(32).length));
			`,
		},
		bundle: true,
		platform: "node",
		treeShaking: false,
		metafile: true,
		write: false,
	});

	// The CommonJS wrapper doesn't enforce the same startup check.
	expect(Object.keys(metafile.inputs)).toContainEqual(expect.stringMatching(/libsodium-wrappers\.mjs$/));
	const result = execFileSync(process.execPath, ["--input-type=commonjs"], {
		input: "delete globalThis.crypto;\n" + outputFiles[0].text,
		encoding: "utf8",
		timeout: 10000,
	});
	expect(result.trim()).toBe("32");
});

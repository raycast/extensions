// `ray build` generates the real declarations into raycast-env.d.ts; this keeps `tsc` happy without it.
// The extension only imports the Swift package for its side effect (compiling it into assets) and calls
// the binary itself (src/lib/swift.ts).
declare module "swift:*";

import { createSecret } from "../src/lib/ots";
import { DEFAULT_REGION, isRegion } from "../src/lib/regions";

async function main() {
  const regionArgument = process.argv[2];
  const region = regionArgument && isRegion(regionArgument) ? regionArgument : DEFAULT_REGION;
  const { url } = await createSecret({
    plaintext: "ots-raycast smoke test " + new Date().toISOString(),
    expiresInSeconds: 300,
    region,
    clientVersion: "smoke",
  });
  console.log(url);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

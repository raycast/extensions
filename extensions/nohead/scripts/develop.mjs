// `npm run dev`: hands NOHEAD_API_URL to the development build, as Raycast
// starts the extension itself, without this terminal's environment.
import { rmSync, writeFileSync } from "node:fs"

const file = new URL("../assets/development-api", import.meta.url)
const api = process.env.NOHEAD_API_URL
if (api) {
  const origin = new URL(api).origin
  writeFileSync(file, origin)
  console.log(`Using the API at ${origin}`)
} else rmSync(file, { force: true })

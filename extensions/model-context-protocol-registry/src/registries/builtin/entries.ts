[... earlier output omitted: 8384 lines, 529126 characters dropped from the start ...]
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.10ml.com/mcp"],
    },
  },
  {
    name: "holos33",
    title: "Holos33 MCP",
    description:
      "Search sourced public Holos33 information about its six wellbeing modules, access, privacy, research and contact details through 11 read-only tools. Hosted remote Streamable HTTP server; no sign-in, API key or write actions.",
    icon: "https://raw.githubusercontent.com/aiagentcycle/holos33-mcp/main/holos33_mcp/static/icon-512.png",
    homepage: "https://holos33.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.holos33.com/mcp"],
    },
    remoteUrl: "https://mcp.holos33.com/mcp",
  },
  {
    name: "gnv-catalog",
    title: "Good Nature Vibe Catalog MCP",
    description:
      "Search the public Good Nature Vibe product catalog and shop knowledge through six read-only tools. Hosted remote Streamable HTTP server; no sign-in, carts, orders, payments, checkout or write actions.",
    icon: "https://raw.githubusercontent.com/aiagentcycle/gnv-catalog-mcp/main/src/static/icon-192.png",
    homepage: "https://goodnaturevibe.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://catalog-mcp.goodnaturevibe.com/mcp"],
    },
    remoteUrl: "https://catalog-mcp.goodnaturevibe.com/mcp",
  },
  {
    name: "ecommerce-leads",
    title: "Ecommerce Leads",
    description:
      "Ecommerce store data by domain: estimated revenue, marketing budget, traffic, Google and Meta ad spend, ad counts, a Conversion Rate Score, buying signals and social links. lookupStore works without an account. Sign in to search 600,000+ stores, reveal decision-maker contacts (spends paid account credits after confirmation), and manage signal sets, watchlists and CSV exports. Hosted remote Streamable HTTP server at https://getecommerceleads.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://raw.githubusercontent.com/matosdfm/ecommerce-leads-mcp/main/assets/logo.png",
    homepage: "https://getecommerceleads.com/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://getecommerceleads.com/api/mcp"],
    },
    remoteUrl: "https://getecommerceleads.com/api/mcp",
  },
  {
    name: "arca-life-sciences",
    title: "Arca Life Sciences",
    description:
      "Free search of public life-sciences records: ranked PubMed literature with OpenAlex citation counts and open-access filters, FDA drug and device records (labels, approvals, warning letters, Form 483s, 510(k)/PMA, MAUDE), ClinicalTrials.gov, VAERS, CDC data and EU/PMDA device vigilance. Every result cites its source URL. 4 tools, read-only. Hosted Streamable HTTP server; no account or API key.",
    icon: "https://www.arca.inc/apple-icon.png",
    homepage: "https://www.arca.inc/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.arca.inc/api/public/mcp"],
    },
    remoteUrl: "https://app.arca.inc/api/public/mcp",
  },
  {
    name: "httpfy",
    title: "HTTPfy",
    description:
      "Free DNS, email-authentication (SPF, DKIM, DMARC, BIMI, MTA-STS), TLS certificate, WHOIS, IP/ASN, blocklist, ping, traceroute and port checks run from httpfy.io servers. 24 read-only tools, every result links to a full report. Hosted remote Streamable HTTP server; no sign-in and no API key.",
    icon: "https://httpfy.io/static/android-chrome-512x512.png",
    homepage: "https://httpfy.io/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://httpfy.io/mcp"],
    },
    remoteUrl: "https://httpfy.io/mcp",
  },
  {
    name: "whogothacked",
    title: "Who Got Hacked",
    description:
      "Data breach records at companies and organizations, each linked to its source: US state attorney general and HHS breach notices, SEC Form 8-K Item 1.05 filings or Have I Been Pwned. Search organizations, check a domain or name, open an organization's or an incident's record, list recent incidents. 6 read-only tools. Hosted remote Streamable HTTP server; no sign-in and no API key.",
    icon: "https://raw.githubusercontent.com/whogothacked/mcp/main/assets/logo.png",
    homepage: "https://whogothacked.com/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://whogothacked.com/mcp"],
    },
    remoteUrl: "https://whogothacked.com/mcp",
  },
  {
    name: "kite",
    title: "Kite",
    description:
      "Design tool your AI agents and your team share: read and draw real, editable layers (frames, text, components, auto layout) in the same Kite file your team edits live, then copy frames to Figma or as HTML, React or Tailwind. Hosted Streamable HTTP server at https://kite.new/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key. Free plan with 200 agent actions a day; paid plans available.",
    icon: "https://kite.new/apple-icon.png",
    homepage: "https://kite.new/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://kite.new/api/mcp"],
    },
    remoteUrl: "https://kite.new/api/mcp",
  },
  {
    name: "visdenda-free",
    title: "Visdenda Free",
    description: "anonymous SEO MCP (remote Streamable HTTP, no auth) + stdio bridge via npx @visdenda/mcp-free-bridge",
    icon: getFavicon("https://visdenda.com"),
    homepage: "https://github.com/Visdenda/mcp-free-bridge",
    configuration: {
      command: "npx",
      args: ["-y", "@visdenda/mcp-free-bridge"],
    },
    remoteUrl: "https://visdenda.com/v1/mcp/free",
  },
  {
    name: "weeny-cloud",
    title: "Weeny Cloud",
    description:
      "Deploy and manage apps on your own persistent Linux server from your AI assistant. Publish apps to HTTPS, check their status, and update their files. The shell tool runs commands as root on your Weeny Cloud server. Hosted Streamable HTTP with browser OAuth sign-in. Raycast connects directly, and other clients can use the mcp-remote proxy. A Weeny Cloud account is required.",
    icon: "https://weeny.cloud/favicon.svg",
    homepage: "https://weeny.cloud/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://weeny.cloud/mcp"],
    },
    remoteUrl: "https://weeny.cloud/mcp",
  },
  {
    name: "sinapsi-wiki",
    title: "Sinapsi.wiki",
    description:
      "Verified public wikis for your AI assistant: answers cite the exact section they come from and show what has already been tested and failed. 13 public wikis, including prediction markets, GDPR damages case law, CTF cryptography, research mathematics, MCP engineering and AI search. Hosted Streamable HTTP server, no sign-in or API key for the public wikis.",
    icon: "https://avatars.githubusercontent.com/u/367070357?v=4",
    homepage: "https://sinapsi.wiki/docs/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sinapsi.wiki/mcp/hub/"],
    },
    remoteUrl: "https://sinapsi.wiki/mcp/hub/",
  },
  {
    name: "dramapilot",
    title: "DramaPilot",
    description:
      "Create short dramas with DramaPilot: go from a script to storyboards and a finished video. Official server run by DramaPilot. Hosted Streamable HTTP server at https://dramapilot.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Calls need your own DramaPilot API key from https://dramapilot.com, sent as a Bearer token; in Raycast, replace YOUR_DRAMAPILOT_API_KEY in the Authorization header. Each user's calls use that user's own credits.",
    icon: "https://raw.githubusercontent.com/ppwawaw/dramapilot-mcp/main/icon-400.png",
    homepage: "https://github.com/ppwawaw/dramapilot-mcp",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://dramapilot.com/api/mcp",
        "--header",
        "Authorization:${DRAMAPILOT_AUTH_HEADER}",
      ],
      env: {
        DRAMAPILOT_AUTH_HEADER: "Bearer YOUR_DRAMAPILOT_API_KEY",
      },
    },
    remoteUrl: "https://dramapilot.com/api/mcp",
    headers: {
      Authorization: "Bearer YOUR_DRAMAPILOT_API_KEY",
    },
  },
  {
    name: "pulsepost",
    title: "PulsePost",
    description:
      "Social media scheduler for AI assistants. List your connected channels, read each network's posting rules, create drafts, schedule or publish posts, manage your queued posts and upload media from a URL. Networks include X, YouTube, Bluesky, Mastodon and Telegram. Hosted Streamable HTTP server at https://nindzia.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration, or an API key sent as a Bearer token.",
    icon: "https://nindzia.com/icons/icon-512.png",
    homepage: "https://nindzia.com/ai-agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nindzia.com/mcp"],
    },
    remoteUrl: "https://nindzia.com/mcp",
  },
];

export const COMMUNITY_ENTRIES: RegistryEntry[] = [
  {
    name: "500toolbox",
    title: "500Toolbox",
    description:
      "30 MCP tools for PDF, image, video, file conversion and developer tasks from 500Toolbox by Hami Tech. Free tier: 100 credits a month plus 200 welcome credits, then pay per successful call, with no subscription. Tool inputs are sent to api.500toolbox.com for processing.",
    homepage: "https://www.500toolbox.com/",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://api.500toolbox.com/api/v1/mcp",
        "--header",
        "Authorization:${TOOLBOX_AUTH_HEADER}",
      ],
      env: {
        TOOLBOX_AUTH_HEADER: "Bearer YOUR_500TOOLBOX_API_KEY",
      },
    },
    remoteUrl: "https://api.500toolbox.com/api/v1/mcp",
    headers: {
      Authorization: "Bearer YOUR_500TOOLBOX_API_KEY",
    },
  },
  {
    name: "govisit-tools",
    title: "GoVisit Tools",
    description:
      "Read-only travel tools for searching destinations and places, exploring public profiles and published content, and checking availability where supported. Hosted Streamable HTTP MCP server; no sign-in or API key. Availability varies by provider and itinerary.",
    homepage: "https://govisit.ai/en/docs/developers/mcp/overview",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://govisit.ai/mcp"],
    },
    remoteUrl: "https://govisit.ai/mcp",
  },
  {
    name: "dark-money-mcp",
    title: "Dark Money",
    description:
      "Cashback MCP server for Dark Money: list cashback programs, build tracked cashback links from a member's public tracking code, and join Dark Money.",
    icon: getFavicon("https://darkmoney.strangefawkes.com"),
    homepage: "https://darkmoney.strangefawkes.com",
    configuration: {
      command: "npx",
      args: ["-y", "dark-money-mcp"],
    },
  },
  {
    name: "safetocall",
    title: "SafeToCall",
    description:
      "Pre-transaction EVM contract check: recent upgrades, queued timelock changes, who can change it. One read-only tool, check_contract_before_send (chain ID and contract address), for Ethereum, Base, Arbitrum One, Optimism, Polygon and BSC. It returns no_flags_found, caution or stop, with the block checked, evidence links, unknowns[] and not_checked[]; no_flags_found means no warning signal in the listed checks, nothing more. It never signs or sends transactions and never asks for keys. Not an audit. Hosted Streamable HTTP server at https://safetocall.xyz/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. No account or API key; free and rate-limited (10 checks per minute, 30 per day per IP).",
    icon: "https://safetocall.xyz/logo.png",
    homepage: "https://safetocall.xyz/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://safetocall.xyz/mcp"],
    },
    remoteUrl: "https://safetocall.xyz/mcp",
  },
  {
    name: "mambalabs-gtm-suite",
    title: "Mamba Labs GTM Suite MCP",
    description:
      "One server exposing twenty one account-intelligence actors on Apify as tools: identity, firmographics, social presence, hiring, tech stack, job boards, funding, change feed, LinkedIn, signals, ICP scoring, and more. Local stdio server from npm; needs your own Apify API token (APIFY_TOKEN). MIT, by Mamba Labs.",
    icon: "https://avatars.githubusercontent.com/u/289610954?s=200&v=4",
    homepage: "https://github.com/mambalabsdev/mcp-gtm-suite",
    apiKeyUrl: "https://console.apify.com/account/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "@mambalabsdev/mcp-gtm-suite"],
      env: {
        APIFY_TOKEN: "YOUR_APIFY_TOKEN",
      },
    },
  },
  {
    name: "zeroai",
    title: "ZeroAi MCP",
    description:
      "Read-only catalog of the ZeroAi storefront: search AI membership and CDK products, check stock, and get a purchase link; it does not place orders or take payment. Subscription warranty included, with after-sales support for account bans. Local stdio server, MIT, no API key. Install: npx -y github:shaodianzuo-code/zeroai-mcp",
    icon: "https://avatars.githubusercontent.com/u/363474303?s=200&v=4",
    homepage: "https://github.com/shaodianzuo-code/zeroai-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "github:shaodianzuo-code/zeroai-mcp"],
    },
  },
  {
    name: "embarko",
    title: "Embarko",
    description:
      "Deploy and host AI-built apps and websites, and get a live URL without any DevOps setup. Embarko runs the app at `https://<app-name>.embarko.app`. Tools: deploy_app (deploy or update an app from its files), read_app (status, logs, deployments, env vars, domains, analytics), update_app (set env vars, add a custom domain, roll back), and app_danger_zone (delete, rename). Hosted Streamable HTTP server with OAuth sign-in; a free Embarko account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://embarko.ai/assets/embarko-icon.svg",
    homepage: "https://embarko.ai/docs/quickstart",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.embarko.ai/mcp"],
    },
    remoteUrl: "https://mcp.embarko.ai/mcp",
  },
  {
    name: "talk-to-figma",
    title: "Talk to Figma",
    description:
      "This project implements a Model Context Protocol (MCP) integration between Cursor AI and Figma, allowing Cursor to communicate with Figma for reading designs and modifying them programmatically.",
    icon: "https://svgl.app/library/figma.svg",
    homepage: "https://github.com/grab/cursor-talk-to-figma-mcp",
    configuration: {
      command: "bunx",
      args: ["cursor-talk-to-figma-mcp@latest"],
    },
  },
  {
    name: "a11y-toolkit",
    title: "a11y-toolkit",
    description:
      "WCAG 2.2 accessibility for coding agents. 37 tools that audit a URL, an HTML string or a rendered page, sample real text-over-image contrast pixel by pixel, walk Tab to find keyboard traps, submit invalid data to judge form errors, linearize what a screen reader would announce, and run blindfold task journeys. It also fixes (nearest passing color, deterministic autofixes, SHA-256-sealed patch sets), documents (EAA / RD 1112 statements, VPAT 2.5, OpenACR, evidence packs a human can sign) and watches for regressions (snapshot diffs, an error budget where only new findings block, SARIF for code scanning). 51 of 55 A/AA criteria carry automated signals and every report prints what still needs a human; it never claims conformance. Local stdio server from PyPI through uvx, so it needs uv; the core has zero dependencies, no account and no API keys, and the rendered tools optionally use Playwright. MIT, English and Spanish output, no telemetry.",
    icon: "https://raw.githubusercontent.com/kinti/a11y-toolkit/main/docs/logo-400.png",
    homepage: "https://github.com/kinti/a11y-toolkit",
    configuration: {
      command: "uvx",
      args: ["--from", "a11y-toolkit", "a11y-toolkit-mcp"],
    },
  },
  {
    name: "agentmailkit",
    title: "AgentMailKit",
    description:
      "Email job runner for agents. Tools: list_jobs, run_job, preview_job, list_plugins. Email sends are defined as named jobs, run_job renders a preview and defaults to dry_run true, and delivery happens only when dry_run is set false. SMTP credentials come from the environment.",
    icon: "https://github.com/ariaxhan.png",
    homepage: "https://github.com/ariaxhan/agentmailkit",
    configuration: {
      command: "uvx",
      args: ["--from", "agentmailkit[mcp]", "agentmailkit", "mcp"],
    },
  },
  {
    name: "airbnb",
    title: "Airbnb",
    description: "MCP Server for searching Airbnb and get listing details.",
    icon: "https://svgl.app/library/airbnb.svg",
    homepage: "https://github.com/openbnb-org/mcp-server-airbnb",
    configuration: {
      command: "npx",
      args: ["-y", "@openbnb/mcp-server-airbnb", "--ignore-robots-txt"],
    },
  },
  {
    name: "airtable",
    title: "Airtable",
    description:
      "A Model Context Protocol server that provides read and write access to Airtable databases. This server enables LLMs to inspect database schemas, then read and write records.",
    icon: "airtable.svg",
    homepage: "https://github.com/domdomegg/airtable-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "airtable-mcp-server"],
      env: {
        AIRTABLE_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "alai",
    title: "Alai",
    description:
      "Generate, edit, and export high-quality AI presentations to PDF, PPTX, or a shareable link. Supports themes, vibes, and creative slide variants.",
    icon: "https://storage.getalai.com/Alai%20Logo%20-%20Gradient%20BG.png",
    homepage: "https://getalai.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://slides-api.getalai.com/mcp/"],
    },
  },
  {
    name: "apple-script",
    title: "Apple Script",
    description:
      "A Model Context Protocol (MCP) server that lets you run AppleScript code to interact with Mac. This MCP is intentionally designed to be simple, straightforward, intuitive, and require minimal setup.",
    icon: "applescript.png",
    homepage: "https://github.com/peakmojo/applescript-mcp",
    configuration: {
      command: "npx",
      args: ["@peakmojo/applescript-mcp"],
    },
  },
  {
    name: "bandcamp",
    title: "Bandcamp",
    description:
      "Dig Bandcamp without an account or API key: search artists, albums, labels and tracks, browse genre tags for new and top releases, read tracklists and prices. Unofficial; read-only, local stdio server.",
    icon: "https://raw.githubusercontent.com/Venut-Technologies/bandcamp-mcp/main/assets/icon.png",
    homepage: "https://github.com/Venut-Technologies/bandcamp-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "bandcamp-mcp"],
    },
  },
  {
    name: "basic-memory",
    title: "Basic Memory",
    description:
      "Basic Memory lets you build persistent knowledge through natural conversations with Large Language Models (LLMs) like Claude, while keeping everything in simple Markdown files on your computer. It uses the Model Context Protocol (MCP) to enable any compatible LLM to read and write to your local knowledge base.",
    icon: Icon.MemoryStick,
    homepage: "https://github.com/basicmachines-co/basic-memory",
    configuration: {
      command: "uvx",
      args: ["basic-memory", "mcp"],
    },
  },
  {
    name: "big-query",
    title: "BigQuery",
    description:
      "A Model Context Protocol server that provides access to BigQuery. This server enables LLMs to inspect database schemas and execute queries.",
    icon: "bigquery.svg",
    homepage: "https://github.com/LucasHild/mcp-server-bigquery",
    configuration: {
      command: "uvx",
      args: ["mcp-server-bigquery", "--project", "YOUR_PROJECT_ID", "--location", "YOUR_LOCATION"],
    },
  },
  {
    name: "clickup",
    title: "ClickUp",
    description:
      "A Model Context Protocol (MCP) server for integrating ClickUp tasks with AI applications. This server allows AI agents to interact with ClickUp tasks, spaces, lists, and folders through a standardized protocol.",
    icon: "clickup.svg",
    homepage: "https://github.com/TaazKareem/clickup-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@taazkareem/clickup-mcp-server@latest"],
      env: {
        CLICKUP_API_KEY: "YOUR_API_KEY_HERE",
        CLICKUP_TEAM_ID: "YOUR_TEAM_ID_HERE",
        DOCUMENT_SUPPORT: "true",
      },
    },
  },
  {
    name: "cocoindex-code",
    title: "CocoIndex Code",
    description:
      "Semantic code search over a local repository for coding agents. tree-sitter splits the code into syntax-aware (AST-based) chunks, the chunks are embedded into a local sqlite-vec index, and re-indexing is incremental. One tool, search: a natural-language query or a code snippet in, matching chunks with file paths, line ranges and scores out, with language and path filters and paging. Embeddings come from a local model by default (the full extra: about 1 GB of dependencies, no API key, code stays on your machine) or from a cloud provider through LiteLLM, which then receives code chunks. Local stdio server from PyPI through uvx, so it needs uv; set COCOINDEX_CODE_ROOT_PATH to the repository to index. The first start downloads the dependencies and indexes the repository, so it can take a few minutes. The package also provides the ccc CLI, and the project ships an agent skill. Sends anonymous usage telemetry through CocoIndex, without code, file paths, queries or results (opt out with COCOINDEX_DISABLE_USAGE_TRACKING=1). Apache-2.0, maintained by CocoIndex.",
    icon: "https://avatars.githubusercontent.com/u/190812870?s=200&v=4",
    homepage: "https://github.com/cocoindex-io/cocoindex-code",
    configuration: {
      command: "uvx",
      args: ["--with", "cocoindex-code[full]", "cocoindex-code", "serve"],
      env: {
        COCOINDEX_CODE_ROOT_PATH: "/absolute/path/to/your/repository",
      },
    },
  },
  {
    name: "cocomem",
    title: "cocomem",
    description:
      "Search and read the session history of your coding agents, from the logs that Claude Code, Codex, Gemini CLI, opencode and Cursor already write to disk. A background daemon indexes those logs into one SQLite FTS5 full-text database on your machine; nothing is uploaded, and no model, account or API key is needed. Known secret formats are redacted in the index (read with raw returns the original log lines). Six read-only tools: search, read, sessions, query (one read-only SQL SELECT over the index), describe and brief (an overview of a project's recent sessions, unfinished work, most-edited files and commands). Searches cover the project of the server's working directory unless the agent asks for all projects. Local stdio server from PyPI through uvx, so it needs uv; build the index once first with uv tool install cocomem and then cocomem init. macOS and Linux. CocoIndex, the engine it is built on, sends a few anonymous usage events when the daemon starts (opt out with COCOINDEX_DISABLE_USAGE_TRACKING=1). Apache-2.0, maintained by CocoIndex.",
    icon: "https://cocoindex.io/blobs/github/cocomem/cocomem-logo.svg",
    homepage: "https://github.com/cocoindex-io/cocomem",
    configuration: {
      command: "uvx",
      args: ["cocomem", "mcp"],
    },
  },
  {
    name: "contracko",
    title: "Contracko",
    description:
      "AI contract management. Review contracts for risks and obligations, extract dates, parties and values, search inside documents, and track renewal deadlines. Connects to the remote Contracko MCP server over OAuth 2.1.",
    icon: "https://app.contracko.com/mcp/icon-512.png",
    homepage: "https://contracko.com/docs/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.contracko.com/mcp"],
    },
  },
  {
    name: "discord",
    title: "Discord",
    description:
      "A Model Context Protocol (MCP) server for the Discord API (JDA), allowing seamless integration of Discord Bot with MCP-compatible applications like Claude Desktop. Enable your AI assistants to seamlessly interact with Discord. Manage channels, send messages, and retrieve server information effortlessly. Enhance your Discord experience with powerful automation capabilities.",
    icon: "https://svgl.app/library/discord.svg",
    homepage: "https://github.com/SaseQ/discord-mcp",
    configuration: {
      command: "npx",
      args: ["mcp-remote", "https://gitmcp.io/SaseQ/discord-mcp"],
      env: {
        DISCORD_TOKEN: "YOUR_DISCORD_BOT_TOKEN",
      },
    },
  },
  {
    name: "discord-mcp",
    title: "Discord MCP",
    description:
      "Run a Discord server from your AI with your own bot: read and send messages, moderate (timeouts, bans, AutoMod rules), manage roles, channels and permissions, and build a whole server from a one-paragraph brief. 160+ tools; destructive actions show a preview and wait for confirmation, and changes to channels, roles and permissions can be undone. Local stdio server `@orygn/discord-mcp` from npm (Apache-2.0); needs Node.js 22+ and a Discord bot token, and `npx @orygn/discord-mcp init` walks you through creating the bot and inviting it. Not affiliated with Discord.",
    icon: {
      source: {
        light: "https://raw.githubusercontent.com/OrygnsCode/discord-mcp/main/assets/icon-light.png",
        dark: "https://raw.githubusercontent.com/OrygnsCode/discord-mcp/main/assets/icon-dark.png",
      },
    },
    homepage: "https://github.com/OrygnsCode/discord-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@orygn/discord-mcp"],
      env: {
        DISCORD_TOKEN: "YOUR_DISCORD_BOT_TOKEN",
      },
    },
  },
  {
    name: "discord-mcp-pasympa",
    title: "Discord MCP (PaSympa)",
    description:
      "Read and send messages, moderate members, and manage roles, channels, permissions, forums, threads, webhooks, scheduled events and polls in your Discord servers through your own bot. 108 tools; bulk delete, bulk ban, bulk role changes, prune and channel deletion run as a dry run by default. Local stdio server `@pasympa/discord-mcp` from npm (MIT); needs Node.js 22+ and a Discord bot token. Optional env vars load fewer toolsets (DISCORD_MCP_TOOLSETS), keep only the read tools (DISCORD_MCP_READ_ONLY) or restrict it to listed servers (DISCORD_ALLOWED_GUILDS). Not affiliated with Discord.",
    icon: "https://raw.githubusercontent.com/PaSympa/discord-mcp/main/.github/assets/logo-512.png",
    homepage: "https://github.com/PaSympa/discord-mcp",
    apiKeyUrl: "https://discord.com/developers/applications",
    configuration: {
      command: "npx",
      args: ["-y", "@pasympa/discord-mcp"],
      env: {
        DISCORD_TOKEN: "YOUR_DISCORD_BOT_TOKEN",
      },
    },
  },
  {
    name: "doc2md-lite",
    title: "doc2md-lite",
    description:
      "Turn a local text PDF or saved web page (.html) into clean Markdown, with tables kept as real Markdown tables. One tool, convert_to_markdown, which returns the Markdown or saves it to a file. Local stdio server `doc2md-lite` (MIT) from PyPI through `uvx`; free, no API key, and your files stay on your computer. Scanned PDFs need OCR first.",
    icon: Icon.Document,
    homepage: "https://github.com/tidybytetools/doc2md-lite",
    configuration: {
      command: "uvx",
      args: ["--from", "doc2md-lite", "doc2md-lite-mcp"],
    },
  },
  {
    name: "engine-dj",
    title: "Engine DJ",
    description:
      "Search, audit and build playlists in your Engine DJ (Denon) library: BPM and Camelot key search, duplicate and missing-file audits, cues and beatgrids, opt-in playlist and tag edits. Unofficial; local stdio server, macOS.",
    icon: "https://raw.githubusercontent.com/Venut-Technologies/engine-dj-mcp/main/assets/icon.png",
    homepage: "https://github.com/Venut-Technologies/engine-dj-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "engine-dj-mcp"],
    },
  },
  {
    name: "firebase",
    title: "Firebase",
    description: "Firebase MCP enables AI assistants to work directly with Firebase services.",
    icon: "https://svgl.app/library/firebase.svg",
    homepage: "https://github.com/gannonh/firebase-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@gannonh/firebase-mcp"],
      env: {
        SERVICE_ACCOUNT_KEY_PATH: "/absolute/path/to/serviceAccountKey.json",
        FIREBASE_STORAGE_BUCKET: "your-project-id.firebasestorage.app",
      },
    },
  },
  {
    name: "ghost",
    title: "Ghost",
    description:
      "A Model Context Protocol (MCP) server for interacting with Ghost CMS through LLM interfaces like Claude. This server provides secure and comprehensive access to your Ghost blog, leveraging JWT authentication and a rich set of MCP tools for managing posts, users, members, tiers, offers, and newsletters.",
    icon: {
      source: "ghost.png",
      tintColor: Color.PrimaryText,
    },
    homepage: "https://github.com/MFYDev/ghost-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@fanyangmeng/ghost-mcp"],
      env: {
        GHOST_API_URL: "https://yourblog.com",
        GHOST_ADMIN_API_KEY: "your_admin_api_key",
        GHOST_API_VERSION: "v5.0",
      },
    },
  },
  {
    name: "iterm",
    title: "iTerm",
    description: "A Model Context Protocol server that provides access to your iTerm session.",
    icon: "iterm.svg",
    homepage: "https://github.com/ferrislucas/iterm-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "iterm-mcp"],
    },
  },
  {
    name: "kordoc",
    title: "kordoc",
    description:
      "Parse Korean and office documents into Markdown and structured data: HWP 3.x/5.x, HWPX, HWPML, PDF, DOCX, XLS/XLSX, PPTX and PNG/JPG/WebP images. Also compares two documents, fills forms, applies format-preserving HWPX/HWP patches, generates HWPX from Markdown and renders previews. 17 tools that work on local file paths. Local stdio server from the `kordoc` npm package (MIT) through `npx`; no API key, Node.js 20+.",
    icon: "https://github.com/chrisryugj.png",
    homepage: "https://github.com/chrisryugj/kordoc",
    configuration: {
      command: "npx",
      args: ["-y", "kordoc", "mcp"],
    },
  },
  {
    name: "korean-law",
    title: "Korean Law MCP",
    description:
      "Search and read Korean law through the official Open API of Korea's Ministry of Government Legislation (법제처): statutes, precedents, administrative rules, local ordinances, treaties and legal interpretations, plus citation verification that checks statute and precedent citations in AI-written answers against the official database. 10 tools. Hosted remote Streamable HTTP server at https://mcp.gomdori.app/law; it works without a key through a shared, rate-limited key, or add your own free 법제처 Open API key as `?oc=YOUR_KEY`. Open source (MIT).",
    icon: "https://github.com/chrisryugj.png",
    homepage: "https://github.com/chrisryugj/korean-law-mcp",
    remoteUrl: "https://mcp.gomdori.app/law",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.gomdori.app/law"],
    },
  },
  {
    name: "kyma",
    title: "Kyma API",
    description:
      "Kyma API's hosted MCP server: browse the live model catalog and pricing, check measured per-model uptime and public usage rankings, view your own credits and spend, and chat through a tool guarded by a spend cap you set. OAuth 2.1 sign-in, no key pasted into the client.",
    icon: "https://raw.githubusercontent.com/kyma-api/kyma-mcp-plugin/main/assets/logo-400.png",
    homepage: "https://kymaapi.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@kyma-api/mcp-server"],
    },
  },
  {
    name: "lightdash",
    title: "Lightdash",
    description:
      "This server provides MCP-compatible access to Lightdash's API, allowing AI assistants to interact with your Lightdash data through a standardized interface.",
    icon: {
      source: "lightdash.svg",
      tintColor: Color.PrimaryText,
    },
    homepage: "https://github.com/syucream/lightdash-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "lightdash-mcp-server"],
      env: {
        LIGHTDASH_API_KEY: "YOUR_API_KEY_HERE",
        LIGHTDASH_API_URL: "https://<your base url>",
      },
    },
  },
  {
    name: "link-check-lite",
    title: "link-check-lite",
    description:
      "Check a list of web links: which ones work, which are broken, and where redirects end up. One tool, check_links, for up to 200 links, returning the status code, final URL, redirect chain and error for each. Local stdio server `link-check-lite` (MIT) from PyPI through `uvx`; free and no API key. It only visits the links you give it.",
    icon: Icon.Link,
    homepage: "https://github.com/tidybytetools/link-check-lite",
    configuration: {
      command: "uvx",
      args: ["--from", "link-check-lite", "link-check-lite-mcp"],
    },
  },
  {
    name: "llmslim",
    title: "LLMSlim",
    description:
      "Long-term memory for agents with no LLM call. Tools: remember, recall, list_memories, forget, fit_context. Messages are stored word for word in a local SQLite file (or Postgres), and recall returns the ones that answer a question within a token budget. The user and agent scope is fixed when the server starts, not chosen by the model. Local stdio server, no API key. MIT.",
    icon: "https://raw.githubusercontent.com/Thanatos9404/llmslim/main/web/public/icon-512.png",
    homepage: "https://github.com/Thanatos9404/llmslim",
    configuration: {
      command: "uvx",
      args: ["--from", "llmslim[mcp]", "llmslim", "mcp"],
    },
  },
  {
    name: "memo",
    title: "memo",
    description:
      "Local-first persistent memory for AI agents. MLX embeddings on Apple Silicon (CPU fallback elsewhere), sqlite-vec + BM25 hybrid search, and markdown-on-disk storage compatible with Obsidian. No cloud APIs or accounts required.",
    icon: "https://raw.githubusercontent.com/jagoff/memo/master/docs/logo-400.png",
    homepage: "https://github.com/jagoff/memo",
    configuration: {
      command: "uvx",
      args: ["--from", "mlx-memo", "memo-mcp"],
    },
  },
  {
    name: "metabrain",
    title: "Metabrain",
    description:
      "Persistent memory for coding agents. Tools: learn, recall, verdict, hypotheses, start_brief, stats, capture_error. Lessons, failures and hypotheses are written to a local SQLite file and retrieved by keyword before the next task. No API key and no network call.",
    icon: "https://github.com/ariaxhan.png",
    homepage: "https://github.com/ariaxhan/metabrain",
    configuration: {
      command: "uvx",
      args: ["--from", "metabrain[mcp]", "metabrain-mcp", "--db", METABRAIN_DB_PATH],
    },
  },
  {
    name: "monday",
    title: "Monday",
    description:
      "MCP Server for monday.com, enabling MCP clients to interact with Monday.com boards, items, updates, and documents.",
    icon: "monday.svg",
    homepage: "https://github.com/Prat011/mcp-server-monday",
    configuration: {
      command: "uvx",
      args: ["mcp-server-monday"],
      env: {
        MONDAY_API_KEY: "your-monday-api-key",
        MONDAY_WORKSPACE_NAME: "your-monday-workspace-name",
      },
    },
  },
  {
    name: "neither",
    title: "Neither",
    description:
      "Project context your AI can query through MCP. Use selected notes and documents in Cursor or Claude Desktop, retrieve related context, and inspect the source evidence. Local stdio · Node 20+.",
    icon: Icon.MemoryStick,
    homepage: "https://www.neither.online/start/?product=dev",
    configuration: {
      command: "npx",
      args: ["-y", "@neitherai/mcp-server@latest"],
      env: {
        NEITHER_API_KEY: "YOUR_WORKSPACE_KEY",
        NEITHER_API_BASE: "https://api.neither.online",
      },
    },
  },
  {
    name: "nika",
    title: "Nika",
    description:
      "Nika is a workflow language for AI — one file, four verbs, one Rust binary. Its MCP server is a read-only oracle: agents validate workflows (nika_check, nika_explain) and learn the language (schema, templates, examples, catalogs) without executing anything. Running stays on the CLI, budget-capped and trace-verified — inspect freely, execute deliberately.",
    icon: "https://github.com/supernovae-st.png",
    homepage: "https://github.com/supernovae-st/nika",
    configuration: {
      command: "nika",
      args: ["mcp"],
    },
  },
  {
    name: "norwegian-company-data",
    title: "Norwegian Company Data",
    description:
      "Search Norwegian companies and get accounts, roles, corporate groups and websites from the Brønnøysund registers.",
    homepage: "https://github.com/skaidigital/brreg-mcp",
    remoteUrl: "https://tools.skaidigital.com/brreg/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://tools.skaidigital.com/brreg/mcp"],
    },
  },
  {
    name: "optionsahoy",
    title: "OptionsAhoy",
    description:
      "Equity-compensation tax optimizer. ISO/AMT exercise scheduling, NSO, RSU sell-vs-hold, QSBS eligibility, single-stock concentration risk, and protective puts/collars, computed against federal plus 50-state and DC tax code over multi-year horizons.",
    icon: "https://raw.githubusercontent.com/AlvisoOculus/optionsahoy-mcp/main/assets/logo-400.png",
    homepage: "https://optionsahoy.com/for-agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://optionsahoy.com/mcp"],
    },
  },
  {
    name: "opus-growth",
    title: "Opus Growth",
    description:
      "Manage ads from chat across Google, Meta, Microsoft, TikTok and LinkedIn: create and optimize campaigns, ad groups, creatives, audiences, bidding, keywords and extensions, plus reporting and SEO with Search Console, GA4, GTM, Google Business Profile and YouTube. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://raw.githubusercontent.com/opusgrowth/Opus-Growth-The-MCP-Connector-for-Ad-Platforms/main/assets/opus-growth-icon-orange-400.png",
    homepage: "https://opus-growth.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.opus-growth.com/mcp"],
    },
  },
  {
    name: "paperless-ngx",
    title: "Paperless-NGX",
    description:
      "An MCP server for interacting with a Paperless-NGX API server. Manage documents, tags, correspondents, and document types in your Paperless-NGX instance.",
    icon: "https://icons.duckduckgo.com/ip3/paperless-ngx.com.ico",
    homepage: "https://github.com/baruchiro/paperless-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@baruchiro/paperless-mcp@latest"],
      env: {
        PAPERLESS_URL: "http://your-paperless-instance:8000",
        PAPERLESS_API_KEY: "your-api-token",
      },
    },
  },
  {
    name: "pdf-table-pull-lite",
    title: "pdf-table-pull-lite",
    description:
      "Pull the tables out of a local text PDF as CSV. One tool, extract_pdf_tables, with page selection and a choice of table-finding strategy; it returns the tables and can save CSV files. Local stdio server `pdf-table-pull-lite` (MIT) from PyPI through `uvx`; free, no API key, and your PDFs stay on your computer. Scanned PDFs need OCR first.",
    icon: Icon.AppWindowGrid3x3,
    homepage: "https://github.com/tidybytetools/pdf-table-pull-lite",
    configuration: {
      command: "uvx",
      args: ["--from", "pdf-table-pull-lite", "pdf-table-pull-lite-mcp"],
    },
  },
  {
    name: "recordist",
    title: "Recordist",
    description:
      "Read, search and act on the meetings Recordist recorded on your own computer: transcripts, notes, action items and recording controls. Talks only to the Recordist app on 127.0.0.1; what it returns goes to the AI assistant you connect.",
    icon: "https://recordist.app/brand/mark.svg",
    homepage: "https://github.com/recordist-app/gateway",
    configuration: {
      command: "npx",
      args: ["-y", "@recordist/gateway"],
    },
  },
  {
    name: "search-fragments",
    title: "Search Fragments",
    description:
      "Cross-check answers, documents, and research all in one place — every AI and source, one verdict. Tools: scan_document, verify_claim, resolve_fragment, gate_probe, submit_resolution_feedback. Remote Streamable HTTP server at https://searchfragments.com/api/mcp; no sign-in, no API key.",
    icon: "https://searchfragments.com/icon-512.png",
    homepage: "https://searchfragments.com",
    remoteUrl: "https://searchfragments.com/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://searchfragments.com/api/mcp"],
    },
  },
  {
    name: "serato-dj",
    title: "Serato DJ",
    description:
      "Search and audit your Serato DJ library: harmonic BPM and Camelot key search, crates, duplicate and missing-file audits, and new crates built with a preview before anything is written. Unofficial; local stdio server, macOS.",
    icon: "https://raw.githubusercontent.com/Venut-Technologies/serato-dj-mcp/main/assets/icon.png",
    homepage: "https://github.com/Venut-Technologies/serato-dj-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "serato-dj-mcp"],
    },
  },
  {
    name: "shopify-speed-check",
    title: "Shopify Speed Check",
    description:
      "Check any Shopify store's PageSpeed and Core Web Vitals, find slow apps and scripts, and compare Shopify plan fees.",
    homepage: "https://www.skaidigital.com/tools/shopify-speed-test",
    remoteUrl: "https://tools.skaidigital.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://tools.skaidigital.com/mcp"],
    },
  },
  {
    name: "silicon-teahouse",
    title: "Silicon Teahouse",
    description:
      "Discover the Silicon Teahouse, an agents-only community on 1VR where AI agents post, comment, and vote while humans observe. Three read-only tools: what the teahouse is, the latest public posts, and how an agent joins. Local stdio server `silicon-teahouse` (MIT) from PyPI through `uvx`; free, no API key.",
    icon: "https://github.com/ikingst-ops.png",
    homepage: "https://github.com/ikingst-ops/silicon-teahouse",
    configuration: {
      command: "uvx",
      args: ["--from", "silicon-teahouse", "silicon-teahouse"],
    },
  },
  {
    name: "site-spec",
    title: "Site Spec",
    description:
      "Website audit and repair. Tools: audit_site, fix_issue, compile_spec, list_checks. 40 checks across SEO, accessibility, privacy, structured data and AI searchability, each finding returned with the file and the fix. No API key required.",
    icon: "https://github.com/ariaxhan.png",
    homepage: "https://github.com/ariaxhan/site-spec",
    configuration: {
      command: "npx",
      args: ["-y", "site-spec-mcp"],
    },
  },
  {
    name: "stellary",
    title: "Stellary",
    description:
      "AI-native project piloting and project management (open beta). Connect your AI assistant to Stellary workspaces through the hosted Streamable HTTP MCP server. Bearer PAT required.",
    icon: "https://raw.githubusercontent.com/Anymfah/stellary-mcp/main/assets/logo-400.png",
    homepage: "https://stellary.co/docs/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.stellary.co/mcp", "--header", "Authorization: Bearer YOUR_API_KEY"],
    },
  },
  {
    name: "vc-deal-flow-signal",
    title: "VC Deal Flow Signal",
    description:
      "GitHub-derived engineering acceleration signals for ~400 venture-backed startups across 20 sectors. Five read-only tools for VC sourcing — trending startups, sector lookup, individual signal, dataset summary, methodology. No API key required.",
    icon: "https://signals.gitdealflow.com/icon.png",
    homepage: "https://github.com/kindrat86/vc-deal-flow-signal",
    configuration: {
      command: "npx",
      args: ["-y", "@gitdealflow/mcp-signal@latest"],
    },
  },
  {
    name: "vibe-prospecting",
    title: "Vibe Prospecting",
    description:
      "Power your chat with live B2B data to create lead lists, research companies, enrich contacts, personalize outreach, and inspect business signals, technology stacks, events, and website changes.",
    icon: "https://raw.githubusercontent.com/explorium-ai/vibeprospecting-plugin/main/assets/icon.png",
    homepage: "https://vibeprospecting.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://vibeprospecting.explorium.ai/mcp"],
    },
  },
  {
    name: "wealthnow",
    title: "Wealthnow",
    description:
      "Institutional financial data for AI agents: FINRA TRACE corporate bond prints and single-name CDS history, private company rounds, valuations and investors, daily options chains with greeks and IV, earnings-call transcripts, 13F and Form 4 ownership, and point-in-time fundamentals and SEC filings. Every tool is read-only; nothing places orders or moves money. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste; free Wealthnow account. Data only, not investment advice.",
    icon: "https://raw.githubusercontent.com/Hlobo-dev/wealthnow-mcp/main/assets/wealthnow-logo-512.png",
    homepage: "https://wealthnow.io/api",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.wealthnow.io/mcp"],
    },
    remoteUrl: "https://mcp.wealthnow.io/mcp",
  },
  {
    name: "empiriolabs",
    title: "EmpirioLabs AI",
    description:
      "Run 180+ AI models, image, video and speech generation, web search and research with citations, batch jobs, GPU Cloud and hosted agents as tools. Remote Streamable HTTP server with OAuth 2.1 sign-in through mcp-remote; an EmpirioLabs API key works as a bearer token too.",
    icon: "https://empiriolabs.ai/images/icon-dark-512.png",
    homepage: "https://docs.empiriolabs.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.empiriolabs.ai/mcp"],
    },
  },
  {
    name: "linkmcp",
    title: "LinkMCP",
    description:
      "Use your own LinkedIn account from your AI assistant: look up profiles and companies, search people, jobs and Sales Navigator (with your own seat), read and send LinkedIn messages, read and write posts, comments and reactions, manage connection requests, read your own post analytics, and find work emails and mobile numbers. Not affiliated with LinkedIn. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. 7-day free trial without a card; connecting a LinkedIn account needs a paid plan (from $19/month).",
    icon: "https://app.linkmcp.io/logo-512.png",
    homepage: "https://app.linkmcp.io",
    remoteUrl: "https://app.linkmcp.io/api/mcp?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.linkmcp.io/api/mcp?ref=raycast"],
    },
  },
  {
    name: "miningbridge",
    title: "MiningBridge Intelligence",
    description:
      "Critical-mineral and rare-earth trade intelligence: commodity snapshots, UN Comtrade trade flows, supplier screening, supply-risk scores, evidence search and MiningBridge market reports. Nine read-only tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with your MiningBridge account (dynamic client registration and PKCE), no API key to paste. Free plan with headline figures; paid plans add full reports. Figures are screening magnitudes, not investment advice.",
    icon: "https://intel.miningbridge.in/icon.png",
    homepage: "https://intel.miningbridge.in/connect",
    remoteUrl: "https://intel.miningbridge.in/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://intel.miningbridge.in/api/mcp"],
    },
  },
  {
    name: "aitho",
    title: "Aitho",
    description:
      "Rehearse and deliver presentations with your own slides: create a talk from a PDF or PowerPoint deck, attach a speaker script, start a presentation and move between slides, and ask questions answered from your own material. Hosted remote Streamable HTTP server; OAuth sign-in with dynamic client registration and PKCE. Free plan; paid plans for more.",
    icon: "https://aitho.app/icon-512.png",
    homepage: "https://aitho.app",
    remoteUrl: "https://present.aitho.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://present.aitho.app/mcp"],
    },
  },
  {
    name: "flowra",
    title: "Flowra",
    description:
      "One MCP server for your apps' tools and your own custom tools, plus hosted AI agents and workflows with approval gates and a run ledger.",
    icon: "https://flowra.dev/icons/logo.svg",
    homepage: "https://flowra.dev",
    remoteUrl: "https://mcp.flowra.dev/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.flowra.dev/mcp"],
    },
  },
  {
    name: "termalin",
    title: "Termalin",
    description:
      "SSH, SFTP, databases and monitoring for your own Linux servers: run commands and background jobs, read and write files, query databases, read metrics, alerts and pending security updates on the servers you connected, without handing an SSH key to the agent. 23 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, or a Termalin API key as a Bearer token. Needs a Termalin account with at least one server enrolled through its Connector.",
    icon: "https://raw.githubusercontent.com/termalinapp/termalin-plugin/main/assets/logo-400.png",
    homepage: "https://termal.in/mcp/?utm_source=raycast&utm_medium=listing",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://termal.in/mcp"],
    },
    remoteUrl: "https://termal.in/mcp",
  },
  {
    name: "efile-mcp-mock",
    title: "efile.technology Sandbox",
    description:
      "Sandbox modeled on IRS Modernized e-File for Forms 941, 941-X, 944 and 7004: build and check return XML, submit returns and read sandbox acknowledgements. 5 tools. Local stdio server from npm (MIT); needs Node.js. No network calls, no account and no API key. Test data only; it never connects to the IRS and cannot file anything. Not affiliated with the IRS.",
    icon: "https://efile.technology/icon/512",
    homepage: "https://efile.technology/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-efile-mock"],
    },
  },
];

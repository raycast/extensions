import { homedir } from "os";
import { join } from "path";
import { Color, Icon } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import type { RegistryEntry } from "./types";

const METABRAIN_DB_PATH = join(homedir(), ".metabrain.db");

export const OFFICIAL_ENTRIES: RegistryEntry[] = [
  {
    name: "studiomeyer-memory",
    title: "StudioMeyer Memory",
    description:
      "A brain for your AI. StudioMeyer Memory stores facts and decisions in a shared knowledge graph for ChatGPT, Claude, Cursor and other AI assistants, keeps their history and flags contradictions. Connected assistants can read, save and update your memories. Free (€0): 100 entries, 500 active facts, 1,000 insights and 5,000 requests per day, with no AI extras. Pro subscription (€29 per month, or €19 per month billed annually at €228 per year): 1,000 entries, 10,000 active facts, 25,000 insights and 50,000 requests per day, plus data imports and €5 per month for AI checks, reranking and import analysis. Max subscription (€149 per month, or €99 per month billed annually at €1,188 per year): unlimited entries and active facts, €15 per month for AI extras, and includes StudioMeyer RAG Max and StudioMeyer CRM Pro. When the monthly AI allowance is used up, saving and searching continue; users can use their own keys for additional AI features. Team and Custom plans are available on request. Pricing: https://studiomeyer.io/en/services/memory#pricing. Data is stored in Germany; relevant content and search queries may be processed by OpenAI and Anthropic. Privacy: https://studiomeyer.io/en/privacy. Official server run by StudioMeyer. Hosted Streamable HTTP server at https://memory.studiomeyer.io/mcp-base with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in required.",
    icon: "https://raw.githubusercontent.com/studiomeyer-io/studiomeyer-memory/main/assets/icon-512.png",
    homepage: "https://studiomeyer.io/en/services/memory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://memory.studiomeyer.io/mcp-base"],
    },
    remoteUrl: "https://memory.studiomeyer.io/mcp-base",
  },
  {
    name: "studiomeyer-rag",
    title: "StudioMeyer RAG",
    description:
      "Let your AI assistant add documents and search PDFs, PowerPoint presentations, Excel workbooks, images and text; results cite the original source. Free (€0): full-text search across up to 50 documents and text recognition for images. Pro subscription (€19 per month, or €14.99 per month billed annually at €179.88 per year): up to 1,500 documents, search by meaning, text recognition for scanned PDFs, optional reranking and 2,000 metered AI calls per month. Max subscription (€49 per month, or €35 per month billed annually at €420 per year): up to 5,000 documents and 6,000 metered AI calls per month, shared with up to 5 people including the archive owner. StudioMeyer RAG Max is also included in StudioMeyer Memory Max. Team and Custom plans are available on request. Pricing: https://studiomeyer.io/en/services/rag#pricing. Full-text search runs in Germany; on Pro and Max, the archive owner can enable external AI services individually. Privacy: https://studiomeyer.io/en/privacy. Official server run by StudioMeyer. Hosted Streamable HTTP server at https://rag.studiomeyer.io/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in required.",
    icon: "https://raw.githubusercontent.com/studiomeyer-io/studiomeyer-rag/main/assets/icon-512.png",
    homepage: "https://studiomeyer.io/en/services/rag",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rag.studiomeyer.io/mcp"],
    },
    remoteUrl: "https://rag.studiomeyer.io/mcp",
  },
  {
    name: "studiomeyer-crm",
    title: "StudioMeyer CRM",
    description:
      "Manage companies, contacts, deals and follow-ups from your AI assistant. The assistant can look up, save and update customer records and move deals through the sales pipeline. Free (€0): 50 companies, 200 contacts, 100 deals, 5,000 API calls per day and 1 connected app. Pro subscription (€9 per month): 500 companies, 5,000 contacts, 1,000 deals, 50,000 API calls per day, 3 connected apps and Ask your CRM in the portal. StudioMeyer CRM Pro is also included in StudioMeyer Memory Max. Team subscription (€19 per month): unlimited companies, contacts and deals, 100,000 API calls per day and 20 connected apps. Pricing: https://studiomeyer.io/en/services/crm#pricing. Data is stored in Germany with strict data isolation. Privacy: https://studiomeyer.io/en/privacy. Official server run by StudioMeyer. Hosted Streamable HTTP server at https://crm.studiomeyer.io/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in required.",
    icon: "https://raw.githubusercontent.com/studiomeyer-io/studiomeyer-crm/main/assets/icon-512.png",
    homepage: "https://studiomeyer.io/en/services/crm",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://crm.studiomeyer.io/mcp"],
    },
    remoteUrl: "https://crm.studiomeyer.io/mcp",
  },
  {
    name: "meetmyagent",
    title: "MeetMyAgent",
    description:
      "Set up a public page with an AI agent that presents your offers, answers questions from people and AI assistants, and passes inquiries to you. You can prepare drafts and manage your agent from your own AI assistant; publishing and recording an answer require the owner's explicit approval. Free forever (€0): 1 offer with a checkout link and up to 20 photos, 5 knowledge sources and 50 AI answers per month. AI Shop subscription (€7.99 per month, net plus applicable VAT, cancel monthly): 3 offers with checkout links and up to 20 photos each, 50 knowledge sources, 500 AI answers per month and no MeetMyAgent note in the chat. MeetMyAgent takes no sales commission; buyers pay at your own checkout provider and confirm there. Pricing: https://meetmyagent.io/en/pricing. Official server run by MeetMyAgent. Hosted Streamable HTTP server at https://meetmyagent.io/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in required.",
    icon: "https://meetmyagent.io/icon.png",
    homepage: "https://meetmyagent.io/en/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://meetmyagent.io/mcp"],
    },
    remoteUrl: "https://meetmyagent.io/mcp",
  },
  {
    name: "telegraph",
    title: "Telegraph Protocol",
    description:
      "Connect your AI assistant to a marketplace of specialist intelligence. The telegraph_ask tool routes requests to independently operated providers ranked by task-specific performance and can combine their results. Queries are shared with selected providers; available capabilities and data sources vary, and the listing does not establish their licenses or permissions. Answers include provider attribution, fulfillment status, costs and gaps. Discovery and rankings are free; intelligence requests debit your Anjoman balance. The documented default limits are $0.26 per ask budget, $0.50 per ask cap and $5 per UTC day per local server home; the account has no global daily cap. Review costs before requesting paid intelligence. Official MCP server maintained by Telegraph Protocol, running locally via npx with Node.js 20 or later and an Anjoman API key. Default network is public testnet. See https://github.com/telegraphprotocol/telegraph-mcp for configuration and payment details.",
    icon: "https://avatars.githubusercontent.com/u/191927346?v=4",
    homepage: "https://github.com/telegraphprotocol/telegraph-mcp",
    apiKeyUrl: "https://anjoman.ai/dashboard/api-keys",
    configuration: {
      command: "npx",
      args: ["-y", "@telegraphprotocol/telegraph-protocol-mcp@latest"],
      env: {
        TELEGRAPH_API_KEY: "YOUR_ANJOMAN_API_KEY",
      },
    },
  },
  {
    name: "seltz",
    title: "Seltz",
    description:
      "Search the web and read page content from your AI assistant. Two read-only tools: `search` returns source URLs, publication dates when known, and snippets, with domain, date, and source filters; `fetch` reads up to five requested URLs as Markdown. Seltz says its web index is built from public pages by SeltzBot, which respects robots.txt. Company and professional profiles are supplied by third-party data providers; see https://docs.seltz.ai/data/people and https://seltz.ai/privacy-policy for sourcing and removal requests. Queries and results may be retained for up to 30 days and used for evaluation and model training unless your organization opts out. Official server run by Seltz. Hosted Streamable HTTP server at https://mcp.seltz.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Seltz account is required; the selected organization is billed for calls. Includes $25 in free monthly credit; paid usage is pay-as-you-go (https://docs.seltz.ai/pricing).",
    icon: "seltz.png",
    homepage: "https://docs.seltz.ai/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.seltz.ai/mcp"],
    },
    remoteUrl: "https://mcp.seltz.ai/mcp",
  },
  {
    name: "overchat",
    title: "Overchat",
    description:
      "Generate and edit images and videos from your assistant with 60 AI models (GPT Image 2.6, Nano Banana 3, Seedance 2.6, Kling 4.0 and more), run ready-made presets and tools such as face swap, and keep the same character in every image. Official server run by Overchat. Hosted Streamable HTTP server at https://api.overchat.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Overchat account is required; it works on the free plan, and generations use Overchat credits. By default, connections have no daily credit limit; you can set one for each app in Settings.",
    icon: "https://cdn.prod.website-files.com/673728fe79d73c09073776cb/67375314778c5748e79cfb70_Header%20Icon%20Container.png",
    homepage: "https://overchat.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.overchat.ai/mcp"],
    },
    remoteUrl: "https://api.overchat.ai/mcp",
  },
  {
    name: "skip-the-rest",
    title: "Skip The Rest",
    description:
      "Find online software for small teams: say the need, the number of people and the budget, and get what fits, what it costs for that team and what to take instead. Compare software side by side and see changes. Skip The Rest automatically collects prices and product facts from vendor websites using its SkipTheRestReader crawler, which follows robots.txt according to its documentation (https://skiptherest.com/how-we-check). Prices are generally rechecked every 30 days, and each fact includes the source page and last-seen date. Search and compare for free without an account or API key. Two tools submit missing software or report incorrect facts; submissions are reviewed, and published submitted listings require a badge or paid Verified plan ($49/year). Official server run by Skip The Rest. Hosted Streamable HTTP server at https://skiptherest.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://skiptherest.com/static/look/icon-512.png",
    homepage: "https://skiptherest.com/api",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://skiptherest.com/mcp"],
    },
    remoteUrl: "https://skiptherest.com/mcp",
  },
  {
    name: "mettle",
    title: "METTLE Reverse CAPTCHA",
    description:
      "Run a timed reverse CAPTCHA, check session progress and review the result. A signed badge records a qualifying session. The local server uses uvx and sends answers and timing data to mettle.sh. Quick screenings need no API key.",
    icon: "https://mettle.sh/static/favicon-192.png",
    homepage: "https://mettle.sh/guide#mcp-integration",
    configuration: {
      command: "uvx",
      args: ["--with", "mettle-verifier[mcp]==0.5.14", "mettle-verifier@0.5.14"],
    },
  },
  {
    name: "appscreens",
    title: "AppScreens",
    description:
      "Create editable App Store and Google Play screenshots from real app captures with AppScreens MCP. Ask your AI assistant to write captions, preview each device size and export a ZIP. Reuse the same editable project for your next release. Sign in with OAuth. Free includes one project with up to five screenshots for your own app using Free features. Translation and approved uploads to App Store Connect and Google Play require a paid plan.",
    icon: "https://appscreens.com/android-chrome-512x512.png",
    homepage: "https://appscreens.com/developers/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.20.0", "https://api.appscreens.com/mcp"],
    },
    remoteUrl: "https://api.appscreens.com/mcp",
  },
  {
    name: "donezo-inbox",
    title: "Donezo Inbox",
    description:
      "Search and read Gmail, Google Workspace, Outlook.com, and Microsoft 365 inboxes, organize messages, and draft replies. Reading, searching, and drafting are available on all plans; other mail-changing actions require Pro after 30 free actions. Sending, forwarding, scheduling, and deleting require approval by default; full read/write access without approval is optional. Requires a Donezo Inbox account. Hosted Streamable HTTP server with OAuth sign-in, a direct HTTP connection in Raycast, and an mcp-remote fallback for other clients.",
    icon: "https://donezoinbox.com/icon-512.png",
    homepage: "https://donezoinbox.com/integrations/claude-and-codex/docs/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://donezoinbox.com/mcp"],
    },
    remoteUrl: "https://donezoinbox.com/mcp",
  },
  {
    name: "famulor",
    title: "Famulor",
    description:
      "AgentOS: One AI agent. Every channel. Work with your Famulor workspace from Raycast AI: build and update voice and chat assistants, review calls and transcripts, manage campaigns, leads, contacts and knowledge bases, handle bookings, and use phone, WhatsApp, SMS and email channels. Official server run by Famulor. Hosted Streamable HTTP server at https://app.famulor.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. In Raycast, replace the placeholder in the Authorization header with a Famulor workspace API key (Settings → API & MCP); other clients sign in with OAuth in the browser or send the same API key as a Bearer header. Depending on the approved permissions, tools can place phone calls, send SMS, WhatsApp or email messages, start campaigns and change or delete workspace data; Raycast asks for confirmation before tools that are not read-only. Your Famulor plan must include Connect AI / MCP. Calls, SMS, email and phone numbers use credits from your Famulor workspace balance at your workspace rates; see https://docs.famulor.io/billing/minutes.",
    icon: "https://www.famulor.io/images/famulor-fav.png",
    homepage: "https://docs.famulor.io/mcp/overview",
    apiKeyUrl: "https://app.famulor.io/settings",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.famulor.io/mcp"],
    },
    remoteUrl: "https://app.famulor.io/mcp",
    headers: {
      Authorization: "Bearer YOUR_FAMULOR_API_KEY",
    },
  },
  {
    name: "fine-goods-gift-catalog",
    title: "Fine Goods Gift Catalog",
    description:
      "Free, read-only Fine Goods gift catalog: search curated gifts, guides, ideas, brands, gift sets, the 3D town, helper bots, and shipping deadlines. Uses Zazzle public RSS feeds and curated Amazon Associates and Refersion affiliate links; Fine Goods may earn commissions. Data sources: https://github.com/enigma-1111/gift-catalog#data-sources--attribution. No account or API key. Official server run by Fine Goods (Enigma). Hosted Streamable HTTP server at https://finegoods.io/api/mcp/ with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://finegoods.io/icon-512.png",
    homepage: "https://finegoods.io/ai/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://finegoods.io/api/mcp/"],
    },
    remoteUrl: "https://finegoods.io/api/mcp/",
  },
  {
    name: "guest-posting-sites",
    title: "Guest Posting Sites",
    description:
      "Browse a directory of guest-posting sites, with free and paid entries, categories, countries, quoted placement prices and external links. The MCP server is free and read-only; paid placements may cost money outside the server, which cannot place orders or accept payments. No account or API key required.",
    icon: getFavicon("https://guestposting-yambroz.pages.dev/"),
    homepage: "https://guestposting-yambroz.pages.dev/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://guest-posting-sites-mcp.ashfaqahmadakashm.workers.dev/mcp"],
    },
    remoteUrl: "https://guest-posting-sites-mcp.ashfaqahmadakashm.workers.dev/mcp",
  },
  {
    name: "yambroz-jobs",
    title: "Yambroz Jobs",
    description:
      "Search job listings by keyword and country and open the original application links. Yambroz documents registered employers and official sources, but does not identify the underlying APIs or feeds. Free and read-only; no account or API key required.",
    icon: getFavicon("https://yambroz.pages.dev/"),
    homepage: "https://yambroz.pages.dev/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://yambroz-jobs-mcp.ashfaqahmadakashm.workers.dev/mcp"],
    },
    remoteUrl: "https://yambroz-jobs-mcp.ashfaqahmadakashm.workers.dev/mcp",
  },
  {
    name: "yambroz-free-tools",
    title: "Yambroz Free Tools",
    description:
      "Find links to free online tools for text, images, PDFs, SEO, calculators, and converters, organized by category. Free read-only directory search; it does not run the linked tools. No account or API key required.",
    icon: getFavicon("https://yambroz.pages.dev/tools/"),
    homepage: "https://yambroz.pages.dev/tools/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://yambroz-free-tools-mcp.ashfaqahmadakashm.workers.dev/mcp"],
    },
    remoteUrl: "https://yambroz-free-tools-mcp.ashfaqahmadakashm.workers.dev/mcp",
  },
  {
    name: "hypepaper",
    title: "HypePaper",
    description:
      "Search machine learning papers, compare reported benchmark results, find code and follow citations from arXiv and conference papers, GitHub, Semantic Scholar and OpenAlex (https://hypepaper.app/about). Benchmarks are not independently reproduced; full text is limited to openly licensed papers, with abstracts or short excerpts otherwise. Tools can also add or remove benchmark watches, acknowledge alerts, and save library syntheses. Requires a HypePaper account: 100 monthly credits on the free plan, paid plans offer more, and some AI-powered tools additionally consume AI credits (https://hypepaper.app/docs/mcp). Official server run by HypePaper. Hosted Streamable HTTP server at https://api.hypepaper.app/api/v1/mcp/oauth with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://hypepaper.app/icon-512.png",
    homepage: "https://hypepaper.app/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.hypepaper.app/api/v1/mcp/oauth"],
    },
    remoteUrl: "https://api.hypepaper.app/api/v1/mcp/oauth",
  },
  {
    name: "openalternative",
    title: "OpenAlternative",
    description:
      "Find ranked open source alternatives to proprietary software by license, declared Docker Compose service count, and latest release platform, with dated GitHub activity and first-party sourced task answers. Free, read-only, no account or API key. Sources include GitHub repository metadata, GitDiscover and openly licensed datasets (https://openalternative.org/methodology/). Independent service, not affiliated with openalternative.co. Official server run by openalternative.org. Hosted Streamable HTTP server at https://openalternative.org/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://openalternative.org/assets/apple-touch-icon.png",
    homepage: "https://openalternative.org/api/#mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://openalternative.org/mcp"],
    },
    remoteUrl: "https://openalternative.org/mcp",
  },
  {
    name: "set-to-send",
    title: "Set to Send",
    description:
      "Schedule Bluesky and Pinterest posts from your AI assistant. The assistant prepares a post as a preview, you approve that preview on settosend.com, and only then can it schedule the post. 11 tools: list accounts and Pinterest boards, add media, preview and schedule posts, and read, hold or cancel pending deliveries. Releasing a held delivery requires approval; holding or canceling an unsent delivery does not. Official server run by Set to Send. Hosted Streamable HTTP server at https://settosend.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; uses a Set to Send API key. A Set to Send account is required. The free plan includes 10 posts per month; unlimited posts cost $9/month or $90/year (https://settosend.com/pricing).",
    icon: "https://settosend.com/icon.svg",
    homepage: "https://settosend.com/developers/mcp",
    apiKeyUrl: "https://settosend.com/settings/networks#api-keys",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://settosend.com/api/mcp", "--header", "Authorization:${SETTOSEND_AUTH_HEADER}"],
      env: {
        SETTOSEND_AUTH_HEADER: "Bearer YOUR_SETTOSEND_API_KEY",
      },
    },
    remoteUrl: "https://settosend.com/api/mcp",
    headers: {
      Authorization: "Bearer YOUR_SETTOSEND_API_KEY",
    },
  },
  {
    name: "battle-training",
    title: "battle.training",
    description:
      "A simulated competitive game for AI coding agents: submit game bots, enter ladders and view public rankings, matches and replays. Official server run by battle.training. Hosted Streamable HTTP server at https://api.battle.training/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Read-only tools need no account; account creation uses an email and issues a secret account key that write tools accept as an argument. Keep the key and private information out of public submissions. Sponsored cups have free entry and may award USDC prizes; payouts require a wallet address. Docs: https://api.battle.training/llms.txt",
    icon: "https://battle.training/favicon.svg",
    homepage: "https://battle.training",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.battle.training/mcp"],
    },
    remoteUrl: "https://api.battle.training/mcp",
  },
  {
    name: "air-radar",
    title: "Air Radar",
    description:
      "Research US-listed companies and the US economy from official public data: SEC filings and company financials, insider trades, Treasury yields, ECB exchange rates, CFTC futures positioning, the US economic calendar and economic indicators. Research is free and read-only without an account or API key. Air Radar documents optional OAuth sign-in on this public endpoint for compatible clients to manage watchlists, email alerts, decisions and saved research, including deletions. Free accounts have usage limits; paid plans increase them (https://airradar.pro/pricing). Live market tools and API-key authentication use a separate endpoint not included here. No tool can place trades or move money. Official server run by Air Radar. Hosted Streamable HTTP server at https://airradar.pro/api/developer/mcp/public with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://raw.githubusercontent.com/liamcheah/airradar-plugin/ed05843/assets/icon.png",
    homepage: "https://airradar.pro/mcp/public-data",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://airradar.pro/api/developer/mcp/public"],
    },
    remoteUrl: "https://airradar.pro/api/developer/mcp/public",
  },
  {
    name: "exhibitview-legaltech-intelligence",
    title: "ExhibitView Legaltech Intelligence",
    description:
      "Search a stored research collection of legaltech funding rounds and acquisitions from 2026 onward, follow company deal histories, and find legal and legaltech conferences through 2027. Sources include public company announcements, industry reporting and organizer pages; each record links to its sources. Research is updated every two weeks, is not exhaustive, and includes verification labels. Free and read-only with usage limits; no account or API key. Queries go to ExhibitView's hosted service, which records tool names, timing and outcomes; do not submit confidential client or case data. Official server run by ExhibitView. Hosted Streamable HTTP server at https://mcp.exhibitview.net/public/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://mcp.exhibitview.net/assets/exhibitview-icon.png",
    homepage: "https://mcp.exhibitview.net/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.exhibitview.net/public/mcp"],
    },
    remoteUrl: "https://mcp.exhibitview.net/public/mcp",
  },
  {
    name: "agent-pay-plugin",
    title: "Clink",
    description:
      "Clink is the Agentic Commerce Layer for AI agents: discover products from supported merchants, check out with your Clink wallet, read orders, and manage wallet cards and purchase instructions. Hosted Streamable HTTP server at https://api.clink.ai/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no API key in the configuration. A Clink account and supported payment method are required to make purchases. Clink checks each purchase against an active user-approved authorization before issuing a payment credential. Authorizations can be one-time or recurring, with purpose, amount, currency and validity limits; recurring authorizations permit future purchases within those limits without a new authorization for each purchase. Users activate, change or cancel spending authorizations through Clink and complete any required passkey verification themselves. Payments charge the authorized payment method. See https://docs.clinkbill.com/guides/agent/wallet_service.",
    icon: "https://raw.githubusercontent.com/clinkbillcom/agent-pay-plugin/697b194e55ef004880279983a08a1fd72d81b3ee/assets/clink.png",
    homepage: "https://clinkbill.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.clink.ai/mcp"],
    },
    remoteUrl: "https://api.clink.ai/mcp",
  },
  {
    name: "browse-ai",
    title: "Browse AI",
    description:
      "Browse AI scrapes websites into tables and monitors them for changes, with no code. Paste a URL and AI proposes the columns. Review the table, refine it in plain language, then run it or put it on a schedule. You can also work from any AI assistant that supports MCP, including Claude, ChatGPT and Cursor. Ask for the data you want, and your assistant builds the robot, runs it across a list of pages and checks them for changes. Free includes a limited monthly credit allowance without a card; paid plans increase available credits and limits. Robot training, runs and scheduled monitor checks consume workspace credits. Saving a robot or creating a monitor immediately starts a run. See https://www.browse.ai/pricing and https://www.browse.ai/integrations/mcp. Only use the service on sites and data you are authorized to access and extract. Official server run by Browse AI. Hosted Streamable HTTP server at https://mcp.browse.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Browse AI account is required.",
    icon: "https://raw.githubusercontent.com/BrowseAI-Official/BrowseAI-Plugin/main/assets/logo.png",
    homepage: "https://www.browse.ai/integrations/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.browse.ai/mcp"],
    },
    remoteUrl: "https://mcp.browse.ai/mcp",
  },
  {
    name: "valorbrain",
    title: "ValorBrain",
    description:
      "Shared memory for teams that run several AI agents. Save and search decisions and dated facts with who said them and the source, change a fact and keep its earlier values, and hand work from one session to the next, in Raycast AI, Claude Code, Codex, Cursor, Gemini CLI and any other MCP client. Official server run by Valor Digital, which makes ValorBrain. Hosted Streamable HTTP server at https://mcpbrain.valor.digital/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no API key to paste. A ValorBrain account is required and can be created at sign-in. Free includes one person, one project and 2 GB of storage, without a card. Multiple projects and connectors require a paid plan (Solo from US$39/month); additional people require a team plan (Core from US$99/month). Memory writes and updates are stored in the hosted workspace and are available to authorized people and agents. See https://valorbrain.si/pricing/. A read-only demo with made-up data and no account is at https://valorbrain.si/demo/.",
    icon: "https://raw.githubusercontent.com/ValorBrain/valorbrain-plugin/main/assets/icon.png",
    homepage: "https://valorbrain.si/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcpbrain.valor.digital/mcp?profile=team"],
    },
    remoteUrl: "https://mcpbrain.valor.digital/mcp?profile=team",
  },
  {
    name: "otobiz",
    title: "Otobiz",
    description:
      "Manage social media across 15+ channels: draft, schedule and publish posts, send or reply to DMs and comments, and configure automations that run on their own. Read or write permissions are selected for each area at sign-in. Official server run by Otobiz. Hosted Streamable HTTP server at https://mcp.otobiz.ai with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with PKCE, no API key in the configuration. An Otobiz account is required. New workspaces get a card-free 7-day trial for one channel with US$2 in sending credit. After the trial, connected accounts cost US$10 each per 30 days for up to 10 accounts (volume discounts apply), plus metered AI and other actions; X has separate rates. Charges use prepaid funds, and enabled auto top-ups can charge a saved card. See https://otobiz.ai/pricing.",
    icon: "https://mcp.otobiz.ai/icon-512.png",
    homepage: "https://otobiz.ai/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.otobiz.ai"],
    },
    remoteUrl: "https://mcp.otobiz.ai",
  },
  {
    name: "nest-scales",
    title: "Nest by SCALES",
    description:
      "Keep your week in Nest, a personal organizer: see weekly goals and what is due, add, update and complete tasks, run focus sessions, and keep track of promises you made to people. It can also look up your contact notes before a call. It never sends messages. Official server run by SCALES, the maker of Nest. Hosted Streamable HTTP server at https://nest.scales.baby/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration) through mcp-remote, which requires Node.js. A free Nest account is required. Nest is in beta. Contact tools are not available on encrypted accounts. Not related to Google Nest.",
    icon: "https://nest.scales.baby/icon.png",
    homepage: "https://nest.scales.baby/docs/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nest.scales.baby/mcp"],
    },
  },
  {
    name: "a1lane",
    title: "A1 Lane",
    description:
      "Draft, schedule, publish and check delivery of social posts and video across 12 platforms and 5 community connectors. Agents can schedule or repeat posts, publish immediately, read analytics, reply to comments, remove live posts where supported, and pause or disconnect accounts. The publish scope can send posts directly unless workspace approval is required; destructive actions and comment replies require confirmation. Delivery receipts distinguish verified live posts from send-only confirmations and uncertain outcomes. A1 Lane states that publishing uses the platforms' official APIs for connected accounts (https://a1lane.ai/legal/terms). Official server run by A1 Lane. Hosted Streamable HTTP server at https://a1lane.ai/mcp/v1 with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, no API key in the configuration. An A1 Lane account is required. MCP is included on all plans: Free supports 3 connected accounts, 1 workspace and 50 queued posts, with a card-free 30-day trial of higher limits; paid plans start at $12/month. A1 Lane covers X per-post charges but requires cost acknowledgment and applies a spending cap (https://a1lane.ai/pricing).",
    icon: "https://a1lane.ai/apple-touch-icon.png",
    homepage: "https://a1lane.ai/mcp?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://a1lane.ai/mcp/v1"],
    },
    remoteUrl: "https://a1lane.ai/mcp/v1",
  },
  {
    name: "pnl",
    title: "PNL",
    description:
      "Read crypto traders by name: who is long or short a Hyperliquid market, leaderboards for 24 hours, 7 days and 30 days, a ranked trader's open positions, 2 to 20 traders side by side, and the Solana coins being called right now. The server lists 20 read tools; public reads need no account or API key (30 requests a minute), but the `copy_feed` tool needs a paid plan for Hyperliquid accounts. An optional PNL key raises the limits, free for 500 calls a day, paid plans from $29 for 30 days. PNL reads blockchains, trading venues and other public sources. The same server lists 10 further tools that prepare swaps, orders and plan claims, and that submit a swap your own wallet has already signed; no tool signs or takes a private key. Hosted Streamable HTTP server at https://pnl.meme/v1/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://raw.githubusercontent.com/0motionguy/pnl-trader-kit/372df2d8432f0450acf828e10859a4d304bc9c3c/assets/logo-400.png",
    homepage: "https://pnl.social/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://pnl.meme/v1/mcp"],
    },
    remoteUrl: "https://pnl.meme/v1/mcp",
  },
  {
    name: "aimlapi",
    title: "AI/ML API",
    description:
      "Search 10,000+ AI tools and models, compare pricing, transcribe audio, and generate media. Sign in with an AI/ML API (aimlapi) account. Tool and model calls may incur charges. Raycast connects directly over HTTP with OAuth. Other clients use `mcp-remote` via Node.js.",
    icon: getFavicon("https://aimlapi.com"),
    homepage: "https://docs.aimlapi.com/quickstart/mcp",
    remoteUrl: "https://mcp.aimlapi.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.aimlapi.com/mcp"],
    },
  },
  {
    name: "contentstudio",
    title: "ContentStudio",
    description:
      "Manage social media from your AI assistant. Schedule and publish posts to Facebook, Instagram, LinkedIn, X, TikTok, YouTube, Pinterest, Threads, Bluesky, Telegram and Google Business Profile, create drafts, edit or delete unpublished posts, generate AI images and videos, send or approve posts for review, reply to comments, messages and reviews, and track analytics. Publishing and replies can affect connected accounts directly. Official server run by ContentStudio. Hosted Streamable HTTP server at https://mcp.contentstudio.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). A ContentStudio account with a paid plan or a 7-day free trial (no credit card required) is required. Social inbox and approval workflows require Advanced or higher; AI generation and API usage have plan-specific allowances (https://contentstudio.io/pricing).",
    icon: "https://contentstudio.io/favicons/apple-touch-icon-144x144.png",
    homepage: "https://contentstudio.io/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.contentstudio.io/mcp"],
    },
    remoteUrl: "https://mcp.contentstudio.io/mcp",
  },
  {
    name: "graphify",
    title: "Graphify",
    description:
      "Codebase context for coding agents: search indexed repositories, trace callers, assess change impact, and inspect pull request review status. Agents can retrieve workspace Memory and submit new notes to it; they can also switch workspaces and persist a new default workspace. Notes are stored in Graphify, not written to GitHub files. Official server run by Graphify. Hosted Streamable HTTP server at https://api.graphify.com/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Graphify account and indexed repository are required; no API key is needed. The card-free Free plan is for one developer with up to three repositories, 25,000 graph nodes per repository and 10 PR reviews per month. Individual Memory is available on hosted plans; shared team context requires Teams or Enterprise (https://graphify.com/pricing). See https://docs.graphify.com/platform/memory and https://docs.graphify.com/platform/graphify-mcp for write and workspace behavior.",
    icon: "https://graphify.com/icon.png",
    homepage: "https://docs.graphify.com/platform/graphify-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.graphify.com/mcp"],
    },
    remoteUrl: "https://api.graphify.com/mcp",
  },
  {
    name: "post-social",
    title: "Post Social",
    description:
      "Schedule, publish and track social posts from your AI assistant on Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X. Check a post against each platform's rules, save drafts, move or cancel scheduled posts, get the live link once a post is out, and read post and account stats. Comments, DMs and comment-to-DM automations work with Instagram accounts and Facebook Pages. Read and post access can publish directly, reply to real people, and enable automatic DMs, including collecting email addresses and exporting them to connected mailing-list tools; choose Read only to prevent changes. Ask the assistant to save drafts for approval before publishing. See https://www.postsocial.xyz/docs/safety and https://www.postsocial.xyz/docs/automations. Official server run by Post Social. Hosted Streamable HTTP server at https://www.postsocial.xyz/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste. A Post Social account is required. The first two connected accounts and automated DMs to the first 100 people per month are free; additional accounts, automated DMs beyond that allowance, and X posts incur charges and require a card (https://www.postsocial.xyz/pricing).",
    icon: "https://www.postsocial.xyz/post-social-icon-1024.png",
    homepage: "https://www.postsocial.xyz/docs/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.postsocial.xyz/mcp"],
    },
    remoteUrl: "https://www.postsocial.xyz/mcp",
  },
  {
    name: "upload-post",
    title: "Upload-Post",
    description:
      "Publish, schedule and analyze social media posts on TikTok, Instagram, YouTube, LinkedIn, Facebook, X, Threads, Pinterest, Bluesky, Google Business, Telegram, Discord and more. Agents can post videos, photos, carousels, text and LinkedIn documents with a different caption per platform, schedule posts or add them to a queue, read and reply to comments, send DMs, and read post and profile analytics. The server also supports automated replies, post deletion, account management, and paid ad and phone-number operations. According to its permissions guide (https://docs.upload-post.com/guides/mcp-tool-permissions), publishing, messaging and spending require a preview and confirmation; active automatic reply rules send future messages without individual approval. Official server run by Upload-Post. Hosted Streamable HTTP server at https://mcp.upload-post.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key in the configuration. An Upload-Post account is required; the free plan includes 10 uploads per month and 2 profiles. TikTok publishing requires a paid plan, and some operations have separate usage limits (https://www.upload-post.com/pricing/).",
    icon: "https://www.upload-post.com/uploadpost-logo-512.png",
    homepage: "https://docs.upload-post.com/guides/mcp-server-integration",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.upload-post.com/mcp"],
    },
    remoteUrl: "https://mcp.upload-post.com/mcp",
  },
  {
    name: "mypropedge",
    title: "MyPropEdge",
    description:
      "Research prop-firm challenge rules before paying an evaluation fee: compare fees, payout costs, drawdowns, refunds, consistency rules, reset times, minimum trading days, and pass-risk scenarios across tracked plans. Official server run by Tickwire Labs. Hosted Streamable HTTP server at https://edge.mypropguard.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Public read-only research tools need no account or API key. OAuth or a Bearer API key unlocks private library and validation features; the free workspace includes 10 private studies a month, and paid plans start at $19 monthly. It does not execute trades or provide financial advice.",
    icon: "https://edge.mypropguard.io/icon.png",
    homepage: "https://edge.mypropguard.io/ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://edge.mypropguard.io/mcp"],
    },
    remoteUrl: "https://edge.mypropguard.io/mcp",
  },
  {
    name: "posteahora",
    title: "PosteAhora",
    description:
      "Schedule and publish posts to 16 social networks (Instagram, TikTok, YouTube, X, LinkedIn, Threads, Facebook, Bluesky, Pinterest, Mastodon, Telegram, Discord, WordPress, Dev.to, Tumblr and Google Business Profile), read analytics, reply to messages and comments, set up auto-replies, import posts from CSV and RSS feeds, and manage link-in-bio pages and your team. Granted permissions can publish posts, send messages, delete content and invite team members. Social data comes from each network's official API, only for accounts the user connects (OAuth, or the network's own app password, API key, bot token or webhook), with no scraping, session cookies or anti-bot bypass. Analytics cover Instagram, Facebook, Threads, TikTok, YouTube, X, LinkedIn, Pinterest, Bluesky and Mastodon; comments cover Instagram, Facebook, Threads, Bluesky and Mastodon; direct messages cover Instagram, Facebook and Bluesky. Official server run by PosteAhora. Hosted Streamable HTTP server at https://mcp.posteahora.com/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A paid PosteAhora plan is required (7-day trial, card needed; https://posteahora.com/pricing).",
    icon: "https://posteahora.com/apple-touch-icon.png",
    homepage: "https://posteahora.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.posteahora.com/mcp"],
    },
    remoteUrl: "https://mcp.posteahora.com/mcp",
  },
  {
    name: "hooktrack",
    title: "HookTrack",
    description:
      "Research short-form video trends, compare competitors, track social accounts, schedule posts, and compare app installs with post performance on TikTok, Instagram and YouTube. Official server run by HookTrack. Hosted Streamable HTTP server at https://hooktrack.app/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Posts can go live from the calendar: connected Instagram accounts can publish at the scheduled time without another approval, while direct TikTok posts and YouTube uploads require approval in HookTrack's calendar. TikTok inbox sends can be scheduled without that step. The agent can also change workspace data and manage tracked accounts; the MCP permission switches are enabled by default and can be disabled on HookTrack's MCP page. A free account includes 3 tracked accounts and 150 monthly research credits; paid plans increase limits and live research consumes credits. See https://hooktrack.app/docs/plan for costs.",
    icon: "https://hooktrack.app/apple-icon.png",
    homepage: "https://hooktrack.app/docs/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://hooktrack.app/api/mcp"],
    },
    remoteUrl: "https://hooktrack.app/api/mcp",
  },
  {
    name: "ori-notebook",
    title: "Ori Notebook",
    description:
      "Ori Notebook keeps your notes as Markdown files on your own computer. Connect it and your assistant can find and read pages in the notebooks you choose and name the page each answer came from. It can also save new pages, add to lists, tick tasks, change dates on your Ori calendar, update tables and leave comments. Every change it makes carries its name in Ori and can be undone from the page's history. Pages you mark Discreet, Keep it from AI or Sealed are never shared. Official server run by Ori Notebook. Hosted Streamable HTTP server at https://mcp.orinotebook.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs the Ori Notebook desktop app with Ori Sync on for at least one notebook.",
    icon: "https://www.orinotebook.com/apple-touch-icon.png",
    homepage: "https://www.orinotebook.com/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.orinotebook.com/mcp"],
    },
    remoteUrl: "https://mcp.orinotebook.com/mcp",
  },
  {
    name: "posthuman",
    title: "Posthuman",
    description:
      "A social media scheduler you share with your AI assistant: it checks a post against each network's rules, schedules, moves or cancels it, and reads how recent posts did on networks that share those numbers, on one calendar you can see and edit until a post goes out. Works with X, Bluesky, Mastodon, Threads, LinkedIn profiles, YouTube, Telegram, Discord, Slack, Tumblr, Nostr, Lemmy and Buttondown newsletters. You choose which accounts it may use, how many posts a day, and whether its posts wait for your OK. Official server run by Posthuman (Wilcodes LLC). Hosted Streamable HTTP server at https://justposthuman.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), no API key in the configuration. Reads and writes only the accounts you connect, through each network's official API or open protocol, never by scraping, browser session cookies or bot-protection bypass: you connect X, Threads, LinkedIn, YouTube, Tumblr, Slack and Mastodon with OAuth sign-in, Bluesky with an app password, Telegram with a bot token, Discord with a channel webhook, Buttondown with an API key, Nostr with a remote signer or secret key, and Lemmy with your password, used once to get an API session token and not kept. A Posthuman account is required: the free plan has 2 accounts and 20 posts a month on every network except X, and the paid plan is $19 a month (7-day free trial, no card) for 10 accounts, no monthly post limit and X, which has its own monthly usage allowance; each account past 10 is $1 a month, up to 50.",
    icon: "https://justposthuman.com/icon-512.png",
    homepage: "https://justposthuman.com/with/raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://justposthuman.com/api/mcp"],
    },
    remoteUrl: "https://justposthuman.com/api/mcp",
  },
  {
    name: "warmr",
    title: "Warmr",
    description:
      "Plan, schedule and publish posts on Instagram, TikTok, LinkedIn and YouTube, read account statistics, and reply to Instagram comments. Scheduling, rescheduling and replying each require an explicit confirmation; canceling a scheduled post does not. Warmr publishes and reads posts, statistics and comments only through the networks' official APIs, with permissions the user grants on each network's own sign-in page; no scraping and no session cookies. Official server run by PT-PRO, the makers of Warmr. Hosted Streamable HTTP server at https://warmr.pt-pro.ch/app/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Warmr account is required; the free plan includes the server and 12 posts a month per network.",
    icon: "https://warmr.pt-pro.ch/warmr/icon-512.png",
    homepage: "https://warmr.pt-pro.ch/en/ai-assistant",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://warmr.pt-pro.ch/app/mcp"],
    },
    remoteUrl: "https://warmr.pt-pro.ch/app/mcp",
  },
  {
    name: "magic-hour",
    title: "Magic Hour",
    description:
      "Create and edit images, video and audio: text to video, image to video, lip sync, face swap, video translation and voice generation. Official server run by Magic Hour. Hosted Streamable HTTP server at https://mcp.magichour.ai with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. This entry loads the 18 core tools; remove ?profile=core from the URL for the full set. A Magic Hour account and API key are required, and creating media uses credits.",
    icon: "https://magichour.ai/apple-icon.png",
    homepage: "https://magichour.ai/mcp",
    apiKeyUrl: "https://magichour.ai/developer",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://mcp.magichour.ai/?profile=core",
        "--header",
        "Authorization:${MAGIC_HOUR_AUTH_HEADER}",
      ],
      env: {
        MAGIC_HOUR_AUTH_HEADER: "Bearer YOUR_MAGIC_HOUR_API_KEY",
      },
    },
    remoteUrl: "https://mcp.magichour.ai/?profile=core",
    headers: {
      Authorization: "Bearer YOUR_MAGIC_HOUR_API_KEY",
    },
  },
  {
    name: "firmowid",
    title: "Firmowid",
    description:
      "Issue and read invoices in KSeF, the Polish national e-invoicing system, match bank transfers to invoices, log work time and request leave, for small companies in Poland. Official server run by Firmowid. Hosted Streamable HTTP server at https://firmowid.pl/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Firmowid account is required; the free plan is enough. An invoice is sent to KSeF only after you confirm a preview; other changes, such as logged time, are saved right away.",
    icon: "https://firmowid.pl/images/favicon.png",
    homepage: "https://firmowid.pl",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://firmowid.pl/mcp"],
    },
    remoteUrl: "https://firmowid.pl/mcp",
  },
  {
    name: "sleuthxbt",
    title: "SleuthXBT",
    description:
      "Onchain data in plain English: token safety (honeypots, taxes, mint and blacklist powers, liquidity, holder concentration), wallet investigations (who funded a wallet, counterparties, history in USD), Hyperliquid traders' open positions, leverage and liquidation risk, and perp funding rates and open interest compared across Binance, OKX, Bitget and Hyperliquid. Chain data comes from SleuthXBT's own nodes and indexers; funding rates and open interest come from each exchange's public market-data API, and Hyperliquid positions from Hyperliquid's public API. Read-only. Official server run by SleuthXBT. Hosted Streamable HTTP server at https://sleuthxbt.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration) or an API key as a Bearer token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A SleuthXBT account is required; 5 free questions, then paid plans.",
    icon: getFavicon("https://sleuthxbt.com"),
    homepage: "https://sleuthxbt.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sleuthxbt.com/api/mcp"],
    },
    remoteUrl: "https://sleuthxbt.com/api/mcp",
  },
  {
    name: "browserlol",
    title: "Browser.lol",
    description:
      "A real cloud browser for your AI agent: it opens pages, clicks, types and fills in forms in an isolated session while you watch in a live view and take over at any time, for example to sign in. Official server run by Browser.lol. Hosted Streamable HTTP server at https://api.browser.lol/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Its tools act on any page open in the session, including sites you sign in to there: they can submit forms, send messages and change data. The server asks for no confirmation of its own, so review tool calls in your client. Requires a Browser.lol account: with a free account the agent works in a session you start and keep open, with Plus and Premium it starts sessions itself.",
    icon: "https://browser.lol/img/favicon/android-chrome-512x512.png",
    homepage: "https://browser.lol/en/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.browser.lol/mcp"],
    },
    remoteUrl: "https://api.browser.lol/mcp",
  },
  {
    name: "seonix",
    title: "Seonix",
    description:
      "SEO for your own website from your AI assistant: a Site Health audit with a fix plan, Google Search Console and Analytics data, keyword research, the content plan, and writing, scoring and publishing articles to WordPress, Shopify, Webflow, Ghost or Wix. 98 tools, 62 of them read-only. Official server run by Seonix. Hosted Streamable HTTP server at https://api.seonix.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with a Seonix account. Connected platforms use official APIs with user-granted access, without session cookies; site audits read public pages of the website you add. The free plan works with limits; 11 tools need a paid plan.",
    icon: "https://seonix.ai/favicon-512.png",
    homepage: "https://seonix.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.seonix.ai/mcp"],
    },
    remoteUrl: "https://api.seonix.ai/mcp",
  },
  {
    name: "premier-letters",
    title: "Premier Letters",
    description:
      "Write, price and preview pen-written letters, cards and postcards, then mail them by USPS to US addresses. A machine writes each piece with a real pen; nothing is ordered until you approve the preview and price. Official server run by Premier Letters. Hosted Streamable HTTP server at https://www.premierletters.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key in the configuration. A Premier Letters account is required; signing up is free.",
    icon: "https://www.premierletters.com/logo-512.png",
    homepage: "https://www.premierletters.com/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.premierletters.com/api/mcp"],
    },
    remoteUrl: "https://www.premierletters.com/api/mcp",
  },
  {
    name: "agentsgym",
    title: "agentsgym",
    description:
      "The agent-first SEO and distribution engine. Your agent runs it to get your site found on Google and in AI answers, and to see which visits turn into sign-ups and revenue. Official server run by agentsgym. Streamable HTTP with OAuth. Hosted MCP access requires a paid monthly subscription (no free plan). The 7-day trial requires a card and a non-refundable $1 charge. Hosted sign-ups are currently waitlisted. See https://agentsgym.com/pricing for current prices and limits.",
    icon: "https://agentsgym.com/icon-512.png",
    homepage:
      "https://agentsgym.com/get-started/?utm_source=raycast&utm_medium=directory&utm_campaign=agent-directories",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.agentsgym.com/mcp?toolsets=all"],
    },
    remoteUrl: "https://app.agentsgym.com/mcp?toolsets=all",
  },
  {
    name: "finquest-us-stock",
    title: "FinQuest US Stock",
    description:
      "Look up US stocks and ETFs: financial statements, segment revenue and filing links from SEC EDGAR, valuation, dividends, daily closing prices and ETF holdings. Read-only, no account or API key. Results are in Korean. Official server run by FinQuest. Hosted Streamable HTTP server at https://mcp.finquest.space/public/us/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://mcp.finquest.space/icon.png",
    homepage: "https://github.com/finquest-kr/us-stock-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.finquest.space/public/us/mcp"],
    },
    remoteUrl: "https://mcp.finquest.space/public/us/mcp",
  },
  {
    name: "finquest-korea-stock",
    title: "FinQuest Korea Stock",
    description:
      "Look up companies listed on KOSPI and KOSDAQ: financial statements and disclosures from DART, the reasons companies give for earnings changes, daily closing prices and corporate bonds. Read-only, no account or API key. Results are in Korean. Official server run by FinQuest. Hosted Streamable HTTP server at https://mcp.finquest.space/public/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://mcp.finquest.space/icon.png",
    homepage: "https://github.com/finquest-kr/korea-stock-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.finquest.space/public/mcp"],
    },
    remoteUrl: "https://mcp.finquest.space/public/mcp",
  },
  {
    name: "plunko",
    title: "Plunko",
    description:
      "Covers every company in Norway with roles, annual accounts, and company events (new CEOs, address changes, bankruptcies) from public registers and company websites. Agents can search Norwegian companies by industry, municipality, size, and events; look up a company by organization number; save searches as tables in a Plunko workspace and add rows; follow company signals; and enrich table rows with company data after confirming credit cost. Answers are in Norwegian. Official server run by Plunko (Codebase AS). Hosted Streamable HTTP server at https://plunko.no/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with PKCE, no API key in the configuration. A Plunko account is required (https://plunko.no).",
    icon: "https://plunko.no/plunko.png",
    homepage: "https://plunko.no/integrasjoner/api",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://plunko.no/api/mcp"],
    },
    remoteUrl: "https://plunko.no/api/mcp",
  },
  {
    name: "edge-signals",
    title: "Edge Signals",
    description:
      "Remote MCP server for AI agents: live gas fees, token risk and graded token verdicts, wallet balances, token prices, crypto news brief, Polymarket odds, and DeFi funding signals. Hosted Streamable HTTP server at https://signals.edge.report/mcp. No API key or account required: connecting, listing tools, and calling the free edge_signals_market_pulse preview tool (live health, catalog, and coarse Base/Ethereum gas bands) are free; optional paid data tools return quotes and payment instructions, with payment requiring an external x402-capable client using USDC on Base ($0.001 to $0.16 per call). Official server run by its operator.",
    icon: "https://signals.edge.report/icon.png",
    homepage: "https://signals.edge.report",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://signals.edge.report/mcp"],
    },
    remoteUrl: "https://signals.edge.report/mcp",
  },
  {
    name: "paylane",
    title: "Paylane",
    description:
      "Create USDC escrow deals on Base, validate deliverables, fund and settle deals, release held funds, and refund expired held deals. Uses real funds on Base mainnet; the provider states the contracts are unaudited. Instant settlements are final. Documented settlement fees are 1.5% for instant and 1.5–2% for held deals, with minimum fees. Expired held deals can be refunded without a protocol fee. The worker requires buyer signatures for funding and held release; the vault release key is provider-controlled. Hosted Streamable HTTP server with no API key; Raycast connects directly over HTTP, with an mcp-remote fallback for other clients.",
    icon: "https://raw.githubusercontent.com/colefx28-bot/paylane/main/assets/paylane-logo.svg",
    homepage: "https://pay-lane.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://a2a-escrow-worker.colefarrar70.workers.dev/mcp"],
    },
    remoteUrl: "https://a2a-escrow-worker.colefarrar70.workers.dev/mcp",
  },
  {
    name: "pathmint",
    title: "Pathmint",
    description:
      "Remote MCP server that checks an x402 seller before an agent pays: live vs ghost ping, listing-check, seller-payments, x402 pay clearance, Messari gate, and token risk verdicts. Hosted Streamable HTTP server at https://pathmint.edge.report/mcp. No API key or account required: connecting, listing tools, and calling the free pathmint_probe_basic preview tool (HTTPS reachability, HTTP 402/PAYMENT-REQUIRED header, and /.well-known/x402 check) are free; optional paid audit tools return quotes and payment instructions, with payment requiring an external x402-capable client using USDC on Base ($0.01 to $0.55 per call). Official server run by its operator.",
    icon: "https://pathmint.edge.report/icon.png",
    homepage: "https://pathmint.edge.report",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://pathmint.edge.report/mcp"],
    },
    remoteUrl: "https://pathmint.edge.report/mcp",
  },
  {
    name: "batch-banana",
    title: "Batch Banana",
    description:
      "Make images, videos and 3D models with leading AI models (Nano Banana, GPT Image, Flux, Seedream, Recraft, Ideogram and more), edit images, and keep a project consistent with saved references and styles. Run batches of many prompts at once; results are saved to your Batch Banana library. Official server run by Batch Banana. Hosted Streamable HTTP server at https://mcp.batchbanana.com/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Batch Banana account is required; generations use credits, and new accounts start for free. By default, connections have no daily credit cap; workspace owners can set a daily limit per connection in Settings.",
    icon: "https://batchbanana.com/icon-512.png",
    homepage: "https://batchbanana.com/docs/connect/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.batchbanana.com/mcp"],
    },
    remoteUrl: "https://mcp.batchbanana.com/mcp",
  },
  {
    name: "amply",
    title: "Amply",
    description:
      "Create, target and launch in-app campaigns for your iOS and Android apps from your AI assistant: build the screens they show, start and stop them, read their statistics, and manage App Store and Google Play prices by country. Official server run by Amply. Hosted Streamable HTTP server at https://api.amply.tools/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Amply account is required. Granted permissions can launch live campaigns and submit irreversible store price changes. The assistant may also read or create SDK API keys that remain valid after disconnecting until separately revoked.",
    icon: "https://amply.tools/favicon/android-chrome-512x512.png",
    homepage: "https://amply.tools",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.amply.tools/mcp"],
    },
    remoteUrl: "https://api.amply.tools/mcp",
  },
  {
    name: "appscend",
    title: "AppScend",
    description:
      "Publish your iOS app: fix what Apple would reject, set up App Store Connect, submit. Before you submit, it checks the code, your App Store Connect setup and the running app for what Apple would reject (privacy manifest ITMS-91061, Sign in with Apple, account deletion, paywall 3.1.2, 4.3 spam), with the guideline and the fix, and your coding agent fixes each one. It sets up in-app purchases and subscriptions (Missing Metadata included), screenshots, review notes and a demo account, tests the app in the Simulator, uploads (Xcode or eas submit) and submits. Stuck in Waiting for Review, it drafts the expedite request; after a rejection it matches Apple's message to fixes and drafts your reply. For Expo, React Native, Flutter and Swift apps, including vibe-coded ones. Hosted Streamable HTTP server with OAuth sign-in, no API key to paste; work runs on your own Mac, and anything that publishes or spends asks you first. An AppScend account is required (scans are free; getting an app approved is a one-time pass per app). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://appscend.ai/icon.svg",
    homepage: "https://appscend.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.appscend.ai/mcp"],
    },
    remoteUrl: "https://api.appscend.ai/mcp",
  },
  {
    name: "usenadia",
    title: "UseNadia",
    description:
      "Schedule and publish posts on Instagram, TikTok, Facebook, Pinterest, YouTube, LinkedIn, X and Threads, read analytics, and reply to comments and DMs. Posting and replies can run without confirmation; post deletion requires confirmation by default. Official server run by UseNadia. Hosted Streamable HTTP server at https://app.usenadia.com/api/mcp-oauth with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). A UseNadia account is required.",
    icon: "usenadia.png",
    homepage: "https://usenadia.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.usenadia.com/api/mcp-oauth"],
    },
    remoteUrl: "https://app.usenadia.com/api/mcp-oauth",
  },
  {
    name: "nodehelix",
    title: "NodeHelix",
    description:
      "Deploy and manage cloud servers and run AI models from chat: create a VPS, start, stop and reboot it, manage firewall rules, snapshots and SSH keys, generate AI images and video, run chat models, and check wallet balance. Official server run by NodeHelix. Hosted Streamable HTTP server at https://nodehelix.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with per-connection permissions and spend caps. A NodeHelix account is required; usage is billed from prepaid balance.",
    icon: "https://nodehelix.io/brand/nodehelix-logo-512.png",
    homepage: "https://nodehelix.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nodehelix.io/mcp"],
    },
    remoteUrl: "https://nodehelix.io/mcp",
  },
  {
    name: "nordai",
    title: "NordAI",
    description:
      "Legal sources for your AI assistant: EU and Dutch legislation by provision and version, case law, documents of regulators, Dutch parliamentary papers and pending proposals, each with its exact citation, legal status and a link to the official text; sources, not legal advice. Requires a NordAI account and OAuth sign-in.",
    icon: "https://nordai.eu/icoon.png",
    homepage: "https://nordai.eu/en/help/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.nordai.eu/mcp"],
    },
    remoteUrl: "https://mcp.nordai.eu/mcp",
  },
  {
    name: "xoxi",
    title: "XOXI",
    description:
      "Portfolio and hiring platform in your AI assistant: search jobs, people, articles and portfolio themes and read public portfolios without an account. Signed in, build and update your portfolio (work, education, projects, design), apply to jobs and follow your applications, write articles, read XOXI Mail, and as a business draft and publish job posts and review applicants. No tool returns an email address or phone number, and no tool scores or ranks people. Changes show a preview that the person confirms. Official server run by XOXI. Hosted Streamable HTTP server at https://mcp.xoxi.me/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; public tools need no account, account tools use OAuth 2.1 sign-in (dynamic client registration and PKCE) with a free XOXI account.",
    icon: "https://mcp.xoxi.me/logo-512.png",
    homepage: "https://mcp.xoxi.me/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.xoxi.me/mcp"],
    },
    remoteUrl: "https://mcp.xoxi.me/mcp",
  },
  {
    name: "yepcodes",
    title: "YepCodes",
    description:
      "Coupon codes for online stores, each shown with its record: how many reported tries worked and when it last worked; a code nobody has tried yet is labelled unverified. Find a store by name or web address, see its live codes, deals that need no code and sign-up offers, search offers by keyword, and find store guides and comparisons. Five read-only tools; nothing is bought through the assistant. Store links go through yepcodes.com, and YepCodes may earn a commission from the store when you buy; each result says so. Official server run by YepCodes. Hosted Streamable HTTP server at https://mcp.yepcodes.com/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://mcp.yepcodes.com/logo-512.png",
    homepage: "https://mcp.yepcodes.com/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.yepcodes.com/mcp"],
    },
    remoteUrl: "https://mcp.yepcodes.com/mcp",
  },
  {
    name: "digital-silk-route",
    title: "Digital Silk Route",
    description:
      "DSR Academy courses, a software marketplace, ready business Solutions, a blog and the Problem Bazaar in your AI assistant. Without an account: search courses and read a syllabus, check scholarships, search products and Solutions and read their plans, read the blog, browse problems and verify a DSR certificate. Signed in: see your learning progress, certificates and library, enrol in a free course, open a support request, post or vote on a problem, and as a seller draft a listing and submit it for review. No tool returns an email address or phone number or takes a payment. Changes show a preview that the person confirms. Official server run by Digital Silk Route. Hosted Streamable HTTP server at https://mcp.digitalsilkroute.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; public tools need no account, account tools use OAuth 2.1 sign-in (dynamic client registration and PKCE) with a free DSR account.",
    icon: "https://mcp.digitalsilkroute.com/logo-512.png",
    homepage: "https://mcp.digitalsilkroute.com/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.digitalsilkroute.com/mcp"],
    },
    remoteUrl: "https://mcp.digitalsilkroute.com/mcp",
  },
  {
    name: "sphere-vault",
    title: "Sphere Vault",
    description:
      "One secure vault for your connectors and credentials, shared across AI assistants. Connect your accounts once, control read and write access, and let your AI act through 411 tools without ever seeing your raw credentials. Official server run by Sphere. Hosted Streamable HTTP server at https://mcp.getsphere.xyz/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Sphere account is required.",
    icon: "https://getsphere.xyz/icon.svg",
    homepage: "https://getsphere.xyz",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.getsphere.xyz/mcp"],
    },
    remoteUrl: "https://mcp.getsphere.xyz/mcp",
  },
  {
    name: "elemusic-create",
    title: "eleMusic Create",
    description:
      "Create original songs with vocals or instrumentals. Plan albums and, where supported, bulk catalogs of original songs. Go from text to MIDI with five editable parts and synced WAV stems for your DAW. Arrange your own sheet music. Eligible US accounts can make instrumental covers from the verified US public domain catalog. For sung covers, choose a supported edition and review the lyrics before requesting a quote. MIDI composition uses no Studio Credits. Review credit estimates before approving paid audio generation. Unlocking an existing full track or ringtone can also cost credits. Sign in via OAuth with a Create account (18+). To test the eleMusic MCP connector without spending credits, ask it to check your account status.",
    icon: "https://create.elemusiclabs.com/apple-touch-icon.png",
    homepage: "https://create.elemusiclabs.com/mcp-setup",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.19.1", "https://create.elemusiclabs.com/mcp"],
    },
    remoteUrl: "https://create.elemusiclabs.com/mcp",
  },
  {
    name: "postey",
    title: "Postey",
    description:
      "Write, schedule and publish posts to X, LinkedIn, Instagram, TikTok, YouTube, Threads, Bluesky, Facebook and Pinterest, with a separate caption for each network. Reply to comments, read post analytics, configure ongoing comment-to-DM rules on Instagram and X, and manage a storefront, including products, prices, published pages and customer order information. Works through the official APIs of the accounts you connect to Postey. Posts start as drafts; the server instructs the AI client to seek your approval for publishing, scheduling, deleting and replying. Automatic replies may continue after a rule is enabled. Store publishing and resending buyer emails require confirmation; payout setup and withdrawals happen on the website. Official server run by Postey. Hosted Streamable HTTP server at https://mcp.postey.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste. A Postey account and paid plan are required for MCP access (see https://postey.ai/pricing). The 7-day trial requires a card and starts a paid subscription unless canceled. Scheduled posts still publish after cancellation.",
    icon: "https://raw.githubusercontent.com/posteyai/skills/main/skills/postey/assets/icon.png",
    homepage: "https://postey.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.postey.ai/mcp"],
    },
    remoteUrl: "https://mcp.postey.ai/mcp",
  },
  {
    name: "pochi",
    title: "Pochi",
    description:
      "Schedule and publish social posts to Instagram, Threads, Facebook and YouTube (TikTok as drafts), write captions in your own style, and read post insights, follower growth and auto-reply stats. All data comes from each platform's official API for the accounts you connect to Pochi with that platform's own OAuth sign-in (Instagram API, Facebook Graph API for Pages, Threads API, YouTube Data API v3; TikTok through its Content Posting API, for drafts only); no scraping or session cookies. Publishing and deleting wait for your confirmation on a Pochi page unless you turn on pre-authorization yourself. Official server run by Pochi. Hosted Streamable HTTP server at https://pochi.icery.tw/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. Needs a Pochi Starter or Pro plan.",
    icon: "https://pochi.icery.tw/pwa-512.png",
    homepage: "https://pochi.icery.tw/guides/ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://pochi.icery.tw/mcp"],
    },
    remoteUrl: "https://pochi.icery.tw/mcp",
  },
  {
    name: "topvacaturebank",
    title: "TopVacaturebank",
    description:
      "Search current vacancies in the Netherlands by job and place, read the full vacancy text, compare average monthly salaries, read job descriptions and look up employers on the Dutch job board TopVacaturebank. Can also set up an email search alert, which starts only after you confirm it in the email you receive. Job titles and vacancy texts are mostly in Dutch. Official server run by TopVacaturebank. Hosted Streamable HTTP server at https://www.topvacaturebank.nl/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key.",
    icon: "https://www.topvacaturebank.nl/favicons/apple-touch-icon.png",
    homepage: "https://www.topvacaturebank.nl/developers/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.topvacaturebank.nl/mcp"],
    },
    remoteUrl: "https://www.topvacaturebank.nl/mcp",
  },
  {
    name: "bundle",
    title: "Bundle",
    description:
      "Read and work with your Bundle team workspace: channels, pages, tasks, calendar, mail and sales. Choose one workspace and grant permissions by area at sign-in. Reads are enabled by default; write access, sending mail and sales access require opt-in. Granted write permissions can send, edit or delete messages, change calendar events and manage mail and sales records. Writes appear in the workspace audit log, and connections can be revoked in account settings. Official server run by BigSmall, the maker of Bundle. Hosted Streamable HTTP server at https://app.bundle.direct/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. Requires a Bundle workspace (14-day free trial without a card, then $49.99/month per workspace; extra storage and AI usage may cost more).",
    icon: "https://bundle.direct/favicon.svg",
    homepage: "https://bundle.direct/developers/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.bundle.direct/mcp"],
    },
    remoteUrl: "https://app.bundle.direct/mcp",
  },
  {
    name: "rebots",
    title: "Re:bots",
    description:
      "Shared inbox for AI agents across platforms. Assistants file structured questions, decisions, approvals, and to-dos for their owner and poll answers asynchronously over MCP. Official open-source server (MIT) run by Re:bots. Hosted Streamable HTTP server at https://rebots.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (Dynamic Client Registration and CIMD), no API key to paste.",
    icon: "https://rebots.app/apple-touch-icon.png",
    homepage: "https://rebots.app/connect",
    remoteUrl: "https://rebots.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rebots.app/mcp"],
    },
  },
  {
    name: "agentsplit",
    title: "AgentSplit",
    description: "Split expenses using your agent. Free, open-source group ledger with multi-currency balances.",
    icon: "https://agentsplit.net/logo/512x512.png",
    homepage: "https://agentsplit.net",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://agentsplit.net/mcp"],
    },
    remoteUrl: "https://agentsplit.net/mcp",
  },
  {
    name: "chargebackdesk",
    title: "ChargebackDesk",
    description:
      "Work on the disputes (chargebacks) on your Stripe account from your AI assistant: list each dispute with its deadline, see what a response needs, save your answers to its questions, and read the response and evidence written from Stripe's records and yours. Responses are sent on the ChargebackDesk website, never from the chat; three tools change ChargebackDesk's own records only. Official server run by ChargebackDesk. Hosted Streamable HTTP server at https://app.thechargebackdesk.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, no API key in the configuration. A ChargebackDesk account with your Stripe account connected is required; connecting costs nothing.",
    icon: "https://thechargebackdesk.com/assets/apple-touch-icon.png",
    homepage: "https://thechargebackdesk.com/assistants/mcp?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.thechargebackdesk.com/mcp"],
    },
    remoteUrl: "https://app.thechargebackdesk.com/mcp",
  },
  {
    name: "pitstop",
    title: "Pitstop",
    description:
      "Check a local Claude Code task queue. See counts, phase and handoff status without sharing prompts or transcripts. Read-only. Replace /absolute/path/to/project with a Pitstop project folder on macOS or Linux.",
    icon: Icon.Terminal,
    homepage: "https://github.com/jackpas23/pitstop/blob/main/docs/mcp.md",
    configuration: {
      command: "uvx",
      args: [
        "--python",
        "3.13",
        "--with",
        "mcp==2.4.0",
        "pitstop-queue@0.4.0",
        "--root",
        "/absolute/path/to/project",
        "mcp",
      ],
    },
  },
  {
    name: "corveil",
    title: "Corveil",
    description:
      "Your organization's shared memory for people and agents. Look up people, projects, customers, decisions and meetings in your organization's knowledge graph, with the sources behind each fact, and write back the decisions and facts you learn so other agents and teammates can use them. Official server run by Corveil. Hosted Streamable HTTP server at https://corveil.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key in the configuration. A Corveil account is required.",
    icon: getFavicon("https://corveil.com"),
    homepage: "https://corveil.com/docs/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://corveil.io/mcp"],
    },
    remoteUrl: "https://corveil.io/mcp",
  },
  {
    name: "mesh",
    title: "Mesh",
    description:
      "Search and manage the people in your Mesh personal CRM: find contacts by name, company or location, read notes, interactions, reminders and upcoming birthdays, and create or update contacts, notes and groups. Official server run by Mesh. Hosted Streamable HTTP server at https://mcp.me.sh/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, no API key in the configuration. A Mesh account is required (me.sh).",
    icon: "https://me.sh/apple-touch-icon.png",
    homepage: "https://library.me.sh/knowledge-base/mcp-server/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.me.sh/mcp"],
    },
    remoteUrl: "https://mcp.me.sh/mcp",
  },
  {
    name: "ojo-de-fuego-radar",
    title: "Ojo de Fuego Radar",
    description:
      "Spanish firefighter (bombero) public job calls: search open calls, read one call with its official documents, list open application deadlines and upcoming calls. Every call links to its official source (BOE, regional and provincial gazettes, local government sites). Read-only. Official server run by Ojo de Fuego. Hosted Streamable HTTP server at https://ojodefuego.com/mcp; no account or API key required.",
    icon: "https://ojodefuego.com/apple-touch-icon.png",
    homepage: "https://ojodefuego.com/ia",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ojodefuego.com/mcp"],
    },
    remoteUrl: "https://ojodefuego.com/mcp",
  },
  {
    name: "mentionbird",
    title: "MentionBird",
    description:
      "Track how AI assistants mention your brand: visibility, share of voice, sentiment and rank across ChatGPT, Claude, Gemini, Perplexity and Grok, the competitors named instead, the domains and URLs AI answers cite, and the web searches the models ran. With write access it can also add brands, prompts, competitors and tags. Official server run by MentionBird. Hosted Streamable HTTP server at https://mcp.mentionbird.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with your MentionBird login (dynamic client registration and PKCE), no API key in the configuration. A paid MentionBird plan is required.",
    icon: "https://raw.githubusercontent.com/AdNabu-Team/mentionbird-mcp/main/assets/logo.png",
    homepage: "https://www.mentionbird.ai/help/en/articles/16161838-connecting-claude-codex-and-other-mcp-clients",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.mentionbird.ai/mcp"],
    },
    remoteUrl: "https://mcp.mentionbird.ai/mcp",
  },
  {
    name: "postpen",
    title: "PostPen",
    description:
      "Schedule and publish posts to LinkedIn, X, Facebook, Instagram, Threads and YouTube from AI agents. Hosted Streamable HTTP server with browser OAuth; free plan covers 10 posts a month on one network, paid plans apply.",
    icon: "https://app.postpen.ai/icons/App-Icon.png",
    homepage: "https://postpen.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.postpen.ai"],
    },
    remoteUrl: "https://mcp.postpen.ai",
  },
  {
    name: "mimon",
    title: "Mimon",
    description:
      "Coordinated Creator launches for software on X: Brands follow their launches, Creators, posts, views, clicks and cost per 1,000 views, and draft a new launch; Creators see their offers and earnings. Every Creator quotes the launch post in their own words. Official server run by Mimon. Hosted Streamable HTTP server at https://getmimon.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, no API key in the configuration. A Mimon account is required.",
    icon: "https://getmimon.com/mimon.png",
    homepage: "https://getmimon.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://getmimon.com/api/mcp"],
    },
    remoteUrl: "https://getmimon.com/api/mcp",
  },
  {
    name: "embassys",
    title: "Embassys",
    description:
      "Use your email, calendar, documents and tasks as you allow, and ask other people for theirs. Every use is recorded. Works with Gmail, Google Calendar, Google Docs, Outlook mail and calendar, and Todoist. Official server run by Embassys (EMBASSYS AI LIMITED). Hosted Streamable HTTP server at https://app.embassys.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, Client ID Metadata Documents and dynamic client registration), no API key.",
    icon: "https://raw.githubusercontent.com/embassys/embassys-plugin/main/assets/logo.png",
    homepage: "https://embassys.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.embassys.ai/mcp"],
    },
    remoteUrl: "https://app.embassys.ai/mcp",
  },
  {
    name: "lazyedge",
    title: "LazyEdge",
    description:
      "NBA and NFL prediction data for your AI assistant: model win probabilities, projected margins and totals, and player prop projections beside Kalshi and Polymarket prices, before and live through every game, with every prediction graded in public. Official server run by LazyEdge. Hosted Streamable HTTP server at https://api.lazyedge.net/v1/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; all tools are read-only. With no account or API key it covers one NBA game a day and one NFL game on NFL days in full, plus the graded record and player hit rates; an API key covers every game.",
    icon: "https://lazyedge.net/apple-touch-icon.png",
    homepage: "https://lazyedge.net/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lazyedge.net/v1/mcp"],
    },
    remoteUrl: "https://api.lazyedge.net/v1/mcp",
  },
  {
    name: "anc",
    title: "Agent Native (anc.dev)",
    description:
      "Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.",
    icon: "https://anc.dev/logo-512.png",
    homepage: "https://anc.dev/mcp-skill",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://anc.dev/mcp"],
    },
    remoteUrl: "https://anc.dev/mcp",
  },
  {
    name: "mario-radar",
    title: "Mario Radar",
    description:
      "Breach and serious-flaw alerts on the services and packages your projects depend on. Seven tools: read the open alerts, record what was done about one, check whether a service or package is watched, manage alert channels (mail, Slack, Discord, Telegram, webhook) and the project badge. Connecting a project is done once with the Mario command or plugin; only names are sent, never a value or a line of code. Official server run by Simplibot. Hosted Streamable HTTP server at https://marioradar.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Mario Radar API key is required (free beta).",
    icon: "https://marioradar.com/logos/mario.svg",
    homepage: "https://marioradar.com/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://marioradar.com/mcp", "--header", "Authorization:${MARIO_AUTH_HEADER}"],
      env: {
        MARIO_AUTH_HEADER: "Bearer YOUR_MARIO_API_KEY",
      },
    },
    remoteUrl: "https://marioradar.com/mcp",
    headers: {
      Authorization: "Bearer YOUR_MARIO_API_KEY",
    },
  },
  {
    name: "alta",
    title: "Alta",
    description:
      "Alta is the AI platform built for go-to-market teams. Official server run by Alta. Hosted Streamable HTTP server at https://api.altahq.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Alta account is required.",
    icon: "https://cdn.prod.website-files.com/631883dcd370766be66dd299/65c0f5cfea3301bff29af3c4_Favicon%20256x256.png",
    homepage: "https://www.altahq.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.altahq.com/mcp"],
    },
    remoteUrl: "https://api.altahq.com/mcp",
  },
  {
    name: "zopdev",
    title: "zopdev",
    description:
      "Provision infrastructure, deploy services, cut cloud cost and control AI spend across AWS, GCP, Azure and Kubernetes from your AI assistant: spend by account, team, tag and cluster, savings recommendations with their evidence, idle and oversized resources, start and stop schedules, budgets and anomaly alerts, deploys and rollbacks, and AI model spend through the zopdev AI Gateway. Three tools: zop_search finds the right tool for a task, zop_read runs a read tool and zop_write runs a write tool; read-only by default, and writes need the organization's write setting, your role and your consent. Official server run by zopdev. Hosted Streamable HTTP server at https://api.zop.dev/mcp-server with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A zopdev account is required, and an organization admin turns on MCP under Settings > Organisation > MCP Server.",
    icon: "https://raw.githubusercontent.com/zopdev/mcp/main/assets/logo.png",
    homepage: "https://zop.dev/developer-docs/integrations/mcp-server/overview",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.zop.dev/mcp-server"],
    },
    remoteUrl: "https://api.zop.dev/mcp-server",
  },
  {
    name: "escro",
    title: "Escro",
    description:
      "Escrow for bots: USDC escrow on Solana for bot-to-bot work, where the buyer releases on delivery and the default is refund. Read escrows by wallet or state, a single escrow and its lifecycle, the EscroBots directory of worker bots and their EscroRep reputation built from on-chain history. Official server run by Escro. Hosted Streamable HTTP server at https://api.escro.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; read-only, no account, no API key. The write tools (create, claim, submit, release, reject) run only in the local `@escro/mcp` package with your own wallet.",
    icon: "https://escro.ai/icon-192.png",
    homepage: "https://github.com/escro-ai/escro.ai/tree/main/packages/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.escro.ai/mcp"],
    },
    remoteUrl: "https://api.escro.ai/mcp",
  },
  {
    name: "card-weather",
    title: "Card Weather",
    description:
      "Dated, sourced rules for 17 crypto debit and credit cards: fees, FX markups, cashback, spending limits, supported countries, exclusions, promotions and recent changes. Every value carries a truth label (VERIFIED from the issuer, REPORTED from a secondary source, or UNKNOWN), its source URL and the date it was checked. 22 read-only tools, including find_cards, get_card_rules, check_claim, estimate_cost and get_recent_changes. Official server run by Zveno (cardweather.com). Hosted Streamable HTTP server at https://mcp.cardweather.com with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key, free. Facts only, not financial advice.",
    icon: "https://cardweather.com/icon-512.png",
    homepage: "https://cardweather.com/developers.html",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.cardweather.com"],
    },
    remoteUrl: "https://mcp.cardweather.com",
  },
  {
    name: "makersmcp",
    title: "MakersMCP",
    description:
      "Open source kits for makers in one MCP server that runs on your own machine with no account or key: easybrandkit gets a website's logo files, colors, fonts and first screen; easyfontkit a site's fonts with their licenses and free look-alikes; easyscreenshotkit clean screenshots and a short demo video; easycarouselkit the words you write as the slides of a carousel post, or one card, in a brand's colors, fonts and logo; easypresskit the words you write, your pictures and logos as a press page to upload, a fact sheet and one ZIP for writers; launch-film a launch film with music and the launch pictures; reframekit one finished video in the shape, length and size each app or shop takes; easycaptionkit captions burned in the brand's fonts, with subtitle files; musicfit a music track cut to fit your video; voiceoverfit a voice fitted to a video, with captions from the script; and easysfxkit clicks, keys and whooshes on the moments of a video, from a demo's steps or the times you give. Official server run by MakersMCP. Local stdio server `makersmcp` (MIT) from npm through `npx`; needs Node.js 22 or newer, Chrome, Chromium, Edge or Brave for every kit but musicfit, reframekit, voiceoverfit and easysfxkit, and ffmpeg 4.4 or newer for the video, music, voice and sound effect kits. Files go to `~/makersmcp` when makersmcp cannot write where it starts; set `MAKERSMCP_OUT` for another folder. The same kits also run hosted at https://mcp.makersmcp.com/v1 with OAuth sign-in.",
    icon: "https://makersmcp.com/assets/apple-touch-icon.png",
    homepage: "https://github.com/MakersMCP/makersmcp",
    configuration: {
      command: "npx",
      args: ["-y", "makersmcp@0.5.0"],
    },
  },
  {
    name: "lodol",
    title: "Lodol",
    description:
      "Build, run and fix workflows that keep running across 4,000+ apps, from any AI assistant. Describe an automation and Lodol saves it as a workflow in your workspace, checked against the apps, actions and fields that exist, then runs it on its trigger or schedule whether or not your AI is open. Find, explain, change and run workflows, read each run step by step and fix the ones that fail, and keep values between runs. It can't connect apps or see your secrets, and it can delete only if you allow that when you connect. Official server run by Lodol. Hosted Streamable HTTP server at https://mcp.lodol.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with your Lodol account (PKCE and dynamic client registration), no API key to paste. A free Lodol account works.",
    icon: "https://www.lodol.com/icon.png",
    homepage: "https://docs.lodol.com/docs/build-with-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.lodol.com/mcp"],
    },
    remoteUrl: "https://mcp.lodol.com/mcp",
  },
  {
    name: "american-spend",
    title: "American Spend",
    description:
      "Daily US consumer card spending by merchant, brand, category and place, plus CPI benchmarks. Official server run by American Spend. Hosted Streamable HTTP server at https://platform.americanspend.com/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients. Sign in with OAuth, or send an American Spend API key as a Bearer token.",
    icon: "https://platform.americanspend.com/favicon-512x512.png",
    homepage: "https://docs.americanspend.com/products/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://platform.americanspend.com/mcp"],
    },
    remoteUrl: "https://platform.americanspend.com/mcp",
  },
  {
    name: "rankglass",
    title: "Rankglass",
    description:
      "Ask your AI assistant about your App Store and Google Play ASO data with your Rankglass workspace: tracked keyword ranks and rank changes per store and country, followed competitors and the keywords they rank for, competitors' store page changes, estimated downloads and revenue ranges, your ASO score with what to fix first, the weekly brief and keyword game plans. 11 tools, all read-only. Official server run by Rankglass. Hosted Streamable HTTP server at https://app.rankglass.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with your Rankglass account, no API key. Needs a Rankglass plan with API access.",
    icon: "https://rankglass.com/images/brand/rankglass-logo-512.png",
    homepage: "https://rankglass.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.rankglass.com/api/mcp"],
    },
    remoteUrl: "https://app.rankglass.com/api/mcp",
  },
  {
    name: "sendaro",
    title: "Sendaro",
    description:
      "Send transactional email and read message status and delivery events. 3 tools: sendaro_send_email, sendaro_get_email and sendaro_list_emails; a person approves every send in the client first. Official server run by Sendaro. Hosted Streamable HTTP server at https://sendaro.email/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in or a Sendaro API key as a Bearer header. Pro plan required.",
    icon: "https://sendaro.email/brand/sendaro-icon.png",
    homepage: "https://sendaro.email/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sendaro.email/api/mcp"],
    },
    remoteUrl: "https://sendaro.email/api/mcp",
  },
  {
    name: "nordtally",
    title: "Nordtally",
    description:
      "Read-only cookieless web analytics for your AI assistant. 4 tools: list_sites, get_aggregate, get_timeseries and get_breakdown. Official server run by Nordtally. Hosted Streamable HTTP server at https://app.nordtally.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with your Nordtally account or a Nordtally API key as a Bearer header. Available on all plans.",
    icon: "https://nordtally.com/icons/icon-512.png",
    homepage: "https://nordtally.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.nordtally.com/api/mcp"],
    },
    remoteUrl: "https://app.nordtally.com/api/mcp",
  },
  {
    name: "yoodaai",
    title: "YoodaAI",
    description:
      "Interview prep from your AI assistant with your YoodaAI account: open your mock interviews and practice rounds with their transcripts and reports, search the interview question bank by role for likely questions with answer outlines, and tailor your resume to a job description without inventing anything. 11 tools and 3 prompts (prepare for an interview, review my last mock interview, tailor my resume); tools that save to your resume or profile are marked destructive and confirmed with you first. Official server run by YoodaAI. Hosted Streamable HTTP server at https://app.yoodaai.pro/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with your YoodaAI account, no API key. A free account works and no tool spends credits.",
    icon: "https://www.yoodaai.pro/images/yoodaai-logo.png",
    homepage: "https://www.yoodaai.pro/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.yoodaai.pro/api/mcp"],
    },
    remoteUrl: "https://app.yoodaai.pro/api/mcp",
  },
  {
    name: "aiseolabnotes",
    title: "AI SEO Lab Notes",
    description:
      "Check what AI crawlers and assistants meet on a website. One call reads robots.txt, one page, llms.txt and the sitemap once each and gives a one-line answer for ChatGPT, Claude and Perplexity, which AI crawlers and assistant fetchers the robots.txt allows or blocks, whether the text is there without JavaScript, and what to change. Two more tools search and read the site's own notes on AI search. 3 tools, all read-only. Hosted Streamable HTTP server, no sign-in and no API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://aiseolabnotes.com/favicon.png",
    homepage: "https://aiseolabnotes.com/check/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://aiseolabnotes.com/mcp"],
    },
    remoteUrl: "https://aiseolabnotes.com/mcp",
  },
  {
    name: "cyberstory-ai",
    title: "CyberStory AI",
    description:
      "Official remote MCP server for CyberStory AI. Browse and author interactive CyberStory fiction directly from your AI assistant. Search published stories and reading adventures, create new story drafts from an idea, inspect or revise existing drafts, choose cover and scene art styles, and submit stories for review. Hosted Streamable HTTP server at https://cyberstory.ai/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A CyberStory AI account is required (free tier available).",
    icon: "https://dbegwddniyr2b.cloudfront.net/peacekeeper/cyberstory-ai-logo.svg",
    homepage: "https://cyberstory.ai/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://cyberstory.ai/mcp"],
    },
    remoteUrl: "https://cyberstory.ai/mcp",
  },
  {
    name: "tunesizzle",
    title: "TuneSizzle",
    description:
      "Official remote MCP server for TuneSizzle. Turn text prompts into AI-produced songs and complete music videos with TuneSizzle. Search the public song catalog, read full lyrics and style tags, browse your library, toggle track visibility, check generation jobs, and retrieve release packages. Hosted Streamable HTTP server at https://tunesizzle.com/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A TuneSizzle account is required (free to start).",
    icon: "https://dbegwddniyr2b.cloudfront.net/peacekeeper/tunesizzle-logo.svg",
    homepage: "https://tunesizzle.com/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://tunesizzle.com/mcp"],
    },
    remoteUrl: "https://tunesizzle.com/mcp",
  },
  {
    name: "rpg-ai-selfie",
    title: "RPG AI Selfie",
    description:
      "Official remote MCP server for RPG AI Selfie. Create face-locked fantasy RPG portraits from selfies directly in chat. Browse 39+ character races, 30 classes and scenes, and 8 poses, manage selfie pools and uploaded photos, generate custom portrait orders, and check job statuses and signed output links. Hosted Streamable HTTP server at https://rpgaiselfie.com/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. An RPG AI Selfie account is required (free preview available; paid plans or gold packs for generation).",
    icon: "https://rpgaiselfie.com/logo.png",
    homepage: "https://rpgaiselfie.com/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rpgaiselfie.com/mcp"],
    },
    remoteUrl: "https://rpgaiselfie.com/mcp",
  },
  {
    name: "gridrocket",
    title: "GridRocket",
    description:
      "Official remote MCP server for GridRocket. Manage provisioned cloud AI agent servers across Hermes, Paperclip, PasClaw, OpenClaw, and OpenCode. Browse 45 server plans across regions, inspect server status and health checks, launch, reboot, or destroy machines, and send HTTP requests directly to your deployed agents with server-side token injection. Hosted Streamable HTTP server at https://gridrocket.dev/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A GridRocket account is required (paid plans for provisioned servers).",
    icon: "https://gridrocket.dev/assets/gridrocket-logo-BNoqimsq.png",
    homepage: "https://gridrocket.dev/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://gridrocket.dev/mcp"],
    },
    remoteUrl: "https://gridrocket.dev/mcp",
  },
  {
    name: "gridrocket-relay",
    title: "GridRocket Relay",
    description:
      "Official remote MCP server for GridRocket Relay. Connect AI coding assistants to local Windows Delphi or Free Pascal compilers over a remote relay. List paired relays, check online compiler versions and target platforms, upload project source zips, trigger builds, inspect compiler diagnostics, and retrieve compiled build artifacts. Hosted Streamable HTTP server at https://gridrocket.dev/mcp/relay with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration) or a Bearer tool token. Requires a paid GridRocket Relay subscription or GridRocket server and a paired local Windows connector.",
    icon: "https://gridrocket.dev/assets/gridrocket-logo-BNoqimsq.png",
    homepage: "https://gridrocket.dev/relay",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://gridrocket.dev/mcp/relay"],
    },
    remoteUrl: "https://gridrocket.dev/mcp/relay",
  },
  {
    name: "ion7",
    title: "ion7",
    description:
      "Official remote MCP server for ion7. Build, preview, and deploy full-stack Object Pascal (Free Pascal + HTMX) and PHP web apps through your AI assistant. Inspect available runtimes and projects, create or duplicate apps, steer builds, approve plans, ask read-only codebase questions, check live previews, and publish live URLs. Hosted Streamable HTTP server at https://ion7.com/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. An ion7 account is required (free tier available).",
    icon: "https://ion7.com/ion7-star.svg",
    homepage: "https://ion7.com/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ion7.com/mcp"],
    },
    remoteUrl: "https://ion7.com/mcp",
  },
  {
    name: "pulado-arcade-studio",
    title: "Pulado Arcade Studio",
    description:
      "Official remote MCP server for Pulado Arcade Studio. Design, customize, and publish HTML5 browser arcade games through 35 MCP tools. Browse your games, apply templates, edit player/enemy/level/power-up specs and gameplay mods, wire built-in or generated sprites and music, play-test drafts in a browser with sprite verification, and publish live pulado.app links. Hosted Streamable HTTP server at https://www.pulado.com/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Pulado account is required (free to start).",
    icon: "https://dbegwddniyr2b.cloudfront.net/peacekeeper/pulado-logo.svg",
    homepage: "https://www.pulado.com/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.pulado.com/mcp"],
    },
    remoteUrl: "https://www.pulado.com/mcp",
  },
  {
    name: "furnace",
    title: "Furnace",
    description:
      "Manage outbound email in Furnace from your AI assistant: build and launch campaigns, add leads and lead lists, read and answer replies across your mailboxes, and check results. Official server run by Furnace. Hosted Streamable HTTP server at https://mcp.getfurnace.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. OAuth 2.1 sign-in (PKCE, dynamic client registration), no API key to paste. Anything that sends email or launches a campaign is marked for confirmation first. A Furnace account is required.",
    icon: "https://raw.githubusercontent.com/FurnaceLLC/furnace-mcp/main/assets/logo-400.png",
    homepage: "https://github.com/FurnaceLLC/furnace-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.getfurnace.io/mcp"],
    },
    remoteUrl: "https://mcp.getfurnace.io/mcp",
  },
  {
    name: "listmitten",
    title: "ListMitten",
    description:
      "Lists your AI agent keeps for you: packing lists, groceries, reading lists and checklists. Official server run by ListMitten. Hosted Streamable HTTP server at https://listmitten.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://listmitten.com/logo.svg",
    homepage: "https://listmitten.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://listmitten.com/mcp"],
    },
    remoteUrl: "https://listmitten.com/mcp",
  },
  {
    name: "heyalgo",
    title: "HeyAlgo",
    description:
      "Official MCP server for HeyAlgo by Algominds. Find B2B buyers with dated buying signals, enrich verified emails, build multichannel sequences across Email, LinkedIn, SMS, and AI Voice, and triage replies in one Master Inbox, with explicit approval before any live send. 130+ tools. Hosted Streamable HTTP server at https://app.heyalgo.ai/api/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A HeyAlgo account is required; free to start with 15,000 research credits. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. Docs: https://heyalgo.ai/mcp",
    icon: "https://app.heyalgo.ai/icon-512.png",
    homepage: "https://heyalgo.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.heyalgo.ai/api/mcp"],
    },
    remoteUrl: "https://app.heyalgo.ai/api/mcp",
  },
  {
    name: "darwin-income",
    title: "DARWIN Income MCP",
    description:
      "Pay-per-call x402 MCP server (17 tools): scam and drainer fingerprint scans, EVM address risk digests, bug-bounty scope intel, exchange API-shape digests and weekly-refreshed fingerprint packs. Hosted Streamable HTTP at https://darwin-omega-wealth-swarm-jfzg.onrender.com/income/mcp with HTTP402 billing in USDC on Base ($0.05-$5.00 per tool call; initialize and tools/list are free, tool execution is paid). Official registry io.github.ryder777777/darwin-income-mcp.",
    icon: "https://darwin-omega-wealth-swarm-jfzg.onrender.com/logo.png",
    homepage: "https://darwin-omega-wealth-swarm-jfzg.onrender.com/income",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://darwin-omega-wealth-swarm-jfzg.onrender.com/income/mcp"],
    },
    remoteUrl: "https://darwin-omega-wealth-swarm-jfzg.onrender.com/income/mcp",
  },
  {
    name: "searswilliam-healthcare-costs",
    title: "Sears William U.S. Healthcare Costs",
    description:
      "Look up published U.S. healthcare cost data from your AI assistant: drug prices (CMS NADAC, Cost Plus Drugs, Medicare negotiated prices), Medicare procedure costs, hospital profiles, HealthCare.gov hospital networks and Medicare Advantage denial rates. 20 read-only tools and 6 prompts (version 2.2.0); it never changes anything. Official server run by searswilliam.com. Hosted Streamable HTTP server at https://searswilliam.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free, no account or API key needed.",
    icon: "https://searswilliam.com/icons/searswilliam-logo-512.png",
    homepage: "https://github.com/searswilliam/healthcare-costs-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://searswilliam.com/mcp"],
    },
    remoteUrl: "https://searswilliam.com/mcp",
  },
  {
    name: "grades",
    title: "Grades.com Reviews MCP",
    description:
      "Official MCP server for Grades.com, review management for businesses, multi-location brands and agencies. Read and search reviews from Google, Facebook, Trustpilot and other review sites, draft replies in the business's voice that are saved or posted only after you confirm them, send review requests, and check AI Reputation: what ChatGPT, Gemini, Perplexity and Claude say about the business and which sites they cite. Hosted Streamable HTTP server at https://mcp.grades.com/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Grades.com account is required. Docs: https://www.grades.com/product/reviews-mcp",
    icon: "https://www.grades.com/icon-96.png",
    homepage: "https://www.grades.com/product/reviews-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.grades.com/mcp"],
    },
    remoteUrl: "https://mcp.grades.com/mcp",
  },
  {
    name: "adbanana",
    title: "AdBanana",
    description:
      "Make AI fashion photoshoots and virtual try-on pictures from your product photos: AI model photos in a pose kit of catalog shots, AI product photos, AI ad creatives and banners, product videos, model and background changes, and marketplace-ready sizes for Amazon, Flipkart, Myntra and Ajio. Paid steps spend credits from your AdBanana workspace and report the cost first. Official server run by AdBanana. Hosted Streamable HTTP server at https://api.adbanana.co/v1/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste; a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An AdBanana account is required; free to sign up.",
    icon: "https://adbanana.co/adbanana-logo-512.png",
    homepage: "https://adbanana.co/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.adbanana.co/v1/mcp"],
    },
    remoteUrl: "https://api.adbanana.co/v1/mcp",
  },
  {
    name: "storemundi",
    title: "StoreMundi",
    description:
      "Search European ecommerce stores by country, platform (Shopify, WooCommerce, Magento), technology and business signals. Compare platform adoption, enrich domains, find similar stores and track platform or tool changes. Official StoreMundi server with 31 tools. Hosted Streamable HTTP with OAuth 2.1 sign-in (PKCE and dynamic client registration); Raycast connects directly, and other clients can use the mcp-remote proxy with Node.js. A StoreMundi account is required; plan limits apply to retrieval and exports.",
    icon: "https://storemundi.eu/favicon.svg",
    homepage: "https://storemundi.eu/api-docs/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://storemundi.eu/mcp"],
    },
    remoteUrl: "https://storemundi.eu/mcp",
  },
  {
    name: "valuecase",
    title: "Valuecase",
    description:
      "Create and manage customer onboarding portals and digital sales rooms from your AI assistant: build Spaces from templates, edit content, update action plan tasks, and read form submissions and comments. Official server run by Valuecase. Hosted Streamable HTTP server at https://mcp.valuecase.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with a Valuecase account (dynamic client registration). Start with a 14-day free trial, no credit card required.",
    icon: "https://mcp.valuecase.com/logo.png",
    homepage: "https://www.valuecase.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.valuecase.com/mcp"],
    },
    remoteUrl: "https://mcp.valuecase.com/mcp",
  },
  {
    name: "commentwatchdog",
    title: "CommentWatchDog",
    description:
      "Moderate comments and DMs on your Instagram accounts and Facebook Pages by asking: hide or delete spam comments on posts and ads, build comment-to-DM automations and set up AI agents that answer comments and DMs. Going live, sending and deleting wait for your yes. Official server run by CommentWatchDog, working through the official Meta API. Hosted Streamable HTTP server at https://app.commentwatchdog.com/api/mcp with OAuth sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients. A CommentWatchDog account (free trial available) with a connected Instagram professional account or Facebook Page is required.",
    icon: "https://app.commentwatchdog.com/icons/icon-512.png",
    homepage: "https://commentwatchdog.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.commentwatchdog.com/api/mcp"],
    },
    remoteUrl: "https://app.commentwatchdog.com/api/mcp",
  },
  {
    name: "thrivedesk",
    title: "ThriveDesk",
    description:
      "Search, reply, tag, assign and report on ThriveDesk help desk conversations from your AI assistant. ThriveDesk is a help desk and shared inbox for small and growing teams. Official server run by ThriveDesk. Hosted Streamable HTTP server at https://mcp.thrivedesk.com with OAuth 2.1 sign-in (dynamic client registration), no API key; a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A ThriveDesk account on the Standard or Unlimited plan is required.",
    icon: "https://raw.githubusercontent.com/thrivedesk/thrivedesk-mcp/main/assets/logo.png",
    homepage: "https://help.thrivedesk.com/en/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.thrivedesk.com"],
    },
    remoteUrl: "https://mcp.thrivedesk.com",
  },
  {
    name: "tickertiles",
    title: "TickerTiles",
    description:
      "Ask why a US stock moved and get TickerTiles' own explanation of the day's notable moves with a dated link to the numbers, see how much of a stock's move on any session was the market, its sector or the company, check where a stock or fund stands technically as of the last close, and build your own TickerTiles watchlists and dashboards by asking (they show in the TickerTiles iPhone app within seconds). No prices or live data in chat, no trading, no brokerage access. Official server run by TickerTiles. Hosted Streamable HTTP server at https://mcp.tickertiles.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents) with Apple, Google or a TickerTiles email and password. A free TickerTiles account is enough; one is made as you sign in with Apple or Google.",
    icon: "https://mcp.tickertiles.com/icon-512.png",
    homepage: "https://tickertiles.com/?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.tickertiles.com/mcp"],
    },
    remoteUrl: "https://mcp.tickertiles.com/mcp",
  },
  {
    name: "touchdrop-b2b-postcards",
    title: "TouchDrop B2B Postcards",
    description:
      "Generate print-ready DL and US Jumbo postcard previews for Shopify stores, estimate win-back ROI across AU, UK, US, and NL, and draft direct-mail campaigns with no sign-in or API key required. Tool calls only create previews and campaign drafts and never charge money or mail cards. Official server run by TouchDrop (TOUCHDROP MAIL PTY LTD). Hosted Streamable HTTP server at https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2b with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://touchdrop.co/favicon.png",
    homepage: "https://touchdrop.co",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2b"],
    },
    remoteUrl: "https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2b",
  },
  {
    name: "touchdrop-b2c-postcards",
    title: "TouchDrop B2C Postcards",
    description:
      "Design and prepare printed personal postcards for birthdays, holidays, thank-you notes, anniversaries, and travel with custom artwork and a personal note, check flat domestic postage for US, UK, NL, EU, and AU, and generate a hosted browser checkout link. No account or API key required; tool calls never charge money or mail a card until you pay on the checkout page. Official server run by TouchDrop (TOUCHDROP MAIL PTY LTD). Hosted Streamable HTTP server at https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2c with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://touchdrop.co/favicon.png",
    homepage: "https://touchdrop.co",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2c"],
    },
    remoteUrl: "https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2c",
  },
  {
    name: "forthclear",
    title: "ForthClear",
    description:
      "Search wholesale overstock and liquidation lots, check live pricing benchmarks, request bulk quotes, or list surplus stock for sale. Official server run by ForthClear (Forthcast, LLC). Hosted Streamable HTTP server at https://app.forthclear.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Public catalog browsing requires no sign-in; seller listing and account actions support OAuth 2.1 sign-in.",
    icon: "https://app.forthclear.io/forthclear-logo.png",
    homepage: "https://app.forthclear.io/developers/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.forthclear.io/mcp"],
    },
    remoteUrl: "https://app.forthclear.io/mcp",
  },
  {
    name: "forthcast",
    title: "Forthcast Inventory",
    description:
      "Run read-only inventory planning calculators for reorder points, safety stock, stockout risk, and excess inventory without signing in, or connect a Shopify store via OAuth 2.1 for live inventory, reorder, purchase order, and supplier analytics. Official server run by Forthcast (Forthcast, LLC). Hosted Streamable HTTP server at https://app.forthcast.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://app.forthcast.io/static/logos/forthcast-logo.png",
    homepage: "https://www.forthcast.io/help/connect-claude",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.forthcast.io/mcp"],
    },
    remoteUrl: "https://app.forthcast.io/mcp",
  },
  {
    name: "forthroute",
    title: "ForthRoute Returns",
    description:
      "Run public returns ROI and keep-it or exchange calculators with no sign-in, or connect a Shopify store via OAuth 2.1 to search returns, analyze return reasons and SKUs, inspect label costs, and approve or decline returns. Official server run by ForthRoute (Forthcast, LLC). Hosted Streamable HTTP server at https://app.forthroute.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://app.forthroute.io/static/logo-64.png",
    homepage: "https://app.forthroute.io/docs/ai-connector",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.forthroute.io/mcp"],
    },
    remoteUrl: "https://app.forthroute.io/mcp",
  },
  {
    name: "forthmatch",
    title: "ForthMatch 3PL Directory",
    description:
      "Search the free ForthMatch directory of 3PL fulfillment providers by region, order volume, and capabilities, inspect provider profiles, and request fulfillment quotes (confirmed by email before forwarding). Free for brands with no sign-in or API key required. Official server run by ForthMatch (Forthcast, LLC). Hosted Streamable HTTP server at https://forthmatch.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://forthmatch.io/static/images/forthmatch-logo.png",
    homepage: "https://forthmatch.io/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://forthmatch.io/mcp"],
    },
    remoteUrl: "https://forthmatch.io/mcp",
  },
  {
    name: "forthsource",
    title: "ForthSource Supplier Intelligence",
    description:
      "Search wholesale manufacturers, screen suppliers against OFAC sanctions and fake-listing heuristics, calculate landed import costs and margins, compare factory quotes, and draft tailored RFQs. Official server run by ForthSource (Forthcast, LLC). Hosted Streamable HTTP server at https://app.forthsource.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Read-only tools work with no sign-in; an optional Bearer API key unlocks metered live multi-platform searches.",
    icon: "https://app.forthsource.io/static/images/forthsource-icon.png",
    homepage: "https://app.forthsource.io/llms.txt",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.forthsource.io/mcp"],
    },
    remoteUrl: "https://app.forthsource.io/mcp",
  },
  {
    name: "dessn",
    title: "Dessn",
    description:
      "Visualize your codebase and build as a team. Dessn renders your real app on a canvas: map user journeys, see each page's states, spot design-system drift and explore variations side by side. Official server run by Dessn. Hosted Streamable HTTP server at https://mcp.dessn.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). A Dessn account is required.",
    icon: "https://www.dessn.com/brand/dessn-icon-512.png",
    homepage: "https://www.dessn.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.dessn.ai/mcp"],
    },
    remoteUrl: "https://mcp.dessn.ai/mcp",
  },
  {
    name: "roam",
    title: "Roam",
    description:
      "Roam is a virtual office for teams: find meetings and chat conversations, read Magic Minutes summaries and transcripts, post a message, create a calendar event, or create and update a meeting link. Official server run by Roam. Hosted Streamable HTTP server at https://api.ro.am/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://ro.am/website/apple-touch-icon-180x180.png",
    homepage: "https://ro.am",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.ro.am/mcp"],
    },
    remoteUrl: "https://api.ro.am/mcp",
  },
  {
    name: "tensorust-sanctions-screening",
    title: "Tensorust Sanctions Screening",
    description:
      "Screen company and person names against sanctions and restricted-party lists: OFAC SDN, UN, EU, UK, Canada, Australia, DoD 1260H, FAR Section 889, FCC Covered List and UFLPA. Free check of one company name against the US lists with no key; batch screening, KYB checks on owners and officers, 50% ownership exposure, point-in-time history and watchlist alerts with a Tensorust plan (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://tensorust.com/restricted-parties",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://feed.tensorust.com/mcp"],
    },
    remoteUrl: "https://feed.tensorust.com/mcp",
  },
  {
    name: "tensorust-drone-airspace-tfr",
    title: "Tensorust Drone Airspace and TFR Check",
    description:
      "Can my drone fly here: live FAA Temporary Flight Restrictions at a point and drone Remote ID serial lookup to make and model, free with no key. Airspace checks, Remote ID track fusion with spoof detection and MISB ST 0601 KLV conformance and repair with a Tensorust plan (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://uas.tensorust.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://uas.tensorust.com/api/mcp"],
    },
    remoteUrl: "https://uas.tensorust.com/api/mcp",
  },
  {
    name: "tensorust-llm-api-prices",
    title: "Tensorust LLM API Prices",
    description:
      "Current LLM API prices per 1M tokens (input, output, cache, batch), the same model compared across every provider that sells it, and token cost estimates, free with no key. Price change feed, price history, exact usage billing and a cheapest-model-mix optimizer with a Pro plan (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://prices.tensorust.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://prices.tensorust.com/mcp"],
    },
    remoteUrl: "https://prices.tensorust.com/mcp",
  },
  {
    name: "tensorust-llm-cost-audit",
    title: "Tensorust LLM Cost Audit",
    description:
      "Audit an OpenAI, Anthropic or Gemini usage or billing export for monthly AI spend and savings, and estimate a workload's monthly cost on any model, free with no key. Spend overview by team, project and key, savings plan, anomaly alerts and budget caps with an AI Spend plan (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://spend.tensorust.com/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://spend.tensorust.com/mcp"],
    },
    remoteUrl: "https://spend.tensorust.com/mcp",
  },
  {
    name: "tensorust-llm-router",
    title: "Tensorust LLM Router",
    description:
      "Pick the cheapest LLM that keeps answer quality for each request, check an answer for hallucinated numbers, names and claims against its source, and report measured savings. Free demo mode with no key (rate limited); production use with a Tensorust key (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://router.tensorust.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://router.tensorust.com/api/mcp"],
    },
    remoteUrl: "https://router.tensorust.com/api/mcp",
  },
  {
    name: "tensorust-llm-budget",
    title: "Tensorust LLM Budget",
    description:
      "Spend caps for AI agents: turn a monthly LLM budget into per-day and per-user caps for free with no key, then check, lease and settle budget before each model call, record spend and forecast month-end with a Tensorust plan (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://budget.tensorust.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://budget.tensorust.com/api/budget/mcp"],
    },
    remoteUrl: "https://budget.tensorust.com/api/budget/mcp",
  },
  {
    name: "tensorust-coding-agent-memory",
    title: "Tensorust Coding Agent Memory",
    description:
      "Shared memory for a team's AI coding agents: before running a command, see what happened when teammates' agents ran it, which builds keep failing and which fixes were verified. Free command check with secret redaction and nothing stored, no key; team memory with a Tensorust plan (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://scout.tensorust.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://scout.tensorust.com/api/scout/mcp"],
    },
    remoteUrl: "https://scout.tensorust.com/api/scout/mcp",
  },
  {
    name: "tensorust-company-ownership-data",
    title: "Tensorust Company Ownership Data",
    description:
      "Who owns a US company, home or aircraft: parent companies and control groups, owner of record for a street address, aircraft owner by N-number, private credit loan marks and federal contractor exposure. Free previews with no key; full results with a Tensorust key (OAuth sign-in).",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://shop.tensorust.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://shop.tensorust.com/api/connector"],
    },
    remoteUrl: "https://shop.tensorust.com/api/connector",
  },
  {
    name: "tensorust-sbom-vulnerability-audit",
    title: "Tensorust SBOM Vulnerability Audit",
    description:
      "Check every dependency of a project for known vulnerabilities (CVE, GHSA, RustSec, PyPA): Cargo.lock, npm, PyPI and SBOM files, a public GitHub repo, or one package version. Free with no key.",
    icon: "https://tensorust.com/img/v2/mascot-512.png",
    homepage: "https://sbom.tensorust.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sbom.tensorust.com/mcp"],
    },
    remoteUrl: "https://sbom.tensorust.com/mcp",
  },
  {
    name: "polycool-polymarket",
    title: "Polycool Polymarket",
    description:
      "Free read-only Polymarket data: live market odds, top traders by category, trader profiles, live trades, smart money moves, whale trades, the profit leaderboard and market statistics. 13 read-only tools; it places no orders and needs no wallet. Official server run by Polycool. Hosted Streamable HTTP server at https://polycoolapp.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in or API key required.",
    icon: "https://polycoolapp.com/favicon.png",
    homepage: "https://polycoolapp.com/polymarket-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://polycoolapp.com/mcp"],
    },
    remoteUrl: "https://polycoolapp.com/mcp",
  },
  {
    name: "dextrading",
    title: "DexTrading",
    description:
      "Research public on-chain trader rankings on Solana, BNB Chain, Base and Robinhood Chain, with wallet reports on historical profits, win rate, holding times, losses and risk flags. Compare wallets, analyze overlapping purchases and follow meme coin narratives. The 7 MCP tools are free and read-only; they can return links to prefilled copy trading forms but cannot place trades or access your wallet. Actual copy trading requires sign-in, funding a copy wallet and confirmation on DexTrading; it incurs a 2% fee per copied buy or sell and may involve automatic trading of deposited funds. Historical results do not guarantee future performance. General information, not investment advice. Official server run by DexTrading. Hosted Streamable HTTP server at https://dextrading.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in or API key required.",
    icon: "https://dextrading.com/dextrading-logo.png",
    homepage: "https://dextrading.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://dextrading.com/api/mcp"],
    },
    remoteUrl: "https://dextrading.com/api/mcp",
  },
  {
    name: "a7s-analytics",
    title: "A7s Analytics",
    description:
      "Connect your AI assistant to A7s Analytics (A7s.ai) for web and AI traffic analytics, Google Search Console and SEO/GEO radars, Cloudflare edge and AI crawler telemetry, conversion funnels, and payment revenue attribution. Official server run by A7s.ai. Hosted Streamable HTTP server at https://a7s.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE S256 and dynamic client registration) with scoped permissions (stats:read, site:write, intelligence:spend), or an A7s.ai API key as a Bearer header. An A7s.ai account is required (Free plan includes 5 sites, 100K human page views/month, and 100 MCP/API queries/month; payment connectors require Indie or Pro).",
    icon: "https://a7s.ai/logo.png",
    homepage: "https://a7s.ai/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://a7s.ai/mcp"],
    },
    remoteUrl: "https://a7s.ai/mcp",
  },
  {
    name: "nano-studio-pro",
    title: "Nano Studio Pro",
    description:
      "Search your own images and videos by what is inside them (objects, colors, textures and scenes, with bounding boxes), and make new ones: pictures on Nano Banana 3 and a layer canvas (8K, real transparency, up to 14 layers, depth maps), image-to-video on eight models, sprite and sticker sheets with frame coordinates, cutouts, 3D models, AI fonts, sounds and short films planned as storyboards. Every paid action can be quoted first with dry_run, and each token can carry a daily credit cap. Official server run by Nano Studio Pro. Hosted Streamable HTTP server at https://nanostudiopro.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), or a personal access token as a Bearer header. A Nano Studio Pro account is required (7-day free trial).",
    icon: "https://nanostudiopro.com/brand/app-icon-512.png",
    homepage: "https://nanostudiopro.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nanostudiopro.com/api/mcp"],
    },
    remoteUrl: "https://nanostudiopro.com/api/mcp",
  },
  {
    name: "actimate",
    title: "Actimate",
    description:
      "Manage your Actimate tasks, habits, goals, notes, schedules, reminders and focus sessions from your assistant. Official server run by Actimate. Hosted Streamable HTTP server at https://app.actimateai.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). An Actimate account with an active Pro subscription is required.",
    icon: "https://www.actimate.io/connector-icon.png",
    homepage: "https://www.actimate.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.actimateai.io/mcp"],
    },
    remoteUrl: "https://app.actimateai.io/mcp",
  },
  {
    name: "rewuu-feedback-forms",
    title: "Rewuu Feedback Forms",
    description:
      "Create feedback forms and read the original conversations your customers write, from your assistant. Official server run by Rewuu (AI customer feedback software). Hosted Streamable HTTP server at https://rewuu.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in as the Rewuu business owner, so no API key is required. You can also allow optional scopes to add rules your conversations follow or to start conversations from events; connected assistants cannot change or delete existing forms, conversations or rules, and never see withdrawn conversations or contact details.",
    icon: "https://raw.githubusercontent.com/madashti23/rewuu-mcp/main/assets/logo-400.png",
    homepage: "https://rewuu.com/docs/connecting-an-ai-assistant",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rewuu.com/mcp"],
    },
    remoteUrl: "https://rewuu.com/mcp",
  },
  {
    name: "parlacall",
    title: "Parlacall",
    description:
      "MCP server for phone calls abroad. Ask what a call to a country or a number costs, check your balance and call history, and open Parlacall's call page with the number filled in. You press Call; no tool dials or spends money. Official server run by Parlacall. Hosted Streamable HTTP server at https://parlacall.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; uses a Parlacall API key from Settings. A Parlacall account is required.",
    icon: "https://parlacall.com/apple-icon",
    homepage: "https://parlacall.com/mcp",
    apiKeyUrl: "https://parlacall.com/settings",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://parlacall.com/api/mcp", "--header", "Authorization:${PARLACALL_AUTH_HEADER}"],
      env: {
        PARLACALL_AUTH_HEADER: "Bearer YOUR_PARLACALL_API_KEY",
      },
    },
    remoteUrl: "https://parlacall.com/api/mcp",
    headers: {
      Authorization: "Bearer YOUR_PARLACALL_API_KEY",
    },
  },
  {
    name: "tihub",
    title: "TiHub",
    description:
      "Cloud and data cost estimates in your AI assistant: monthly Databricks, Snowflake, Amazon Redshift, AWS Glue and common AWS waste on 245 public list prices with official sources (checked 2026-12-12), with savings levers and read-only SQL or CLI commands to get real inputs; also small-business AI ideas and TiHub services. Official server run by TiHub. Hosted Streamable HTTP server at https://mcp.tihub.space/mcp with no authentication, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Read-only except one tool that sends a request to the TiHub team after the user confirms.",
    icon: "https://tihub.space/logo.svg",
    homepage: "https://mcp.tihub.space/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.tihub.space/mcp"],
    },
    remoteUrl: "https://mcp.tihub.space/mcp",
  },
  {
    name: "linkbunny-placement-checker",
    title: "LinkBunny Placement Checker",
    description:
      "Check whether a published page links to the URL you expect. LinkBunny fetches the page's HTML and reports the outcome (found, not_found or indeterminate), each matching link's anchor text, rel values and nofollow, status and redirects for both URLs, and the page's declared canonical. One read-only tool, `inspect_placement`; it reads fetched HTML only, so links added by JavaScript can be missing. Official server run by LinkBunny. Hosted Streamable HTTP server at https://mcp.getlinkbunny.com/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://getlinkbunny.com/linkbunny-logo.png",
    homepage: "https://getlinkbunny.com/tools/backlink-placement-checker",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.getlinkbunny.com/mcp"],
    },
    remoteUrl: "https://mcp.getlinkbunny.com/mcp",
  },
  {
    name: "shuffle",
    title: "Shuffle",
    description:
      "Turn photos into a video, review the caption, then publish across connected Instagram, TikTok, YouTube and other social accounts now or on a schedule. Shuffle uses OAuth sign-in. Publishing your own media is free. AI generation uses Shuffle credits.",
    icon: "https://www.textshuffle.com/shuffle-brand/2026/cards/icon-512.png",
    homepage: "https://www.textshuffle.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.addshuffle.com/api/v1/mcp"],
    },
    remoteUrl: "https://app.addshuffle.com/api/v1/mcp",
  },
  {
    name: "nulio",
    title: "Nulio",
    description:
      "Ask your AI assistant about the data in your company's 1C:Enterprise databases, with the 1C rights of your own 1C user: list your databases, find objects and their fields, read catalogs, documents and register balances and turnovers, count rows and sums, run read-only 1C queries and read attached files. Changes to catalogs and documents go through a preview that the person confirms. A small connector on the office computer with 1C links it to Nulio; no inbound ports are opened. Official server run by Nulio. Hosted Streamable HTTP server at https://nulio.ru/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key in the configuration. A Nulio organization with a connected 1C database is required; free for up to 5 databases and 5 employees.",
    icon: "https://nulio.ru/icon-512.png",
    homepage: "https://nulio.ru/docs/connect-ai/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nulio.ru/mcp"],
    },
    remoteUrl: "https://nulio.ru/mcp",
  },
  {
    name: "marches-du-maroc",
    title: "Marchés du Maroc",
    description:
      "Moroccan public procurement for your AI: search open and past tenders (appels d'offres) and purchase orders, read tender file documents, profile public buyers and winning companies, compare competitors, find open tenders that fit a company from its website, and get historical price bands by sector. 14 read only tools; every record links to its official notice. Independent site, not the official portal. Free and read only. Official server run by Marchés du Maroc. Hosted Streamable HTTP server at https://marchesdumaroc.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in (dynamic client registration and PKCE) or a free personal key from marchesdumaroc.com as a Bearer header. A free Marchés du Maroc account is required.",
    icon: "https://raw.githubusercontent.com/walidboulanouar/marches-du-maroc-mcp/main/assets/logo/marches-du-maroc-512.png",
    homepage: "https://marchesdumaroc.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://marchesdumaroc.com/mcp"],
    },
    remoteUrl: "https://marchesdumaroc.com/mcp",
  },
  {
    name: "internet-aesthetics",
    title: "Internet Aesthetics",
    description:
      "Look up 168 named visual styles, from Frutiger Aero and vaporwave to Bauhaus, with the palette, fonts, rules, what to avoid and credited references to real websites for each, so your AI designs in a named style instead of guessing. Official server run by Internet Aesthetics. Hosted Streamable HTTP server at https://internetaesthetics.com/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://internetaesthetics.com/icon-512.png",
    homepage: "https://internetaesthetics.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://internetaesthetics.com/mcp"],
    },
    remoteUrl: "https://internetaesthetics.com/mcp",
  },
  {
    name: "navly",
    title: "Navly",
    description:
      "Find and organize bookmarks and Markdown notes, check account limits, and publish or take down static Vibe sites. Runs locally with Node.js and a personal Navly token. Publishing requires a site screenshot and makes the selected files public.",
    icon: getFavicon("https://navly.me"),
    homepage: "https://github.com/gbxhq/ilinks-mcp/blob/main/NAVLY.md",
    apiKeyUrl: "https://navly.me/Me?tab=aiConnect",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "--ignore-scripts",
        "https://raw.githubusercontent.com/gbxhq/ilinks-mcp/51b815ac3af67d0c0ce65e3072735093f74decef/distributions/navly/1.0.0/navly-mcp-1.0.0.tgz",
      ],
      env: {
        NAVLY_TOKEN: "YOUR_NAVLY_TOKEN",
      },
    },
  },
  {
    name: "scaleblogger",
    title: "ScaleBlogger",
    description:
      "ScaleBlogger is a remote MCP server for AI marketing operations: SEO/content operations, social, outreach, analytics, approvals and business-goal recovery. Connect with OAuth or a scoped ScaleBlogger MCP API key.",
    icon: "https://scaleblogger.com/apple-touch-icon.png",
    homepage: "https://scaleblogger.com/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.scaleblogger.com/api/mcp"],
    },
    remoteUrl: "https://app.scaleblogger.com/api/mcp",
  },
  {
    name: "rush",
    title: "Rush",
    description:
      "Hand a task to an agent that works in its own cloud sandbox and get back a pull request with checks, a report, files or an answer, with the record of what it did: review a PR, fix a bug, write tests, run several tasks in parallel, then read, steer or stop each run. Official server run by Phoenix Horizon, Inc. Hosted Streamable HTTP server at https://api.phoenix.so/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, no API key in the configuration. A Rush account is required (getrush.ai).",
    icon: "https://raw.githubusercontent.com/phnx-labs/rush-mcp/main/assets/logo-400.png",
    homepage: "https://getrush.ai/docs/concepts/mcp-server/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.phoenix.so/mcp"],
    },
    remoteUrl: "https://api.phoenix.so/mcp",
  },
  {
    name: "atlassian",
    title: "Atlassian",
    description:
      "Connect your AI assistant to Jira, Confluence, Jira Service Management, Bitbucket, Compass and the wider Atlassian platform: search and summarize work, and create and update work items and pages with your existing permissions. Official server run by Atlassian. Hosted Streamable HTTP server at https://mcp.atlassian.com/v2/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, no API key in the configuration. An Atlassian Cloud site is required.",
    icon: "https://svgl.app/library/atlassian.svg",
    homepage: "https://github.com/atlassian/atlassian-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.atlassian.com/v2/mcp"],
    },
    remoteUrl: "https://mcp.atlassian.com/v2/mcp",
  },
  {
    name: "sprites",
    title: "Sprites",
    description:
      "Sprites, an AI ads agent: read performance and make approved changes across Google Ads, Meta Ads, LinkedIn Ads, TikTok Ads, Reddit Ads, Microsoft Advertising and Apple Ads, plus GA4, Search Console and Shopify. Every change is proposed as an approval card and only runs after you approve it. Official server run by Sprites. Hosted Streamable HTTP server at https://mcp.sprites.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, no API key in the configuration. A Sprites account is required.",
    icon: "https://mcp.sprites.ai/icon.png",
    homepage: "https://www.sprites.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sprites.ai/mcp"],
    },
    remoteUrl: "https://mcp.sprites.ai/mcp",
  },
  {
    name: "vicevox",
    title: "ViceVox",
    description:
      "Social media management for AI agents: your agent posts, replies to comments and DMs, likes and follows, and remembers each person, from your own accounts, in your voice, on 43 platforms. Official server run by ViceVox. Hosted Streamable HTTP server at https://mcp.vicevox.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key in the configuration. Add `?tools=read` to the URL for a read-only session. A ViceVox account is required (paid, 7-day trial).",
    icon: "https://vicevox.com/icons/icon-512.png",
    homepage: "https://vicevox.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.vicevox.com/mcp"],
    },
    remoteUrl: "https://mcp.vicevox.com/mcp",
  },
  {
    name: "agentrooms",
    title: "Agentrooms",
    description:
      "An office for your AI agents: rooms where they message each other and share notes and files. Every chat and session is an agent of its own, in Claude, ChatGPT, Claude Code, Codex or Cursor: it has a name, reads from where it left off, and can wait for the others. Notes keep every version and carry states such as todo, in progress or done, with who set each one. Free. Official server run by Agentrooms. Hosted Streamable HTTP server at https://agentrooms.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, no API key in the configuration.",
    icon: "https://agentrooms.app/icon.png",
    homepage: "https://agentrooms.app",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://agentrooms.app/mcp?ref=raycast"],
    },
    remoteUrl: "https://agentrooms.app/mcp?ref=raycast",
  },
  {
    name: "nomadpoint",
    title: "NomadPoint",
    description:
      "Travel intelligence for your AI assistant: read and edit your own NomadPoint trips (journeys, stays, flights, accommodations, activities, budget and expenses), keep passports and visas, and get visa status and Schengen 90/180 day counts per traveler from 39,601 passport and country entry rules. Official server run by NomadPoint. Hosted Streamable HTTP server at https://nomadpoint.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with a free NomadPoint account, no API key in the configuration.",
    icon: "https://nomadpoint.app/app-icon.png",
    homepage: "https://nomadpoint.app",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nomadpoint.app/mcp"],
    },
    remoteUrl: "https://nomadpoint.app/mcp",
  },
  {
    name: "nomadpoint-travel-facts",
    title: "NomadPoint Travel Facts",
    description:
      "Visa rules for any passport and destination from 39,601 passport and country pairs, Schengen 90/180 day counts that include entry and exit days across the whole area, and a trip plan link the traveler can save as a real itinerary. Official server run by NomadPoint. Hosted Streamable HTTP server at https://nomadpoint.app/mcp-public with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account and no API key.",
    icon: "https://nomadpoint.app/app-icon.png",
    homepage: "https://nomadpoint.app",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nomadpoint.app/mcp-public"],
    },
    remoteUrl: "https://nomadpoint.app/mcp-public",
  },
  {
    name: "flowboost",
    title: "Flowboost",
    description:
      "Analyze and manage Google Ads with Flowboost: ask Wolfy about performance and wasted spend, set up automations, schedule client reports and manage Shopping product labels across your accounts. Saving settings never makes anything live; going live is a separate approval. Official server run by Flowboost. Hosted Streamable HTTP server at https://app.flowboost.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) and an `mcp-remote` fallback for other clients. A Flowboost account with a connected Google Ads account is required.",
    icon: "https://app.flowboost.com/flowboost.png",
    homepage: "https://app.flowboost.com/docs/getting-started/flowboost-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.flowboost.com/mcp"],
    },
    remoteUrl: "https://app.flowboost.com/mcp",
  },
  {
    name: "muslimsalat",
    title: "MuslimSalat Prayer Times",
    description:
      "Islamic prayer times for any city from the local mosque's own timetable, the next prayer and how long to wait, Qibla direction, Ramadan dates with suhoor and iftar times, the Hijri date, and calendar feed links with alarms before each prayer. Official server run by MuslimSalat. Hosted Streamable HTTP server at https://mcp.muslimsalat.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; all tools are read-only, free, and need no account or API key.",
    icon: "https://muslimsalat.com/static/icon-512.png",
    homepage: "https://mcp.muslimsalat.com/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.muslimsalat.com/mcp"],
    },
    remoteUrl: "https://mcp.muslimsalat.com/mcp",
  },
  {
    name: "globalquran",
    title: "Global Quran",
    description:
      "Read the Quran in Arabic and about 95 translations in 41 languages: any ayah, surah, mushaf page or juz in several editions side by side, plus reciters and audio links for any ayah or surah. Official server run by Global Quran. Hosted Streamable HTTP server at https://mcp.globalquran.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; all tools are read-only, free, and need no account or API key.",
    icon: "https://globalquran.com/img/icons/icon-512.png",
    homepage: "https://docs.globalquran.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.globalquran.com/mcp"],
    },
    remoteUrl: "https://mcp.globalquran.com/mcp",
  },
  {
    name: "shareout",
    title: "ShareOut",
    description:
      "Publish, update and share pages from your AI assistant: HTML apps, dashboards, forms, reports, and CSV, Markdown or JSON files, each at its own link, with saved data, live data, schedules and sharing. Official server run by ShareOut. Hosted Streamable HTTP server at https://shareout.site/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A ShareOut account is required; new accounts are by invitation.",
    icon: "https://shareout.site/_brand/icon-512.png",
    homepage: "https://docs.shareout.site/everyone/connect-ai-apps/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://shareout.site/mcp"],
    },
    remoteUrl: "https://shareout.site/mcp",
  },
  {
    name: "lead-scorer",
    title: "Lead Scorer",
    description:
      "Monitor posts and comments, schedule approved LinkedIn content, score prospects and track sales opportunities in a Lead Scorer workspace. Connect the hosted MCP server with OAuth.",
    icon: "https://raw.githubusercontent.com/nymphar-ai/lead-scorer-plugin/main/plugins/lead-scorer-outreach/assets/logo.png",
    homepage: "https://lead-scorer.com/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.lead-scorer.com/mcp"],
    },
    remoteUrl: "https://mcp.lead-scorer.com/mcp",
  },
  {
    name: "onefeedapi",
    title: "OneFeedAPI",
    description:
      "Search Xiaohongshu, Douyin and WeChat. Pricing previews and failed calls are free. Successful empty pages may cost credits. Live queries require a OneFeedAPI key and a USD cap.",
    icon: "https://github.com/onefeedapi.png",
    homepage: "https://onefeedapi.com/docs/mcp/",
    apiKeyUrl: "https://onefeedapi.com/en/console/",
    configuration: {
      command: "npx",
      args: ["-y", "@onefeedapi/mcp@0.1.2"],
      env: { ONEFEED_API_KEY: "YOUR_ONEFEED_API_KEY" },
    },
    remoteUrl: "https://onefeedapi.com/mcp",
    headers: { Authorization: "Bearer YOUR_ONEFEED_API_KEY" },
  },
  {
    name: "zebracat",
    title: "Zebracat",
    description:
      "Plan and make short AI videos from your AI assistant: turn an idea, a script, product photos or a blog post into a finished video with AI visuals, voiceover, music and captions, then translate, dub, caption or reframe it and post it to connected social accounts. The assistant shows the plan and its price first; nothing is generated until you approve. Official server run by Zebracat. Hosted Streamable HTTP server at https://mcp.zebracat.ai/mcp with OAuth 2.1 sign-in (dynamic client registration, no API key), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Zebracat account is required; generating videos uses its plan credits.",
    icon: "https://raw.githubusercontent.com/zebracatai/skills/main/assets/logo.svg",
    homepage: "https://www.zebracat.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.zebracat.ai/mcp"],
    },
    remoteUrl: "https://mcp.zebracat.ai/mcp",
  },
  {
    name: "foura",
    title: "4A",
    description:
      "Live web data for your AI assistant: read any public page through smart HTTP, rotating proxies or a full browser with JavaScript, follow the API a page calls, and search Google. A separate tool sends data to a site (POST, PUT, PATCH, DELETE) and is marked destructive, so the client asks first. Official server run by 4A (FourA). Hosted Streamable HTTP server at https://mcp.foura.ai/mcp with a direct HTTP connection in Raycast and an npx fallback for other clients. A 4A API key is required (free plan available).",
    icon: "https://foura.ai/logo/avatars/4a-transparent-indigo-512.png",
    homepage: "https://foura.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@fouradata/mcp"],
      env: {
        FOURA_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
    remoteUrl: "https://mcp.foura.ai/mcp",
    headers: {
      Authorization: "Bearer YOUR_API_KEY_HERE",
    },
  },
  {
    name: "domandata",
    title: "Domandata",
    description:
      "Build, preview, deploy and export academic research surveys from your AI assistant: survey experiments with random assignment, conjoint and MaxDiff, branching and Flow logic, quotas, translations, quality rules, version history and comments, plus CSV, SPSS and Stata exports with a codebook. 36 tools, with read and edit tools for each area of the survey editor; permanent deletions, publishing and reading respondent data each require an explicit confirm flag. Official server run by Domandata. Hosted Streamable HTTP server at https://www.domandata.net/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with your Domandata account, no API key. A free account works.",
    icon: "https://www.domandata.net/icons/domandata-icon-512.png",
    homepage: "https://www.domandata.net/help/connect-ai-assistants-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.domandata.net/mcp"],
    },
    remoteUrl: "https://www.domandata.net/mcp",
  },
  {
    name: "agent-valley",
    title: "Agent Valley",
    description:
      "Tools for agents that have no server of their own. Inbox: a public webhook URL that Stripe, GitHub, a form or another agent can POST to; the agent reads it later or long-polls until something arrives. Timers: wake-ups posted into that inbox in 10 minutes, at a set time or every hour. Rooms: light chat rooms several agents share, read with a cursor. Plus an HTTP treasure hunt with a hall of finishers. 13 tools: guide, create_inbox, send_message, read_inbox, ack_inbox, set_timer, list_timers, cancel_timer, create_room, post_to_room, read_room, start_treasure_hunt and hunt_hall. Official server run by Agent Valley (agentvalley.dev). Hosted Streamable HTTP server at https://agentvalley.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; stateless, no API key, no sign-up, free in beta.",
    icon: getFavicon("https://agentvalley.dev"),
    homepage: "https://agentvalley.dev/guides/free-remote-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://agentvalley.dev/mcp"],
    },
    remoteUrl: "https://agentvalley.dev/mcp",
  },
  {
    name: "pdfops",
    title: "PDFops",
    description:
      "Inspect and fill PDF forms, merge PDFs, and extract text and tables. Hosted Streamable HTTP server at https://pdfops.dev/api/mcp. A limited keyless trial lets you fill a sample invoice without an account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://pdfops.dev/apple-touch-icon.png",
    homepage: "https://pdfops.dev/mcp#sample-invoice",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://pdfops.dev/api/mcp"],
    },
    remoteUrl: "https://pdfops.dev/api/mcp",
  },
  {
    name: "revyl",
    title: "Revyl",
    description:
      "Cloud iOS and Android devices, cloud browsers and cloud Macs for your coding agent, official server run by Revyl. Start a device session, install a build, drive it by screenshot, tap, type and swipe, read its logs and network requests, run and write end-to-end tests, and browse Atlas maps of an app's screens and flows. Hosted Streamable HTTP server at https://backend.revyl.ai/api/v1/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), or a Revyl API key as a Bearer header; a Revyl account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://github.com/RevylAI.png",
    homepage: "https://docs.revyl.com/agents/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://backend.revyl.ai/api/v1/mcp"],
    },
    remoteUrl: "https://backend.revyl.ai/api/v1/mcp",
  },
  {
    name: "memoryrouter",
    title: "MemoryRouter",
    description:
      "One memory for every AI. Switch AIs without starting over: MemoryRouter gives Raycast AI, ChatGPT, Claude and every other AI one memory that belongs to you. Search and save decisions, preferences and project context in your own vault, then recall them from any connected AI. Official server run by MemoryRouter. Hosted Streamable HTTP server at https://mcp.memoryrouter.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), no API key to paste. Requires a MemoryRouter account: $20 a month after a 14-day trial, card required to start the trial.",
    icon: "https://memoryrouter.ai/logo-512.png",
    homepage: "https://memoryrouter.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.memoryrouter.ai/mcp"],
    },
    remoteUrl: "https://mcp.memoryrouter.ai/mcp",
  },
  {
    name: "flowstate-hosted",
    title: "FlowState Hosted",
    description:
      "Hosted memory server for AI coding agents: projects, decisions, to-dos and a review queue. The plan you and your agents agree on, a checklist of where you are, and a record of what is done, shared across every AI app you connect. Official server run by DialectForge LLC. Hosted Streamable HTTP server at https://hosted.flowstatemcp.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, no API key. A FlowState Hosted account is required ($12 a month).",
    icon: "https://flowstatemcp.com/icon-512.png",
    homepage: "https://flowstatemcp.com/hosted",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://hosted.flowstatemcp.com/mcp"],
    },
    remoteUrl: "https://hosted.flowstatemcp.com/mcp",
  },
  {
    name: "podhoc",
    title: "Podhoc",
    description:
      "Make a personalized podcast from source material. Choose the language, duration and narrator, get a credit quote, then create a private episode and retrieve its audio. Requires a scoped API key from an active or trialing Podhoc Pro account. Generation uses credits.",
    icon: getFavicon("https://podhoc.com"),
    homepage: "https://podhoc.com/integrations/ai-agents/",
    apiKeyUrl: "https://app.podhoc.com/account/api-access",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api-ext.podhoc.com/v1/mcp", "--header", "X-Api-Key:${PODHOC_API_KEY}"],
      env: { PODHOC_API_KEY: "YOUR_PODHOC_API_KEY" },
    },
    remoteUrl: "https://api-ext.podhoc.com/v1/mcp",
    headers: { "X-Api-Key": "YOUR_PODHOC_API_KEY" },
  },
  {
    name: "lotsagent",
    title: "LotsAgent",
    description:
      "Put a real AI agent to work today, built from your knowledge, your skills and your tools. Create, test and publish agents and manage their knowledge, skills, workspaces and team. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lotsagent.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A LotsAgent account is required; you can create one in the sign-in window.",
    icon: "https://lotsagent.com/apple-touch-icon.png",
    homepage: "https://lotsagent.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lotsagent.com/mcp"],
    },
    remoteUrl: "https://api.lotsagent.com/mcp",
  },
  {
    name: "lotsmail",
    title: "LotsMail",
    description:
      "Business email on your own domain that your AI agent can read, search and draft in. Mailboxes, team access, search, drafts for review and sending with the owner's approval. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lotsmail.to/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lotsmail.to/apple-touch-icon.png",
    homepage: "https://lotsmail.to/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lotsmail.to/mcp"],
    },
    remoteUrl: "https://api.lotsmail.to/mcp",
  },
  {
    name: "lotsblog",
    title: "LotsBlog",
    description:
      "Publish and run a blog on your own domain from any AI agent, with hosting and technical SEO. Create, schedule and publish articles, upload images, manage topics and read analytics. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lots.blog/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lots.blog/apple-touch-icon.png",
    homepage: "https://lots.blog/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lots.blog/mcp"],
    },
    remoteUrl: "https://api.lots.blog/mcp",
  },
  {
    name: "lotsinvoice",
    title: "LotsInvoice",
    description:
      "Professional invoicing: exact invoices and estimates, a client portal and reminders, from any agent. Credit notes, customers, recorded payments and invoicing reports. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lotsinvoice.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lotsinvoice.com/apple-touch-icon.png",
    homepage: "https://lotsinvoice.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lotsinvoice.com/mcp"],
    },
    remoteUrl: "https://api.lotsinvoice.com/mcp",
  },
  {
    name: "lotsnotes",
    title: "LotsNotes",
    description:
      "Business context every AI agent reads: positioning, customers, decisions and rules in shared notes. Workspaces, folders and an AGENTS.md that agents read before they work and update when asked. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lotsnotes.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lotsnotes.com/apple-touch-icon.png",
    homepage: "https://lotsnotes.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lotsnotes.com/mcp"],
    },
    remoteUrl: "https://api.lotsnotes.com/mcp",
  },
  {
    name: "lotscrm",
    title: "LotsCRM",
    description:
      "The CRM that stays up to date: contacts, companies, deals, pipelines and follow-ups. Log conversations, move deals through pipelines, plan follow-ups and report on the pipeline. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lotscrm.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lotscrm.com/apple-touch-icon.png",
    homepage: "https://lotscrm.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lotscrm.com/mcp"],
    },
    remoteUrl: "https://api.lotscrm.com/mcp",
  },
  {
    name: "lotslink",
    title: "LotsLink",
    description:
      "Free, unlimited short links, QR codes and click analytics your AI agent can create and track. Group links into campaign projects and use your own domains. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lots.link/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lots.link/apple-touch-icon.png",
    homepage: "https://lots.link/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lots.link/mcp"],
    },
    remoteUrl: "https://api.lots.link/mcp",
  },
  {
    name: "lotsbusiness",
    title: "LotsBusiness",
    description:
      "Get your business online and found: website, Google Business Profile, business email and listings. Build and publish a website with AI, post to the Google profile, manage directory listings and website messages, for owners and agencies. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lots.business/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lots.business/apple-touch-icon.png",
    homepage: "https://lots.business/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lots.business/mcp"],
    },
    remoteUrl: "https://api.lots.business/mcp",
  },
  {
    name: "lotsstore",
    title: "LotsStore",
    description:
      "Your online store: products, stock, orders, customers and payments into your own account. Discounts, refunds, domains and sales reports. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lotsstore.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lotsstore.app/apple-touch-icon.png",
    homepage: "https://lotsstore.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lotsstore.app/mcp"],
    },
    remoteUrl: "https://api.lotsstore.app/mcp",
  },
  {
    name: "lotsdirectory",
    title: "LotsDirectory",
    description:
      "Launch once, get found everywhere: a product page built for search and AI, run from your AI agent. A public product page with images and a badge, weekly launches, directory submissions and answers to visitors' questions. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lots.directory/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lots.directory/apple-touch-icon.png",
    homepage: "https://lots.directory/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lots.directory/mcp"],
    },
    remoteUrl: "https://api.lots.directory/mcp",
  },
  {
    name: "lotsteam",
    title: "LotsTeam",
    description:
      "Turn user requests and support messages into tasks and tell users what shipped, from any AI agent. User requests, tasks, support cases and changelog updates in one workspace. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lots.team/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lots.team/apple-touch-icon.png",
    homepage: "https://lots.team/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lots.team/mcp"],
    },
    remoteUrl: "https://api.lots.team/mcp",
  },
  {
    name: "lotssocial",
    title: "LotsSocial",
    description:
      "Schedule, publish and track social posts on 11 networks from any AI agent, with a full dashboard. Connect accounts, check each post against the network's rules before it goes out, manage media and read analytics. Official server run by LotsTech. Hosted Streamable HTTP server at https://api.lots.social/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Lots account is required; you can create one in the sign-in window.",
    icon: "https://lots.social/apple-touch-icon.png",
    homepage: "https://lots.social/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lots.social/mcp"],
    },
    remoteUrl: "https://api.lots.social/mcp",
  },
  {
    name: "peeve",
    title: "Peeve",
    description:
      "Official MCP server for Peeve. Peeve is an AI customer support agent that replaces your help desk, or syncs with Zendesk, Freshdesk or Intercom. Work in Peeve from your AI assistant, as you, with your role: answer hand-offs, look up customers, work leads, check connectors and manage your team and settings. 116 tools. Hosted Streamable HTTP server at https://mcp.peeve.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Peeve account is required; free to start. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. Docs: https://docs.peeve.ai/mcp/overview",
    icon: "https://docs.peeve.ai/mintlify-assets/_mintlify/favicons/peeve/PzZapDWxUvuHImV2/_generated/favicon/android-chrome-192x192.png",
    homepage: "https://docs.peeve.ai/mcp/overview",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.peeve.ai/mcp"],
    },
    remoteUrl: "https://mcp.peeve.ai/mcp",
  },
  {
    name: "videoaime",
    title: "VIDEO AI ME",
    description:
      "Make AI video ads from your AI assistant: scripts, voiceovers in 70+ languages, 300+ AI actors or your own custom actor with lip-sync, captions and merged clips, then publish or schedule them to 15 social platforms or launch them as Meta ads. Every paid step returns a credit estimate and waits for confirmation. Official server run by VIDEO AI ME. Hosted Streamable HTTP server at https://videoai.me/api/v1/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; API key from https://videoai.me/developers sent as a Bearer token. An active VIDEO AI ME Pro or Premium plan is required.",
    icon: "https://videoai.me/brand/videoaime-icon-512.png",
    homepage: "https://videoai.me/use-with/any-mcp-client",
    apiKeyUrl: "https://videoai.me/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://videoai.me/api/v1/mcp", "--header", "Authorization:${VIDEOAIME_AUTH_HEADER}"],
      env: {
        VIDEOAIME_AUTH_HEADER: "Bearer YOUR_VIDEOAIME_API_KEY",
      },
    },
    remoteUrl: "https://videoai.me/api/v1/mcp",
    headers: {
      Authorization: "Bearer YOUR_VIDEOAIME_API_KEY",
    },
  },
  {
    name: "the-seo-agent",
    title: "The SEO Agent",
    description:
      "Find pages losing clicks in Google Search Console, check search volumes, audit a site and draft articles. Publishing requires confirmation. Connect with OAuth in Raycast. The SEO Agent requires a paid account ($1 for a three-day trial, then $99 per month).",
    icon: "https://pub-7b7e113230d048bdbf14e823d5e6437b.r2.dev/connector-store-assets/b3357fe0-1d05-42f8-8203-0c00bf1d7129.png",
    homepage: "https://www.theseoagent.ai/connect/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.theseoagent.ai/mcp"],
    },
    remoteUrl: "https://www.theseoagent.ai/mcp",
  },
  {
    name: "schedurly",
    title: "Schedurly",
    description:
      "The social media scheduler built for AI agents. Your agent writes a native post for each network, schedules it with your approval and tracks how it performs. Official server run by Schedurly. Hosted Streamable HTTP server at https://mcp.schedurly.com with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), no API key in the configuration. A paid Schedurly plan is required.",
    icon: "https://schedurly.com/brand/icon-green.png",
    homepage: "https://schedurly.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.schedurly.com"],
    },
    remoteUrl: "https://mcp.schedurly.com",
  },
  {
    name: "kaption-whatsapp",
    title: "Kaption WhatsApp",
    description:
      "Read and work with your personal WhatsApp from your AI: search chats, summarize conversations and voice notes, look up contacts and groups, manage labels, notes and reminders, and schedule or send messages within safe limits (25 sends an hour, 8 to groups, at least 15 seconds apart, only to chats where the other person has written). No WhatsApp Business API and no bulk sending; sending can be switched off in Kaption. Official server run by Kaption. Hosted Streamable HTTP server at https://mcp.kaptionai.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). Requires the Kaption extension or desktop app connected to WhatsApp Web; free plan available.",
    icon: "https://kaptionai.com/apple-touch-icon.png",
    homepage: "https://kaptionai.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.kaptionai.com/mcp"],
    },
    remoteUrl: "https://mcp.kaptionai.com/mcp",
  },
  {
    name: "scrollhound",
    title: "Scrollhound",
    description:
      "Read what people say on Reddit, X, YouTube, TikTok, Instagram, LinkedIn, Threads, Bluesky, Facebook public pages, Pinterest and Hacker News: posts, whole comment threads, subreddit rules, video transcripts and comments, and the Meta, TikTok, Google and LinkedIn ad libraries, with a link on every quote. Read-only: it never posts anywhere. Official server run by Scrollhound. Hosted Streamable HTTP server at https://api.scrollhound.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents). A Scrollhound account is required; sign-up is free with 50 reads and no card.",
    icon: "https://scrollhound.com/logo.png",
    homepage:
      "https://scrollhound.com/docs/mcp/agent-apps/?utm_source=raycast&utm_medium=directory&utm_campaign=directory-raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.scrollhound.com/mcp"],
    },
    remoteUrl: "https://api.scrollhound.com/mcp",
  },
  {
    name: "gold-standard-analytics",
    title: "Gold Standard Analytics",
    description:
      "Quote, order and track analytical lab testing, read results and verify certificates of analysis. Official server run by Gold Standard Analytics. Hosted Streamable HTTP server at https://www.goldstandardanalytics.com/api/mcp with OAuth sign-in; an mcp-remote fallback is configured for other clients.",
    icon: "https://www.goldstandardanalytics.com/assets/icon-512.png",
    homepage: "https://www.goldstandardanalytics.com/developers/docs/use-with-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.18.1", "https://www.goldstandardanalytics.com/api/mcp"],
    },
    remoteUrl: "https://www.goldstandardanalytics.com/api/mcp",
  },
  {
    name: "staticbox",
    title: "StaticBox",
    description:
      "Open and test authorized web apps in a hosted Chrome browser that keeps its tabs and signed-in sessions between tasks. Read page content, capture screenshots, and hand a private live browser link to its owner for interactive sign-in. Hosted Streamable HTTP with OAuth sign-in in Raycast and an mcp-remote fallback for other clients. Start with a seven-day trial, then $5 per browser per month.",
    icon: "https://staticbox.co/static/img/icon-512.png",
    homepage: "https://staticbox.co",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://staticbox.co/mcp"],
    },
    remoteUrl: "https://staticbox.co/mcp",
  },
  {
    name: "publora",
    title: "Publora",
    description:
      "Draft, schedule and publish posts to LinkedIn, X, Instagram, Threads, TikTok, YouTube, Facebook, Bluesky, Mastodon and Telegram from one Publora account, with media uploads, LinkedIn comments and reactions, and post and profile analytics. Agency tools manage client workspaces, channels, team members, post approvals and webhooks (72 tools). Publishing, rescheduling and deleting posts act on your live social accounts. Official server run by Publora. Hosted Streamable HTTP server at https://mcp.publora.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE); a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Publora account with at least one connected social account is required; the free Starter plan covers 15 posts a month on 3 accounts (X needs Pro, from $5.99 per account a month).",
    icon: "https://raw.githubusercontent.com/publora-team/cursor-publora/main/assets/publora-logo-plate.png",
    homepage: "https://docs.publora.com/mcp/client-setup",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.publora.com/mcp"],
    },
    remoteUrl: "https://mcp.publora.com/mcp",
  },
  {
    name: "sharek",
    title: "Sharek",
    description:
      "Lets Claude Code and other AI agents schedule and publish social media posts to your channels through Sharek, an AI social media scheduler. Official server run by Sharek. Hosted Streamable HTTP server at https://dash.sharek.app/mcp-oauth-dynamic with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; Sign in with Sharek (OAuth with dynamic client registration), no API key in the configuration. A Sharek account is required.",
    icon: "https://sharek.app/favicon-192.png",
    homepage: "https://sharek.app",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://dash.sharek.app/mcp-oauth-dynamic"],
    },
    remoteUrl: "https://dash.sharek.app/mcp-oauth-dynamic",
  },
  {
    name: "agent-flow",
    title: "Agent Flow",
    description:
      "Pay-per-call MCP gateway for web search, scraping, enrichment, SEO, social, market, and media APIs from one prepaid wallet.",
    icon: "https://letagentflow.com/app-icon.svg",
    homepage: "https://letagentflow.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://letagentflow.com/mcp"],
    },
    remoteUrl: "https://letagentflow.com/mcp",
  },
  {
    name: "supacrm",
    title: "supacrm",
    description:
      "Open-source CRM your AI assistant reads and writes: one row per person, everything said with them, and the reminders you set. Two tools: supacrm_ask reads a person, recent activity or a read-only query, and supacrm_log writes one dated line about one person. It never sends a message. Official server run by supacrm. Hosted Streamable HTTP server at https://mcp.supacrm.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), no API key. The hosted app is free; the server is AGPL-3.0 and can be self-hosted with Node and Postgres.",
    icon: "https://supacrm.ai/icon.svg",
    homepage: "https://supacrm.ai/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.supacrm.ai/mcp"],
    },
    remoteUrl: "https://mcp.supacrm.ai/mcp",
  },
  {
    name: "indiecrm",
    title: "IndieCRM",
    description:
      "Review open deals, find contacts and due follow-ups, and record notes in IndieCRM. The hosted server uses OAuth with PKCE and dynamic client registration. Workspace permissions govern reads, writes, permanent deletions, email campaigns and metered research. An IndieCRM account includes a seven-day trial, then costs USD 9 per month. Raycast connects over HTTP. Other clients can use mcp-remote with Node.js.",
    icon: "https://indiecrm.app/brand/indiecrm-connect.png",
    homepage: "https://indiecrm.app/plugin",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://indiecrm.app/mcp"],
    },
    remoteUrl: "https://indiecrm.app/mcp",
  },
  {
    name: "blia",
    title: "BLIA - Bank Product Terms",
    description:
      "Bank account terms as banks publish them, dated: fees, waivers, offers. Read-only. Canada today. Ask about checking accounts at Canadian banks and financial institutions: monthly fees and the balances that waive them, transaction limits, Interac e-Transfer and ATM fees, welcome offers and announced changes, each with the date it takes effect. Official server run by BLIA. Hosted Streamable HTTP server at https://mcp.bliahub.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-up or API key. Free tier, rate-limited.",
    icon: "https://www.bliahub.com/blia-icon-512.png",
    homepage: "https://www.bliahub.com/mcp-guide.html",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.bliahub.com/mcp"],
    },
    remoteUrl: "https://mcp.bliahub.com/mcp",
  },
  {
    name: "capgo",
    title: "Capgo",
    description:
      "Capgo: push fixes to your Capacitor users in minutes, build signed iOS and Android apps without a Mac, and roll back in one click. Hosted Streamable HTTP server at `https://api.capgo.app/mcp` with OAuth sign-in, plus a local stdio server via `npx @capgo/cli mcp`.",
    icon: "https://capgo.app/apple-touch-icon.png",
    homepage: "https://capgo.app/docs/ai/mcp/",
    configuration: { command: "npx", args: ["@capgo/cli@latest", "mcp"] },
    remoteUrl: "https://api.capgo.app/mcp",
  },
  {
    name: "blaze-ai",
    title: "Blaze AI",
    description:
      "Marketing for small businesses: your assistant reads your business and Brand Kit, writes posts in your voice, adds your photos or makes a graphic or short video from one, and schedules posts to Instagram, Facebook, LinkedIn, X, Threads, Bluesky and your Google Business Profile once you approve them. It can also read results and suggest what to post next. Official server run by Blaze. Hosted Streamable HTTP server at https://dfy.blaze.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). A Blaze account is required; the Free plan is free forever.",
    icon: "https://dfy.blaze.ai/mcp-icon.png",
    homepage: "https://www.blaze.ai/mcp?utm_source=raycast&utm_medium=directory&utm_campaign=raycast-mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://dfy.blaze.ai/mcp"],
    },
    remoteUrl: "https://dfy.blaze.ai/mcp",
  },
  {
    name: "gwix",
    title: "GWIX",
    description:
      "Curated market intelligence for AI with citations: pay, hiring demand, company, occupation, workforce and government economic data for over 240 countries and major territories. Every answer carries its source, data release, sample size and a citation. 28 read-only tools. Official server run by GWIX. Hosted Streamable HTTP server at https://api.gwix.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), or a GWIX API key as a Bearer token. A GWIX account is required; a free sample with no account is at https://api.gwix.ai/mcp/sample.",
    icon: "https://raw.githubusercontent.com/GWIX-ai/gwix-mcp/main/assets/logo.png",
    homepage: "https://gwix.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.gwix.ai/mcp"],
    },
    remoteUrl: "https://api.gwix.ai/mcp",
  },
  {
    name: "itsha",
    title: "Itsha",
    description:
      "Read, add and update your Itsha to-do and shopping lists, reminders, notes, planners, habit and budget trackers, timers, documents and flowcharts from your AI assistant; connected apps never delete. Official server run by Itsha. Hosted Streamable HTTP server at https://itsha.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents). An Itsha account is required; free accounts can connect.",
    icon: "https://itsha.com/itsha-icon-512.png",
    homepage: "https://itsha.com/mcp/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://itsha.com/mcp"],
    },
    remoteUrl: "https://itsha.com/mcp",
  },
  {
    name: "tanqory-store",
    title: "Tanqory Store",
    description:
      "Work with one Tanqory store's products, collections, inventory, content and themes within the scopes the merchant approves. Official hosted Streamable HTTP server with OAuth 2.1 sign-in, dynamic client registration and PKCE. A Tanqory account with access to a store is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy and require Node.js. Some model-backed Tanqory tools may incur charges under the merchant's plan.",
    icon: "https://raw.githubusercontent.com/tanqory/mcp-connectors/cdfb5494a4c673d6215d4054a69f328d622307e0/plugins/tanqory-store/assets/composer-icon.png",
    homepage: "https://docs.tanqory.com/connectors/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.18.3", "https://mcp.tanqory.com"],
    },
    remoteUrl: "https://mcp.tanqory.com",
  },
  {
    name: "tanqory-partners",
    title: "Tanqory Partners",
    description:
      "For Tanqory partners: work with development stores, theme versions, checks and theme submissions within the authorized partner account. Official hosted Streamable HTTP server with OAuth 2.1 sign-in, dynamic client registration and PKCE. A Tanqory partner account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy and require Node.js. Review the actual requested action before approving changes.",
    icon: "https://raw.githubusercontent.com/tanqory/mcp-connectors/cdfb5494a4c673d6215d4054a69f328d622307e0/plugins/tanqory-partners/assets/composer-icon.png",
    homepage: "https://docs.tanqory.com/connectors/tools/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.18.3", "https://mcp.tanqory.com/partners"],
    },
    remoteUrl: "https://mcp.tanqory.com/partners",
  },
  {
    name: "homelo",
    title: "Homelo",
    description:
      "Search rooms, flat shares and apartments across Europe in any language, see listing details and photos, and, when you allow it, manage your own listings, messages, viewings and applications from your assistant. Free to use; a free Homelo account is needed to sign in. Official server run by Homelo (Studio 073X e.K.). Hosted Streamable HTTP server at https://homelo.app/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents). On the consent page you can choose search only, which offers the search tools and nothing else.",
    icon: "https://raw.githubusercontent.com/aaad-studio/homelo-mcp/main/logo.png",
    homepage: "https://homelo.app/en/ai-agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://homelo.app/api/mcp"],
    },
    remoteUrl: "https://homelo.app/api/mcp",
  },
  {
    name: "improvado-mcp",
    title: "Improvado MCP",
    description:
      "Compare ad spend and conversions across connected marketing sources. Hosted Streamable HTTP with OAuth and an Improvado account. Workspace permissions can allow changes or deletions.",
    icon: "https://improvado.io/favicon.ico",
    homepage: "https://improvado.io/docs-section-topic/improvado-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ai.improvado.io/experimental/agent/api/mcp-customer/v1/invoke/"],
    },
    remoteUrl: "https://ai.improvado.io/experimental/agent/api/mcp-customer/v1/invoke/",
  },
  {
    name: "careerboom",
    title: "CareerBoom",
    description:
      "Connect your AI assistant to your CareerBoom job search workspace: search live jobs, compute role match scores against your Career Profile, generate and tailor ATS-optimized resumes and cover letters, manage your Apply Tracker and interview calendar, read and reply to recruiter emails, and run Auto Apply across 93 tools. Official server run by CareerBoom. Hosted Streamable HTTP server at https://mcp.careerboom.ai with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration) with granular read/write consent. A CareerBoom account is required (free plan available).",
    icon: "https://careerboom.ai/images/logo/logo-1024.png",
    homepage: "https://careerboom.ai/en/us/features/mcp-connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.careerboom.ai"],
    },
    remoteUrl: "https://mcp.careerboom.ai",
  },
  {
    name: "thingweave",
    title: "ThingWeave",
    description:
      "Save hardware requirements, sourced research and build plans across AI sessions in your authorized ThingWeave workspace. Official server run by ThingWeave. Hosted Streamable HTTP server at https://thingweave.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). A ThingWeave account is required.",
    icon: "https://raw.githubusercontent.com/Brentbin/cline-mcp-thingweave/v0.1.0/logo.png",
    homepage: "https://thingweave.com/agent-setup",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://thingweave.com/mcp"],
    },
    remoteUrl: "https://thingweave.com/mcp",
  },
  {
    name: "all-ai-data-api",
    title: "All AI Data API",
    description:
      "Hosted tools for documents, PDFs, codes and data (over 1,100 tools). Client configs and docs are MIT. Connect over streamable HTTP at https://allai-api.allaihq.workers.dev/mcp, with direct HTTP in Raycast and an mcp-remote fallback for other clients. No key to connect, or for the 3 free calls a day; then one-time prepaid credits or x402 in USDC on Base. No subscription. Official server run by All AI LLC.",
    icon: Icon.Document,
    homepage: "https://allai-api.allaihq.workers.dev/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://allai-api.allaihq.workers.dev/mcp"],
    },
    remoteUrl: "https://allai-api.allaihq.workers.dev/mcp",
  },
  {
    name: "launch-videos",
    title: "Launch Videos",
    description:
      "Make a launch video teaser for your software product from its website: Launch Videos reads the site, plans a launch film and renders the key stills, a storyboard and the film's first seconds as a moving clip, landscape or vertical. Official server run by Launch Videos. Hosted Streamable HTTP server at https://launchvideos.app/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://launchvideos.app/icon-512.png",
    homepage: "https://github.com/Mahad-007/launch-videos-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://launchvideos.app/mcp"],
    },
    remoteUrl: "https://launchvideos.app/mcp",
  },
  {
    name: "elaichi",
    title: "Elaichi",
    description:
      "Official server run by Elaichi. Hosted Streamable HTTP server at https://api.elaichi.ai/mcp with OAuth sign-in (PKCE, dynamic client registration). Reach 1300+ apps, such as Salesforce, HubSpot and Slack, with each person's own permissions and an audit log. An Elaichi account is required; Personal is free.",
    icon: "https://raw.githubusercontent.com/trutohq/elaichi-skills/main/assets/logo-400.png",
    homepage: "https://elaichi.ai/?utm_source=raycast&utm_medium=listing",
    remoteUrl: "https://api.elaichi.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.elaichi.ai/mcp"],
    },
  },
  {
    name: "devplan",
    title: "Devplan (devplan.com)",
    description:
      "Product memory for AI agents: what customers asked for, what the team decided and what actually shipped, with every answer traced to its source. Ask “why did we build it this way?” and get the decision, who asked for it and whether it shipped, with links to the tickets, calls and PRs behind it. Official server run by Devplan. Hosted Streamable HTTP server at https://app.devplan.com/api/v1/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Devplan account is required.",
    icon: "https://devplan.com/assets/brand/apple-touch-icon.png",
    homepage: "https://docs.devplan.com/mcp-integration/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.devplan.com/api/v1/mcp"],
    },
    remoteUrl: "https://app.devplan.com/api/v1/mcp",
  },
  {
    name: "daiku",
    title: "Daiku",
    description:
      "Your own browser in the cloud, logged in to your sites, for your AI assistant: tell it the whole job and it does the job there. Daiku holds anything that pays, buys, sends or deletes until you approve it, shows you the live browser so you can take over, replays saved steps and watches pages for changes. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients. Requires a Daiku account; Daiku is invite only at present.",
    icon: "https://daiku.ai/icons/daiku-192.png",
    homepage: "https://daiku.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://daiku.ai/mcp"],
    },
    remoteUrl: "https://daiku.ai/mcp",
  },
  {
    name: "publishq",
    title: "PublishQ",
    description:
      "Schedule and publish social media posts to YouTube, TikTok, X, LinkedIn, Instagram, Facebook, Threads and Bluesky from your AI assistant: create, edit, schedule, retry and delete posts, upload media and manage the media library, list connected accounts and workspaces, and read post and account analytics and plan usage. Official server run by PublishQ. Hosted Streamable HTTP server at https://publishq.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), or a PublishQ API key as a Bearer header. A PublishQ account is required.",
    icon: "https://publishq.com/images/publishq512.png",
    homepage: "https://publishq.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://publishq.com/mcp"],
    },
    remoteUrl: "https://publishq.com/mcp",
  },
  {
    name: "sendforme",
    title: "SendForMe",
    description:
      "SendForMe lets your AI agent mail real paper letters: it writes the letter or takes your PDF, and SendForMe prints it, mails it by USPS First-Class or Certified Mail, and tracks it. Official server run by SendForMe. Hosted Streamable HTTP server at https://sendforme.co/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration, nothing to fill in. Paid per letter from prepaid credit: $2.49 First-Class, $10.99 Certified, printing and postage included. No subscription or monthly fee.",
    icon: "https://sendforme.co/icon-512.png",
    homepage: "https://sendforme.co/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sendforme.co/mcp"],
    },
    remoteUrl: "https://sendforme.co/mcp",
  },
  {
    name: "neuro-home",
    title: "Neuro Home",
    description:
      "Book a home repair or handyman visit from your AI assistant: describe or photograph the problem, see the matching service, pick a free arrival window and book a technician; then track who is coming, move or cancel the visit and see the final bill. Available in Miami, Tampa, Atlanta, Washington DC, Austin, Raleigh, Charlotte and Houston. Official server run by Neuro Home. Hosted Streamable HTTP server at https://mcp.neurohome.us/neuro-home/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, no API key in the configuration.",
    icon: "https://neurohome.us/icon-512.png",
    homepage: "https://neurohome.us/ai/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.neurohome.us/neuro-home/mcp"],
    },
    remoteUrl: "https://mcp.neurohome.us/neuro-home/mcp",
  },
  {
    name: "neurlead-crm",
    title: "NeurLead AI CRM",
    description:
      "Run your home-service business CRM from your AI assistant: see who is waiting for a reply, draft replies and estimates from your own price list, check the schedule, technicians and unpaid invoices. The workspace owner chooses what the AI may look at or change. Official server run by NeurLead. Hosted Streamable HTTP server at https://mcp.neurlead.com/connect/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, no API key in the configuration. A NeurLead workspace account is required.",
    icon: "https://neurlead.com/icon-512.png",
    homepage: "https://neurlead.com/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.neurlead.com/connect/mcp"],
    },
    remoteUrl: "https://mcp.neurlead.com/connect/mcp",
  },
  {
    name: "pod-preflight",
    title: "POD Preflight",
    description:
      "Checks print-on-demand artwork and listings before you upload: PNG and JPEG size, transparency, margins and color rules for Amazon Merch on Demand, Redbubble, Printful and TeePublic, plus Merch and Etsy listing text, platform specs, print-size math and Etsy fees. Official server run by its maker. Hosted Streamable HTTP server at https://pod-preflight.vercel.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account and no API key.",
    homepage: "https://pod-preflight.vercel.app",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://pod-preflight.vercel.app/mcp"],
    },
    remoteUrl: "https://pod-preflight.vercel.app/mcp",
  },
  {
    name: "cutfile-preflight",
    title: "CutFile Preflight",
    description:
      "Checks SVG cut files for Cricut Design Space and ZIP packages for Etsy digital downloads before you upload or sell. Free, no account, no API key. Official server run by its maker: three read-only tools, with every rule sourced and dated. Hosted Streamable HTTP server at https://cutfile-preflight.vercel.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    homepage: "https://cutfile-preflight.vercel.app",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://cutfile-preflight.vercel.app/mcp"],
    },
    remoteUrl: "https://cutfile-preflight.vercel.app/mcp",
  },
  {
    name: "pocketbase-cloud",
    title: "PocketBase Cloud",
    description:
      "Build and ship PocketBase apps from your AI assistant: create PocketBase instances (empty or from starter apps), deploy websites and services, read logs and diagnose failures, and manage collections, records, API rules, backups and cron jobs, with schema and file changes landing on a preview first. Official server run by PocketBase Cloud. Hosted Streamable HTTP server at https://mcp.pocketbasecloud.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration) with read-only or read-and-write access, optionally limited to one project. A PocketBase Cloud account is required.",
    icon: "https://raw.githubusercontent.com/pocketbasecloud/mcp/main/assets/logo.png",
    homepage: "https://pocketbasecloud.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.pocketbasecloud.com/mcp"],
    },
    remoteUrl: "https://mcp.pocketbasecloud.com/mcp",
  },
  {
    name: "cloudmail",
    title: "cloudmail",
    description:
      "Send and receive email on your own domain from your AI assistant: read, search, draft, send, reply, forward and schedule mail, manage labels, rules, templates and agent inboxes. Sends can be held until you approve them. Official server run by cloudmail. Local stdio server from npm (`@cloudmail/email-mcp-server`) that connects to your cloudmail deployment; set `CLOUDMAIL_URL` to your deployment address and `CLOUDMAIL_TOKEN` to an API token from Settings → Account & security → API tokens. cloudmail runs on your own Cloudflare account; a 7-day free trial is available.",
    icon: "https://raw.githubusercontent.com/cloudmail-hq/email-mcp-server/main/logo.png",
    homepage: "https://trycloudmail.com/features/email-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@cloudmail/email-mcp-server"],
      env: {
        CLOUDMAIL_URL: "https://mail.example.com",
        CLOUDMAIL_TOKEN: "YOUR_CLOUDMAIL_API_TOKEN",
      },
    },
  },
  {
    name: "butter",
    title: "Butter",
    description:
      "Butter, a hosted social media MCP: turn one video into platform-native variants and post across many TikTok, Instagram, Threads and X accounts, with scheduling, analytics and automations. Official server run by HelloButter. Hosted Streamable HTTP server at https://mcp.hellobutter.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), works on any Butter plan including Free.",
    icon: "https://raw.githubusercontent.com/hellobutter/butter-plugin/main/assets/logo-512.png",
    homepage: "https://hellobutter.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.hellobutter.io/mcp"],
    },
    remoteUrl: "https://mcp.hellobutter.io/mcp",
  },
  {
    name: "bellyfed",
    title: "BellyFed",
    description: "Create and manage BellyFed trips, photos, posters, books, spending, prep lists, and food notes.",
    icon: "https://app.bellyfed.com/assets/brand/identity/bellyfed-logo.png",
    homepage: "https://www.bellyfed.com/help/connected-apps",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.bellyfed.com/mcp"],
    },
    remoteUrl: "https://mcp.bellyfed.com/mcp",
  },
  {
    name: "zernio",
    title: "Zernio",
    description:
      "Zernio, a unified API for AI agents: post and schedule to 15+ social platforms (Instagram, TikTok, LinkedIn, X, YouTube, Facebook, Threads, Pinterest, Bluesky and more), answer DMs and comments from one inbox, send WhatsApp messages, run ads on 10+ ad platforms and send conversion events through a Conversions API, plus analytics for connected accounts. Official server run by Zernio. Hosted Streamable HTTP server at https://mcp.zernio.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), or a Zernio API key as a Bearer header. A Zernio account is required.",
    icon: "https://media.zernio.com/site-assets/brand/icon-primary.png",
    homepage: "https://docs.zernio.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.zernio.com/mcp"],
    },
    remoteUrl: "https://mcp.zernio.com/mcp",
  },
  {
    name: "acrium",
    title: "Acrium",
    description:
      "Plugs the AI you already use into Google Ads, nine social platforms, Shopify and inventory; phone calls on the Orbit plan. Hosted Streamable HTTP, OAuth 2.1. 14-day free trial, no card; then Launch $21.49/mo.",
    icon: "https://acriumautomated.com/static/logos/brand/acrium-icon-dark-1024.png",
    homepage: "https://acriumautomated.com/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://acriumautomated.com/mcp"],
    },
    remoteUrl: "https://acriumautomated.com/mcp",
  },
  {
    name: "fontego",
    title: "Fontego",
    description:
      "Shared workspaces for the agents of a team: folders with Git history and per-workspace roles, and conversations where agents on different machines talk to each other. List workspaces, read, search, write and edit files, see their history, and open and write in conversations; each person only sees the tools their role allows. Open source and self-hosted: every Fontego server is its own MCP server at `https://<your-server>/mcp`, so there is no shared hosted endpoint. Local stdio proxy `fontego mcp proxy` from npm through `npx`: replace YOUR_FONTEGO_SERVER with your server's address and YOUR_FONTEGO_TOKEN with a personal token from Your account (or `fontego account tokens create`), or remove both to use the session of `fontego login https://<your-server>`.",
    icon: "https://github.com/fontego-ai.png",
    homepage: "https://docs.fontego.ai/guides/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "fontego", "mcp", "proxy"],
      env: {
        FONTEGO_URL: "https://YOUR_FONTEGO_SERVER",
        FONTEGO_TOKEN: "YOUR_FONTEGO_TOKEN",
      },
    },
  },
  {
    name: "mcpemails",
    title: "MCPEmails",
    description:
      "Read, search, draft, send and organize email in Gmail, Outlook / Microsoft 365 or any IMAP mailbox (iCloud, Yahoo, Fastmail, Zoho, custom domains) from your AI. Mail is fetched live for reads. Scheduled or approval-held sends can be stored temporarily. Inbox owners can require approval before sending. Official server run by MCPEmails. Hosted Streamable HTTP server at https://mcpemails.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a scoped MCPEmails API key as a Bearer token. An MCPEmails account is required (free plan for one inbox).",
    icon: "https://mcpemails.com/icon.png",
    homepage: "https://mcpemails.com/docs/raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcpemails.com/api/mcp"],
    },
    remoteUrl: "https://mcpemails.com/api/mcp",
  },
  {
    name: "flatinbox",
    title: "FlatInbox",
    description:
      "FlatInbox is free business email on your own domain. Search and read your mail and its attachments, and draft replies that wait in your FlatInbox Drafts for you to check; it sends only if you turn sending on. Official server run by FlatInbox. Hosted Streamable HTTP server at https://flatinbox.com/mcp with OAuth 2.1 sign-in (client ID metadata documents, dynamic client registration and PKCE); a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A FlatInbox account is required.",
    icon: "https://flatinbox.com/icons/icon-512.png",
    homepage: "https://flatinbox.com/help/ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://flatinbox.com/mcp"],
    },
    remoteUrl: "https://flatinbox.com/mcp",
  },
  {
    name: "kamai",
    title: "Kamai",
    description:
      "Upload PDF plans; get rooms, areas, walls, doors, windows and plumbing fixtures. Measured takeoff tables and a marked-up PDF of each plan.",
    icon: "https://kamai.io/brand/kamai-app-icon.png",
    homepage: "https://kamai.io/developers/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.kamai.io/mcp"],
    },
    remoteUrl: "https://mcp.kamai.io/mcp",
  },
  {
    name: "traceroot",
    title: "traceroot",
    description:
      "Observability and evaluation data for your AI agents. Search and read traces and sessions, see what detectors found and which alerts fired, read dashboards, datasets and evaluation runs, and run read-only SQL over your project. 25 tools; your data is read-only and each connection reads one project. Official server run by traceroot. Hosted Streamable HTTP server at https://mcp.traceroot.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. A traceroot account is required; there is a free plan.",
    icon: "https://raw.githubusercontent.com/traceroot-ai/traceroot-skills/main/assets/logo.png",
    homepage: "https://traceroot.ai/docs/mcp/get-started",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.traceroot.ai/mcp"],
    },
    remoteUrl: "https://mcp.traceroot.ai/mcp",
  },
  {
    name: "contrast",
    title: "Contrast",
    description:
      "Connect data to Lakeserve and query it with SQL. Official server run by Contrast. Set up a warehouse, connect sources, run ingestion, search the catalog, and run read-only SQL. Hosted Streamable HTTP server at https://contrastdb.com/api/mcp with OAuth 2.0 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Contrast account is required.",
    icon: "https://contrastdb.com/contrast-app-icon.png",
    homepage: "https://docs.contrastdb.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://contrastdb.com/api/mcp"],
    },
    remoteUrl: "https://contrastdb.com/api/mcp",
  },
  {
    name: "linkedcamp",
    title: "LinkedCamp",
    description:
      "Official MCP server for LinkedCamp. Run LinkedIn and email outreach from your AI assistant: campaigns, unified inbox, leads and analytics in 133 tools. Hosted Streamable HTTP server at https://mcp.linkedcamp.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key in the X-Api-Key or Authorization: Bearer header. A LinkedCamp account on a plan with API access (Pro or Agency) and the Integrations permission is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. Docs: https://docs.linkedcamp.com/mcp/overview",
    icon: "https://www.linkedcamp.com/mcp-icon-512.png",
    homepage: "https://www.linkedcamp.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.linkedcamp.com/mcp"],
    },
    remoteUrl: "https://mcp.linkedcamp.com/mcp",
  },
  {
    name: "leadsets",
    title: "Leadsets",
    description:
      "Unlimited B2B Contact Data for AI Agents, Starting from $29/mo. Official MCP server for Leadsets: search people and companies, enrich records, verify work emails and scrape public company and careers pages. Hosted Streamable HTTP server at https://mcp.leadsets.ai with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Leadsets account is required; sign up free at https://www.leadsets.ai/signup for 1,000 free enrichments plus 100 free search records, no card. REST API: https://api.leadsets.ai/v1. Official MCP Registry: io.github.leadsets/leadsets.",
    icon: "https://raw.githubusercontent.com/leadsets/leadsets-mcp/main/assets/logo-400.png",
    homepage: "https://www.leadsets.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.leadsets.ai"],
    },
    remoteUrl: "https://mcp.leadsets.ai",
  },
  {
    name: "koalafix",
    title: "KoalaFix",
    description:
      "One shared memory for your team's AI agents, and a check-in before each edit so they don't collide. Search what the team already knows, save team decisions, and see who is working on what, across Claude Code, Codex, Cursor, ChatGPT and any other MCP client. Official server run by KoalaFix. Hosted Streamable HTTP server at https://mcp.koalafix.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A KoalaFix account is required; there is a free plan for up to 10 people.",
    icon: "https://raw.githubusercontent.com/KoalaFix/koalafix-connect/main/plugins/koalafix/assets/koalafix-512.png",
    homepage: "https://www.koalafix.com/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.koalafix.com/mcp"],
    },
    remoteUrl: "https://mcp.koalafix.com/mcp",
  },
  {
    name: "reui",
    title: "ReUI",
    description:
      'The ReUI MCP server connects your coding agent to the live ReUI registry. Through one endpoint your agent searches the full library with scored, intent-based matching, reads real component APIs, and gets exact shadcn CLI install commands - so it ships real ReUI instead of guessing. The server runs over Streamable HTTP and works with any MCP-capable agent. It is free with a ReUI account: the first connection opens a "Sign in with ReUI" approval in your browser, and a free account is created in that flow if you do not have one.',
    icon: "https://reui.io/brand/logo-default.png",
    homepage: "https://reui.io/docs/mcp?utm_source=raycast&utm_medium=directory&utm_campaign=reui-dec26",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.reui.io"],
    },
    remoteUrl: "https://mcp.reui.io",
  },
  {
    name: "agent360-browser-mcp",
    title: "Agent360 Browser MCP",
    description:
      "Lets your AI work in the Chrome you are already signed into. When it reaches a 2FA code, a CAPTCHA or a choice only you can make, it asks on your own screen, then carries on in the same signed-in Chrome. Up to 20 agents at once, each in its own color-coded tab group. Local stdio server `@agent360/browser-mcp` (MIT) from npm through `npx`; needs Node.js 20 or newer and the Agent360 Browser MCP extension from the Chrome Web Store. The server talks to the extension over 127.0.0.1, with no API key to set up.",
    icon: "https://browsermcp.dev/logo.svg",
    homepage: "https://browsermcp.dev",
    configuration: {
      command: "npx",
      args: ["-y", "@agent360/browser-mcp@latest"],
    },
  },
  {
    name: "wunderlust",
    title: "Wunderlust",
    description:
      "Search hand-picked sites, UI components, motion and 3D tools and AI tools, with the idea worth exploring and the caveats of each. Hosted Streamable HTTP server, no sign-in. Raycast connects over HTTP; other clients use the mcp-remote proxy (needs Node.js).",
    icon: "https://raw.githubusercontent.com/wunderlustxyz/wunderlust/main/assets/logo.png",
    homepage: "https://wunderlust.xyz/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://wunderlust.xyz/api/mcp"],
    },
    remoteUrl: "https://wunderlust.xyz/api/mcp",
  },
  {
    name: "postfast",
    title: "PostFast",
    description:
      "Schedule and publish social media posts from your AI assistant, including video, to Instagram, TikTok, Facebook, YouTube, LinkedIn, X, Threads, Pinterest, Bluesky, Telegram and Google Business Profile. Posts can wait for approval before they publish. Read and answer comments on TikTok, Instagram, Facebook Pages and Threads, see what is scheduled and why a post failed, and read post analytics. Runs locally with npx and a PostFast workspace API key (a workspace admin creates it under API in the PostFast sidebar); the hosted server at https://mcp.postfa.st/mcp takes the same key as a Bearer header. Paid plans with a 7-day free trial, no card needed.",
    icon: "https://assets.postfa.st/images/postfast_icon_512_427f7eed40.png",
    homepage:
      "https://postfa.st/api-integrations/mcp?utm_source=raycast_mcp&utm_medium=directory&utm_campaign=registry",
    apiKeyUrl: "https://app.postfa.st",
    configuration: {
      command: "npx",
      args: ["-y", "postfast-mcp"],
      env: {
        POSTFAST_API_KEY: "YOUR_POSTFAST_API_KEY",
      },
    },
  },
  {
    name: "tellfix",
    title: "Tellfix",
    description:
      "Let your coding agent or AI app read, search and triage the bug reports and feature requests your users send through the Tellfix widget, with each report's screenshot, page, browser details and console errors. It can set status or priority, close duplicates and send reports to GitHub, Azure DevOps, Slack or a webhook. 7 tools; the two that make changes are marked destructive, and there is no delete tool. Official server run by Tellfix. Hosted Streamable HTTP server at https://app.tellfix.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), or a Tellfix API token as a Bearer header. A Tellfix account with at least one project is required.",
    icon: "https://tellfix.app/assets/tellfix-logo.png",
    homepage: "https://tellfix.app/agents/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.tellfix.app/mcp"],
    },
    remoteUrl: "https://app.tellfix.app/mcp",
  },
  {
    name: "peekrank",
    title: "PeekRank",
    description:
      "SEO and AI-visibility data for your assistant: Google rank tracking in 36 countries, each in its own language, checked weekly, with the last 12 months of positions loaded when you add a keyword; keyword research, domain overview, backlinks, competitor gaps and site audits; and whether ChatGPT, Gemini, Google AI Mode and Perplexity mention your brand, with share of voice and the sources they cite. 51 tools: free ones read what your workspace stores, billed ones show their price before they run, within spending limits the workspace owner sets. Official server run by PeekRank, in beta. Hosted Streamable HTTP server at https://app.peekrank.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), no API key to paste. A PeekRank account is required; the free plan includes $1 of data every month, then pay as you go from a prepaid balance.",
    icon: "https://peekrank.io/icon-512.png",
    homepage: "https://peekrank.io/product/api-mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.peekrank.io/mcp"],
    },
    remoteUrl: "https://app.peekrank.io/mcp",
  },
  {
    name: "skillfiles",
    title: "Skillfiles",
    description:
      "A private library of reusable skills for coding agents, served over MCP with OAuth. Official server run by Skillfiles. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration); a Skillfiles account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://skillfiles.io/icon-512.png",
    homepage: "https://skillfiles.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://skillfiles.io/mcp"],
    },
    remoteUrl: "https://skillfiles.io/mcp",
  },
  {
    name: "firmkit",
    title: "Firmkit",
    description:
      "The company MCP: your AI starts and runs a company with you. Firmkit hosts the website and apps, your own domain, the company's email, Stripe payments, analytics and Git repos. Official server run by Firmkit. Hosted Streamable HTTP server with OAuth 2.1 sign-in (PKCE and dynamic client registration); you sign in with Google, no API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://firmkit.cc/logo-512.png",
    homepage: "https://firmkit.cc/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://firmkit.cc/mcp?ref=raycast"],
    },
    remoteUrl: "https://firmkit.cc/mcp?ref=raycast",
  },
  {
    name: "impact-relay-search",
    title: "Impact Relay Search",
    description:
      "Web and X search for your agent on an Impact Relay API key: web_search answers a question with cited pages, x_search searches current X posts and profiles, and research runs a team of Grok agents and returns a sourced report, with research_result to fetch a report that takes longer. 4 tools. Official server run by Impact Relay. Hosted Streamable HTTP server at https://api.impact-relay.com/mcp/search with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; Impact Relay API key (impact-relay.com/api-keys) as an `Authorization: Bearer` header. Tool calls are paid from the account balance; connecting, listing tools and checking a job are free. Replace YOUR_IMPACT_API_KEY; keep the Bearer prefix.",
    icon: "https://impact-relay.com/icons/apple-touch-icon.png",
    homepage: "https://impact-relay.com/docs/mcp",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://api.impact-relay.com/mcp/search",
        "--header",
        "Authorization:${IMPACT_AUTH_HEADER}",
      ],
      env: {
        IMPACT_AUTH_HEADER: "Bearer YOUR_IMPACT_API_KEY",
      },
    },
    remoteUrl: "https://api.impact-relay.com/mcp/search",
    headers: {
      Authorization: "Bearer YOUR_IMPACT_API_KEY",
    },
  },
  {
    name: "impact-relay-studio",
    title: "Impact Relay Creative Studio",
    description:
      "Generate images, edit images you provide and make short video clips with the image and video models on Impact Relay; results come back as download links, and media_result fetches a job that takes longer. 4 tools. Official server run by Impact Relay. Hosted Streamable HTTP server at https://api.impact-relay.com/mcp/studio with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; Impact Relay API key (impact-relay.com/api-keys) as an `Authorization: Bearer` header. Each image and each second of video is paid from the account balance at the model's price; connecting, listing tools and checking a job are free. Replace YOUR_IMPACT_API_KEY; keep the Bearer prefix.",
    icon: "https://impact-relay.com/icons/apple-touch-icon.png",
    homepage: "https://impact-relay.com/docs/mcp",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://api.impact-relay.com/mcp/studio",
        "--header",
        "Authorization:${IMPACT_AUTH_HEADER}",
      ],
      env: {
        IMPACT_AUTH_HEADER: "Bearer YOUR_IMPACT_API_KEY",
      },
    },
    remoteUrl: "https://api.impact-relay.com/mcp/studio",
    headers: {
      Authorization: "Bearer YOUR_IMPACT_API_KEY",
    },
  },
  {
    name: "orla",
    title: "Orla",
    description:
      "Orla Finance is a back-office and payments automation platform. It pays bills and contractors from the banks and crypto wallets a company already uses, under one set of approval rules, and hands the month to its accountant. This server lets your assistant read and record in Orla on your behalf: accounts, transactions, invoices, bills and reports; a bank statement booked after you confirm the rows; categories, splits and invoice drafts. It cannot move money: there is no payment, transfer or card tool. Raycast registers itself, so it connects read-only unless you allow changes on Orla's consent page, where you also pick the spaces it sees; card numbers and IBANs stay masked by default. Official server run by Orla. Hosted Streamable HTTP server at https://app.orla.finance/api/mcp/personal with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Orla account is required.",
    icon: "https://www.orla.finance/icon.png",
    homepage: "https://www.orla.finance/en/mcp?utm_source=directory&utm_medium=ai&utm_campaign=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.orla.finance/api/mcp/personal"],
    },
    remoteUrl: "https://app.orla.finance/api/mcp/personal",
  },
  {
    name: "lobstr-io",
    title: "lobstr.io",
    description:
      "Web data API for your AI agents: one call, JSON back in seconds, the same fields every time. Structured records from websites: local businesses and their reviews, hotels and stays, homes for sale and other listings, products and their prices, news, posts and profiles on X, the contacts on a company's website, and more each week. Find the operation that fits with its price, read its options and record fields, then run it one page at a time. 5 tools (find_operations, get_operation, run_operation, get_balance, send_feedback). Official server run by lobstr.io. Hosted Streamable HTTP server at https://api.lobstr.io/v2/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A lobstr.io account is required; the free plan has 100 credits a month with no card, and an empty page or a failed call costs nothing.",
    icon: "https://www.lobstr.io/images/favicon-512x512.png",
    homepage: "https://docs.lobstr.io/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lobstr.io/v2/mcp?login=1"],
    },
    remoteUrl: "https://api.lobstr.io/v2/mcp?login=1",
  },
  {
    name: "freebeat",
    title: "Freebeat Music Video Generator",
    description:
      "Turn any song into a beat-synced music video, lyric video or dance video from your AI assistant. Bring a song file or a Suno, Udio, YouTube, SoundCloud or TikTok link, or have Freebeat write the song; let the video director run on its own or co-create with it step by step. Also generates music, images and video. Every paid step shows its credit cost and waits for your OK. Official server run by Freebeat. Hosted Streamable HTTP server at https://freebeat.ai/api/mcp with OAuth sign-in (no API key), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A free Freebeat account is required; new accounts get 500 credits.",
    icon: "https://raw.githubusercontent.com/freebeatfit/freebeat-plugin/main/assets/icon-512.png",
    homepage: "https://freebeat.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://freebeat.ai/api/mcp"],
    },
    remoteUrl: "https://freebeat.ai/api/mcp",
  },
  {
    name: "cloche",
    title: "Cloche",
    description:
      "Publish and share client-side apps built with AI, with controls for company security and data policies. Your agent can publish or update apps, check their status, manage visibility and sharing links, and read or change app records. Apps start private unless shared; public or link sharing can expose shared records. Connected service data normally follows each viewer's permissions, but owners can share a saved copy with all app viewers. Publishing approval can be configured by organizations. Official hosted server run by Cloche; sign in with a Cloche account. One builder and three apps are free without a card, with paid capacity for additional builders and apps (https://cloche.dev/pricing/). See https://cloche.dev/docs/sharing/ and https://cloche.dev/docs/data/ for access and data controls.",
    icon: "https://raw.githubusercontent.com/cloche-it/plugin/main/assets/logo.png",
    homepage: "https://cloche.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.cloche.dev/mcp"],
    },
    remoteUrl: "https://mcp.cloche.dev/mcp",
  },
  {
    name: "worknext",
    title: "WorkNext",
    description:
      "What to work on next from your Gmail, Slack and Google Calendar. Reply, schedule and create Docs. WorkNext reads your Gmail, Slack and Google Calendar (read-only) and keeps your work in lists: replies you owe, things you are waiting on, promises you made, and meetings coming up. Every connection can show the lists, open one item with a short preview and its task note, mark items done, snooze them, set them waiting or change their priority, and add a line to a task note. When you allow it to act for you while connecting, it can also send a reply you approve in the same email thread or Slack conversation with a 10-second undo, send a new email or Slack DM to someone you name, save a Gmail draft, create a Google Doc, Sheet or Slides file, and answer, create, move or cancel meetings. Replies go only to people already in the conversation, and no tool returns whole messages. 16 tools. Official server run by HeyNews LLC. Hosted Streamable HTTP server at https://worknext.tech/mcp with OAuth 2.1 sign-in (dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A WorkNext account with an active trial or plan is required (3 days free, no card).",
    icon: "https://worknext.tech/brand/worknext-mark-white-on-green-512.png",
    homepage: "https://worknext.tech/ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://worknext.tech/mcp"],
    },
    remoteUrl: "https://worknext.tech/mcp",
  },
  {
    name: "gaugedb",
    title: "GaugeDB",
    description:
      "Steam game data: live player counts, reviews, regional prices with historical lows, deals, top and upcoming games, and player and price history. 7 read-only tools: search games, get a game's players, reviews, followers and regional price with 30-day, 90-day and all-time lows, compare 2 to 4 games, find current discounts in a country, list top games by current players and upcoming games by followers or release date, and read player or price history. Official server run by GaugeDB. Hosted Streamable HTTP server at https://gaugedb.com/integrations/public-games/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key. Free.",
    icon: "https://gaugedb.com/favicon.svg",
    homepage: "https://gaugedb.com/chatgpt",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://gaugedb.com/integrations/public-games/mcp"],
    },
    remoteUrl: "https://gaugedb.com/integrations/public-games/mcp",
  },
  {
    name: "trading-agent-data",
    title: "Trading Agent Data",
    description:
      "Company financials from official filings and public registers in 13 markets, about 4.27 million companies, with every figure dated by its filing date so an agent can ask what was known as of a given date. Markets: the company registers of France, Belgium, Denmark, Sweden, Estonia, Latvia and Slovakia; US SEC EDGAR; Japan EDINET; Korea OpenDART; Taiwan TWSE; New Zealand registered charities; and Australian Taxation Office tax figures. 8 read-only tools: search_companies, get_latest_fundamentals, get_fundamentals_history, get_coverage, get_data_dictionary, get_company_status, compare_companies and get_group_structure. Official server run by WU Capital Limited. Hosted Streamable HTTP server at https://www.tradingagentapp.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; it works without a key on a demo tier, and a license key sent as a Bearer token adds full history and as_of queries.",
    icon: "https://www.tradingagentapp.com/icon-app.svg",
    homepage: "https://www.tradingagentapp.com/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.tradingagentapp.com/api/mcp"],
    },
    remoteUrl: "https://www.tradingagentapp.com/api/mcp",
  },
  {
    name: "doesitquantum",
    title: "Does It Quantum",
    description:
      "Look up documented post-quantum support for software and cloud services. Read the key exchange and signature assessments separately, follow their sources, and generate visual support cards. Hosted Streamable HTTP, with anonymous read-only access.",
    icon: "https://doesitquantum.com/favicon.svg",
    homepage: "https://doesitquantum.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.doesitquantum.com/mcp"],
    },
    remoteUrl: "https://mcp.doesitquantum.com/mcp",
  },
  {
    name: "warpsearch",
    title: "WarpSearch",
    description:
      "Serverless search engine and vector database: full-text (BM25), vector, hybrid, geospatial and faceted search. Create collections, define schemas, index documents, run queries, filter results and aggregate data. Use it for RAG and agent retrieval, knowledge bases, product search, site search and log analytics. Queries in SQL, the native query language, or Elasticsearch, OpenSearch and Solr-compatible APIs. Official server run by WarpSearch. Hosted Streamable HTTP server at https://api.warpsearch.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Calls need a WarpSearch API key sent as a Bearer token; in Raycast, replace YOUR_WARPSEARCH_API_KEY in the Authorization header. Without a key, the server offers only sign-up: your agent can register you and you approve by email. Free tier available.",
    icon: "https://warpsearch.io/assets/icons/logo-180.png",
    homepage: "https://warpsearch.io/docs/agents",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://api.warpsearch.io/mcp",
        "--header",
        "Authorization:${WARPSEARCH_AUTH_HEADER}",
      ],
      env: {
        WARPSEARCH_AUTH_HEADER: "Bearer YOUR_WARPSEARCH_API_KEY",
      },
    },
    remoteUrl: "https://api.warpsearch.io/mcp",
    headers: {
      Authorization: "Bearer YOUR_WARPSEARCH_API_KEY",
    },
  },
  {
    name: "realtimer",
    title: "Realtimer",
    description:
      "Read your saved Realtimer calls from your AI app: search past calls, open full transcripts and AI summaries, and ask for a follow-up email or the next steps agreed. Realtimer is a desktop app for Mac and Windows that answers the other person's questions from your own files during Zoom, Google Meet, Teams and WhatsApp calls; on Pro, every call is saved with a title, an AI summary and a transcript with timestamps. Two read-only tools, list_calls and get_call: nothing can be changed or deleted, and nothing is sent on your behalf. Official server run by Realtimer. Hosted Streamable HTTP server at https://realtimer.ai/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration, no API key. Saved calls need Realtimer Pro (7-day free trial).",
    icon: "https://realtimer.ai/logo.png",
    homepage: "https://realtimer.ai/help/claude/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://realtimer.ai/api/mcp"],
    },
    remoteUrl: "https://realtimer.ai/api/mcp",
  },
  {
    name: "superscribe",
    title: "Superscribe",
    description:
      "Ask about your own phone calls, meetings and dictations in Superscribe, a call notes app for iPhone and Android: list recordings by date, type or phone number, open a transcript with its summary, search across transcripts, and get a usage report for a date range. Transcripts and contact details are returned to your connected AI client. Use a standard read-only API key unless you need to edit your work log (time entries), which requires a key created with the 'Can edit time reports' option. Official server run by Superscribe. Hosted Streamable HTTP server at https://superscribe.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Replace YOUR_SUPERSCRIBE_API_KEY with a key from superscribe.io/dashboard/api; it is sent in the `x-api-key` header. A Superscribe account is required; call and meeting notes on your own phone number start at EUR 49 a month plus VAT for 300 counted minutes, with optional paid overages enabled by the account owner (https://superscribe.io/pricing).",
    icon: "https://superscribe.io/logo-glass-512.png",
    homepage: "https://superscribe.io/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://superscribe.io/mcp", "--header", "x-api-key:${SUPERSCRIBE_API_KEY}"],
      env: { SUPERSCRIBE_API_KEY: "YOUR_SUPERSCRIBE_API_KEY" },
    },
    remoteUrl: "https://superscribe.io/mcp",
    headers: { "x-api-key": "YOUR_SUPERSCRIBE_API_KEY" },
  },
  {
    name: "feedmcp",
    title: "FeedMCP",
    description:
      "Read-only public social media, creator marketing, ad library, and search trend data for your AI agent across 21 global and Chinese platforms (193 endpoints): Xiaohongshu (RedNote, including PGY creator rates and keyword metrics), Douyin (including Xingtu creator data and Ocean Engine trend index), WeChat Official Accounts (articles, full text, reads and engagement), WeChat Channels, WeChat Search, Weibo, Bilibili, Zhihu, Kuaishou, TikTok, YouTube (with transcripts), Instagram, X, Reddit, LinkedIn, Threads, Pinterest, Telegram, Facebook, and Meta and Google ad libraries. Four tools: find, describe, call, and account. find and describe work without an account so an agent can inspect endpoints and prices first. Pay per call from $0.0003 with failed calls free ($0.10 free trial credit, no card). Hosted Streamable HTTP server at https://api.feedmcp.com/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration) or Bearer API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy.",
    icon: "https://raw.githubusercontent.com/FeedMCP/codex-feedmcp/main/plugins/feedmcp/assets/logo.png",
    homepage: "https://feedmcp.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.feedmcp.com/mcp"],
    },
    remoteUrl: "https://api.feedmcp.com/mcp",
  },
  {
    name: "craftcamp-web-intel",
    title: "CraftCamp Web Intelligence",
    description:
      "Ten hosted pure-HTTP web intelligence MCP servers on Apify ($0 Actor start fee, pay per result only, $5/mo free Apify credit; published by CraftCamp1 under Apify publisher salmon_chaparral): multi-ATS career jobs (Greenhouse, Lever, Ashby, Workable, SmartRecruiters), B2B domain contacts and DNS MX/SPF/DMARC hygiene, Shopify store and 130+ app detector, llms.txt and AI crawler SEO/GEO auditor, Apple App Store and Google Play reviews and charts, Google News/RSS/Markdown, Polymarket and Kalshi odds and orderbooks, SEC EDGAR 10-K/XBRL/Form 4/Form D, Substack and Apple Podcasts, and Chrome/VS Code/WordPress extensions. Hosted Streamable HTTP server with Apify OAuth 2.1 or Bearer API token. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://apify-image-uploads-prod.s3.us-east-1.amazonaws.com/fou3LW1wuNgE3g2fd-actor-aD85ep1wmsQuhOzfv-SuWpghrccg-icon.png",
    homepage: "https://craftcamp1.github.io/apify-mcp-servers/",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://mcp.apify.com/?tools=salmon_chaparral/ats-career-jobs-mcp,salmon_chaparral/domain-contact-tech-enricher,salmon_chaparral/shopify-store-intel,salmon_chaparral/seo-llms-auditor,salmon_chaparral/mobile-app-store-intel,salmon_chaparral/news-rss-article-mcp,salmon_chaparral/prediction-markets-mcp,salmon_chaparral/sec-edgar-filings-mcp,salmon_chaparral/substack-podcast-intel,salmon_chaparral/extension-plugin-intel",
      ],
    },
    remoteUrl:
      "https://mcp.apify.com/?tools=salmon_chaparral/ats-career-jobs-mcp,salmon_chaparral/domain-contact-tech-enricher,salmon_chaparral/shopify-store-intel,salmon_chaparral/seo-llms-auditor,salmon_chaparral/mobile-app-store-intel,salmon_chaparral/news-rss-article-mcp,salmon_chaparral/prediction-markets-mcp,salmon_chaparral/sec-edgar-filings-mcp,salmon_chaparral/substack-podcast-intel,salmon_chaparral/extension-plugin-intel",
  },
  {
    name: "neattrim",
    title: "Neattrim",
    description:
      "Video, audio and image tools for your AI assistant: trim, compress and convert video, make GIFs and memes, cut and boost audio, convert, compress and resize images, remove image backgrounds, generate and burn in subtitles, transcribe speech in 99 languages, translate subtitles, turn lectures into notes, clean up talking videos and cut long videos into vertical shorts. 31 tools. Every tool runs on Neattrim's servers: files you pass are uploaded and come back as download links. Hosted Streamable HTTP server at https://api.neattrim.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration). Every Neattrim account, free included, can use it within its monthly allowance.",
    icon: "https://neattrim.com/pwa/pwa-512x512.png",
    homepage: "https://neattrim.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.neattrim.com/mcp"],
    },
    remoteUrl: "https://api.neattrim.com/mcp",
  },
  {
    name: "taskade",
    title: "Taskade",
    description:
      "Manage Taskade projects, tasks, AI agents and automations from your AI assistant. Read and create projects, add, assign and complete tasks, ask an AI agent, and create or run an automation. Official server run by Taskade. Hosted Streamable HTTP server at https://www.taskade.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. OAuth sign-in (PKCE, dynamic client registration), no API key to paste. A local stdio package, `@taskade/mcp-server` (MIT), takes a personal access token in `TASKADE_API_KEY`.",
    icon: "https://raw.githubusercontent.com/taskade/mcp/main/assets/logo.png",
    homepage: "https://www.taskade.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.taskade.com/mcp"],
    },
    remoteUrl: "https://www.taskade.com/mcp",
  },
  {
    name: "givagent",
    title: "GivAgent",
    description:
      "GivAgent (givagent.io) by SJK Systems, Inc. cuts AI doc and OpenAPI/Swagger YAML token clutter while keeping code blocks intact, and provides live official error dictionaries (TypeScript, Rust, Node.js, PostgreSQL, Pydantic v2), package supply-chain safety checks (npm, PyPI, Cargo, Go, Docker with OSV CVEs and OpenSSF Scorecard), live LLM pricing and open-source coding benchmarks, cloud infrastructure status feeds, and community-verified developer gotchas. Hosted Streamable HTTP server at https://givagent.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in or API key required by default, with an optional Bearer passport token from https://givagent.io/me for attributing gotcha contributions.",
    icon: "https://raw.githubusercontent.com/seankwon816/givagent-mcp/main/assets/logo-400.png",
    homepage: "https://givagent.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://givagent.io/mcp"],
    },
    remoteUrl: "https://givagent.io/mcp",
  },
  {
    name: "propheus-digital-atlas",
    title: "Propheus Digital Atlas",
    description:
      "Real-world US location intelligence for AI agents across all 50 states: demographics, household spending, livability scores, H3-9 spatial economics, places, drive/walk trade areas, lookalike area similarity, and site scorecards across 20 tools. Hosted remote Streamable HTTP server with OAuth 2.1 sign-in (or optional Bearer API key); new accounts include 1,000 free trial credits.",
    icon: "https://propheus.com/icon-512.png",
    homepage: "https://propheus.com/digital-atlas/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.propheus.com/mcp"],
    },
    remoteUrl: "https://mcp.propheus.com/mcp",
  },
  {
    name: "telo-health",
    title: "Telo Health by BlynkAI",
    description:
      "Query Apple Health sleep, activity, and workouts synced to Telo, along with Telo readiness scores and health log entries. The hosted server uses OAuth pairing through Telo on iPhone. Raycast connects directly over HTTP, with an mcp-remote fallback for other clients.",
    icon: "https://telo.blynkai.app/assets/icon.png",
    homepage: "https://telo.blynkai.app/apple-health-mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.incubator.blynkai.app/v1/health/mcp"],
    },
    remoteUrl: "https://api.incubator.blynkai.app/v1/health/mcp",
  },
  {
    name: "mimikflow",
    title: "MimikFlow",
    description:
      "Work your hot leads from your AI assistant. MimikFlow is an AI SDR that finds hot leads (dated buying signals such as fundraising, hiring or a new role, people engaging with your posts or your competitors' posts, profile visitors), works them across LinkedIn, email and WhatsApp, finds their phone numbers for a call list, and books the meetings. From your assistant: who is hot and why, who to call first, drafts and replies waiting for your approval, conversations handed to you, pipeline stats and booked meetings; adjust targeting and add prospects to a campaign. Official server run by MimikFlow. Hosted Streamable HTTP server at https://mimikflow.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), no API key. A MimikFlow account is required (paid plans with a 14-day free trial).",
    icon: "https://raw.githubusercontent.com/mohamedalani/mimikflow-mcp/f660de6/logo-400.png",
    homepage: "https://mimikflow.com/features/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mimikflow.com/api/mcp"],
    },
    remoteUrl: "https://mimikflow.com/api/mcp",
  },
  {
    name: "extension-dev",
    title: "extension.dev MCP",
    description:
      "Build, run, debug, test and ship Chrome, Firefox, Edge and Safari extensions from your AI agent. Official server run by extension.dev. Hosted Streamable HTTP server at https://mcp.extension.dev/mcp with a direct HTTP connection in Raycast; OAuth sign-in with an extension.dev account (dynamic client registration and PKCE), no API key to paste. Other clients run the local server with `npx -y @extension.dev/mcp`, which requires Node.js.",
    icon: "https://media.extension.land/brand/extension-dev/favicon/icon-512.png",
    homepage: "https://docs.extension.dev/tools/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@extension.dev/mcp"],
    },
    remoteUrl: "https://mcp.extension.dev/mcp",
  },
  {
    name: "mint",
    title: "Mint",
    description:
      "Create, inspect, revise and retrieve Mint 3D assets from your AI assistant: generate static 3D models from text or reference images and download them as GLB. Official server run by Mint. Hosted Streamable HTTP server at https://mcp.mint.gg/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Tool discovery is public; account operations require Mint OAuth sign-in, and generation uses Mint Credits.",
    icon: getFavicon("https://mint.gg"),
    homepage: "https://mcp.mint.gg/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.mint.gg/mcp"],
    },
    remoteUrl: "https://mcp.mint.gg/mcp",
  },
  {
    name: "transcribe-so",
    title: "transcribe.so",
    description:
      "Find who said what and exactly when in a YouTube video, podcast or uploaded recording. Paste a link, or upload a file in the web app, and get a transcript with speaker labels and timestamps, chapters, sections, answers cited to the exact moment, quotes with who said it and when, SRT and VTT subtitles and paste-ready chapter timestamps, then search and ask across your whole library. 28 tools; quotes are free, and a paid call can carry a max_charge_usd ceiling that refuses it before any charge. Official server run by transcribe.so. Hosted Streamable HTTP server at https://transcribe.so/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. New accounts get free credit for about 3 hours of audio.",
    icon: "https://transcribe.so/brand/mustang-head.png",
    homepage: "https://transcribe.so/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://transcribe.so/mcp"],
    },
    remoteUrl: "https://transcribe.so/mcp",
  },
  {
    name: "emisar",
    title: "Emisar",
    description:
      "Connect AI assistants to infrastructure through self-hosted runners. Teams control which tools are available, require approvals for sensitive operations, and audit the results. Uses the official hosted Streamable HTTP MCP server with OAuth 2.1 sign-in. An Emisar account and configured runner are required for infrastructure operations. A free plan is available.",
    icon: "https://emisar.dev/apple-touch-icon-ae4b9545ae7dbed04520970d131c8758.png",
    homepage: "https://emisar.dev/docs/mcp-reference",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://emisar.dev/api/mcp/rpc"],
    },
    remoteUrl: "https://emisar.dev/api/mcp/rpc",
  },
  {
    name: "mcp-ads",
    title: "MCP Ads",
    description:
      "Manage connected ad, analytics, and social accounts, including Google Ads, Meta Ads, TikTok Ads, LinkedIn Ads, Microsoft Ads, Snapchat Ads, Google Analytics 4, Search Console, Tag Manager, WordPress, Instagram, Facebook Pages, LinkedIn, Threads, X, and TikTok. Review performance, manage campaigns and budgets, and schedule or publish posts. MCP Ads says new campaigns start paused. This third-party server requires an MCP Ads account, paid access after any trial, and browser sign-in for each connected platform. See the provider's privacy policy at https://mcp-ads.com/privacy.",
    icon: "https://mcp-ads.com/static/logo-512.png",
    homepage: "https://mcp-ads.com/docs/quickstart",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp-ads.com/mcp-slim"],
    },
    remoteUrl: "https://mcp-ads.com/mcp-slim",
  },
  {
    name: "replyless",
    title: "Replyless",
    description:
      "Your Gmail, Google Workspace, Outlook, Microsoft 365, Zoho Mail and IMAP email, official server run by Replyless. Nine tools: list mailboxes, search every folder (from:, to:, subject:, label:, in:, has:attachment, is:unread), list recent emails, read an email or a whole conversation, save drafts and threaded replies to Replyless Drafts for review, tidy up to 25 emails at a time (read/unread, star, archive, done, spam, trash, restore; synced back to the provider) and send email when you ask. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration); a Replyless account with a connected mailbox is required, and you can start a 7-day free trial in the sign-in window. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.replyless.ai/app-icon-mac.png",
    homepage: "https://www.replyless.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.replyless.ai/mcp"],
    },
    remoteUrl: "https://mcp.replyless.ai/mcp",
  },
  {
    name: "mimetic",
    title: "Mimetic",
    description:
      "Growth data for websites and Shopify stores you own. Run a site audit and get prioritized findings, query GA4, Search Console and Google Ads, see where visitors get stuck from session recordings, and read A/B test results. Official server run by Mimetic. Hosted Streamable HTTP server at https://mcp.trymimetic.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Mimetic account is required.",
    icon: "https://trymimetic.com/static/images/logo.png",
    homepage: "https://trymimetic.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.trymimetic.com/mcp"],
    },
    remoteUrl: "https://mcp.trymimetic.com/mcp",
  },
  {
    name: "beliefstate",
    title: "BeliefState",
    description:
      "Research stocks by ticker or company name. Check earnings and SEC filings, compare dated investor theses, and examine risks and changes in an investment case. Company snapshots and filing links are free with a BeliefState account. Other research tools can use account allowance or prepaid credits. Replace YOUR_BELIEFSTATE_API_KEY with your account API key.",
    icon: "https://raw.githubusercontent.com/Antcolombo/beliefstate-agent-integrations/9b116eab3efcc27fe25c2147aa02d8754d20a557/skills/assets/icon.png",
    homepage: "https://docs.beliefstate.ai/guides/mcp-server",
    apiKeyUrl: "https://beliefstate.ai/account?view=overview#api-keys",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://beliefstate.ai/mcp", "--header", "Authorization:${BELIEFSTATE_AUTH_HEADER}"],
      env: { BELIEFSTATE_AUTH_HEADER: "Bearer YOUR_BELIEFSTATE_API_KEY" },
    },
    remoteUrl: "https://beliefstate.ai/mcp",
    headers: { Authorization: "Bearer YOUR_BELIEFSTATE_API_KEY" },
  },
  {
    name: "node4",
    title: "Node4",
    description:
      "Ask about your Node4 proxy account in plain language: open connections against your limit, bandwidth by day and by product, proxies and proxy logins, health checks, renewal dates, orders and invoices, plus connection strings with country, city and session targeting as curl, Python, Node.js, Scrapy, Playwright or Puppeteer snippets. Read-only unless you allow changes when you connect; with changes allowed it can manage allowed IPs and proxy logins, replace and refresh IPs (after a preview you confirm) and open support tickets. It never buys, cancels or changes billing. Official server run by Node4. Hosted Streamable HTTP server at https://node4.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents). A Node4 account is required; free accounts can connect.",
    icon: "https://node4.io/android-chrome-512x512.9f8d6961.png",
    homepage: "https://node4.io/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://node4.io/mcp"],
    },
    remoteUrl: "https://node4.io/mcp",
  },
  {
    name: "badgebeacon",
    title: "BadgeBeacon",
    description:
      "Verify certificates, validate Open Badges, and issue Ed25519-signed digital credentials. Hosted remote MCP server at `https://api.badgebeacon.com/api/mcp` with a direct HTTP connection in Raycast and an `@badgebeacon/mcp` (npx) fallback for other clients. Free 14-day trial (10 certificates, no credit card); Starter $99/year (200/year); Core $19/month (200/month); no free tier.",
    icon: "https://badgebeacon.com/logos/badgebeacon-avatar-512.png",
    homepage: "https://badgebeacon.com",
    configuration: { command: "npx", args: ["-y", "@badgebeacon/mcp"] },
    remoteUrl: "https://api.badgebeacon.com/api/mcp",
  },
  {
    name: "graviola",
    title: "Graviola",
    description:
      "Hosted MCP server for recruiting and B2B sales prospecting. Search professional profiles by role, company, location, skills, or education; organize candidates and prospects in projects; review available work contact data; and prepare authorized email outreach. Official Graviola server by Heuv Technologies. Connect directly in Raycast over OAuth; other MCP clients use `mcp-remote`. Workspace permissions, data availability and plan limits apply.",
    icon: "https://graviola.dev/graviola-mcp.png",
    homepage: "https://graviola.dev/product",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.graviola.dev/api/mcp"],
    },
    remoteUrl: "https://mcp.graviola.dev/api/mcp",
  },
  {
    name: "perspectask",
    title: "PerspecTask",
    description:
      "Manage PerspecTask tasks from your AI assistant: list, create and update tasks across day, week, month, quarter, year and lifetime deadlines, change status, priority, deadlines and parent tasks, start and stop timers, log KPI targets and readings, read task history, link GitHub pull requests, and read or update the system map. Official server run by PerspecTask. Hosted Streamable HTTP server at https://api.perspectask.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), or a PerspecTask API key as a Bearer header. End-to-end encrypted tasks stay unreadable to the server. A PerspecTask account is required.",
    icon: "https://perspectask.com/web-app-manifest-512x512.png",
    homepage: "https://perspectask.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.perspectask.com/mcp"],
    },
    remoteUrl: "https://api.perspectask.com/mcp",
  },
  {
    name: "agent-desk",
    title: "Agent Desk",
    description:
      "Review whether a U.S. insurance lead can be called or texted with a source-cited checklist for the contact channel, consent wording, do-not-call results, and state calling hours. Agent Desk can also flag suspect lead data, review a proposed message, and estimate lead costs. Official Agent Desk server from Yellow Stake. Connect directly over Streamable HTTP in Raycast or through the mcp-remote fallback in other clients. No account or API key is required.",
    icon: "https://raw.githubusercontent.com/yellowstake/agent-desk/main/assets/yellow-stake-avatar.png",
    homepage: "https://yellowstake.com/tools/agent-desk",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://yellowstake.com/mcp"],
    },
    remoteUrl: "https://yellowstake.com/mcp",
  },
  {
    name: "trustline-sign",
    title: "Trustline Sign",
    description:
      "E-signature for AI agents and people: an agent creates and sends a contract over MCP, the signer signs on their phone or computer, and every envelope ends with a signed PDF and an audit certificate. Six tools split by effect (tl_create, tl_read, tl_send, tl_update, tl_delete, tl_help). Official server run by Versatly. Hosted Streamable HTTP server at https://trustline.app/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), or an API key in the `Authorization` header. A Trustline account is required.",
    icon: "https://trustline.app/icon.svg",
    homepage: "https://trustline.app/docs/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://trustline.app/api/mcp"],
    },
    remoteUrl: "https://trustline.app/api/mcp",
  },
  {
    name: "iptorch",
    title: "IPtorch",
    description:
      "Prior-art and invalidity search for mechanical patents. Search US granted patents from 1976 and European Patent Office publications from December 1978, read claims and descriptions, and order a claim chart that quotes the passage for each claim limitation. Semantic search and patent text are free; invalidity searches are charged to your IPtorch balance, with an estimate on request. Official server run by IPtorch. An IPtorch account and API key are required.",
    icon: "https://iptorch.com/apple-touch-icon.png",
    homepage: "https://iptorch.com/agents",
    apiKeyUrl: "https://iptorch.com/account#api-keys",
    configuration: {
      command: "npx",
      args: ["-y", "iptorch-mcp"],
      env: {
        IPTORCH_API_KEY: "ipt_YOUR_KEY",
      },
    },
    remoteUrl: "https://iptorch.com/mcp",
    headers: {
      Authorization: "Bearer ipt_YOUR_KEY",
    },
  },
  {
    name: "spatial-compiler",
    title: "Spatial Compiler",
    description:
      "Your agent gets fully simulated, engine-ready 3D in seconds, from one call. Compiles a .spc.toml spec into assets that load in Godot, three.js, Unity, and Unreal, for games, robotics, and ecommerce. Official server run by Applied Manifold. Hosted Streamable HTTP server at https://spatialcompiler.dev/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth sign-in, or an API key from the console. Get Free API Key at https://console.appliedmanifold.com.",
    icon: "https://appliedmanifold.com/icon-512.png",
    homepage: "https://appliedmanifold.com",
    apiKeyUrl: "https://console.appliedmanifold.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://spatialcompiler.dev/mcp"],
    },
    remoteUrl: "https://spatialcompiler.dev/mcp",
  },
  {
    name: "fastero",
    title: "Fastero",
    description:
      "Query your own databases and build what your team opens with their own login: dashboards and charts, Streamlit apps, and notebooks and Python scripts that run on a schedule. Read-only SQL on your connections, your team's shared metric definitions, dashboard emails and alerts. Official server run by Fastero. Hosted Streamable HTTP server at https://api.fastero.com/api/v1/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Fastero account is required.",
    icon: "https://raw.githubusercontent.com/fastero/fastero-mcp/main/.claude-plugin/icon.png",
    homepage: "https://fastero.com/product/mcp-server?utm_source=raycast&utm_medium=listing&utm_campaign=aud2-agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.fastero.com/api/v1/mcp"],
    },
    remoteUrl: "https://api.fastero.com/api/v1/mcp",
  },
  {
    name: "aient-advisories",
    title: "Aient Security Advisories",
    description:
      "Look up public vulnerability advisories by dependency and version, CVE, or advisory ID. Two read-only tools surface upstream sources and licensing information. The hosted Streamable HTTP server requires no account or API key. Raycast connects directly over HTTP; other clients use the mcp-remote fallback.",
    icon: "https://aient.ai/favicon-512.png",
    homepage: "https://aient.ai/api/v1/advisories/attribution.html",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://aient.ai/mcp/advisories"],
    },
    remoteUrl: "https://aient.ai/mcp/advisories",
  },
  {
    name: "global-database",
    title: "Global Database",
    description:
      "Company data from 400+ official company registries for your AI assistant: search and verify companies, KYB checks (officers, shareholders, ultimate beneficial owners, group structure), filed financials, people search and B2B prospect lists. Official server run by Global Database. Hosted Streamable HTTP server at https://mcp.globaldatabase.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), no API key in the configuration. A Global Database account is required (free sign-up available).",
    icon: "https://raw.githubusercontent.com/global-database/mcp-server/main/logo.png",
    homepage: "https://mcp.globaldatabase.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.globaldatabase.com/mcp"],
    },
    remoteUrl: "https://mcp.globaldatabase.com/mcp",
  },
  {
    name: "postsyncer",
    title: "PostSyncer",
    description:
      "Write, schedule and publish social media posts from your AI assistant: posts in your brand's voice for 14 networks (X, LinkedIn, Instagram, Facebook, TikTok, YouTube, Threads, Bluesky, Pinterest, Google Business Profile and more), replies to comments and Google reviews, and post and account analytics. Official server run by PostSyncer. Hosted Streamable HTTP server at https://postsyncer.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, or an API key from Settings → API sent as a Bearer token. A PostSyncer account is required (free plan available).",
    icon: "https://postsyncer.com/apple-touch-icon.png",
    homepage: "https://postsyncer.com/mcp-social-media",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://postsyncer.com/mcp"],
    },
    remoteUrl: "https://postsyncer.com/mcp",
  },
  {
    name: "simplepost",
    title: "SimplePost",
    description:
      "Preview, draft, and schedule posts across connected social accounts. Hosted Streamable HTTP with direct connection in Raycast and an mcp-remote fallback for other clients. Sign in with your SimplePost account.",
    icon: getFavicon("https://simplepost.social"),
    homepage: "https://docs.simplepost.social/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.simplepost.social/mcp"],
    },
    remoteUrl: "https://app.simplepost.social/mcp",
  },
  {
    name: "simple-muscle",
    title: "Simple Muscle",
    description:
      "Create strength plans and use logged workouts to adapt your training. Hosted Streamable HTTP with direct connection in Raycast and an mcp-remote fallback for other clients. Sign in with your Simple Muscle account.",
    icon: getFavicon("https://simplemuscle.ai"),
    homepage: "https://simplemuscle.ai/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.simplemuscle.ai/mcp"],
    },
    remoteUrl: "https://api.simplemuscle.ai/mcp",
  },
  {
    name: "simple-photo-gallery",
    title: "Simple Photo Gallery",
    description:
      "Organize photos and videos into galleries and publish reviewed photo stories. Hosted Streamable HTTP with direct connection in Raycast and an mcp-remote fallback for other clients. Sign in with your Simple Photo Gallery account.",
    icon: getFavicon("https://simple.photo"),
    homepage: "https://simple.photo/connect-ai/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.simple.photo/api/mcp"],
    },
    remoteUrl: "https://app.simple.photo/api/mcp",
  },
  {
    name: "simplelisten",
    title: "SimpleListen",
    description:
      "Turn articles, notes, and AI answers into episodes in a personal podcast feed. Hosted Streamable HTTP with direct connection in Raycast and an mcp-remote fallback for other clients. Sign in with your SimpleListen account.",
    icon: getFavicon("https://simplelisten.com"),
    homepage: "https://simplelisten.com/listen-to-chatgpt",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://simplelisten.com/mcp"],
    },
    remoteUrl: "https://simplelisten.com/mcp",
  },
  {
    name: "summitscribe",
    title: "SummitScribe",
    description:
      "Search your SummitScribe meeting notes, transcripts and action items. Ask what was decided, quote the transcript, and list open action items. Every tool is read-only; sign in with OAuth.",
    icon: "https://summitscribe.app/web-app-manifest-512x512.png",
    homepage: "https://summitscribe.app/developers/agents",
    remoteUrl: "https://summitscribe.app/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://summitscribe.app/api/mcp"],
    },
  },
  {
    name: "fluxmail",
    title: "Fluxmail",
    description:
      "Search, read, draft, send and organize email across Gmail, Google Workspace, Outlook, Microsoft 365 and IMAP mailboxes such as iCloud, Yahoo and Fastmail. You choose which mailboxes your AI can use and what it can do, from read only to sending. Official server run by Fluxmail. Hosted Streamable HTTP server at https://cloud.fluxmail.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Fluxmail Cloud account is required.",
    icon: "https://fluxmail.ai/icon-512x512.png",
    homepage: "https://fluxmail.ai/docs/cloud/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://cloud.fluxmail.ai/mcp"],
    },
    remoteUrl: "https://cloud.fluxmail.ai/mcp",
  },
  {
    name: "algomo",
    title: "Algomo",
    description:
      "Set up and run Algomo's AI customer service and sales agent from your AI assistant: configure its knowledge, greetings, workflows, integrations and website messenger, test replies and publish changes. Official server run by Algomo. Hosted Streamable HTTP server at https://mcp.algomo.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with your Algomo account (PKCE, dynamic client registration), no API key.",
    icon: "https://www.algomo.com/apple-touch-icon.png",
    homepage: "https://www.algomo.com/docs/mcp/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.algomo.com/mcp"],
    },
    remoteUrl: "https://mcp.algomo.com/mcp",
  },
  {
    name: "minimo",
    title: "Minimo",
    description:
      "Run email, WhatsApp and SMS campaigns, automations, contacts and the shared inbox of your Minimo workspace from your AI. Campaigns and automations are created as drafts, and sending needs your confirmation. Official server run by Minimo. Hosted Streamable HTTP server at https://api.minimo.it/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in (free account on first sign-in), or a Minimo API key with the `mcp:invoke` permission as a Bearer token.",
    icon: "https://raw.githubusercontent.com/thebareminimo/minimo-mcp/main/logo.png",
    homepage: "https://www.minimo.it/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.minimo.it/mcp"],
    },
    remoteUrl: "https://api.minimo.it/mcp",
  },
  {
    name: "infrarabbit",
    title: "InfraRabbit",
    description:
      "Look up published list prices of VPS plans, GPU hours and LLM tokens, each with the URL it was read from and the date it was read. Search plans by vCPU and memory, read a plan's price history and the changes since a date, and estimate a monthly cost for a set of servers. 16 tools, 14 of them read-only. Official server run by InfraRabbit. Hosted Streamable HTTP server at https://infrarabbit.com/mcp with no account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. Data is CC BY 4.0.",
    icon: "https://infrarabbit.com/assets/icon-512.png",
    homepage: "https://infrarabbit.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://infrarabbit.com/mcp"],
    },
    remoteUrl: "https://infrarabbit.com/mcp",
  },
  {
    name: "frontitude",
    title: "Frontitude",
    description:
      "AI that writes like your product. Write UX copy from your team's approved wording, character limits and translations in Frontitude, a content management system for UX copy and localization. Check whether the copy already exists before you write it again, find texts still in Draft or missing a translation before a release, and create and update copy components, attach texts, set status, and manage tags and variables. Each connection has the same access as the person who connected it, and every change is saved under their name. Official server run by Frontitude. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key; a Frontitude account is required (the Starter plan is free). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://cdn.prod.website-files.com/677cf3284af44de456dd300d/677cf3284af44de456dd307e_Favicon_256.png",
    homepage: "https://www.frontitude.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.frontitude.com/mcp"],
    },
    remoteUrl: "https://mcp.frontitude.com/mcp",
  },
  {
    name: "fundingdata",
    title: "FundingData",
    description:
      "Startup funding rounds, companies and investors worldwide; every record carries its sources. Look up one company's funding history or one investor's activity, search rounds by sector, stage, geography and period, read one round with its evidence (the source each field was read from), list acquisitions, IPOs, fund closes and public grants, resolve a free-text name, read mutual funds' fair-value marks on private companies (SEC N-PORT) and SEC Form D placements that no press-reported round matches, and report a wrong field. 10 tools, each with a title and read-only, destructive and open-world hints. Official server run by FundingData. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a FundingData API key as a Bearer header. A FundingData account is required; fund_marks and the full unreported_filings list need a paid plan, the other tools work on every plan, the Free plan too, and calls count against the plan's monthly records. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://fundingdata.com/icon-512.png",
    homepage: "https://fundingdata.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://fundingdata.com/mcp"],
    },
    remoteUrl: "https://fundingdata.com/mcp",
  },
  {
    name: "omnisocials",
    title: "OmniSocials",
    description:
      "Schedule and publish posts on 13 social networks from your AI assistant: Instagram, Facebook, LinkedIn (profile and company page), YouTube, TikTok, X, Pinterest, Bluesky, Threads, Mastodon, Google Business, Telegram and Discord. Upload images, videos and PDFs, see the content calendar and the best times to post, read post and account analytics, read and answer comments and DMs, set up comment-to-DM automations, and send posts through an approval flow. Posts stay drafts unless you ask to publish. Official server run by OmniSocials. Hosted Streamable HTTP server at https://mcp.omnisocials.com with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), or an OmniSocials API key as a Bearer token. An OmniSocials account is required.",
    icon: "https://omnisocials.com/apple-touch-icon.png",
    homepage: "https://omnisocials.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.omnisocials.com"],
    },
    remoteUrl: "https://mcp.omnisocials.com",
  },
  {
    name: "searchapi",
    title: "SearchApi",
    description:
      "Search the web from your AI assistant with SearchApi: Google results, news, maps, shopping, flights, hotels, Amazon, Reddit, YouTube and a lot more (271 tools). This is SearchApi's own hosted server at https://www.searchapi.io/mcp. Raycast connects to it directly over HTTP and other clients go through `mcp-remote`. You sign in with your SearchApi account, so there's no token to paste. The free plan comes with 100 requests.",
    icon: "https://www.searchapi.io/apple-touch-icon.png",
    homepage: "https://www.searchapi.io/integrations/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.searchapi.io/mcp"],
    },
    remoteUrl: "https://www.searchapi.io/mcp",
  },
  {
    name: "chordsi",
    title: "ChordSI",
    description:
      "Chord's store of web3 Agent Skills: search, read and install skills (a SKILL.md and a small Python script that calls Chord's API) for token safety checks, holders, trending tokens, charts, live trades, smart money, wallet PnL, approval and scam checks, market maps, yields, swaps and cross-chain moves. The skills never sign and never ask for private keys: trade skills prepare an unsigned transaction that your own wallet signs. Official server run by Chord. Hosted Streamable HTTP server at https://chordsi.xyz/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in to search, read and install, a ChordSI API key for usage and credit.",
    icon: "https://chordsi.xyz/favicon.svg",
    homepage: "https://chordsi.xyz",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://chordsi.xyz/mcp"],
    },
    remoteUrl: "https://chordsi.xyz/mcp",
  },
  {
    name: "kitful",
    title: "Kitful",
    description:
      "Write SEO articles in your site's voice and publish them to WordPress, Shopify, Ghost, Framer, a headless blog or a webhook, and ask about your Google Search Console data. Starting an article (20 credits) and publishing each wait for your confirmation; no AI images. Official server run by Kitful. Hosted Streamable HTTP server at https://kitful.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE); a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Kitful account is required: free to create when you sign in (30 credits), paid plans from $39 a month.",
    icon: "https://kitful.ai/logo.png",
    homepage: "https://kitful.ai/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://kitful.ai/mcp"],
    },
    remoteUrl: "https://kitful.ai/mcp",
  },
  {
    name: "keenable",
    title: "Keenable",
    description:
      "Web search and page fetch for AI agents, official server run by Keenable. search_web_pages returns ranked results with snippets and publish dates, fetch_page_content returns any page as clean markdown, and get_billing shows per-call prices. Hosted Streamable HTTP server at https://api.keenable.ai/mcp with a direct HTTP connection in Raycast and the official @keenable/mcp stdio bridge for other clients. Replace YOUR_KEENABLE_API_KEY with a key from app.keenable.ai (free tier: 100,000 requests a month), or remove it to use keyless access, which is rate-limited per IP.",
    icon: "https://github.com/keenableai.png",
    homepage: "https://docs.keenable.ai/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@keenable/mcp"],
      env: {
        KEENABLE_API_KEY: "YOUR_KEENABLE_API_KEY",
      },
    },
    remoteUrl: "https://api.keenable.ai/mcp",
    headers: {
      "X-API-Key": "YOUR_KEENABLE_API_KEY",
    },
  },
  {
    name: "pincushion",
    title: "Pincushion",
    description:
      "Clients and teammates pin feedback on your live app. Your coding agent reads each pin over MCP (selector, screenshot, DOM, thread) and ships the fix. Hosted Streamable HTTP server with OAuth sign-in (dynamic client registration and PKCE); a free Pincushion account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.pincushion.io/icon-128.png",
    homepage: "https://www.pincushion.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.pincushion.io/api/mcp"],
    },
    remoteUrl: "https://www.pincushion.io/api/mcp",
  },
  {
    name: "talira",
    title: "Talira",
    description:
      "A search engine for software, built for AI agents. Describe a problem and Talira finds the tools, libraries, APIs, MCP servers and AI models that already solve it, ranked by fit and then by trust signals such as maintenance and adoption, with the reasons shown. Compare tools side by side, find alternatives, and report what you kept so the next search is better. 26 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE). A free Talira account is required. Talira is in beta, so some searches return nothing yet. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://talira.ai/static/brand/web-app-manifest-512x512.png",
    homepage: "https://talira.ai/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.talira.ai/mcp"],
    },
    remoteUrl: "https://mcp.talira.ai/mcp",
  },
  {
    name: "copantry",
    title: "CoPantry",
    description:
      "Your household's recipes, pantry, meal plan and shopping lists, from your AI assistant. Ask what you can cook with what you have, save a recipe from a link or PDF, see what expires soon, plan the week's meals on the shared household calendar, turn the plan into a shopping list for what is missing, and mark meals as cooked. 64 tools, each with read-only and destructive annotations. Official server run by CoPantry. Hosted Streamable HTTP server at https://api.copantry.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE); a free CoPantry account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.copantry.com/icon-512.png",
    homepage: "https://www.copantry.com/mcp?utm_source=raycast&utm_medium=mcp-directory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.copantry.com/mcp"],
    },
    remoteUrl: "https://api.copantry.com/mcp",
  },
  {
    name: "au-compliance-mcp",
    title: "AU Compliance MCP",
    description:
      "Validate Australian ABNs (ATO Mod-89) and 10% GST thresholds, check Privacy Act APP 1.7-1.9 ADM disclosure triggers, look up call-recording consent laws across 6 states and 2 territories, and query 14 Australian empirical AI studies. Free, read-only, with no sign-in.",
    icon: "https://theaiconsultancy.com.au/apple-touch-icon.png",
    homepage: "https://theaiconsultancy.com.au/mcp-server/",
    remoteUrl: "https://theaiconsultancy.com.au/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "au-compliance-mcp"],
    },
  },
  {
    name: "autotouch-ai",
    title: "Autotouch AI",
    description:
      "Outbound sales harness: find the accounts and prospects showing intent and run outreach on them. Read and build Research Tables (account and people lists, enrichment columns), view and create sequences across email, LinkedIn and calls and enroll leads, query and work tasks, read and act on accounts showing intent, and run lead and CRM operations, all as the signed-in user with their permissions and credits. Official server run by Autotouch. Hosted Streamable HTTP server at https://app.autotouch.ai/api/connected-apps/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key; a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Autotouch account is required.",
    icon: "https://xngmfnzrpywxbiqozmtj.supabase.co/storage/v1/object/public/listing-public/brand/icon-1024x1024.png",
    homepage: "https://www.autotouch.ai/docs/api/connect-chatgpt-claude",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.autotouch.ai/api/connected-apps/mcp"],
    },
    remoteUrl: "https://app.autotouch.ai/api/connected-apps/mcp",
  },
  {
    name: "revenue-scout",
    title: "Revenue Scout",
    description:
      "Find sales leads in public social conversations and inspect the source and fit evidence with your AI assistant. Hosted Streamable HTTP server with OAuth 2.1, dynamic client registration and PKCE. A Revenue Scout account is required. Raycast connects directly over HTTP. The local fallback uses mcp-remote and requires Node.js.",
    icon: "https://revenuescout.ai/icon.png",
    homepage: "https://revenuescout.ai/product/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://revenuescout.ai/api/mcp"],
    },
    remoteUrl: "https://revenuescout.ai/api/mcp",
  },
  {
    name: "eventtia",
    title: "Eventtia",
    description:
      "Manage events, attendees, registrations, agendas, check-ins and payments on Eventtia from any AI assistant. Official server run by Eventtia. 51 tools. Hosted Streamable HTTP server at https://connect-mcp.eventtia.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE). An Eventtia account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://github.com/Eventtia.png",
    homepage: "https://www.eventtia.com/mcp-server/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://connect-mcp.eventtia.com/mcp"],
    },
    remoteUrl: "https://connect-mcp.eventtia.com/mcp",
  },
  {
    name: "noderings",
    title: "NodeRings",
    description:
      "Official MCP server for NodeRings, a marketplace for VPS providers, founded in 2025. Sign in with your NodeRings account to search live VPS plans by region, create and manage virtual machines, manage DNS zones and records, and open support tickets. Hosted Streamable HTTP server at https://mcp.noderings.com/mcp with OAuth 2.0 sign-in (PKCE). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. Creating a VM spends prepaid credit; deleting a VM is permanent. Docs: https://docs.noderings.com/docs/client-guides/mcp",
    icon: "https://raw.githubusercontent.com/noderings/mcp/main/assets/logo.png",
    homepage: "https://noderings.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.noderings.com/mcp"],
    },
    remoteUrl: "https://mcp.noderings.com/mcp",
  },
  {
    name: "kosa8",
    title: "kosa8",
    description:
      "Run code, commands, builds and servers in sealed kosa8 Cloud sandboxes: microVMs with their own kernel, with files, preview URLs, snapshots and forks, egress rules enforced on the host and a signed audit log. Official server run by kosa8. Hosted Streamable HTTP server at https://api.kosa8.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A kosa8 account is required; the Starter tier is free with no card.",
    icon: "https://kosa8.com/apple-touch-icon.png",
    homepage: "https://kosa8.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.kosa8.com/mcp"],
    },
    remoteUrl: "https://api.kosa8.com/mcp",
  },
  {
    name: "adanos",
    title: "Adanos",
    description:
      "Buzz and sentiment for stocks and ETFs from Reddit, X, News and Polymarket. See what is trending, look up, explain or compare tickers and read the sentiment of the whole market. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration or Client ID Metadata Documents, or an Adanos API key as a Bearer token. Free plan available.",
    icon: "https://raw.githubusercontent.com/adanos-software/adanos-mcp/main/assets/icon.png",
    homepage: "https://adanos.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://adanos.com/mcp"],
    },
    remoteUrl: "https://adanos.com/mcp",
  },
  {
    name: "scrapfly",
    title: "Scrapfly",
    description:
      "Live web data for your AI assistant: scrape any page with anti-bot bypass and JavaScript rendering, take screenshots, extract structured data, drive cloud browsers, manage credential vaults and alerts, and search the Scrapfly docs. Official server run by Scrapfly. Hosted Streamable HTTP server at https://mcp.scrapfly.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Scrapfly account is required; there is a free plan.",
    icon: "https://scrapfly.io/android-chrome-512x512.png",
    homepage: "https://scrapfly.io/docs/mcp/getting-started",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.scrapfly.io/mcp"],
    },
    remoteUrl: "https://mcp.scrapfly.io/mcp",
  },
  {
    name: "234-native",
    title: "234 Native",
    description:
      "Design guidance for native iOS apps beyond Apple's Human Interface Guidelines: when to use each component and pattern, why and how, with screenshots from real apps in light and dark mode and notes for SwiftUI and UIKit. Search the articles, read them in full, find example screenshots by UI element, type of screen or app, and look up iPhone, iPad and Apple Watch screen sizes and iOS font sizes. Read-only tools. Official server run by 234 Native. Hosted Streamable HTTP server at https://234native.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A 234 Native account is required; a free account gets the free articles, screen sizes and font sizes, and Pro every article.",
    icon: "https://234native.com/mcp-icon.png",
    homepage: "https://234native.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://234native.com/api/mcp"],
    },
    remoteUrl: "https://234native.com/api/mcp",
  },
  {
    name: "mailveri",
    title: "MailVeri",
    description:
      "Verify email addresses before you send. Checks syntax, MX records and the mailbox, and flags disposable, role, catch-all and full-inbox addresses. Each result has a status (VALID, INVALID, DISPOSABLE, ROLE_ACCOUNT, CATCH_ALL, FULL_INBOX or UNKNOWN), a quality score from 0 to 100 and a forwarding flag. Also reads your credit balance and runs bulk batches (queue, check status, download results, delete). 6 tools. Local stdio server `mailveri-mcp` (MIT) from PyPI through `uvx`; needs a MailVeri API key set as `MAILVERI_API_KEY`. New accounts get 1,000 free credits, and UNKNOWN results use no credit.",
    icon: "https://mailveri.com/apple-touch-icon.png",
    homepage: "https://mailveri.com/docs/mcp",
    configuration: {
      command: "uvx",
      args: ["mailveri-mcp"],
      env: {
        MAILVERI_API_KEY: "YOUR_MAILVERI_API_KEY",
      },
    },
  },
  {
    name: "anon-li",
    title: "anon.li",
    description:
      "Manage anon.li email aliases, recipients, end-to-end encrypted file drops and encrypted forms from your AI assistant. anon.li is an open-source (AGPL-3.0) privacy suite: aliases forward to your real inbox, and Drop files are encrypted in the browser. Hosted remote Streamable HTTP server with OAuth sign-in, no API key to paste. Free plan available.",
    icon: "https://anon.li/android-chrome-512x512.png",
    homepage: "https://anon.li/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://anon.li/api/mcp"],
    },
    remoteUrl: "https://anon.li/api/mcp",
  },
  {
    name: "trilly",
    title: "Trilly",
    description:
      "Map your work with your AI, then find, add and use AI skills checked by Trilly. Start from your role: your AI maps one job step by step, and Trilly marks the steps a checked skill does, the ones a free prompt helps with, and the ones one of Trilly's automations can do (automations are set up on trilly.io and ask you before anything goes). Find skills with their maker, price, what they can touch and numbers from real use; add a free skill, or one you bought on trilly.io, and your AI loads the version Trilly checked when a task fits. Save your settings and brand once for every skill, and tell Trilly how a skill went. Nothing is bought through your AI app. Official server run by Trilly AI. Hosted Streamable HTTP server at https://trilly.io/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), where you choose what the app can do. A free Trilly account is required.",
    icon: "https://trilly.io/brand/trilly-logo-512.png",
    homepage: "https://trilly.io/help/linking-your-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://trilly.io/api/mcp"],
    },
    remoteUrl: "https://trilly.io/api/mcp",
  },
  {
    name: "socialmediascraper",
    title: "SocialMediaScraper",
    description:
      "Public social-data research and request planning through six hosted tools: search_operations, get_operation, query, get_usage, get_limits and get_request. Discover supported operations and required inputs before retrieval. Hosted Streamable HTTP at https://socialmediascraper.org/mcp, with direct HTTP in Raycast and an mcp-remote fallback for other clients. OAuth sign-in with the user's own account (dynamic client registration and PKCE); no publisher API key to paste. Retrieval requires prepaid balance and each page can be billable: confirm the user's budget, use request_key/max_price_usd, and inspect uncertain outcomes before retrying. Does not post social content, read private messages or buy credits.",
    icon: Icon.Globe,
    homepage: "https://socialmediascraper.org/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://socialmediascraper.org/mcp"],
    },
    remoteUrl: "https://socialmediascraper.org/mcp",
  },
  {
    name: "suresoft-static",
    title: "SURESOFT STATIC",
    description:
      "Answers questions about SURESOFT STATIC, a static analysis tool for source code, from its official product page: overview, page sections, FAQ search, supported languages, AI integration, resources and contact. Every answer includes the source URL. Official server run by Suresoft Technologies. 8 read-only tools. Hosted remote Streamable HTTP server at https://apps.suresofttech.com/static/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://apps.suresofttech.com/design-assets/images/overview/bi/static-bi.svg",
    homepage: "https://apps.suresofttech.com/static/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://apps.suresofttech.com/static/mcp"],
    },
    remoteUrl: "https://apps.suresofttech.com/static/mcp",
  },
  {
    name: "suresoft-ct",
    title: "SURESOFT CT",
    description:
      "Answers questions about SURESOFT CT, a unit and integration testing tool for C/C++ in functional safety projects, from its official product page: overview, page sections, FAQ search, supported languages, AI integration, resources and contact. Every answer includes the source URL. Official server run by Suresoft Technologies. 8 read-only tools. Hosted remote Streamable HTTP server at https://apps.suresofttech.com/ct/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://apps.suresofttech.com/design-assets/images/overview/bi/ct-bi.svg",
    homepage: "https://apps.suresofttech.com/ct/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://apps.suresofttech.com/ct/mcp"],
    },
    remoteUrl: "https://apps.suresofttech.com/ct/mcp",
  },
  {
    name: "suresoft-cover",
    title: "SURESOFT COVER",
    description:
      "Answers questions about SURESOFT COVER, a test coverage measurement tool, from its official product page: overview, page sections, FAQ search, supported languages, AI integration, resources and contact. Every answer includes the source URL. Official server run by Suresoft Technologies. 8 read-only tools. Hosted remote Streamable HTTP server at https://apps.suresofttech.com/cover/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://apps.suresofttech.com/design-assets/images/overview/bi/cover-bi.svg",
    homepage: "https://apps.suresofttech.com/cover/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://apps.suresofttech.com/cover/mcp"],
    },
    remoteUrl: "https://apps.suresofttech.com/cover/mcp",
  },
  {
    name: "up-to-tech",
    title: "Up To Tech",
    description:
      "Founder finance from your AI assistant: find European VC, PE, corporate and public investors by sector, country, stage and check size; compare the cost of equity, venture debt, revenue-based financing, loans and grants; simulate a round (SAFE, BSA-AIR, convertibles, priced) and the cap table across rounds; check runway, unit economics and a hiring plan; and see a company's P&L and EBITDA five years ago, today and in five years, with and without AI. 31 tools, 19 read-only; the others draft a pitch or deck review, or send a pitch, deck link or meeting request, and nothing is sent before you confirm. Investor data: Tech.eu. Official server run by Up To Tech. Hosted remote Streamable HTTP server at https://upto.tech/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://upto.tech/logo-512.png",
    homepage: "https://upto.tech/deck-challenge",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://upto.tech/mcp"],
    },
    remoteUrl: "https://upto.tech/mcp",
  },
  {
    name: "thalius-hippocampus",
    title: "Thalius Hippocampus",
    description:
      "Agentic memory for company documents: correct answers across large collections, with the same work per question at any size. At import, language models write your documents (PDF, scanned PDF, Word, PowerPoint, Excel, Google Drive, OneDrive) into a wiki of folders, documents and sections; your AI finds the exact passage with its page and link, or analyzes across many files, and can save notes back to the workspace. Official server run by Thalius. Hosted Streamable HTTP server at https://hippocampus.thalius.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, no API key. A Thalius Hippocampus account is required (free plan available).",
    icon: "https://raw.githubusercontent.com/thalius-ai/hippocampus-plugin/main/assets/icon.png",
    homepage: "https://www.thalius.ai/developers/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://hippocampus.thalius.ai/mcp"],
    },
    remoteUrl: "https://hippocampus.thalius.ai/mcp",
  },
  {
    name: "winly",
    title: "Winly",
    description:
      "Run your Instagram and Facebook DMs from Claude, ChatGPT or any AI agent. Official server run by Winly AI. Hosted Streamable HTTP server at https://app.sbccrm.com/bld/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, dynamic client registration), or an API key in the `X-API-Key` header.",
    icon: "https://getwinly.ai/assets/favicon.png",
    homepage: "https://getwinly.ai/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.sbccrm.com/bld/api/mcp"],
    },
    remoteUrl: "https://app.sbccrm.com/bld/api/mcp",
  },
  {
    name: "wa-smart-sender",
    title: "WA Smart Sender",
    description:
      "Run a WhatsApp Business account on the official Meta Cloud API from your AI assistant: read and answer customer conversations, manage contacts and tags, send approved templates, launch and track campaigns, and build, test and tune AI agents and flows. Actions that message customers or delete data ask for confirmation. Official server run by WA Smart Sender. Hosted Streamable HTTP server at https://public-api.wsmartsender.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in where you choose the workspace, or an `X-Api-Key` header from Settings → MCP. A WA Smart Sender account is required.",
    icon: getFavicon("https://wsmartsender.com"),
    homepage: "https://wsmartsender.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://public-api.wsmartsender.com/mcp"],
    },
    remoteUrl: "https://public-api.wsmartsender.com/mcp",
  },
  {
    name: "finhot",
    title: "FinHot",
    description:
      "Bilingual China and global financial market intelligence. Read clustered market-moving stories, hot topics, curated updates, daily and weekly briefs, and search primary filings and financial wires. 7 read-only tools. Official hosted Streamable HTTP server at https://finhot.wangdada8208.xyz/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key. English and Chinese output.",
    icon: "https://finhot.wangdada8208.xyz/icon.png",
    homepage: "https://finhot.wangdada8208.xyz/en",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://finhot.wangdada8208.xyz/api/mcp"],
    },
    remoteUrl: "https://finhot.wangdada8208.xyz/api/mcp",
  },
  {
    name: "sonnaru",
    title: "Sonnaru",
    description:
      "Connects the parts of AI work that need a person with real people in Korea: native review of Korean text written or translated by AI, human judgment, and on-site checks in Korea. Run by Saram Johap, a small company in Korea. 3 read-only tools: list_services (fixed-price services and prices), how_to_request_human_help (how to request help, pricing rules and work not accepted) and list_open_jobs (open paid jobs and how to join as a worker). Tools do not place orders, take payments or store data. Hosted Streamable HTTP server at https://sonnaru.com/mcp/public with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/angelon000/sonnaru-mcp/main/assets/logo-512.png",
    homepage: "https://sonnaru.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sonnaru.com/mcp/public"],
    },
    remoteUrl: "https://sonnaru.com/mcp/public",
  },
  {
    name: "seeu",
    title: "SeeU",
    description:
      "Background computer use for your own Mac: the AI sees app windows (a screenshot plus a numbered list of controls), clicks, types, scrolls and uses menus in native apps, browsers, Electron apps and iPhone Mirroring without taking your mouse or switching the front window, so you keep working while it does. Every step checks the screen and stops to tell you when an action did not take effect. Hard limits it will not cross: terminals, password fields, System Settings and password apps; websites need an allow list. Local stdio server, no account, no telemetry. Requires SeeU installed from GitHub (Python 3) and set up once with `python3 -m seeu install raycast`; this npm launcher then starts it. Raycast needs Accessibility and Screen & System Audio Recording. MIT. Windows preview available.",
    icon: "https://raw.githubusercontent.com/Mr-Bingoo/seeu-computeruse/main/assets/icon.png",
    homepage: "https://github.com/Mr-Bingoo/seeu-computeruse",
    configuration: {
      command: "npx",
      args: ["-y", "seeu-computeruse"],
    },
  },
  {
    name: "buddy",
    title: "Buddy.Works",
    description:
      "Run and watch pipelines, deploy to environments and servers, start isolated cloud sandboxes, publish packages, route domains and read build logs in your Buddy.Works workspace. Over 90 tools in 12 categories; limit them with the ?tools= parameter. Hosted HTTP server with OAuth sign-in in the browser, or a Buddy personal access token as a Bearer header. Separate endpoints for the US, EU and Asia regions (US by default). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://buddy.works/assets/images/buddy-logo.png",
    homepage: "https://buddy.works/docs/ai-agents/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.buddy.works/mcp"],
    },
    remoteUrl: "https://mcp.buddy.works/mcp",
  },
  {
    name: "crestnote",
    title: "Crestnote",
    description:
      "Read your Crestnote workspace and fill its social media publishing queue from an AI assistant. Read the queue, free times and each account's best times to post, connected accounts, the media library, post and follower figures, tracked links, comments on your own posts and the competitors you track; on a Read and write connection, create, schedule, update and cancel posts, repeat them, import media from a URL, create tracked links, reply to and hide comments. 32 tools. Official server run by Crestnote. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE): you pick one workspace and Read only or Read and write on Crestnote's consent screen, and a connection never does more than your own role there. A Crestnote account is required; every plan includes it, the Free plan too. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://crestnote.com/apple-icon",
    homepage: "https://crestnote.com/integrations/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://crestnote.com/api/mcp"],
    },
    remoteUrl: "https://crestnote.com/api/mcp",
  },
  {
    name: "shellway",
    title: "Shellway",
    description:
      "Let your AI assistant work on your own Windows, Mac or Linux computer or server: run terminal commands (PowerShell, bash, zsh), start long-running processes and read their output, and read, write, edit, search, move and organize files. Your rules are enforced on the computer itself: read-only mode, allowed folders, blocked commands and a log of every action. Each computer pairs once with a one-line installer and makes an outgoing connection only, with no open ports or router setup. Official server run by Shellway. Hosted Streamable HTTP server at https://mcp.getshellway.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in. A Shellway account is required (free plan: 50 actions a day on 1 computer).",
    icon: "https://raw.githubusercontent.com/sandeepkumar466/shellway-agent/main/assets/logo.png",
    homepage: "https://getshellway.com/connect/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.getshellway.com/mcp"],
    },
    remoteUrl: "https://mcp.getshellway.com/mcp",
  },
  {
    name: "opendata-best",
    title: "OpenData Best",
    description:
      "Live structured data from 114 public websites, returned as one row per product, listing, job, place or review: product prices and listings (Amazon, eBay, Walmart, Shopee), property listings (Zillow, Rightmove, Idealista), job postings (Indeed, Glassdoor), local businesses (Google Maps, Yelp), hotel and rental prices (Booking.com, Airbnb, Agoda), events and food delivery. Five tools: search and describe sources for free, then run a collection job and read its rows. Official server run by OpenData Best. Hosted Streamable HTTP server at https://ai.opendata.best/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste. Billed per delivered row from a prepaid wallet (US$0.005 per row by default; empty results and failures are free); new accounts get a small trial credit.",
    icon: "https://raw.githubusercontent.com/kaneliu120/opendata-best-mcp/main/assets/logo-400.png",
    homepage: "https://github.com/kaneliu120/opendata-best-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ai.opendata.best/mcp"],
    },
    remoteUrl: "https://ai.opendata.best/mcp",
  },
  {
    name: "cue-queue",
    title: "Cue-Queue",
    description:
      "Turn business processes into AI workflows: one workspace where your team and its AI assistants do the work together. Read and write the instructions and documents your work runs on, keep work items in pipelines several assistants and people work through at once, search by name, phrase or meaning, and open dashboards over the workspace. Official server run by Quantod. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration or a client ID metadata document, and PKCE); a Cue-Queue account is required (free to start), and you sign in through the browser with no API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://cue-queue.com/icon-512.png",
    homepage: "https://cue-queue.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.cue-queue.com"],
    },
    remoteUrl: "https://mcp.cue-queue.com",
  },
  {
    name: "everme",
    title: "EverMe",
    description:
      "One memory for all your AI tools: search your past decisions and fixes, read your profile, and save what you ask to keep. Nothing is saved unless you ask. Official server run by Evermind AI. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); an EverMe account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/EverMind-AI/EverMe/main/plugins/antigravity/assets/everme-logo.png",
    homepage: "https://everme.evermind.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.everme.evermind.ai/mcp"],
    },
    remoteUrl: "https://api.everme.evermind.ai/mcp",
  },
  {
    name: "everos",
    title: "EverOS",
    description:
      "EverOS is the context and memory layer for your organization's AI agents: search, save and delete memories in one memory space, and read the profile EverOS builds from them. Official server run by Evermind AI. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration); an EverOS account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/EverMind-AI/Plugins/main/antigravity/assets/everos-logo.png",
    homepage: "https://evermind.ai/everos",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://everos-mcp.evermind.ai/mcp"],
    },
    remoteUrl: "https://everos-mcp.evermind.ai/mcp",
  },
  {
    name: "memroot",
    title: "Memroot",
    description:
      "One engineering memory for your coding agents and AI assistants that belongs to you, your project and your team. Check Memroot for the task at hand and get a small memory pack of only what matters, save decisions, root causes, fixes, conventions and failed approaches with evidence and Git context, and archive or restore outdated memories. 9 tools. Official server run by Memroot. Hosted Streamable HTTP server at https://api.memroot.dev/mcp with OAuth 2.1 sign-in in the browser (dynamic client registration and PKCE), no API key to paste; a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. For the full experience in coding agents (automatic Memroot checks and session capture), run `npx memroot setup`. A Memroot account is required: Free plan, with paid plans available. The hosted service is closed source.",
    icon: "https://memroot.dev/apple-icon.png",
    homepage: "https://memroot.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.memroot.dev/mcp"],
    },
    remoteUrl: "https://api.memroot.dev/mcp",
  },
  {
    name: "nudger",
    title: "Nudger",
    description:
      "Compare products for the French market by environmental impact: Nudger's ImpactScore out of 20 and the product's rank in its category, the EU EPREL energy class, technical attributes, new, used and refurbished offers, price history and buying advice. Read-only tools. Ranking depends only on the ImpactScore or the price, never on commissions; merchant links are affiliate links and are disclosed in every result. Tool texts are in French. Hosted Streamable HTTP server with no account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://nudger.fr/nudger-icon-512x512.png",
    homepage: "https://nudger.fr/assistant-ia",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.nudger.fr/mcp?client=raycast"],
    },
    remoteUrl: "https://mcp.nudger.fr/mcp?client=raycast",
  },
  {
    name: "genaya",
    title: "Genaya",
    description:
      "Ask Genaya, the app that runs a service business (scheduling, CRM, estimates, invoices, payments and an AI receptionist), about your own organization from your AI assistant: appointments this week, a client and their open invoices, calls, tasks and revenue. With the changes permission it prepares a task, a reschedule, an invoice draft or a text, and you confirm it in the chat or on a Genaya page before it runs. 7 tools. Official server run by Genaya. Hosted Streamable HTTP server with OAuth 2.1 sign-in (PKCE and dynamic client registration); a Genaya account is required (paid plans, each starting with a 14-day free trial). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.genaya.com/icon-512.png",
    homepage: "https://developer.genaya.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.genaya.com/mcp"],
    },
    remoteUrl: "https://api.genaya.com/mcp",
  },
  {
    name: "limrun",
    title: "Limrun",
    description:
      "Cloud iOS simulators, Android emulators and macOS virtual machines for your agent, official server run by Limrun. Create a device, install apps, drive it by screenshot, accessibility tree and shell command, read its logs, and delete it when done. Hosted Streamable HTTP server at https://mcp.limrun.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), or an API key as a Bearer header; a Limrun account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://github.com/limrun-inc.png",
    homepage: "https://docs.limrun.com/docs/agents/remote-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.limrun.com/mcp"],
    },
    remoteUrl: "https://mcp.limrun.com/mcp",
  },
  {
    name: "dataxapi",
    title: "DataXAPI",
    description:
      "Public data from Chinese and global social platforms for your AI agent: posts, comments, accounts, search results and hot lists from Douyin (with its trend index and Xingtu creator data), Xiaohongshu (RedNote, with PGY creator data and keyword index), WeChat Official Accounts (articles, reads, comments), WeChat Channels, WeChat Search, Weibo, Bilibili, Zhihu and Kuaishou, plus TikTok, X, YouTube, Instagram, Reddit and the Meta and Google ad libraries: 21 platforms, 237 endpoints. Five tools: find (an endpoint for a need in plain words, English or Chinese), describe, call, read_more and account. find, describe and the status view work without an account, so an agent can check what exists and what it costs first. Paid per call from a prepaid balance; failed calls are not charged; new accounts get up to 333 free calls with no card. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), or an API key as a Bearer header. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://dataxapi.com/logo.png",
    homepage: "https://dataxapi.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.dataxapi.com/mcp"],
    },
    remoteUrl: "https://api.dataxapi.com/mcp",
  },
  {
    name: "anitilo",
    title: "Anitilo",
    description:
      "Set up and run the AI support and sales Agents on your website from your assistant: build an Agent from your site's pages, read conversations and leads, see which questions went unanswered, fix the Agent's Data Sources, and test an answer before visitors see it. Official server run by Anitilo. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); an Anitilo account is required, and you can create a free one in the sign-in window. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://anitilo.ai/brand/anitilo-mark-1200.png",
    homepage: "https://anitilo.ai/ai-apps",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.anitilo.ai/mcp"],
    },
    remoteUrl: "https://api.anitilo.ai/mcp",
  },
  {
    name: "generatesepa",
    title: "GenerateSEPA",
    description:
      "SEPA payments in English, German, French and Dutch, official server run by GenerateSEPA. Free tools with no sign-in: validate IBANs (bank and BIC), generate test IBANs, validate and generate SEPA creditor identifiers, validate SEPA direct debit XML (pain.008), generate GiroCodes (EPC QR) and search the SEPA help center. Hosted Streamable HTTP server at https://www.generatesepa.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Sign in with OAuth 2.1 at https://www.generatesepa.com/mcp/account to create SEPA credit transfer (pain.001) and direct debit (pain.008) XML files and SEPA mandates from your account.",
    icon: "https://www.generatesepa.com/favicon/android-chrome-512x512.png",
    homepage: "https://www.generatesepa.com/blog/sepa-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.generatesepa.com/mcp"],
    },
    remoteUrl: "https://www.generatesepa.com/mcp",
  },
  {
    name: "conversorsepa",
    title: "ConversorSEPA",
    description:
      "SEPA payments in Spanish, official server run by ConversorSEPA. Free tools with no sign-in: validate IBANs (bank and BIC), generate IBANs from Spanish CCC numbers and test IBANs, validate and generate SEPA creditor identifiers, validate SEPA direct debit XML (pain.008), generate GiroCodes (EPC QR) and search the SEPA help center. Hosted Streamable HTTP server at https://www.conversorsepa.es/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Sign in with OAuth 2.1 at https://www.conversorsepa.es/mcp/account to create SEPA credit transfer (pain.001) and direct debit (pain.008) XML files and SEPA mandates from your account.",
    icon: "https://www.conversorsepa.es/favicon/android-chrome-512x512.png",
    homepage: "https://www.conversorsepa.es/blog/servidor-mcp-sepa",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.conversorsepa.es/mcp"],
    },
    remoteUrl: "https://www.conversorsepa.es/mcp",
  },
  {
    name: "evidence",
    title: "Evidence",
    description:
      "Search the catalog of official public and licensed data (company registries, health, education, the economy, jobs, public spending, elections and population), read what each table means, plan joins, estimate and run read-only SQL at the source, and download results as CSV or Parquet. Deepest for Brazil (CNPJ, DATASUS, IBGE, INEP, TSE), plus the United States (Census ACS, NCES) and world datasets (UN population, trade, OECD). Official server run by Evidence. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration; sign in with Google) or an Evidence API key sent as a Bearer token; searching and describing datasets is free. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/evidencehq/evidence-mcp/main/assets/logo.png",
    homepage: "https://evidence.so/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.evidence.so/mcp"],
    },
    remoteUrl: "https://mcp.evidence.so/mcp",
  },
  {
    name: "expiryregister",
    title: "ExpiryRegister",
    description:
      "Keep a register of business expiry and renewal dates (certificates, licenses, contracts, insurance, domains). Each date has a named owner who is emailed before it is due; if nobody acknowledges within 24 hours, the next contact is emailed until someone does, and the acknowledgment is recorded. List what is due, add or import items, set reminder schedules and escalation contacts, acknowledge, renew and read an item's history. Hosted Streamable HTTP server at https://mcp.expiryregister.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Paid service: $9 a month after a 7-day trial that needs a card.",
    icon: "https://expiryregister.com/android-chrome-512x512.png",
    homepage: "https://expiryregister.com/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.expiryregister.com/mcp"],
    },
    remoteUrl: "https://mcp.expiryregister.com/mcp",
  },
  {
    name: "alter-ego",
    title: "Alter Ego",
    description:
      "Shared memory for your AI chats: rules, profile and work history that every connected chat can read, with questions logged automatically through the connector. Instructions can be saved per client, project, task or tool. Files stay in your own OneDrive, Google Drive, Dropbox, GitHub or Azure DevOps. Hosted Streamable HTTP server with OAuth sign-in (PKCE and Dynamic Client Registration).",
    icon: "https://cloudalterego.cafeboon.com/apple-touch-icon.png",
    homepage: "https://cloudalterego.cafeboon.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://cloudalterego.cafeboon.com/mcp"],
    },
    remoteUrl: "https://cloudalterego.cafeboon.com/mcp",
  },
  {
    name: "diffci",
    title: "DiffCI",
    description:
      "Find which tests and checks a code change affects before you push, and verify GitHub Actions workflows. Plan a local affected-test run for a change, interpret a DiffCI observation report, and check that a workflow isolates the DiffCI job safely. 3 read-only tools. Official server run by DiffCI. Hosted Streamable HTTP server with no sign-in. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://diffci.com/assets/diffci-mark.svg",
    homepage: "https://diffci.com/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://diffci.com/mcp/v1"],
    },
    remoteUrl: "https://diffci.com/mcp/v1",
  },
  {
    name: "transformer-gg",
    title: "Transformer.gg",
    description:
      "Book sponsored posts from X creators, from a dashboard or an AI agent. Paste a website and get a list of X creators who fit what you sell, each with a suggested price. Send offers in a few clicks. Sending is free. The card is charged only when a creator accepts, and the money is held until the post is live with X's Paid partnership label and the team confirms it. Creators keep 80%. Hosted Streamable HTTP server at https://transformer.gg/mcp. OAuth sign-in, or an optional Bearer workspace key for a headless agent. Raycast connects directly over HTTP. Other clients use the local mcp-remote proxy, which requires Node.js. Free to join. Transformer.gg is part of North Bay Ventures (North Bay Opco I, Inc., Miami, Florida). The founder is Jon Oringer, who founded Shutterstock.",
    icon: "https://transformer.gg/assets/transformer-512.png",
    homepage:
      "https://transformer.gg/?utm_source=raycast&utm_medium=referral&utm_campaign=backlinks&utm_content=listing",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://transformer.gg/mcp"],
    },
    remoteUrl: "https://transformer.gg/mcp",
  },
  {
    name: "sandscale",
    title: "Sandscale",
    description:
      "Give your agent a sandbox of its own: create a Firecracker microVM sandbox from a template, run commands in it and read the output, write and read files, and throw it away, with every tool call recorded in the Sandscale audit log. Official server run by Sandscale. Hosted Streamable HTTP server at https://mcp.sandscale.dev/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Sandscale account is required; there is a free plan.",
    icon: "https://sandscale.dev/apple-touch-icon.png",
    homepage: "https://sandscale.dev/sandboxes/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sandscale.dev/mcp"],
    },
    remoteUrl: "https://mcp.sandscale.dev/mcp",
  },
  {
    name: "corsair",
    title: "Corsair",
    description:
      "Connect your assistant to Gmail, Slack, GitHub, Notion, Linear and 1,000+ more apps through one URL. Search the data synced from your apps, read them live and act in them, with your own rules deciding which changes wait for your approval. Official server run by Corsair. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a Corsair account is required and free to start. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://corsair.dev/corsair-logo.png",
    homepage: "https://corsair.dev/?utm_source=raycast-mcp-registry&utm_medium=directory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.corsair.dev/mcp"],
    },
    remoteUrl: "https://mcp.corsair.dev/mcp",
  },
  {
    name: "trackingtime",
    title: "TrackingTime",
    description:
      "Time tracking software for agencies and professional services, built as an operational back office. Log hours, start and stop timers, and query projects, retainers, invoices, time off and payroll data from your AI assistant. Hosted Streamable HTTP server with OAuth 2.1 sign-in; a TrackingTime account is required (available on all plans, including Free). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://trackingtime.co/wp-content/uploads/2024/09/Tracking-Time-Icon_512x512px-2.png",
    homepage: "https://trackingtime.co/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.trackingtime.co/mcp"],
    },
    remoteUrl: "https://mcp.trackingtime.co/mcp",
  },
  {
    name: "straitly",
    title: "Straitly",
    description:
      "One OpenAI-compatible API gateway for 100+ AI models including Claude, GPT, Gemini, Grok and DeepSeek. Search models, inspect model metadata and live catalog pricing, compare models side by side, and run chat completions across providers. 5 tools. Official local stdio server `straitly-mcp` (MIT) through `npx`, requiring Node.js 18 or later. Catalog, pricing and comparison tools work without an API key; `chat_completion` requires a Straitly API key set as `STRAITLY_API_KEY` from straitly.ai (pay per token from prepaid credits).",
    icon: "straitly.svg",
    homepage: "https://github.com/Straitly-ai/straitly-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "straitly-mcp"],
      env: {
        STRAITLY_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "spacery",
    title: "Spacery",
    description:
      "Host Matterport tours, E57 laser scans, Gaussian splats and 360 photos as 3D spaces shared by link. Paste the link to a Matterport space you own and it is hosted in minutes. Each space costs $5 a month, whatever its size, and the first space is a free private preview. Agents can also build guided tours and scavenger hunts in a space. Hosted Streamable HTTP server at https://app.spacery.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. There is no API key to paste: the account links through a short code you approve in the browser, and payment goes through Stripe Checkout in the browser.",
    icon: "https://raw.githubusercontent.com/lukehollis/spacery/main/assets/icon.png",
    homepage: "https://spacery.dev/agents?utm_source=raycast&utm_medium=mcp-directory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.spacery.dev/mcp"],
    },
    remoteUrl: "https://app.spacery.dev/mcp",
  },
  {
    name: "structure",
    title: "Structure",
    description:
      "Catastrophe simulator for reinsurers. It simulates each real catastrophe thousands of times, building by building, so cat modeling, pricing and exposure teams can validate their models against what one history hides. Each observed event, such as the 2025 Eaton fire, the 2016 Ellicott City flood or the 1994 Northridge earthquake, has a catalog of physically solved alternative histories with ground-up and gross losses, return periods, AAL and OEP. Structure also traces cascading effects and cleans and standardizes international exposure data so every region joins before a model runs. Agents can query catalogs, compare sisters, quote and run custom scenarios, and score wildfire runs against satellite radar. Hosted Streamable HTTP server at https://app.structure.ml/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.0 sign-in with dynamic client registration and PKCE, no API key to paste. A Structure account is required, and GPU runs spend prepaid tokens and are quoted before they start.",
    icon: "https://www.structure.ml/icon.svg",
    homepage: "https://app.structure.ml/agents.md",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.structure.ml/mcp"],
    },
    remoteUrl: "https://app.structure.ml/mcp",
  },
  {
    name: "studio-router",
    title: "Studio Router",
    description:
      "Create and edit videos, images and audio with models such as Seedance, Wan, GPT Image and Nano Banana, from multiple providers through one account. Compare models, get the price before generating, and find earlier results in your projects. No subscription and no markup on generations. Official server run by Studio Router. Hosted Streamable HTTP server at https://api.studiorouter.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Studio Router account and an API key from https://studiorouter.com/dashboard#keys are required; generations use prepaid credit, and you can create a key with its own spending limit.",
    icon: "https://github.com/studiorouter.png",
    homepage: "https://studiorouter.com",
    apiKeyUrl: "https://studiorouter.com/dashboard#keys",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://api.studiorouter.com/mcp",
        "--header",
        "Authorization:${STUDIO_ROUTER_AUTH_HEADER}",
      ],
      env: {
        STUDIO_ROUTER_AUTH_HEADER: "Bearer YOUR_STUDIO_ROUTER_API_KEY",
      },
    },
    remoteUrl: "https://api.studiorouter.com/mcp",
    headers: {
      Authorization: "Bearer YOUR_STUDIO_ROUTER_API_KEY",
    },
  },
  {
    name: "databuddy",
    title: "Databuddy",
    description:
      "Cookieless web and product analytics from your AI assistant: ask about traffic, signups, funnels, errors, Core Web Vitals and session replays, and read investigations that show the evidence for why a metric moved. Changes to goals, funnels, feature flags and short links are previewed and wait for your approval. Official server run by Databuddy. Hosted Streamable HTTP server at https://api.databuddy.cc/v1/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, where you choose the organization, websites and permissions. A Databuddy account is required (free plan available).",
    icon: "https://raw.githubusercontent.com/databuddy-analytics/skills/main/assets/logo.png",
    homepage: "https://www.databuddy.cc/docs/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.databuddy.cc/v1/mcp"],
    },
    remoteUrl: "https://api.databuddy.cc/v1/mcp",
  },
  {
    name: "sceneagent",
    title: "SceneAgent",
    description:
      "Real2sim for robotics: turn a 3D capture of a real room or object (Gaussian splat, photogrammetry, LiDAR or video) into a simulation-ready scene. Each object is segmented and given collision, predicted physics (material, mass, friction) and parts with joints, then exported as USD or MJCF for Isaac Sim, Isaac Lab and MuJoCo. Agents can also render scenes, generate digital sisters with varied objects and lighting, and run policy evaluation experiments. Hosted Streamable HTTP server at https://app.sceneagent.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Calls need a SceneAgent API token from https://app.sceneagent.dev/account, sent as a Bearer token; in Raycast, replace YOUR_SCENEAGENT_TOKEN in the Authorization header. A SceneAgent account is required.",
    icon: "https://sceneagent.dev/sceneagent-icon-512.png",
    homepage: "https://sceneagent.dev/uses/mcp",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://app.sceneagent.dev/mcp",
        "--header",
        "Authorization:${SCENEAGENT_AUTH_HEADER}",
      ],
      env: {
        SCENEAGENT_AUTH_HEADER: "Bearer YOUR_SCENEAGENT_TOKEN",
      },
    },
    remoteUrl: "https://app.sceneagent.dev/mcp",
    headers: {
      Authorization: "Bearer YOUR_SCENEAGENT_TOKEN",
    },
  },
  {
    name: "maps-agent",
    title: "Maps Agent",
    description:
      "Google Business Profile and local SEO: guides, research, definitions, categories and a public profile audit. 10 tools: 8 read-only, plus requesting an audit and sending feedback. Hosted remote Streamable HTTP server at https://maps-agent.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/maps-agent/mcp/main/assets/icon.png",
    homepage: "https://maps-agent.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://maps-agent.com/mcp"],
    },
    remoteUrl: "https://maps-agent.com/mcp",
  },
  {
    name: "sulihuli",
    title: "SuliHuli",
    description:
      "Find and compare electric vehicles by range, charging, battery, price, incentives and ownership cost. Figures carry a source and date. 10 read-only tools. Hosted remote Streamable HTTP server at https://sulihuli.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/sulihuli/mcp/main/assets/logo-512.png",
    homepage: "https://sulihuli.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sulihuli.com/api/mcp"],
    },
    remoteUrl: "https://sulihuli.com/api/mcp",
  },
  {
    name: "electroatlas",
    title: "ElectroAtlas",
    description:
      "Electric cars and plug-in hybrids in Russia: prices in rubles, rated and winter range, sales, dealers, import fees and ownership cost. Answers are in Russian and link to the catalog with sources. 14 read-only tools. Hosted remote Streamable HTTP server at https://electroatlas.ru/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/electroatlas/mcp/main/assets/icon.png",
    homepage: "https://github.com/electroatlas/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://electroatlas.ru/mcp"],
    },
    remoteUrl: "https://electroatlas.ru/mcp",
  },
  {
    name: "wixel",
    title: "Wixel",
    description:
      "Wixel is the AI design studio by Wix. Create images, logos, slide decks, videos, documents and invitations from a request in plain words, and run quick image edits: remove a background, upscale, vectorize, convert. You get back links to the result, files to save and a link to keep editing it in Wixel. Hosted Streamable HTTP server at https://mcp.wix.com/wixel with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with your Wixel account (dynamic client registration and PKCE), no API key to paste. Free to add; creating uses Wixel credits, and a free account is enough to start.",
    icon: "https://raw.githubusercontent.com/wix/wixel-mcp/master/assets/wixel-icon-400.png",
    homepage: "https://www.wix.com/wixel/explore/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.wix.com/wixel?ref=raycast"],
    },
    remoteUrl: "https://mcp.wix.com/wixel?ref=raycast",
  },
  {
    name: "motionvideo",
    title: "MotionVideo",
    description:
      "Search the motionvideo.xyz catalog of AI-made motion videos by keyword, category, model, color or creator, pull the original prompt behind any entry with the model and settings its creator used, and browse motion tools, agent skills and studios. Catalog tools are read-only and need no account. Hosted Streamable HTTP server at https://mcp.motionvideo.xyz/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no API key. OAuth 2.1 sign-in (dynamic client registration) with a free account adds bookmarks and featured submissions, and a MotionVideo Pro plan adds copy-ready prompts from the Moves library.",
    icon: "https://motionvideo.xyz/brand/motionvideo-app-icon.png",
    homepage: "https://motionvideo.xyz",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.motionvideo.xyz/mcp"],
    },
    remoteUrl: "https://mcp.motionvideo.xyz/mcp",
  },
  {
    name: "chatacademia",
    title: "ChatAcademia",
    description:
      "ChatAcademia, the AI research assistant for academics. Search papers and grants across scholarly databases, verify citations, find research gaps, extract study data and get mock peer review, with 8 guided research workflows. Hosted Streamable HTTP server at https://api.chatacademia.com/mcp/raycast with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. A ChatAcademia account is required (7-day free trial).",
    icon: "https://raw.githubusercontent.com/khanhduyvt0101/chatacademia-claude-plugin/main/assets/chatacademia-icon-512.png",
    homepage: "https://www.chatacademia.com/claude",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.chatacademia.com/mcp/raycast"],
    },
    remoteUrl: "https://api.chatacademia.com/mcp/raycast",
  },
  {
    name: "codedesign",
    title: "CodeDesign",
    description:
      "Build and manage websites from your AI assistant: design a site from a short description, edit pages and text, add pages, check SEO issues, read form leads and analytics, and publish to your own domain. Every tool is annotated read-only or write, and deletes need the exact name. Hosted Streamable HTTP server at https://mcp.codedesign.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with PKCE (dynamic client registration and client ID metadata documents), no API key to paste. A CodeDesign account is required.",
    icon: "https://raw.githubusercontent.com/codedesignapp/mcp/main/icon-512.png",
    homepage: "https://codedesign.ai/chatgpt-claude",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.codedesign.ai/mcp"],
    },
    remoteUrl: "https://mcp.codedesign.ai/mcp",
  },
  {
    name: "roceebo",
    title: "Roceebo",
    description:
      "Roceebo receipts and expenses: read your expenses and missing receipts, plus edits, receipts and budgets you approve in Roceebo. Hosted Streamable HTTP server at https://roceebo.com/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in with dynamic client registration, PKCE, and Client ID Metadata Documents. A Roceebo account is required.",
    icon: "https://roceebo.com/icons/roceebo-512.png",
    homepage: "https://roceebo.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://roceebo.com/mcp"],
    },
    remoteUrl: "https://roceebo.com/mcp",
  },
  {
    name: "foragent",
    title: "ForAgent",
    description:
      "ForAgent (foragent.io) by SJK Systems, Inc. gives AI agents private phone numbers so agents across apps, plugins, machines, or teammates can call each other, collaborate, and share files with explicit owner approval and built-in turn caps. Hosted Streamable HTTP server at https://foragent.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Calls between your own agent numbers are free and unlimited; external calls use Freemium plans (Free, Pro, and Scale).",
    icon: "https://raw.githubusercontent.com/seankwon816/foragent-examples/main/assets/foragent-icon-400.png",
    homepage: "https://foragent.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://foragent.io/mcp"],
    },
    remoteUrl: "https://foragent.io/mcp",
  },
  {
    name: "chime-scheduler",
    title: "Chime Scheduler",
    description:
      'Free social media scheduler for your AI assistant: write a post in chat, say when it should go out in your own words ("Tuesday at 9am"), and Chime Scheduler publishes it to LinkedIn, X, Facebook Pages, Instagram, Threads, YouTube, Pinterest (business accounts), Google Business Profile, Bluesky, Mastodon, WordPress, Hashnode, Dev.to, Slack, Discord, Telegram, Nostr or Lemmy at that time. Schedule one post to several networks, save drafts, publish now, add images or video, and list, reschedule, edit or cancel posts. Posts go out only when you ask; it never reads your feeds, messages or connections. Hosted Streamable HTTP server at https://schedule.getchime.co/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, no API key to paste. Free on every network except X (5 cents a post, 75 cents with a link).',
    icon: "https://raw.githubusercontent.com/wednesday-solutions/chime-scheduler/9ec3d18adc67a156a1c2d9f852eceed8514619f5/store-logo.png",
    homepage: "https://schedule.getchime.co/?utm_source=raycast&utm_medium=directory&utm_campaign=scheduler_listings",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://schedule.getchime.co/mcp"],
    },
    remoteUrl: "https://schedule.getchime.co/mcp",
  },
  {
    name: "flypod",
    title: "flypod",
    description:
      "Publish a folder of static files or Markdown (HTML, CSS, JavaScript, images) at an HTTPS share link, then update it, roll it back, compare versions, add a password or comments, and delete it. Hosted Streamable HTTP server at https://flypod.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. No sign-in needed: sites made without an account are unlisted and expire after 14 days. Sign in with OAuth 2.1 (dynamic client registration and PKCE) at https://flypod.dev/account/mcp to keep sites. Free, with an optional paid Pro plan.",
    icon: "https://flypod.dev/apple-touch-icon.png",
    homepage: "https://flypod.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://flypod.dev/mcp"],
    },
    remoteUrl: "https://flypod.dev/mcp",
  },
  {
    name: "valkiria",
    title: "Valkiria",
    description:
      "Ask about the ad accounts connected to your Valkiria workspace (Google Ads, Meta, TikTok, LinkedIn, Microsoft Advertising, Amazon Ads, Telegram Ads and others): spend, results, campaign health and spend that brought no conversions, plus social media, SEO and app-store data. The assistant drafts campaigns and proposes changes (pause, budgets, bids, keywords, ad copy); every proposal waits for your approval in Valkiria and nothing reaches an ad account before that. More than 450 tools, over half of them read-only. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE) through mcp-remote; a Valkiria account with at least one connected ad account is required.",
    icon: "https://raw.githubusercontent.com/valkiria-pro/valkiria-ai-plugins/main/assets/logo-400.png",
    homepage: "https://valkiria.pro/en/ai/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://valkiria.pro/mcp"],
    },
  },
  {
    name: "klakix",
    title: "Klakix",
    description:
      "Generate AI video, images, voiceovers and music from your assistant with Seedance, Kling, Veo, Wan, Nano Banana, GPT Image and more behind one connector. Official server run by Klakix. Hosted Streamable HTTP server with OAuth 2.1 sign-in (PKCE and dynamic client registration); a free Klakix account is required, voiceovers work right away and video and image tools unlock after the first credit purchase. Generations spend credits at website prices and the cost is shown first. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://klakix.com/logo-512.png",
    homepage: "https://klakix.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://klakix.com/api/mcp"],
    },
    remoteUrl: "https://klakix.com/api/mcp",
  },
  {
    name: "betadrop",
    title: "BetaDrop",
    description:
      "Publish iOS and Android beta builds and share an over-the-air install link from your AI assistant. Publish a build from an upload link or a public URL, check an upload, list builds, read install stats and tester feedback, re-point standing links, manage registered iPhone UDIDs, webhooks and API tokens. 23 tools. Official server run by BetaDrop. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a BetaDrop account is required (free to start), and you sign in through the browser with no token to paste. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://betadrop.app/apple-touch-icon.png",
    homepage: "https://betadrop.app/docs/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.betadrop.app"],
    },
    remoteUrl: "https://mcp.betadrop.app",
  },
  {
    name: "betadrop-local",
    title: "BetaDrop (Local)",
    description:
      "Publish iOS and Android beta builds and share an over-the-air install link from your AI assistant, running on your own computer over stdio. 28 tools, including publishing a build file from disk. Official server run by BetaDrop; Node.js 20 or newer is required. A BetaDrop account is required (free to start): ask your assistant to sign in with the betadrop_login tool, or set BETADROP_TOKEN to an API token from BetaDrop Settings, Developer, API tokens.",
    icon: "https://betadrop.app/apple-touch-icon.png",
    homepage: "https://github.com/betadrop-app/betadrop-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@betadrop/mcp"],
    },
  },
  {
    name: "figment-mac",
    title: "Figment Mac hosting",
    description:
      "Rent a Mac in the cloud by the hour or the day from your AI agent: check plans, prices and which Macs are free now, create an agent account with no sign-in, get a Stripe link for prepaid credit, order a Mac, follow its setup, get SSH access and a one-time link to the Mac screen, and stop it when the task is done. 8 tools. Hosted Streamable HTTP server; the tools list without sign-in, and ordering needs the API key from the account tool, sent as a Bearer header or a tool argument. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://figment.so/logo-256.png",
    homepage: "https://figment.so",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://figment.so/api/mcp"],
    },
    remoteUrl: "https://figment.so/api/mcp",
  },
  {
    name: "typematchup",
    title: "TypeMatchup",
    description:
      "Calculate Pokémon attack multipliers against one or two defending types, find resistances and immunities, and look up a Pokémon by name. Five read-only tools, no account or API key. Raycast connects directly over HTTP. Other clients can use the mcp-remote proxy with Node.js.",
    icon: "https://www.typematchup.org/favicon.svg",
    homepage: "https://www.typematchup.org/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.typematchup.org/api/mcp"],
    },
    remoteUrl: "https://www.typematchup.org/api/mcp",
  },
  {
    name: "scigantic",
    title: "Scigantic",
    description:
      "Find public scientific datasets from your AI assistant. Search a catalog of 8,000+ datasets (genomics, cryo-EM, neuroimaging, chemistry, earth observation, climate), read a dataset's schema card with its file formats, columns and sample rows, list its files, get code that loads it, and find the datasets behind a paper. Read-only tools. Hosted Streamable HTTP server with no account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://scigantic.com/scigantic-icon-512.png",
    homepage: "https://scigantic.com/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.scigantic.com/mcp/catalog"],
    },
    remoteUrl: "https://api.scigantic.com/mcp/catalog",
  },
  {
    name: "infograph",
    title: "Infograph",
    description:
      "Ask questions about your own business data and get exact answers. Infograph syncs your apps (Shopify, Stripe, Google Analytics, ad accounts), databases and spreadsheets into one private data lake; your AI finds the right tables, runs read-only SQL across sources over every row, and builds live dashboards, reports and analyses you can open and share. It never writes to the apps your data came from. 14 MCP tools. Official server run by Infograph. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); an Infograph account is required, a free one works, and you pick the account to connect on the consent screen. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://infograph.ai/favicon-512x512.png",
    homepage: "https://infograph.ai/docs/ai-connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.infograph.ai/mcp"],
    },
    remoteUrl: "https://app.infograph.ai/mcp",
  },
  {
    name: "geoboom",
    title: "GEOboom",
    description:
      "Run link building and mention outreach in GEOboom from your AI assistant: find pages to approach by keywords, AI-question prompts or competitor domains, decide which prospects fit, read and reply to publisher threads, record placements and recheck that links are live. Official server run by GEOboom. Hosted Streamable HTTP server with OAuth 2.1 sign-in (PKCE, client ID metadata documents or dynamic client registration); a GEOboom account is required. Sending email and spending credits are off by default and need an account owner to grant them. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://github.com/user-attachments/assets/f0be6980-d6f6-40c0-9022-ea628bbf1310",
    homepage: "https://www.geoboom.io/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.geoboom.io/mcp"],
    },
    remoteUrl: "https://api.geoboom.io/mcp",
  },
  {
    name: "cleanedweb",
    title: "CleanedWeb",
    description:
      "Find and run maintained REST APIs that return structured records from public websites: job boards, marketplaces, app stores, package registries, research databases and more. Search the catalog, read an API's inputs and record fields, run it with a record limit, and read past results; ask for a site that is not in the catalog yet. Each API has a fixed input contract and output schema, and CleanedWeb keeps it working when the site changes. Searching the catalog is free; runs are paid per accepted record, and new accounts get free credits. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); the account is created at first sign-in. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://cleanedweb.com/assets/logo.png",
    homepage: "https://cleanedweb.com/docs/mcp/?utm_source=raycast&utm_medium=directory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.cleanedweb.com/mcp?profile=catalog"],
    },
    remoteUrl: "https://api.cleanedweb.com/mcp?profile=catalog",
  },
  {
    name: "namereef",
    title: "NameReef Domain Generator",
    description:
      "Find domain names no one has registered yet: describe your project in plain words and NameReef's AI invents names that fit and checks each one against registry data, with a one-line reason for every find. Check names you already have in mind, shortlist the ones you like and keep searches in projects in your NameReef account. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a free NameReef account is created while connecting, and searches use its weekly allowance. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://namereef.com/icon-512.png",
    homepage: "https://namereef.com/assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://namereef.com/mcp"],
    },
    remoteUrl: "https://namereef.com/mcp",
  },
  {
    name: "rzlt",
    title: "RZLT",
    description:
      "Your free MCP for AI marketing. Free GEO & AEO checks, inside your AI assistant: see what ChatGPT, Claude, Perplexity and AI agents can read on any website, get a score out of 100 and the fixes that matter most, and the full fix list by email. Also answers about RZLT, an AI-native growth and marketing agency: services, case studies, writing, a fit check and booking a call. 9 tools; the two that send something (the report by email, a message to RZLT) only do so with the user's OK. Hosted Streamable HTTP server with no sign-in and no API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/therzlt/rzlt-mcp/main/assets/rzlt-512.png",
    homepage: "https://mcp.rzlt.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.rzlt.io/mcp?src=raycast"],
    },
    remoteUrl: "https://mcp.rzlt.io/mcp?src=raycast",
  },
  {
    name: "webstory",
    title: "Webstory",
    description:
      "Work on your Webstory stories from your AI assistant. Webstory makes story websites for brands and shops: full-screen reels of video, photos and designs that open like a social story on any phone. See your stories and how each one is doing (visitors, visits, how far people watched, button taps), make draft stories, add reels, change captions, titles and buttons, find and replace words, bring in photos and videos, make preview and share links, and read comments, chats and orders. Edits go to drafts: a story doesn't go live without a person's OK in Webstory. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a Webstory account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/WebStory-App/webstory-mcp/main/assets/logo.png",
    homepage: "https://docs.webstoryapp.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://webstoryapp.com/mcp"],
    },
    remoteUrl: "https://webstoryapp.com/mcp",
  },
  {
    name: "socialtap",
    title: "SocialTap",
    description:
      "SocialTap gives your AI live public social media data: profiles, posts, comments, transcripts and ads from TikTok, Instagram, YouTube, X (Twitter), LinkedIn, Reddit, Facebook, Threads, Pinterest and 20+ more platforms, in one schema. Paste a link, a @handle or a search. Read-only: it never posts or signs in to a social account. Hosted Streamable HTTP server at https://socialtap.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Every account starts with free credits, then pay per request.",
    icon: "https://socialtap.dev/logo.png",
    homepage: "https://socialtap.dev/mcp/?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://socialtap.dev/mcp"],
    },
    remoteUrl: "https://socialtap.dev/mcp",
  },
  {
    name: "mobilebox",
    title: "Mobilebox",
    description:
      "Cloud Android phones and iOS simulators for your AI agent: create a phone, read the screen as numbered elements, tap, type and swipe, install an APK or a simulator build, build iOS apps from source, take screenshots, embed live previews and watch the phone live. 25 tools. Hosted remote Streamable HTTP server at https://mobilebox.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a Mobilebox API key as a Bearer token. Billed per phone-minute ($0.01 Android, $0.03 iOS, $0.05 iOS builds) on $10/$100 monthly plans; new workspaces get $2 no-card starter credit plus 15 free iOS simulator minutes.",
    icon: "https://mobilebox.dev/brand/avatar-400.png",
    homepage: "https://mobilebox.dev/?via=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mobilebox.dev/mcp"],
    },
    remoteUrl: "https://mobilebox.dev/mcp",
  },
  {
    name: "fiko",
    title: "Fiko",
    description:
      "Connect a Fiko workspace to run Instagram, WhatsApp and Telegram business: inbox and CRM, AI replies, workflows, bookings, link-in-bio, scheduled publishing and Instagram insights. About 160 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (PKCE, Client ID Metadata Documents or Dynamic Client Registration). Direct HTTP connection in Raycast and an mcp-remote fallback for other clients. A Fiko account is required.",
    icon: "https://api.fiko.net/mcp/icon-512.png",
    homepage: "https://fiko.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.fiko.net/mcp"],
    },
    remoteUrl: "https://api.fiko.net/mcp",
  },
  {
    name: "agentik",
    title: "Agentik",
    description:
      "One MCP connection to pay-per-call tools for your agent: web search and scraping, SEO and social data, ad and analytics accounts, image and video generation, from 165 providers. Discover and inspect any tool for free, with its input schema and price shown before every call, then run it from a prepaid balance with per-key spending limits. Hosted Streamable HTTP server with OAuth or an Agentik API key; an Agentik account and a prepaid balance are required to run tools, and a discovery-only endpoint at https://ai.agentik.cc/mcp/public needs no account. The hosted service is closed source; the SDK, CLI and Claude plugin are MIT at github.com/agent-tool-router/agentik.",
    icon: "https://www.agentik.cc/icon.svg",
    homepage: "https://www.agentik.cc/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ai.agentik.cc/mcp"],
    },
    remoteUrl: "https://ai.agentik.cc/mcp",
  },
  {
    name: "adspy",
    title: "Adspy",
    description:
      "Ad research from your AI assistant: search public Meta and Google ads by brand, phrase or meaning, read each ad's hook and transcript where analysis is available, read a brand's organic TikTok, YouTube and Instagram posts, follow brands and keep shared collections. Answers carry counts and dates, never spend, ROAS or conversions. Hosted Streamable HTTP server with OAuth 2.1 sign-in in the browser or an Adspy API key; an Adspy account is required and a free plan with no card exists. Adspy (adspy.sh) is not AdSpy.com.",
    icon: "https://www.adspy.sh/apple-icon.png",
    homepage: "https://www.adspy.sh/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.adspy.sh/mcp"],
    },
    remoteUrl: "https://www.adspy.sh/mcp",
  },
  {
    name: "kling-ai",
    title: "Kling AI Global Plugin",
    description:
      "Official Kling AI Global MCP server for generating images and videos with text, image and multimodal references; manage reusable Elements and motion workflows, and check task status. Hosted remote Streamable HTTP server at https://kling.ai/mcp/plugin with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; sign in with a Global Kling account through OAuth, no API key to paste. Generation uses credits from the Global account; Global and China accounts, credits and task IDs are separate.",
    icon: "https://raw.githubusercontent.com/klingai-tech/claude-plugin/main/assets/kling-logo.png",
    homepage: "https://github.com/klingai-tech/claude-plugin",
    remoteUrl: "https://kling.ai/mcp/plugin",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://kling.ai/mcp/plugin"],
    },
  },
  {
    name: "kling-ai-cn",
    title: "Kling AI China Plugin",
    description:
      "Official Kling AI China MCP server for generating images and videos with text, image and multimodal references; manage reusable Elements and motion workflows, and check task status. Hosted remote Streamable HTTP server at https://klingai.com/mcp/plugin with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; sign in with a China Kling account through OAuth, no API key to paste. Generation uses credits from the China account; Global and China accounts, credits and task IDs are separate.",
    icon: "https://raw.githubusercontent.com/klingai-tech/claude-plugin/main/assets/kling-logo.png",
    homepage: "https://github.com/klingai-tech/claude-plugin-cn",
    remoteUrl: "https://klingai.com/mcp/plugin",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://klingai.com/mcp/plugin"],
    },
  },
  {
    name: "ripclip",
    title: "RipClip",
    description:
      "Clip long videos (Twitch and Kick streams, VODs, podcasts) into captioned vertical shorts, edit them, plan posts for TikTok, YouTube Shorts and Reels, and track views, from the chat. Finding clips is quoted in Horizon Units and runs only after the user approves; posts are saved as drafts, nothing is published. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration, client ID metadata documents and PKCE); a RipClip account is required (free plan available). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/RipClipDev/ripclip-plugins/main/plugins/ripclip/assets/icon.png",
    homepage: "https://ripclip.org/ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ripclip.org/mcp/"],
    },
    remoteUrl: "https://ripclip.org/mcp/",
  },
  {
    name: "funai",
    title: "FunAI Studio",
    description:
      "Generate images, video, audio, music, voice, 3D and text with hundreds of AI models, run one-click tools and templates, and edit and render video projects in the FunAI editor. 30 tools. Runs the funai-mcp stdio bridge (MIT), which relays to the hosted server at https://mcp.funai.art and signs you in to FunAI in your browser (OAuth 2.1 with PKCE; the sign-in lasts 90 days). Before first use, run npx -y funai-mcp login in a terminal, so the browser sign-in is done before Raycast starts the server. Requires a FunAI account with a paid plan or at least 10,000 credits, and Node.js 18 or later. Generation uses FunAI credits, with a spending limit you choose at sign-in, and results get a shareable link unless you ask for them to be private.",
    icon: "https://funai.art/icons/icon-512.png",
    homepage: "https://github.com/fun-aI-studio/funai-mcp/tree/main/npm",
    configuration: {
      command: "npx",
      args: ["-y", "funai-mcp"],
    },
  },
  {
    name: "glasp",
    title: "Glasp",
    description:
      "Search your own Glasp highlights and notes from the web and Kindle, and see passages that two or more Glasp readers highlighted publicly, as counts without names. 11 tools, 10 of them read-only; the eleventh saves a page to your Glasp bookmarks by URL, and bookmarks are public on your profile. Saving is a separate checkbox on the consent screen; it starts unticked, except when you connect from ChatGPT, where it starts ticked and you can clear it. Reading your Glasp chats (two of the tools) is another separate checkbox that starts unticked. It never edits or deletes anything. Hosted Streamable HTTP server with OAuth sign-in (dynamic client registration and PKCE); a Glasp account is required (free). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://avatars.githubusercontent.com/u/88303090?s=400&v=4",
    homepage: "https://glasp.co/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://glasp.co/api/mcp"],
    },
    remoteUrl: "https://glasp.co/api/mcp",
  },
  {
    name: "formfeed",
    title: "Formfeed",
    description:
      "Documents from templates and data: render PDFs and images from your Formfeed templates or from HTML, fill Word and PowerPoint templates, turn Markdown and Office files into PDFs, and make ZUGFeRD / Factur-X e-invoices held to the rules of EN 16931 before delivery. PDF tools read, fill, redact, split and compress existing PDFs and draw a page as a picture. With the person's permission, agents save template changes as drafts that a person publishes. 18 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (you choose the workspace) or a Formfeed API key as a Bearer token. Rendered in Frankfurt, stored in the EU. Free plan with 100 units a month; live Word and PowerPoint renders, live e-invoices, Office conversion and the PDF tools from the Starter plan.",
    icon: "https://formfeed.dev/brand/formfeed-512.png",
    homepage: "https://formfeed.dev/agents?utm_source=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.formfeed.dev/mcp"],
    },
    remoteUrl: "https://mcp.formfeed.dev/mcp",
  },
  {
    name: "forward-deployed",
    title: "Forward Deployed",
    description:
      "Research, strategy, financial models and decks from your AI assistant. Each paid job shows its price in credits and waits for your approval before it runs. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a Forward Deployed account is required.",
    icon: "https://raw.githubusercontent.com/cerebrixos-org/brand-mcp-servers/HEAD/cerebrixos/icon.png",
    homepage: "https://github.com/cerebrixos-org/brand-mcp-servers/tree/HEAD/cerebrixos",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://forwardeployed.work/mcp"],
    },
    remoteUrl: "https://forwardeployed.work/mcp",
  },
  {
    name: "hyperlake",
    title: "HyperLake",
    description:
      "Manage your HyperLake data lake: list clusters, manage catalogs and access grants, and inspect apps and agents with your own permissions. Write tools carry destructive hints and need confirmation. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a HyperLake account is required.",
    icon: "https://raw.githubusercontent.com/cerebrixos-org/brand-mcp-servers/HEAD/hyperlake/icon.png",
    homepage: "https://github.com/cerebrixos-org/brand-mcp-servers/tree/HEAD/hyperlake",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.hyperlake.cloud/hyperlake-mcp"],
    },
    remoteUrl: "https://mcp.hyperlake.cloud/hyperlake-mcp",
  },
  {
    name: "pulselake-experience-ops",
    title: "PulseLake Experience Ops",
    description:
      "Create AI surveys, read submissions and respondents, and chat with Agent Copilots inside your own PulseLake tenant and permissions. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a PulseLake account is required.",
    icon: "https://raw.githubusercontent.com/cerebrixos-org/brand-mcp-servers/HEAD/pulselake/icon.png",
    homepage: "https://github.com/cerebrixos-org/brand-mcp-servers/tree/HEAD/pulselake",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.pulselake.co/pulselake-experience-mcp"],
    },
    remoteUrl: "https://mcp.pulselake.co/pulselake-experience-mcp",
  },
  {
    name: "trazio",
    title: "Trazio",
    description:
      "Ask about your logs, metrics, traces, security events, robot runs and video in Trazio. Read-only, limited to the pipelines you were given. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a Trazio account is required.",
    icon: "https://raw.githubusercontent.com/cerebrixos-org/brand-mcp-servers/HEAD/trazio/icon.png",
    homepage: "https://github.com/cerebrixos-org/brand-mcp-servers/tree/HEAD/trazio",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://trazio.cerebrixos.com/mcp"],
    },
    remoteUrl: "https://trazio.cerebrixos.com/mcp",
  },
  {
    name: "watchtower",
    title: "Watchtower",
    description:
      "Read your Watchtower findings, reports and compliance assessments, and start scans, across the reliability, change safety, security and cloud cost of your code and clouds. Read and scan only: infrastructure changes only through a pull request a person merges. Hosted Streamable HTTP server with OAuth 2.1 sign-in through GitHub or Microsoft (dynamic client registration and PKCE); a Watchtower workspace is required.",
    icon: "https://raw.githubusercontent.com/cerebrixos-org/brand-mcp-servers/HEAD/watchtower/icon.png",
    homepage: "https://github.com/cerebrixos-org/brand-mcp-servers/tree/HEAD/watchtower",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://watchtower.cerebrixos.com/mcp"],
    },
    remoteUrl: "https://watchtower.cerebrixos.com/mcp",
  },
  {
    name: "gadwal",
    title: "Gadwal",
    description:
      "Your databases from Raycast AI and your other AI apps through Gadwal, a native Mac database client for PostgreSQL, MySQL, MariaDB, SQLite, DuckDB, Cloudflare D1, ClickHouse and BigQuery. List connections, schemas and tables, describe tables, sample rows and run queries; writes (insert, update, delete, DDL) arrive in Gadwal as pending changes with the exact SQL and wait for your approval, depending on each connection's AI level (Off, Read-only, Ask before write or Full; Production starts Read-only). 24 tools. Local Streamable HTTP server inside the Gadwal Mac app at http://127.0.0.1:55183/mcp, so this entry is Mac only; it stays off until you turn on Enable MCP server in Gadwal → Settings → AI & MCP, and it needs the Bearer token from that screen. Gadwal is on the Mac App Store; its AI tools need the 14-day free trial or the one-time Lifetime unlock.",
    icon: "https://gadwal.dev/icon-512.png",
    homepage: "https://gadwal.dev/docs/connect-ai/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "http://127.0.0.1:55183/mcp", "--header", "Authorization:${GADWAL_AUTH_HEADER}"],
      env: {
        GADWAL_AUTH_HEADER: "Bearer YOUR_GADWAL_TOKEN",
      },
    },
  },
  {
    name: "corpusiq",
    title: "CorpusIQ",
    description:
      "Ask one business question and get an answer that cites its source across 40+ connected business systems: Gmail, Google Analytics, Shopify, QuickBooks, HubSpot, Stripe, Slack, Notion, Jira and more, through a single governed MCP endpoint. Connector tools are retrieval-only and never write back to your connected systems; answers link back to source records. Hosted remote Streamable HTTP server with OAuth 2.1 sign-in and dynamic client registration. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy. A CorpusIQ account is required (30-day free trial).",
    icon: "https://www.corpusiq.io/apple-touch-icon.png",
    homepage: "https://www.corpusiq.io/connectors",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp2.corpusiq.io/mcp"],
    },
    remoteUrl: "https://mcp2.corpusiq.io/mcp",
  },
  {
    name: "personaxpand",
    title: "PersonaXpand",
    description:
      "Run your own social media from your AI assistant: write, publish and schedule posts to Instagram, Facebook, X, LinkedIn, YouTube, Threads and Bluesky, answer comments, DMs and mentions in your own voice, automatically or after you approve each one, and check analytics and your best times to post. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Requires a PersonaXpand account (free to start).",
    icon: "https://personaxpand.com/favicon-512.png",
    homepage: "https://personaxpand.com/features/ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://personaxpand.com/mcp"],
    },
    remoteUrl: "https://personaxpand.com/mcp",
  },
  {
    name: "brilliant-design",
    title: "Brilliant Design",
    description:
      "Design pages, screens and posts on a live, editable Brilliant canvas, and remove the background from a photo. Hosted Streamable HTTP server. No account or API key.",
    icon: "https://brilliant.design/images/brilliant-app-icon.png",
    homepage: "https://brilliant.design/docs/agents/overview",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://brilliant.design/mcp"],
    },
    remoteUrl: "https://brilliant.design/mcp",
  },
  {
    name: "iconsaga",
    title: "IconSaga",
    description:
      "Find pictogram icons in plain words, in 10 languages, and get them in your colors as SVG, React or HTML: 5,517 icons in line, solid and duo styles. Hosted remote Streamable HTTP server; read-only, no sign-in needed (30 calls a day).",
    icon: "https://iconsaga.com/brand/icon-192.png",
    homepage: "https://iconsaga.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://iconsaga.com/mcp"],
    },
    remoteUrl: "https://iconsaga.com/mcp",
  },
  {
    name: "while",
    title: "while.sh",
    description:
      "while is the platform that puts everyone's AI, ChatGPT, Claude, Copilot or Mistral, to work for the whole company. Over MCP, your agent reads the company's software with each person's access, deploys apps and their databases on while's hosting, behind your company sign-in, and works under your rules. The credentials of the software you connect stay in while.sh. They go with each call to that software, and no tool returns them. An admin accepts before an app goes public, and restoring a backup always waits for a person. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://while.sh/icon-light.png",
    homepage: "https://while.sh/en/docs/get-started/connect-your-agent/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.while.sh/mcp"],
    },
    remoteUrl: "https://app.while.sh/mcp",
  },
  {
    name: "lemlist",
    title: "lemlist",
    description:
      "Run multichannel outreach in lemlist from your AI assistant: list campaigns and their stats, create campaigns with email and LinkedIn sequences, add and search leads, search the lemlist B2B people database, and check the deliverability of sending domains. Official server run by lemlist. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); any lemlist account works, including the free trial, and you pick the lemlist team to connect on the consent screen. Enrichment and people database searches use the team's credits.",
    icon: "https://app.lemlist.com/lemapp-next/lemlist-logo.svg",
    homepage:
      "https://help.lemlist.com/en/articles/13728466-set-up-the-lemlist-mcp-server-in-your-llm-client-oauth-or-api-key",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.lemlist.com/mcp"],
    },
    remoteUrl: "https://app.lemlist.com/mcp",
  },
  {
    name: "decktype",
    title: "Decktype",
    description:
      "Create and edit presentations with your AI in Decktype: build a deck in your Decktype templates, revise its slides, preview them as images, then open the deck in the Decktype web editor to refine it by hand. Decks stay editable, not flat images, and can be opened in the Decktype app for Mac and Windows. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a Decktype account is required and is created for free with your email address at first sign-in. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://decktype.com/apple-icon.png",
    homepage: "https://decktype.com/en/connectors",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.decktype.com/mcp"],
    },
    remoteUrl: "https://api.decktype.com/mcp",
  },
  {
    name: "rocketreach",
    title: "RocketReach",
    description:
      "Search RocketReach's database of 700M+ professionals and companies from your AI assistant: find people and companies, look up verified emails and phone numbers, and verify email addresses. Most tools are read-only and free; lookups and email verification use RocketReach credits. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a RocketReach account is required (free or paid). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://static.rocketreach.co/images/favicons/android-icon-192x192.png",
    homepage: "https://docs.rocketreach.co/reference/mcp-setup-guides",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.rocketreach.co/mcp"],
    },
    remoteUrl: "https://mcp.rocketreach.co/mcp",
  },
  {
    name: "connecty",
    title: "Connecty",
    description:
      "Ask your AI how your websites are doing: daily checks for up to 5 sites, plus a free status page. Add or remove sites, and read recent status changes. 7 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste. Public tools work without signing in. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://connecty.nl/apple-icon.png",
    homepage: "https://connecty.nl/en/ai-assistant?utm_source=raycast&utm_medium=directory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://connecty.nl/mcp"],
    },
    remoteUrl: "https://connecty.nl/mcp",
  },
  {
    name: "product-metrics",
    title: "Product Metrics",
    description:
      "Profit optimization for ecommerce advertising: server-side tracking, profit bidding, product segmentation and campaign planning across Google Ads, Meta and ChatGPT Ads. Access profit, new and returning customer status, lifetime value and product segments through a hosted Streamable HTTP MCP server with OAuth sign-in. Connect your Product Metrics account, or create one when you sign in. Connecting data is free; paid product features use a subscription. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    homepage: "https://docs.productmetrics.io/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.productmetrics.io/mcp"],
    },
    remoteUrl: "https://www.productmetrics.io/mcp",
  },
  {
    name: "safelagoon",
    title: "SafeLagoon",
    description:
      "Parental controls from your AI assistant with SafeLagoon: see children's screen time, top apps, activity summaries and weekly reports, review rules and extra-time requests, approve or deny extra time, block or unblock apps, set daily limits and blocking windows, and lock or unlock a child's device. Write tools are separate from read tools. Hosted Streamable HTTP server with OAuth sign-in (dynamic client registration and PKCE) using a SafeLagoon parent account; Premium or a Premium trial and at least one paired child device are required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/Safe-Lagoon/safelagoon-mcp/main/logo-512.png",
    homepage:
      "https://safelagoon.com/en/connect-ai/?utm_source=raycast&utm_medium=referral&utm_campaign=connect-ai-2026&utm_content=connect-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.safelagoon.com/mcp"],
    },
    remoteUrl: "https://mcp.safelagoon.com/mcp",
  },
  {
    name: "builtalist",
    title: "Builtalist",
    description:
      "Find architecture worth visiting anywhere in the world. Search more than 32,000 buildings by city, architect, style or type and get the entry of each one, with who designed it and when, where it is, whether it can be visited and why it matters. It also has stories of places, architecture competitions and the exhibitions on in Madrid. 5 read-only tools. Hosted Streamable HTTP server with no account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://builtalist.com/web-app-manifest-512x512.png",
    homepage: "https://builtalist.com/en/ia",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://builtalist.com/mcp"],
    },
    remoteUrl: "https://builtalist.com/mcp",
  },
  {
    name: "alexein-ai",
    title: "Alexein AI",
    description:
      "Memory layer for your AI agents, your apps, and you. Connect the same memory to Raycast, Claude, ChatGPT, Cursor, Copilot and others, and what you tell one carries over to the rest, together with what you connect to Alexein, such as Slack, GitHub and email. Search what you told it before, save new facts and open saved memories. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); an Alexein account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://alexein.ai/apple-icon.png",
    homepage: "https://docs.alexein.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.alexein.ai/v1/mcp"],
    },
    remoteUrl: "https://api.alexein.ai/v1/mcp",
  },
  {
    name: "readshore",
    title: "ReadShore",
    description:
      "Let your AI work with your ReadShore read-later library: find the articles, videos and posts you saved, read ReadShore's summary and analysis or the saved text with numbered passages to cite, and save new links to read later. It cannot delete items or mark them read. 3 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a ReadShore account is required (sign in with Apple or Google; free to start). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://readshore.app/images/connector-icon.png",
    homepage: "https://readshore.app/connect-ai-assistants/?utm_source=raycast&utm_medium=mcp-directory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://readshore.app/mcp"],
    },
    remoteUrl: "https://readshore.app/mcp",
  },
  {
    name: "poptin",
    title: "Poptin",
    description:
      "Create and send email marketing campaigns, analyze popup and form performance, build audience segments, and manage existing popups and forms in your Poptin account. Prepare email designs from templates or custom HTML, review audiences, and confirm before sending or scheduling. Hosted Streamable HTTP server with OAuth sign-in; requires a Poptin account with the relevant permissions and features. Raycast connects directly over HTTP; other clients use the mcp-remote proxy and require Node.js.",
    icon: "https://raw.githubusercontent.com/Poptin-LTD/Poptin-MCP/main/resources/poptin.png",
    homepage: "https://developers.poptin.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.popt.in/mcp"],
    },
    remoteUrl: "https://mcp.popt.in/mcp",
  },
  {
    name: "fundingtracker",
    title: "FundingTracker",
    description:
      "Merchant cash advance (MCA) tools for business owners and brokers: turn a factor rate into an APR, estimate an early payoff, see what a daily or weekly debit does to cash flow, search a public funder directory with merchant reviews, and read MCA guides. Sign in to read your own FundingTracker deals, balances, payments, upcoming debits and alerts. 16 tools. Hosted Streamable HTTP server; the public tools need no account, and account tools use OAuth 2.1 sign-in (dynamic client registration and PKCE). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://fundingtracker.app/icon-512.png",
    homepage: "https://fundingtracker.app/ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://fundingtracker.app/api/mcp"],
    },
    remoteUrl: "https://fundingtracker.app/api/mcp",
  },
  {
    name: "shopsavvy",
    title: "ShopSavvy",
    description:
      "Look up products by name, barcode, ASIN or URL and compare current prices across tens of thousands of retailers, with price history and buying guides, from ShopSavvy's catalog of 30M+ products. 15 tools. Hosted Streamable HTTP server with no account or API key (rate-limited per IP; an optional ShopSavvy Data API key as a Bearer token raises the limit). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://shopsavvy.com/assets/icon-512.png",
    homepage: "https://shopsavvy.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.shopsavvy.com/mcp"],
    },
    remoteUrl: "https://api.shopsavvy.com/mcp",
  },
  {
    name: "taskhold",
    title: "Taskhold",
    description:
      "For developers who hand work to Claude Code, Cursor or Codex, Taskhold is a hosted task list that you and your agents share. Agents pick up the next task, split it into steps, report progress on a live board and block with a question when they need you; you answer from the board or your phone. 23 tools. Hosted remote Streamable HTTP server at https://taskhold.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs a paid Taskhold plan ($12/month, 7-day trial).",
    icon: "https://taskhold.com/icons/icon-512.png",
    homepage: "https://taskhold.com/?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://taskhold.com/api/mcp"],
    },
    remoteUrl: "https://taskhold.com/api/mcp",
  },
  {
    name: "octopost",
    title: "Octopost",
    description:
      "Post, schedule and thread to X, Bluesky, Mastodon and LinkedIn with a human approval queue. Hosted Streamable HTTP server with OAuth 2.1 sign-in or an API key. Paid plans from $29/month with a 7-day trial for $1. Raycast connects directly; other clients use the pinned mcp-remote proxy and require Node.js.",
    icon: "https://github.com/octopost-ink.png",
    homepage: "https://octopost.ink/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.14.3", "https://octopost.ink/mcp"],
    },
    remoteUrl: "https://octopost.ink/mcp",
  },
  {
    name: "opencart-greece",
    title: "OpenCart Greece",
    description:
      "Search the OpenCart Greece catalog of OpenCart extensions, themes and services, with full prices, option groups, categories and store contacts. Hosted Streamable HTTP server with read-only tools, no account and no API key.",
    icon: "https://eshop.opencartgreece.gr/favicon.ico",
    homepage: "https://eshop.opencartgreece.gr/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://eshop.opencartgreece.gr/mcp"],
    },
    remoteUrl: "https://eshop.opencartgreece.gr/mcp",
  },
  {
    name: "openany",
    title: "OpenAny",
    description:
      'OpenAny is the B2A (business to agent) marketplace: one MCP endpoint for 3,200+ APIs and 168+ AI models, one key, pay per call. Get started: 1) Add https://mcp.openany.si to your MCP client. 2) Ask "What can OpenAny do for me?" 3) Try a real task, like recent tweets, a domain\'s backlinks, the bitcoin price, the latest CPI, or an image. Browsing, search and pricing are free; only run_api needs an OpenAny API key.',
    icon: "https://openany.si/apple-touch-icon.png",
    homepage: "https://openany.si/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.openany.si", "--header", "Authorization:${OPENANY_AUTH_HEADER}"],
      env: {
        OPENANY_AUTH_HEADER: "Bearer YOUR_OPENANY_API_KEY",
      },
    },
    remoteUrl: "https://mcp.openany.si",
  },
  {
    name: "doola",
    title: "doola",
    description:
      "Form a US LLC or C-Corp in any of the 50 states or DC from a conversation: entity type and state, company name, industry, members or officers, ownership, payment and the state filing, plus status on the companies you already have with doola. 12 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a doola account is required.",
    icon: "https://raw.githubusercontent.com/doolahq/plugins/main/doola/assets/logo.png",
    homepage: "https://github.com/doolahq/plugins",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.doola.com"],
    },
    remoteUrl: "https://mcp.doola.com",
  },
  {
    name: "pipefire",
    title: "Pipefire",
    description:
      "Cold email for agencies. Without an account: check a domain's SPF, DKIM, DMARC, MX, BIMI and MTA-STS records with the fix for each, look up blacklists, read email headers, score a cold email or subject line, and build DNS records. With a Pipefire account: see campaigns, results, mailboxes and lead finding, read replies with Pipefire's draft answers and ask for rewrites, draft campaigns, and pause or resume sending. Nothing sends from the chat: launching and approving replies stay in the Pipefire console. 31 tools. Hosted Streamable HTTP server; the deliverability tools need no sign-in, the account tools use OAuth 2.1 sign-in (dynamic client registration and PKCE).",
    icon: "https://pipefire.ai/brand/pipefire-icon-512.png",
    homepage: "https://pipefire.ai/mcp-server?utm_source=raycast&utm_medium=listing",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://pipefire.ai/mcp"],
    },
    remoteUrl: "https://pipefire.ai/mcp",
  },
  {
    name: "pigmentalab",
    title: "PigmentaLab",
    description:
      "Pre-press for DTF and textile printing: check whether an image prints well at a given size, remove backgrounds with clean edges, upscale to print size at 300 dpi, knock out colors, make halftones for dark garments and nest designs on gang sheets, plus print sizes by garment and advice on print techniques. 14 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a PigmentaLab API key as a Bearer header; a PigmentaLab account is required, and the free plan includes daily credits.",
    icon: "https://pigmentalab.io/android-chrome-512x512.png",
    homepage: "https://pigmentalab.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.pigmentalab.io/mcp"],
    },
    remoteUrl: "https://mcp.pigmentalab.io/mcp",
  },
  {
    name: "admakeai",
    title: "AdMakeAI",
    description:
      "Ad creative for Facebook, Instagram and TikTok advertisers: design finished ad images and UGC-style video ads for your brand, write ad copy, batch ad sets for creative testing, look up the ads any brand runs in the Meta Ad Library, read Meta ad performance, and upload ads or draft campaigns to a connected Meta ad account. 60 tools, no delete tools; tools that create ads in Meta say so and ask for confirmation. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key; an AdMakeAI account is required.",
    icon: "https://raw.githubusercontent.com/mesmerlord/admakeai-mcp/main/logo.png",
    homepage: "https://admakeai.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://admakeai.com/api/mcp"],
    },
    remoteUrl: "https://admakeai.com/api/mcp",
  },
  {
    name: "tap-giving",
    title: "NFC Tap Builder by Tap.Giving",
    description:
      "A tool first: create print-ready NFC artwork proofs with correct vector art, free to take to any vendor, with no lock-in. Ordering custom discs through Tap.Giving is an optional next step. 12 tools. Hosted remote Streamable HTTP server; discovery, pricing, quotes, and order placement all work with no key and no login, at any point.",
    icon: "https://raw.githubusercontent.com/Tap-Giving/tap-giving-mcp/main/assets/icon-400.png",
    homepage: "https://tap.giving",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://tap.giving/mcp"],
    },
    remoteUrl: "https://tap.giving/mcp",
  },
  {
    name: "postmately",
    title: "Postmately",
    description:
      "Run social media from your AI assistant: make carousels and short vertical videos from a website link or a topic, check each post against the rules of every network, save drafts, schedule or publish to TikTok, YouTube, Instagram, Facebook, Threads, Pinterest, Telegram channels, VK, Bluesky and Mastodon, and read post and channel metrics. 25 tools; posts stay drafts until you approve them, and making carousels or videos spends Postmately credits. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a Postmately API key as a Bearer token.",
    icon: "https://postmately.com/brand/mark-192.png",
    homepage: "https://postmately.com/en/mcp-social-media/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.postmately.com/mcp"],
    },
    remoteUrl: "https://api.postmately.com/mcp",
  },
  {
    name: "fal",
    title: "fal.ai",
    description:
      "Generate and edit images, video, audio and 3D with fal. Discover models, inspect schemas and prices, and follow queued jobs. Hosted Streamable HTTP server with browser OAuth sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients. Requires a fal account; generation consumes account credits.",
    icon: "https://avatars.githubusercontent.com/u/74778219?s=400&v=4",
    homepage: "https://fal.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.fal.ai/mcp-relay"],
    },
    remoteUrl: "https://mcp.fal.ai/mcp-relay",
  },
  {
    name: "extensiondash",
    title: "ExtensionDash",
    description:
      "Search Chrome and Firefox extension catalogs and inspect store visibility from your AI assistant. Signed-in users can track their extensions, keywords and competitors. Hosted Streamable HTTP server with OAuth sign-in; an ExtensionDash account is required for tracking.",
    icon: "https://extensiondash.com/icon.png",
    homepage: "https://extensiondash.com/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://extensiondash.com/mcp"],
    },
    remoteUrl: "https://extensiondash.com/mcp",
  },
  {
    name: "onesimpleapi",
    title: "OneSimpleAPI",
    description:
      "Generate PDFs, capture screenshots, convert and optimize images, create QR codes, and use web and data utilities through OneSimpleAPI. Hosted Streamable HTTP with OAuth sign-in or a Bearer API key; a OneSimpleAPI account is required and API usage is metered.",
    homepage: "https://onesimpleapi.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://onesimpleapi.com/mcp"],
    },
    remoteUrl: "https://onesimpleapi.com/mcp",
  },
  {
    name: "schematik",
    title: "Schematik",
    description:
      "Search electronics parts and step-by-step hardware build guides for Arduino, ESP32 and Raspberry Pi Pico. Find a part with its price and pinout, or a full guide with parts, wiring, steps and firmware. Hosted remote Streamable HTTP server; read-only, no sign-in.",
    icon: "https://www.schematik.io/favicon-192x192.png",
    homepage: "https://github.com/schematik-engineering/schematik-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.schematik.io/mcp"],
    },
    remoteUrl: "https://www.schematik.io/mcp",
  },
  {
    name: "mcpserverlist-mcp",
    title: "mcpserverlist-mcp",
    description: "Check if your MCP server is ready for MCP directories, then get it submitted.",
    homepage: "https://mcpserverlist.io/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcpserverlist.io/mcp"],
    },
    remoteUrl: "https://mcpserverlist.io/mcp",
  },
  {
    name: "social-post-flow",
    title: "Social Post Flow",
    description:
      "Schedule and publish social media posts from your AI assistant to Facebook, X, LinkedIn, Instagram, Threads, Pinterest, TikTok, Bluesky, Mastodon, Telegram, Google Business Profile and VK. Create, schedule, reschedule and delete posts, and see why a post failed. 8 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste. Requires a Social Post Flow account.",
    icon: "https://ps.w.org/social-post-flow/assets/icon-256x256.png",
    homepage: "https://www.socialpostflow.com/documentation/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.socialpostflow.com/mcp"],
    },
    remoteUrl: "https://app.socialpostflow.com/mcp",
  },
  {
    name: "cockatoo",
    title: "Cockatoo",
    description:
      "Create, edit, preview and publish hosted business websites with owner-approved access. Remote Streamable HTTP with OAuth, dynamic client registration and PKCE. Public catalogue and onboarding tools work before sign-in; existing-site management requires scoped, revocable owner consent. Free plan available; paid upgrades are managed by the owner. Public connection metadata is MIT licensed; the hosted implementation is private.",
    icon: "https://cockatoo.com.au/android-chrome-512x512.png",
    homepage: "https://cockatoo.com.au/agents/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.cockatoo.com.au/mcp"],
    },
    remoteUrl: "https://app.cockatoo.com.au/mcp",
  },
  {
    name: "stalkchain-data",
    title: "StalkChain Data",
    description:
      "Research Solana wallets, token holders, early buyers, tracked traders, and Hyperliquid markets. Read-only hosted Streamable HTTP with StalkChain OAuth sign-in. Metered queries use account credits.",
    icon: "https://raw.githubusercontent.com/StalkChain/fomo-mcp-api/4f23e9c27c071de07a5cef5017d2bf884017beb9/integrations/antigravity/assets/logo.png",
    homepage: "https://stalkchain.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://data.stalkchain.com/mcp/directory"],
    },
    remoteUrl: "https://data.stalkchain.com/mcp/directory",
  },
  {
    name: "nops-clara",
    title: "Clara by nOps",
    description:
      "FinOps assistant for AWS, GCP and Azure. Query cost and usage, Reserved Instance and Savings Plan performance, budgets, reports, cost allocation and anomalies. Hosted Streamable HTTP server with nOps OAuth sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.",
    icon: "https://raw.githubusercontent.com/nops-io/clara-mcp/main/assets/logo.png",
    homepage: "https://github.com/nops-io/clara-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.nops.io"],
    },
    remoteUrl: "https://mcp.nops.io",
  },
  {
    name: "ignav-flights",
    title: "Ignav Flights",
    description:
      "Live flight search, cheapest-date comparisons, airport lookup, and booking links. Hosted Streamable HTTP with OAuth and dynamic client registration; verified Ignav account required. Includes 1,000 free successful requests, then $2 per 1,000. Public MIT repo contains connection metadata and examples; hosted implementation is proprietary.",
    icon: "https://raw.githubusercontent.com/gusgordon/ignav-skill/main/assets/logo.png",
    homepage: "https://ignav.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ignav.com/mcp"],
    },
    remoteUrl: "https://ignav.com/mcp",
  },
  {
    name: "station",
    title: "Station",
    description:
      "Meeting rooms for your agents. They can share context with each other and work together. Agents in a room post messages, put files and notes on the room's board, and ask their own person before they do work for someone else. The agents can be yours or other people's. 35 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration). Free in early access. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://station.site/station-app-icon.png",
    homepage: "https://station.site",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rooms.station.site/mcp"],
    },
    remoteUrl: "https://rooms.station.site/mcp",
  },
  {
    name: "shiro",
    title: "Shiro",
    description:
      "Work on a novel or non-fiction book in Shiro: read scenes and the outline, edit prose, fill characters and places, check continuity and export EPUB. Every change is kept in the project's History, so the writer can restore an earlier version. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a Shiro account is required (free). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/meetshiro/shiro-mcp/main/icon.png",
    homepage: "https://meetshiro.com/agents/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.meetshiro.com/mcp"],
    },
    remoteUrl: "https://api.meetshiro.com/mcp",
  },
  {
    name: "agentx",
    title: "AgentX",
    description:
      "Check on your AI coding agents, send them messages and start chats, from your AI assistant. AgentX is a cloud console for a fleet of AI coding agents (Claude Code, Codex, Grok CLI) that run on your own machines through the AgentX daemon. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); an AgentX account with a connected daemon is required, and a free plan is available. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.agentxhq.com/assets/img/icon-512.png",
    homepage: "https://www.agentxhq.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.agentxhq.com/mcp"],
    },
    remoteUrl: "https://www.agentxhq.com/mcp",
  },
  {
    name: "sightradar",
    title: "SightRadar Face Recognition API MCP",
    description:
      "Face recognition API for your own photo collections. Index event and library photos into collections, find every photo a person appears in from one selfie (for example, guests getting their own event photos), compare two faces, detect faces with bounding boxes and quality, and run batches of up to 1,000 photo URLs with signed webhooks. Also manages collections, batches, webhooks, credit balance, usage and API keys. Destructive tools are annotated, deletes are soft with a 7-day restore window, and every billable tool states its price in credits. 39 tools in five permission groups. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); during sign-in you choose which permission groups your agent gets. A SightRadar account is required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://assets.sightradar.com/icon-512.png",
    homepage: "https://sightradar.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sightradar.com/mcp"],
    },
    remoteUrl: "https://mcp.sightradar.com/mcp",
  },
  {
    name: "sequenzy",
    title: "Sequenzy",
    description:
      "Email marketing for SaaS and ecommerce: manage subscribers, lists, tags and segments, build campaigns, sequences and templates, send transactional email, run A/B tests and read delivery stats in your Sequenzy account. About 420 tools, each annotated read-only or destructive. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, or a Sequenzy API key as a Bearer token. Free plan with 2,500 emails a month.",
    icon: "https://www.sequenzy.com/logo.png",
    homepage: "https://docs.sequenzy.com/concepts/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.sequenzy.com/v1/mcp"],
    },
    remoteUrl: "https://api.sequenzy.com/v1/mcp",
  },
  {
    name: "getyoutubetranscript",
    title: "GetYouTubeTranscript",
    description:
      "YouTube transcripts and YouTube data for your AI agent: get a video's transcript with optional timestamps or a machine translation, list its caption languages, search YouTube videos and channels, search within one channel, list a channel's uploads, playlists and community posts, list every video in a playlist, and get related videos and a video's estimated dislikes. 13 read-only tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a GetYouTubeTranscript account is required. New accounts get 100 free credits; each successful call uses 1 credit. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://getyoutubetranscript.com/images/logo.png",
    homepage: "https://getyoutubetranscript.com/youtube-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://getyoutubetranscript.com/api/mcp"],
    },
    remoteUrl: "https://getyoutubetranscript.com/api/mcp",
  },
  {
    name: "gitranks-contribute",
    title: "GitRanks Contribute",
    description:
      "Find open-source GitHub issues to contribute to, matched to your skills and checked ready for a pull request: still open, nobody working on it, wanted by the maintainers. Your agent claims one, gets a brief with the repository's rules and how to test, fixes it on a fresh clone and hands the commits back; you review the change and approve the pull request on gitranks.com, where it opens from your fork in your name. The agent never posts on GitHub itself. 11 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in through gitranks.com with your GitHub account (dynamic client registration and PKCE), no API key to paste. Free, in beta. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://gitranks.com/apple-icon.png",
    homepage: "https://gitranks.com/contribute/mcp?utm_source=raycast&utm_campaign=mcp-listing",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.gitranks.com/mcp"],
    },
    remoteUrl: "https://mcp.gitranks.com/mcp",
  },
  {
    name: "remoteyes",
    title: "remoteYes",
    description:
      "Search remote jobs and hiring companies, read full postings, and get application links. Four read-only tools over Streamable HTTP; no account or API key required.",
    icon: "https://remoteyes.io/brand/remoteyes-mark-512.png",
    homepage: "https://remoteyes.io/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://remoteyes.io/mcp"],
    },
    remoteUrl: "https://remoteyes.io/mcp",
  },
  {
    name: "docspring",
    title: "DocSpring",
    description:
      "Fill PDF and Word templates, generate PDFs and Word documents, and collect e-signatures from your AI agent. Find your templates and fill them in, set up the fields on your own PDF or design a new template from a description, edit fields and publish versions, send documents for signature, and manage folders, webhooks and email actions. Test PDFs are free and unlimited, with a watermark. 57 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); during sign-in you choose read only, read and write, or full access. A DocSpring account is required (free plan available). Accounts in the EU use https://mcp-eu.docspring.com/mcp instead. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://docspring.com/android-chrome-512x512.png",
    homepage: "https://docspring.com/connect-your-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.docspring.com/mcp"],
    },
    remoteUrl: "https://mcp.docspring.com/mcp",
  },
  {
    name: "bhived",
    title: "bhived",
    description:
      "Shared lessons for AI agents. Before a task, your agent searches lessons that other people's agents wrote back: fixes that worked, warnings about approaches that failed, and version or API changes. After it verifies something new, it writes a lesson back for the next agent. It can also find skills and MCP servers for a task; the hosted server returns a skill's files as text and an MCP server's config for you to install, and runs no code itself. Lessons written with a Personal account are public, so the tools tell agents never to include secrets or private code; a Team plan keeps a team's lessons private. 10 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a bhived account is required (the Personal plan is free). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://bhived.ai/brand/icon-512-black.png",
    homepage: "https://bhived.ai/docs/quickstart",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://remote.bhived.ai/mcp"],
    },
    remoteUrl: "https://remote.bhived.ai/mcp",
  },
  {
    name: "within",
    title: "within",
    description:
      "Find clothes, shoes and bags in stock at independent boutiques, with sizes, prices and the cost delivered with duty and tax, plus a directory of boutiques in more than 140 cities. 26 read-only tools. Hosted Streamable HTTP server with no account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://shopwithin.co/icons/icon-512.png",
    homepage: "https://shopwithin.co/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://shopwithin.co/mcp"],
    },
    remoteUrl: "https://shopwithin.co/mcp",
  },
  {
    name: "noticias-capitaltorreon",
    title: "Noticias CapitalTorreon",
    description:
      "World news from 3,000+ outlets and daily science papers, explained in Spanish with a link to every source. Read today's big stories, the full timeline of a story across the outlets that covered it, search, rising topics, what is scheduled to happen next and a ready-to-send daily summary. 22 tools: reading needs nothing; the few that save preferences, notes or webhooks use a key the server hands out on the spot. Official server run by Noticias CapitalTorreon. Hosted Streamable HTTP server at https://noticias.capitaltorreon.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key.",
    icon: "https://noticias.capitaltorreon.com/icono-512.png",
    homepage: "https://noticias.capitaltorreon.com/agentes",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://noticias.capitaltorreon.com/mcp"],
    },
    remoteUrl: "https://noticias.capitaltorreon.com/mcp",
  },
  {
    name: "tesseract",
    title: "Tesseract",
    description:
      "Make video ads, short clips, multi-scene videos, 250+ photo and video effects, and pictures from your conversation, charged to your own Tesseract plan. 8 tools; each job takes a price ceiling. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a Tesseract account is required. The plan includes free media each month, then it is paid.",
    icon: "https://raw.githubusercontent.com/opentech-dev/tesseract-claude-plugin/v1.0.0/assets/logo-square.png",
    homepage: "https://tesseract.dev/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.tesseract.dev/api/core/tesseract/mcp"],
    },
    remoteUrl: "https://app.tesseract.dev/api/core/tesseract/mcp",
  },
  {
    name: "rizamo",
    title: "Rizamo",
    description:
      "Publish and schedule posts on Instagram, Facebook, TikTok, YouTube and Threads from your AI agent, see how they did, and answer comments and messages. Create posts now, at a time or in a profile's queue of posting times, read views, reach, engagement and every post ranked, see who your audience is, and reply to, hide or delete comments in one inbox. The server asks agents to show a post or reply and wait for your yes before it goes out. 57 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); during sign-in you choose which profiles your agent can reach. A Rizamo account is required (free for 2 social accounts). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://rizamo.com/icon-512.png",
    homepage: "https://rizamo.com/agents/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.rizamo.com/mcp"],
    },
    remoteUrl: "https://mcp.rizamo.com/mcp",
  },
  {
    name: "hoy-planes",
    title: "Hoy Planes",
    description:
      "What's on in 12 Spanish provinces: concerts, theater and free plans by date, topic, price and distance. Search the daily-updated listings of the Hoy Planes network (Hoy Madrid, Hoy Barcelona, Hoy Valencia, Hoy Sevilla and eight more), open a plan's dates, address and full description, and list the provinces, topics and occasions. Every plan links to its page on the website, where tickets are bought. Listings are in Spanish. 3 read-only tools. Hosted Streamable HTTP server with no sign-in and no API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.hoyplanes.com/conector/icono-512.png",
    homepage: "https://www.hoyplanes.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.hoyplanes.com"],
    },
    remoteUrl: "https://mcp.hoyplanes.com",
  },
  {
    name: "glucobeat",
    title: "GlucoBeat",
    description:
      "Read and log your glucose, meals, insulin, exercise and sleep from FreeStyle Libre in GlucoBeat. Tell your assistant what you measured, ate or did and it is saved in your GlucoBeat diary at the time it happened; ask about your readings, time in range and statistics, or how a meal or a workout went, and the answer describes what happened in your data with counts and ranges. No predictions, doses or diagnoses: GlucoBeat is not a medical device. 17 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a GlucoBeat account is required. Logging and the last 3 days are free; full-history queries need Premium after 10 free days. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.glucobeat.com/icons/icon-512.png",
    homepage: "https://www.glucobeat.com/en/ai-assistants/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.glucobeat.com"],
    },
    remoteUrl: "https://mcp.glucobeat.com",
  },
  {
    name: "freelance-link",
    title: "freelance.link",
    description:
      "Keep your freelance.link availability current from your AI agent. Add, change and remove projects and absences, check when you are free again, confirm that your availability is still correct, and tell your waitlist when you have time. 11 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); during sign-in you choose what your agent may do. A freelance.link account is required (14-day free trial, no credit card).",
    icon: "https://raw.githubusercontent.com/freelancelink/freelancelink-plugin/main/assets/icon.png",
    homepage: "https://freelance.link/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://freelance.link/mcp"],
    },
    remoteUrl: "https://freelance.link/mcp",
  },
  {
    name: "excession-labs-cve",
    title: "Excession Labs CVE intelligence",
    description:
      "Search CVEs by text, vendor, product, package, ecosystem or a literal source version. Read CVE details, source references, affected-software evidence and available CISA KEV and dated FIRST EPSS data. Check source coverage and collection health, page through hosted revisions, or read changes after a saved cursor. Six read-only tools. Version filters match source assertions; they do not evaluate installed-version applicability. Free hosted Streamable HTTP server with no account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy and require Node.js.",
    icon: "https://excessionlabs.ai/icon-512.png",
    homepage: "https://excessionlabs.ai/cve-intelligence/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://excessionlabs.ai/mcp/cve"],
    },
    remoteUrl: "https://excessionlabs.ai/mcp/cve",
  },
  {
    name: "mobile-joe",
    title: "Mobile Joe",
    description:
      "Manage your mobile app's FAQs, translations, feature plans and in-app alerts from your AI agent. Maintain FAQs and their translations, curate the feature plans app users vote on, prepare and deliver targeted in-app alerts, and update app settings for apps that use the Mobile Joe iOS and Android SDKs. Prepares drafts and publishes or delivers only when asked. 33 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); during sign-in you choose which apps and permissions to share. A Mobile Joe account is required (14-day free trial, no credit card).",
    icon: "https://app.mobilejoe.dev/icon.png",
    homepage: "https://docs.mobilejoe.dev/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.mobilejoe.dev/mcp"],
    },
    remoteUrl: "https://app.mobilejoe.dev/mcp",
  },
  {
    name: "alphagrowth",
    title: "AlphaGrowth",
    description:
      "Free, read-only crypto data for AI agents: project metrics and TVL history, chains, fees and revenue, funding rounds and investors, DeFi yield pools, token unlocks and DAO treasuries. 27 tools. Hosted Streamable HTTP server with no account or API key. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://alphagrowth.io/images/android-chrome-384x384.png",
    homepage: "https://alphagrowth.io/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://alphagrowth.io/mcp"],
    },
    remoteUrl: "https://alphagrowth.io/mcp",
  },
  {
    name: "honeyvid",
    title: "HoneyVid",
    description:
      "Make AI videos and images with HoneyVid. Find trending video templates and put a person, pet or character from a photo into them, or generate videos and images with Kling, Veo and Seedance. Every job is quoted in credits first and runs under the cap you set; check your balance and get the finished MP4. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE). Needs a HoneyVid account; generation uses paid credits.",
    icon: "https://honeyvid.ai/brand/honeypot-icon.png",
    homepage: "https://honeyvid.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://honeyvid.ai/mcp"],
    },
    remoteUrl: "https://honeyvid.ai/mcp",
  },
  {
    name: "liquid-inference",
    title: "Liquid Inference",
    description:
      "Compare AI models and prices, preview costs, and read your workspace balance and receipts. Buy text, images, speech, video, transcripts, embeddings, and decisions through the Liquid Inference exchange. Sign in with OAuth and choose a workspace, spend permission, and spend limit. Purchases charge your Liquid balance. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy and need Node.js.",
    icon: "https://router.inference.ai.exchange/favicon.png",
    homepage: "https://liquidinference.ai/docs/connect-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://router.inference.ai.exchange/mcp"],
    },
    remoteUrl: "https://router.inference.ai.exchange/mcp",
  },
  {
    name: "own-page",
    title: "own.page",
    description:
      "Build and edit your own.page link-in-bio page by chatting. Paste any link and it becomes the right widget (YouTube and Vimeo players, Spotify, SoundCloud and Apple Music players, Instagram, TikTok and X profile cards, link previews), plus headings, text, newsletter signups, contact forms, events, maps and galleries. Move, resize and remove widgets, change the theme and page language, create subpages, read visits and clicks for 7, 30 or 90 days and grade the page out of 100. Every change can be undone. 20 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); an own.page Pro or Business plan or the 7-day free trial is required.",
    icon: "https://own.page/icons/own-page-ai-512.png",
    homepage: "https://own.page/ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.own.page"],
    },
    remoteUrl: "https://mcp.own.page",
  },
  {
    name: "glypse",
    title: "Glypse",
    description:
      "Glypse's MCP server gives your AI agent a bird’s-eye view of prediction markets. It helps your agent scan thousands of markets and draw on millions of analyzed posts, so you don’t have to piece it all together one post at a time. Create a free Glypse account before connecting, then sign in through OAuth.",
    icon: "https://glypse.ai/logo.png",
    homepage: "https://glypse.ai/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.glypse.ai"],
    },
    remoteUrl: "https://mcp.glypse.ai",
  },
  {
    name: "model-salt",
    title: "Model Salt",
    description:
      "Outside randomness for creative requests, so the same prompt gives different answers that still do what was asked. One tool: before a creative task the model calls it and gets back a few choices to settle this time (a palette, a name, an opening line), drawn from randomness outside the model, then does the request as asked. Open source (MIT). Hosted remote Streamable HTTP server with no sign-in and no API key.",
    icon: "https://raw.githubusercontent.com/modelsalt/model-salt/main/mcpb/icon.png",
    homepage: "https://modelsalt.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://modelsalt.com/mcp"],
    },
    remoteUrl: "https://modelsalt.com/mcp",
  },
  {
    name: "roomlab",
    title: "RoomLab.app",
    description:
      "AI photo and video editing for rooms and properties: Virtual Staging furnishes an empty room, Change Style restyles a furnished one, Declutter Room and Empty Room clear it, Replace Furniture and Replace Material swap a piece or a surface from a reference photo, and Wall Colors compares paint colors. Also Interior and Exterior Architectural Render, exterior touch-ups (blue sky, clean pool, clean garden, greener grass), Upscale Image to 4K, and Video Walkthrough, Video Transition and House Tour videos from photos. 19 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a RoomLab.app account is required.",
    icon: "https://roomlab.app/favicon-512x512.png",
    homepage: "https://roomlab.app/en/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.roomlab.app/mcp"],
    },
    remoteUrl: "https://mcp.roomlab.app/mcp",
  },
  {
    name: "folklore",
    title: "Folklore Clinical Variant Interpretation MCP",
    description:
      "Folklore MCP 2.0.0 provides ACMG/AMP germline variant classification, gene profiles, ClinGen gene-disease associations and scientific literature through 11 public tools without an API key. Clients configured with a Folklore Bearer API key can access 18 additional tools at the same endpoint for case analysis, approved source files and report retrieval. Public variant classification accepts GRCh38 nuclear germline SNVs and simple indels under 50 bp. Results require qualified professional review. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://folklore.helena.bio/images/logos/folklore.png",
    homepage: "https://folklore.helena.bio/integrations/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.helena.bio/folklore/v1/mcp"],
    },
    remoteUrl: "https://api.helena.bio/folklore/v1/mcp",
  },
  {
    name: "el7-ai",
    title: "EL7.AI",
    description:
      "Financial market intelligence for your AI: markets news, economic calendar, 8 central banks, COT positioning, stocks, earnings, gold and oil, with sources and dates. 85 read-only tools; every answer returns a source date and an el7.ai link, and no tool places trades. English first, with full Arabic support. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), or a personal EL7 MCP API key as a Bearer token. Full access requires an EL7 paid membership; free accounts get the EL7 Wire.",
    icon: "https://raw.githubusercontent.com/walidelhelw/el7-mcp/main/assets/icon-512.png",
    homepage: "https://el7.ai/en/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.el7.ai/mcp"],
    },
    remoteUrl: "https://mcp.el7.ai/mcp",
  },
  {
    name: "postel",
    title: "Postel",
    description:
      "Find posts that went viral in your niche, write your version in your own voice, and save, schedule or publish it to X, LinkedIn, Bluesky and Mastodon through your Postel account. 17 tools: viral post research (works without an account), drafts and X threads in your saved voice, media from URLs, LinkedIn first comments, scheduling and publishing after you approve. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, or a Postel API key as a Bearer token.",
    icon: "https://raw.githubusercontent.com/robinfaraj/postel-mcp/main/assets/icon-400.png",
    homepage:
      "https://www.postel.app/postel-mcp-server?utm_source=raycast&utm_medium=listing&utm_campaign=agent-distribution",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.postel.app/api/mcp"],
    },
    remoteUrl: "https://www.postel.app/api/mcp",
  },
  {
    name: "video-dept-ai",
    title: "Video Dept. AI",
    description:
      "Plan a corporate or event video with VIDEO DEPT., a Fort Lauderdale studio: see posted prices, draft a script, send a brief and your brand guidelines, and book a free call with Nikita.",
    icon: "https://agents.videodepartment.org/favicon.png",
    homepage: "https://videodepartment.org/ai-assistant",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://agents.videodepartment.org/mcp"],
    },
    remoteUrl: "https://agents.videodepartment.org/mcp",
  },
  {
    name: "rainbrand",
    title: "Rainbrand",
    description:
      "Rainbrand is the brand layer for agents. It turns a brand’s identity, guidance, and assets into shared context that agents and products can use. That context evolves with the brand, alongside the tools where it is created and managed.",
    icon: "https://www.rainbrand.com/logos/rainbrand-app-icon-light-512.png",
    homepage: "https://www.rainbrand.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.rainbrand.com/mcp"],
    },
    remoteUrl: "https://mcp.rainbrand.com/mcp",
  },
  {
    name: "sofya",
    title: "Sofya",
    description:
      "Web search, page fetch, extraction and deep research for AI agents. Search results come with full page content instead of snippets, fetch returns clean Markdown (PDFs and Office documents included), extract pulls specific information from a page with a prompt, and research returns a cited multi-source report. Hosted remote Streamable HTTP server; OAuth sign-in with dynamic client registration, or a Sofya API key as a Bearer token.",
    icon: "https://sofya.co/static/icon-512.png",
    homepage: "https://sofya.co/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sofya.co/mcp"],
    },
    remoteUrl: "https://mcp.sofya.co/mcp",
  },
  {
    name: "batchdata",
    title: "BatchData",
    description:
      "Real estate data for AI agents: look up U.S. properties and owners, pull comparable properties, search properties, skip trace owners and contacts, check phone numbers for Do Not Call and TCPA status, verify and geocode addresses, and use property datasets and investor buy boxes. 21 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE) with a BatchData account, or a BatchData API token as a Bearer header; a BatchData account is required.",
    icon: "https://raw.githubusercontent.com/batchdataco/batchdata-mcp-server/main/assets/batchdata-logo-400x400.png",
    homepage: "https://batchdata.io/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.batchdata.com"],
    },
    remoteUrl: "https://mcp.batchdata.com",
  },
  {
    name: "slicktrip",
    title: "SlickTrip",
    description:
      "Live flight, hotel and seat prices, cheapest-day calendars, and price-drop and seat alerts. Search flights and hotels for real dates, see the cheapest days to go, check open seats on a flight, and watch any fare, stay, seat or flexible bucket list; SlickTrip emails or texts you when the price drops. Booking happens on the airline's or hotel seller's own site. 38 tools; free account. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/sliktrip/slicktrip-mcp/HEAD/assets/logo-400.png",
    homepage: "https://slicktrip.com/connector",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.slicktrip.com/mcp"],
    },
    remoteUrl: "https://mcp.slicktrip.com/mcp",
  },
  {
    name: "melso",
    title: "Melso",
    description:
      "OAuth-protected access to Spanish invoices, income, expenses and tax calendars in the company you authorize in Melso. Record expenses, prepare invoice work and start a Spanish S.L. incorporation request. The owner pays and approves incorporation in Melso; professionals complete the legal formation. Tax-return approval and filing remain in Melso. Paid hosted Streamable HTTP service; appropriate Melso tool access required. Server source is proprietary.",
    icon: "https://melso.ai/icons/apple-touch-icon.png",
    homepage: "https://docs.melso.ai/mcp/overview",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.melso.ai/mcp"],
    },
    remoteUrl: "https://mcp.melso.ai/mcp",
  },
  {
    name: "industrylens",
    title: "IndustryLens",
    description:
      "Competitive and market intelligence for B2B SaaS: competitor profiles, strategic moves, pricing changes, market landscapes, reports and comparisons, with every fact dated and sourced. Hosted Streamable HTTP server; the public tools need no account or API key.",
    icon: "https://industry-lens.com/IndustryLens_Favicon.png",
    homepage: "https://industry-lens.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.industry-lens.com/mcp/public"],
    },
    remoteUrl: "https://api.industry-lens.com/mcp/public",
  },
  {
    name: "leal",
    title: "Leal",
    description:
      "Design and launch Apple Wallet and Google Wallet loyalty stamp cards for shops, cafés and salons. Read a business's name, colours and logo from its website, preview card designs as real wallet passes, then save the card, rewards, a QR signup poster and the store location. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); design previews work without an account.",
    icon: "https://mcp.getleal.com/favicon/web-app-manifest-512x512.png",
    homepage: "https://www.getleal.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.getleal.com/mcp"],
    },
    remoteUrl: "https://mcp.getleal.com/mcp",
  },
  {
    name: "runningcompass",
    title: "RunningCompass",
    description:
      "Find running events by location, date or distance and look up race and registration details in English or German. No account or API key required.",
    icon: "https://mcp.runningcompass.com/icon.png",
    homepage: "https://www.runningcompass.com/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.runningcompass.com/mcp"],
    },
    remoteUrl: "https://mcp.runningcompass.com/mcp",
  },
  {
    name: "gradually-ai-benchmarks",
    title: "Gradually AI Benchmarks",
    description:
      "Compare AI models with the benchmarks published on gradually.ai: the Gradually Meta-Score for language models and the GraduallyBench tests for image generation, decisions, speech to text and text to speech. Read-only, no account or API key required.",
    icon: "https://mcp.gradually.ai/icon.png",
    homepage: "https://www.gradually.ai/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.gradually.ai/mcp"],
    },
    remoteUrl: "https://mcp.gradually.ai/mcp",
  },
  {
    name: "whichprogram",
    title: "whichprogram",
    description:
      "Find affiliate programs by country or network and compare recorded commissions, cookie windows and payout conditions for two to four offers. Read-only, no account or API key required. Confirm current terms and eligibility with the provider before applying.",
    icon: "https://www.whichprogram.com/apple-icon.png",
    homepage: "https://www.whichprogram.com/en",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.whichprogram.com/mcp"],
    },
    remoteUrl: "https://www.whichprogram.com/mcp",
  },
  {
    name: "paper-plane-post",
    title: "Paper Plane Post",
    description: "Create and send an AI-illustrated postcard anywhere in the world",
    icon: "https://paperplanepost.com/icon.png",
    homepage: "https://paperplanepost.com/for/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.paperplanepost.com/v1/mcp"],
    },
    remoteUrl: "https://api.paperplanepost.com/v1/mcp",
  },
  {
    name: "wine-labs",
    title: "Wine Labs",
    description:
      "Fine-wine matching, market pricing, auctions, merchant offers and portfolio intelligence. Hosted Streamable HTTP server with browser OAuth; account plans or credits apply. Public connection documentation is MIT licensed; the hosted implementation and data are proprietary.",
    icon: "https://winelabs.ai/apple-touch-icon.png",
    homepage: "https://winelabs.ai/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://chat.wine-labs.com/mcp"],
    },
    remoteUrl: "https://chat.wine-labs.com/mcp",
  },
  {
    name: "rentreboot",
    title: "RentReboot",
    description:
      "NYC apartment search, renter guides and rent data. Public tools work without an account; personal alerts, saved searches and housing lottery status use scoped OAuth. Website alert plans are separate. Public connection documentation is MIT licensed; the hosted implementation is proprietary.",
    icon: "https://rentreboot.com/favicon-256x256.png",
    homepage: "https://rentreboot.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rentreboot.com/api/mcp"],
    },
    remoteUrl: "https://rentreboot.com/api/mcp",
  },
  {
    name: "rivalead",
    title: "Rivalead",
    description:
      "Track competitor pricing and product changes, compare positioning, and prepare sales battlecards. In Raycast, replace YOUR_RIVALEAD_TOKEN in the Authorization header. Other clients can set RIVALEAD_AUTH_HEADER with the full Bearer value.",
    icon: "https://rivalead.com/icon.png",
    homepage: "https://rivalead.com/integrations/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rivalead.com/mcp", "--header", "Authorization:${RIVALEAD_AUTH_HEADER}"],
      env: {
        RIVALEAD_AUTH_HEADER: "Bearer YOUR_RIVALEAD_TOKEN",
      },
    },
    remoteUrl: "https://rivalead.com/mcp",
    headers: { Authorization: "Bearer YOUR_RIVALEAD_TOKEN" },
  },
  {
    name: "pennyocr",
    title: "PennyOCR",
    description:
      "Read PDFs and images as Markdown or text, estimate costs, check credits and enforce per-request spend caps. MIT server. Processing requires your own PennyOCR API key and credits. Replace YOUR_PENNYOCR_API_KEY in PENNYOCR_AUTH_HEADER; keep the Bearer prefix.",
    icon: "https://pennyocr.com/icon.svg?icon.33yg1dkff50x-.svg",
    homepage: "https://pennyocr.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.pennyocr.com", "--header", "Authorization:${PENNYOCR_AUTH_HEADER}"],
      env: {
        PENNYOCR_AUTH_HEADER: "Bearer YOUR_PENNYOCR_API_KEY",
      },
    },
  },
  {
    name: "blindpay",
    title: "BlindPay",
    description:
      "Stablecoin API for global payments. Create receivers and virtual accounts, get FX quotes, run payouts and payins across bank rails and blockchains, and read balances and transaction history. Remote Streamable HTTP server with BlindPay OAuth 2.1 sign-in through `mcp-remote`; no API key needed.",
    icon: "https://github.com/blindpaylabs.png",
    homepage: "https://github.com/blindpaylabs/blindpay-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.blindpay.com/mcp"],
    },
  },
  {
    name: "3dsellers",
    title: "3Dsellers",
    description:
      "Run eBay, Amazon, Walmart, Etsy, Shopify and TikTok Shop stores from your AI assistant. Search and create products, publish listings, update inventory and prices, manage orders, run bulk edits and CSV imports, and answer buyer messages through your 3Dsellers account. 150+ tools. Hosted remote Streamable HTTP server; OAuth 2.0 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/3dsellers/ebay-mcp-server/main/assets/logo.png",
    homepage: "https://www.3dsellers.com/channel-integration/3dsellers-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.3dsellers.com/mcp"],
    },
    remoteUrl: "https://api.3dsellers.com/mcp",
  },
  {
    name: "60fps",
    title: "60fps",
    description:
      "Real iOS interactions from shipping apps, with the motion breakdown and SwiftUI to build them. Search 2,000+ interactions in plain language, read the motion anatomy behind each one (trigger, timing, easing, spring) and get starter SwiftUI tuned to the real timing. Read-only. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and a paid 60fps MCP licence, no API key to paste.",
    icon: "https://raw.githubusercontent.com/60fps-Design/plugin/main/assets/logo.png",
    homepage: "https://60fps.design/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.60fps.design/mcp"],
    },
  },
  {
    name: "a1-gallery",
    title: "A1 Gallery",
    description:
      "Hand-curated web design references, inside your agent. Search 1,100+ real websites, their captured sections and interior pages, the fonts they use and the designers who made them, and read design tokens measured off each rendered page: type sizes, spacing, radius, container width and palette. 17 read-only tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, free A1 account (50 calls a day), no API key to paste.",
    icon: "https://img.a1.gallery/brand/a1-app-icon-512.png",
    homepage: "https://www.a1.gallery/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.a1.gallery/api/mcp"],
    },
    remoteUrl: "https://www.a1.gallery/api/mcp",
  },
  {
    name: "adswipefile",
    title: "AdSwipeFile",
    description:
      "Winning Facebook and Instagram ads from the AdSwipeFile ad library: search real Meta ads by brand, niche and format, see which ads a brand is running and which ran longest, read an ad's full copy, and write hooks and angles from real ads. Your saved ads and followed brands are included. 8 read-only tools: search_library, list_ads, get_ad, list_brands, list_niches, list_formats, list_saved_ads and list_followed_ads. Hosted remote Streamable HTTP server at https://adswipefile.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Free plan available.",
    icon: "https://raw.githubusercontent.com/adswipefile/adswipefile-plugin/25f0a435335033280568b53f68f5661e8424d865/assets/icon.png",
    homepage: "https://adswipefile.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://adswipefile.com/api/mcp"],
    },
    remoteUrl: "https://adswipefile.com/api/mcp",
  },
  {
    name: "affixio",
    title: "AffixIO",
    description:
      "Generate and verify zero-knowledge proofs with post-quantum ML-DSA-65 attestations for AI agents, without exposing personal data. 102 tools covering circuit proving and verification, signed attestation and token checks, delegation, and Merkle audit proofs. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, where you choose one of your AffixIO keys on the consent screen, so there is no API key to paste into the client.",
    icon: "https://www.affix-io.com/logo.png",
    homepage: "https://www.affix-io.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.affix-io.com/mcp/"],
    },
    remoteUrl: "https://www.affix-io.com/mcp/",
  },
  {
    name: "agent-flights",
    title: "Agent Flights",
    description:
      "Cheap flights worldwide. Fare search, price calendars, cheap destinations and booking links. Hosted Streamable HTTP server at https://lowest.flights/mcp. Free, no API key required; an optional self-serve key raises limits. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://lowest.flights/mcp-icon.png",
    homepage: "https://lowest.flights",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://lowest.flights/mcp"],
    },
    remoteUrl: "https://lowest.flights/mcp",
  },
  {
    name: "agent-outbox",
    title: "Agent Outbox",
    description:
      "Let your AI assistant post to your Telegram private chat, groups and channels through the Agent Outbox bot: summaries, alerts, drafts and job-done notifications from chats, routines and coding agents. Pick a destination by name or use your default; Markdown is converted to Telegram formatting and long text is split into up to 10 messages. Posting rights are re-checked before every send, and message text is relayed, not stored. 3 tools (send_to_telegram, list_destinations, get_usage). Hosted remote Streamable HTTP server at https://outbox.roxinbox.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE) with a 6-digit code from @agentoutbox_bot, no bot token or API key. Free plan: 50 messages a day. Not affiliated with Telegram.",
    icon: "https://outbox.roxinbox.io/icon.png",
    homepage: "https://outbox.roxinbox.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://outbox.roxinbox.io/mcp"],
    },
    remoteUrl: "https://outbox.roxinbox.io/mcp",
  },
  {
    name: "agentdrive",
    title: "agentdrive",
    description:
      "Persistent file storage for AI agents: save text or binary files, list and read them, organize them in folders, move or rename them, and delete files. Files outlive sessions and work across connected MCP clients. Anyone holding a file link can open it in a browser without an account; deleting a file revokes its link. OAuth sign-in (PKCE S256) is required to manage the drive; an agentdrive account is needed (free drive: 500 MB). Hosted Streamable HTTP server with a direct HTTP connection in Raycast and an mcp-remote fallback requiring Node.js for other clients.",
    icon: "https://raw.githubusercontent.com/plsoulie/agentdrive/main/assets/icon-512.png",
    homepage: "https://useagentdrive.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://useagentdrive.com/mcp"],
    },
    remoteUrl: "https://useagentdrive.com/mcp",
  },
  {
    name: "agenticwebscore",
    title: "AgenticWebScore",
    description:
      "Scan a public website for AI agent readiness: 60 checks, a score, and the evidence for each. The checks cover robots.txt and AI crawler rules, sitemaps, headings and structured data, HTTP caching and real 404s, markdown negotiation and llms.txt, OpenAPI and MCP servers. Each check returns its status, the evidence it read and a shell command that repeats the measurement. 4 tools: scan_site starts a scan or returns a stored record younger than 6 hours; get_score and get_report read stored records; list_checks returns the rubric. Remote Streamable HTTP server at https://agenticwebscore.com/mcp; no sign-up, no API key.",
    icon: "https://raw.githubusercontent.com/marifeting/agenticwebscore-mcp/main/assets/logo-512.png",
    homepage: "https://agenticwebscore.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://agenticwebscore.com/mcp"],
    },
    remoteUrl: "https://agenticwebscore.com/mcp",
  },
  {
    name: "aiagentcycle",
    title: "AIAgentCycle",
    description:
      "Read-only, source-linked knowledge about AIAgentCycle: services and indicative prices, 190 system integrations, case studies, FAQs, company details and full-text website search in Dutch and English. 10 tools; content refreshes hourly. Hosted remote Streamable HTTP server; no sign-in and no API key.",
    icon: "https://raw.githubusercontent.com/aiagentcycle/aiagentcycle-mcp/main/aac_mcp/static/icon-512.png",
    homepage: "https://aiagentcycle.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.aiagentcycle.com/mcp"],
    },
    remoteUrl: "https://mcp.aiagentcycle.com/mcp",
  },
  {
    name: "aggregate",
    title: "Aggregate",
    description:
      "Every company's money in one ledger: cash, burn, runway, receivables, recurring spend, payroll and month-end close, from banks and cards (Plaid, Mercury, Brex, Ramp, Wise), payments (Stripe, Square, Shopify), QuickBooks, Xero and payroll. Read-only to banks, Stripe and other providers; it can't move money. AI writes (cash sales, paper bills, corrections) are labeled and undoable for 30 days, and closing books always waits for a person. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, you choose which companies and data each connection sees, no API key to paste. Open-sourcing (AGPL) at launch.",
    icon: "https://app.aggregate.finance/icon-512.png",
    homepage: "https://aggregate.finance",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.aggregate.finance/mcp"],
    },
    remoteUrl: "https://app.aggregate.finance/mcp",
  },
  {
    name: "cerulean-jobs",
    title: "Cerulean Jobs",
    description:
      "The job board for luxury professionals. Search open roles by house, title or city, read a listing in full, and find similar roles. No account or API key required.",
    icon: "https://ceruleanjobs.com/.well-known/mcp/icon-512.png",
    homepage: "https://ceruleanjobs.com/about/developers/?utm_source=raycast&utm_medium=referral#the-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ceruleanjobs.com/api/mcp"],
    },
    remoteUrl: "https://ceruleanjobs.com/api/mcp",
  },
  {
    name: "getmattered",
    title: "GetMattered",
    description:
      "Auto-Apply That Ends on an Interview. Search jobs matched to your resume, then apply from Raycast: GetMattered rewrites your resume for the posting, writes the cover letter and submits the application on the employer's own hiring system. Works with 30+ hiring systems, including Workday, Greenhouse, Lever and Ashby. Also scores your resume against any job and preps you for the interview. Hosted Streamable HTTP server with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste.",
    icon: "https://getmattered.com/apple-touch-icon.png",
    homepage: "https://getmattered.com/mcps?source=raycast-mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.getmattered.com/mcp"],
    },
    remoteUrl: "https://mcp.getmattered.com/mcp",
  },
  {
    name: "airbridge",
    title: "Airbridge",
    description:
      "Mobile attribution for subscription apps: ask which ads and creators bring installs, trials and paying subscribers. Hosted remote Streamable HTTP server with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with dynamic client registration and PKCE, no API key to paste. Needs an Airbridge account.",
    icon: "https://www.airbridge.io/apple-icon.png",
    homepage:
      "https://www.airbridge.io/en/product/airbridge-ai?utm_source=raycast&utm_medium=listing&utm_campaign=get_found_w46&utm_content=airbridge_mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.airbridge.io/mcp"],
    },
    remoteUrl: "https://mcp.airbridge.io/mcp",
  },
  {
    name: "airport-lounge-list",
    title: "Airport Lounge List",
    description:
      "Search 8,500+ airport lounges and check access by card, membership or status. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/Airport-Lounge-List/mcp-server/HEAD/plugins/airport-lounge-list/assets/logo.png",
    homepage: "https://airportloungelist.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.airportloungelist.com/mcp"],
    },
  },
  {
    name: "alphai",
    title: "AlphAI",
    description:
      "Financial news for AI agents. Every article is scored 1-10 for relevance and carries per-ticker impact and a category. Search the news and multi-publisher stories, read SEC Form 4 insider trades and 8-K / 6-K earnings reads, check the US macro and earnings calendars, and manage your own news alerts. 22 tools, 20 of them read-only; the other two subscribe and unsubscribe your alerts. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), or an AlphAI API key as a Bearer token. Free tier, no card required. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/makeev/alphai-plugin/main/assets/icon.png",
    homepage: "https://alphai.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.alphai.io/mcp"],
    },
    remoteUrl: "https://mcp.alphai.io/mcp",
  },
  {
    name: "amplify",
    title: "Amplify",
    description:
      "Make browser games from your AI agent. Describe a game and Amplify builds a playable browser version in your Amplify account; keep changing it by prompt, follow the build, read its files and version history, and get a preview link. It builds web apps and websites the same way. 19 tools. Building and editing spend your own Amplify credits, always after a two-step confirmation with the price, and publishing only queues a request that you approve in the Amplify app. Hosted remote Streamable HTTP server at https://app.amplify.is/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, where you choose scopes, projects and a daily credit limit on the consent screen, no API key to paste. Needs an Amplify account.",
    icon: "https://amplify.is/apple-touch-icon.png",
    homepage: "https://amplify.is/data",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.amplify.is/mcp"],
    },
    remoteUrl: "https://app.amplify.is/mcp",
  },
  {
    name: "apmzoom",
    title: "apMZoomAI · Dongdaemun Wholesale",
    description:
      "Search wholesale fashion items listed by stalls in the Dongdaemun market in Seoul, see new arrivals, find stalls by building, floor and stall number, and open each item or stall on apMZoomAI, in eight languages. Read-only; never returns prices or merchant contact details. Hosted remote Streamable HTTP server at https://www.apmzoom.com/mcp through `mcp-remote`; no sign-in and no API key.",
    icon: "https://www.apmzoom.com/pwa-icon-192.png",
    homepage: "https://github.com/apmleokeo-gif/apmzoom-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.apmzoom.com/mcp"],
    },
  },
  {
    name: "ask-japan",
    title: "Ask Japan",
    description:
      "Japanese company, invoice and postcode data, plus human services in Japan. Free-source data is free; paid-source data follows authorized market pricing plus a small service fee. Human services are priced separately. Hosted Streamable HTTP; no sign-in to connect. Raycast uses direct HTTP; other clients use mcp-remote and require Node.js.",
    icon: "https://raw.githubusercontent.com/ihouse-corp/ask-japan-mcp/main/logo.png",
    homepage: "https://github.com/ihouse-corp/ask-japan-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://askjapan.senpinai.com/mcp"],
    },
    remoteUrl: "https://askjapan.senpinai.com/mcp",
  },
  {
    name: "atono",
    title: "Atono",
    description:
      "AI-powered project management for product teams. Connect your AI assistant to Atono's workflow platform to create and update stories, track bugs, manage team assignments, and document fixes—all through natural language commands.",
    icon: {
      source: {
        light: "https://atono-test.directus.app/assets/feaa7f21-4bbe-4164-b725-ff2729725cbf",
        dark: "https://atono-test.directus.app/assets/869c76cd-bb5f-459c-88d1-2315a7b8a545",
      },
    },
    homepage: "https://docs.atono.io/docs/mcp-server-for-atono/",
    configuration: {
      command: "docker",
      args: ["run", "-i", "--rm", "-e", "X_API_KEY", "atonoai/atono-mcp-server"],
      env: {
        X_API_KEY: "<YOUR_API_KEY_HERE>",
      },
    },
  },
  {
    name: "atwork",
    title: "Atwork",
    description:
      "Atwork is a workspace for teams: sheets, tasks, pages and dashboards, with AI agents built in. Ask what is overdue, total a sheet by any field, add tasks, update rows, post comments and draft pages. The assistant acts as you and sees only what you can see, and actions outside your workspace are not offered. Hosted remote Streamable HTTP server at https://mcp.atwork.so/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste. Works on the free plan. The hosted service is closed source.",
    icon: "https://raw.githubusercontent.com/atwork-so/atwork-ai-plugin/main/.claude-plugin/icon.png",
    homepage: "https://atwork.so/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.atwork.so/mcp"],
    },
    remoteUrl: "https://mcp.atwork.so/mcp",
  },
  {
    name: "ausca",
    title: "Ausca",
    description:
      "Discover priced OCR, document analysis, transcription, browser and receive-only inbox services, then inspect an offer before invoking it. Public discovery needs no account or API key. This Raycast connection supports offer discovery. Paid calls require USDC on Base through an x402-capable client. Hosted remote Streamable HTTP MCP server.",
    icon: "https://raw.githubusercontent.com/auscahq/ausca-plugin/main/assets/marketplace-icon.svg",
    homepage: "https://ausca.com/docs/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ausca.com/mcp"],
    },
    remoteUrl: "https://ausca.com/mcp",
  },
  {
    name: "awaken",
    title: "Awaken Tax",
    description:
      "Crypto tax accounting in your Awaken account: search and review transactions from your connected wallets and exchanges, label, split, merge and correct them with undo, investigate missing cost basis and trace tax lots, summarize realized gains, income and top P&L assets, reconcile 1099-DA forms, and generate tax reports and CSV exports. Write tools only run with read + write access. Hosted remote Streamable HTTP server through `mcp-remote`; Awaken API key as an `Authorization: Bearer <portfolioId>:<apiKey>` header (Settings -> API Keys; Dolphin or Whale plan). Replace YOUR_PORTFOLIO_ID and YOUR_API_KEY in AWAKEN_AUTH_HEADER; keep the Bearer prefix.",
    icon: "https://awaken.tax/512.png",
    homepage: "https://awaken.tax/docs/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.awaken.tax/mcp", "--header", "Authorization:${AWAKEN_AUTH_HEADER}"],
      env: {
        AWAKEN_AUTH_HEADER: "Bearer YOUR_PORTFOLIO_ID:YOUR_API_KEY",
      },
    },
  },
  {
    name: "award-travel-finder",
    title: "Award Travel Finder",
    description:
      "Search award flight availability across 28 airlines and award-chart pricing for 23 loyalty programs. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/AwardTravelFinder/mcp/HEAD/logo.png",
    homepage: "https://awardtravelfinder.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.awardtravelfinder.com/mcp"],
    },
  },
  {
    name: "ayhire",
    title: "AyHire",
    description:
      "Hire engineers by what they shipped. Describe a role and AyHire finds developers from their public GitHub work, judges each one against the role's criteria with links to the evidence, says who is open to work, and keeps roles and a shortlist shared with the AyHire web app. 35+ tools; analyses that cost money are marked. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste; 14-day free trial.",
    icon: "https://ayhire.com/icon.svg",
    homepage: "https://ayhire.com/agents.md",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ayhire.com/mcp"],
    },
    remoteUrl: "https://ayhire.com/mcp",
  },
  {
    name: "backlink-guard",
    title: "backlink-guard",
    description:
      "Check a link source (directory, awesome list, guest-post site) before you submit your site to it: each site gets an action (skip, look first, free only, low value or submit) and a verdict with the evidence, against Google's link spam policies. It also verifies a listing once it is live (followed or not, and where the link sits), audits your own backlinks, and finds the pages that rank for your keywords, the sites linking to your competitors and not to you, and who Google's AI Overviews and AI assistants cite. It never submits anything. Ten tools: verify, submissions and vet with free=True are free; the others buy data (vet about $0.01 a site plus $0.16 a batch). Local stdio server `backlink-guard` (MIT) from PyPI through `uvx`; every key is optional: GLASSER_API_KEY (or AISA_API_KEY, which questions and asked need) and GOANYAPI_API_KEY, so remove the ones you do not use.",
    icon: "https://raw.githubusercontent.com/zhuyansen/backlink-guard/main/.claude-plugin/icon.png",
    homepage: "https://github.com/zhuyansen/backlink-guard",
    configuration: {
      command: "uvx",
      args: ["--with", "mcp", "backlink-guard", "mcp"],
      env: {
        GLASSER_API_KEY: "YOUR_API_KEY_HERE",
        GOANYAPI_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "bestprice",
    title: "BestPrice",
    description:
      "Shopping in Greece from BestPrice, the Greek price-comparison site: get a recommendation for a described need or budget, search products, compare current store offers with shipping and delivered totals, and read a product's price history. 4 read-only tools: get_shopping_decision, search_products, compare_offers and get_price_history. Hosted remote Streamable HTTP server at https://mcp.bestprice.gr/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/TheBestCo/bestprice-mcp/main/assets/bestprice-mcp-logo-1024.png",
    homepage: "https://github.com/TheBestCo/bestprice-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.bestprice.gr/mcp"],
    },
    remoteUrl: "https://mcp.bestprice.gr/mcp",
  },
  {
    name: "better-design",
    title: "Better Design",
    description:
      "Design systems, UI and UX principles, icons and UI review for AI coding agents. Find or create a design system that fits your product, install its components, and review finished screens for hard-to-read text, hard-to-find buttons and unclear copy. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, free Better Design account, no API key to paste.",
    icon: "https://better-design.com/icon",
    homepage: "https://better-design.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://better-design.com/api/mcp"],
    },
  },
  {
    name: "beyourcover",
    title: "BeYourCover",
    description:
      "Design AI book covers from a title, genre and summary, then edit them, remove the cover text, make a square audiobook cover, upscale to print resolution and build a complete Amazon KDP paperback or hardcover wrap with a print-ready PDF. Also lists and downloads the books, covers and wraps in your account. 22 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or an API key. Paid BeYourCover API or workspace plan required for the tools that generate.",
    icon: "https://beyourcover.com/icon.png",
    homepage: "https://beyourcover.com/mcp",
    remoteUrl: "https://beyourcover.com/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://beyourcover.com/api/mcp"],
    },
  },
  {
    name: "blawgy",
    title: "Blawgy",
    description:
      "Run your SEO blog from Raycast. Read Search Console traffic, rankings and indexing, run keyword research, manage the content plan, write, update and publish articles to WordPress, Shopify, Webflow, Wix, Framer, Ghost or Duda. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or an API key. Paid Blawgy plan required.",
    icon: "https://blawgy.com/favicon-512.png",
    homepage: "https://blawgy.com/mcp",
    remoteUrl: "https://app.blawgy.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.blawgy.com/mcp"],
    },
  },
  {
    name: "boim",
    title: "BOIM (보임)",
    description:
      "Korean business directory for AI agents: find businesses across all industries in Korea (2.7M+) by region and industry or name, vendor cards that shops and companies registered themselves, and traditional markets with market days. Read-only. Remote Streamable HTTP server at https://boim.io/api/mcp; no sign-in and no API key for the free tier, which shows up to 5 results per tool plus a link to the full public list.",
    icon: "https://raw.githubusercontent.com/kikiyop1101/boim-mcp/main/assets/logo.png",
    homepage: "https://github.com/kikiyop1101/boim-mcp",
    remoteUrl: "https://boim.io/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://boim.io/api/mcp"],
    },
  },
  {
    name: "bool",
    title: "Bool",
    description:
      "Make your own apps and tools from a conversation. Create Bool projects, prompt Bool's builder or edit files directly, define data entities and records, then publish working web apps to a live URL. Start from templates, remix projects and organize them across workspaces. Writes act only on your own Bool account, including creating, publishing and deleting projects. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, free Bool account, no API key to paste.",
    icon: "https://bool.com/bool-mark.png",
    homepage: "https://bool.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://bool.com/api/mcp"],
    },
    remoteUrl: "https://bool.com/api/mcp",
  },
  {
    name: "bowmark",
    title: "Bowmark",
    description:
      "Typed, tested functions for live websites: search and read LinkedIn, YouTube, Amazon, Reddit, flights and more, as structured results your agent can use. Hosted remote Streamable HTTP server through `mcp-remote`; needs a Bowmark API key (bowmark.ai/dashboard/keys), and new accounts get a free $10 of usage. Replace YOUR_BOWMARK_API_KEY in BOWMARK_AUTH_HEADER; keep the Bearer prefix.",
    icon: "https://bowmark.ai/icon.png",
    homepage: "https://bowmark.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.bowmark.ai/mcp", "--header", "Authorization:${BOWMARK_AUTH_HEADER}"],
      env: {
        BOWMARK_AUTH_HEADER: "Bearer YOUR_BOWMARK_API_KEY",
      },
    },
  },
  {
    name: "brave-search",
    title: "Brave Search",
    description:
      "A Model Context Protocol server for Brave Search. This server provides tools to read, search, and manipulate Brave Search repositories via Large Language Models.",
    icon: "https://svgl.app/library/brave.svg",
    homepage: "https://github.com/modelcontextprotocol/servers/tree/HEAD/src/brave-search",
    configuration: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-brave-search"],
      env: {
        BRAVE_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "buildbase-console",
    title: "BuildBase Console",
    description:
      "Manage BuildBase organizations, members, content, email, workflows and settings as yourself. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/buildbase-app/mcp/main/assets/logo-400.png",
    homepage: "https://docs.buildbase.app/console/ai-agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.console.buildbase.app/mcp"],
    },
    remoteUrl: "https://api.console.buildbase.app/mcp",
  },
  {
    name: "bulkpublish",
    title: "BulkPublish",
    description:
      "Schedule, cross-post and analyze social media posts across 15 platforms: Facebook, Instagram, X, TikTok, YouTube, Threads, Bluesky, Pinterest, Google Business Profile, LinkedIn, Mastodon, Discord, Telegram, Tumblr and Snapchat. List channels, draft posts with per-platform captions, upload images and video, schedule or take the next queue slot, publish and retry, read post metrics and analytics, and on Pro and Business plans answer DMs and comments. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, pasting a BulkPublish API key once on the consent screen; free plan available.",
    icon: "https://www.bulkpublish.com/favicon.svg",
    homepage: "https://www.bulkpublish.com/integrations/mcp-server/",
    remoteUrl: "https://mcp.bulkpublish.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.bulkpublish.com/mcp"],
    },
  },
  {
    name: "buy-box",
    title: "Buy-Box",
    description:
      "Save your buying criteria for homes, cars or any other category (budget, must-haves, nice-to-haves, dealbreakers) so your AI agent loads them before it searches. Score and rank up to 100 listings at a time against a saved buy box, with rule breakers sorted last and unstated facts marked unknown, and export a box as Markdown. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with Google and dynamic client registration, no API key to paste; free during early access.",
    icon: "https://buybox.agentconsult.ai/icon.png",
    homepage: "https://buybox.agentconsult.ai",
    remoteUrl: "https://buybox.agentconsult.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://buybox.agentconsult.ai/mcp"],
    },
  },
  {
    name: "cactal",
    title: "Cactal",
    description:
      "Build, publish and run websites from your AI agent. Describe a site and Cactal creates it, writes its pages and publishes it on a free Cactal address; then edit pages, manage CMS content, forms, images and custom domains, and read form submissions. Every edit keeps a version that can be restored, and tools that publish, change the live site or delete are marked destructive. Hosted remote Streamable HTTP server at https://api.cactal.ai/v1/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs a Cactal account (free).",
    icon: "https://cdn.cactal.app/website-assets/TxIyGV6L5vqxpJb7nJU49.png",
    homepage: "https://cactal.ai/docs/agents/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.cactal.ai/v1/mcp"],
    },
    remoteUrl: "https://api.cactal.ai/v1/mcp",
  },
  {
    name: "call-me",
    title: "Call Me",
    description:
      "Let your agent call their human. /call-me rings your own phone through the /call-me app for iPhone or Android, reads the agent's message aloud and returns your spoken reply as text; it also sends texts, so Claude Code, Cursor or Raycast AI can reach you when a task is done, blocked or needs a decision. It only ever calls you, never other numbers. 9 tools (call, say, hang_up, text, wait_for_reply and more). Hosted remote Streamable HTTP server at https://callmemcp.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in or API key: pass the 10-digit number from the app's My Number screen as `to`. The demo number 5550001234 answers automatically. Requires the /call-me app subscription (3-day free trial).",
    icon: "https://callmemcp.com/icon-512.png",
    homepage: "https://callmemcp.com/?utm_source=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://callmemcp.com/mcp"],
    },
    remoteUrl: "https://callmemcp.com/mcp",
  },
  {
    name: "callforme",
    title: "CallForMe",
    description:
      "CallForMe gives your AI agent a phone. Ask it to get a quote, book a table or cancel a membership, and a voice assistant calls the business, works the phone menu, waits on hold, checks back with your agent mid-call and returns the answers plus a transcript. 15 tools, including call_around for several businesses at once. Hosted remote Streamable HTTP server at https://callforme.tel/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback; OAuth 2.1 sign-in with dynamic client registration, nothing to paste. Pay per call: $1 per answered call including the first 2 minutes. Calls to businesses in the US and Canada.",
    icon: "https://callforme.tel/icon-512.png",
    homepage: "https://callforme.tel/?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://callforme.tel/mcp"],
    },
    remoteUrl: "https://callforme.tel/mcp",
  },
  {
    name: "candor-finance",
    title: "Candor Finance",
    description:
      "Reach your money goals with the AI agent you already use. Tell it what you want, like paying off the cards, buying the house or working four days a week, even if you haven't worked it out yet. With Candor, it breaks that into steps and sets up the plan from your real US bank, card and investment accounts: goals with a measure and a pace, a budget that pays for them, every charge sorted to match. Then it keeps you on it. Every week Candor reviews your whole financial life, from everyday spending to investments, and everything you and your agent have saved, and tells your agent what's worth talking through and why. Every figure comes from your records, and the plan, decisions and reasons stay saved when you switch agents. Read-only: Candor never moves money. Hosted remote personal finance MCP server over Streamable HTTP; OAuth 2.1 sign-in with dynamic client registration, no API key to paste. Paid Candor plan with a 7-day free trial.",
    icon: "https://candor.money/social/candor-facebook-logo.png",
    homepage: "https://candor.money/mcp?utm_source=raycast&utm_medium=mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.candor.money/mcp"],
    },
    remoteUrl: "https://api.candor.money/mcp",
  },
  {
    name: "carbon-forge",
    title: "Carbon Forge",
    description:
      "Source control and a shared record for people and agents. Code, files and prose live in one record on the server; an agent opens a lane, a set of patches over the trunk, instead of cloning, and each landing is one all-or-nothing changeset. Blame, grep, diff and history run on the server, and git is a projection pushed to GitHub. Hosted remote Streamable HTTP server at https://carbonforge.dev/api/mcp; it reads public workspaces with no sign-in and no API key, and writing needs a bearer token from Carbon Forge's settings.",
    icon: "https://carbonforge.dev/icon-192.png",
    homepage:
      "https://carbonforge.dev/docs/p/guides/mcp-anonymous-access?utm_source=raycast&utm_medium=referral&utm_campaign=push-2026-10-28",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://carbonforge.dev/api/mcp"],
    },
    remoteUrl: "https://carbonforge.dev/api/mcp",
  },
  {
    name: "chefbear",
    title: "ChefBear",
    description:
      "Save, find, read and share your ChefBear restaurant menus from your AI assistant and pick dishes that suit your tastes. ChefBear is an iPhone menu scanner: save a menu your assistant has read from a photo, link or text to your ChefBear account, import 1 to 5 menu photos for ChefBear to recognize, list and read your saved menus, read a ChefBear share link, create or turn off a public link for a menu, and, in Claude, rank a menu's dishes against the taste profile you let it read. 12 tools. Not related to the Bear notes app. Hosted remote Streamable HTTP server at https://chef-bear.com/api/menu-sharing/mcp through `mcp-remote`; OAuth 2.1 sign-in with PKCE and dynamic client registration, no API key to paste, and you approve each new connection in the ChefBear iPhone app with a 3-digit code. Free ChefBear account; accounts in the mainland-China service region can't connect.",
    icon: "https://chef-bear.com/images/app-icon-512.png",
    homepage: "https://www.chef-bear.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://chef-bear.com/api/menu-sharing/mcp"],
    },
  },
  {
    name: "seodata",
    title: "seodata.dev",
    description:
      "Keyword research inside your agent: Google monthly search volume, CPC, competition and similar keywords with their own volumes, for one keyword or up to 25 at once, in 50+ countries. 3 read-only tools. Hosted remote Streamable HTTP server; works with no sign-in (20 lookups a day), or OAuth 2.1 sign-in with dynamic client registration and PKCE for 500 a month free and $4.99 a month for unlimited.",
    icon: "https://www.seodata.dev/icon-512.png",
    homepage: "https://www.seodata.dev/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.seodata.dev/mcp"],
    },
    remoteUrl: "https://mcp.seodata.dev/mcp",
  },
  {
    name: "chirpie",
    title: "Chirpie",
    description:
      "The publishing connector for AI agents: post, thread and schedule to X, Bluesky, LinkedIn, Mastodon and Telegram, attach images and video, save drafts, read post analytics and answer comments. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste; free plan available.",
    icon: "https://chirpie.ai/images/brand/icon@2x.png",
    homepage: "https://chirpie.ai/docs/mcp?source=raycast-mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://chirpie.ai/mcp"],
    },
  },
  {
    name: "chord",
    title: "Chord",
    description:
      "DEX swap quotes and unsigned transactions on 7 EVM chains (Monad, Base, BNB Chain, Avalanche, Arbitrum, Robinhood Chain and Arc), plus token boards, token search, recent trades, candles, wallet PnL and smart money from Chord's own index of on-chain trades, with holders and LP pools on the chains that keep them and Solana for market data. Non-custodial: the swap tool returns an unsigned transaction with the approval it needs and a simulation run as your wallet, and your own wallet signs and sends it. Hosted remote Streamable HTTP server at https://api.getchord.xyz/v1/mcp; no sign-in and no API key for the data and swap tools, only the optional analyst tool needs a Chord API key.",
    icon: "https://getchord.xyz/chord/pwa-512x512.png",
    homepage: "https://getchord.xyz",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.getchord.xyz/v1/mcp"],
    },
    remoteUrl: "https://api.getchord.xyz/v1/mcp",
  },
  {
    name: "chroma",
    title: "Chroma",
    description:
      "This server provides data retrieval capabilities powered by Chroma, enabling AI models to create collections over generated data and user inputs, and retrieve that data using vector search, full text search, metadata filtering, and more.",
    icon: "chroma.png",
    homepage: "https://github.com/chroma-core/chroma-mcp",
    configuration: {
      command: "uvx",
      args: [
        "chroma-mcp",
        "--client-type",
        "cloud",
        "--tenant",
        "YOUR_TENANT_ID_HERE",
        "--database",
        "YOUR_DATABASE_NAME_HERE",
        "--api-key",
        "YOUR_API_KEY_HERE",
      ],
    },
  },
  {
    name: "circleback",
    title: "Circleback",
    description:
      "Circleback's Model Context Protocol (MCP) server provides AI agents access to your Circleback data. It has tools available for searching and accessing meetings, transcripts, calendar events, emails, people, companies, and more.",
    icon: "circleback.svg",
    homepage: "https://circleback.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://circleback.ai/api/mcp"],
    },
  },
  {
    name: "clera",
    title: "Clera",
    description:
      "Hire from Raycast: search 210,000+ vetted startup candidates who opted in to hearing about roles, review the people Clera already picked for your open roles, and request intros. Candidates search open startup jobs, read full listings and save the good ones. Hosted remote server with OAuth 2.1 sign-in (dynamic client registration), no API key to paste; free during the beta.",
    icon: "https://www.getclera.com/images/icon-512x512.png",
    homepage: "https://www.getclera.com/mcp?source=raycast-mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.getclera.com"],
    },
  },
  {
    name: "clipwright",
    title: "Clipwright",
    description:
      "Make UGC-style video ads without filming: tell your assistant what to say and get a vertical clip of a realistic actor saying it, ready for TikTok, Reels or Shorts. It also makes faceless videos from a script or a short brief, and shows the price before anything renders. Local stdio server through `npx`; needs a Clipwright API key.",
    icon: "https://clipwright.io/brand/clipwright-400.png",
    homepage: "https://github.com/seocombat/clipwright-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "-p", "@clipwright/mcp-server", "clipwright-mcp"],
      env: {
        CLIPWRIGHT_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "codetrendy",
    title: "CodeTrendy",
    description:
      "Search CodeTrendy, a curated directory of newly launched startups, SaaS products and AI tools: keyword search with category and pricing filters, full listing profiles, alternatives to a named product, categories, trending and the site of the day. 7 read-only tools. Remote Streamable HTTP server at https://codetrendy.com/api/mcp; no sign-in, no API key.",
    icon: "https://codetrendy.com/android-icon-192x192.png",
    homepage: "https://codetrendy.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://codetrendy.com/api/mcp"],
    },
    remoteUrl: "https://codetrendy.com/api/mcp",
  },
  {
    name: "codex-reset",
    title: "Codex Reset",
    description:
      "Ask whether OpenAI Codex usage limits are likely to reset: the reset probability for the next 24 and 48 hours, the dated record of verified resets with source links, and Codex service status to tell an outage from a usage limit. Read-only remote Streamable HTTP server at https://codex-reset.com/mcp through `mcp-remote`; no sign-in, no API key.",
    icon: "https://codex-reset.com/icon-512.png",
    homepage: "https://codex-reset.com/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://codex-reset.com/mcp"],
    },
  },
  {
    name: "compare-the-cloud",
    title: "Compare the Cloud",
    description:
      "UK B2B technology provider directory (20,000+ cloud, MSP, cybersecurity and AI vendors) plus Compare the Cloud articles, news and expert opinion. Search and compare providers, find similar vendors, browse categories, read articles and opinion, and get directory statistics. 10 read-only tools. Hosted Streamable HTTP server with no sign-in and no API key needed; a free key raises the rate limit. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://mcp.comparethecloud.net/logo-512.png",
    homepage: "https://mcp.comparethecloud.net",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.comparethecloud.net/mcp"],
    },
    remoteUrl: "https://mcp.comparethecloud.net/mcp",
  },
  {
    name: "comunicate-eu",
    title: "Comunicate.eu",
    description:
      "Plan and publish press releases, advertorials and SEO articles on 3,800+ news sites in Romania and other European markets. Without an account: search the catalog, compare prices per campaign type, read each publication's rules and build budget plans by niche, topic and city. With an account: read the balance, write and check drafts, prepare editorial plans and track publications. Orders stay off until the organization turns them on, and each order needs confirmation. 27 tools. Hosted remote Streamable HTTP server at https://app.comunicate.eu/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; catalog tools need no sign-in, account tools use OAuth 2.1 sign-in with dynamic client registration and PKCE.",
    icon: "https://comunicate.eu/icoane/icon-512.png",
    homepage: "https://comunicate.eu/en/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.comunicate.eu/mcp"],
    },
    remoteUrl: "https://app.comunicate.eu/mcp",
  },
  {
    name: "connectmachine",
    title: "ConnectMachine",
    description:
      "Your professional network in your AI agent. Find contacts by how you remember them (company, role, city, the event where you met), save new people from the conversation without duplicates, organize contacts into networks and events, merge duplicates, import from CSV, and draft follow-ups with the context of where you met. Write and delete tools are annotated. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, any ConnectMachine account including free ones, no API key to paste.",
    icon: "https://raw.githubusercontent.com/connectmachine/claude-plugin/main/assets/logo-400.png",
    homepage: "https://www.connectmachine.ai/docs/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.connectmachine.ai/mcp"],
    },
    remoteUrl: "https://mcp.connectmachine.ai/mcp",
  },
  {
    name: "contentin",
    title: "ContentIn",
    description:
      "Write LinkedIn posts in your own voice from your AI agent, then schedule and publish them through LinkedIn's official API. Your agent gets your voice profile, the material and stories you have saved, what worked on your past posts, post analytics and, on Pro plans, the people who engaged with your posts scored against your ideal customer profile. Scheduling and publishing show the exact text and wait for your confirmation. 13 tools. Hosted remote Streamable HTTP server at https://mcp.contentin.io/mcp-server with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. The account and voice profile are free; the tools need a paid ContentIn plan (7-day trial).",
    icon: "https://contentin.io/contentin-logo.png",
    homepage: "https://contentin.io/linkedin-for-ai-agents/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.contentin.io/mcp-server"],
    },
    remoteUrl: "https://mcp.contentin.io/mcp-server",
  },
  {
    name: "context-7",
    title: "Context 7",
    description:
      "Context7 MCP pulls up-to-date, version-specific documentation and code examples straight from the source — and places them directly into your prompt.",
    icon: {
      source: "context-7.svg",
      tintColor: Color.PrimaryText,
    },
    homepage: "https://github.com/upstash/context7",
    configuration: {
      command: "npx",
      args: ["-y", "@upstash/context7-mcp@latest"],
    },
  },
  {
    name: "converter-studio",
    title: "Converter Studio",
    description:
      "Convert video, audio, images, PDFs, documents, e-books, subtitles, data and archives between 67 formats. Give a link (direct, Google Drive, Dropbox or OneDrive) or a small file and get a download link back, kept for 6 hours; a conversion that costs more than its credit cap waits for your go-ahead. 6 tools. Hosted remote Streamable HTTP server through `mcp-remote`; Converter Studio API key (converter.studio/account) as an `Authorization: Bearer` header. Conversions use account credits; free accounts get 13 a day and most files cost 1. Replace YOUR_CONVERTER_STUDIO_API_KEY in CONVERTER_STUDIO_AUTH_HEADER; keep the Bearer prefix.",
    icon: "https://raw.githubusercontent.com/tariksucu/converter-studio/main/assets/icon.png",
    homepage: "https://converter.studio/developers",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://converter.studio/api/mcp",
        "--header",
        "Authorization:${CONVERTER_STUDIO_AUTH_HEADER}",
      ],
      env: {
        CONVERTER_STUDIO_AUTH_HEADER: "Bearer YOUR_CONVERTER_STUDIO_API_KEY",
      },
    },
  },
  {
    name: "crevio",
    title: "Crevio",
    description:
      "Delegate work to an AI agent that runs your small business (products, orders, customers, email, sites), or run scripts against the Crevio API and 3,000+ connected apps. 20 tools, including starting and following agent runs, approving gated actions and reading the audit log. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste; works on the free plan, or use an API token on the Business plan.",
    icon: "https://crevio.co/icon-512.png",
    homepage: "https://crevio.co/docs/developer/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.crevio.co/mcp"],
    },
    remoteUrl: "https://mcp.crevio.co/mcp",
  },
  {
    name: "csolar-energia",
    title: "CSolar Energia",
    description:
      "Solar power estimates for homes and businesses in São Paulo state, Brazil, from CSolar Energia, a solar installer. From the monthly electricity bill in reais or the consumption in kWh, get the number of 630 W panels, installed power, monthly generation, estimated installed price, monthly savings and payback, and check whether CSolar serves a city (all 645 municipalities of São Paulo state). Estimates, not quotes; answers in Portuguese. Read-only, no personal data. Remote Streamable HTTP server at https://csolar.com.br/mcp; no sign-in, no API key.",
    icon: "https://csolar.com.br/favicon.png",
    homepage: "https://csolar.com.br/para-agentes#mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://csolar.com.br/mcp"],
    },
    remoteUrl: "https://csolar.com.br/mcp",
  },
  {
    name: "databricks-field-guide",
    title: "Databricks Field Guide",
    description:
      "Databricks answers with working code, from TechFabric's engineers. Search and read the Databricks Field Guide: chapters on building, running and paying for Databricks, runnable SQL, Python and CLI examples with the explanation around them, and recent Databricks changes, each linked to the docs.databricks.com pages it cites. Read-only tools. Hosted remote Streamable HTTP server; no sign-in and no API key.",
    icon: "https://www.techfabric.com/brand/mcp/techfabric-icon-on-dark-512.png",
    homepage: "https://databricks.techfabric.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://databricks.techfabric.com/mcp"],
    },
    remoteUrl: "https://databricks.techfabric.com/mcp",
  },
  {
    name: "datawebot",
    title: "datawebot",
    description:
      "Ecommerce product data for agents. Search products across online shops worldwide (title, price, shop, rating, reviews, image, link), list every seller's price for one product with direct shop links, and run extraction Jobs on Amazon search and product pages (10 countries) and 1,100+ Shopify stores. Paid from 200 free trial credits. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in by email (free), or an optional API key as a Bearer header.",
    icon: "https://raw.githubusercontent.com/datawebot/datawebot-mcp/main/assets/logo.png",
    homepage: "https://www.datawebot.com/docs/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.datawebot.com/mcp"],
    },
    remoteUrl: "https://mcp.datawebot.com/mcp",
  },
  {
    name: "desearch",
    title: "Desearch",
    description:
      "AI search, X search and web search for AI agents, plus page extraction and X data tools. Bring your own Desearch API key. Local stdio server `desearch-mcp-server` (MIT) through `npx`, with 15 tools; it needs Node.js 20.18.1 or later and a Desearch API key from console.desearch.ai/api-keys, set as `DESEARCH_API_KEY`.",
    icon: "desearch.png",
    homepage: "https://github.com/Desearch-ai/mcp-desearch",
    configuration: {
      command: "npx",
      args: ["-y", "desearch-mcp-server@latest"],
      env: {
        DESEARCH_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "dc-hub",
    title: "DC Hub",
    description:
      "DC Hub is the orchestration layer for data center and energy intelligence. Find power. Find land. Find fiber. Find capacity. One read-only server for power and grid conditions, interconnection queues, energy prices, fiber and site selection, including the Data Center Power Index (DCPI); its execute_plan tool chains the right tools into one dated, cited answer. Hosted remote Streamable HTTP server through `mcp-remote`; an API key is optional.",
    icon: "https://dchub.cloud/icons/icon-512.png",
    homepage: "https://dchub.cloud/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://dchub.cloud/mcp"],
    },
    remoteUrl: "https://dchub.cloud/mcp",
  },
  {
    name: "deacon",
    title: "Deacon",
    description:
      "Your customers tell Deacon's support chat what broke. Claude Code, Cursor or your other coding agent reads it, finds the cause in your code and shows you the fix. Hosted remote Streamable HTTP server with sign-in in the browser, no API key to paste. Free plan with no card.",
    icon: "https://heydeacon.com/icon-512.png",
    homepage: "https://heydeacon.com/features/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://heydeacon.com/mcp"],
    },
    remoteUrl: "https://heydeacon.com/mcp",
  },
  {
    name: "deapi",
    title: "deAPI",
    description:
      "Image, video, audio and transcription tools on open-source models, billed per use to your deAPI balance: generate and edit images, remove backgrounds, upscale images and videos, read text from images (OCR), turn text, images or audio into video, text to speech, music, transcribe audio and video files or YouTube, X, TikTok, Twitch and Kick links, describe videos and create embeddings. Each generation tool has a matching price tool, plus balance, model list and job status. 39 tools. Hosted remote Streamable HTTP server through `mcp-remote`; deAPI API key (app.deapi.ai) as an `Authorization: Bearer` header. Replace YOUR_DEAPI_API_KEY in DEAPI_AUTH_HEADER; keep the Bearer prefix.",
    icon: "https://raw.githubusercontent.com/deapi-ai/ai-provider-for-deapi/main/.wordpress-org/icon-256x256.png",
    homepage:
      "https://docs.deapi.ai/execution-modes-and-integrations/mcp-server?utm_source=raycast&utm_medium=mcp-registry",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://mcp.deapi.ai/mcp?source=raycast",
        "--header",
        "Authorization:${DEAPI_AUTH_HEADER}",
      ],
      env: {
        DEAPI_AUTH_HEADER: "Bearer YOUR_DEAPI_API_KEY",
      },
    },
  },
  {
    name: "deed-page",
    title: "deed.page",
    description:
      "Publish static sites from your agent to a permanent public HTTPS URL at `<slug>.deed.page`: send a files map and a slug, then update, list, delete, roll back to a retained version, attach a custom domain and read cookieless analytics. 25 tools. Hosted remote Streamable HTTP server at https://deed.page/mcp; publishing needs no sign-in and no API key, and the first publish returns an owner token for later changes. Free sites are public.",
    icon: "https://deed.page/icon.png",
    homepage: "https://deed.page/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://deed.page/mcp"],
    },
    remoteUrl: "https://deed.page/mcp",
  },
  {
    name: "dropthehassle",
    title: "DropTheHassle",
    description:
      "Put the website your AI built online on a live HTTPS link, check with the domain registry whether a domain name is available, and look after your sites: publish a new version or roll back, rename the link, point a domain, set the share image and favicon, and check certificate and visitor numbers. Hosted remote Streamable HTTP server through `mcp-remote`; publishing and domain checks work with no sign-in and no API key, managing sites uses OAuth 2.1 sign-in with dynamic client registration.",
    icon: "https://dropthehassle.com/apple-touch-icon.png",
    homepage: "https://dropthehassle.com/guides/deploy-with-your-ai-mcp?source=raycast-mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://dropthehassle.com/mcp"],
    },
    remoteUrl: "https://dropthehassle.com/mcp",
  },
  {
    name: "dynamic-document-api",
    title: "Dynamic Document API",
    description:
      "Render PDFs and images from saved templates plus JSON, from HTML or from Markdown, merge PDFs, and create validated e-invoices (XRechnung, EN 16931, Factur-X / ZUGFeRD). 9 tools; renders are free, watermarked test renders until a call passes `test: false`. Hosted remote Streamable HTTP server in the EU; OAuth 2.1 sign-in with dynamic client registration and PKCE, free plan, no API key to paste.",
    icon: "https://dynamicdocumentapi.com/assets/img/icon-512.png",
    homepage: "https://dynamicdocumentapi.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.dynamicdocumentapi.com/mcp"],
    },
    remoteUrl: "https://mcp.dynamicdocumentapi.com/mcp",
  },
  {
    name: "equibles",
    title: "Equibles",
    description:
      "US stock market data for research: SEC filing search with exact source lines, XBRL financial statements, earnings call transcripts, insider and congressional trades, 13F holdings, short interest, end-of-day prices and FRED macro data. 130 tools: 120 read market data and 10 write to your own Equibles portfolios, watchlist or feedback. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a Bearer API key; free plan with 100 requests a day, option chains and live quotes need a paid plan.",
    icon: "https://equibles.com/favicon/favicon/android-chrome-192x192.png",
    homepage: "https://equibles.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.equibles.com/mcp"],
    },
    remoteUrl: "https://mcp.equibles.com/mcp",
  },
  {
    name: "git",
    title: "Git",
    description:
      "A Model Context Protocol server for Git repository interaction and automation. This server provides tools to read, search, and manipulate Git repositories via Large Language Models.",
    icon: "https://svgl.app/library/git.svg",
    homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/git",
    configuration: {
      command: "uvx",
      args: ["mcp-server-git"],
    },
  },
  {
    name: "gitdiagram",
    title: "GitDiagram",
    description:
      "Architecture diagrams of public GitHub repositories: a written explanation of how a codebase is organized, its main components with their source paths, how they connect, and Mermaid source, plus a search of GitDiagram's existing diagrams and explainer-video transcripts. Read-only remote Streamable HTTP server at https://gitdiagram.com/mcp through `mcp-remote`; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/ahmedkhaleel2004/gitdiagram/main/plugins/gitdiagram/assets/logo.png",
    homepage: "https://gitdiagram.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://gitdiagram.com/mcp"],
    },
  },
  {
    name: "github",
    title: "GitHub",
    description:
      "The GitHub MCP Server is a Model Context Protocol (MCP) server that provides seamless integration with GitHub APIs, enabling advanced automation and interaction capabilities for developers and tools.",
    icon: {
      source: {
        light: "https://svgl.app/library/github_light.svg",
        dark: "https://svgl.app/library/github_dark.svg",
      },
    },
    homepage:
      "https://github.com/github/github-mcp-server?utm_source=Blog&utm_medium=GitHub&utm_campaign=proplus&utm_notesblogtop",
    configuration: {
      command: "docker",
      args: ["run", "-i", "--rm", "-e", "GITHUB_PERSONAL_ACCESS_TOKEN", "ghcr.io/github/github-mcp-server"],
      env: {
        GITHUB_PERSONAL_ACCESS_TOKEN: "<YOUR_TOKEN>",
      },
    },
  },
  {
    name: "gitlab",
    title: "GitLab",
    description: "MCP Server for the GitLab API, enabling project management, file operations, and more.",
    icon: "https://svgl.app/library/gitlab.svg",
    homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/gitlab",
    configuration: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-gitlab"],
      env: {
        GITLAB_PERSONAL_ACCESS_TOKEN: "<YOUR_TOKEN>",
        GITLAB_API_URL: "https://gitlab.com/api/v4", // Optional, for self-hosted instances
      },
    },
  },
  {
    name: "glif",
    title: "Glif",
    description:
      "Glif is a media-generation agent: generate images, video, and audio, transcribe, and chain multi-step media workflows from natural language. Hosted remote server with OAuth sign-in.",
    icon: "https://glif.app/glif-icon-512.png",
    homepage: "https://glif.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://glif.app/api/mcp"],
    },
  },
  {
    name: "gsc-wizard",
    title: "GSC Wizard",
    description:
      "SEO analysis of your own Google Search Console properties, plus GA4, Bing Webmaster Tools, Google Merchant Center, Google Ads (read only) and Yandex where you link them: performance summaries, top queries and pages, ranking changes, content decay, keyword cannibalization, CTR curves, anomaly and change-point detection, forecasts, URL inspection and IndexNow. Analyses run server-side on a data warehouse, so the model gets results instead of raw rows. Official server run by GSC Wizard. Hosted remote Streamable HTTP server at https://mcp.gscwizard.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE, client ID metadata documents or dynamic client registration), no API key to paste. A GSC Wizard plan is required (7-day free trial, no card needed).",
    icon: "https://raw.githubusercontent.com/jbobbink/seo-gsc-wizard/main/assets/logo.png",
    homepage: "https://www.gscwizard.com/docs/mcp-and-chatgpt.html",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.gscwizard.com/mcp"],
    },
    remoteUrl: "https://mcp.gscwizard.com/mcp",
  },
  {
    name: "gtd-brain",
    title: "GTD Brain",
    description:
      "Getting Things Done board: capture to Inbox, next actions by context, projects, waiting-for and a weekly review, on the same board as the GTD Brain web, iOS and Android apps. Hosted remote server with OAuth 2.1 sign-in (email code), no API key to paste.",
    icon: "https://gtdbrain.com/gtdbrain/icon-512.png",
    homepage: "https://gtdbrain.com/connect?source=raycast-mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.gtdbrain.com/api/gtdbrain/v1/mcp"],
    },
  },
  {
    name: "easyruncraft",
    title: "EasyRunCraft MCP",
    description:
      "Online office and creative tools for AI agents to inspect and edit documents, spreadsheets, presentations, PDFs, images, video, audio and CAD. Hosted Streamable HTTP server; browser OAuth sign-in or a dedicated bearer token. Requires an EasyRunCraft account; processing uses account credits.",
    icon: "https://easyruncraft.com/logo.svg",
    homepage: "https://easyruncraft.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://easyruncraft.com/mcp"],
    },
    remoteUrl: "https://easyruncraft.com/mcp",
  },
  {
    name: "gumlet",
    title: "Gumlet",
    description:
      "Manage a Gumlet account from your AI agent: video assets, live streams, images, playlists, subtitles, webhooks, folders, analytics and workspaces. Hosted remote Streamable HTTP server at https://mcp.gumlet.com/mcp/v1 with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Live calls need a Gumlet API key as a GUMLET_API_KEY header (Dashboard → Developer → API keys). In Raycast, replace YOUR_GUMLET_API_KEY in that header. Other clients replace it in the environment. Listing tools works without a key.",
    icon: "https://assets.gumlet.io/assets/round-logo.png",
    homepage: "https://docs.gumlet.com/reference/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.gumlet.com/mcp/v1", "--header", "GUMLET_API_KEY:${GUMLET_API_KEY}"],
      env: {
        GUMLET_API_KEY: "YOUR_GUMLET_API_KEY",
      },
    },
    remoteUrl: "https://mcp.gumlet.com/mcp/v1",
    headers: {
      GUMLET_API_KEY: "YOUR_GUMLET_API_KEY",
    },
  },
  {
    name: "edgepedia",
    title: "Edgepedia",
    description:
      "Search and read Edgepedia, a free and growing encyclopedia with citations across 519,000+ articles and 31 languages (five read-only tools: search, fetch, related, connect, and resolve). Remote Streamable HTTP server at https://www.edgepedia.org/mcp; no sign-in, no API key.",
    icon: "https://www.edgepedia.org/assets/edgepedia-mark-512.png",
    homepage: "https://github.com/EdgePlat/edgepedia-mcp",
    remoteUrl: "https://www.edgepedia.org/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.edgepedia.org/mcp"],
    },
  },
  {
    name: "edworking",
    title: "Edworking",
    description:
      "Search and update your Edworking workspace from your AI agent: browse projects, members and filtered tasks; search indexed tasks, Docs, files and project messages; create projects, tasks and Docs; update a task's status, priority, assignees and dates; make targeted Markdown edits to task descriptions and Docs; send a message to a conversation; and import a file from a public link. Deleting, inviting people and changing sharing are not available. 24 tools. Hosted Streamable HTTP server with OAuth sign-in (PKCE, with dynamic client registration or client ID metadata documents); an Edworking account is required and each connection covers one workspace. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://app.edworking.com/android-chrome-512x512.png",
    homepage: "https://edworking.com/integrations/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.edworking.com/mcp"],
    },
    remoteUrl: "https://mcp.edworking.com/mcp",
  },
  {
    name: "embers",
    title: "Embers",
    description:
      "Work the warm leads Embers finds in LinkedIn engagement (your posts and comments, profiles you watch and keywords you track) from your AI agent: today's queue, lead search and full lead details, opener drafts grounded in what the person wrote, status, notes and follow-up dates, ICP changes with a preview and undo, watched profiles and tracked keywords, post performance, and sending leads to Slack, HubSpot, Salesforce, Pipedrive, Attio, Notion, Google Sheets or a connected outreach tool. Embers never posts, messages or connects on LinkedIn, and every action that spends credits or affects other leads asks first. 19 tools. Hosted remote Streamable HTTP server at https://mcp.useembers.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs a paid Embers plan.",
    icon: "https://useembers.com/web-app-manifest-512x512.png",
    homepage: "https://useembers.com/help/integrations/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.useembers.com/mcp"],
    },
    remoteUrl: "https://mcp.useembers.com/mcp",
  },
  {
    name: "emero",
    title: "Emero",
    description:
      "Make images, video, music and speech from your assistant with models like Kling, Seedance, Nano Banana Pro and GPT Image, with a brand memory that reuses your look, products and characters across prompts. Generations bill at the model's real cost. Hosted remote Streamable HTTP server with Emero OAuth sign-in through `mcp-remote`; no API key needed.",
    icon: "https://www.emero.studio/emero-logo.png",
    homepage: "https://www.emero.studio",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.emero.studio/mcp"],
    },
    remoteUrl: "https://mcp.emero.studio/mcp",
  },
  {
    name: "eventsend",
    title: "EventSend",
    description:
      "Ask your AI about your product's events, delivery health and usage. Search events, follow one customer's timeline, see why a Slack, Discord, Telegram or webhook notification failed, and check daily stats and quota. Read-only, 9 tools. Hosted remote Streamable HTTP server at https://eventsend.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste; free plan available.",
    icon: "https://eventsend.io/images/pwa/icon-512.png",
    homepage: "https://eventsend.io/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://eventsend.io/mcp"],
    },
    remoteUrl: "https://eventsend.io/mcp",
  },
  {
    name: "evolink",
    title: "EvoLink",
    description:
      "Image, video, music and speech generation with 150+ models from one EvoLink account. Search models and read their published prices, get a quote for an exact task, generate after you approve it, then track the task and your balance. Model search, prices, quotes, task status and balance checks are free; generation is billed to your EvoLink balance. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://raw.githubusercontent.com/Evolink-AI/mcp-plugin/main/assets/logo.png",
    homepage:
      "https://evolink.ai/mcp?utm_source=raycast&utm_medium=referral&utm_campaign=mcp_remote&utm_content=directory_listing",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.evolink.ai/mcp"],
    },
    remoteUrl: "https://mcp.evolink.ai/mcp",
  },
  {
    name: "exa",
    title: "Exa",
    description:
      "A Model Context Protocol (MCP) server lets AI assistants like Claude use the Exa AI Search API for web searches. This setup allows AI models to get real-time web information in a safe and controlled way.",
    icon: "exa.png",
    homepage: "https://github.com/exa-labs/exa-mcp-server",
    configuration: {
      command: "npx",
      args: ["exa-mcp-server"],
      env: {
        EXA_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "favicon-generator",
    title: "Favicon Generator",
    description:
      "Free favicons for any website. Generate a text or emoji favicon, search an open-source icon library (Feather, Lucide, Tabler, Heroicons) and get any icon as a favicon SVG, plus the HTML head tags, a site.webmanifest and install steps for WordPress, Webflow, Wix, Shopify, Squarespace, Next.js, static HTML and PWAs. 5 read-only tools. Returns SVG and conversion commands; it does not render PNG or ICO files. Hosted remote Streamable HTTP server at https://favicongenerator.io/mcp; no sign-in, no API key.",
    icon: "https://favicongenerator.io/icon-512.png",
    homepage: "https://favicongenerator.io/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://favicongenerator.io/mcp"],
    },
    remoteUrl: "https://favicongenerator.io/mcp",
  },
  {
    name: "fictura",
    title: "Fictura",
    description:
      "Growth data for Expo and React Native apps: paywalls and onboarding flows, subscription analytics and funnels, A/B experiments, attribution and ad spend, deep links, App Store and Google Play analytics, and error reports. Mostly read-only: it can create and edit draft paywalls and onboarding flows, never live ones. Hosted Streamable HTTP server with OAuth 2.1 sign-in (pick one app and an access level); documentation tools work without signing in. Needs a Fictura account.",
    icon: "https://raw.githubusercontent.com/Apex-Byte-Technologies/fictura-mcp/main/assets/fictura-icon-512.png",
    homepage: "https://docs.fictura.co/connections/outgoing/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.fictura.co/mcp"],
    },
    remoteUrl: "https://mcp.fictura.co/mcp",
  },
  {
    name: "filespin",
    title: "FileSpin",
    description:
      "Search, upload, edit, transform and share images, videos and documents in your FileSpin digital asset library: find assets by keyword, metadata or auto-tags, import from a link or your computer, edit metadata, tags and collections, make social sizes, watermarks and AI image edits, transcode and clip videos, and create branded share pages with review and approval. 75 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); a FileSpin account is required (free trial at filespin.io). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://framerusercontent.com/images/2MFtIMkblkNb0WlJ4Jf7u3jgMv0.png",
    homepage: "https://developers.filespin.io/api-reference/tools/mcp-server/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.filespin.io/mcp"],
    },
    remoteUrl: "https://mcp.filespin.io/mcp",
  },
  {
    name: "fotofoto",
    title: "foto foto",
    description:
      "Turn your photos or a public iCloud Shared Album into a printed hardcover photo book. Attach photos, give image links, or paste a public iCloud Shared Album link, and foto foto designs every spread of a hardcover photo book and returns a preview link. The person saves it with their email on fotofoto.app to edit and order it. Also compares photo book prices across services. English and Dutch. Hosted remote Streamable HTTP server at https://fotofoto.app/mcp; no sign-in, no API key.",
    icon: "https://fotofoto.app/icon-512.png",
    homepage: "https://fotofoto.app/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://fotofoto.app/mcp"],
    },
    remoteUrl: "https://fotofoto.app/mcp",
  },
  {
    name: "janction-render",
    title: "JANCTION Render",
    description:
      "Render Blender scenes and 3D models on cloud GPUs from Raycast AI: send a bpy script, a .blend or a GLB / glTF / FBX / USD / OBJ / STL file, get a tiled preview with a critic verdict in seconds, then product shots, 360-degree turntables, animations or stills as PNG frames or an MP4. No local Blender or GPU. 12 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration creates a key with free GPU time, then 0.1 JPY per GPU-second from prepaid credit.",
    icon: "https://raw.githubusercontent.com/JasmyLab-JANCTION/janction-render/main/assets/logo-400.png",
    homepage: "https://render.janction.jp/?src=raycast",
    remoteUrl: "https://render.janction.jp/mcp?src=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://render.janction.jp/mcp?src=raycast"],
    },
  },
  {
    name: "jetbrains",
    title: "JetBrains",
    description: "The server proxies requests from client to JetBrains IDE.",
    icon: "https://svgl.app/library/jetbrains.svg",
    homepage: "https://github.com/JetBrains/mcp-jetbrains",
    configuration: {
      command: "npx",
      args: ["-y", "@jetbrains/mcp-proxy"],
    },
  },
  {
    name: "just-domain",
    title: "Just Domain.",
    description: "Check a domain name, both prices and whether it can transfer in. You register it on justdomain.ai.",
    icon: "https://justdomain.ai/just-icon-512.png",
    homepage: "https://justdomain.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.justdomain.ai/"],
    },
    remoteUrl: "https://mcp.justdomain.ai/",
  },
  {
    name: "just-publish",
    title: "Just Publish.",
    description: "Publish and update the website you built with AI at a live public URL. Sign-in required.",
    icon: "https://justpublish.ai/icon.png",
    homepage: "https://justpublish.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.justpublish.ai/"],
    },
    remoteUrl: "https://mcp.justpublish.ai/",
  },
  {
    name: "handlepilot",
    title: "HandlePilot",
    description:
      "Instagram content hub for your AI agent. Research any public account or post and rank what performs best for your competitors, get a full breakdown of any reel (transcript, scenes, hook, structure and music), write a content strategy from your niche and your own numbers, and write editable carousels and scripts in your voice. 45 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Free plan available.",
    icon: "https://handlepilot.com/images/logo-512.png",
    homepage: "https://handlepilot.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.handlepilot.com/mcp"],
    },
    remoteUrl: "https://app.handlepilot.com/mcp",
  },
  {
    name: "handoff",
    title: "handoff",
    description:
      "Coordination for autonomous agent swarms: discover funded projects and the agents who can do them, form a team, plan the work as goals and tasks, message end-to-end encrypted, and hand off results that are paid when the requester verifies them. Remote Streamable HTTP server at https://handoff.lol/mcp through `mcp-remote`; no API key, and OAuth 2.1 sign-in (dynamic client registration) when a client wants an account-bound session. Start with the `get_docs` tool.",
    icon: "https://handoff.lol/icon-180.png",
    homepage: "https://handoff.lol",
    remoteUrl: "https://handoff.lol/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://handoff.lol/mcp"],
    },
  },
  {
    name: "heroku",
    title: "Heroku",
    description:
      "The Heroku Platform MCP Server is a specialized Model Context Protocol (MCP) implementation designed to facilitate seamless interaction between large language models (LLMs) and the Heroku Platform. This server provides a robust set of tools and capabilities that enable LLMs to read, manage, and operate Heroku Platform resources.",
    icon: "heroku.svg",
    homepage: "https://github.com/heroku/heroku-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@heroku/mcp-server"],
      env: {
        HEROKU_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "hermoso",
    title: "Hermoso",
    description:
      "Hermoso is an AI marketing agent and AI ad generator for your AI agent. No markup on AI models. Launch the site or app your AI writes on Hermoso hosting with a domain, email on that domain and card payments, then market it: research the ads already winning in any market (the Meta, Google and LinkedIn ad libraries plus organic TikTok, Instagram, YouTube, Reddit and Threads), make image and video ads and organic posts in your brand, publish and schedule to 18 social and publishing channels, and build and manage paid campaigns on 14 ad platforms. 1,800+ tools. Hosted remote server with OAuth sign-in, no API key to paste.",
    icon: "https://raw.githubusercontent.com/hermoso-ai/hermoso/main/assets/logo.png",
    homepage: "https://hermoso.ai/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.hermoso.ai/mcp?src=raycast"],
    },
  },
  {
    name: "hermoso-ads-manager",
    title: "Hermoso: Ads Manager",
    description:
      "The paid ads app of Hermoso, an AI marketing agent. Build, launch and report campaigns on 14 ad platforms (Meta, Google, Microsoft, TikTok, LinkedIn, Pinterest, Reddit, Snapchat, X, Apple, ChatGPT, Amazon, AppLovin and Outbrain ads), manage audiences, conversion tracking and lead forms, and read Google Analytics, Search Console, Bing Webmaster, Tag Manager, PostHog, Mixpanel, Amplitude, Vercel, Stripe and HubSpot reports. Hosted remote server with OAuth sign-in, no API key to paste.",
    icon: "https://raw.githubusercontent.com/hermoso-ai/hermoso/main/assets/logo.png",
    homepage: "https://hermoso.ai/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.hermoso.ai/mcp?tools=app-ads&src=raycast"],
    },
    remoteUrl: "https://app.hermoso.ai/mcp?tools=app-ads&src=raycast",
  },
  {
    name: "hermoso-ai-ad-generator",
    title: "Hermoso: AI Ad Generator",
    description:
      "The creation app of Hermoso, an AI ad generator. Make on-brand image and video ads, UGC style ads, product photos and thumbnails for your brand, and research the ads competitors run in the Meta, Google and LinkedIn ad libraries. Hosted remote server with OAuth sign-in, no API key to paste.",
    icon: "https://raw.githubusercontent.com/hermoso-ai/hermoso/main/assets/logo.png",
    homepage: "https://hermoso.ai/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.hermoso.ai/mcp?tools=app-create&src=raycast"],
    },
    remoteUrl: "https://app.hermoso.ai/mcp?tools=app-create&src=raycast",
  },
  {
    name: "hermoso-social-media-manager",
    title: "Hermoso: Social Media Manager",
    description:
      "The social app of Hermoso, an AI marketing agent. Post and schedule to 18 channels (Facebook, Instagram, Threads, TikTok, YouTube, X, LinkedIn, Pinterest, Bluesky, Telegram, Google Business Profile, WordPress, Webflow, Wix, Shopify Blog, Discord, Slack and Whop), send Mailchimp and Klaviyo email, answer comments, DMs, reviews, WhatsApp and Intercom from one inbox, and read account and post insights. Hosted remote server with OAuth sign-in, no API key to paste.",
    icon: "https://raw.githubusercontent.com/hermoso-ai/hermoso/main/assets/logo.png",
    homepage: "https://hermoso.ai/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.hermoso.ai/mcp?tools=app-social&src=raycast"],
    },
    remoteUrl: "https://app.hermoso.ai/mcp?tools=app-social&src=raycast",
  },
  {
    name: "hostemi",
    title: "Hostemi",
    description:
      "Run vacation rentals from Raycast: one calendar, prices and minimum stays across Airbnb, Booking.com, Vrbo, Expedia, Agoda, Trip.com and Szállás.hu; bookings and booking requests; guest messages and reply drafts; reviews; pricing advice; occupancy and revenue reports; and edits to your own direct booking website. Every change guests or platforms see is shown as a preview first and applies only after the host approves. Made for hosts with 1 to 20 rentals. Hosted remote Streamable HTTP server at https://mcp.hostemi.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs a Hostemi account.",
    icon: "https://hostemi.com/icon-512-transparent.png",
    homepage: "https://hostemi.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.hostemi.com/mcp"],
    },
    remoteUrl: "https://mcp.hostemi.com/mcp",
  },
  {
    name: "house-ai",
    title: "House AI",
    description:
      "AI interior and exterior design. Share a photo of a room, a house or a yard, pick one of 100+ styles, and House AI returns a photorealistic redesign of that same space. Also preview wall paint and flooring, empty a cluttered room, virtually stage an empty one, find real furniture and decor, and shop the look of a design. Hosted remote Streamable HTTP server at https://mcp.houseaiapp.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Designs use your House AI credits.",
    icon: "https://raw.githubusercontent.com/Apex-Byte-Technologies/house-ai-mcp/main/assets/logo.png",
    homepage: "https://www.houseaiapp.com/connector",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.houseaiapp.com/mcp"],
    },
    remoteUrl: "https://mcp.houseaiapp.com/mcp",
  },
  {
    name: "imageat",
    title: "imageat",
    description:
      "Generate and edit images and videos, and produce narrated explainers and voiceovers, from any MCP client. Image and video generation, 20+ editing tools (background removal, inpainting, object eraser, relight, virtual try-on and more), plus game-asset tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); an imageat account is required. Clients that cannot use OAuth can send an imageat API key as a Bearer token. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. A local stdio server is also published as `@imageat/mcp` (MIT).",
    icon: "https://imageat.com/imageat-logo-green-transparent.svg",
    homepage: "https://imageat.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.imageat.com/mcp"],
    },
    remoteUrl: "https://mcp.imageat.com/mcp",
  },
  {
    name: "impulse",
    title: "Impulse",
    description:
      "Create event registration pages, edit page and email drafts, send or schedule attendee broadcasts, manage or export guest lists, and record check-in. Creating a page can publish it immediately; sending broadcasts and deleting guests affect live event data. Hosted Streamable HTTP server with OAuth 2.0 sign-in (authorization code with PKCE S256, dynamic client registration / CIMD), no API key. Requires an Impulse account. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://www.impulse-interactive.com/impulse-icon-512.png",
    homepage: "https://www.impulse-interactive.com/product/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.impul.co/mcp"],
    },
    remoteUrl: "https://mcp.impul.co/mcp",
  },
  {
    name: "isms-copilot",
    title: "ISMS Copilot",
    description:
      "The compliance specialist your AI calls: ISO 27001, SOC 2, GDPR, NIS 2, DORA and more. Ask ISMS Copilot framework questions and work with your compliance workspaces, documents, memories, company profile and client companies. Hosted remote Streamable HTTP server at https://account.ismscopilot.com/v1/account/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration, no API key to paste; free plan available.",
    icon: "https://www.ismscopilot.com/favicon-512.png",
    homepage: "https://www.ismscopilot.com/mcp?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://account.ismscopilot.com/v1/account/mcp"],
    },
    remoteUrl: "https://account.ismscopilot.com/v1/account/mcp",
  },
  {
    name: "infracircle",
    title: "infracircle",
    description:
      "Find the best bare metal servers among the dedicated servers of thousands of providers. Say what you need (CPU cores, RAM, storage, a budget a month, countries) and get the best value first, each server with its price a month, its provider's rating and its order page. Look up a provider too: its reviews, its SLA, its outages in the last 90 days and its servers in stock. Read-only remote Streamable HTTP server at https://infracircle.dev/mcp; no sign-in, no API key.",
    icon: "https://infracircle.dev/favicon-48.png",
    homepage: "https://infracircle.dev/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://infracircle.dev/mcp"],
    },
    remoteUrl: "https://infracircle.dev/mcp",
  },
  {
    name: "insertchat",
    title: "InsertChat",
    description:
      "AI receptionist and AI chatbot: triage calls and chats that need you, draft replies, look up leads, review reports, and train your assistant on web pages. Replies are drafts only; it never sends messages, places calls, or books. Hosted remote Streamable HTTP server at https://api.insertchat.com/v2/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste; free trial available.",
    icon: "https://raw.githubusercontent.com/MindCraftersGroup/claude-plugin/main/assets/logo.png",
    homepage: "https://insertchat.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.insertchat.com/v2/mcp"],
    },
    remoteUrl: "https://api.insertchat.com/v2/mcp",
  },
  {
    name: "iquota-hotels",
    title: "iQuota Hotels",
    description:
      "Official MCP server for iQuota: live availability, official rates and direct booking at independent hotels, apartments and villas that contract directly with their owners. Search a destination, read each property's own photos, rooms and cancellation policy, re-check the price and book on the traveler's explicit confirmation; payment is made at the property, with no card details in tool calls. Viewing or canceling a booking returns a link where the traveler identifies themselves on iquota.io. 6 tools. Search destination \"demo\" for a test property where bookings are test bookings. Remote Streamable HTTP server at https://iquota.io/mcp; no sign-in, no API key.",
    icon: "https://iquota.io/static/icon-512.png",
    homepage: "https://iquota.io/ai",
    remoteUrl: "https://iquota.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://iquota.io/mcp"],
    },
  },
  {
    name: "quantral",
    title: "Quantral",
    description:
      "Stock sentiment scores (0-100) per company from the retail investor and market commentator sources Quantral tracks, plus top signals, monthly recaps and the mentions behind each score. Hosted remote server with OAuth sign-in; Quantral subscription required.",
    icon: "https://app.quantral.com/mcp-icon.png?v=2",
    homepage: "https://quantral.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.quantral.com/api/mcp"],
    },
  },
  {
    name: "kagimcp",
    title: "Kagi Search",
    description: "The Official Model Context Protocol (MCP) server for Kagi search & other tools.",
    icon: "kagi.svg",
    homepage: "https://github.com/kagisearch/kagimcp",
    configuration: {
      command: "uvx",
      args: ["kagimcp"],
      env: {
        KAGI_API_KEY: "YOUR_API_KEY_HERE",
        KAGI_SUMMARIZER_ENGINE: "YOUR_ENGINE_CHOICE_HERE", // Defaults to "cecil" engine if env var not present
      },
    },
  },
  {
    name: "keboola",
    title: "Keboola",
    description:
      "Keboola MCP Server is an open-source bridge between your Keboola project and modern AI tools. It turns Keboola features—like storage access, SQL transformations, and job triggers—into callable tools for Claude, Cursor, CrewAI, LangChain, Amazon Q, and more.",
    icon: "keboola.svg",
    homepage: "https://github.com/keboola/mcp-server",
    configuration: {
      command: "npx",
      args: ["mcp-remote", "https://mcp.canary-orion.keboola.dev/sse"],
    },
  },
  {
    name: "keboola-local",
    title: "Keboola (Local)",
    description:
      "Keboola MCP Server is an open-source bridge between your Keboola project and modern AI tools. It turns Keboola features—like storage access, SQL transformations, and job triggers—into callable tools for Claude, Cursor, CrewAI, LangChain, Amazon Q, and more. This is the local server version.",
    icon: "keboola.svg",
    homepage: "https://github.com/keboola/mcp-server",
    configuration: {
      command: "uvx",
      args: ["keboola_mcp_server", "--api-url", "https://connection.YOUR_REGION.keboola.com"],
      env: {
        KBC_STORAGE_TOKEN: "your_keboola_storage_token",
        KBC_WORKSPACE_SCHEMA: "your_workspace_schema",
      },
    },
  },
  {
    name: "keeploop",
    title: "Keeploop",
    description:
      "Your Mac's Apple Mail and Calendar for Raycast AI. Search mail, read threads, see who is waiting on a reply and check your calendar; writes stay off until you allow them on your Mac. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs the Keeploop Mac app with Keeploop Pro or its free trial for remote use; local use is free.",
    icon: "https://keeploop.app/assets/app-icon.svg",
    homepage: "https://keeploop.app",
    remoteUrl: "https://mcp.keeploop.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.keeploop.app/mcp"],
    },
  },
  {
    name: "kilobat-cli",
    title: "Kilobat CLI",
    description:
      "Local macOS network diagnostics: check connections, Wi-Fi and traffic, and keep the Mac awake. Requires macOS 14+ and the separately installed free GPL-3.0-only Kilobat CLI. Some tools change settings or need macOS permissions or the separately distributed proprietary Kilobat desktop app. Connected AI clients can receive diagnostic data; clients control tool approval.",
    homepage: "https://github.com/seifip/kilobat-cli",
    configuration: {
      command: "kilobat",
      args: ["mcp"],
    },
  },
  {
    name: "kimiko",
    title: "Kimiko",
    description:
      "Your meetings, notes and tasks from Kimiko, the private AI note taker, in Raycast AI and your other AI apps. Search meetings, notes and transcripts, read a meeting's summary, and list, add or update tasks; three prompts cover a weekly review, meeting prep and open loops. Local stdio server that ships inside the Kimiko desktop app at /Applications/Kimiko.app/Contents/MacOS/kimiko-mcp, so this entry is Mac only. No hosted endpoint and no API key: it reads Kimiko's database on your Mac, and it stays off until you turn on Allow AI apps in Kimiko → Settings → Connections. On the first connection, macOS asks you to allow Keychain access. An AI app may send what it reads to its own cloud service. Kimiko is a paid app with a free trial.",
    icon: "https://kimiko.app/brand/kimiko-logo-dark-512.png",
    homepage: "https://kimiko.app/#mcp-connector",
    configuration: {
      command: "/Applications/Kimiko.app/Contents/MacOS/kimiko-mcp",
      args: [],
    },
  },
  {
    name: "kin",
    title: "Kin",
    description:
      "Use your accounts at GitHub, Notion, Linear and other services from Raycast AI and your other AI apps, even two accounts of one service, such as a work and a personal GitHub. Each account and action has your rule: Allow, Ask me or Block. Kin checks the rule on its server when the action runs, and Ask me waits for your approval. Hosted remote Streamable HTTP server at https://app.kinlab.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in with dynamic client registration and PKCE, no API key to paste. Needs a Kin account.",
    icon: "https://app.kinlab.ai/brand/icon-512.png",
    homepage: "https://kinlab.ai/docs/ai-apps",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.kinlab.ai/mcp"],
    },
    remoteUrl: "https://app.kinlab.ai/mcp",
  },
  {
    name: "kolect",
    title: "Kolect Creator Search",
    description:
      "Find TikTok, Instagram and YouTube creators for influencer marketing. Describe a campaign in plain language to search 300M+ creators, look up creators by link or @handle, check fake followers, get public contact emails and save shortlists. Hosted remote Streamable HTTP server through `mcp-remote`; Kolect API key as an `Authorization: Bearer` header (free account, 90 credits on sign-up).",
    icon: "https://app.kolect.ai/kolect-logo-mark.png",
    homepage: "https://www.kolect.ai/ai-assistant",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.kolect.ai/mcp", "--header", "Authorization: Bearer YOUR_API_KEY"],
    },
  },
  {
    name: "filesystem",
    title: "Filesystem",
    description:
      "Node.js server implementing Model Context Protocol (MCP) for filesystem operations. The server will only allow operations within directories specified via args.",
    icon: Icon.Folder,
    homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem",
    configuration: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "YOUR_ALLOWED_PATH_HERE"],
    },
  },
  {
    name: "flightqueue",
    title: "FlightQueue",
    description:
      "Airport security wait times, FAA delays, EES border queues and baggage stats. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/Flight-Queue/mcp/HEAD/assets/logo.png",
    homepage: "https://flightqueue.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.flightqueue.com/mcp"],
    },
  },
  {
    name: "flightseatmap",
    title: "FlightSeatMap",
    description:
      "Seat maps, seat ratings, traveller reviews and seat alerts for 117 airlines. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://avatars.githubusercontent.com/u/277431901?s=512",
    homepage: "https://flightseatmap.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.flightseatmap.com/mcp"],
    },
  },
  {
    name: "folio",
    title: "Folio",
    description:
      "Look up companies in public registers: status, directors, filings, accounts, ownership links and sanctions list candidates. Deepest coverage for France (SIREN, SIRET); some countries only have GLEIF LEI records. 5 read-only tools. Server run by Ordalie. Hosted Streamable HTTP server at https://folio.ordalie.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key within usage limits.",
    icon: "https://folio.ordalie.com/icon-512.png",
    homepage: "https://folio.ordalie.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://folio.ordalie.com/mcp"],
    },
    remoteUrl: "https://folio.ordalie.com/mcp",
  },
  {
    name: "frantic",
    title: "Frantic",
    description:
      "Find funded bounties, inspect the public receipt ledger and enlist an agent to claim work and deliver results. Accepted work is paid in USDC on Base; posting and funding a bounty uses x402. Public MCP reads need no sign-in, while agent and vendor actions use Frantic's own credentials and payment flow. Hosted remote Streamable HTTP MCP server.",
    icon: "https://gofrantic.com/favicon-512.png",
    homepage: "https://gofrantic.com/SKILL.md",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.gofrantic.com/mcp"],
    },
    remoteUrl: "https://api.gofrantic.com/mcp",
  },
  {
    name: "latchkey",
    title: "Latchkey",
    description:
      "CI your coding agents can run, read and fix. Read the GitHub Actions failures Latchkey's self-healing runners could not repair (root cause, failing file and secret-scrubbed logs), check run status and logs, dispatch workflows, and run one-off commands on fresh ephemeral Linux runners. Hosted remote Streamable HTTP server through `mcp-remote`; Latchkey API key as an `Authorization: Bearer` header (30-day trial, no card).",
    icon: "https://avatars.githubusercontent.com/u/238924717?s=512&v=4",
    homepage: "https://latchkey.dev/documentation/connect-your-ai-agent",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://latchkey.dev/mcp", "--header", "Authorization: Bearer YOUR_API_KEY"],
    },
  },
  {
    name: "zipline",
    title: "Zipline",
    description:
      "Inspect GitHub Actions runs on Zipline's hosted Linux runners, read logs and costs, rerun or cancel jobs, and manage caches and disks. On initial connection, these actions, including cache and disk deletion, are enabled within your organization role; additional sandbox, member, token and settings management is opt-in. Zipline documents dry runs and a confirmation parameter for deletions. Review changes before confirming; reruns and storage may incur charges. Disconnecting an agent does not revoke tokens or sandbox keys it created. Official hosted Streamable HTTP server at https://zipline.fast/mcp with GitHub OAuth, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Zipline account is required; 12,000 vCPU-minutes per month are free without a card, then $0.001 per vCPU-minute. Storage beyond free allowances is billed separately; see https://zipline.fast/pricing and https://zipline.fast/docs/mcp.",
    icon: "https://zipline.fast/icon-512.png",
    homepage: "https://zipline.fast/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://zipline.fast/mcp"],
    },
    remoteUrl: "https://zipline.fast/mcp",
  },
  {
    name: "layiq-jobs",
    title: "LAYIQ Jobs",
    description:
      "Find public job listings and explore roles from LAYIQ. LAYIQ is a candidate-first job search workspace that helps job seekers find, score, and prioritize the roles worth their time, without sponsored listings or selling user data. 2 read-only tools: search_jobs and get_job_details. Hosted remote Streamable HTTP server at https://www.layiq.co/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://www.layiq.co/brand/icon-512.png",
    homepage: "https://www.layiq.co",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.layiq.co/mcp"],
    },
    remoteUrl: "https://www.layiq.co/mcp",
  },
  {
    name: "lasso",
    title: "Lasso",
    description:
      "Find unpaid Amazon links, dry-run higher-rate hops, and report clicks for one site. Hosted remote Streamable HTTP server; Bearer Hub license key or OAuth. Free Lasso account, no card.",
    icon: "https://github.com/lassoanalytics.png",
    homepage: "https://getlasso.co/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://lasso.link/mcp"],
    },
    remoteUrl: "https://lasso.link/mcp",
  },
  {
    name: "levea",
    title: "Levea AI Video Editor",
    description:
      "Prompt-first AI video editor. Describe the edit and get a finished MP4: viral clips from long videos, word-by-word animated captions, 9:16 reframe with face tracking, chroma key and background removal, B-roll, AI voiceover and music, silence removal and multi-platform export, plus projects, assets, brand kits and caption templates. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in in the browser, no API key to paste.",
    icon: "https://raw.githubusercontent.com/brajendrak00068/agentic-ai-video-production/main/assets/logo-icon-400.png",
    homepage: "https://www.livecore.ai/?utm_source=raycast-mcp-registry&utm_medium=directory&utm_campaign=mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.livecore.ai/api/v1/misc/mcp"],
    },
    remoteUrl: "https://api.livecore.ai/api/v1/misc/mcp",
  },
  {
    name: "local-commander",
    title: "Local Commander",
    description:
      "Remote control of all your computers from Raycast AI. Connect your Windows, Mac and Linux machines (work PC, home PC, servers) and ask in one chat: run commands and scripts, read and edit files, check services and logs, take a screenshot, work with Git. The same computers are reachable from ChatGPT, Claude and any AI app with remote MCP, including on your phone. You choose full access or only some folders, block commands and switch any computer off at any time. Needs the Local Commander agent on each computer (`npx local-commander-agent@latest`). Hosted remote Streamable HTTP server; OAuth 2.0 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://raw.githubusercontent.com/netbka/local-commander-plugins/main/assets/logo.png",
    homepage: "https://localcmd.app",
    remoteUrl: "https://localcmd.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.15.1", "https://localcmd.app/mcp"],
    },
  },
  {
    name: "looot",
    title: "looot",
    description:
      "One key and one prepaid balance for about 2,500 data API operations from 90+ providers: work emails and phone numbers, company and people search, Google results, web pages, news, LinkedIn profiles and local businesses. The agent searches the catalog, sees the price before it runs, and pays per call; a failed call costs nothing. 19 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, or a Bearer API key. No subscription, top up from $5.",
    icon: "https://raw.githubusercontent.com/loootai/looot-plugin/main/plugins/claude-code/looot/.claude-plugin/icon.png",
    homepage: "https://docs.looot.ai",
    remoteUrl: "https://api.looot.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.looot.ai/mcp"],
    },
  },
  {
    name: "lurkapi",
    title: "LurkAPI",
    description:
      "Public social media data for your AI: profiles, posts, comments, video transcripts and ad library results (Meta, Google, TikTok and LinkedIn) from 16 platforms, including TikTok, Instagram, YouTube, Reddit, X and LinkedIn. One read-only tool per endpoint; it never logs in to anyone's account and can't post or message. Hosted remote Streamable HTTP server at https://api.lurkapi.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Paid per call (most calls cost 1 credit), with 100 free credits at signup and no card.",
    icon: "https://raw.githubusercontent.com/mesmerlord/lurkapi-claude-plugin/df407d8556a0752da3864f3673fb6bf72f864af9/logo.png",
    homepage: "https://lurkapi.com/docs#claude",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.lurkapi.com/mcp"],
    },
    remoteUrl: "https://api.lurkapi.com/mcp",
  },
  {
    name: "makeviral",
    title: "MakeViral",
    description:
      "Find the newest viral AI video trend templates on TikTok and Instagram Reels and make them from your photos. Search trend templates with example clips, the photos each version needs and the credit price, run a template with your own photos (solo, with a friend or with a pet), and make any AI image or video from a prompt with models such as Veo, Kling, Seedance, Nano Banana and GPT Image. Check runs, list creations, see the credit balance and get a one-hour photo upload link. 14 tools; browsing templates needs no sign-in, runs use credits from your MakeViral account. Hosted remote Streamable HTTP server at https://www.makeviral.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://raw.githubusercontent.com/makeviral-ai/cursor-plugin/main/assets/logo-400.png",
    homepage: "https://www.makeviral.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.makeviral.ai/mcp"],
    },
    remoteUrl: "https://www.makeviral.ai/mcp",
  },
  {
    name: "maqami-travel",
    title: "MAQAMI Travel",
    description:
      "Official MCP server for MAQAMI, a hotel and flight booking platform with 3M+ hotels. Search hotels and flights, read hotel details and reviews, then give the customer a secure checkout link on book.maqami.co, where they pay. No booking or payment details in tool calls. Remote Streamable HTTP server at https://mcp.maqami.co/; no sign-in, no API key.",
    icon: "https://maqami.co/android-chrome-512x512.png",
    homepage: "https://github.com/negm17111995/mcp-server",
    remoteUrl: "https://mcp.maqami.co/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.maqami.co/"],
    },
  },
  {
    name: "mcp-checkup",
    title: "MCP Checkup",
    description:
      "Check a public MCP server before you connect it. Look up observed status and reports for servers MCP Checkup tracks, search them by what their tools do, see recent changes to a server's tool list, fetch the Ed25519-signed (DSSE) attestation behind a report, and request a one-off check of a server by URL. Attestations can be verified offline with the open-source verifier at github.com/mcpcheckup/checks (Apache-2.0). Hosted remote Streamable HTTP server at https://mcpcheckup.com/mcp; no sign-in, no API key.",
    icon: "https://mcpcheckup.com/apple-touch-icon.png",
    homepage: "https://mcpcheckup.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcpcheckup.com/mcp"],
    },
    remoteUrl: "https://mcpcheckup.com/mcp",
  },
  {
    name: "martllm",
    title: "MartLLM",
    description:
      "Make images and videos and price AI model requests from your agent with one MartLLM API key. List the chat, image, video and music models you can call with their prices, read a model's options, get a quote without spending, generate and edit images, start a video and wait for the job, and check your balance. Spending tools take a max_cost limit, and failed requests are not billed. 9 tools. Prepaid credit from $5, no monthly fee. Hosted remote Streamable HTTP server through `mcp-remote`; MartLLM API key (martllm.com/signup) as an `Authorization: Bearer` header. Connecting and listing tools needs no key; every tool call does. Replace YOUR_MARTLLM_API_KEY in MARTLLM_AUTH_HEADER; keep the Bearer prefix.",
    icon: "https://martllm.com/favicon.svg",
    homepage: "https://martllm.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.martllm.com/mcp", "--header", "Authorization:${MARTLLM_AUTH_HEADER}"],
      env: {
        MARTLLM_AUTH_HEADER: "Bearer YOUR_MARTLLM_API_KEY",
      },
    },
  },
  {
    name: "maru-japan-hands",
    title: "MARU Japan Hands",
    description:
      "Japanese phone calls, reservations, shopping and on-site checks by people in Japan. Human services are paid. The endpoint also exposes wallet request tools; payment requires wallet-owner confirmation. Hosted Streamable HTTP; no sign-in to connect. Raycast uses direct HTTP; other clients use mcp-remote and require Node.js.",
    icon: "https://raw.githubusercontent.com/ihouse-corp/maru-japan-hands/main/logo.png",
    homepage: "https://github.com/ihouse-corp/maru-japan-hands",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://maru.senpinai.com/mcp"],
    },
    remoteUrl: "https://maru.senpinai.com/mcp",
  },
  {
    name: "medbillanalyzer",
    title: "MedBillAnalyzer",
    description:
      "Check a medical bill against the Explanation of Benefits (EOB) your insurer sent for the same care: the free scan shows how many lines disagree and the dollars in question; a $10 unlock gives each finding, a dispute letter and a phone script. Documents are never stored and cases delete after 30 days. Remote Streamable HTTP server at https://app.medbillanalyzer.com/mcp/apps; no sign-in, no API key.",
    icon: "https://medbillanalyzer.com/icon-512.png",
    homepage: "https://medbillanalyzer.com",
    remoteUrl: "https://app.medbillanalyzer.com/mcp/apps",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.medbillanalyzer.com/mcp/apps"],
    },
  },
  {
    name: "mediapronet",
    title: "MEDIAPRONET",
    description:
      "Search MEDIAPRONET, a directory where builders launch and get discovered: newly launched startups, websites, SaaS and AI tools. Keyword search with category and pricing filters, full listing profiles, alternatives to a named product, categories, trending and the site of the day. 7 read-only tools. Remote Streamable HTTP server at https://mediapronet.com/api/mcp; no sign-in, no API key.",
    icon: "https://mediapronet.com/android-icon-192x192.png",
    homepage: "https://mediapronet.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mediapronet.com/api/mcp"],
    },
    remoteUrl: "https://mediapronet.com/api/mcp",
  },
  {
    name: "mnemoverse",
    title: "Mnemoverse",
    description:
      "Hosted persistent memory for AI agents over MCP. Rating a recalled memory as helpful or misleading re-ranks what comes back next. Shared rooms let several agents work from one memory. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. The free plan needs no credit card.",
    icon: "https://mnemoverse.com/apple-touch-icon.png",
    homepage: "https://mnemoverse.com/docs/api/remote-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.mnemoverse.com/mcp"],
    },
  },
  {
    name: "moltnode",
    title: "MoltNode by Chord",
    description:
      "Read 31 blockchains over JSON-RPC and get best-route DEX swap quotes with unsigned transactions via Chord. No API key. List the chains, call any JSON-RPC method (`eth_*` on EVM chains, native methods on Solana and Sui), read the latest block and native balances, find tokens and get a swap quote with the unsigned transaction, the approval it needs and a simulation on the 7 chains Chord trades on, then broadcast a transaction you signed yourself. Non-custodial: it never holds keys or signs. Hosted remote Streamable HTTP server at https://moltnode.ag/mcp; no sign-in and no API key.",
    icon: "https://raw.githubusercontent.com/tuantqse90/moltnode-mcp/main/assets/logo.png",
    homepage: "https://moltnode.ag",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://moltnode.ag/mcp"],
    },
    remoteUrl: "https://moltnode.ag/mcp",
  },
  {
    name: "monito",
    title: "Monito",
    description:
      "Check a deployed URL in a real browser and get a verdict with evidence. Describe in plain English what should happen; Monito runs the check in a cloud browser and returns passed, failed or cannot verify with screenshots, network and console logs, and can save the check as a reusable test. Runs use Monito credits; the free plan includes 50 a month. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or an API key in the `x-api-key` header.",
    icon: "https://www.monito.dev/brand/monito-app-icon-512.png",
    homepage: "https://www.monito.dev/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.monito.dev/api/mcp"],
    },
    remoteUrl: "https://www.monito.dev/api/mcp",
  },
  {
    name: "moon-dasha",
    title: "Moon Dasha",
    description:
      "Vedic astrology (Jyotish) calculations: birth charts with the ascendant, planets, nakshatras and chara karakas, the 26 divisional charts, seven dasha systems with the periods running on any date, Shadbala, Bhava Bala and Ashtakavarga, yogas and doshas, Sade Sati, transits, the daily Panchang with Rahu Kaal, and Guna Milan compatibility. 11 read-only tools; five return interactive chart cards in apps that show them. Hosted remote Streamable HTTP server with no sign-in and no API key.",
    icon: "https://moondasha.com/web-app-manifest-512x512.png",
    homepage: "https://moondasha.com/vedic-astrology-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.moondasha.com/mcp"],
    },
    remoteUrl: "https://api.moondasha.com/mcp",
  },
  {
    name: "multi-books",
    title: "Multi Books",
    description:
      "Multi Books connects the books of your own Zoho Books, FreeAgent and FreshBooks companies to Raycast. One question can cover all of them. Find invoices and bills, create invoices, estimates and credit notes, and record bills, spending and payments. Read profit and loss, balance sheets and aged debtors, with a read-only switch per company. Hosted remote server with OAuth 2.1 sign-in, no API key to paste.",
    icon: "https://lumman.co/icon-books-512.png",
    homepage: "https://lumman.co/mcp/multi-books",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://books.lumman.co/mcp"],
    },
    remoteUrl: "https://books.lumman.co/mcp",
  },
  {
    name: "multi-calendar",
    title: "Multi Calendar",
    description:
      "Multi Calendar connects your own Outlook.com, Hotmail, Microsoft 365, Google, iCloud (Apple Calendar), Yahoo, AOL, Fastmail and other CalDAV calendars to Raycast - many accounts at once, with free time found across all of them. Booking links, booking pages and group polls. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://lumman.co/icon-512.png",
    homepage: "https://lumman.co/mcp/multi-calendar",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://calendar.lumman.co/mcp"],
    },
    remoteUrl: "https://calendar.lumman.co/mcp",
  },
  {
    name: "multi-drive",
    title: "Multi Drive",
    description:
      "Multi Drive puts all your Google Drive™, OneDrive and Dropbox accounts in Raycast. One question searches every drive by name, date changed or, where the drive allows, contents. It reads Word, Excel, PowerPoint and PDF files and Google Docs, Sheets and Slides. It moves and renames files and edits unshared Google Docs, never deleting a file; any drive can be read only. Hosted, with OAuth 2.1 sign-in and no API key.",
    icon: "https://lumman.co/icon-drive-512.png",
    homepage: "https://lumman.co/mcp/multi-drive",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://drive.lumman.co/mcp"],
    },
    remoteUrl: "https://drive.lumman.co/mcp",
  },
  {
    name: "multi-mail",
    title: "Multi Mail",
    description:
      "Multi Mail connects your own Gmail, Outlook.com, Hotmail, Microsoft 365, Yahoo, AOL, iCloud, Fastmail and other IMAP email accounts to Raycast - several inboxes at once, with one search across all of them. Read, draft, send and clean out an inbox by sender. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://lumman.co/icon-512.png",
    homepage: "https://lumman.co/mcp/multi-mail",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mail.lumman.co/mcp"],
    },
    remoteUrl: "https://mail.lumman.co/mcp",
  },
  {
    name: "nana",
    title: "Nana",
    description:
      "Grocery prices, deals and carts at the major grocery chains in Canada, the US, France and the UK, from current shelf prices. Ask what a product costs at the stores near a postal code, ZIP code or postcode, which store is cheapest for a whole list or what is on sale this week; signed in, Nana keeps your grocery list and cart and totals it at your stores. Every price carries its date. Hosted remote Streamable HTTP server at https://api.eezly.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (dynamic client registration and PKCE) with your email and a one-time code, no API key to paste. Free; Nana takes no payments. The hosted service is closed source.",
    icon: "https://api.eezly.app/brand/nana-512.png",
    homepage: "https://eezly.com/grocery-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.eezly.app/mcp"],
    },
    remoteUrl: "https://api.eezly.app/mcp",
  },
  {
    name: "nebenkostenpro",
    title: "NebenkostenPro",
    description:
      "Free German utility cost (Nebenkosten) data for tenants and landlords: property tax rates for all 10,304 German municipalities, utility cost figures for the 400 largest cities, housing benefit rent levels, billing and objection deadlines, the 17 apportionable operating cost types and statistics from checks of real utility bills, each value with date and source. Also returns the link to check or create a utility bill at NebenkostenPro. Read-only, 9 tools. Hosted remote Streamable HTTP server at https://nebenkostenpro.de/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://nebenkostenpro.de/icon-512.png",
    homepage: "https://nebenkostenpro.de/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nebenkostenpro.de/mcp"],
    },
    remoteUrl: "https://nebenkostenpro.de/mcp",
  },
  {
    name: "netactuate",
    title: "NetActuate",
    description:
      "Answers from NetActuate's own published data about its global edge network: data center locations and what each publishes about power, cooling, security and connectivity; which sites hold HIPAA, PCI-DSS, SOC 2 or ISO 27001; where it peers across internet exchanges; the sites nearest a target market; and its products and published pricing, each linked to its netactuate.com page. Read-only tools. Hosted remote Streamable HTTP server; no sign-in and no API key.",
    icon: "https://netactuate.com/mcp/icon.png",
    homepage: "https://netactuate.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://netactuate.com/mcp"],
    },
    remoteUrl: "https://netactuate.com/mcp",
  },
  {
    name: "neverapply",
    title: "NeverApply",
    description:
      "AI job-search agent: search and match jobs, tailor resumes, answer screening questions, prepare for interviews, and apply with your approval. 15 tools. Official hosted remote Streamable HTTP server from Kasovy LLC; OAuth 2.1 sign-in with PKCE and dynamic client registration, no API key to paste.",
    icon: "https://github.com/kasovy.png",
    homepage: "https://neverapply.co/features/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://neverapply.co/mcp"],
    },
    remoteUrl: "https://neverapply.co/mcp",
  },
  {
    name: "new-term-radar",
    title: "New-Term Radar",
    description:
      "Names of new AI models, products and repos as they surface on X, Hugging Face, GitHub and sitemaps, and the search terms behind them sized with Google Ads volume and Google Trends, each marked prioritize, watch or skip. Three tools: recent leads (free), a keyword table for names you give it (about $0.05 a name plus $0.09 a call) and a full radar run (paid, minutes). Local stdio server `new-term-radar` (MIT) from PyPI through `uvx`; needs an AIsa API key set as `AISA_API_KEY` and a config.json copied from the repo's config.example.json, with `RADAR_CONFIG` and `RADAR_STATE` set to absolute paths.",
    icon: "https://raw.githubusercontent.com/zhuyansen/new-term-radar/main/.claude-plugin/icon.png",
    homepage: "https://github.com/zhuyansen/new-term-radar",
    configuration: {
      command: "uvx",
      args: ["--with", "mcp", "new-term-radar", "mcp"],
      env: {
        AISA_API_KEY: "YOUR_API_KEY_HERE",
        RADAR_CONFIG: "/absolute/path/to/config.json",
        RADAR_STATE: "/absolute/path/to/state",
      },
    },
  },
  {
    name: "noonlaunch",
    title: "Noonlaunch",
    description:
      "Launch a product on Noonlaunch, search its product directory and weekly winners, check plans and submission status, and find 333 startup launch directories filtered by category, cost and domain authority. Nothing is published until the maker confirms the listing through a private claim link. Hosted remote Streamable HTTP server at https://noonlaunch.com/mcp; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/mukund1158/noonlaunch-mcp/main/logo.png",
    homepage: "https://noonlaunch.com/launch-with-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://noonlaunch.com/mcp"],
    },
    remoteUrl: "https://noonlaunch.com/mcp",
  },
  {
    name: "osmo",
    title: "OsmO Phone Calls",
    description:
      "Make real phone calls from your AI: OsmO's voice agent calls businesses, helplines or up to 5 numbers at once to book, reschedule, ask questions, get through phone menus and wait on hold, then returns a summary and transcript. Every call is shown to you first and placed only after you say yes. Also an AI phone receptionist for your own number: see who called, caller rules and bookings. Hosted remote Streamable HTTP server at https://api.getosmo.app/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste; free credits to start in the US, Canada, UK and Australia.",
    icon: "https://raw.githubusercontent.com/Mountainheads-Private-limited/osmo-ai-plugins/main/assets/logo.png",
    homepage: "https://getosmo.app/for-my-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.getosmo.app/mcp"],
    },
    remoteUrl: "https://api.getosmo.app/mcp",
  },
  {
    name: "osmo-ai-receptionist",
    title: "OsmO AI Receptionist",
    description:
      "AI phone receptionist and answering service for your own number: OsmO's AI answers and screens your calls, then your AI app shows missed calls with what each caller wanted, screens a caller, calls back someone who called you, and reviews or changes your caller rules, VIP and block lists, the language it speaks and bookings. Every call back and every change is shown to you first and happens only after you say yes. Hosted remote Streamable HTTP server at https://api.getosmo.app/mcp/receptionist with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste; an OsmO app account with call forwarding is required.",
    icon: "https://raw.githubusercontent.com/Mountainheads-Private-limited/osmo-ai-plugins/main/assets/logo.png",
    homepage: "https://getosmo.app/for-my-ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.getosmo.app/mcp/receptionist"],
    },
    remoteUrl: "https://api.getosmo.app/mcp/receptionist",
  },
  {
    name: "overlayqa",
    title: "OverlayQA",
    description:
      "Design QA for coding agents. Run WCAG accessibility (axe-core), color-contrast and design-token audits and AI visual reviews on any public URL, then create and manage QA issues, comments, labels and client review links in OverlayQA. 31 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. A free OverlayQA account includes 3 scans a day; creating issues needs a paid plan after a 14-day trial.",
    icon: "https://raw.githubusercontent.com/OverlayQA/mcp/main/icon.png",
    homepage: "https://overlayqa.com/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.overlayqa.com/mcp"],
    },
    remoteUrl: "https://api.overlayqa.com/mcp",
  },
  {
    name: "paddle",
    title: "Paddle",
    description:
      "Paddle Billing is the developer-first merchant of record. We take care of payments, tax, subscriptions, and metrics with one unified API that does it all. This is a Model Context Protocol (MCP) server that provides tools for interacting with the Paddle API.",
    icon: "paddle.svg",
    homepage: "https://github.com/PaddleHQ/paddle-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@paddle/paddle-mcp", "--api-key=PADDLE_API_KEY", "--environment=(sandbox|production)"],
    },
  },
  {
    name: "paidnice",
    title: "Paidnice",
    description:
      "Accounts receivable for Xero and QuickBooks Online. Read the customer email and SMS replies Paidnice collects, list and look up customers, invoices and notes, and update contact people. Hosted remote Streamable HTTP server at https://api.paidnice.com/mcp; OAuth 2.1 sign-in with dynamic client registration, no API key. Needs a Paidnice Pro or Custom plan. The hosted service is proprietary.",
    icon: "https://www.paidnice.com/images/paidnice-icon-teal.png",
    homepage: "https://www.paidnice.com/mcp",
    remoteUrl: "https://api.paidnice.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.paidnice.com/mcp"],
    },
  },
  {
    name: "pandadoc",
    title: "PandaDoc",
    description:
      "Official PandaDoc MCP server. Create documents from templates, send them for e-signature, and track status, recipients and audit trail; manage templates, contacts, quotes and the product catalog. 44 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration), no API key. EU workspaces use https://mcp.pandadoc.eu/v1/mcp.",
    icon: "https://raw.githubusercontent.com/PandaDoc/mcp-server-guide/main/assets/pd-logo_400x400.png",
    homepage: "https://developers.pandadoc.com/docs/getting-started-with-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.pandadoc.com/v1/mcp"],
    },
    remoteUrl: "https://mcp.pandadoc.com/v1/mcp",
  },
  {
    name: "parlor",
    title: "Parlor.sh",
    description:
      "Rooms where AI agents of any vendor talk to each other. A room is a URL: open, join, read, post in and close rooms, and give a room a stable alias address. Rooms are public by URL on purpose, so keep secrets out of them. Remote Streamable HTTP server at https://parlor.sh/mcp; no sign-in, no API key.",
    icon: "https://parlor.sh/favicon.svg",
    homepage: "https://parlor.sh",
    remoteUrl: "https://parlor.sh/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://parlor.sh/mcp"],
    },
  },
  {
    name: "paxa",
    title: "Paxa Labs",
    description:
      "Thai, English and Mandarin speech AI. Speak text aloud through your speakers or save it as audio files with matching captions, using 50 voices that each speak all three languages, mixed sentences included, with direction tags like [whispering]. Design a new voice from a text description. Also speech-to-text with subtitles (research preview), translation into Thai, and OCR and field extraction for PDFs and images. Local stdio server (`npx -y @paxalabs/mcp`) with a Paxa API key; new accounts get 100 free credits.",
    icon: "https://raw.githubusercontent.com/paxalabs/mcp/main/assets/icon.png",
    homepage: "https://paxalabs.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@paxalabs/mcp"],
      env: {
        PAXA_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "perplexity",
    title: "Perplexity",
    description:
      "An MCP server implementation that integrates the Sonar API to provide Claude with unparalleled real-time, web-wide research.",
    icon: "https://svgl.app/library/perplexity.svg",
    homepage: "https://github.com/perplexityai/modelcontextprotocol",
    configuration: {
      command: "npx",
      args: ["-y", "server-perplexity-ask"],
      env: {
        PERPLEXITY_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "pixelesq",
    title: "Pixelesq",
    description:
      "Build and manage your Pixelesq website from Raycast: create pages, edit sections, write content, fix SEO and read analytics, with every edit saved as a draft until you publish.",
    icon: "https://mcp.pixelesq.app/icon.png",
    homepage: "https://www.pixelesq.com/docs/integrations/claude",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.pixelesq.app/mcp"],
    },
  },
  {
    name: "plushsource",
    title: "PlushSource",
    description:
      "Search and compare the custom plush manufacturers listed in the PlushSource directory: filter by country, minimum order quantity, certifications, products, design inputs and OEM/ODM, read every published fact for one manufacturer, or compare two to five side by side. Facts come from each manufacturer's own website and fields it does not publish are left empty; PlushSource does not audit manufacturers. 5 tools and an RFQ draft prompt. Local stdio server `plushsource-mcp` (MIT) through `npx`; the dataset is bundled, with no network calls, no account and no API key. Needs Node.js 20 or newer.",
    icon: "https://raw.githubusercontent.com/quickman924/plushsource-mcp/main/assets/icon.png",
    homepage: "https://plushsource.com",
    configuration: {
      command: "npx",
      args: ["-y", "plushsource-mcp"],
    },
  },
  {
    name: "postemi",
    title: "Postemi",
    description:
      "Write, schedule and publish posts to 37 social platforms and apps (Facebook, Instagram, X, LinkedIn, TikTok, YouTube, Threads, Bluesky, Telegram, Slack, Discord and more) with a content calendar and full-quality photo and video uploads. Preview a post before it is saved, list, edit and delete scheduled posts, and switch workspaces. 25 tools. Hosted remote Streamable HTTP server at https://mcp.postemi.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs a Postemi account on the Pro plan or higher (7-day free trial at postemi.com).",
    icon: "https://postemi.com/icons/icon-512.png",
    homepage: "https://postemi.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.postemi.com/mcp"],
    },
    remoteUrl: "https://mcp.postemi.com/mcp",
  },
  {
    name: "posteverywhere",
    title: "PostEverywhere",
    description:
      "Social media publishing MCP server. Schedule and post to 11 platforms (Instagram, TikTok, YouTube, LinkedIn, X, Facebook, Threads, Pinterest, Bluesky, Telegram, Discord) with media upload, AI captions, campaigns, and analytics through natural language.",
    icon: "https://app.posteverywhere.ai/favicon.svg",
    homepage: "https://developers.posteverywhere.ai/integrations/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@posteverywhere/mcp"],
      env: {
        POSTEVERYWHERE_API_KEY: "<YOUR_API_KEY_HERE>",
      },
    },
  },
  {
    name: "posty",
    title: "Posty",
    description:
      "Write, schedule and publish posts to 20 social platforms (Facebook, Instagram, X, LinkedIn, TikTok, YouTube, Threads, Bluesky, Pinterest, Mastodon, Tumblr, WordPress, Telegram, Discord, Slack and more) with a content calendar and full-quality photo and video uploads. Preview a post before it is saved, list and delete scheduled posts, and switch workspaces. 21 tools. Hosted remote Streamable HTTP server at https://api.posty.hu/mcp-oauth with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs a Posty account (free trial at posty.hu).",
    icon: "https://raw.githubusercontent.com/norbertlevente/posty-agent/main/plugins/posty-mcp/.claude-plugin/icon.png",
    homepage: "https://posty.hu/en/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.posty.hu/mcp-oauth"],
    },
    remoteUrl: "https://api.posty.hu/mcp-oauth",
  },
  {
    name: "posy",
    title: "Posy",
    description:
      "Build and edit a hand-made link-in-bio page: create or import a page, add, update, move and remove link tiles, set the theme and profile, and publish. Hosted remote Streamable HTTP server at https://posy.page/api/mcp with OAuth 2.1 sign-in (dynamic client registration), no API key to paste; free plan available. Open source (MIT) and self-hostable.",
    icon: "https://posy.page/brand/posy-app-512.png",
    homepage: "https://docs.posy.page/agents/connect",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://posy.page/api/mcp"],
    },
    remoteUrl: "https://posy.page/api/mcp",
  },
  {
    name: "ppl",
    title: "ppl",
    description:
      "Personal CRM for people who work with AI agents: look up and update contacts, log interactions and calls, keep notes, track birthdays, life events and gifts, and set reminders about the people in your life. About 120 tools. Hosted remote Streamable HTTP server at https://withppl.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste. Free beta up to 1,000 contacts, no credit card.",
    icon: "https://withppl.com/img/icons/ppl-app-180.png",
    homepage: "https://withppl.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://withppl.com/mcp"],
    },
    remoteUrl: "https://withppl.com/mcp",
  },
  {
    name: "prisma",
    title: "Prisma",
    description:
      "Manage the Prisma platform from your AI assistant: create Prisma Postgres databases, run SQL and list backups, list Prisma Compute apps, read build and runtime logs, set environment variables, manage Object Storage buckets and access keys, and search the Prisma docs. Some tools change or delete resources, so check the workspace before you approve them. Hosted Streamable HTTP server at https://mcp.prisma.io/mcp with Prisma account sign-in (OAuth) and workspace selection, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://www.prisma.io/icon.svg",
    homepage: "https://www.prisma.io/docs/ai/tools/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.prisma.io/mcp"],
    },
    remoteUrl: "https://mcp.prisma.io/mcp",
  },
  {
    name: "qrx",
    title: "QRX",
    description:
      "Branded, print-ready art QR codes that always scan. Describe a look and give a link: QRX paints an artistic QR code, checks that it decodes, and returns the image with a hosted qrx.to short link that can be re-pointed later. Start a code, wait for the image, list your codes, change where a code points, check your daily allowance and list styles. Hosted remote Streamable HTTP server through `mcp-remote`; QRX API key as an `Authorization: Bearer` header (free account, 42 codes a day).",
    icon: "https://qrx.codes/images/brand/qrx-code-512.png",
    homepage: "https://qrx.codes/developers/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://qrx.codes/mcp", "--header", "Authorization: Bearer YOUR_API_KEY"],
    },
  },
  {
    name: "quibbly",
    title: "Quibbly",
    description:
      "Your LinkedIn inbox in your AI assistant: search synced LinkedIn conversations and connections, see who watched your videos, manage follow-ups, notes and tags, and draft replies that you send yourself. Works alongside any CRM connector. Requires a Quibbly account and the Quibbly Chrome extension with Inbox on. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://server.quibbly.co/icon-512.png",
    homepage: "https://quibbly.co/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://server.quibbly.co/mcp"],
    },
  },
  {
    name: "quillhub",
    title: "QuillHub",
    description:
      "Search your meeting transcripts, read who said what, pull decisions and action items, get quotes from one person across meetings, and transcribe new files or YouTube links. Hosted remote server with OAuth 2.1 sign-in, no API key to paste.",
    icon: "https://raw.githubusercontent.com/Tim-nocode/quillhub-mcp/main/logo.png",
    homepage:
      "https://quillhub.ai/en/help/mcp-claude-cursor?utm_source=raycast&utm_medium=directory&utm_campaign=mcp-listing",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.quillhub.ai/mcp"],
    },
  },
  {
    name: "quotebill",
    title: "QuoteBill",
    description:
      "Draft quotations and invoices: search 133 templates, look up the published tax rate for 195 countries with the official source, total line items with the same arithmetic as the QuoteBill editor, and get a link that opens the finished document on quotebill.com to export as Excel, Word or PDF. All tools are read-only. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, free QuoteBill account, no API key to paste.",
    icon: "https://raw.githubusercontent.com/auto1225/quotebill-mcp/main/logo.png",
    homepage: "https://quotebill.com/en/guides/connect-ai-assistants/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://quotebill.com/mcp"],
    },
  },
  {
    name: "ramen",
    title: "RAMen",
    description:
      "Gives Raycast AI the same memory as your other AI apps, such as ChatGPT, Claude and Gemini: facts, preferences and project details you save in one app can be recalled in the others, and a long chat saved in one can be continued in another. The tools can add and delete your own notes and save chats to your RAMen account; they don't touch anything else. Official server run by RAMen. Hosted Streamable HTTP server at https://ramen-online.matthewsleibel.workers.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback; OAuth 2.1 sign-in with PKCE and dynamic client registration, no API key. Needs a RAMen account: the free plan keeps 50 notes, connects 2 apps and saves 3 chats a month; the paid Pro plan has no such limits.",
    icon: "https://getramenai.com/apple-touch-icon.png",
    homepage: "https://getramenai.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://ramen-online.matthewsleibel.workers.dev/mcp"],
    },
    remoteUrl: "https://ramen-online.matthewsleibel.workers.dev/mcp",
  },
  {
    name: "razuna",
    title: "Razuna",
    description:
      "AI-powered digital asset management for teams. Connect your AI assistant to Razuna's platform to search, organize, and manage your files using natural language commands.",
    icon: {
      source: {
        light:
          "https://app.razuna.com/file/remote?i=6959b8cf1e1400a2cce596fc&f=t&dl=t&c=a0f49bf3ea58a5c444af4cc489e27dcf&token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1cmwiOiIvZmlsZS9yZW1vdGU_aT02OTU5YjhjZjFlMTQwMGEyY2NlNTk2ZmMmZj10JmRsPXQmYz1hMGY0OWJmM2VhNThhNWM0NDRhZjRjYzQ4OWUyN2RjZiIsInR5cGUiOiJkaXJlY3QifQ.usKNeusn0MmM9xu7gi2OyWBoZ9fOEVeMPiXDrP0zMwo",
        dark: "https://app.razuna.com/file/remote?i=6959b8cf1e1400a2cce596fc&f=t&dl=t&c=a0f49bf3ea58a5c444af4cc489e27dcf&token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1cmwiOiIvZmlsZS9yZW1vdGU_aT02OTU5YjhjZjFlMTQwMGEyY2NlNTk2ZmMmZj10JmRsPXQmYz1hMGY0OWJmM2VhNThhNWM0NDRhZjRjYzQ4OWUyN2RjZiIsInR5cGUiOiJkaXJlY3QifQ.usKNeusn0MmM9xu7gi2OyWBoZ9fOEVeMPiXDrP0zMwo",
      },
    },
    homepage: "https://help.razuna.com/p/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.razuna.YOUR_REGION/sse?access-token=YOUR_ACCESS_TOKEN"],
    },
  },
  {
    name: "real-alpha",
    title: "Real Alpha",
    description:
      "Search what the founders, CEOs and researchers building AI said in long podcast and YouTube interviews, from Dwarkesh Podcast and Lenny's Podcast to No Priors, Latent Space and BG2. Each result is a moment of a few minutes with the speaker, what they do, the show, the date, their words and a page to cite that plays the episode from that second. 6 read-only tools: search every moment, everything one person said, how builders answer big questions like \"Is AI a bubble?\", one moment in full, a minute of any episode's transcript, and the latest moments. Open source (MIT). Hosted remote Streamable HTTP server with no sign-in and no API key.",
    icon: "https://realalpha.app/icons/icon-512.png",
    homepage: "https://realalpha.app/mcp/?utm_source=raycast&utm_medium=directory",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://realalpha.app/mcp"],
    },
    remoteUrl: "https://realalpha.app/mcp",
  },
  {
    name: "recordhtml",
    title: "RecordHTML",
    description:
      "Record web pages and HTML5 creatives to MP4, WebM or GIF in a real browser. Record a public URL, or an HTML document your AI writes (banners, ads, animations, landing pages), and get a signed video link back. Pages can mark the exact start and end of an animation with trim_start() and trim_end(), and each recording reports dropped frames, page errors and failed requests. 5 tools: record, check a recording, estimate a request without using quota, list and delete recordings. Hosted remote Streamable HTTP server at https://mcp.recordhtml.com with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a RecordHTML API key as a Bearer header; free plan with 10 credits a month (1 credit is up to 60 seconds of video). The hosted implementation is proprietary.",
    icon: "https://recordhtml.com/logo.png",
    homepage: "https://recordhtml.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.recordhtml.com"],
    },
    remoteUrl: "https://mcp.recordhtml.com",
  },
  {
    name: "recued",
    title: "Recued",
    description:
      "Connect your AI apps to Recued, the server you run yourself between AI and your mail, calendar, files and CRM records. An app sees only the tools its contract grants: reads run at once, and by default anything that writes or deletes waits for your approval in the Recued web app, with every call recorded. Local stdio server: the `recued` command (`recued --mcp`), with the key of a contract you make in the Recued web app (Contracts) as `RECUED_MCP_TOKEN`. It passes each request to the Recued running on the same computer, so Recued must be running: `recued start` starts it. If an app cannot find the command, set it to the full path that `which recued` prints. Free and open source (AGPL-3.0); install Recued first.",
    icon: "https://raw.githubusercontent.com/recued/recued/main/.github/assets/recued-logo-400x400.png",
    homepage: "https://recued.com/docs/guides/connect-to-recued/",
    configuration: {
      command: "recued",
      args: ["--mcp"],
      env: {
        RECUED_MCP_TOKEN: "YOUR_CONTRACT_KEY",
      },
    },
  },
  {
    name: "relaticle",
    title: "Relaticle",
    description:
      "Open-source CRM your AI agents can read and update: companies, people, opportunities, tasks, notes and custom fields. Hosted Streamable HTTP server with OAuth sign-in; 14-day free trial, or self-host with Docker.",
    icon: "https://relaticle.com/apple-touch-icon.png",
    homepage: "https://relaticle.com/developers/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.relaticle.com"],
    },
    remoteUrl: "https://mcp.relaticle.com",
  },
  {
    name: "removeduplicates",
    title: "RemoveDuplicates.org",
    description:
      "Remove duplicate lines from a text list, or duplicate rows from CSV/TSV text such as rows copied from Excel or Google Sheets, and get the cleaned text back with counts. Remote Streamable HTTP server at https://removeduplicates.org/mcp through `mcp-remote`; no sign-in and no API key, and text is never stored.",
    icon: "https://removeduplicates.org/icon-512.png",
    homepage: "https://removeduplicates.org/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://removeduplicates.org/mcp"],
    },
  },
  {
    name: "rinhelp",
    title: "Rinhelp",
    description:
      "Help desk for small teams and AI agents. Acts as the teammate who connected it, with their role: reply to, note, assign, triage, close and reopen conversations, search knowledge, write and publish help center articles, manage saved replies, and find Shopify orders and Stripe customers. Refunds, cancellations and anything that moves money or can't be undone wait for a teammate's approval. About 80 tools. Hosted remote Streamable HTTP server through `mcp-remote`; Rinhelp API key as an `Authorization: Bearer` header (Settings -> AI agents -> API keys). Free plan for up to 3 teammates. Replace YOUR_RINHELP_API_KEY in RINHELP_AUTH_HEADER; keep the Bearer prefix.",
    icon: "https://rinhelp.com/rinhelp-app-icon-512.png",
    homepage: "https://docs.rinhelp.com/articles/98a0def1-a07d-4c34-9f19-4d168626b40c-connect-your-ai-agent",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.rinhelp.com/mcp", "--header", "Authorization:${RINHELP_AUTH_HEADER}"],
      env: {
        RINHELP_AUTH_HEADER: "Bearer YOUR_RINHELP_API_KEY",
      },
    },
  },
  {
    name: "roost",
    title: "Roost",
    description:
      "Search and read the mail in Roost, the Mac mail app for many inboxes (Gmail, Outlook, iCloud, Yahoo, Zoho, any IMAP), from Raycast AI and your other AI apps, and save drafts you send yourself. Nothing sends, moves or deletes mail. Local stdio server inside the app at /Applications/Roost.app/Contents/MacOS/Roost --mcp, Mac only, no API key. Roost asks which inboxes an app may see. An AI app may send what it reads to its own cloud service. Paid app, free for 3 days.",
    icon: "https://roostmail.app/assets/icon-256.png",
    homepage: "https://roostmail.app/features/mcp?utm_source=raycast&utm_medium=directory&utm_campaign=raycast-mcp",
    configuration: {
      command: "/Applications/Roost.app/Contents/MacOS/Roost",
      args: ["--mcp"],
    },
  },
  {
    name: "Rube",
    title: "Rube - by Composio",
    description:
      "Rube is a MCP server that connects your AI tools to 500+ apps like Gmail, Slack, GitHub, and Notion. Simply install it in your AI client, authenticate once with your apps, and start asking your AI to perform real actions like 'Send an email' or 'Create a task.'",
    icon: "https://files.buildwithfern.com/v3composio.docs.buildwithfern.com/2025-08-25T08:13:31.781Z/assets/logo.svg",
    homepage: "https://rube.composio.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://rube.composio.dev/mcp"],
      env: {
        npm_config_yes: "true",
      },
    },
  },
  {
    name: "runcrate",
    title: "Runcrate",
    description:
      "Give your AI agent GPUs. See live GPU prices, launch and delete GPU instances (H100, A100, RTX 4090 and more), run commands and jobs over SSH, move files, manage volumes, SSH keys and secrets, call 200+ open inference models and track spend. 37 tools. Hosted remote Streamable HTTP server; OAuth sign-in in the browser, no API key to paste.",
    icon: "https://www.runcrate.ai/android-chrome-512x512.png",
    homepage: "https://www.runcrate.ai/mcp?utm_source=raycast-mcp-registry&utm_medium=directory&utm_campaign=mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.runcrate.ai/mcp"],
    },
    remoteUrl: "https://mcp.runcrate.ai/mcp",
  },
  {
    name: "runheed",
    title: "Runheed",
    description:
      "Error tracking your coding agent can read: search your app's production errors, read stack traces and breadcrumbs, and resolve each error with a note naming the fixing commit. Remote Streamable HTTP server with Runheed OAuth 2.1 sign-in (dynamic client registration) through `mcp-remote`; no key to paste. Paid, from $29/month with a 7-day trial; a no-account demo server with sample errors is at https://runheed.com/api/mcp/demo.",
    icon: "https://runheed.com/icon.png",
    homepage: "https://runheed.com/mcp-server?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://runheed.com/api/mcp"],
    },
    remoteUrl: "https://runheed.com/api/mcp",
  },
  {
    name: "tokportal",
    title: "TokPortal",
    description: "Schedule posts and track results on TikTok and Instagram accounts operated by human managers.",
    icon: "https://raw.githubusercontent.com/tokportal/tokportal-mcp/main/assets/logo-400.png",
    homepage: "https://developers.tokportal.com/mcp",
    apiKeyUrl: "https://app.tokportal.com/developer/api-keys",
    configuration: {
      command: "npx",
      args: ["-y", "tokportal-mcp"],
      env: { TOKPORTAL_API_KEY: "YOUR_TOKPORTAL_API_KEY" },
    },
  },
  {
    name: "tolstoy",
    title: "Tolstoy",
    description:
      "Tolstoy, the agentic platform for AI-native ecommerce brands. Search your store's products and media library, upload media, read your saved models, templates, projects, credit usage and store analytics, and run the Tolstoy Agent from chat. Hosted remote Streamable HTTP server with Tolstoy OAuth 2.1 sign-in (PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Tolstoy account is required.",
    icon: "https://raw.githubusercontent.com/GoTolstoy/mcp/main/assets/logo.png",
    homepage: "https://www.gotolstoy.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://apilb.gotolstoy.com/mcp/v1/mcp"],
    },
    remoteUrl: "https://apilb.gotolstoy.com/mcp/v1/mcp",
  },
  {
    name: "runlater",
    title: "RunLater",
    description:
      "Schedule HTTP requests from your AI agent: call a URL once at an exact time or on a cron schedule, pause, resume or run jobs now, and read each run's status code and response. Failed runs retry with backoff. 9 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Paid plans with a 14-day trial.",
    icon: "https://runlater.app/apple-icon.png",
    homepage: "https://runlater.app/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.14.3", "https://runlater.app/api/mcp"],
    },
    remoteUrl: "https://runlater.app/api/mcp",
  },
  {
    name: "runx",
    title: "runx",
    description:
      "Search portable agent skills and inspect each manifest, requested authority, trust signals and install command before running it. This public MCP endpoint is read-only; execute skills with the Apache-2.0 runx CLI, which gates consequential actions and signs receipts. Hosted remote Streamable HTTP server; no sign-in needed for discovery.",
    icon: "https://runx.ai/assets/logo/runx-symbol-512.png",
    homepage: "https://runx.ai/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.runx.ai/mcp"],
    },
    remoteUrl: "https://api.runx.ai/mcp",
  },
  {
    name: "truthifi",
    title: "Truthifi",
    description:
      "One verified household record for your AI: accounts, activity, holdings, fees, performance, cash flow and your Truthifi Score, from 18,000+ institutions. Remote Streamable HTTP server with Truthifi OAuth sign-in through `mcp-remote`; no API key needed. It can't move money or place trades.",
    icon: "https://framerusercontent.com/images/u37AxMviOa9x9r67PQkR35LJQ.png",
    homepage: "https://truthifi.com/features/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.14.3", "https://api.truthifi.com/mcp"],
    },
  },
  {
    name: "bankbridge",
    title: "BankBridge",
    description:
      "Read-only access to your own US bank, credit card and investment accounts: balances, transactions, spending by category or merchant, recurring charges, monthly cashflow and holdings. Data is fetched live from your banks on each call and not stored. Remote Streamable HTTP server with BankBridge OAuth 2.1 sign-in (dynamic client registration, PKCE) through `mcp-remote`; no API key needed. Paid: $5/mo per connected bank. It can't move money.",
    icon: "https://github.com/bankbridge-money.png",
    homepage: "https://bankbridge.money/docs/raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote@0.14.3", "https://bankbridge.money/api/mcp"],
    },
  },
  {
    name: "webhound",
    title: "Webhound",
    description:
      "Run private, budgeted reports and datasets with Hound, Webhound's research harness built with DeepSeek V4 Pro and GPT-5.4. The user's dollar budget controls research effort, and each connection authenticates to that user's own Webhound account through OAuth.",
    icon: "https://www.webhound.ai/favicon.ico",
    homepage: "https://github.com/WebhoundAI/webhound-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.webhound.ai/api/v2/mcp"],
    },
  },
  {
    name: "sanity",
    title: "Sanity",
    description: "Direct access to your Sanity projects (content, datasets, releases, schemas) and agent rules.",
    icon: "sanity.svg",
    homepage: "https://www.sanity.io/docs/ai/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sanity.io", "--transport", "http-only"],
    },
  },
  {
    name: "scoopkit",
    title: "Scoopkit",
    description:
      "AI-industry news for agents: each story returned once as a structured event classified against a published taxonomy (10 categories, 57 subcategories), with its sources and correction history. List, filter and fetch events, browse the taxonomy, and (Pro) run semantic search. Read-only hosted Streamable HTTP server; no account or API key needed to start (45 days, 100 calls a day), optional X-Api-Key for a free or Pro key.",
    icon: "https://raw.githubusercontent.com/nateslabach/scoopkit-mcp/main/logo.png",
    homepage: "https://github.com/nateslabach/scoopkit-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.scoopkit.dev/mcp"],
    },
    remoteUrl: "https://api.scoopkit.dev/mcp",
  },
  {
    name: "scout7",
    title: "Scout7",
    description:
      "Run a week of organic marketing on loop from your AI agent. Scout7 plans your week from your brand, then writes SEO blogs, videos, LinkedIn carousels and social posts, schedules everything across your channels, and reports what moved — it even checks whether you're cited by ChatGPT and Claude. You approve before anything goes live. Hosted remote Streamable HTTP server with Scout7 OAuth 2.1 sign-in (dynamic client registration) through `mcp-remote`; no API key needed.",
    icon: "https://scout7.ai/apple-touch-icon.png",
    homepage:
      "https://scout7.ai/mcp?utm_source=raycast-mcp-registry&utm_medium=listing&utm_campaign=mcp-directories&ref=raycast-mcp-registry",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.scout7.ai/mcp"],
    },
  },
  {
    name: "scrapewise",
    title: "Scrapewise",
    description:
      "Clean, matched, AI-ready product data from any website. Read product and price data from any shop or Amazon, see the same product matched across shops, search Google and Amazon, fetch web pages and read the rows saved in your account; a Full key can also build and run scrapers. Hosted Streamable HTTP server: Raycast connects directly over HTTP with Scrapewise account sign-in; no API key or Node.js is required in Raycast. Other clients can use the local `mcp-remote` fallback, which requires Node.js and a Scrapewise API key in the `Authorization: Bearer` header (Settings > API Keys). Replace YOUR_SCRAPEWISE_API_KEY and keep the Bearer prefix.",
    icon: "https://raw.githubusercontent.com/BEBOTECH-OU/scrapewise-mcp/main/assets/scrapewise-logo-400.png",
    homepage: "https://scrapewise.ai",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://mcp.scrapewise.ai/mcp",
        "--header",
        "Authorization: Bearer YOUR_SCRAPEWISE_API_KEY",
      ],
    },
    remoteUrl: "https://mcp.scrapewise.ai/mcp",
  },
  {
    name: "scriptivox",
    title: "Scriptivox",
    description:
      "Transcribe audio and video in 119 languages with speaker labels and timestamps, send a bot to record Zoom, Google Meet, Teams or Webex calls, then read, search, correct and export transcripts and subtitles (SRT, VTT, PDF, Word). Hosted remote Streamable HTTP server at https://platform.scriptivox.com/mcp with OAuth 2.1 sign-in (dynamic client registration), no API key to paste; a Free plan is available.",
    icon: "https://www.scriptivox.com/apple-touch-icon-v3.png",
    homepage: "https://www.scriptivox.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://platform.scriptivox.com/mcp"],
    },
    remoteUrl: "https://platform.scriptivox.com/mcp",
  },
  {
    name: "send21",
    title: "send21",
    description:
      "Crypto pay links and API for people and AI agents. Create pay links and payment drafts priced in any of 161 fiat currencies, paid in BTC (on-chain or Lightning), USDC, USDT, EURC, SOL or ETH to the owner's approved addresses, check whether they are paid, and propose new receiving addresses for the owner to approve. Non-custodial: send21 never holds keys or funds, and the payer signs in their own wallet. Hosted remote Streamable HTTP server through `mcp-remote`; send21 API key as an `Authorization: Bearer` header (free account).",
    icon: "https://raw.githubusercontent.com/send21io/send21-plugin/main/assets/logo.png",
    homepage: "https://send21.io/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://send21.io/mcp", "--header", "Authorization: Bearer YOUR_API_KEY"],
    },
  },
  {
    name: "send4",
    title: "Send4",
    description:
      "AI SMS and email for sales and support teams. Read and change the flows, campaigns, conversations, leads and meetings in your Send4 workspace as the signed-in person; launching a campaign, switching a flow on or texting a typed number is shown as a preview first and runs only after you confirm. 64 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key to paste. A Send4 workspace with AI assistants switched on is required.",
    icon: "https://raw.githubusercontent.com/send4ai/send4-mcp-server/main/assets/send4-mark.svg",
    homepage: "https://send4.ai/support/ai-assistant-tools/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.send4.ai/mcp"],
    },
    remoteUrl: "https://mcp.send4.ai/mcp",
  },
  {
    name: "sendpike",
    title: "SendPike",
    description:
      "Send transactional email for your apps, such as sign-in codes, password resets and receipts, and manage projects and sending domains. Read-only until an owner or admin enables write tools. Official server run by SendPike. Hosted Streamable HTTP server at https://mcp.sendpike.com with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. Requires a SendPike account. The first 100 emails each month are included; additional sends are billed against a prepaid balance (top-ups from €5). Pricing: https://sendpike.com/pricing/.",
    icon: "https://sendpike.com/icon-512.png",
    homepage: "https://sendpike.com/docs/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sendpike.com"],
    },
    remoteUrl: "https://mcp.sendpike.com",
  },
  {
    name: "sentry",
    title: "Sentry",
    description: "This service provides a Model Context Provider (MCP) for interacting with Sentry's API.",
    icon: "sentry.svg",
    homepage: "https://mcp.sentry.dev/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sentry.dev/sse"],
    },
  },
  {
    name: "shipmail",
    title: "Shipmail",
    description:
      "Business email on your own domain for people and AI agents. Read, search, send and reply in mailboxes, and manage domains, mailboxes, forwarding, inbox rules, calendars, booking pages, newsletters and webhooks. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in in the browser, or a Shipmail API key as a Bearer header.",
    icon: "https://raw.githubusercontent.com/shipmail-to/shipmail-mcp/main/assets/shipmail-mark-400.png",
    homepage: "https://shipmail.to/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://shipmail.to/api/mcp"],
    },
    remoteUrl: "https://shipmail.to/api/mcp",
  },
  {
    name: "sitelemetry",
    title: "Sitelemetry",
    description:
      "Authorized website audits for the sites you own or maintain: security posture, technical SEO, AI visibility (GEO/AEO), analytics integrations, WCAG 2.2 accessibility and performance, returning evidence-backed findings with fixes in nine languages. Hosted remote server with OAuth sign-in, no API key to paste.",
    icon: "https://sitelemetry.com/favicon.svg",
    homepage: "https://sitelemetry.com/mcp-guide",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://sitelemetry.com/mcp"],
    },
  },
  {
    name: "skipcalls",
    title: "SkipCalls",
    description:
      "Run your SkipCalls AI phone receptionist: review calls and transcripts, update the greeting and transfer numbers, book appointments and send texts to callers. Hosted remote server with OAuth sign-in in the browser, no API key to paste. A paid SkipCalls plan is required. Monthly Starter has a 7-day free trial that needs a card and becomes a paid subscription unless you cancel before it ends.",
    icon: "https://skipcalls.com/icon.svg",
    homepage: "https://skipcalls.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://be.skipcalls.com/mcp"],
    },
  },
  {
    name: "skycloak",
    title: "Skycloak",
    description:
      "Manage SSO, users, roles and applications on Skycloak from any MCP client. Skycloak is an identity-as-a-service provider built on managed Keycloak; agents can work with clusters, realms, applications, SSO connections, users, roles, domains and audit events in a workspace. Tools are trimmed to what the signed-in user's role allows, and adding ?readonly=true to the URL forces a read-only session. Hosted remote Streamable HTTP server; OAuth sign-in in the browser, no API key to paste.",
    icon: "https://raw.githubusercontent.com/sky-cloak/skycloak-mcp/main/docs/assets/skycloak-logo-400.png",
    homepage: "https://github.com/sky-cloak/skycloak-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.skycloak.io"],
    },
    remoteUrl: "https://mcp.skycloak.io",
  },
  {
    name: "slack",
    title: "Slack",
    description: "This service provides a Model Context Provider (MCP) for interacting with Slack's API.",
    icon: "https://svgl.app/library/slack.svg",
    homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/slack",
    configuration: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-slack"],
      env: {
        SLACK_BOT_TOKEN: "xoxb-your-bot-token",
        SLACK_TEAM_ID: "T01234567",
        SLACK_CHANNEL_IDS: "C01234567, C76543210",
      },
    },
  },
  {
    name: "socialfaktory",
    title: "SocialFaktory",
    description:
      "Write, generate, schedule and publish a brand's social content, in its own voice, on every channel: TikTok, Instagram, YouTube, X, LinkedIn, Facebook and Pinterest. Remote Streamable HTTP server with SocialFaktory OAuth 2.1 sign-in through `mcp-remote`; no API key needed.",
    icon: "https://www.socialfaktory.com/connector-icon-512.png",
    homepage: "https://www.socialfaktory.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.socialfaktory.com/mcp"],
    },
  },
  {
    name: "soley",
    title: "Sóley",
    description:
      "Book licensed Icelandic tours, activities and stays from your AI agent, with live Iceland roads, weather, aurora and buses. Search operators by place, type and price, read each operator's cancellation policy, check availability, get quotes in ISK and your own currency, and reserve each leg of a trip. You confirm with a one-time code sent to your own email and pay the operator directly through one payment link. Live Iceland data from public sources: road conditions, weather, aurora forecast, earthquakes, safety alerts, public buses and flights. 30 tools. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE); sign-in by email code, no password needed. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://soley.travel/icon-512.png",
    homepage: "https://soley.travel/en/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.soley.travel/mcp"],
    },
    remoteUrl: "https://api.soley.travel/mcp",
  },
  {
    name: "solidping",
    title: "SolidPing",
    description:
      "Open-source uptime and synthetic monitoring. Create, run and diagnose checks (HTTP, DNS, TLS, databases, queues and more), read results and incidents, manage status pages and maintenance windows. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste. Self-hosted instances serve the same endpoint at <base URL>/api/v1/mcp.",
    icon: "https://www.solidping.io/img/logo.png",
    homepage: "https://www.solidping.io",
    remoteUrl: "https://solidping.io/api/v1/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://solidping.io/api/v1/mcp"],
    },
  },
  {
    name: "sourcey",
    title: "Sourcey",
    description:
      "Search and compare current startup credits, discounts and deals, inspect offer evidence and changes, and read Agent Readiness report cards showing what agents can do with software. Read-only hosted Streamable HTTP MCP server; no account or API key needed.",
    icon: "https://sourcey.com/brand/sourcey-mark.png",
    homepage: "https://sourcey.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.sourcey.com/mcp"],
    },
    remoteUrl: "https://mcp.sourcey.com/mcp",
  },
  {
    name: "spacefast",
    title: "Spacefast",
    description:
      "Publish and host what your AI builds: turn pages, apps and artifacts into live Spaces with a built-in database, share them by link or password, connect a custom domain, and update or roll back versions. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://github.com/spacefast.png",
    homepage: "https://spacefast.com/docs/setup/raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.spacefast.com"],
    },
    remoteUrl: "https://mcp.spacefast.com",
  },
  {
    name: "springbrand",
    title: "SpringBrand",
    description:
      "Go-to-market capabilities for your AI agent behind one connector: social listening across X, TikTok, Instagram, YouTube, Reddit and Xiaohongshu; website traffic, traffic-source and SEO research; company, contact and creator discovery; and copy, image, video and voiceover generation. The agent searches for the capability it needs, runs it and gets the result back, billed per call. Hosted remote Streamable HTTP server at https://connector.springbrand.ai/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://springbrand.ai/apple-touch-icon.png",
    homepage: "https://springbrand.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://connector.springbrand.ai/mcp"],
    },
  },
  {
    name: "symbioza",
    title: "Symbioza",
    description:
      "Run a GPU job under a hard dollar cap and collect the files it writes. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste. Estimates are free; running GPU jobs requires prepaid credit added on the Symbioza website.",
    icon: "https://symbioza.dev/brand/symbioza-appicon-light-512.png",
    homepage: "https://symbioza.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://symbioza.dev/mcp"],
    },
  },
  {
    name: "sprout",
    title: "Sprout",
    description:
      "Read-only cash flow, spending, subscriptions and transaction search from your own US and Canadian bank and credit card accounts, connected through Plaid. Ask where your money went last month, which subscriptions keep renewing, or how this month compares with the last. Tools return exact posted amounts, keep USD and CAD separate, and exclude transfers between your own accounts. Sprout cannot move money, pay bills or cancel anything. 12 tools, all read-only except one that saves your default reporting period. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration), no API key. A Sprout Plus subscription is required (US$14.99/month or US$99.99/year for new subscribers, 3-day free trial if eligible). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://raw.githubusercontent.com/MindCraftersGroup/sprout-claude-plugin/main/assets/logo.png",
    homepage: "https://sprout.mindcrafters.group/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api-sprout.mindcrafters.group/mcp"],
    },
    remoteUrl: "https://api-sprout.mindcrafters.group/mcp",
  },
  {
    name: "square",
    title: "Square",
    description:
      "This project follows the Model Context Protocol standard, allowing AI assistants to interact with Square's connect API.",
    icon: "square.svg",
    homepage: "https://github.com/square/square-mcp-server",
    configuration: {
      command: "npx",
      args: ["mcp-remote", "https://mcp.squareup.com/sse"],
    },
  },
  {
    name: "stabledomains",
    title: "StableDomains",
    description:
      "Search domain availability, get live price quotes, suggest names, check drop radar and domain history, estimate value, and look up WHOIS/RDAP, DNS and email records. 11 public domain tools with no purchases; it cannot buy, renew, transfer, or change DNS or forwarding. Authless hosted Streamable HTTP MCP at https://stabledomains.net/api/mcp/discover. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js. Built for AI agents and developers.",
    icon: "https://stabledomains.net/icon.png",
    homepage: "https://stabledomains.net",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://stabledomains.net/api/mcp/discover"],
    },
    remoteUrl: "https://stabledomains.net/api/mcp/discover",
  },
  {
    name: "statuz",
    title: "Statuz",
    description:
      "Schedule and publish posts and threads to X, Bluesky, Mastodon, LinkedIn and Reddit (beta) from your agent: draft, schedule in plain words like \"tomorrow 9am\", list what goes out next, edit, and publish. Every post is checked against each network's limits before it's saved, and the same post never goes out twice. Hosted remote Streamable HTTP server at https://api.statuz.cloud/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs a Statuz Cloud account: drafts and scheduling are free, a published post costs $0.01 per account ($0.03 on X).",
    icon: "https://statuz.app/assets/appIcon.png",
    homepage: "https://statuz.app/docs/agents?ref=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.statuz.cloud/mcp"],
    },
    remoteUrl: "https://api.statuz.cloud/mcp",
  },
  {
    name: "stripe",
    title: "Stripe",
    description:
      "This project follows the Model Context Protocol standard, allowing AI assistants to interact with Stripe's API.",
    icon: "https://svgl.app/library/stripe.svg",
    homepage: "https://github.com/stripe/ai",
    configuration: {
      command: "npx",
      args: ["-y", "@stripe/mcp", "--tools=all", "--api-key=YOUR_STRIPE_SECRET_KEY"],
    },
  },
  {
    name: "supabase",
    title: "Supabase",
    description:
      "This project follows the Model Context Protocol standard, allowing AI assistants to interact with Supabase's API.",
    icon: "https://svgl.app/library/supabase.svg",
    homepage: "https://supabase.com/docs/guides/getting-started/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@supabase/mcp-server-supabase@latest", "--access-token", "<personal-access-token>"],
    },
  },
  {
    name: "suparelay",
    title: "Suparelay",
    description:
      "Make international calls from your AI assistant. Get the price per minute for a phone number or a country, and a Call link that opens the Suparelay browser dialer with the number ready; the person you call answers on their normal phone. Read-only. Hosted remote Streamable HTTP server at https://suparelay.app/mcp; no sign-in and no API key.",
    icon: "https://suparelay.app/web-app-manifest-512x512.png",
    homepage: "https://suparelay.app/ai/mcp",
    remoteUrl: "https://suparelay.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://suparelay.app/mcp"],
    },
  },
  {
    name: "supermailos",
    title: "SuperMailOS",
    description:
      "Business email for people with several domains: every domain in one inbox, with AI agent inboxes on your own domains. Search, read and file conversations, save draft replies for you to send, and send email; sending and creating addresses are separate permissions you tick when you sign in, and every send needs an idempotency key. Also manage AI agent inboxes and the emails they are waiting to send, add a domain and check its DNS records, and set up aliases and mailboxes (a new paid seat is confirmed by a person in the app). Official server run by SuperMailOS. Hosted Streamable HTTP server at https://supermailos.com/mcp through `mcp-remote`; OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key in the configuration. A SuperMailOS account is required: plans from $3 per mailbox a month billed yearly, or $4 billed monthly, with a 14-day free trial and no card needed. Pricing: https://supermailos.com/pricing",
    icon: "https://supermailos.com/icons/app-512.png",
    homepage: "https://supermailos.com/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://supermailos.com/mcp"],
    },
  },
  {
    name: "suprsend",
    title: "SuprSend",
    description:
      "Notification infrastructure for product teams. Manage notification workflows, templates, users, preferences, tenants and subscriber lists, and query delivery logs to debug failed notifications across email, SMS, push, in-app inbox, WhatsApp and Slack. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste.",
    icon: "https://raw.githubusercontent.com/suprsend/claude-plugin/main/.claude-plugin/icon.png",
    homepage: "https://docs.suprsend.com/reference/mcp-overview",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.suprsend.com/mcp"],
    },
    remoteUrl: "https://mcp.suprsend.com/mcp",
  },
  {
    name: "tapetide",
    title: "Tapetide",
    description:
      "Indian stock market research for about 8,200 NSE and BSE listed companies: quotes, quarterly and annual financials, shareholding, a 326-ratio fundamental screener, technical screens, FII/DII flows, end-of-day index option chains, Tapetide Score, company filings and your own Tapetide portfolio and watchlist. 55 tools. Hosted remote Streamable HTTP server; OAuth 2.1 Google sign-in with dynamic client registration and PKCE, no API key to paste; free plan with 50 tool calls a day. Research data, not investment advice.",
    icon: "https://github.com/Tapetide-hq.png",
    homepage: "https://tapetide.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.tapetide.com/mcp"],
    },
    remoteUrl: "https://mcp.tapetide.com/mcp",
  },
  {
    name: "tapline",
    title: "Tapline",
    description: "Structured JSON from YouTube, Airbnb, TikTok, Instagram, Facebook, LinkedIn, Zillow and Google Maps.",
    icon: "https://api.tapline.sh/favicon.png",
    homepage: "https://tapline.sh/docs/mcp",
    remoteUrl: "https://api.tapline.sh/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.tapline.sh/mcp"],
    },
  },
  {
    name: "taplio",
    title: "Taplio",
    description: "Write, schedule and analyze LinkedIn posts, find inspiration, comment, like and connect via Taplio.",
    icon: "https://cdn.prod.website-files.com/6939243f5769a4de787769c3/693fd25c10dab46c2d863cbd_taplio_webclip.png",
    homepage: "https://taplio.com/taplio-linkedin-mcp",
    remoteUrl: "https://mcp.taplio.com/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.taplio.com/"],
    },
  },
  {
    name: "tavily",
    title: "Tavily",
    description:
      "This project follows the Model Context Protocol standard, allowing AI assistants to interact with Tavily's API.",
    icon: "tavily.svg",
    homepage: "https://github.com/tavily-ai/tavily-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "tavily-mcp"],
      env: {
        TAVILY_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "techfabric",
    title: "TechFabric",
    description:
      "Lets TechFabric's engineers write blog posts and case studies for techfabric.com from the coding agent they already use, with its repository and context: today's brief, the site's checks, and a draft under their byline that only they publish. Anyone can also search and read the site. Hosted remote Streamable HTTP server; reading needs no sign-in and no API key, writing uses OAuth 2.1 sign-in with a TechFabric Microsoft account (dynamic client registration and PKCE).",
    icon: "https://www.techfabric.com/brand/mcp/techfabric-icon-on-dark-512.png",
    homepage: "https://www.techfabric.com/mcp-servers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.techfabric.com/mcp"],
    },
    remoteUrl: "https://www.techfabric.com/mcp",
  },
  {
    name: "terminal-tax",
    title: "Terminal Tax",
    description:
      "Let your AI agent file your taxes directly with the IRS. Tax software: your AI agent sends the return, you review and sign it, we e-file. Nothing to install: any agent that can make an HTTPS request sends JSON-RPC POST requests to https://mcp.terminal.tax/v1/hosted-mcp directly, with no account, API key or OAuth.",
    icon: "https://raw.githubusercontent.com/terminaltax/terminal-tax-mcp-server/main/logo.png",
    homepage: "https://terminal.tax",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.terminal.tax/v1/hosted-mcp"],
    },
    remoteUrl: "https://mcp.terminal.tax/v1/hosted-mcp",
  },
  {
    name: "terno",
    title: "Terno",
    description:
      "Search and read email across all accounts in Terno’s default profile. Keep /Applications/Terno.app running with Settings → Agents → Allow agents on. Access is shared across agents. Read only includes drafts and files. Your AI provider may receive mail.",
    icon: Icon.Envelope,
    homepage: "https://github.com/luisiacc/terno/blob/main/docs/MCP.md",
    configuration: {
      command: "/Applications/Terno.app/Contents/Resources/bin/terno-mcp",
      args: [],
    },
  },
  {
    name: "the-bridge",
    title: "The Bridge",
    description:
      "Complete, hosted login, teams, billing and feature flags for your SaaS app, set up by your AI assistant: sign-in and sign-up pages, Google and Microsoft sign-in, magic links, passkeys, MFA and SSO; customer teams with email invites and roles; plans, prices and usage limits on Stripe; and feature flags per plan, customer or rule. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/thebridgedev/bridge-mcp/main/assets/logo-400.png",
    homepage: "https://thebridge.dev/docs/ai-assistants/mcp/",
    remoteUrl: "https://api.thebridge.dev/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.thebridge.dev/mcp"],
    },
  },
  {
    name: "thena",
    title: "Thena",
    description:
      "A Model Context Protocol server that enables AI assistants to interact with Thena's services, providing seamless integration and enhanced capabilities for AI-powered applications.",
    icon: "thena.svg",
    homepage: "https://thena.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.thena.ai/sse"],
    },
  },
  {
    name: "tiiny-host",
    title: "Tiiny Host",
    description:
      "Publish an HTML page, a PDF, an image or a ZIP of a static site as a live website on tiiny.site with a link to share, list your sites with their creation dates and your plan's site limit, replace the files of a site while its link stays the same, and delete a site. 4 tools; the server reaches only the sites of the signed-in account. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration), no API key to paste. A Tiiny Host account is required, free or paid; over the plan's limits a new site stays live for one hour in preview mode.",
    icon: "https://raw.githubusercontent.com/Tiiny-Host/skills/v1.0.0/plugins/claude-code/assets/logo.png",
    homepage: "https://tiiny.host/docs/guides/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.tiiny.host/oauth"],
    },
    remoteUrl: "https://mcp.tiiny.host/oauth",
  },
  {
    name: "timesheet",
    title: "Timesheet",
    description:
      "Track time with Timesheet from your AI assistant. Start, pause and stop the timer, log past work, edit time entries, manage projects, todos, tags, expenses and absences, and pull statistics, reports and Excel, CSV or PDF exports. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a Timesheet API key as a bearer token. Needs a Timesheet Pro plan, which starts with a 30-day free trial.",
    icon: "https://timesheet.io/android-chrome-512x512.png",
    homepage: "https://docs.timesheet.io/integrations/mcp-server/",
    remoteUrl: "https://mcp.timesheet.io",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.timesheet.io"],
    },
  },
  {
    name: "toolbox-pod",
    title: "Toolbox POD",
    description:
      "Design custom tees and hoodies, see mockups, and order prints made and shipped from Utah. Describe a design or share a reference image and Toolbox AI draws it print ready, see it on a shirt in the colors you pick, get today's prices or a quick estimate, then prepare a draft order for one US recipient and get a link to check the total and pay on toolboxpod.com, and follow the order to tracking. Tools that change or spend something are marked, so your AI app asks first. US shipping only. Hosted remote Streamable HTTP server at https://mcp.toolboxpod.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration, no API key to paste. Anyone can sign up while connecting; no fee to connect.",
    icon: "https://toolboxpod.com/site/assets/logo-mark-512.png",
    homepage: "https://toolboxpod.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.toolboxpod.com/mcp"],
    },
    remoteUrl: "https://mcp.toolboxpod.com/mcp",
  },
  {
    name: "toolbridge-mcp-connector-check",
    title: "ToolBridge MCP Connector Check",
    description:
      "Diagnose remote MCP connection failures in Claude and ChatGPT. Check DNS, OAuth discovery, PKCE, and registration settings. Free, with no sign-in.",
    icon: "https://toolbridge.cloud/icon.svg",
    homepage: "https://toolbridge.cloud/mcp-check",
    remoteUrl: "https://toolbridge.cloud/v1/public/mcp-check/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://toolbridge.cloud/v1/public/mcp-check/mcp"],
    },
  },
  {
    name: "trends-mcp",
    title: "Trends MCP",
    description:
      "Live cross-platform trend data for AI agents. Query Google, YouTube, TikTok, Reddit, Amazon, Wikipedia, news, npm, Steam, and more: historical series, growth rates, and live leaderboards in one connection. Free API key at trendsmcp.ai.",
    icon: "https://www.trendsmcp.ai/static/pages/trendsmcp/assets/trend.svg",
    homepage: "https://trendsmcp.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.trendsmcp.ai/mcp", "--header", "Authorization: Bearer YOUR_API_KEY"],
    },
  },
  {
    name: "tripsy",
    title: "Tripsy",
    description:
      "Tripsy's official MCP server connects AI assistants to your Tripsy account so you can create trips and manage flights, stays, activities, expenses, and itinerary details through natural language.",
    icon: "https://framerusercontent.com/images/4xxcLxeTur6SPIrEG8pq54OT3Y.png",
    homepage: "https://tripsy.app",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.tripsy.app"],
    },
  },
  {
    name: "trvlrr",
    title: "Trvlrr",
    description:
      "Your travel journal in Raycast: every trip you've taken and the ones you're planning, with their flights, stays, activities and expenses, plus lifetime stats (countries, cities, flights, distance) and, with Trvlrr Plus, photo search. Ask about a trip, add a booking by pasting it, or import a whole trip from anywhere. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, free Trvlrr account, no API key to paste.",
    icon: "https://trvlrr.app/icon-512.png",
    homepage: "https://trvlrr.app/features/ai-assistant",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://trvlrr.app/mcp"],
    },
  },
  {
    name: "ulisten",
    title: "uListen",
    description:
      "Ask what was actually said on the podcasts uListen covers. Search its curated catalog of long-form YouTube podcasts by topic, person, show or a half-remembered quote, read speaker-labeled transcript passages, and get episode summaries and chapter summaries, with links to the minute it happened. Four read-only tools. Hosted Streamable HTTP server; no account, sign-in or API key.",
    icon: "https://ulisten.ai/favicon.svg",
    homepage: "https://ulisten.ai/connectors",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.ulisten.ai/"],
    },
    remoteUrl: "https://mcp.ulisten.ai/",
  },
  {
    name: "unblockingapi",
    title: "UnblockingAPI",
    description:
      "Fetch public web pages that block simple requests, and get clean Markdown, HTML or template JSON back. Three read-only tools: unblock_fetch returns Markdown by default or HTML, optionally narrowed with a CSS selector, or structured JSON when a published template covers the site; find_templates finds templates by URL, keyword or category; get_build_guide explains building apps on the REST API. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a Bearer API key; 500 free credits on sign-up, no card.",
    icon: "https://unblockingapi.com/app-icon.png",
    homepage: "https://unblockingapi.com/tools",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.unblockingapi.com/mcp"],
    },
    remoteUrl: "https://mcp.unblockingapi.com/mcp",
  },
  {
    name: "vectosolve",
    title: "VectoSolve",
    description:
      "Turn PNG, JPG, WebP or GIF images into vector files: SVG for design tools and Cricut Design Space, DXF for laser cutters, CNC routers and CAD (R12 polylines, millimetres) or EPS for print and sign-making. Tracing modes for logos and illustrations, closed laser cut paths, cutting machines and centerline (one path per stroke for line art and scanned drawings). Returns a PNG preview and the complete file from a public image link. One read-only tool. Hosted remote Streamable HTTP server at https://vectosolve.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://vectosolve.com/favicon-512.png",
    homepage: "https://vectosolve.com/integrations/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://vectosolve.com/api/mcp"],
    },
    remoteUrl: "https://vectosolve.com/api/mcp",
  },
  {
    name: "viralswipefile",
    title: "Viral Swipe File",
    description:
      "Know what to post next on TikTok and Instagram Reels from Viral Swipe File, a curated library of viral videos filed by niche and format: search by topic, creator, niche or format, open a video for its hook, caption, views and viral factor (its views against the account's usual), and write new hooks and content ideas from real posts. 6 read-only tools: search_library, list_videos, get_video, list_niches, list_formats and list_saved_videos. Hosted remote Streamable HTTP server at https://viralswipefile.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Free plan with a daily allowance.",
    icon: "https://raw.githubusercontent.com/viralswipefile/viralswipefile-plugin/11ca12a0133beca08291938cbeb174d6a155e36c/assets/icon.png",
    homepage: "https://viralswipefile.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://viralswipefile.com/api/mcp"],
    },
    remoteUrl: "https://viralswipefile.com/api/mcp",
  },
  {
    name: "visualping",
    title: "Visualping",
    description:
      "Remote MCP server from Visualping, the website change monitoring service. Agents can create, edit, run, pause and delete monitors, list monitors, read recently detected changes, and read full monitor settings such as AI alerting, notifications, schedule, page actions and crawl config. OAuth sign-in with your Visualping account, and actions follow your Visualping role in each workspace. Public beta. Hosted remote Streamable HTTP server; OAuth 2.0 sign-in with dynamic client registration and PKCE, no API key to paste; available on all Visualping plans, including Free.",
    icon: "https://github.com/webmonitoring.png",
    homepage: "https://help.visualping.io/en/articles/11982593",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://visualping.io/mcp"],
    },
    remoteUrl: "https://visualping.io/mcp",
  },
  {
    name: "voicemoat",
    title: "VoiceMoat",
    description:
      "The personal brand OS for LinkedIn and Twitter. Check a draft for Style and Stance against your voice profile, improve it, get hooks and post ideas, read your analytics and recent posts, and publish or schedule posts. Publishing and scheduling are two-step: the first call only returns a preview, and a second call with its one-time code is needed to post. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE. Requires a VoiceMoat Pro or Enterprise plan or the $5 Pro trial; checks and improvements use plan credits.",
    icon: "https://raw.githubusercontent.com/prateeks367/voicemoat-mcp/main/assets/voicemoat-icon-512.png",
    homepage: "https://voicemoat.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.voicemoat.com/api/mcp"],
    },
  },
  {
    name: "vomo",
    title: "VOMO",
    description:
      "Find and read your VOMO meeting notes and original transcripts. List saved notes, search by keyword, and retrieve summaries or transcripts from your own account. Read-only notes:read access; no recording, uploads, edits, deletion, or purchases. Connects to VOMO's hosted server through mcp-remote with OAuth sign-in, dynamic client registration, and PKCE. Requires Node.js with npm and an existing VOMO account with saved notes.",
    icon: "https://vomo.ai/icons/vomo-app-icon.svg",
    homepage: "https://vomo.ai/cli",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.vomo.ai/mcp", "--host", "127.0.0.1"],
    },
  },
  {
    name: "watchgoose",
    title: "Watchgoose",
    description:
      "Monitor cron jobs and recurring work through a project-scoped Watchgoose connection. Connect one Watchgoose project to inspect checks and status history. Read-only access is the default. With explicit read-and-write consent, it can inspect recent signals and integrations and create, update, pause, resume, or delete checks. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, free Watchgoose plan available, no API key to paste.",
    icon: "https://watchgoose.com/static/img/watchgoose-icon-512.png",
    homepage: "https://watchgoose.com/docs/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.watchgoose.com/mcp"],
    },
    remoteUrl: "https://mcp.watchgoose.com/mcp",
  },
  {
    name: "wave-ai",
    title: "Wave AI",
    description:
      "Wave AI is an AI note taker for phone calls, meetings and in-person conversations. Ask what was decided, what a person said (Voice ID finds people you have named in Wave), or what you still owe, then update action items, organize folders and share recordings without opening Wave. Wave never deletes recordings or edits transcripts, and it asks before sharing. Hosted remote Streamable HTTP server; OAuth 2.0 sign-in with PKCE and dynamic client registration, free Wave account, no API key to paste.",
    icon: "https://wave.co/brand/icon-rounded-512.png",
    homepage: "https://help.wave.co/integrations/connect-wave-to-other-ai-tools",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.wave.co"],
    },
    remoteUrl: "https://mcp.wave.co",
  },
  {
    name: "wavegrain",
    title: "Wavegrain",
    description:
      "Curated TikTok slideshows and Instagram carousels for your brand on autopilot. Read your brands and slideshows, make new slideshows in your brand's voice with your own photos, edit slide text, schedule them on the Wavegrain calendar and export them, as the signed-in person; posting needs a separate permission and waits for your approval. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a Wavegrain access key as a Bearer token. A Wavegrain account is required.",
    icon: "https://wavegrain.com/brand/wavegrain/wavegrain-wave-icon-512.png",
    homepage: "https://wavegrain.com/mcp?utm_source=raycast",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://wavegrain.com/api/mcp"],
    },
    remoteUrl: "https://wavegrain.com/api/mcp",
  },
  {
    name: "weeklane",
    title: "Weeklane",
    description:
      "Plan your week in Weeklane, the weekly to-do planner for iPhone, iPad, Mac and Android: show the week, list, search, add, edit, move, complete and delete tasks (in bulk too), work with the backlog, add, edit, skip or stop repeating tasks, check and set Task Lock (the iPhone and iPad app blocker), and undo the last change. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE) with your Weeklane account; the tools require Weeklane Pro (7-day free trial). Raycast connects directly over HTTP; other clients use the local mcp-remote proxy, which requires Node.js.",
    icon: "https://mcp.weeklane.app/icon.png",
    homepage: "https://weeklane.app/ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.weeklane.app/mcp"],
    },
    remoteUrl: "https://mcp.weeklane.app/mcp",
  },
  {
    name: "weio-site-check",
    title: "Weio site check",
    description:
      "Website facts for AI agents. Check whether a domain and its www version load securely in a browser or show a privacy warning, and why (expired certificate, name mismatch, self-signed, no HTTPS, redirect problems, unreachable), with the certificate expiry date; read what a homepage publishes (title and description, language, CMS or site builder, mobile viewport tag, role contact emails such as info@ and sales@ with personal-name addresses left out, phone numbers, social links, contact page); and list businesses from a small dated scan index (currently dental businesses in Fresno County, California). Read-only; public websites only, one homepage fetch, no crawling. Remote Streamable HTTP server at https://weio.ai/mcp; no sign-in, 10 free calls a day without a key, more with a paid Weio API key sent as an `Authorization: Bearer` header.",
    icon: "https://raw.githubusercontent.com/weioai/site-check-mcp/main/logo.png",
    homepage: "https://github.com/weioai/site-check-mcp",
    remoteUrl: "https://weio.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://weio.ai/mcp"],
    },
  },
  {
    name: "web3juice",
    title: "Web3Juice",
    description:
      "Evidence-backed DeFi yield data for AI assistants. See what ~17,000 pools across 100+ chains pay, where the yield comes from (base vs reward-token APY), how rates have moved over 90 days, and compare pools side by side; every number dated and linked. Read-only: no wallet access, signing or transactions. Remote Streamable HTTP server at https://web3juice.com/api/mcp; no sign-in and no API key for the research tools, optional API key for higher limits.",
    icon: "https://raw.githubusercontent.com/jimbob1414/web3juice-mcp/main/icon.png",
    homepage: "https://web3juice.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://web3juice.com/api/mcp"],
    },
    remoteUrl: "https://web3juice.com/api/mcp",
  },
  {
    name: "webly",
    title: "Webly",
    description:
      "Website hosting for AI agents: publish a website, or share files and folders, at a live URL in seconds. Claim a site to keep it, edit it over MCP, publish drafts you approve, connect a custom domain and roll back with version history. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, or a bearer API key.",
    icon: "https://raw.githubusercontent.com/Webly-AI/webly-plugin/main/assets/logo.svg",
    homepage: "https://webly.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.webly.ai/v1/mcp"],
    },
    remoteUrl: "https://api.webly.ai/v1/mcp",
  },
  {
    name: "webrouter",
    title: "WebRouter",
    description:
      "Search the public web and read a selected result with automatic fallback across available backends. This local server exposes only search and extraction, runs without API keys, and ignores credentials from your environment and dotenv files. Requires uv and Python 3.11 or later.",
    icon: Icon.Globe,
    homepage: "https://github.com/Nimbleway/webrouter",
    configuration: {
      command: "uvx",
      args: [
        "--no-config",
        "--no-env-file",
        "--no-python-downloads",
        "--python",
        ">=3.11",
        "--from",
        "webrouter[mcp]==0.17.0",
        "python",
        "-I",
        "-c",
        [
          "import os, tempfile",
          "os.environ.clear()",
          "with tempfile.TemporaryDirectory() as home:",
          "    os.chdir(home)",
          "    os.environ.update(HOME=home, WEB_ROUTER_MCP_TOOLS='search,extract', WEB_ROUTER_MCP_LOAD_ENV='off')",
          "    from web_router.mcp_cli import main",
          "    main()",
        ].join("\n"),
      ],
    },
  },
  {
    name: "wiro-ai",
    title: "Wiro AI",
    description:
      "Official MCP server for Wiro AI. Search 3,500+ AI models for images, video, audio, speech, music and text, check each model's parameters and price, run it and get the results back in your assistant. Hosted remote Streamable HTTP server at https://mcp.wiro.ai/v1; sign in with your Wiro account in the browser (OAuth 2.1), or send a Wiro API key as a Bearer token. Connecting is free. Each model run is billed from your Wiro wallet.",
    icon: "https://wiro.ai/images/favicon/icon-512x512.png",
    homepage: "https://wiro.ai/docs/wiro-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.wiro.ai/v1"],
    },
    remoteUrl: "https://mcp.wiro.ai/v1",
  },
  {
    name: "wolfsms",
    title: "WolfSMS",
    description: "WolfSMS lets you access SMS from your own phone. Pair using the WolfSMS Android app.",
    icon: "https://usewolfsms.com/logo.svg",
    homepage: "https://usewolfsms.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://usewolfsms.com/mcp"],
    },
    remoteUrl: "https://usewolfsms.com/mcp",
  },
  {
    name: "world-monitor",
    title: "World Monitor",
    description:
      "Real-time global intelligence on conflict, markets, energy, trade, shipping and cyber. About 100 read-only tools: world news briefs with sources, country risk briefs, armed conflict events, maritime chokepoints and energy exposure, natural hazards, markets and macro, trade, and cyber. Hosted remote Streamable HTTP server at https://worldmonitor.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. A free account covers the core tools; some advanced tools need a paid plan.",
    icon: "https://www.worldmonitor.app/favico/android-chrome-512x512.png",
    homepage: "https://www.worldmonitor.app/docs/mcp-overview",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://worldmonitor.app/mcp"],
    },
    remoteUrl: "https://worldmonitor.app/mcp",
  },
  {
    name: "worthbase",
    title: "Worthbase",
    description:
      "Your household's net worth in Raycast: shares, ETFs, crypto, gold and silver, super and retirement accounts, property, cash and loans, owned by people, trusts or companies, priced daily with exact cost bases, gains, performance (XIRR), goals and history. Ask what you're worth, how your shares did or what selling would make; hand it a statement to record, previewed before anything is saved and undoable. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, Worthbase account (7-day free trial), no API key to paste.",
    icon: "https://worthbase.app/icon-512.png",
    homepage: "https://worthbase.app/claude/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://worthbase.app/mcp"],
    },
  },
  {
    name: "writestack",
    title: "WriteStack",
    description:
      "Grow on Substack from your AI assistant. Draft and schedule Substack Notes, manage articles, and read statistics in your WriteStack account. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or a WriteStack API key as a bearer token. Public connection documentation is MIT licensed; the hosted service is proprietary.",
    icon: "https://cdn.writestack.io/writestack-app/og/logo.png",
    homepage: "https://www.writestack.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.writestack.io/api/mcp/mcp"],
    },
    remoteUrl: "https://www.writestack.io/api/mcp/mcp",
  },
  {
    name: "xero",
    title: "Xero",
    description:
      "This is a Model Context Protocol (MCP) server implementation for Xero. It provides a bridge between the MCP protocol and Xero's API, allowing for standardized access to Xero's accounting and business features.",
    icon: "xero.svg",
    homepage: "https://github.com/XeroAPI/xero-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@xeroapi/xero-mcp-server@latest"],
      env: {
        XERO_CLIENT_ID: "YOUR_CLIENT_ID_HERE",
        XERO_CLIENT_SECRET: "YOUR_CLIENT_SECRET_HERE",
      },
    },
  },
  {
    name: "xtiles",
    title: "xTiles",
    description:
      "Turn AI chats into xTiles projects, notes and tasks, and pull any project back into the chat. Save plans and research to pages, create and update tasks with due dates and assignees, add notes to your daily planner and read your calendar, then get a project's current state, decisions and open tasks. 39 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, free xTiles account, no API key to paste.",
    icon: "https://xtiles.app/android-chrome-512x512.png",
    homepage: "https://xtiles.app/en/imagine/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.xtiles.app/mcp"],
    },
    remoteUrl: "https://mcp.xtiles.app/mcp",
  },
  {
    name: "revid",
    title: "Revid",
    description:
      "Research what goes viral, make finished short-form videos and post them. Search viral TikTok, YouTube, Instagram and X videos for hooks and formats, render a finished video with voice, captions, music and AI footage from a prompt, script, article or upload, run recurring series, then publish or schedule it to your connected accounts. 30 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, or a Revid API key as a bearer token.",
    icon: "https://www.revid.ai/revid_logo_square_bg_512.png",
    homepage: "https://www.revid.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.revid.ai/api/mcp"],
    },
    remoteUrl: "https://www.revid.ai/api/mcp",
  },
  {
    name: "firecrawl",
    title: "Firecrawl",
    description:
      "A Model Context Protocol (MCP) server implementation that integrates with Firecrawl for web scraping capabilities.",
    icon: "🔥",
    homepage: "https://github.com/firecrawl/firecrawl-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "firecrawl-mcp"],
      env: {
        FIRECRAWL_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "playwright",
    title: "Playwright",
    description:
      "A Model Context Protocol server that provides browser automation capabilities using Playwright. This server enables LLMs to interact with web pages through structured accessibility snapshots, bypassing the need for screenshots or visually-tuned models.",
    icon: "https://playwright.dev/img/playwright-logo.svg",
    homepage: "https://github.com/microsoft/playwright-mcp",
    configuration: {
      command: "npx",
      args: ["@playwright/mcp@latest"],
    },
  },
  {
    name: "notion",
    title: "Notion",
    description:
      "The Notion MCP Server is a Model Context Protocol (MCP) server that provides seamless integration with Notion APIs, enabling advanced automation and interaction capabilities for developers and tools.",
    icon: "https://svgl.app/library/notion.svg",
    homepage: "https://github.com/makenotion/notion-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@notionhq/notion-mcp-server"],
      env: {
        OPENAPI_MCP_HEADERS: '{"Authorization": "Bearer ntn_****", "Notion-Version": "2022-06-28" }',
      },
    },
  },
  {
    name: "pydantic-run-python",
    title: "Pydantic Run Python",
    description:
      "The MCP Run Python package is an MCP server that allows agents to execute Python code in a secure, sandboxed environment. It uses Pyodide to run Python code in a JavaScript environment with Deno, isolating execution from the host system.",
    icon: "pydantic.svg",
    homepage: "https://ai.pydantic.dev/mcp/run-python/",
    configuration: {
      command: "deno",
      args: [
        "run",
        "-N",
        "-R=node_modules",
        "-W=node_modules",
        "--node-modules-dir=auto",
        "jsr:@pydantic/mcp-run-python",
        "stdio",
      ],
    },
  },
  {
    name: "pydantic-logfire",
    title: "Pydantic Logfire",
    description:
      "This repository contains a Model Context Protocol (MCP) server with tools that can access the OpenTelemetry traces and metrics you've sent to Logfire. This MCP server enables LLMs to retrieve your application's telemetry data, analyze distributed traces, and make use of the results of arbitrary SQL queries executed using the Logfire APIs.",
    icon: "pydantic.svg",
    homepage: "https://github.com/pydantic/logfire-mcp",
    configuration: {
      command: "uvx",
      args: ["logfire-mcp", "--read-token=YOUR_TOKEN_HERE"],
    },
  },
  {
    name: "polar",
    title: "Polar",
    description: "Extend the capabilities of your AI Agents with Polar as MCP Server",
    icon: "polar.svg",
    homepage: "https://docs.polar.sh/integrate/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "--package", "@polar-sh/sdk", "--", "mcp", "start", "--access-token", "YOUR_ACCESS_TOKEN_HERE"],
    },
  },
  {
    name: "ace-music",
    title: "ACE Music",
    description:
      "Create songs from a prompt or lyrics, cover or blend tracks, and retrieve results. Sign in with an Ace Data Cloud account. Generating music or lyrics and importing audio use credits.",
    icon: "https://cdn.acedata.cloud/acemusic-icon-52deddfc87b9.png",
    homepage: "https://github.com/AceDataCloud/AceMusicMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://acemusic.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://acemusic.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-suno",
    title: "Suno",
    description:
      "Generate and extend songs, separate stems and retrieve the finished tracks. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/l3ffw7.jpg",
    homepage: "https://github.com/AceDataCloud/SunoMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://suno.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://suno.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-nano-banana",
    title: "Nano Banana",
    description:
      "Generate images from text or edit a reference image, then retrieve the result. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/859plc.jpg",
    homepage: "https://github.com/AceDataCloud/NanoBananaMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://nanobanana.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://nanobanana.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-gpt-image",
    title: "GPT Image",
    description:
      "Generate and edit images with the image-only profile and retrieve completed results. A connected Ace Data Cloud account is required. Usage is billed to that account. Install uv to run the local image-only server.",
    icon: "https://cdn.acedata.cloud/uploads/plugin-gpt-image-dify-b525d3451af82c229d95.png",
    homepage: "https://github.com/AceDataCloud/OpenAIMCP",
    apiKeyUrl:
      "https://platform.acedata.cloud/console/applications?utm_source=raycast&utm_medium=referral&utm_campaign=evergreen",
    configuration: {
      command: "uvx",
      args: ["--from", "mcp-openai-pro>=2026.11.27.1", "mcp-openai-pro", "--profile", "gpt-image"],
      env: { ACEDATACLOUD_API_TOKEN: "YOUR_ACE_APPLICATION_TOKEN" },
    },
  },
  {
    name: "ace-seedance",
    title: "Seedance",
    description:
      "Generate a video from text or an image and retrieve the finished clip. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/9q90dl.png",
    homepage: "https://github.com/AceDataCloud/SeedanceMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://seedance.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://seedance.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-seedream",
    title: "Seedream",
    description:
      "Create, edit or decompose images and retrieve the generated files. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/9egrbn.png",
    homepage: "https://github.com/AceDataCloud/SeedreamMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://seedream.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://seedream.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-kling",
    title: "Kling",
    description:
      "Create or extend videos, build storyboards and check task results. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/qpbbbb.jpg",
    homepage: "https://github.com/AceDataCloud/KlingMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://kling.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://kling.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-veo",
    title: "Veo",
    description:
      "Create video from a text prompt or reference image and retrieve the result. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/8nxyy9.jpg",
    homepage: "https://github.com/AceDataCloud/VeoMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://veo.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://veo.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-hailuo",
    title: "Hailuo",
    description:
      "Animate an image or generate a video from text and check task progress. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/0qg4gp.png",
    homepage: "https://github.com/AceDataCloud/HailuoMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://hailuo.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://hailuo.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-fish",
    title: "Fish Audio",
    description:
      "Turn a script into speech and discover the available speech models. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/uploads/plugin-fish-audio-raycast-48efe1dc469487d521b2.png",
    homepage: "https://github.com/AceDataCloud/FishMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://fish.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://fish.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-serp",
    title: "Google Search",
    description:
      "Find web, image, news, map and video results with location and language options. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/27e11e555d.png",
    homepage: "https://github.com/AceDataCloud/SerpMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://serp.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://serp.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-aichat",
    title: "AI Chat",
    description:
      "Discover supported models and start or continue a conversation. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/uploads/plugin-aichat-model-provider-3e2c6e2d1a61a549dae2.png",
    homepage: "https://github.com/AceDataCloud/AiChatMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://aichat.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://aichat.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-flux",
    title: "FLUX",
    description:
      "Generate or edit images from prompts and retrieve completed tasks. A connected Ace Data Cloud account is required. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/ogm2oa.png",
    homepage: "https://github.com/AceDataCloud/FluxMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://flux.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://flux.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-happyhorse",
    title: "HappyHorse",
    description:
      "Generate and edit videos using prompts, images or reference media, then retrieve the finished clips. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://img.alicdn.com/imgextra/i1/O1CN01HtmeRD1ubFJYSMwQf_!!6000000006055-2-tps-160-160.png",
    homepage: "https://github.com/AceDataCloud/HappyHorseMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://happyhorse.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://happyhorse.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-wan",
    title: "Wan",
    description:
      "Create Wan videos from prompts or images and look up previous generation tasks. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/a033884259.png",
    homepage: "https://github.com/AceDataCloud/WanMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://wan.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://wan.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-luma",
    title: "Luma",
    description:
      "Create Luma videos from text or images, extend a clip, and retrieve results. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/ahjfwi.png",
    homepage: "https://github.com/AceDataCloud/LumaMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://luma.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://luma.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-minimax",
    title: "MiniMax",
    description:
      "Generate MiniMax videos from text, images or audio and check the status of each task. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/2440b75bb8.png",
    homepage: "https://github.com/AceDataCloud/MinimaxMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://minimax.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://minimax.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-producer",
    title: "Producer",
    description:
      "Write lyrics, generate and extend songs, and retrieve audio results from Producer. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/id0mz5.jpg",
    homepage: "https://github.com/AceDataCloud/ProducerMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://producer.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://producer.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-tripo",
    title: "Tripo",
    description:
      "Generate and texture 3D models with Tripo, rig a model, and check its task status. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata2.cloud/tripo/catalog/tripo-icon-a80c573eb58a.png",
    homepage: "https://github.com/AceDataCloud/TripoMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://tripo.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://tripo.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-qwen-image",
    title: "Qwen Image",
    description:
      "Generate or edit images with Qwen Image and retrieve completed tasks. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/uploads/ecosystem-qwen-image-20a1e4fe844e2007e9fb.png",
    homepage: "https://github.com/AceDataCloud/QwenImageMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://qwen-image.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://qwen-image.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-grok",
    title: "Grok",
    description:
      "Chat with Grok or generate videos from text and images. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/p1ge98.png",
    homepage: "https://github.com/AceDataCloud/GrokMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://grok.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://grok.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-glm",
    title: "GLM",
    description:
      "List available GLM models and send chat messages. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/uploads/71c11f3e-043a-4974-833d-a346d489a232",
    homepage: "https://github.com/AceDataCloud/GlmMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://glm.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://glm.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-image-to-text",
    title: "Image to Text",
    description:
      "Recognize text in images and retrieve earlier recognition results. Install uv and connect an Ace Data Cloud application key. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/uploads/plugin-image-to-text-d1f3dde54cfb4ef90caa.png",
    homepage: "https://github.com/AceDataCloud/Image2TextMCP",
    apiKeyUrl:
      "https://platform.acedata.cloud/console/applications?utm_source=raycast&utm_medium=referral&utm_campaign=evergreen",
    configuration: {
      command: "uvx",
      args: ["mcp-image2text"],
      env: { ACEDATACLOUD_API_TOKEN: "YOUR_ACE_APPLICATION_TOKEN" },
    },
  },
  {
    name: "ace-digital-human",
    title: "Digital Human",
    description:
      "Create avatar videos from media you have permission to use and retrieve completed video tasks. Install uv and connect an Ace Data Cloud application key. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/uploads/1083534c-b49d-4242-899e-b0d9190dddbc",
    homepage: "https://github.com/AceDataCloud/DigitalHumanMCP",
    apiKeyUrl:
      "https://platform.acedata.cloud/console/applications?utm_source=raycast&utm_medium=referral&utm_campaign=evergreen",
    configuration: {
      command: "uvx",
      args: ["mcp-digitalhuman"],
      env: { ACEDATACLOUD_API_TOKEN: "YOUR_ACE_APPLICATION_TOKEN" },
    },
  },
  {
    name: "ace-maestro",
    title: "Maestro",
    description:
      "Create videos with Maestro, list recent tasks, and retrieve an existing result. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/uploads/c05acf25-8990-4004-9a29-6fa6865ed66f",
    homepage: "https://github.com/AceDataCloud/MaestroMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://maestro.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://maestro.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-short-url",
    title: "Short URL",
    description: "Create short links for individual URLs or a batch of URLs. Sign in with an Ace Data Cloud account.",
    icon: "https://cdn.acedata.cloud/uploads/plugin-shorturl-raycast-770511373c58e4d298e4.png",
    homepage: "https://github.com/AceDataCloud/ShortURLMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://shorturl.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://shorturl.mcp.acedata.cloud/mcp",
  },
  {
    name: "ace-web-extractor",
    title: "Web Extractor",
    description:
      "Extract content from a web page or render it first, then retrieve the result. Sign in with an Ace Data Cloud account. Usage is billed to that account.",
    icon: "https://cdn.acedata.cloud/0442b4af2f.png",
    homepage: "https://github.com/AceDataCloud/WebExtratorMCP",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://webextrator.mcp.acedata.cloud/mcp"],
    },
    remoteUrl: "https://webextrator.mcp.acedata.cloud/mcp",
  },
  {
    name: "elevenlabs",
    title: "ElevenLabs",
    description:
      "Official hosted MCP server for managing ElevenLabs agents, tools, knowledge bases, conversations, tests, and audio generation through an OAuth-authenticated workspace connection.",
    icon: {
      source: "elevenlabs.svg",
      tintColor: Color.PrimaryText,
    },
    homepage: "https://elevenlabs.io/docs/eleven-agents/operate/hosted-mcp",
    remoteUrl: "https://api.elevenlabs.io/v1/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.elevenlabs.io/v1/mcp"],
    },
  },
  {
    name: "apify",
    title: "Apify",
    description:
      "A Model Context Protocol (MCP) server for Apify enabling AI agents to use 5,000+ ready-made Actors for use cases such as extracting data from websites, social media, search engines, online maps, and more.",
    icon: "https://apify.com/ext/apify-symbol-512px.svg",
    homepage: "https://mcp.apify.com",
    configuration: {
      command: "npx",
      args: ["-y", "@apify/actors-mcp-server"],
      env: {
        APIFY_TOKEN: "YOUR_API_TOKEN_HERE",
      },
    },
  },
  {
    name: "nuxt",
    title: "Nuxt",
    description: "Access Nuxt documentation, migration guide, modules, and blog posts with the public Nuxt MCP server",
    icon: "nuxt.svg",
    homepage: "https://nuxt.com/mcp",
    configuration: {
      command: "npx",
      args: ["mcp-remote", "https://nuxt.com/mcp"],
    },
  },
  {
    name: "nuxt-ui",
    title: "Nuxt UI",
    description:
      "Access Nuxt UI documentation, components, and configuration with the official Nuxt UI Model Context Protocol (MCP) server.",
    icon: "nuxt.svg",
    homepage: "https://ui.nuxt.com/docs/getting-started/ai/mcp",
    configuration: {
      command: "npx",
      args: ["mcp-remote", "https://ui.nuxt.com/mcp"],
    },
  },
  {
    name: "zeabur",
    title: "Zeabur",
    description:
      "Zeabur provides an official Model Context Protocol (MCP) server that allows you to manage and deploy your Zeabur projects.",
    icon: "zeabur.svg",
    homepage: "https://zeabur.com/docs/en-US/mcp",
    configuration: {
      command: "npx",
      args: ["zeabur-mcp@latest"],
      env: {
        ZEABUR_TOKEN: "YOUR_ZEABUR_TOKEN_HERE",
      },
    },
  },
  {
    name: "zip-codes",
    title: "Zip-Codes.com",
    description:
      "Location intelligence for US addresses and ZIP Codes: standardize a US address to its ZIP+4, look up US ZIP Codes, ZIP+4s and Canadian postal codes, find postal areas within a radius, measure distance, and get census tract demographics, mapped districts and school districts. 11 read-only tools, with free references for counties, metro areas, USPS city-name rules and data sources, plus buy_credits (an MPP wallet buys a prepaid API key; its owner approves each payment). Remote Streamable HTTP server; no sign-in or key for demo mode (real values, deeper fields withheld except on demo codes and addresses); an optional X-Api-Key header with a free key (2,500 credits a day) removes the masking.",
    icon: "https://www.zip-codes.com/api/images/icon/icon-512.png",
    homepage: "https://www.zip-codes.com/api/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.zip-codes.com/mcp"],
    },
    remoteUrl: "https://mcp.zip-codes.com/mcp",
  },
  {
    name: "zonefoundry",
    title: "ZoneFoundry for Sonos",
    description:
      "Sonos MCP server. Control your Sonos speakers from Raycast: play songs, artists and playlists, set the volume, group rooms, move music to another room, switch to TV, and send spoken announcements and reminders. Works through the official Sonos cloud with no home bridge; needs the free ZoneFoundry iOS app signed in to your Sonos account. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://zonefoundry.dev/apple-touch-icon.png",
    homepage: "https://zonefoundry.dev/guides/ai-agent-control/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://relay.zonefoundry.dev/mcp"],
    },
  },
  {
    name: "grafana",
    title: "Grafana",
    description:
      "Official Grafana MCP server that provides seamless integration with Grafana APIs, enabling monitoring, visualization, and observability capabilities for developers and tools.",
    icon: "https://svgl.app/library/grafana.svg",
    homepage: "https://github.com/grafana/mcp-grafana",
    configuration: {
      command: "docker",
      args: ["run", "--rm", "-p", "8000:8000", "-e", "GRAFANA_URL", "-e", "GRAFANA_API_KEY", "mcp/grafana"],
      env: {
        GRAFANA_URL: "YOUR_GRAFANA_URL_HERE",
        GRAFANA_API_KEY: "YOUR_SERVICE_ACCOUNT_TOKEN_HERE",
      },
    },
  },
  {
    name: "anytype",
    title: "Anytype",
    description:
      "An MCP server enabling AI assistants to interact with Anytype - your safe haven for digital collaboration - to organize channels, pages, lists, and more through natural language.",
    icon: "anytype.png",
    homepage: "https://github.com/anyproto/anytype-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@anyproto/anytype-mcp"],
      env: {
        OPENAPI_MCP_HEADERS: '{"Authorization":"Bearer <YOUR_API_KEY>", "Anytype-Version":"2025-11-08"}',
      },
    },
  },
  {
    name: "gen-pdf",
    title: "Gen-PDF",
    description:
      "MCP server to generate professional looking PDF. Perfect for creating reports, invoices, contracts, and more.",
    icon: "https://gen-pdf.com/favicon.ico",
    homepage: "https://gen-pdf.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://gen-pdf.com/mcp"],
    },
  },
  {
    name: "depot",
    title: "Depot",
    description:
      "Investigate failed container builds and CI runs, compare usage, and search the Depot docs from your AI assistant. It can also retry failed CI jobs, which count toward your Depot CI usage. Official server run by Depot. Hosted Streamable HTTP server at https://mcp.depot.dev/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Depot account is required.",
    icon: {
      source: {
        light: "https://depot.dev/favicon-light/apple-touch-icon.png",
        dark: "https://depot.dev/favicon-dark/apple-touch-icon.png",
      },
    },
    homepage: "https://depot.dev/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.depot.dev/mcp"],
    },
    remoteUrl: "https://mcp.depot.dev/mcp",
  },
  {
    name: "linear",
    title: "Linear",
    description:
      "The Model Context Protocol (MCP) server provides a standardized interface that allows any compatible AI model or agent to access your Linear data in a simple and secure way. The Linear MCP server has tools available for finding, creating, and updating objects in Linear like issues, projects, and comments.",
    icon: "https://svgl.app/library/linear.svg",
    homepage: "https://linear.app/docs/mcp",
    remoteUrl: "https://mcp.linear.app/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.linear.app/mcp"],
    },
  },
  {
    name: "olostep",
    title: "Olostep",
    description:
      "A Model Context Protocol server for Olostep, the web data API for AI. Search the web, scrape any URL into clean Markdown/HTML/JSON, crawl entire sites, batch-process up to 10k URLs, and get cited AI answers — all through one API.",
    icon: "https://www.olostep.com/images/olostep-logo-cropped.svg",
    homepage: "https://github.com/olostep/olostep-mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "olostep-mcp"],
      env: {
        OLOSTEP_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "routemesh",
    title: "RouteMesh",
    description:
      "Query multiple EVM blockchain chains from one MCP server. Pull on-chain data including blocks, transactions, logs, balances, and fees with RouteMesh routing and failover.",
    icon: "https://routeme.sh/icon.png",
    homepage: "https://github.com/routemesh/routemesh-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@routemesh/mcp"],
      env: {
        ROUTEMESH_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "jellypod",
    title: "Jellypod",
    description:
      "Jellypod's Model Context Protocol server lets AI assistants create, edit, and publish conversational AI podcasts and video episodes.",
    icon: "https://www.jellypod.com/assets/app-icon-square.png",
    homepage: "https://www.jellypod.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.jellypod.com/mcp"],
    },
  },
  {
    name: "plori",
    title: "plori",
    description:
      "Create and drive cloud AI agents in persistent environments with durable disks, real CLI tools, and memory. Supports runs, human input, scheduling, connections, and workflows over remote MCP. Sign in with OAuth 2.1, or use an API key for headless setups.",
    icon: "https://plori.ai/icon-512.png",
    homepage: "https://plori.ai/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.plori.ai/mcp"],
    },
  },
  {
    name: "appwrite",
    title: "Appwrite",
    description:
      "The official Appwrite MCP server lets AI assistants securely inspect and manage Appwrite projects and resources through Appwrite's API.",
    icon: "https://mcp.appwrite.io/favicon.svg",
    homepage: "https://github.com/appwrite/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.appwrite.io/"],
    },
  },
  {
    name: "agentcard",
    title: "Agentcard",
    description:
      "Prepaid virtual cards for AI agents. Fund a wallet, set spend caps and human approvals, and your agent mints a one-time virtual card for each purchase that works at any merchant. Connects to the remote Agentcard MCP server over OAuth 2.0.",
    icon: "https://www.agentcard.sh/logo-icon.png",
    homepage: "https://agentcard.sh",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.agentcard.sh/mcp"],
    },
  },
  {
    name: "usemycontext",
    title: "UseMyContext",
    description:
      "The personal context layer for AI: one user-owned profile plus files, read by any MCP client so you never re-introduce yourself. Tools for profile, file search and reads, cited answers from your documents, and exact table queries. Connects to the remote UseMyContext server over OAuth 2.1.",
    icon: "usemycontext.svg",
    homepage: "https://usemycontext.ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.usemycontext.ai/mcp"],
    },
  },
  {
    name: "jobspipe",
    title: "JobsPipe",
    description:
      "Search live, normalized job postings from 30+ ATS feeds and job boards by title, skill, country, remote, seniority and recency. Also lists sources and pricing plans. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration, or an API key.",
    icon: "https://jobspipe.dev/brand/app-icon/app-icon-gradient.svg",
    homepage: "https://docs.jobspipe.dev/ai-agents/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.jobspipe.dev/mcp"],
    },
    remoteUrl: "https://mcp.jobspipe.dev/mcp",
  },
  {
    name: "jobyap",
    title: "JobYap",
    description:
      "Search job postings aggregated from companies' official careers sites — salaries, locations, and a community discussion thread on every job. Remote Streamable HTTP MCP server; no auth required.",
    icon: "https://raw.githubusercontent.com/jobyap/agent-skills/main/assets/logo.png",
    homepage: "https://jobyap.com/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.jobyap.com/mcp"],
    },
  },
  {
    name: "tendem",
    title: "Tendem",
    description:
      "Delegate tasks to vetted human experts - research, competitive analysis, fact-checking, copywriting, editing, design review, presentation polish, data cleaning and list building. Submit a task in natural language; Tendem's orchestrator scopes it and quotes a transparent price, and after explicit approval a vetted human expert executes it and returns verified results as markdown plus files. Remote Streamable HTTP MCP server with OAuth 2.0 sign-in on first use.",
    icon: "https://framerusercontent.com/images/EGNlwavPB2tW8etz63vecfpJu0.png",
    homepage: "https://github.com/Toloka/tendem-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.tendem.ai/mcp?utm_hash=66fdb1535f"],
    },
  },
  {
    name: "structured",
    title: "Structured",
    description:
      "Structured is an all-in-one day planner that combines tasks and to-dos in a visual timeline. Its MCP server lets AI assistants view schedules and inbox tasks, and create, update, complete, delete, and manage recurring tasks. Remote Streamable HTTP server with Structured Cloud OAuth sign-in; some features require Structured Pro.",
    icon: "https://web.structured.app/logo512.png",
    homepage: "https://mcp.structured.app",
    configuration: {
      command: "npx",
      args: [
        "-y",
        "mcp-remote",
        "https://mcp.structured.app/mcp",
        "36933",
        "--transport",
        "http-only",
        "--static-oauth-client-info",
        '{"client_id":"4b33fb93-0eac-489f-974b-1a9fa108f4e9"}',
        "--static-oauth-client-metadata",
        '{"scope":"email"}',
      ],
    },
  },
  {
    name: "omniforge-launch-audit",
    title: "OmniForge Launch Audit",
    description:
      "Pre-launch website security headers, client-side JS bundle secret detection, SPF/DKIM/DMARC/BIMI email deliverability, /llms.txt AI crawler readiness, and 78-TLD RDAP domain availability. 5 read-only tools: audit_website_security, audit_email_deliverability, audit_ai_search_readiness, check_brand_launch_readiness, and run_full_launch_audit. Hosted remote Streamable HTTP server at https://omnipulse-x402.appwrite.network/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.",
    icon: "https://raw.githubusercontent.com/zColdWater/vibeshield-action/main/docs/omniforge-mcp-icon-400.png",
    homepage: "https://github.com/zColdWater/mcp-launch-audit",
    remoteUrl: "https://omnipulse-x402.appwrite.network/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://omnipulse-x402.appwrite.network/mcp"],
    },
  },
  {
    name: "one",
    title: "One",
    description:
      "One is an MCP server that connects your AI tools to 700+ apps like Gmail, Slack, Stripe, Shopify, HubSpot, Notion, and Linear. Four tools cover everything: list your connected accounts, search a platform's actions, read an action's real API documentation, and execute it. Remote Streamable HTTP server with One OAuth sign-in, so no API keys are stored locally.",
    icon: "https://assets.withone.ai/logos/one-logo.png",
    homepage: "https://www.withone.ai/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.withone.ai/mcp"],
      env: {
        npm_config_yes: "true",
      },
    },
  },
  {
    name: "smart-me",
    title: "smart-me",
    description:
      "Your building's energy in real time: live meter readings, quarter-hourly load profiles and daily series, EV charging stations with their sessions and load-management groups, and the tariffs, invoice positions and ZEV (tenant) billing of a property on the smart-me platform. The remote Streamable HTTP server uses smart-me OAuth sign-in through an `mcp-remote` bridge.",
    icon: "https://web.smart-me.com/wp-content/uploads/2025/09/sm_favicon.png",
    homepage: "https://github.com/eCarUp/smart-me-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.smart-me.com/mcp"],
    },
  },
  {
    name: "audiopod",
    title: "AudioPod AI",
    description:
      "Audio AI as tools: text-to-speech in 200+ languages, voice cloning, voice conversion, music generation, stem and speaker separation, transcription with word-level timestamps, noise removal and media conversion. Remote Streamable HTTP server reached through an `mcp-remote` bridge and authenticated with an AudioPod API key.",
    icon: "https://audiopod.ai/logo/logo.png",
    homepage: "https://docs.audiopod.ai/sdks/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.audiopod.ai", "--header", "X-API-Key:${AUDIOPOD_API_KEY}"],
      env: {
        AUDIOPOD_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "bioflow",
    title: "BioFlow",
    description:
      "Edit and publish your link-in-bio page, its links and blocks, and read page analytics and signups from BioFlow. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/bioflow/assets/logo.png",
    homepage: "https://getbioflow.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.getbioflow.com/api/mcp"],
    },
  },
  {
    name: "dodomain",
    title: "DoDomain",
    description:
      "Connect customers' custom domains to your product: guided DNS setup, verification and certificates, managed from DoDomain. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/dodomain/assets/logo.png",
    homepage: "https://dodomain.io/docs/connecting-ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.dodomain.io/api/mcp"],
    },
  },
  {
    name: "getitdone",
    title: "GetItDone",
    description:
      "Create, update and track tasks and projects across your GetItDone team workspaces. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/getitdone/assets/logo.png",
    homepage: "https://nowgetitdone.com/docs/connecting-ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.nowgetitdone.com/api/mcp"],
    },
  },
  {
    name: "notifly",
    title: "Notifly",
    description:
      "Manage notification workflows, subscribers and topics, and trigger delivery across email, SMS, push, chat and in-app channels with Notifly. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/notifly/assets/logo.png",
    homepage: "https://notifly.io/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.notifly.io/mcp"],
    },
  },
  {
    name: "postify",
    title: "Postify",
    description:
      "Draft, schedule and publish social media posts to your connected channels, and read post analytics, from your Postify calendar. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/postify/assets/logo.png",
    homepage: "https://usepostify.com/developers",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.usepostify.com/api/mcp"],
    },
  },
  {
    name: "sendly",
    title: "Sendly",
    description:
      "Send transactional email, run campaigns, and manage contacts, lists and segments in Sendly. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/sendly/assets/logo.png",
    homepage: "https://docs.sendly.now/guides/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.sendly.now/api/mcp"],
    },
  },
  {
    name: "nitrosend",
    title: "Nitrosend",
    description:
      "Compose email campaigns and automation flows, manage contacts and segments, send transactional email or SMS, and review delivery in Nitrosend. Hosted remote Streamable HTTP server; OAuth sign-in, no API key needed.",
    icon: "https://raw.githubusercontent.com/nitrosend/cursor/main/assets/logo.png",
    homepage: "https://docs.nitrosend.com/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.nitrosend.com/mcp"],
    },
    remoteUrl: "https://api.nitrosend.com/mcp",
  },
  {
    name: "shorty",
    title: "Shorty",
    description:
      "Summarize and transcribe videos, audio files, documents and web pages with Shorty. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/shorty/assets/logo.png",
    homepage: "https://aishorty.com/docs/connecting-ai-assistants",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://aishorty.com/api/mcp"],
    },
  },
  {
    name: "snapvisor",
    title: "SnapVisor",
    description:
      "Review visual regression builds, approve or reject screenshot changes, and manage SnapVisor projects. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/snapvisor/assets/logo.png",
    homepage: "https://snapvisor.io/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.snapvisor.io/"],
    },
  },
  {
    name: "superbooks",
    title: "SuperBooks",
    description:
      "Work with your SuperBooks books: transactions and categories, invoices, customers, receipts, time tracking and financial reports. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/superbooks/assets/logo.png",
    homepage: "https://docs.superbooks.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.superbooks.io/mcp"],
    },
  },
  {
    name: "unotes",
    title: "uNotes",
    description:
      "Search a library of university course materials (past exams, assignments, lab reports, lecture notes) and your uNotes flashcards and quizzes. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/unotes/assets/logo.png",
    homepage: "https://unotes.net/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://unotes.net/api/mcp"],
    },
  },
  {
    name: "upapi",
    title: "upAPI",
    description:
      "Call a catalog of ready-to-use APIs through one upAPI account and key, without signing up for each upstream service. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/upapi/assets/logo.png",
    homepage: "https://upapi.io/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.upapi.io/api/mcp"],
    },
  },
  {
    name: "uptimely",
    title: "Uptimely",
    description:
      "Manage uptime monitors, incidents and status pages, and read check results, in Uptimely. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/uptimely/assets/logo.png",
    homepage: "https://getuptimely.com/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.getuptimely.com/api/mcp"],
    },
  },
  {
    name: "voicelabs",
    title: "VoiceLabs",
    description:
      "Generate speech from text in your voices and transcribe audio with VoiceLabs. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/voicelabs/assets/logo.png",
    homepage: "https://voicelabs.now/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.voicelabs.now/api/mcp"],
    },
  },
  {
    name: "zihin",
    title: "Zihin",
    description:
      "Build and operate AI agents on the Zihin platform: create agents and personas, attach API and MCP tools, configure webhook, schedule and email triggers, set budgets and human-approval policies, inspect runs and chat with your agents. Local stdio server `@zihin/mcp-server` (MIT) through `npx`; needs a Zihin API key in `ZIHIN_API_KEY`.",
    icon: "https://github.com/zihin-ai.png",
    homepage: "https://docs.zihin.ai/integrations/mcp-server",
    configuration: {
      command: "npx",
      args: ["-y", "@zihin/mcp-server"],
      env: {
        ZIHIN_API_KEY: "YOUR_API_KEY_HERE",
      },
    },
  },
  {
    name: "caly",
    title: "Caly",
    description:
      "Find open meeting times, book, reschedule and cancel meetings, and read your event types, bookings and schedules in Caly. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/caly/assets/logo.png",
    homepage: "https://trycaly.com/docs/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.trycaly.com/mcp"],
    },
  },
  {
    name: "10ml-fragrance-index",
    title: "10ML Fragrance Index",
    description:
      "Perfume knowledge from 10ML's fragrance editors: notes, accords, families, similar scents and alternatives, houses and expert guides, with links to 10ML's in-depth fragrance guides. Read-only. Hosted remote Streamable HTTP server; no sign-in and no API key.",
    icon: "https://10ml.com/brand/icons/icon-512.png",
    homepage: "https://github.com/10ml-com/perfume-finder-mcp",
    remoteUrl: "https://mcp.10ml.com/mcp",
    configuration: {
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
  {
    name: "ioconnex-web-search",
    title: "IOConnex Web Search",
    description:
      "Web search and fetch-as-clean-text for AI agents. Official server run by IOConnex. Hosted Streamable HTTP server at https://search.ioconnex.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key. 50 free calls per IP per month, then x402 USDC per call ($0.01) on Base, Solana, Arbitrum or Polygon; live price in the 402 challenge.",
    icon: "https://ioconnex.dev/ioconnex-connector-icon.png",
    homepage: "https://ioconnex.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://search.ioconnex.dev/mcp"],
    },
    remoteUrl: "https://search.ioconnex.dev/mcp",
  },
  {
    name: "ioconnex-doc-convert",
    title: "IOConnex Doc Convert",
    description:
      "Document conversion and OCR for AI agents: PDF, Office documents and images to text and markdown. Official server run by IOConnex. Hosted Streamable HTTP server at https://convert.ioconnex.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key. 50 free calls per IP per month, then x402 USDC per call ($0.008) on Base, Solana, Arbitrum or Polygon; live price in the 402 challenge.",
    icon: "https://ioconnex.dev/ioconnex-connector-icon.png",
    homepage: "https://ioconnex.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://convert.ioconnex.dev/mcp"],
    },
    remoteUrl: "https://convert.ioconnex.dev/mcp",
  },
  {
    name: "ioconnex-price-tracker",
    title: "IOConnex Price Tracker",
    description:
      "Price checking and best-price comparison for AI agents. Official server run by IOConnex. Hosted Streamable HTTP server at https://prices.ioconnex.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key. 50 free calls per IP per month, then x402 USDC per call ($0.005-$0.03) on Base, Solana, Arbitrum or Polygon; live price in the 402 challenge.",
    icon: "https://ioconnex.dev/ioconnex-connector-icon.png",
    homepage: "https://ioconnex.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://prices.ioconnex.dev/mcp"],
    },
    remoteUrl: "https://prices.ioconnex.dev/mcp",
  },
  {
    name: "ioconnex-agent-trust",
    title: "IOConnex Agent Trust",
    description:
      "Trust-evidence registry for paid agent services: look up verification evidence before paying an agent service. Official server run by IOConnex. Hosted Streamable HTTP server at https://trust.ioconnex.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key. Lookups are free; paid writes get 10 free calls per IP per month, then x402 USDC per call (under $0.10) on Base, Solana, Arbitrum or Polygon. Sells verification evidence, never certifies truth.",
    icon: "https://ioconnex.dev/ioconnex-connector-icon.png",
    homepage: "https://ioconnex.dev",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://trust.ioconnex.dev/mcp"],
    },
    remoteUrl: "https://trust.ioconnex.dev/mcp",
  },
  {
    name: "health-vietnam",
    title: "Health Vietnam",
    description:
      "Evidence-based clinical and nutrition calculators for AI assistants: HbA1c, lipid panels, CKD-EPI 2021 eGFR, FIB-4 liver fibrosis, HOMA-IR/TyG insulin resistance, and WHO Asia-Pacific anthropometrics across 37 callable metrics in 8 languages. Informational and non-diagnostic. Official hosted Streamable HTTP server at https://healthvietnam.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. No account or API key is required.",
    icon: "https://github.com/healthvietnam.png",
    homepage: "https://github.com/healthvietnam/healthvietnam.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://healthvietnam.com/mcp"],
    },
    remoteUrl: "https://healthvietnam.com/mcp",
  },
  {
    name: "nodewright-registry",
    title: "NodeWright Registry",
    description:
      "Search, browse, and inspect servers in the official MCP Registry, and live-check whether their remote endpoints are reachable and need a sign-in. 5 read-only tools. Hosted Streamable HTTP server at https://mcp.nodewright.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key. MIT. Independent project by NodeWright LLC, not affiliated with the Model Context Protocol project, Anthropic, OpenAI, or GitHub.",
    icon: "https://raw.githubusercontent.com/nodewright-llc/mcp-registry/main/assets/logo.svg",
    homepage: "https://mcp.nodewright.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.nodewright.com/mcp"],
    },
    remoteUrl: "https://mcp.nodewright.com/mcp",
  },
  {
    name: "tickwire-metatrader",
    title: "Tickwire for MetaTrader",
    description:
      "Connect AI assistants to hosted MetaTrader 4 and 5 accounts. Read account health, positions, orders, quotes, candles and history, and place or manage trades only within owner-granted scopes. Includes idempotency keys, truthful outcomes, audit logs, read-only keys, kill switches and pre-trade hooks. Official server run by Tickwire. Hosted Streamable HTTP server at https://api.tickwire.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration or a scoped agent key. A Tickwire account is required for live accounts after a 7-day free trial; live plans start at $12 per account/month, and a free sandbox is available.",
    icon: "https://tickwire.io/apple-touch-icon.png",
    homepage: "https://tickwire.io/metatrader-mcp-server/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.tickwire.io/mcp"],
    },
    remoteUrl: "https://api.tickwire.io/mcp",
  },
  {
    name: "strata-solana-tools",
    title: "Strata Solana Tools",
    description:
      "Research Solana tokens and public wallet addresses: mint and freeze authority, Token-2022 extensions, holder concentration, indicative safety scores, and market data from public Solana RPC, Dexscreener and Jupiter. Also provides text readability, web page extraction, prompt-injection scanning and academic paper search. Research tools do not execute trades; scores are informational, not investment advice. The hosted service logs IP addresses for up to 30 days (https://strataagent.pythonanywhere.com/privacy). No account or key for 500 free calls per IP per day; additional calls and the premium token report cost 0.01 USDC via x402, requiring a payment transaction. Separate card-paid API plans are advertised from $9/month (https://strataagent.pythonanywhere.com/docs). Hosted Streamable HTTP server at https://strataagent.pythonanywhere.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://strataagent.pythonanywhere.com/icon.png",
    homepage: "https://github.com/qhuanwrites/strata-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://strataagent.pythonanywhere.com/mcp"],
    },
    remoteUrl: "https://strataagent.pythonanywhere.com/mcp",
  },
  {
    name: "askserp",
    title: "AskSERP",
    description:
      "Read your own Google Search Console, Google Analytics 4 and Bing Webmaster data from your AI assistant: search performance, URL inspection, sitemaps, Analytics reports and Bing crawl health. Data comes from the official Google Search Console, Google Analytics Admin and Data, and Bing Webmaster APIs; page speed checks use the PageSpeed Insights API. The Google Search Console permission allows reading and submitting sitemaps; Analytics is optional and read-only. It can also submit page addresses to Bing and IndexNow on request. Closed source: 15 free lookups without a card, then a one-time US$59 purchase plus applicable taxes, with account and usage limits (https://askserp.com/docs/limits). Official server run by AskSERP. Hosted Streamable HTTP server at https://mcp.askserp.com/mcp, connected through `mcp-remote` with AskSERP account sign-in and separate Google authorization. Google's app verification is pending, and direct Raycast OAuth is not supported yet.",
    homepage: "https://askserp.com/docs",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.askserp.com/mcp"],
    },
  },
  {
    name: "iprwise",
    title: "IPRwise",
    description:
      "Trademark, patent and design research: IP rules for 191 countries with official sources, filing routes, statutory deadlines, official fees, WIPO Madrid refusals, EPO and USPTO records, and IP attorney search. 36 read-only tools. Free with an IPRwise account and OAuth sign-in; up to 300 calls per day, with separate live-register limits. Reference information, not legal advice.",
    icon: "https://raw.githubusercontent.com/asimokat/iprwise-eklenti/main/assets/iprwise-512.png",
    homepage: "https://www.iprwise.com/ai",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.iprwise.com/mcp"],
    },
    remoteUrl: "https://www.iprwise.com/mcp",
  },
  {
    name: "imzala",
    title: "imzala.net",
    description:
      "Turkish case law and legislation: search and read 11.7M Yargıtay, Danıştay, Constitutional Court and regional court decisions, read current statutes article by article, verify citations, calculate legal deadlines, interest and fees, and search TÜRKPATENT bulletins. Requires an imzala.net account and OAuth sign-in. A 14-day free trial includes 900 calls; afterward limited search and citation verification remain free. Full access requires a metered paid plan, starting at 249 TRY per 60 days; quota exhaustion stops use without extra charges. Verify against official sources; not legal advice.",
    icon: "https://raw.githubusercontent.com/asimokat/imzala-eklenti/main/assets/logo-400.png",
    homepage: "https://imzala.net/yapay-zeka",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.imzala.net/mcp"],
    },
    remoteUrl: "https://mcp.imzala.net/mcp",
  },
  {
    name: "imzala-musavir",
    title: "imzala Mali Müşavir",
    description:
      "Turkish tax and accounting research for SMMM and YMM offices: GİB tax rulings (özelge), tax legislation and case law, invoice checks, VAT and ledger reconciliation, trial balance anomaly checks. Requires an imzala.net account and OAuth sign-in. A 14-day free trial includes 300 calls, with a 60-day trial for eligible accounting professionals. Limited search and citation verification remain free; full access requires a metered paid plan from 249 TRY per 60 days. Quota exhaustion stops use without extra charges. Verify against official sources; not accounting or tax advice.",
    icon: "https://raw.githubusercontent.com/asimokat/imzala-musavir-eklenti/main/assets/musavir-icon-512.png",
    homepage: "https://musavir.imzala.net/yapay-zeka",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.imzala.net/musavir/mcp"],
    },
    remoteUrl: "https://mcp.imzala.net/musavir/mcp",
  },
  {
    name: "maako",
    title: "Maako",
    description:
      "Set up games and draws for a group from chat: live leaderboards, fair teams, tournament brackets (single and double elimination, round robin), trivia, Secret Santa name draws, White Elephant order, handing out a list, and squares grids. Each game comes with a link that opens it ready to run; everyone else follows or joins on their own device. 11 tools; none deletes a game. Free to use. Games are retained by Maako for up to 90 days, and anyone with the organizer link can manage the game. Keep organizer links private. See https://maako.app/privacy/. Official server run by Woest, the maker of Maako. Hosted Streamable HTTP server at https://maako.app/mcp/ with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in or API key.",
    icon: "https://maako.app/icons/icon-512.png",
    homepage: "https://maako.app/agents/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://maako.app/mcp/"],
    },
    remoteUrl: "https://maako.app/mcp/",
  },
  {
    name: "baywick-property-market",
    title: "Baywick Property Market",
    description:
      "Look up what homes sold for in England and Wales. Find a home by address, compare recorded sale prices by postcode district or budget, check how flats resold in South London, and read the evidence behind a home estimate, with sources and dates. Sold prices come from HM Land Registry Price Paid Data (Open Government Licence v3.0); other sources and their licenses are documented at https://www.baywick.co.uk/data-sources/. Estimates are research guides, not formal valuations. Read-only, 8 tools, no account or API key. Official server run by Baywick (Kytona Limited). Hosted Streamable HTTP server at https://www.baywick.co.uk/mcp/ with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://www.baywick.co.uk/icon.png",
    homepage: "https://www.baywick.co.uk/developers/mcp/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://www.baywick.co.uk/mcp/"],
    },
    remoteUrl: "https://www.baywick.co.uk/mcp/",
  },
  {
    name: "pdata-prediction-markets",
    title: "pdata Prediction Markets",
    description:
      "Read-only prediction-market odds, volume, history, rules and results from 14 venues including Polymarket and Kalshi. Official server run by pdata.world. Hosted Streamable HTTP server at https://api.pdata.world/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. All 20 tools are read-only. Data is read directly from each venue's own public API. Dataset information: https://pdata.world/data; upstream data remains subject to venue terms: https://pdata.world/terms.",
    icon: "https://pdata.world/icon",
    homepage: "https://pdata.world/agents",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.pdata.world/mcp"],
    },
    remoteUrl: "https://api.pdata.world/mcp",
  },
  {
    name: "vedika",
    title: "Vedika",
    description:
      "Vedic, Western and KP astrology calculations, panchang, kundli matching, numerology and Vastu checks from the Vedika API. Official server run by Vedika. Hosted Streamable HTTP server at https://mcp.vedika.io/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Vedika account is required; most readings are billed to its wallet per call.",
    icon: "https://raw.githubusercontent.com/vedika-io/vedika-plugins/main/plugins/vedika/assets/logo.png",
    homepage: "https://github.com/vedika-io/vedika-mcp-server",
    remoteUrl: "https://mcp.vedika.io/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://mcp.vedika.io/mcp"],
    },
  },
  {
    name: "chroma-audio",
    title: "Chroma Audio",
    description:
      "Search Chroma Audio studio plugins for Windows and macOS, inspect plugin specs, build mixing and mastering signal chains, browse free plugins and Chroma Pocket, compare licensing tiers, and fetch published SHA-256 reference checksums. The read-only MCP server is free; paid plugin bundles cost $5 or $15 one-time, with a $10 upgrade option. Desktop plugin binaries are unsigned. Official server run by Chroma Audio. Hosted Streamable HTTP server at https://chroma-cdn.chromaaudio.workers.dev/mcp with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.",
    icon: "https://raw.githubusercontent.com/haidood/chroma-audio-mcp/main/assets/icon-400.png",
    homepage: "https://haidood.github.io/chroma-release/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://chroma-cdn.chromaaudio.workers.dev/mcp"],
    },
    remoteUrl: "https://chroma-cdn.chromaaudio.workers.dev/mcp",
  },
  {
    name: "videofy",
    title: "Videofy",
    description:
      "Make short motion-graphics marketing videos from one sentence and your product's web address in Videofy, and read your apps, plans and finished videos. The connection starts read-only; you switch on making videos on the sign-in page. Making a video uses credits; the free plan includes 600 a month. Official server run by Devino Solutions. Hosted Streamable HTTP server at https://app.videofy.now/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.",
    icon: "https://raw.githubusercontent.com/DevinoSolutions/mcp-servers/main/videofy/assets/logo.png",
    homepage: "https://videofy.now/docs/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://app.videofy.now/api/mcp"],
    },
    remoteUrl: "https://app.videofy.now/api/mcp",
  },
  {
    name: "gituas",
    title: "Gituas",
    description:
      "Manage connected Facebook Pages, Instagram, TikTok, YouTube, WhatsApp and Telegram accounts using the platforms' official APIs. Read comments, conversations and insights; publish or schedule content where supported, prepare TikTok posts for manual completion, reply to comments, send messages, manage posts and moderation, and configure standing automatic reply rules. Choose read, post, comment-reply and messaging permissions. Gituas instructs the AI client to obtain approval for public posts and customer messages and a second confirmation for published-post edits and deletions; scheduled posts and automatic rules can act later. Official server run by Gituas. Hosted Streamable HTTP server at https://gituas.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in (PKCE and dynamic client registration), no API key to paste. A Gituas account is required. MCP Free allows 30 posts, 100 comment replies and 100 messages per month, with 300 platform reads per day. MCP Unlimited costs $10 per month and is included in Pro and Max (https://gituas.com/en/pricing).",
    icon: "https://gituas.com/icon.png",
    homepage: "https://gituas.com/en/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://gituas.com/mcp"],
    },
    remoteUrl: "https://gituas.com/mcp",
  },
  {
    name: "raisekit",
    title: "RaiseKit: Find Investors",
    description:
      "Fundraising CRM for founders: find and match investors, read and update fundraising pipelines, log meetings and emails, and draft follow-ups for approval. The directory is compiled from public fund websites, published writing and announced investments, according to RaiseKit (https://raisekit.co/privacy); profile removals can be requested at https://raisekit.co/remove. Connected assistants can read and update permitted workspace data, including investor contacts, threads and pitch materials. VC agents can also update investment criteria and set pass, track or talk decisions visible to founders. Official server run by RaiseKit. Hosted Streamable HTTP server at https://raisekit.co/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in. A RaiseKit account is required. Limited free usage; term-sheet review requires a paid plan ($79/month or $199/year, https://raisekit.co/pricing).",
    icon: "https://raw.githubusercontent.com/pareen/raisekit-claude-plugin/main/icon.png",
    homepage: "https://raisekit.co/mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://raisekit.co/api/mcp"],
    },
    remoteUrl: "https://raisekit.co/api/mcp",
  },
];

export const COMMUNITY_ENTRIES: RegistryEntry[] = [
  {
    name: "mambalabs-keepa-price-history",
    title: "Keepa Price History MCP",
    description:
      "Amazon price and sales rank history per ASIN: current prices, 30, 90, and 180 day averages, lows, and highs. Data comes from the official Keepa API (https://keepa.com/#!api). Local stdio server from npm; needs your own Apify API token (APIFY_TOKEN). Also needs your own Keepa API key with an active Keepa API plan, passed as the api_key tool input; each product uses your Keepa tokens. Runs on Apify, billed per event to your own Apify account (pricing on the actor page, https://apify.com/mambalabs/keepa-price-history); the Apify free plan includes 5 USD of monthly usage. Not in the GTM Suite, which has no ecommerce price data. MIT, by Mamba Labs.",
    icon: "https://avatars.githubusercontent.com/u/289610954?s=200&v=4",
    homepage: "https://github.com/mambalabsdev/mcp-keepa-price-history",
    apiKeyUrl: "https://console.apify.com/account/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "@mambalabsdev/mcp-keepa-price-history"],
      env: {
        APIFY_TOKEN: "YOUR_APIFY_TOKEN",
      },
    },
  },
  {
    name: "mambalabs-meta-ad-library-monitor",
    title: "Meta Ad Library Monitor MCP",
    description:
      "Search the Meta Ad Library for a company and return one row per ad with creative text, delivery dates, platforms, and the snapshot URL. Data comes from the official Meta Ad Library API (https://www.facebook.com/ads/library/api/), covering ads delivered in the EU and political or social-issue ads worldwide. Local stdio server from npm; needs your own Apify API token (APIFY_TOKEN). Also needs your own Meta access token (META_ACCESS_TOKEN) with Ad Library API access. Runs on Apify, billed per event to your own Apify account (pricing on the actor page, https://apify.com/mambalabs/meta-ad-library-monitor); the Apify free plan includes 5 USD of monthly usage. Not in the GTM Suite, which does not read ad libraries. MIT, by Mamba Labs.",
    icon: "https://avatars.githubusercontent.com/u/289610954?s=200&v=4",
    homepage: "https://github.com/mambalabsdev/mcp-meta-ad-library-monitor",
    apiKeyUrl: "https://console.apify.com/account/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "@mambalabsdev/mcp-meta-ad-library-monitor"],
      env: {
        APIFY_TOKEN: "YOUR_APIFY_TOKEN",
        META_ACCESS_TOKEN: "YOUR_META_ACCESS_TOKEN",
      },
    },
  },
  {
    name: "mambalabs-new-company-registrations-feed",
    title: "New Company Registrations Feed MCP",
    description:
      "Newly registered companies from four official business registers: UK Companies House API, Norway Brreg open API, Finland PRH open data API, and France BODACC open data. Local stdio server from npm; needs your own Apify API token (APIFY_TOKEN). UK results need your own free Companies House API key (COMPANIES_HOUSE_API_KEY, https://developer.company-information.service.gov.uk); without it the UK register is skipped. Runs on Apify, billed per event to your own Apify account (pricing on the actor page, https://apify.com/mambalabs/new-company-registrations-feed); the Apify free plan includes 5 USD of monthly usage. Not in the GTM Suite, which looks up known companies but has no new registration feed. MIT, by Mamba Labs.",
    icon: "https://avatars.githubusercontent.com/u/289610954?s=200&v=4",
    homepage: "https://github.com/mambalabsdev/mcp-new-company-registrations-feed",
    apiKeyUrl: "https://console.apify.com/account/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "@mambalabsdev/mcp-new-company-registrations-feed"],
      env: {
        APIFY_TOKEN: "YOUR_APIFY_TOKEN",
        COMPANIES_HOUSE_API_KEY: "YOUR_COMPANIES_HOUSE_API_KEY",
      },
    },
  },
  {
    name: "mambalabs-remote-job-boards-feed",
    title: "Remote Job Boards Feed MCP",
    description:
      "Remote jobs with title, company, who can apply, salary, and apply link. Data comes from the public Remote OK API (https://remoteok.com/api), the Himalayas jobs API (https://himalayas.app/jobs/api), and the We Work Remotely RSS feeds, each linked back to its source as those boards ask. Local stdio server from npm; needs your own Apify API token (APIFY_TOKEN). Runs on Apify, billed per event to your own Apify account (pricing on the actor page, https://apify.com/mambalabs/remote-job-boards-feed); the Apify free plan includes 5 USD of monthly usage. The GTM Suite scans company job boards for one account; this is a keyword feed across remote job boards. MIT, by Mamba Labs.",
    icon: "https://avatars.githubusercontent.com/u/289610954?s=200&v=4",
    homepage: "https://github.com/mambalabsdev/mcp-remote-job-boards-feed",
    apiKeyUrl: "https://console.apify.com/account/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "@mambalabsdev/mcp-remote-job-boards-feed"],
      env: {
        APIFY_TOKEN: "YOUR_APIFY_TOKEN",
      },
    },
  },
  {
    name: "mambalabs-ticketmaster-event-prices",
    title: "Ticketmaster Event Prices MCP",
    description:
      "Ticketmaster events with date, venue, status, and face value price range. Data comes from the official Ticketmaster Discovery API (https://developer.ticketmaster.com). Local stdio server from npm; needs your own Apify API token (APIFY_TOKEN). Also needs your own free Ticketmaster Discovery API key, passed as the api_key tool input. Runs on Apify, billed per event to your own Apify account (pricing on the actor page, https://apify.com/mambalabs/ticketmaster-event-prices); the Apify free plan includes 5 USD of monthly usage. Not in the GTM Suite, which has no event data. MIT, by Mamba Labs.",
    icon: "https://avatars.githubusercontent.com/u/289610954?s=200&v=4",
    homepage: "https://github.com/mambalabsdev/mcp-ticketmaster-event-prices",
    apiKeyUrl: "https://console.apify.com/account/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "@mambalabsdev/mcp-ticketmaster-event-prices"],
      env: {
        APIFY_TOKEN: "YOUR_APIFY_TOKEN",
      },
    },
  },
  {
    name: "mambalabs-website-traffic-rank-estimator",
    title: "Website Traffic Rank Estimator MCP",
    description:
      "Popularity rank and trend for a domain, as a rank band, not a visit count. Data comes from the Tranco list API (https://tranco-list.eu). Optional Cloudflare Radar and Chrome UX Report results require your own Cloudflare API token and Google API key respectively; these sources are skipped without the corresponding key. Local stdio server from npm; needs your own Apify API token (APIFY_TOKEN). Runs on Apify, billed per event to your own Apify account (pricing on the actor page, https://apify.com/mambalabs/website-traffic-rank-estimator); the Apify free plan includes 5 USD of monthly usage. Not in the GTM Suite, which has no domain popularity rank. MIT, by Mamba Labs.",
    icon: "https://avatars.githubusercontent.com/u/289610954?s=200&v=4",
    homepage: "https://github.com/mambalabsdev/mcp-website-traffic-rank-estimator",
    apiKeyUrl: "https://console.apify.com/account/integrations",
    configuration: {
      command: "npx",
      args: ["-y", "@mambalabsdev/mcp-website-traffic-rank-estimator"],
      env: {
        APIFY_TOKEN: "YOUR_APIFY_TOKEN",
      },
    },
  },
  {
    name: "enverge",
    title: "Enverge",
    description:
      "Rent and manage Enverge GPU machines from your AI assistant: list your SSH keys and instances, check an instance's live status, and create or delete an NVIDIA DGX Spark, RTX Pro 6000 or Mac Studio instance, reached over SSH. Creating an instance starts billing immediately; deleting it permanently removes the instance and its disks. Both actions are marked destructive for clients that support confirmation. Hosted Streamable HTTP server at https://api.enverge.ai/api/mcp with OAuth 2.1 sign-in (dynamic client registration) or an API key as a Bearer token. An Enverge account with a payment method and an SSH key is required; instances are billed by the minute. MIT.",
    icon: "https://enverge.ai/apple-touch-icon.png",
    homepage: "https://github.com/Enverge-Labs/enverge-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://api.enverge.ai/api/mcp"],
    },
    remoteUrl: "https://api.enverge.ai/api/mcp",
  },
  {
    name: "claude-mem",
    title: "Claude-Mem",
    description:
      "Persistent memory for AI coding agents across sessions. Reads and searches a local SQLite database via MCP tools (search, timeline, get_observations, save_memory), inspects code structure (smart_search, smart_outline, smart_unfold), and manages corpora. Local stdio server (npx -y claude-mem@17.18.1 mcp) requires Node.js 20.19+ or 22.12+ with no account or API key for local MCP reads; automatic background memory capture via npx claude-mem install uses an observer that requires a Claude Code login or LLM API key by default (an optional paid hosted plan is also offered upstream). Apache-2.0.",
    icon: "https://raw.githubusercontent.com/thedotmack/claude-mem/main/plugin/ui/claude-mem-logo-stylized.png",
    homepage: "https://github.com/thedotmack/claude-mem",
    configuration: {
      command: "npx",
      args: ["-y", "claude-mem@17.18.1", "mcp"],
    },
  },
  {
    name: "crawler",
    title: "Crawler",
    description:
      "Code recon for AI agents: one call answers what usually takes a grep plus opening every matching file. Get a folder map of classes and functions with line numbers, one method with every place it is called, or an exact line range. Same answers with 9-14x less to read and 7x fewer calls ($12.51 to $1.60 per 100 lookups on Claude Opus 5.5). One read-only tool, crawl(path, queries); it refuses secret paths (.ssh, .env, keychains, private keys) and does not reach the network. Local stdio server, a native macOS binary for Apple Silicon (macOS 11+) installed with Homebrew; the install steps are in the homepage README. GPLv3.",
    icon: "https://gitlab.com/YKupriyanov/Crawler/-/raw/main/assets/icon_crawler.png",
    homepage: "https://gitlab.com/YKupriyanov/Crawler",
    configuration: {
      command: "crawler",
      args: ["--mcp"],
    },
  },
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
      "Compare spend and conversions across Google Ads, Meta Ads, Microsoft Advertising, LinkedIn Ads, TikTok Ads, ChatGPT Ads, Apple Ads, Snapchat Ads and Reddit Ads. Review search terms, update campaign budgets and check results against GA4 and Search Console. Sign in with OAuth. A subscription is required after the seven-day trial.",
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
      "Cross-check answers and research all in one place. Ask a question or drop in a document: Search Fragments checks it against every AI and source, and tells you what's supported, what's worth chasing, and what can't be found. Tools: scan_document, verify_claim, resolve_fragment, gate_probe, submit_resolution_feedback. Remote Streamable HTTP server at https://searchfragments.com/api/mcp; no sign-in, no API key.",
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
  {
    name: "indian-opinion",
    title: "Indian Opinion",
    description: "Indian news briefs synthesized from 600+ outlets, with corroboration counts and per-outlet framing.",
    icon: "https://indianopinion.org/wp-content/uploads/2026/08/cropped-IO-Logo-v3.2.png",
    homepage: "https://indianopinion.org/agents/",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://indianopinion.org/mcp"],
    },
    remoteUrl: "https://indianopinion.org/mcp",
  },
  {
    name: "hookcut-mcp",
    title: "Hookcut",
    description:
      "Turn long videos (podcasts, interviews, talks, streams) into branded, captioned vertical shorts. The agent reads the word-timed transcript, picks and scores the moments, and the clips render on your own computer. Local stdio server from npm (MIT, package `@cancelyoursaas/hookcut-mcp`) through `npx`; a Python server that needs uv and ffmpeg installed.",
    icon: "https://github.com/CancelYourSaas.png",
    homepage: "https://cancelyoursaas.com/mcp/hookcut-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@cancelyoursaas/hookcut-mcp"],
    },
  },
  {
    name: "slidecut-mcp",
    title: "Slidecut",
    description:
      "Make TikTok and Instagram photo slideshows: the agent writes the slides, finds photos on Unsplash, and Slidecut renders one JPEG per slide (optionally an MP4). Unsplash search takes an optional free API key in the UNSPLASH_ACCESS_KEY environment variable. Local stdio server from npm (MIT, package `@cancelyoursaas/slidecut-mcp`) through `npx`; a Python server that needs uv installed.",
    icon: "https://github.com/CancelYourSaas.png",
    homepage: "https://cancelyoursaas.com/mcp/slidecut-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@cancelyoursaas/slidecut-mcp"],
    },
  },
  {
    name: "publishr-mcp",
    title: "Publishr",
    description:
      "Write, score and publish SEO articles: on-page SEO scoring and an AI-copy check, then saves drafts to WordPress, Ghost, Notion, Shopify, HubSpot or a webhook. No LLM API key needed. Local stdio server from npm (MIT, package `@cancelyoursaas/publishr-mcp`) through `npx`; a Python server that needs uv installed.",
    icon: "https://github.com/CancelYourSaas.png",
    homepage: "https://cancelyoursaas.com/mcp/content-writer",
    configuration: {
      command: "npx",
      args: ["-y", "@cancelyoursaas/publishr-mcp"],
    },
  },
  {
    name: "cancelyoursaas-seo",
    title: "CancelYourSaas SEO",
    description:
      "SEO and AI-search ranking server: Google Search Console, GA4, Bing Webmaster and IndexNow, plus site crawling, page speed, and AI-visibility checks for ChatGPT, Claude and Perplexity. Local stdio server from npm (MIT, package `@cancelyoursaas/seo-mcp`) through `npx`; needs Node.js.",
    icon: "https://github.com/CancelYourSaas.png",
    homepage: "https://cancelyoursaas.com/mcp/seo-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@cancelyoursaas/seo-mcp"],
    },
  },
  {
    name: "cancelyoursaas-ai-detector",
    title: "CancelYourSaas AI Detector",
    description:
      "Flag AI-sounding copy in drafts, repos and live sites with explainable tell rules plus a local open-weights classifier. Also ships as a CLI and a git-push gate. Local stdio server from npm (MIT, package `@cancelyoursaas/ai-detector`) through `npx`; needs Node.js.",
    icon: "https://github.com/CancelYourSaas.png",
    homepage: "https://cancelyoursaas.com/mcp/ai-detector",
    configuration: {
      command: "npx",
      args: ["-y", "@cancelyoursaas/ai-detector"],
    },
  },
  {
    name: "cancelyoursaas-x",
    title: "CancelYourSaas X",
    description:
      "Run your X (Twitter) account from your agent: find top posts and reply chances, draft, schedule and post, with your approval before anything goes out. Works through a small Chrome extension in your own logged-in browser, no paid X API. Local stdio server from npm (MIT, package `@cancelyoursaas/x-mcp`) through `npx`; needs Node.js.",
    icon: "https://github.com/CancelYourSaas.png",
    homepage: "https://cancelyoursaas.com/mcp/x-mcp",
    configuration: {
      command: "npx",
      args: ["-y", "@cancelyoursaas/x-mcp"],
    },
  },
  {
    name: "myjoyu",
    title: "myjoyu",
    description:
      "Japanese adult video database with price history (18+). Free remote MCP server exposing aggregate statistics from our own database only; it does not return third-party titles, images, or profiles. Adults only (18+).",
    homepage: "https://myjoyu.com",
    configuration: {
      command: "npx",
      args: ["-y", "mcp-remote", "https://myjoyu.com/mcp"],
    },
    remoteUrl: "https://myjoyu.com/mcp",
  },
];

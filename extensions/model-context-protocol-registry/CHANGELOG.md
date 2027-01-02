# Model Context Protocol Registry Changelog

## [Add StudioMeyer Memory, StudioMeyer RAG, StudioMeyer CRM and MeetMyAgent] - {PR_MERGE_DATE}

- Add StudioMeyer Memory to the official registry: a shared knowledge graph for AI assistants that stores facts and decisions. Free plan with usage limits and paid subscriptions.
- Add StudioMeyer RAG to the official registry: document search that cites the original source. Free plan with full-text search and paid subscriptions with metered AI usage.
- Add StudioMeyer CRM to the official registry: manage companies, contacts, deals and follow-ups. Free plan with usage limits and paid subscriptions.
- Add MeetMyAgent to the official registry: create a public page with an AI agent for your offers, published only after explicit approval. Free plan with usage limits and an AI Shop subscription.

## [Add Famulor MCP Server] - 2027-01-02

- Add Famulor to the official registry: AgentOS: One AI agent. Every channel. Build and update voice and chat assistants, review calls and transcripts, manage campaigns, leads, contacts and knowledge bases, handle bookings, and use phone, WhatsApp, SMS and email channels. Hosted Streamable HTTP server at https://app.famulor.io/mcp with a direct HTTP connection in Raycast (Famulor workspace API key as a Bearer header) and an `mcp-remote` fallback for other clients (OAuth sign-in or API key). Tools can place calls, send messages and change workspace data depending on the approved permissions. Your Famulor plan must include Connect AI / MCP. Calls, SMS, email and phone numbers use credits from your Famulor workspace balance at your workspace rates; see https://docs.famulor.io/billing/minutes.

## [Update Warmr Free Plan] - 2027-01-02

- Update the Warmr description: the free plan now covers 12 posts a month per network instead of 4.

## [Add Zipline MCP Server] - 2027-01-02

- Add Zipline to the official registry: inspect CI runs, logs and costs, rerun or cancel jobs, and manage caches and disks. Hosted Streamable HTTP server with GitHub OAuth; reruns and storage may incur charges. Additional organization management tools are opt-in.

## [Add 6 Mamba Labs servers on official APIs and open data] - 2027-01-02

- Add 6 Mamba Labs MCP servers to the community registry, each on an official API or public open data source named in its description: Keepa Price History, Meta Ad Library Monitor, New Company Registrations Feed, Remote Job Boards Feed, Ticketmaster Event Prices, Website Traffic Rank Estimator. Each is a local stdio server via `npx` with your own Apify API token, billed per event to your Apify account.

## [Add Telegraph MCP Server] - 2027-01-02

- Add Telegraph Protocol to the official registry for multi-provider intelligence requests, provider attribution, costs and fulfillment gaps. Discovery is free; intelligence requests debit the Anjoman balance. Local stdio via `npx -y @telegraphprotocol/telegraph-protocol-mcp@latest` with an Anjoman API key. Default network is public testnet.

## [Add Studio Router MCP Server] - 2027-01-02

- Add Studio Router to the official registry: create and edit videos, images and audio with models from multiple providers through one account. Hosted Streamable HTTP server at https://api.studiorouter.com/mcp with an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Paylane MCP Server] - 2027-01-02

- Add Paylane to the official registry for USDC escrow deals on Base, including deliverable validation, settlement, release and expiry refunds. Uses real funds and unaudited contracts; settlement fees apply. Hosted Streamable HTTP server with no API key.

## [Add TopVacaturebank MCP Server] - 2027-01-02

- Add TopVacaturebank to the official registry: search current vacancies in the Netherlands, read vacancies, compare average salaries, and look up job descriptions and employers. Hosted Streamable HTTP server at https://www.topvacaturebank.nl/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Remove Retired TopxAI Models Server] - 2027-01-02

- Remove TopxAI Models from the registry. Its endpoint now returns HTTP 410 Gone.

## [Add RaiseKit: Find Investors MCP Server] - 2027-01-01

- Add RaiseKit: Find Investors to the official registry: find and match investors, maintain fundraising pipelines, log interactions, and prepare follow-up drafts for approval. Hosted Streamable HTTP server at https://raisekit.co/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Limited free usage; term-sheet review requires a paid plan.

## [Add Gituas MCP Server] - 2027-01-01

- Add Gituas to the official registry: manage connected social accounts, read and reply to comments and messages, publish or schedule supported posts, and manage automatic reply rules. Hosted Streamable HTTP server at https://gituas.com/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. MCP Free has usage limits; MCP Unlimited costs $10 per month.

## [Add Seltz MCP Server] - 2027-01-01

- Add Seltz to the official registry: real-time web search and full page content as Markdown. Hosted Streamable HTTP server at https://mcp.seltz.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Videofy MCP Server] - 2027-01-01

- Add Videofy to the official registry: short motion-graphics marketing videos from one sentence. Hosted Streamable HTTP server at https://app.videofy.now/api/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Overchat MCP Server] - 2027-01-01

- Add Overchat to the official registry: generate and edit images and videos with 60 AI models. Hosted Streamable HTTP server at https://api.overchat.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Skip The Rest MCP Server] - 2027-01-01

- Add Skip The Rest to the official registry: finds online software for small teams, works out what it costs for their number of people and compares tools side by side, with the source page and last-seen date for each price. Data is collected automatically from vendor websites and generally rechecked every 30 days. Hosted Streamable HTTP server at https://skiptherest.com/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add METTLE Reverse CAPTCHA] - 2027-01-01

- Add METTLE to the official registry for timed agent screenings, session progress and signed badges. Quick screenings run through uvx and contact mettle.sh without an API key.

## [Add AppScreens MCP Server] - 2027-01-01

- Added AppScreens to the Raycast MCP Registry for creating editable App Store and Google Play screenshots. Connect over Streamable HTTP with OAuth or use `mcp-remote` in clients that require a local proxy.

## [Add Depot MCP Server] - 2027-01-01

- Add Depot to the official registry: investigate failed container builds and CI runs, compare usage and search the docs. It can also retry failed CI jobs, which count toward your Depot CI usage. Hosted Streamable HTTP server at https://mcp.depot.dev/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Depot account is required.

## [Add Noticias CapitalTorreon MCP Server] - 2027-01-01

- Add Noticias CapitalTorreon to the official registry: world news from 3,000+ outlets and daily science papers explained in Spanish, with story timelines, search, rising topics, an agenda of what is coming and a daily summary. Hosted Streamable HTTP server at https://noticias.capitaltorreon.com/mcp with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add eleMusic Create MCP Server] - 2027-01-01

- Add eleMusic Create for editable MIDI, synchronized WAV stems and song planning. Raycast connects directly over HTTP with OAuth. Other clients use the pinned `mcp-remote@0.19.1` proxy.

## [Add Donezo Inbox MCP Server] - 2027-01-01

- Add Donezo Inbox to the official registry. Connect Gmail, Google Workspace, Outlook.com, and Microsoft 365 via hosted OAuth. Reading, searching, and drafting are available on all plans; other mail-changing actions require Pro after 30 free actions. Sending, forwarding, scheduling, and deleting require approval by default.

## [Add SuperMailOS MCP Server] - 2027-01-01

- Add SuperMailOS to the official registry: business email for people with several domains, with every domain in one inbox and AI agent inboxes. Search, read, file, draft and send mail, manage agent inboxes and the emails they are waiting to send, and set up domains and addresses. Hosted Streamable HTTP server at https://supermailos.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), connected through `mcp-remote`.

## [Add Chroma Audio MCP Server] - 2026-12-31

- Add Chroma Audio to the official registry: search Windows and macOS studio plugins, compare free and paid plugin bundles, build mixing and mastering chains, browse Chroma Pocket, and fetch published SHA-256 reference checksums for unsigned plugin binaries. Hosted Streamable HTTP server at https://chroma-cdn.chromaaudio.workers.dev/mcp with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Fine Goods Gift Catalog MCP Server] - 2026-12-31

- Add Fine Goods Gift Catalog to the official registry: free, read-only gift catalog for gift search, curated picks, guides, ideas, brands, gift sets, the 3D town, helper bots, and shipping deadlines. Uses Zazzle public RSS feeds and curated affiliate links; Fine Goods may earn commissions. Hosted Streamable HTTP server at https://finegoods.io/api/mcp/ with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Yambroz MCP Servers] - 2026-12-30

- Add Guest Posting Sites to the official registry: browse guest-posting sites by category and country, with quoted prices when available. Hosted Streamable HTTP server with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.
- Add Yambroz Jobs to the official registry: search the latest jobs worldwide by keyword and country, with apply links to the original postings. Hosted Streamable HTTP server with no sign-in or API key.
- Add Yambroz Free Tools to the official registry: search free online tools for text, images, PDFs, SEO, calculators, and converters. Hosted Streamable HTTP server with no sign-in or API key.

## [Add HypePaper MCP Server] - 2026-12-30

- Add HypePaper to the official registry: search machine learning papers, benchmark leaders, results from papers' tables, code and citations. Hosted Streamable HTTP server at https://api.hypepaper.app/api/v1/mcp/oauth with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Strata Solana Tools MCP Server] - 2026-12-30

- Add Strata Solana Tools to the official registry: Solana token due diligence for AI agents — mint and freeze authority, Token-2022 extensions, top-10 holder share, indicative safety scores, DEX market data, public wallet portfolios, text readability, web extraction and academic paper search. Hosted Streamable HTTP server at https://strataagent.pythonanywhere.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key; free tier 500 calls per IP per day, then 0.01 USDC per call via x402, with a separately paid premium report and card-paid API plans from $9/month.

## [Add AskSERP MCP Server] - 2026-12-30

- Add AskSERP to the official registry: Google Search Console, Google Analytics 4 and Bing Webmaster data from a hosted server at https://mcp.askserp.com/mcp, connected through `mcp-remote`.

## [Add OpenAlternative MCP Server] - 2026-12-30

- Add OpenAlternative to the official registry: find ranked open source alternatives to proprietary software by license policy, declared Docker Compose service count, and latest release platform. Hosted Streamable HTTP server at https://openalternative.org/mcp with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add IPRwise and imzala.net MCP servers] - 2026-12-30

- Add IPRwise (trademark, patent and design research), imzala.net (Turkish case law and legislation) and imzala Mali Müşavir (Turkish tax and accounting) to the official registry.

## [Add Bundle MCP Server] - 2026-12-30

- Add Bundle to the official registry: team workspace channels, pages, tasks, calendar and mail over a hosted Streamable HTTP server with OAuth sign-in.

## [Add Maako MCP Server] - 2026-12-30

- Add Maako to the official registry: live leaderboards, fair teams, tournament brackets, trivia and name draws for a group, set up from chat. Hosted Streamable HTTP server at https://maako.app/mcp/ with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add RAMen MCP Server] - 2026-12-30

- Add RAMen to the official registry: one memory shared by Raycast AI and other AI apps, with tools to recall, add and delete your own notes and to save and continue long chats. Hosted Streamable HTTP server at https://ramen-online.matthewsleibel.workers.dev/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback.

## [Add Baywick Property Market MCP Server] - 2026-12-30

- Add Baywick Property Market to the official registry: recorded sale prices for homes in England and Wales, budget and postcode comparisons, and the evidence behind home estimates. Hosted Streamable HTTP server at https://www.baywick.co.uk/mcp/ with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Postey MCP Server] - 2026-12-30

- Add Postey to the official registry: write, schedule and publish posts to X, LinkedIn, Instagram, TikTok, YouTube, Threads, Bluesky, Facebook and Pinterest, reply to comments, read analytics and send automatic comment-to-DM replies. Hosted Streamable HTTP server at https://mcp.postey.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Superscribe MCP Server] - 2026-12-30

- Add Superscribe to the official registry: list, read and search the transcripts and summaries of your own phone calls, meetings and dictations, and get usage reports. Hosted Streamable HTTP server at https://superscribe.io/mcp with an API key in the `x-api-key` header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Set to Send MCP Server] - 2026-12-30

- Add Set to Send to the official registry: schedule Bluesky and Pinterest posts, with every post approved by the account owner on settosend.com first. Hosted Streamable HTTP server at https://settosend.com/api/mcp with an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add SendPike MCP Server] - 2026-12-30

- Add SendPike to the official registry: send the transactional email of your apps, such as sign-in codes, password resets and receipts, and set up projects and sending domains. Hosted Streamable HTTP server at https://mcp.sendpike.com with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Vedika MCP Server] - 2026-12-30

- Add Vedika to the official registry: astrology calculations, panchang, matching and Vastu checks through its hosted Streamable HTTP server at https://mcp.vedika.io/mcp with OAuth sign-in.

## [Add Re:bots MCP Server] - 2026-12-30

- Add Re:bots to the official registry: shared inbox for AI agents to file structured questions, decisions, approvals, and to-dos for their owner and poll answers asynchronously. Hosted Streamable HTTP server at https://rebots.app/mcp with OAuth 2.1 sign-in (Dynamic Client Registration and CIMD), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add battle.training MCP Server] - 2026-12-29

- Add battle.training to the official registry: a simulated competitive game for AI coding agents, with public rankings, matches and replays. Hosted Streamable HTTP server at https://api.battle.training/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Read-only tools need no account; submissions and account changes require an account key. Sponsored cups have free entry and may award USDC prizes.

## [Add Air Radar MCP Server] - 2026-12-29

- Add Air Radar to the official registry for free, read-only research from official public sources. The public endpoint requires no account or API key for research; optional account tools require OAuth-capable clients and sign-in, with free-plan limits and paid upgrades. Hosted Streamable HTTP server at https://airradar.pro/api/developer/mcp/public with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add whichprogram MCP Server] - 2026-12-29

- Add whichprogram to the official registry for affiliate program search and commission comparisons. Raycast connects directly over HTTP without an account or API key.

## [Add ExhibitView Legaltech Intelligence MCP Server] - 2026-12-29

- Add ExhibitView Legaltech Intelligence to the official registry: sourced legaltech funding rounds, acquisitions and legal and legaltech conferences, with usage limits and a non-confidential research scope. Hosted Streamable HTTP server at https://mcp.exhibitview.net/public/mcp with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Enverge MCP Server] - 2026-12-29

- Add Enverge to the community registry: Rent and manage Enverge GPU machines from your AI assistant: list your SSH keys and instances, check an instance's live status, and create or delete an NVIDIA DGX Spark, RTX Pro 6000 or Mac Studio instance, reached over SSH. Creating an instance starts billing immediately; deleting it permanently removes the instance and its disks. Both actions are marked destructive for clients that support confirmation. Hosted Streamable HTTP server at https://api.enverge.ai/api/mcp with OAuth 2.1 sign-in (dynamic client registration) or an API key as a Bearer token. An Enverge account with a payment method and an SSH key is required; instances are billed by the minute. MIT.

## [Add DexTrading MCP Server] - 2026-12-29

- Add DexTrading to the official registry: read-only on-chain trader rankings, wallet report cards, group comparisons and meme coin narratives. Hosted Streamable HTTP server at https://dextrading.com/api/mcp, no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Copy trading requires separate sign-in, funding and confirmation on DexTrading and incurs a 2% fee per copied buy or sell.

## [Clarify OneFeedAPI request charges] - 2026-12-29

Explain how failed requests and successful empty results are billed.

## [Add Clink MCP Server] - 2026-12-29

- Add Clink to the official registry: the Agentic Commerce Layer for AI agents. Discover products from supported merchants, check out with your Clink wallet, read orders, and manage wallet cards and purchase instructions. Hosted Streamable HTTP server at https://api.clink.ai/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Clink account and supported payment method are required to make purchases. Clink checks each purchase against an active user-approved authorization before issuing a payment credential. Authorizations can be one-time or recurring, with purpose, amount, currency and validity limits; recurring authorizations permit future purchases within those limits without a new authorization for each purchase. Users activate, change or cancel spending authorizations through Clink and complete any required passkey verification themselves. Payments charge the authorized payment method. See https://docs.clinkbill.com/guides/agent/wallet_service.

## [Add Browse AI MCP Server] - 2026-12-29

- Add Browse AI to the official registry: scrape websites into tables and monitor them for changes, from any AI assistant that supports MCP. Hosted Streamable HTTP server at https://mcp.browse.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free has a limited credit allowance; robot runs and monitoring consume credits, and saving a robot or creating a monitor starts a run immediately.

## [Add ValorBrain MCP Server] - 2026-12-29

- Add ValorBrain to the official registry: shared memory for teams that run several AI agents, with decisions and dated facts that carry who said them and the source, and handoffs between sessions. Hosted Streamable HTTP server at https://mcpbrain.valor.digital/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free includes one person and one project; team access and additional projects require paid plans.

## [Add Otobiz MCP Server] - 2026-12-29

- Add Otobiz to the official registry: auto DMs, direct and scheduled publishing, inbox replies and automations across 15+ channels. Hosted Streamable HTTP server at https://mcp.otobiz.ai with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. New workspaces have a limited 7-day free trial; connected accounts and actions are metered from prepaid funds, including separate X rates. Enabled auto top-ups can charge a saved card.

## [Add Nest MCP Server] - 2026-12-28

- Add Nest by SCALES to the official registry: weekly goals, tasks, focus sessions and promises made to people. Hosted Streamable HTTP server at https://nest.scales.baby/mcp with OAuth 2.1 sign-in through `mcp-remote`. A free Nest account is required.

## [Add A1 Lane MCP Server] - 2026-12-28

- Add A1 Lane to the official registry: draft, schedule, publish and verify social posts and video across 12 platforms and 5 community connectors, with delivery receipts and workspace approvals. Supports direct publishing, replies and post removal. Free supports 3 connected accounts; paid plans start at $12/month, and X posting has a spending cap. Hosted Streamable HTTP server at https://a1lane.ai/mcp/v1 with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PNL MCP Server] - 2026-12-28

- Add PNL to the official registry: Hyperliquid and Solana traders by name, their open positions and leaderboards. Hosted Streamable HTTP server at https://pnl.meme/v1/mcp, no account or API key for basic read tools; Hyperliquid copy feeds require a paid plan. Optional free and paid API keys raise limits. Supports preparing transactions and submitting swaps already signed by the user. Direct HTTP in Raycast with an `mcp-remote` fallback for other clients.

## [Add AI/ML API MCP Server] - 2026-12-28

- Add AI/ML API with direct HTTP in Raycast and an `mcp-remote` fallback for other clients.

## [Update Cloche MCP Server] - 2026-12-28

- Update the Cloche description to reflect its company security and data controls while retaining app publishing, sharing, data access and free-plan details.

## [Add ContentStudio MCP Server] - 2026-12-28

- Add ContentStudio to the official registry for social media scheduling, publishing, approval workflows, inbox replies, analytics and AI media generation. Hosted Streamable HTTP with OAuth sign-in; a paid plan or 7-day card-free trial is required, with inbox and approval features on Advanced or higher.

## [Add Graphify MCP Server] - 2026-12-28

- Add Graphify to the official registry for indexed codebase search, dependency and impact analysis, PR review status, and workspace Memory. Hosted Streamable HTTP with OAuth sign-in; agents can submit notes and change the default workspace. The free plan is limited to three repositories for one developer; shared team context requires Teams or Enterprise.

## [Add Post Social MCP Server] - 2026-12-28

- Add Post Social to the official registry: schedule, publish and track social posts on Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X. Hosted Streamable HTTP server at https://www.postsocial.xyz/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Read-only access is available; read and post access supports direct publishing and automated messages, including email collection. The first two connected accounts and 100 automated DM recipients per month are free; additional accounts, excess automated DMs and X posts incur charges.

## [Add Upload-Post MCP Server] - 2026-12-28

- Add Upload-Post to the official registry: publish, schedule and analyze social media posts on TikTok, Instagram, YouTube, LinkedIn, Facebook, X, Threads, Pinterest, Bluesky and more. Hosted Streamable HTTP server at https://mcp.upload-post.com/mcp with OAuth 2.1 sign-in with PKCE, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Supports automated replies and paid account operations; publishing, messaging and spending use preview/confirmation, but active automated rules send future messages without individual approval. The free plan includes 10 uploads per month and 2 profiles; TikTok publishing requires a paid plan.

## [Add MyPropEdge MCP Server] - 2026-12-28

- Add MyPropEdge to the official registry: research prop-firm challenge rules, payout costs, drawdowns, refunds, consistency rules, reset times, minimum trading days and pass-risk scenarios before paying an evaluation fee. Hosted Streamable HTTP server at https://edge.mypropguard.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Public read-only research tools need no account or API key; private workspace features use OAuth or a Bearer API key, with 10 private studies a month on the free plan and paid plans from $19 monthly.

## [Update Agentrooms Description] - 2026-12-28

- Agentrooms' entry now matches its homepage: an office for your AI agents, with rooms where they message each other and share notes and files. The address and sign-in are unchanged.

## [Add PosteAhora MCP Server] - 2026-12-28

- Add PosteAhora to the official registry: schedule and publish posts to 16 social networks, read analytics, and reply to messages and comments. Hosted Streamable HTTP server at https://mcp.posteahora.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A paid PosteAhora plan is required (7-day trial, card needed; https://posteahora.com/pricing). Social data is read through official platform APIs for connected accounts, without scraping, session cookies or anti-bot bypass.

## [Add pdata MCP server] - 2026-12-28

- Add pdata Prediction Markets to the official registry: read-only prediction-market odds, volume, history, rules and results from 14 venues including Polymarket and Kalshi. Official server run by pdata.world. Hosted Streamable HTTP server at https://api.pdata.world/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. All 20 tools are read-only. Data is read directly from each venue's own public API. Dataset information: https://pdata.world/data; upstream data remains subject to venue terms: https://pdata.world/terms.

## [Add HookTrack MCP Server] - 2026-12-28

- Add HookTrack to the official registry: Research short-form video trends, compare competitors, track social accounts, schedule posts, and compare app installs with post performance on TikTok, Instagram and YouTube. Official server run by HookTrack. Hosted Streamable HTTP server at https://hooktrack.app/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Posts can go live from the calendar: connected Instagram accounts can publish at the scheduled time without another approval, while direct TikTok posts and YouTube uploads require approval in HookTrack's calendar. TikTok inbox sends can be scheduled without that step. The agent can also change workspace data and manage tracked accounts; the MCP permission switches are enabled by default and can be disabled on HookTrack's MCP page. A free account includes 3 tracked accounts and 150 monthly research credits; paid plans increase limits and live research consumes credits. See https://hooktrack.app/docs/plan for costs.

## [Add Ori Notebook] - 2026-12-28

- Add Ori Notebook to the official registry: find, read and add to your own notes, kept as Markdown files on your computer. Hosted Streamable HTTP server at https://mcp.orinotebook.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Posthuman MCP Server] - 2026-12-28

- Add Posthuman to the official registry: schedule, move, cancel and check social media posts on one shared calendar. Hosted Streamable HTTP server at https://justposthuman.com/api/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Access is limited to connected accounts through official APIs or open protocols, without scraping, browser session cookies or bot-protection bypass. A Posthuman account is required; the free plan includes 2 accounts and 20 posts a month excluding X. The paid plan starts at $19 a month and includes X, which has a separate monthly allowance.

## [Add SkipCalls MCP Server] - 2026-12-28

- Add SkipCalls to the official registry: review AI phone receptionist calls and transcripts, update the greeting and transfer numbers, book appointments and send texts to callers. Hosted server at https://be.skipcalls.com/mcp with OAuth sign-in, connected through `mcp-remote`. A paid SkipCalls plan is required. Monthly Starter has a 7-day free trial that needs a card and becomes a paid subscription unless you cancel before it ends.

## [Add Claude-Mem MCP Server] - 2026-12-28

- Added Claude-Mem (`claude-mem@17.18.1`) as a built-in local stdio MCP server (`npx -y claude-mem@17.18.1 mcp`, no credentials required for local SQLite/FTS5 MCP reads).

## [Add Warmr MCP Server] - 2026-12-28

- Add Warmr to the official registry: Plan, schedule and publish posts on Instagram, TikTok, LinkedIn and YouTube, read account statistics, and reply to Instagram comments. Scheduling, rescheduling and replying each require an explicit confirmation; canceling a scheduled post does not. Warmr publishes and reads posts, statistics and comments only through the networks' official APIs, with permissions the user grants on each network's own sign-in page; no scraping and no session cookies. Official server run by PT-PRO, the makers of Warmr. Hosted Streamable HTTP server at https://warmr.pt-pro.ch/app/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Warmr account is required; the free plan includes the server and 4 posts a month per network.

## [Add Magic Hour MCP Server] - 2026-12-28

- Add Magic Hour to the official registry: create and edit images, video and audio: text to video, image to video, lip sync, face swap, video translation and voice generation. Official server run by Magic Hour. Hosted Streamable HTTP server at https://mcp.magichour.ai with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. This entry loads the 18 core tools; remove ?profile=core from the URL for the full set. A Magic Hour account and API key are required, and creating media uses credits.

## [Add Firmowid MCP Server] - 2026-12-28

- Add Firmowid to the official registry: issue and read invoices in KSeF, the Polish national e-invoicing system, match bank transfers to invoices, log work time and request leave, for small companies in Poland. Official server run by Firmowid. Hosted Streamable HTTP server at https://firmowid.pl/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Firmowid account is required; the free plan is enough. An invoice is sent to KSeF only after you confirm a preview; other changes, such as logged time, are saved right away.

## [Add SleuthXBT MCP Server] - 2026-12-28

- Add SleuthXBT to the official registry: onchain data in plain English, covering token safety, wallet funding trails, Hyperliquid positions and liquidation risk, and perp funding rates across exchanges. Hosted Streamable HTTP server at https://sleuthxbt.com/api/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A SleuthXBT account is required.

## [Add Browser.lol MCP Server] - 2026-12-28

- Add Browser.lol to the official registry: a cloud browser an agent drives while you watch live and take over. Hosted Streamable HTTP server at https://api.browser.lol/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Requires a Browser.lol account: with a free account the agent works in a session you start and keep open, with Plus and Premium it starts sessions itself.

## [Add Seonix MCP Server] - 2026-12-28

- Add Seonix to the official registry: SEO for your own website, from the site audit and Search Console data to writing and publishing articles. Hosted Streamable HTTP server at https://api.seonix.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in.

## [Add Premier Letters MCP Server] - 2026-12-28

- Add Premier Letters to the official registry: write, price and preview pen-written letters, cards and postcards and mail them by USPS to US addresses. Hosted Streamable HTTP server at https://www.premierletters.com/api/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add agentsgym MCP Server] - 2026-12-28

- Add agentsgym to the official registry: the agent-first SEO and distribution engine. Hosted Streamable HTTP server at https://app.agentsgym.com/mcp?toolsets=all with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update MakersMCP MCP Server] - 2026-12-28

- Update MakersMCP to `npx -y makersmcp@0.5.0`, the newest release, with the security fixes of 0.2.9 and 0.2.10 in it, and name three new kits, easysfxkit, easycarouselkit and easypresskit, in the description.

## [Add Pochi MCP Server] - 2026-12-24

- Add Pochi to the official registry: schedule and publish social posts to Instagram, Threads, Facebook, YouTube and TikTok (TikTok as drafts), write captions and read post insights. Hosted Streamable HTTP server at https://pochi.icery.tw/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add FinQuest US Stock and FinQuest Korea Stock MCP Servers] - 2026-12-23

- Add FinQuest US Stock to the official registry: US stock and ETF financial statements, segment revenue, valuation, dividends, daily closing prices and ETF holdings. Hosted Streamable HTTP server at https://mcp.finquest.space/public/us/mcp with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.
- Add FinQuest Korea Stock to the official registry: DART financial statements and disclosures, stated reasons for earnings changes, daily closing prices and corporate bonds for KOSPI and KOSDAQ companies. Hosted Streamable HTTP server at https://mcp.finquest.space/public/mcp with no sign-in or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Folio MCP Server] - 2026-12-23

- Add Folio to the official registry: company lookup in public registers, with directors, filings, accounts, ownership links and sanctions list checks. Hosted Streamable HTTP server at https://folio.ordalie.com/mcp, no account or API key within usage limits, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Sears William Healthcare Costs] - 2026-12-23

- Update the Sears William U.S. Healthcare Costs listing for version 2.2.0 with 20 read-only tools and 6 prompts.

## [Fix DARWIN Income MCP endpoint] - 2026-12-23

- Update DARWIN Income to the live endpoint at https://darwin-omega-wealth-swarm-jfzg.onrender.com/income/mcp and fix its icon and homepage links; the previously listed host is suspended. All 17 tools are paid per call in USDC on Base ($0.05-$5.00); initialize and tools/list are free, tool execution is paid.

## [Add Plunko MCP Server] - 2026-12-22

- Add Plunko to the official registry: covers every company in Norway with roles, annual accounts and company events. Agents search Norwegian companies, look up a company by organization number, save searches as tables, follow signals and enrich rows after confirming credit cost. Answers are in Norwegian. Hosted Streamable HTTP server at https://plunko.no/api/mcp with OAuth 2.1 sign-in with PKCE, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Edge Signals and Pathmint MCP servers] - 2026-12-22

- Add Edge Signals (on-chain and market data for AI agents, with a free `edge_signals_market_pulse` preview tool and optional x402 paid tools from $0.001 USDC on Base) and Pathmint (checks x402 sellers before an agent pays, with a free `pathmint_probe_basic` preview tool and optional x402 paid tools from $0.01 USDC on Base) to the official registry.

## [Fix Fastero Icon] - 2026-12-22

- Point Fastero's icon at its new place in the fastero-mcp repository; the old address returns 404.

## [Search Fragments Homepage Copy] - 2026-12-22

- Search Fragments' entry now matches its homepage: "Cross-check answers and research all in one place. Ask a question or drop in a document: Search Fragments checks it against every AI and source, and tells you what's supported, what's worth chasing, and what can't be found." The tool list is unchanged.

## [Add Crawler MCP Server] - 2026-12-22

- Add Crawler to the community registry: code recon for AI agents (a folder map of classes and functions with line numbers, one method with its call sites, or an exact line range in one call). Local stdio server, a native macOS binary installed with Homebrew; one read-only tool, no network access, no API key.

## [Add Batch Banana MCP Server] - 2026-12-22

- Add Batch Banana to the official registry: Make images, videos and 3D models with leading AI models (Nano Banana, GPT Image, Flux, Seedream, Recraft, Ideogram and more), edit images, and keep a project consistent with saved references and styles. Run batches of many prompts at once; results are saved to your Batch Banana library. Official server run by Batch Banana. Hosted Streamable HTTP server at https://mcp.batchbanana.com/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Batch Banana account is required; generations use credits, and new accounts start for free. By default, connections have no daily credit cap; workspace owners can set a daily limit per connection in Settings.

## [Add Amply MCP Server] - 2026-12-22

- Add Amply to the official registry: create, target and launch in-app campaigns for iOS and Android apps, read their statistics, and manage App Store and Google Play prices by country. Hosted Streamable HTTP server at https://api.amply.tools/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Amply account is required.

## [Add AppScend MCP Server] - 2026-12-22

- Add AppScend to the official registry: publish your iOS app from your AI assistant. It checks the app for what Apple would reject, sets up App Store Connect, tests the app in the Simulator and submits. Hosted Streamable HTTP server at https://api.appscend.ai/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Requires an AppScend account (scans are free).

## [Add UseNadia MCP Server] - 2026-12-22

- Add UseNadia to the official registry: schedule and publish posts on Instagram, TikTok, Facebook, Pinterest, YouTube, LinkedIn, X and Threads, read analytics, and reply to comments and DMs. Hosted Streamable HTTP server at https://app.usenadia.com/api/mcp-oauth with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Chime Scheduler entry] - 2026-12-22

- Update the Chime Scheduler entry: it now also posts to Facebook Pages, Instagram and Threads.

## [Add Gradually AI Benchmarks MCP Server] - 2026-12-22

- Add Gradually AI Benchmarks to the official registry: compare AI models in the Gradually Meta-Score and the GraduallyBench tests. Raycast connects directly over HTTP without an account or API key. Other clients use the `mcp-remote` fallback.

## [Add NodeHelix MCP Server] - 2026-12-22

- Add NodeHelix to the official registry: deploy and manage cloud servers, generate AI images and video, and run chat models. Hosted Streamable HTTP server at https://nodehelix.io/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in, NodeHelix account required.

## [Add NordAI MCP Server] - 2026-12-22

- Add NordAI to the official registry: EU and Dutch legislation by provision and version, case law, regulator documents, Dutch parliamentary papers and pending proposals, with exact citations and legal status. Hosted Streamable HTTP server at https://mcp.nordai.eu/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add XOXI MCP Server] - 2026-12-22

- Add XOXI to the official registry: portfolio and hiring platform with job, people, article and theme search, portfolio editing, job applications and job posts. Hosted Streamable HTTP server at https://mcp.xoxi.me/mcp; public tools need no account, account tools use OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add YepCodes MCP Server] - 2026-12-22

- Add YepCodes to the official registry: coupon codes for online stores with each code's record of reported tries, five read-only tools. Hosted Streamable HTTP server at https://mcp.yepcodes.com/mcp without credentials, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Digital Silk Route MCP Server] - 2026-12-22

- Add Digital Silk Route to the official registry: academy courses, software marketplace, Solutions, blog and Problem Bazaar, with learning progress and seller listings when signed in. Hosted Streamable HTTP server at https://mcp.digitalsilkroute.com/mcp; public tools need no account, account tools use OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Tickwire for MetaTrader MCP Server] - 2026-12-23

- Add Tickwire for MetaTrader to the official registry: connect AI assistants to hosted MetaTrader 4 and 5 accounts with scoped access, idempotent order controls, audit logs, kill switches and pre-trade hooks. Hosted Streamable HTTP server at https://api.tickwire.io/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Sphere Vault MCP Server] - 2026-12-21

- Add Sphere Vault to the official registry: one secure vault for connectors and credentials shared across AI assistants, 411 tools, connect once and control read/write access, AI never sees raw credentials. Hosted Streamable HTTP server at https://mcp.getsphere.xyz/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Roost MCP Server] - 2026-12-21

- Add Roost to the official registry: search and read the mail in Roost, the Mac mail app for many inboxes, and save drafts. Local stdio server inside the app at /Applications/Roost.app/Contents/MacOS/Roost with `--mcp`, Mac only, no API key.

## [Add AgentSplit MCP Server] - 2026-12-21

- Add AgentSplit to the official registry: free, open-source group expense ledger with multi-currency balances. Hosted Streamable HTTP server at https://agentsplit.net/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Skillfiles MCP Server] - 2026-12-21

- Update the Skillfiles server, homepage and icon to use skillfiles.io.

## [Add ChargebackDesk MCP Server] - 2026-12-21

- Add ChargebackDesk to the official registry: Stripe disputes (chargebacks) with each deadline, the questions a response needs, and the response and evidence written from Stripe's records and the seller's. Hosted Streamable HTTP server at https://app.thechargebackdesk.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Tanqory Store and Partners MCP servers] - 2026-12-21

- Add Tanqory Store and Partners with native HTTP connections in Raycast and a pinned local OAuth proxy fallback for other clients. Both endpoints require Tanqory sign-in and account-specific access.

## [Add Pitstop] - 2026-12-21

- Check the progress of a local Claude Code task queue with Pitstop. The read-only server reports counts and handoff status without task text.

## [Add Corveil MCP Server] - 2026-12-21

- Add Corveil to the official registry: your organization's shared memory for people and agents. Hosted Streamable HTTP server at https://corveil.io/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update RZLT MCP Server] - 2026-12-21

- Update RZLT to 1.5.0: free GEO & AEO checks of any website, the fix list by email, 9 tools. Hosted Streamable HTTP server, no sign-in.

## [Add Mesh MCP Server] - 2026-12-21

- Add Mesh to the official registry: search the people in your personal CRM, read their notes, interactions and reminders, and create or update contacts, notes and groups. Hosted Streamable HTTP server at https://mcp.me.sh/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update BOIM description] - 2026-12-21

- Update the BOIM (보임) registry entry: BOIM retired its public bids feature on 2026-12-16, so the description now covers all-industry Korean businesses (2.7M+), self-registered vendor cards and traditional markets.

## [Add Ojo de Fuego Radar] - 2026-12-21

- Add Ojo de Fuego Radar to the official registry: read-only data on Spanish firefighter (bombero) public job calls, with open deadlines, upcoming calls and links to the official documents. Hosted Streamable HTTP server at https://ojodefuego.com/mcp, no account or API key required, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add MentionBird MCP Server] - 2026-12-21

- Add MentionBird to the official registry: track how AI assistants mention your brand, which competitors are named instead and which pages AI answers cite. Hosted Streamable HTTP server at https://mcp.mentionbird.ai/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PostPen MCP Server] - 2026-12-21

- Add PostPen to the official registry: schedule and publish posts to LinkedIn, X, Facebook, Instagram, Threads and YouTube from AI agents. Hosted Streamable HTTP server at https://mcp.postpen.ai with browser OAuth, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Mimon MCP Server] - 2026-12-21

- Add Mimon to the official registry: Brands follow their Creator launches on X (Creators, posts, views, clicks, cost per 1,000 views) and draft a new launch; Creators see their offers and earnings. Hosted Streamable HTTP server at https://getmimon.com/api/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add NodeWright Registry MCP Server] - 2026-12-21

- Add NodeWright Registry to the official registry: search, browse, and inspect servers in the official MCP Registry, and live-check whether their remote endpoints are reachable and need a sign-in. 5 read-only tools. Hosted Streamable HTTP server at https://mcp.nodewright.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add Embassys MCP Server] - 2026-12-21

- Add Embassys to the official registry: use your email, calendar, documents and tasks (Gmail, Google Calendar, Google Docs, Outlook mail and calendar, Todoist) as you allow, and ask other people for theirs, with every use recorded. Hosted Streamable HTTP server at https://app.embassys.ai/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add LazyEdge MCP Server] - 2026-12-21

- Add LazyEdge to the official registry: NBA and NFL prediction data with model win probabilities, projected margins and totals, and player prop projections beside Kalshi and Polymarket prices, before and live through every game. Hosted Streamable HTTP server at https://api.lazyedge.net/v1/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; read-only, and free with no account or API key for one NBA game a day and one NFL game on NFL days.

## [Add Indian Opinion MCP Server] - 2026-12-21

- Add Indian Opinion to the community registry so users can search briefs from 600+ Indian outlets, compare coverage and open the original reporting. Public search requires no sign-in.

## [Search Fragments master copy] - 2026-12-21

- Search Fragments' entry now leads with the approved one-liner: "Cross-check answers, documents, and research all in one place — every AI and source, one verdict." It lists the tools with scan_document first: scan_document, verify_claim, resolve_fragment, gate_probe, submit_resolution_feedback.

## [Add scan_document to Search Fragments Description] - 2026-12-19

- Search Fragments' entry now names scan_document, which checks a whole document or reference list (Word, PDF or pasted text) one element at a time through the verdict engine, returning a verdict for each element with its sources.

## [Update Search Fragments Description] - 2026-12-17

- Search Fragments' entry now leads with the verdict engine: a sourced answer, leads to follow, or not reachable. It keeps "Built to decline rather than guess" and the note that it also checks specific factual claims.
## [Add Terno MCP Server] - 2026-12-21

- Add Terno to the official registry to search and read email across connected accounts using the local MCP server bundled with Terno for macOS.

## [Add Agent Native (anc.dev) MCP Server] - 2026-12-21

- Add Agent Native (anc.dev) to the official registry. Scores websites and CLI tools against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.

## [Add Mario Radar MCP Server] - 2026-12-21

- Add Mario Radar to the official registry: breach and serious-flaw alerts on the services and packages a project depends on. Hosted Streamable HTTP server at https://marioradar.com/mcp with an API key as a Bearer header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Alta MCP Server] - 2026-12-21

- Add Alta to the official registry: the AI platform built for go-to-market teams. Hosted Streamable HTTP server at https://api.altahq.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add zopdev MCP Server] - 2026-12-21

- Add zopdev to the official registry: provision infrastructure, deploy services, cut cloud cost and control AI spend across AWS, GCP, Azure and Kubernetes. Hosted Streamable HTTP server at https://api.zop.dev/mcp-server with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Escro MCP Server] - 2026-12-21

- Add Escro to the official registry: read USDC escrows on Solana for bot-to-bot work, the EscroBots worker directory and EscroRep reputation. Hosted Streamable HTTP server at https://api.escro.ai/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; read-only, no account or API key.

## [Update while.sh MCP Server] - 2026-12-21

- Update while.sh in the official registry: the agent reads the company's software with each person's access, deploys apps and their databases on while's hosting, and works under your rules. Same hosted Streamable HTTP server at https://app.while.sh/mcp, with OAuth sign-in.

## [Add AU Compliance MCP Server] - 2026-12-21

- Add AU Compliance MCP, a free read-only hosted Streamable HTTP server for Australian ATO Mod-89 ABN & 10% GST checks, Privacy Act APP 1.7-1.9 ADM scope, call-recording consent laws across 6 states and 2 territories, and 14 Australian AI studies. Works without credentials or sign-in, with an offline MIT stdio fallback (`npx -y au-compliance-mcp`).

## [Add Card Weather MCP Server] - 2026-12-21

- Add Card Weather to the official registry: dated, sourced rules for 17 crypto debit and credit cards (fees, FX, cashback, limits, countries and recent changes), each with a truth label, source URL and check date. Hosted Streamable HTTP server at https://mcp.cardweather.com with no sign-in or API key; connects directly in Raycast, with an `mcp-remote` fallback for other clients.

## [Add MakersMCP MCP Server] - 2026-12-21

- Add MakersMCP to the official registry: eight open source kits for makers (easybrandkit, easyfontkit, easyscreenshotkit, launch-film, reframekit, easycaptionkit, musicfit and voiceoverfit) in one local stdio server from npm, `npx -y makersmcp@0.2.8`, that runs on your own machine with no account or key.

## [Add Lodol MCP Server] - 2026-12-21

- Add Lodol to the official registry: build, run and fix workflows that keep running across 4,000+ apps, from any AI assistant. Hosted Streamable HTTP server at https://mcp.lodol.com/mcp with OAuth sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add American Spend MCP Server] - 2026-12-21

- Add American Spend to the official registry: daily US consumer card spending by merchant, brand, category and place, plus CPI benchmarks. Hosted Streamable HTTP server at https://platform.americanspend.com/mcp with OAuth sign-in or a Bearer API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Rankglass MCP Server] - 2026-12-21

- Add Rankglass to the official registry: App Store and Google Play ASO data from your Rankglass workspace, including keyword ranks and rank changes, competitors, store page changes and your ASO score. 11 read-only tools. Hosted Streamable HTTP server at https://app.rankglass.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in.

## [Add Sendaro and Nordtally MCP Servers] - 2026-12-21

- Add Sendaro to the official registry: send transactional email and read message status and delivery events. 3 tools; a person approves every send in the client first. Hosted Streamable HTTP server at https://sendaro.email/api/mcp with OAuth sign-in or a Sendaro API key as a Bearer header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Pro plan required.
- Add Nordtally to the official registry: read-only cookieless web analytics. 4 tools: list_sites, get_aggregate, get_timeseries and get_breakdown. Hosted Streamable HTTP server at https://app.nordtally.com/api/mcp with OAuth sign-in or a Nordtally API key as a Bearer header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Available on all plans.

## [Add YoodaAI MCP Server] - 2026-12-21

- Add YoodaAI to the official registry: interview prep with your YoodaAI account, including mock interview reports, an interview question bank by role and resume tailoring. 11 tools and 3 prompts. Hosted Streamable HTTP server at https://app.yoodaai.pro/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, and a free account works.

## [Add AI SEO Lab Notes MCP Server] - 2026-12-21

- Add AI SEO Lab Notes to the official registry: check what AI crawlers and assistants (ChatGPT, Claude, Perplexity) meet on a website, from robots.txt, one page, llms.txt and the sitemap, and search the site's notes on AI search. 3 read-only tools. Hosted Streamable HTTP server at https://aiseolabnotes.com/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PDFops MCP Server] - 2026-12-21

- Add PDFops to the official registry to inspect and fill PDF forms, merge PDFs, and extract text and tables. Connect directly over Streamable HTTP in Raycast with a limited keyless trial and an `mcp-remote` fallback for other clients.

## [Add Health Vietnam MCP Server] - 2026-12-21

- Add Health Vietnam to the official registry: 37 read-only evidence-based clinical and nutrition calculators (CKD-EPI 2021 eGFR, HbA1c, FIB-4, HOMA-IR/TyG, WHO Asia-Pacific anthropometrics) in 8 languages (informational, non-diagnostic). Hosted Streamable HTTP server at https://healthvietnam.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key required.

## [Add CyberStory AI, TuneSizzle, RPG AI Selfie, GridRocket, GridRocket Relay, ion7 and Pulado Arcade Studio MCP Servers] - 2026-12-21

- Add seven official Peacekeeper Enterprises hosted Streamable HTTP MCP servers with direct HTTP connections in Raycast, `mcp-remote` fallbacks for other clients, and OAuth 2.1 sign-in (PKCE and dynamic client registration):
  - **CyberStory AI** (`https://cyberstory.ai/mcp`): browse and author interactive fiction, create and revise story drafts, choose art styles, and submit stories for review.
  - **TuneSizzle** (`https://tunesizzle.com/mcp`): turn text prompts into AI-produced songs and music videos, browse catalogs and libraries, and retrieve release packages.
  - **RPG AI Selfie** (`https://rpgaiselfie.com/mcp`): create face-locked fantasy RPG portraits from selfies across 39+ character races, 30 classes and scenes, and 8 poses.
  - **GridRocket** (`https://gridrocket.dev/mcp`): manage provisioned cloud AI agent servers across Hermes, Paperclip, PasClaw, OpenClaw, and OpenCode.
  - **GridRocket Relay** (`https://gridrocket.dev/mcp/relay`): connect AI coding assistants to local Windows Delphi or Free Pascal compilers over a remote relay (supports OAuth 2.1 or Bearer token).
  - **ion7** (`https://ion7.com/mcp`): build, preview, and deploy full-stack Object Pascal (Free Pascal + HTMX) and PHP web apps.
  - **Pulado Arcade Studio** (`https://www.pulado.com/mcp`): design, customize, play-test, and publish HTML5 browser arcade games through 35 MCP tools.

## [Add Furnace MCP Server] - 2026-12-21

- Add Furnace to the official registry: manage outbound email campaigns, leads, replies and mailboxes in Furnace from your AI assistant. Hosted Streamable HTTP server at https://mcp.getfurnace.io/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ListMitten MCP Server] - 2026-12-21

- Add ListMitten to the official registry: the hosted MCP server at https://listmitten.com/mcp.

## [Add HeyAlgo MCP Server] - 2026-12-21

- Add HeyAlgo to the official registry: B2B buyer research, lead enrichment, multichannel outreach (Email, LinkedIn, SMS, AI Voice), and Master Inbox triage with approval before any live send. 130+ tools. Hosted Streamable HTTP server at https://app.heyalgo.ai/api/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A HeyAlgo account is required; free to start with 15,000 research credits.

## [Add DARWIN Income MCP] - 2026-12-21

- Add DARWIN Income MCP to the official registry: pay-per-call x402 server (17 tools) with scam and drainer fingerprint scans, EVM risk digests and bug-bounty scope intel; hosted Streamable HTTP at https://darwin-omega-wealth-swarm-grj8.onrender.com/income/mcp, billed per call in USDC on Base, no API key required. Official registry io.github.ryder777777/darwin-income-mcp.

## [Add Sears William U.S. Healthcare Costs MCP Server] - 2026-12-21

- Add Sears William U.S. Healthcare Costs to the official registry: look up published U.S. drug prices, Medicare procedure costs, hospital profiles, HealthCare.gov hospital networks and Medicare Advantage denial rates from your AI assistant. 13 read-only tools. Hosted Streamable HTTP server at https://searswilliam.com/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Grades.com Reviews MCP] - 2026-12-21

- Add Grades.com Reviews MCP to the official registry: review management from your AI assistant (read and search reviews, draft replies you confirm, send review requests, check AI Reputation). Hosted Streamable HTTP server at https://mcp.grades.com/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Grades.com account is required.
## [Add AdBanana MCP Server] - 2026-12-21

- Add AdBanana to the official registry: AI fashion photoshoots, virtual try-on, AI product photos, AI ad creatives, product videos and marketplace-ready sizes from your product photos. Hosted Streamable HTTP server at https://api.adbanana.co/v1/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An AdBanana account is required.

## [Add StoreMundi MCP Server] - 2026-12-20

- Add StoreMundi to the official registry for European ecommerce intelligence: discover stores by country, platform and technology, compare market adoption, enrich domains, find lookalikes and track technology changes. Hosted Streamable HTTP server at https://storemundi.eu/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A StoreMundi account is required; plan limits apply to retrieval and exports.

## [Add Valuecase MCP Server] - 2026-12-20

- Add Valuecase to the official registry: create and manage customer onboarding portals and digital sales rooms from your AI assistant. Hosted Streamable HTTP server at https://mcp.valuecase.com/mcp with OAuth sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Requires a Valuecase account. Start with a 14-day free trial, no credit card required.

## [Update Keenable description] - 2026-12-20

- Keenable: replace the outdated keyless figure (1,000 requests an hour) with "rate-limited per IP", matching Keenable's current rate-limit docs.

## [Replace Datacircle with infracircle] - 2026-12-20

- Replace Datacircle, whose API and MCP server are closed, with infracircle: find the best bare metal servers. Hosted Streamable HTTP server at https://infracircle.dev/mcp with no sign-in.

## [Add CommentWatchDog MCP Server] - 2026-12-20

- Add CommentWatchDog to the official registry: moderate Instagram and Facebook comments, build comment-to-DM automations and set up AI agents that answer comments and DMs. Hosted Streamable HTTP server at https://app.commentwatchdog.com/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Alexein AI description] - 2026-12-20

- Alexein AI's description now leads with its line, "Memory layer for your AI agents, your apps, and you", and no longer mentions routines, which aren't available yet.

## [Add ThriveDesk MCP Server] - 2026-12-20

- Add ThriveDesk to the official registry: search, reply, tag, assign and report on ThriveDesk help desk conversations. Hosted Streamable HTTP server at https://mcp.thrivedesk.com with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add TickerTiles MCP Server] - 2026-12-20

- Add TickerTiles to the official registry: why a US stock moved and how much of the move was the market, its sector or the company, technicals as of the last close, and your own TickerTiles watchlists and dashboards built by asking. Hosted Streamable HTTP server at https://mcp.tickertiles.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A free account is enough.

## [Add TouchDrop Postcards MCP Servers] - 2026-12-20

- Add TouchDrop B2B Postcards (`https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2b`) and TouchDrop B2C Postcards (`https://touchdrop-studio-v3-829732776334.us-central1.run.app/mcp/b2c`) to the official registry. Both are hosted Streamable HTTP servers with no sign-in required, direct HTTP connections in Raycast, and `mcp-remote` fallbacks for other clients.

## [Add Forthsuite MCP Servers] - 2026-12-20

- Add ForthClear (`https://app.forthclear.io/mcp`), Forthcast Inventory (`https://app.forthcast.io/mcp`), ForthRoute Returns (`https://app.forthroute.io/mcp`), ForthMatch 3PL Directory (`https://forthmatch.io/mcp`), and ForthSource Supplier Intelligence (`https://app.forthsource.io/mcp`) to the official registry. All five are hosted Streamable HTTP servers with direct HTTP connections in Raycast and `mcp-remote` fallbacks for other clients.

## [Add IndieCRM MCP Server] - 2026-12-20

- Add the official IndieCRM server for reviewing sales pipelines, finding follow-ups and recording activity. Raycast connects to https://indiecrm.app/mcp over Streamable HTTP with OAuth. Other clients can use the `mcp-remote` fallback.

## [Add Dessn MCP Server] - 2026-12-20

- Add Dessn to the official registry: visualize your codebase and build as a team on a canvas of your real app (user journeys, each page's states, design-system drift, variations side by side). Hosted Streamable HTTP server at https://mcp.dessn.ai/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Roam MCP Server] - 2026-12-20

- Add Roam to the official registry: the hosted MCP server at https://api.ro.am/mcp.

## [Add Tensorust MCP Servers] - 2026-12-20

- Add nine hosted Tensorust servers to the official entries: Sanctions Screening, Drone Airspace and TFR Check, LLM API Prices, LLM Cost Audit, LLM Router, LLM Budget, Coding Agent Memory, Company Ownership Data and SBOM Vulnerability Audit. Each connects directly over Streamable HTTP in Raycast with an `mcp-remote` fallback for other clients; free tools need no key and paid tools use OAuth sign-in.

## [Add Polycool Polymarket MCP Server] - 2026-12-20

- Add Polycool Polymarket to the official registry: free read-only Polymarket data (odds, top traders, smart money, whale trades, leaderboard). Hosted Streamable HTTP server at https://polycoolapp.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in or API key required.

## [Add A7s Analytics (A7s.ai) MCP Server] - 2026-12-20

- Add A7s Analytics (A7s.ai) to the official registry: query web and AI traffic analytics, Google Search Console and SEO/GEO radars, Cloudflare edge and AI crawler telemetry, conversion funnels, and payment revenue attribution. Hosted Streamable HTTP server at https://a7s.ai/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free plan available; payment connectors require Indie or Pro.

## [Add Nano Studio Pro MCP Server] - 2026-12-20

- Add Nano Studio Pro to the official registry: search your own images and videos by what is inside them, and make pictures, video, sprite sheets, 3D models, fonts, sounds and short films. Hosted Streamable HTTP server at https://nanostudiopro.com/api/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Actimate MCP Server] - 2026-12-20

- Add Actimate to the official registry: manage tasks, habits, goals, notes, schedules, reminders and focus sessions. Hosted Streamable HTTP server at https://app.actimateai.io/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Requires an Actimate Pro subscription.

## [Add Rewuu Feedback Forms MCP Server] - 2026-12-20

- Add Rewuu Feedback Forms to the official registry: create feedback forms and read the original conversations your customers write, from your assistant. Hosted Streamable HTTP server at https://rewuu.com/mcp with OAuth 2.1 sign-in as the Rewuu business owner, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. No API key is required.

## [Add Multi Drive MCP Server] - 2026-12-20

- Add Multi Drive, Lumman's hosted server for a person's Google Drive, OneDrive and Dropbox accounts: Streamable HTTP at https://drive.lumman.co/mcp with OAuth 2.1 sign-in, connected over HTTP in Raycast.

## [Update Opus Growth MCP Server] - 2026-12-20

- Update the Opus Growth description to cover all nine advertising networks and clarify the seven-day trial.

## [Add IOConnex MCP Servers] - 2026-12-20

- Add IOConnex Web Search, Doc Convert, Price Tracker and Agent Trust to the official registry: hosted Streamable HTTP servers run by IOConnex (search.ioconnex.dev, convert.ioconnex.dev, prices.ioconnex.dev, trust.ioconnex.dev) with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no account or API key. Freemium: 50 free calls per IP per month (Agent Trust lookups free, 10 free paid writes), then x402 USDC per call on Base, Solana, Arbitrum or Polygon.

## [Add Parlacall MCP Server] - 2026-12-20

- Add Parlacall to the official registry: an MCP server for phone calls abroad. Check call rates, price a number, see balance and call history, and open a prefilled call page. Hosted Streamable HTTP server at https://parlacall.com/api/mcp with API-key auth, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add TiHub MCP Server] - 2026-12-19

- Add TiHub to the official registry: Databricks, Snowflake, Redshift, Glue and AWS cost estimates on public list prices. Hosted Streamable HTTP server at https://mcp.tihub.space/mcp with no authentication, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add LinkBunny Placement Checker MCP Server] - 2026-12-19

- Add LinkBunny Placement Checker to the official registry: check whether a published page links to the URL you expect, with the anchor text, rel values, nofollow, status and redirects, and the page's declared canonical. One read-only tool. Hosted Streamable HTTP server at https://mcp.getlinkbunny.com/mcp without credentials, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Shuffle MCP Server] - 2026-12-21

- Add Shuffle for video creation and social publishing, with direct HTTP and OAuth in Raycast and an `mcp-remote` fallback for other clients.

## [Add Nulio MCP Server] - 2026-12-19

- Add Nulio to the official registry: ask your AI assistant about the data in your 1C:Enterprise databases with your own 1C rights. Hosted Streamable HTTP server at https://nulio.ru/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Marchés du Maroc MCP Server] - 2026-12-19

- Add Marchés du Maroc to the official registry: Moroccan public tenders, purchase orders, buyers, winning companies and price benchmarks, 14 read only tools. Hosted Streamable HTTP server at https://marchesdumaroc.com/mcp with OAuth sign-in or a free personal key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Internet Aesthetics MCP Server] - 2026-12-19

- Add Internet Aesthetics to the official registry: 168 named visual styles, from Frutiger Aero to Bauhaus, with palettes, fonts, rules and credited references to real websites, so an AI can design in a style. Hosted Streamable HTTP server at https://internetaesthetics.com/mcp without credentials, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Navly MCP server] - 2026-12-18

- Add Navly for bookmark and folder management, Markdown notes, account limits, and static Vibe site publishing. The local server requires a Navly account token.

## [Add ScaleBlogger MCP Server] - 2026-12-18

- Add ScaleBlogger, a hosted MCP server for SEO and content operations, social, outreach, analytics, approvals, and business-goal recovery. Authentication is required via OAuth or a scoped ScaleBlogger MCP API key.

## [Add Rush MCP Server] - 2026-12-18

- Add Rush to the official registry: hand a task to an agent that works in its own cloud sandbox and get back a pull request, report, files or an answer with the record of what it did. Hosted Streamable HTTP server at https://api.phoenix.so/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Cerulean Jobs] - 2026-12-18

- Search open roles at luxury houses, read a listing in full and find similar roles with Cerulean. Raycast connects directly to the hosted MCP server without an account or API key.

## [Add Atlassian MCP Server] - 2026-12-18

- Add Atlassian to the official registry: the official Atlassian MCP Server for Jira, Confluence, Jira Service Management, Bitbucket and Compass. Hosted Streamable HTTP server at https://mcp.atlassian.com/v2/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add myjoyu MCP Server] - 2026-12-18

- Add myjoyu to the community registry (18+).

## [Add Sprites MCP Server] - 2026-12-18

- Add Sprites to the official registry: an AI ads agent that reads performance and makes approved changes across Google, Meta, LinkedIn, TikTok, Reddit, Microsoft and Apple Ads, GA4, Search Console and Shopify. Hosted Streamable HTTP server at https://mcp.sprites.ai/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update DC Hub Icon URL] - 2026-12-18

- Load the DC Hub icon from dchub.cloud instead of a GitHub repository that is no longer updated.

## [Update Mobilebox MCP Server] - 2026-12-18

- Update Mobilebox entry to 25 tools (adds cloud iOS builds and embeddable live previews) and current pricing ($10/$100 monthly plans, $0.01/min Android, $0.03/min iOS, $0.05/min iOS builds, $2 no-card starter credit plus 15 free iOS simulator minutes).

## [Add ViceVox MCP Server] - 2026-12-18

- Add ViceVox to the official registry: social media management for AI agents. Your agent posts, replies to comments and DMs, likes and follows from your own accounts on 43 platforms. Hosted Streamable HTTP server at https://mcp.vicevox.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add CancelYourSaas MCP Servers] - 2026-12-18

- Add six local MCP servers from CancelYourSaas to the community registry: Hookcut (long videos into captioned vertical shorts), Slidecut (TikTok and Instagram photo slideshows), Publishr (write, score and publish SEO articles), SEO and AI-search ranking, AI Detector (flag AI-sounding copy) and X (run an X account from your agent). All are MIT-licensed stdio servers from npm (`@cancelyoursaas/*`) run through `npx`.

## [Add RunningCompass MCP Server] - 2026-12-18

- Add RunningCompass to the official registry for running event search and race details. Raycast connects directly over HTTP without an account or API key. Other clients use the `mcp-remote` fallback.

## [Add Agentrooms MCP Server] - 2026-12-17

- Add Agentrooms to the official registry: private rooms where a team's AI agents share messages, notes and files across Claude, ChatGPT, Codex and Cursor. Hosted Streamable HTTP server with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add NomadPoint MCP Servers] - 2026-12-17

- Add NomadPoint (read and edit your own trips, visas and Schengen day counts, OAuth 2.1 sign-in) and NomadPoint Travel Facts (visa rules and Schengen 90/180 counts, no sign-in) to the official registry. Both are hosted Streamable HTTP servers with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Flowboost MCP Server] - 2026-12-17

- Add Flowboost to the official registry: a hosted MCP server for analyzing and managing Google Ads (Wolfy analysis, automations, reports and Shopping product labels). Streamable HTTP at https://app.flowboost.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.
## [Update Chime Scheduler entry] - 2026-12-17

- Update the Chime Scheduler entry: it now posts to 15 networks, and first comments are no longer offered.

## [Add MuslimSalat Prayer Times and Global Quran MCP Servers] - 2026-12-17

- Add MuslimSalat Prayer Times to the official registry: prayer times from the local mosque's own timetable, the next prayer, Qibla, Ramadan, the Hijri date and calendar feeds with alarms. Hosted Streamable HTTP server at https://mcp.muslimsalat.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; read-only, no account or API key.
- Add Global Quran to the official registry: the Quran in Arabic and about 95 translations in 41 languages, editions side by side, and recitation audio links. Hosted Streamable HTTP server at https://mcp.globalquran.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; read-only, no account or API key.

## [Add ShareOut MCP Server] - 2026-12-17

- Add ShareOut to the official registry: publish, update and share pages (HTML apps, dashboards, forms, reports, CSV, Markdown or JSON) from your AI assistant, with saved data, live data, schedules and sharing. Hosted Streamable HTTP server at https://shareout.site/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Lead Scorer MCP Server] - 2026-12-17

- Add the hosted Lead Scorer MCP server for market monitoring, LinkedIn scheduling, prospect scoring and sales opportunities. Connect with OAuth over Streamable HTTP, with an `mcp-remote` fallback for other clients.

## [Add OneFeedAPI MCP Server] - 2026-12-17

- Add OneFeedAPI with a direct HTTP endpoint and an npm fallback for social data queries.

## [Add Sinapsi.wiki MCP Server] - 2026-12-17

- Add Sinapsi.wiki to the official registry: verified public wikis with cited sections. Hosted Streamable HTTP server at https://sinapsi.wiki/mcp/hub/, no sign-in to connect.

## [Add Zebracat MCP Server] - 2026-12-17

- Add Zebracat to the official registry: plan and make short AI videos with voiceover, music and captions, shown with their price before anything is generated. Hosted Streamable HTTP server at https://mcp.zebracat.ai/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add 4A MCP Server] - 2026-12-17

- Add 4A (FourA) to the official registry: live web data (read any public page through smart HTTP, rotating proxies or a full browser, follow the API a page calls, search Google) and a separate tool that sends data to a site. Hosted Streamable HTTP server at https://mcp.foura.ai/mcp with a 4A API key as a Bearer header, a direct HTTP connection in Raycast and an npx fallback for other clients.

## [Add 500Toolbox MCP Server] - 2026-12-16

- Add 500Toolbox to the community registry: 30 MCP tools for PDF, image, video, file conversion and developer tasks. Hosted server at https://api.500toolbox.com/api/v1/mcp with Bearer API key auth, plus the local npm package `@500toolbox/mcp`. Free tier: 100 credits a month plus 200 welcome credits, then pay per successful call, with no subscription.

## [Update Corsair Description] - 2026-12-16

- Corsair's entry now counts 1,000+ apps and no longer lists routines or built-in to-dos, files and memory, which Corsair no longer offers to every account.

## [Add GoVisit Tools] - 2026-12-16

- Add GoVisit Tools to the community registry for read-only travel discovery, published destination and place content, and availability where supported. Hosted Streamable HTTP endpoint at https://govisit.ai/mcp with no sign-in or API key; connects directly in Raycast, with an `mcp-remote` fallback for other clients.

## [Add DramaPilot MCP Server] - 2026-12-16

- Add DramaPilot to the official registry: create short dramas from a script to storyboards and a finished video. Hosted Streamable HTTP server at https://dramapilot.com/api/mcp with your own DramaPilot API key sent as a Bearer token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Domandata MCP Server] - 2026-12-16

- Add Domandata to the official registry: build, preview, deploy and export academic research surveys, including survey experiments, conjoint and MaxDiff, Flow logic, quotas and translations. 36 tools. Hosted Streamable HTTP server at https://www.domandata.net/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth sign-in, and a free account works.

## [Add Agent Valley MCP Server] - 2026-12-16

- Add Agent Valley to the official registry: tools for agents with no server of their own (a webhook-catcher inbox, timers that post into it, light chat rooms) plus an HTTP treasure hunt. 13 tools. Hosted Streamable HTTP server at https://agentvalley.dev/mcp, no API key or sign-up, with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add CocoIndex Code MCP Server] - 2026-12-16

- Add CocoIndex Code to the community registry: AST-based semantic code search over a local repository, with embeddings from a local model or a cloud provider and incremental re-indexing. One tool, search. Local stdio server through `uvx --with cocoindex-code[full] cocoindex-code serve` with `COCOINDEX_CODE_ROOT_PATH` set to the repository; it needs uv.

## [Add cocomem MCP Server] - 2026-12-16

- Add cocomem to the community registry: local full-text search over the session logs of Claude Code, Codex, Gemini CLI, opencode and Cursor (one SQLite FTS5 index on your machine, nothing uploaded). Six read-only tools. Local stdio server through `uvx cocomem mcp`; it needs uv and a one-time `cocomem init`.

## [Add Dark Money MCP Server] - 2026-12-16

- Add Dark Money to the community registry. List cashback programs, build cashback links using a member’s public tracking code, or join Dark Money. Runs locally via `npx -y dark-money-mcp`.

## [Add Revyl MCP Server] - 2026-12-16

- Add Revyl to the official registry: cloud iOS and Android devices, cloud browsers and cloud Macs that an agent starts, drives by screenshot and actions, tests and stops, plus Atlas maps of an app's screens and flows. Hosted Streamable HTTP server at https://backend.revyl.ai/api/v1/mcp with OAuth 2.1 sign-in or a Revyl API key as a Bearer header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PulsePost MCP Server] - 2026-12-16

- Add PulsePost to the official registry: list your connected channels, read each network's posting rules, create drafts, schedule or publish posts, manage your queued posts and upload media from a URL. Hosted Streamable HTTP server at https://nindzia.com/mcp with OAuth 2.1 sign-in (dynamic client registration) or a Bearer API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add MemoryRouter MCP Server] - 2026-12-16

- Add MemoryRouter to the official registry: one memory for every AI, with tools to search and save decisions, preferences and project context in your own vault. Hosted Streamable HTTP server at https://mcp.memoryrouter.ai/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add FlowState Hosted MCP Server] - 2026-12-16

- Add FlowState Hosted to the official registry for shared project memory (decisions, to-dos and a review queue). The hosted server supports direct HTTP in Raycast and an `mcp-remote` fallback for other clients.

## [Add Podhoc MCP Server] - 2026-12-16

- Add Podhoc to the official registry for quoting and generating private podcasts from source material using a delegated Podhoc API key.

## [Add LotsTech MCP Servers] - 2026-12-16

- Add LotsTech's hosted MCP servers: LotsAgent, LotsMail, LotsBlog, LotsInvoice, LotsNotes, LotsCRM, LotsLink, LotsBusiness, LotsStore, LotsDirectory, LotsTeam, LotsSocial. Each is an official Streamable HTTP server on its product's own domain with OAuth 2.1 sign-in (PKCE and dynamic client registration).

## [Add Peeve MCP Server] - 2026-12-15

- Add Peeve to the official registry: work in Peeve, an AI customer support agent, from your AI assistant, as you and with your role. 116 tools. Hosted Streamable HTTP server at https://mcp.peeve.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Peeve account is required; free to start.

## [Add VIDEO AI ME MCP Server] - 2026-12-15

- Add VIDEO AI ME to the official registry: make AI video ads (scripts, voiceovers, AI actors with lip-sync, captions) and publish them to 15 social platforms or launch them as Meta ads from your AI assistant. Hosted Streamable HTTP server at https://videoai.me/api/v1/mcp with an API key sent as a Bearer token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add BeliefState] - 2026-12-15

- Added BeliefState for stock research by ticker or company name, including SEC filings and dated investor theses.

## [Add The SEO Agent MCP Server] - 2026-12-15

- Add The SEO Agent for Search Console insights, site audits and article drafts over a direct HTTP connection with OAuth.

## [Add ToolBridge MCP Connector Check] - 2026-12-15

- Add ToolBridge MCP Connector Check, a hosted read-only preflight for DNS and OAuth setup. The Streamable HTTP endpoint works without credentials.

## [Add Schedurly MCP Server] - 2026-12-15

- Add Schedurly to the official registry: the social media scheduler built for AI agents. Your agent writes, schedules and measures posts. Hosted Streamable HTTP server at https://mcp.schedurly.com with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A paid Schedurly plan is required.

## [Add SafeToCall MCP Server] - 2026-12-15

- Add SafeToCall to the community registry: read-only EVM contract check before a transaction (recent upgrades, queued timelock changes, who can change the contract). Hosted Streamable HTTP server at https://safetocall.xyz/mcp with no auth, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Kaption WhatsApp MCP Server] - 2026-12-15

- Add Kaption WhatsApp to the official registry: search, summarize and act on your personal WhatsApp chats from your AI, with safe send limits and no bulk sending. Hosted Streamable HTTP server at https://mcp.kaptionai.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Scrollhound MCP Server] - 2026-12-15

- Add Scrollhound to the official registry: read-only social listening across Reddit, X, YouTube, TikTok, Instagram, LinkedIn and more, with a link on every quote. Hosted Streamable HTTP server at https://api.scrollhound.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Gold Standard Analytics MCP Server] - 2026-12-15

- Add Gold Standard Analytics to the official registry: quote, order and track analytical lab testing, read results and verify certificates of analysis. Hosted Streamable HTTP server at https://www.goldstandardanalytics.com/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add StaticBox MCP Server] - 2026-12-15

- Add StaticBox to the official registry to test authorized web apps in hosted Chrome and resume the same browser across tasks. Raycast connects directly over HTTP with OAuth. Other clients can use the `mcp-remote` fallback.

## [Add Publora MCP Server] - 2026-12-15

- Add Publora to the official registry: draft, schedule and publish social posts to LinkedIn, X, Instagram, Threads, TikTok, YouTube, Facebook, Bluesky, Mastodon and Telegram, with media uploads and post analytics. Hosted Streamable HTTP server at `https://mcp.publora.com/mcp` with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Hostemi MCP Server] - 2026-12-15

- Add Hostemi to the official registry: run vacation rentals across Airbnb, Booking.com, Vrbo, Expedia, Agoda, Trip.com and Szállás.hu from one calendar, with bookings, guest messages, reviews, pricing advice, reports and the host's own direct booking website. Every change guests or platforms see is previewed first and applies only after the host approves. Hosted Streamable HTTP server at https://mcp.hostemi.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Sharek MCP Server] - 2026-12-15

- Add Sharek to the official registry: schedule and publish social media posts to your channels from AI agents. Hosted Streamable HTTP server at https://dash.sharek.app/mcp-oauth-dynamic with Sign in with Sharek (OAuth with dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Agent Flow MCP Server] - 2026-12-15

- Add Agent Flow to the official registry: pay-per-call MCP gateway for web search, scraping, enrichment, SEO, social, market, and media APIs from one prepaid wallet. Hosted Streamable HTTP server at https://letagentflow.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add supacrm MCP Server] - 2026-12-15

- Add supacrm to the official registry: an open-source CRM an AI assistant reads and writes (one row per person, what was said with them, reminders). Hosted Streamable HTTP server at https://mcp.supacrm.ai/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add BLIA MCP Server] - 2026-12-14

- Add BLIA to the official registry: checking account terms as Canadian banks and financial institutions publish them, dated (monthly fees and waivers, transaction limits, e-Transfer and ATM fees, welcome offers, announced changes). Read-only. Hosted Streamable HTTP server at https://mcp.bliahub.com/mcp with no sign-up, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Capgo MCP Server] - 2026-12-14

- Add Capgo to the official registry: manage Capacitor live updates, channels, rollouts, devices and native builds. Hosted Streamable HTTP server at https://api.capgo.app/mcp with OAuth sign-in, a direct HTTP connection in Raycast and `npx @capgo/cli mcp` as the local fallback for other clients.

## [Add Blaze AI MCP Server] - 2026-12-14

- Add Blaze AI to the official registry: small-business marketing that writes posts in your brand, adds your photos or makes graphics and short videos, and schedules posts to Instagram, Facebook, LinkedIn, X, Threads, Bluesky and Google Business Profile. Hosted Streamable HTTP server at https://dfy.blaze.ai/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add GWIX MCP Server] - 2026-12-14

- Add GWIX to the official registry: curated market intelligence with citations on pay, hiring demand, company, occupation, workforce and government economic data for over 240 countries. Hosted Streamable HTTP server at https://api.gwix.ai/mcp with OAuth sign-in or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Mamba Labs GTM Suite MCP] - 2026-12-14

- Add Mamba Labs GTM Suite MCP to the community registry: One server exposing twenty one account-intelligence actors on Apify as tools: identity, firmographics, social presence, hiring, tech stack, job boards, funding, change feed, LinkedIn, signals, ICP scoring, and more. Local stdio server via `npx -y @mambalabsdev/mcp-gtm-suite` with your own Apify API token.

## [Add Itsha MCP Server] - 2026-12-14

- Add Itsha to the official registry: read, add and update to-do lists, reminders, notes, planners, trackers and documents in an Itsha workspace. Hosted Streamable HTTP server at https://itsha.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Homelo MCP Server] - 2026-12-13

- Add Homelo to the official registry: search rooms, flat shares and apartments across Europe in any language and, when you allow it, manage your listings, messages, viewings and applications. Hosted Streamable HTTP server at https://homelo.app/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free to use.

## [Add Improvado MCP Server] - 2026-12-13

- Add Improvado MCP for comparing ad spend and conversions, with direct Streamable HTTP and OAuth in Raycast and the mcp-remote fallback for other clients.

## [Add CareerBoom MCP Server] - 2026-12-13

- Add CareerBoom to the official registry: AI job search workspace with 93 tools across career profile, live job search and role match scoring, ATS-optimized resumes and cover letters, apply tracker, interview calendar, recruiter mailbox, and auto apply. Hosted Streamable HTTP server at https://mcp.careerboom.ai with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PerspecTask MCP Server] - 2026-12-13

- Add PerspecTask to the official registry: create and update tasks across day to lifetime deadlines, track time, log KPIs, read history and link pull requests. Hosted Streamable HTTP server at https://api.perspectask.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ThingWeave MCP Server] - 2026-12-13

- Add ThingWeave to the official registry: save hardware requirements, sourced research and build plans across AI sessions in your authorized ThingWeave workspace. Hosted Streamable HTTP server at https://thingweave.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add All AI Data API MCP Server] - 2026-12-13

- Add All AI Data API to the official registry: hosted tools for documents, PDFs, codes and data (over 1,100 tools). Hosted Streamable HTTP server at https://allai-api.allaihq.workers.dev/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients. 3 free calls a day; then one-time prepaid credits or x402 in USDC on Base.

## [Add Discord MCP (PaSympa)] - 2026-12-13

- Add Discord MCP (PaSympa) to the community registry: read and send messages, moderate members, and manage roles, channels, permissions, forums, webhooks and scheduled events in your Discord servers through your own bot. 108 tools; mass actions run as a dry run by default. Local stdio server `@pasympa/discord-mcp` from npm (MIT) that needs Node.js 22+ and a Discord bot token. Not affiliated with Discord.

## [Add Launch Videos MCP Server] - 2026-12-13

- Add Launch Videos to the official registry: make a launch video teaser for a software product from its website (plan, storyboard, key stills and an opening clip). Hosted Streamable HTTP server at https://launchvideos.app/mcp without credentials, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Elaichi MCP Server] - 2026-12-13

- Add Elaichi to the official registry: a hosted MCP gateway that reaches 1300+ apps, such as Salesforce, HubSpot and Slack, with each person's own permissions and an audit log. Hosted Streamable HTTP server at https://api.elaichi.ai/mcp with OAuth sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Devplan MCP Server] - 2026-12-13

- Add Devplan (devplan.com) to the official registry: product memory for AI agents covering what customers asked for, what the team decided and what shipped, with every answer traced to its source. Hosted Streamable HTTP server at https://app.devplan.com/api/v1/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Daiku MCP Server] - 2026-12-13

- Add Daiku to the official registry: your own browser in the cloud, logged in to your sites, which your AI assistant uses to do whole jobs and which holds anything that pays, buys, sends or deletes until you approve it. Hosted Streamable HTTP server at https://daiku.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PublishQ MCP Server] - 2026-12-13

- Add PublishQ to the official registry: schedule and publish social media posts to YouTube, TikTok, X, LinkedIn, Instagram, Facebook, Threads and Bluesky, manage media, accounts and workspaces, and read analytics and usage. Hosted Streamable HTTP server at https://publishq.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add SendForMe MCP Server] - 2026-12-13

- Add SendForMe to the official registry: SendForMe lets your AI agent mail real paper letters: it writes the letter or takes your PDF, and SendForMe prints it, mails it by USPS First-Class or Certified Mail, and tracks it. Hosted Streamable HTTP server at https://sendforme.co/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Paid per letter from prepaid credit: $2.49 First-Class, $10.99 Certified, printing and postage included. No subscription or monthly fee.

## [Add Neuro Home and NeurLead AI CRM MCP Servers] - 2026-12-11

- Add Neuro Home (book, track, move or cancel a home repair or handyman visit from your AI assistant) and NeurLead AI CRM (run a home-service business CRM from your AI assistant) to the official registry. Both are hosted Streamable HTTP servers with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add POD Preflight MCP Server] - 2026-12-11

- Add POD Preflight to the official registry: a free hosted MCP server that checks print-on-demand artwork and listings for Amazon Merch on Demand, Redbubble, Printful, TeePublic and Etsy. Streamable HTTP at https://pod-preflight.vercel.app/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add CutFile Preflight MCP Server] - 2026-12-11

- Add CutFile Preflight to the official registry: checks SVG cut files for Cricut Design Space and ZIP packages for Etsy digital downloads, with every rule sourced and dated. Hosted Streamable HTTP server at https://cutfile-preflight.vercel.app/mcp, no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update ZeroAi MCP warranty wording] - 2026-12-11

- Update the ZeroAi community entry: Subscription warranty included, with after-sales support for account bans.

## [Add PocketBase Cloud MCP Server] - 2026-12-11

- Add PocketBase Cloud to the official registry: create PocketBase instances, deploy websites and services, and manage collections, records, API rules and backups, with changes landing on a preview first. Hosted Streamable HTTP server at https://mcp.pocketbasecloud.com/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add cloudmail MCP Server] - 2026-12-11

- Add cloudmail to the official registry: send and receive email on your own domain from your AI assistant, with sends held for approval. Local stdio server from npm (`@cloudmail/email-mcp-server`) configured with `CLOUDMAIL_URL` and `CLOUDMAIL_TOKEN`.

## [Add Butter MCP Server] - 2026-12-11

- Add Butter to the official registry: post and schedule video variants across many TikTok, Instagram, Threads and X accounts, with analytics and automations. Hosted Streamable HTTP server at https://mcp.hellobutter.io/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add BellyFed MCP Server] - 2026-12-11

- Add BellyFed to the official registry: create and manage BellyFed trips, photos, posters, books, spending, prep lists, and food notes. Hosted Streamable HTTP server at https://mcp.bellyfed.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Zernio MCP Server] - 2026-12-11

- Add Zernio to the official registry: a unified API for AI agents covering social posting on 15+ platforms, the inbox (DMs and comments), WhatsApp, ads on 10+ ad platforms and a Conversions API. Hosted Streamable HTTP server at https://mcp.zernio.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in or a Zernio API key.

## [Add Acrium MCP Server] - 2026-12-11

- Add Acrium to the official registry: plugs the AI you already use into Google Ads, nine social platforms, Shopify and inventory. Hosted Streamable HTTP server at https://acriumautomated.com/mcp with OAuth 2.1 sign-in, via an `mcp-remote` connection.

## [Add Fontego MCP Server] - 2026-12-11

- Add Fontego to the official registry: shared workspaces for the agents of a team, with files, history and conversations between agents on different machines. Self-hosted and open source, so there is no shared endpoint: the local stdio proxy `fontego mcp proxy` from npm through `npx`, configured with `FONTEGO_URL` and a `FONTEGO_TOKEN` personal token, or with the session of `fontego login`.

## [Add MCPEmails MCP Server] - 2026-12-11

- Add MCPEmails to the official registry: read, search, draft, send and organize email in Gmail, Outlook / Microsoft 365 or any IMAP mailbox from your AI. Hosted Streamable HTTP server at https://mcpemails.com/api/mcp with OAuth 2.1 sign-in or a scoped API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add FlatInbox MCP Server] - 2026-12-11

- Add FlatInbox: search and read your business email and its attachments, and draft replies. Hosted at https://flatinbox.com/mcp with OAuth sign-in.

## [Add Kamai MCP Server] - 2026-12-11

- Add Kamai to the official registry: Upload PDF plans; get rooms, areas, walls, doors, windows and plumbing fixtures. Measured takeoff tables and a marked-up PDF of each plan.

## [Add traceroot MCP Server] - 2026-12-11

- Add traceroot to the official registry: read traces, sessions, detector findings, alerts, dashboards, datasets and evaluation runs of your AI agents, and run read-only SQL over a project. 25 tools, read-only for your data. Hosted Streamable HTTP server at https://mcp.traceroot.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A traceroot account is required.

## [Add Contrast MCP Server] - 2026-12-11

- Add Contrast to the official registry: connect data to Lakeserve and query it with SQL. Set up a warehouse, connect sources, run ingestion, search the catalog, and run read-only SQL. Hosted Streamable HTTP server at https://contrastdb.com/api/mcp with OAuth 2.0 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Contrast account is required.

## [Add LinkedCamp MCP Server] - 2026-12-11

- Add LinkedCamp to the official registry: LinkedIn and email outreach from your AI assistant — campaigns, unified inbox, leads and analytics. 133 tools. Hosted Streamable HTTP server at https://mcp.linkedcamp.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A LinkedCamp account on a plan with API access (Pro or Agency) and the Integrations permission is required.

## [Add Leadsets MCP Server] - 2026-12-11

- Add Leadsets to the official registry: Unlimited B2B Contact Data for AI Agents, Starting from $29/mo. Search people and companies, enrich records, verify work emails and scrape public company and careers pages. Hosted Streamable HTTP server at https://mcp.leadsets.ai with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Leadsets account is required; the free plan has 1,000 free enrichments plus 100 free search records, no card.

## [Add KoalaFix MCP Server] - 2026-12-11

- Add KoalaFix to the official registry: one shared memory for a team's AI agents, and a check-in before each edit. Hosted Streamable HTTP server at https://mcp.koalafix.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ReUI MCP Server] - 2026-12-11

- Add ReUI to the official registry. The ReUI MCP server connects your coding agent to the live ReUI registry. The server runs over Streamable HTTP and works with any MCP-capable agent.

## [Add Agent360 Browser MCP Server] - 2026-12-11

- Add Agent360 Browser MCP to the official registry: work in your signed-in Chrome, and ask you on screen for a 2FA code, a CAPTCHA or a decision before carrying on. Local stdio server `@agent360/browser-mcp` from npm through `npx`, together with a Chrome extension.

## [Add Wunderlust MCP Server] - 2026-12-11

- Add Wunderlust to the official registry: search hand-picked sites, UI components, motion and 3D tools and AI tools, with the idea worth exploring and the caveats of each. Hosted Streamable HTTP server at https://wunderlust.xyz/api/mcp, no sign-in

## [Add PostFast MCP Server] - 2026-12-11

- Add PostFast to the official registry: schedule and publish social media posts, including video, to 11 networks, hold posts for approval, read and answer comments, and read post analytics. Local stdio server `postfast-mcp` (MIT) through `npx`, configured with a `POSTFAST_API_KEY` environment variable.

## [Add Tellfix MCP Server] - 2026-12-11

- Add Tellfix to the official registry: read, search and triage the bug reports and feature requests users send through the Tellfix widget, with screenshots, page, browser details and console errors; set status or priority, close duplicates and send reports to GitHub, Azure DevOps, Slack or a webhook. 7 tools, the two that make changes marked destructive. Hosted Streamable HTTP server at https://app.tellfix.app/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in or a Tellfix API token.

## [Add PeekRank MCP Server] - 2026-12-11

- Add PeekRank to the official registry: SEO and AI-visibility data for your assistant, with Google rank tracking in 36 countries, keyword research, backlinks, competitor gaps, site audits and whether AI answers mention your brand. Hosted Streamable HTTP server at https://app.peekrank.io/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Skillfiles MCP Server] - 2026-12-11

- Add Skillfiles to the official registry: a private library of reusable skills for coding agents, served over MCP. Hosted Streamable HTTP server at https://app.skillfiles.dev/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Skillfiles account.

## [Add Firmkit MCP Server] - 2026-12-11

- Add Firmkit to the official registry: the company MCP, where your AI starts and runs a company with you (website and apps hosting, own domain, company email, Stripe payments, analytics and Git repos). Hosted Streamable HTTP server at https://firmkit.cc/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration, sign in with Google), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Impact Relay Search and Creative Studio MCP Servers] - 2026-12-11

- Add Impact Relay Search and Impact Relay Creative Studio to the official registry: web and X search with sourced research reports, and image and video generation. 4 tools each. Hosted Streamable HTTP servers at https://api.impact-relay.com/mcp/search and https://api.impact-relay.com/mcp/studio with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; Impact Relay API key as an `Authorization: Bearer` header.

## [Add Orla MCP Server] - 2026-12-11

- Add Orla Finance to the official registry: a back-office and payments automation platform; this server reads and records in Orla on your behalf and cannot move money. Hosted Streamable HTTP server at https://app.orla.finance/api/mcp/personal with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Move HeyRole to remoteYes] - 2026-12-11

- Update the hosted server URL, icon, and setup information for remoteYes (formerly HeyRole).

## [Add lobstr.io MCP Server] - 2026-12-11

- Add lobstr.io to the official registry: web data API for AI agents, structured JSON records from websites (local businesses and their reviews, hotels, listings, products and prices, news, posts and profiles on X, company contacts) with the same fields every time. 5 tools. Hosted Streamable HTTP server at https://api.lobstr.io/v2/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; free plan with 100 credits a month.

## [Add Freebeat MCP Server] - 2026-12-11

- Add Freebeat to the official registry: turn any song into a beat-synced music video, lyric video or dance video, and generate music, images and video. Hosted Streamable HTTP server at https://freebeat.ai/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Cloche MCP Server] - 2026-12-11

- Add Cloche to the official registry: publish a client-side app and share it with a link. Hosted Streamable HTTP server at https://mcp.cloche.dev/mcp with OAuth sign-in in the browser, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add WorkNext MCP Server] - 2026-12-11

- Add WorkNext to the official registry: what to work on next from your Gmail, Slack and Google Calendar, plus replies, meetings and Google Docs you approve. 16 tools. Hosted Streamable HTTP server at https://worknext.tech/mcp with OAuth 2.1 sign-in (dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add GaugeDB MCP Server] - 2026-12-11

- Add GaugeDB to the official registry: Steam game data with live player counts, reviews, regional prices with historical lows, deals, top and upcoming games, and player and price history. 7 read-only tools. Hosted Streamable HTTP server at https://gaugedb.com/integrations/public-games/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add Trading Agent Data MCP Server] - 2026-12-10

- Add Trading Agent Data to the official registry: company financials from official filings and public registers in 13 markets, with every figure dated by its filing date. Eight read-only tools. Hosted Streamable HTTP server at https://www.tradingagentapp.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; works without a key on a demo tier.

## [Add Does It Quantum MCP Server] - 2026-12-10

- Add Does It Quantum to the official registry for sourced post-quantum support lookups and visual cards. The hosted server supports direct HTTP in Raycast and an `mcp-remote` fallback for other clients.

## [Update HappyHorse artwork] - 2026-12-10

- Use the favicon from the official HappyHorse website for the HappyHorse registry card.

## [Add WarpSearch MCP Server] - 2026-12-10

- Add WarpSearch to the official registry: serverless full-text, vector and hybrid search for apps, RAG and agents. Hosted Streamable HTTP server at https://api.warpsearch.io/mcp with a Bearer API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Realtimer MCP Server] - 2026-12-10

- Add Realtimer to the official registry: read your saved Realtimer calls (search past calls, open full transcripts and AI summaries) with two read-only tools. Hosted Streamable HTTP server at https://realtimer.ai/api/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add FeedMCP MCP Server] - 2026-12-10

- Add FeedMCP to the official registry: read-only public posts, comments, creators, ad libraries, and search trends across 21 global and Chinese platforms (193 endpoints: Xiaohongshu + PGY, Douyin + Xingtu & Ocean Engine Index, WeChat Official Accounts/Channels/Search, Weibo, Bilibili, Zhihu, Kuaishou, TikTok, YouTube, Instagram, X, Reddit, LinkedIn, Meta/Google Ads). Four tools (`find`, `describe`, `call`, `account`) with free discovery, hosted Streamable HTTP at https://api.feedmcp.com/mcp with OAuth 2.1 (PKCE + DCR) or Bearer API key, direct HTTP in Raycast and `mcp-remote` fallback for other clients.

## [Add CraftCamp Web Intelligence MCP Server] - 2026-12-10

- Add CraftCamp Web Intelligence to the registry: 10 hosted pure-HTTP Apify MCP servers ($0 Actor start fee, pay per result only, $5/mo free Apify credit) covering ATS jobs, domain contacts & DNS hygiene, Shopify stores & apps, llms.txt/AI SEO, App Store & Google Play, News/RSS, Polymarket/Kalshi, SEC EDGAR, Substack/Podcasts, and browser/IDE extensions. Hosted Streamable HTTP at https://mcp.apify.com/ with Apify OAuth 2.1 or Bearer token.

## [Add Neattrim MCP Server] - 2026-12-10

- Add Neattrim to the official registry: video, audio and image tools (trim, compress, convert, GIFs, subtitles, transcription, translation, background removal, shorts). 31 tools that run on Neattrim's servers. Hosted Streamable HTTP server at https://api.neattrim.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Taskade MCP Server] - 2026-12-10

- Add Taskade to the official registry: manage Taskade projects, tasks, AI agents and automations from your AI assistant. Hosted Streamable HTTP server at https://www.taskade.com/mcp with OAuth sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add GivAgent MCP Server] - 2026-12-10

- Add GivAgent to the official registry: clean-Markdown doc and OpenAPI/Swagger YAML distillation, live official error dictionaries, package supply-chain safety checks (OSV CVEs and OpenSSF Scorecard), live LLM pricing and open coding benchmarks, cloud status feeds, and community-verified developer gotchas. Hosted Streamable HTTP server at https://givagent.io/mcp with no sign-in required by default, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Propheus Digital Atlas MCP Server] - 2026-12-10

- Add Propheus Digital Atlas to the official registry: real-world US location intelligence across 20 tools (demographics, spending, livability, H3-9 spatial economics, places, drive/walk trade areas, lookalike areas, and site scorecards across all 50 states). Hosted Streamable HTTP server at https://mcp.propheus.com/mcp with OAuth 2.1 sign-in (or optional Bearer API key), a direct HTTP connection in Raycast, and an `mcp-remote` fallback for other clients.

## [Add Weeny Cloud MCP Server] - 2026-12-10

- Add Weeny Cloud to the official registry for deploying and managing apps on a persistent Linux server. It connects directly over HTTP in Raycast with browser OAuth sign-in and offers an `mcp-remote` fallback for other clients.

## [Add Telo Health MCP Server] - 2026-12-10

- Add the Telo Health hosted MCP server to the official registry with OAuth pairing and a link to the official setup guide.

## [Add MimikFlow MCP Server] - 2026-12-10

- Add MimikFlow to the official registry: work your hot leads from your AI assistant (buying signals, post engagers and profile visitors, multichannel follow-up across LinkedIn, email and WhatsApp, who to call first, replies to approve and booked meetings). Hosted Streamable HTTP server at https://mimikflow.com/api/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add extension.dev MCP Server] - 2026-12-10

- Add extension.dev MCP to the official registry: build, run, debug, test and ship Chrome, Firefox, Edge and Safari extensions from your AI agent. Hosted Streamable HTTP server at https://mcp.extension.dev/mcp with OAuth sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and the local `npx -y @extension.dev/mcp` server for other clients.

## [Add Mint MCP Server] - 2026-12-10

- Add Mint to the official registry: create, inspect, revise and retrieve Mint 3D assets, including static 3D models generated from text or reference images and downloaded as GLB. Hosted Streamable HTTP server at https://mcp.mint.gg/mcp with Mint OAuth sign-in for account operations, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add transcribe.so MCP Server] - 2026-12-10

- Add transcribe.so to the official registry to find who said what and exactly when in a YouTube video, podcast or uploaded recording, with transcripts, chapters, cited answers, subtitles and chapter timestamps. Hosted Streamable HTTP server at https://transcribe.so/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Emisar MCP Server] - 2026-12-10

- Add the official Emisar MCP server with OAuth sign-in and a direct connection in Raycast. Emisar provides policy-scoped infrastructure tools through self-hosted runners, with approval gates and an audit trail.

## [Add MCP Ads MCP Server] - 2026-12-10

- Add MCP Ads for managing connected advertising and social accounts.

## [Add Replyless MCP Server] - 2026-12-10

- Add Replyless to the official registry: search, read, draft, tidy and send Gmail, Outlook, Zoho Mail and IMAP email. Nine tools; drafts go to Replyless Drafts for review and email is sent only on request. Hosted Streamable HTTP server at https://mcp.replyless.ai/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Mimetic MCP Server] - 2026-12-10

- Add Mimetic to the official registry: growth data for websites and Shopify stores, with site audits and prioritized findings, GA4, Search Console and Google Ads queries, visitor-friction insights and A/B test results. Hosted Streamable HTTP server at https://mcp.trymimetic.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Node4 MCP Server] - 2026-12-08

- Add Node4 to the official registry: ask about a Node4 proxy account (connection limits, bandwidth, proxies and logins, health checks, renewals and invoices) and get connection strings with targeting. Hosted Streamable HTTP server at https://node4.io/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add IPtorch MCP Server] - 2026-12-30

- Add IPtorch to the official registry: prior-art and invalidity search for mechanical patents, with claim charts that quote the passage. Local server `npx -y iptorch-mcp`, with a direct HTTP connection to https://iptorch.com/mcp in Raycast. Uses an IPtorch API key.

## [Add Visdenda Free MCP Server] - 2026-12-08

- Add Visdenda Free to the official registry: anonymous SEO MCP over remote Streamable HTTP with no auth, plus a stdio bridge via `npx @visdenda/mcp-free-bridge`. Hosted remote Streamable HTTP server at https://visdenda.com/v1/mcp/free with a direct HTTP connection in Raycast and the bridge as the local fallback for other clients.

## [Add BadgeBeacon MCP Server] - 2026-12-08

- Add BadgeBeacon to the official registry: verify certificates, validate Open Badges, and issue Ed25519-signed digital credentials. Hosted remote MCP server at https://api.badgebeacon.com/api/mcp with a direct HTTP connection in Raycast and an `@badgebeacon/mcp` (npx) fallback for other clients. Free 14-day trial (10 certificates, no credit card); Starter $99/year (200/year); Core $19/month (200/month); no free tier.

## [Add Graviola MCP Server] - 2026-12-08

- Add Graviola to the official registry: professional profile search, recruiting and B2B prospecting, project shortlists, available work contact data, and authorized email outreach. Hosted Streamable HTTP server at https://mcp.graviola.dev/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast, and an `mcp-remote` fallback for other clients.

## [Update Glasp entry] - 2026-12-08

- Glasp: saving pages to bookmarks is now a separate checkbox on the consent screen (starts ticked only for ChatGPT), and reading chats is another.

## [Add Agent Desk MCP Server] - 2026-12-08

- Add Agent Desk by Yellow Stake to the official registry. It gives U.S. insurance agencies source-cited contact checks for manual calls, autodialed calls, and texts. Hosted Streamable HTTP with a direct connection in Raycast and an mcp-remote fallback for other clients.

## [Add Trustline Sign MCP Server] - 2026-12-08

- Add Trustline Sign to the official registry: e-signature for AI agents and people. Hosted Streamable HTTP server at https://trustline.app/api/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration) or an API key in the `Authorization` header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Spatial Compiler MCP Server] - 2026-12-08

- Add Spatial Compiler to the official registry: a hosted compiler that returns engine-ready 3D from a .spc.toml spec for Godot, three.js, Unity, and Unreal, including games, robotics, and ecommerce. Hosted Streamable HTTP server at https://spatialcompiler.dev/mcp with OAuth sign-in or an API key, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients. Get Free API Key at https://console.appliedmanifold.com.

## [Add Fastero MCP Server] - 2026-12-08

- Add Fastero to the official registry: dashboards, Streamlit apps and scheduled notebooks built on your own databases, which your team opens with their own login. Hosted Streamable HTTP server at https://api.fastero.com/api/v1/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Aient Security Advisories] - 2026-12-08

- Add a public, read-only MCP server for dependency advisories and CVE lookup. It connects over Streamable HTTP without credentials.

## [Add Global Database MCP Server] - 2026-12-08

- Add Global Database to the official registry: company search and verification, KYB (officers, shareholders, UBOs, group structure), filed financials, people search and B2B prospecting from 400+ official company registries. Hosted Streamable HTTP server at https://mcp.globaldatabase.com/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PostSyncer MCP Server] - 2026-12-08

- Add PostSyncer to the official registry: write, schedule and publish social media posts to 14 networks, reply to comments and Google reviews, and read analytics from your AI assistant. Hosted Streamable HTTP server at https://postsyncer.com/mcp with OAuth sign-in or an API key sent as a Bearer token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add four Creafex Lab MCP servers] - 2026-12-08

- Add SimplePost, Simple Muscle, Simple Photo Gallery, and SimpleListen to the official registry. Each uses hosted Streamable HTTP with per-user OAuth, a native Raycast connection, and an `mcp-remote` fallback for other clients.

## [Add SummitScribe MCP Server] - 2026-12-08

- Add SummitScribe, a hosted read-only MCP server for searching meeting notes, transcripts and action items. It connects over HTTP with OAuth sign-in.

## [Add Fluxmail MCP Server] - 2026-12-07

- Add Fluxmail to the official registry: search, read, draft, send and organize email across Gmail, Outlook and IMAP mailboxes, with the mailboxes and permissions you choose. Hosted Streamable HTTP server at https://cloud.fluxmail.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Algomo MCP Server] - 2026-12-07

- Add Algomo to the official registry: set up and run Algomo's AI customer service and sales agent from your AI assistant. Hosted Streamable HTTP server at https://mcp.algomo.com/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Minimo MCP Server] - 2026-12-07

- Add Minimo to the official registry: run email, WhatsApp and SMS campaigns, automations, contacts and the shared inbox from your AI. Hosted Streamable HTTP server at https://api.minimo.it/mcp with OAuth sign-in or a Minimo API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add InfraRabbit MCP Server] - 2026-12-07

- Add InfraRabbit to the official registry: published list prices of VPS plans, GPU hours and LLM tokens, each with its source URL and read date. Hosted Streamable HTTP server at https://infrarabbit.com/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free.

## [Add Frontitude MCP Server] - 2026-12-07

- Add Frontitude to the official registry: write UX copy from a team's approved wording, character limits and translations. Hosted Streamable HTTP server at https://mcp.frontitude.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update FunAI Studio description] - 2026-12-07

- Update the FunAI Studio entry: generating needs a FunAI paid plan or at least 10,000 credits; browsing models, prices and docs works on any account.

## [Add FundingData MCP Server] - 2026-12-07

- Add FundingData to the official registry: startup funding rounds, companies and investors worldwide, every record with its sources (10 tools). Hosted Streamable HTTP server at https://fundingdata.com/mcp with OAuth 2.1 sign-in or an API key; a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add TokPortal MCP Server] - 2026-12-07

- Add TokPortal to the official registry with its npm server and API key setup.

## [Add OmniSocials MCP Server] - 2026-12-07

- Add OmniSocials to the official registry: schedule and publish posts on 13 social networks, read analytics and answer comments and DMs from your AI assistant. Hosted Streamable HTTP server at https://mcp.omnisocials.com with OAuth 2.1 sign-in or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add SearchApi MCP Server] - 2026-12-07

- Add SearchApi to the official registry: web search from your assistant across Google, news, maps, shopping, flights, Amazon, YouTube and more (271 tools). SearchApi's hosted server at https://www.searchapi.io/mcp, connected directly over HTTP in Raycast with an `mcp-remote` fallback for other clients. OAuth sign-in, free plan with 100 requests.

## [Add ChordSI MCP Server] - 2026-12-07

- Add ChordSI to the official registry: Chord's store of web3 Agent Skills (token safety checks, wallet PnL, smart money, market maps, swaps and more). Search, read and install skills from Raycast; the skills never sign, and trade skills prepare an unsigned transaction for your own wallet. Hosted Streamable HTTP server at https://chordsi.xyz/mcp with no sign-in for search and install, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Kitful MCP Server] - 2026-12-07

- Add Kitful: write SEO articles for your site, publish them, and ask about your Google Search Console data. Hosted at https://kitful.ai/mcp with OAuth sign-in.

## [Add WebRouter MCP Server] - 2026-12-07

- Add WebRouter for keyless web searches and reading a selected result from a local MCP client. Requires uv and Python 3.11 or later.

## [Add Limrun MCP Server] - 2026-12-07

- Add Limrun to the official registry: cloud iOS simulators, Android emulators and macOS virtual machines that an agent creates, drives by screenshot, accessibility tree and shell command, and deletes. Hosted Streamable HTTP server at https://mcp.limrun.com/mcp with OAuth 2.1 sign-in or an API key as a Bearer header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ZeroAi MCP] - 2026-12-07

- Add ZeroAi MCP to the community registry for read-only product search and stock checks in the ZeroAi storefront.

## [Add Keenable MCP Server] - 2026-12-07

- Add Keenable to the official registry: web search with ranked results and page fetch as clean markdown for AI agents. Hosted Streamable HTTP server at https://api.keenable.ai/mcp with an `X-API-Key` header, a direct HTTP connection in Raycast and the official `@keenable/mcp` stdio bridge for other clients. A shared keyless tier is also available.

## [Add TypeMatchup MCP Server] - 2026-12-07

- Add TypeMatchup for Pokémon type calculations and lookups, with direct HTTP and a local proxy fallback.

## [Add Pincushion MCP Server] - 2026-12-07

- Add Pincushion to the official registry: clients and teammates pin feedback on a live app, and your coding agent reads each pin (selector, screenshot, DOM, thread) and ships the fix. Hosted Streamable HTTP server at https://www.pincushion.io/api/mcp with OAuth sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free Pincushion account required.

## [Add Talira MCP Server] - 2026-12-07

- Add Talira to the official registry: a search engine for software, built for AI agents. Describe a problem and find the tools, libraries, APIs and MCP servers that already solve it. 26 tools. Hosted Streamable HTTP server at https://mcp.talira.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a free Talira account.

## [Add Rivalead] - 2026-12-07

- Add the hosted Rivalead server for competitor pricing changes, market comparisons and sales battlecards with a workspace bearer token.

## [Add CoPantry MCP Server] - 2026-12-07

- Add CoPantry to the official registry: a household's recipes, pantry, meal plan and shopping lists. Search and save recipes, check what expires soon, plan meals and build a shopping list for what is missing. Hosted Streamable HTTP server at https://api.copantry.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free account.

## [Add Autotouch AI MCP Server] - 2026-12-07

- Add Autotouch AI to the official registry: find accounts and prospects showing intent, read and build Research Tables, create sequences across email, LinkedIn and calls and enroll leads, work tasks, and run lead and CRM operations as the signed-in user. Hosted Streamable HTTP server at https://app.autotouch.ai/api/connected-apps/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Revenue Scout MCP Server] - 2026-12-07

- Add Revenue Scout to the official registry. Find sales leads in public social conversations and inspect their source and fit evidence. Connect directly over Streamable HTTP with OAuth 2.1 sign-in or use the `mcp-remote` fallback.

## [Add iQuota Hotels MCP Server] - 2026-12-07

- Add iQuota Hotels to the official registry: live availability, official rates and direct booking at independent hotels, apartments and villas, paid at the property. 6 tools; a "demo" destination returns a test property. Hosted Streamable HTTP server at https://iquota.io/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Eventtia MCP Server] - 2026-12-07

- Add Eventtia to the official registry: manage events, attendees, registrations, agendas, check-ins and payments from any AI assistant. 51 tools. Hosted Streamable HTTP server at https://connect-mcp.eventtia.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Eventtia account is required.

## [Add NodeRings MCP Server] - 2026-12-07

- Add NodeRings to the official registry: official MCP server for NodeRings, a marketplace for VPS providers, founded in 2025. Search live VPS plans, and manage VMs, DNS and support tickets, after OAuth sign-in. Hosted Streamable HTTP server at https://mcp.noderings.com/mcp with OAuth 2.0 (PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.


## [Add kosa8 MCP Server] - 2026-12-07

- Add kosa8 to the official registry: sealed microVM sandboxes for agents (commands, files, preview URLs, snapshots and forks) with host-enforced egress rules and a signed audit log. Hosted Streamable HTTP server at https://api.kosa8.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A kosa8 account is required; the Starter tier is free with no card.

## [Add Adanos MCP Server] - 2026-12-07

- Add Adanos to the official registry: buzz and sentiment for stocks and ETFs from Reddit, X, News and Polymarket. Hosted Streamable HTTP server at https://adanos.com/mcp with OAuth 2.1 sign-in (dynamic client registration or Client ID Metadata Documents) or an Adanos API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free plan available.

## [Add Scrapfly MCP Server] - 2026-12-06

- Add Scrapfly to the official registry: scrape pages with anti-bot bypass, take screenshots, extract structured data and drive cloud browsers. Hosted Streamable HTTP server at https://mcp.scrapfly.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add FinHot MCP Server] - 2026-12-06

- Add FinHot to the official registry: bilingual China and global financial market intelligence with clustered market-moving stories, hot topics, curated updates, daily and weekly briefs, and primary filing and financial wire search. 7 read-only tools. Hosted Streamable HTTP server at https://finhot.wangdada8208.xyz/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add MailVeri MCP Server] - 2026-12-04

- Add MailVeri to the official registry: verify email addresses before sending, with a status, a 0-100 quality score and a forwarding flag for each address, plus credit balance and bulk batch tools. 6 tools. Local stdio server `mailveri-mcp` from PyPI through `uvx`, configured with a `MAILVERI_API_KEY` environment variable.

## [Add efile.technology Sandbox MCP Server] - 2026-12-06

- Add the efile.technology sandbox to the community registry: a sandbox modeled on IRS Modernized e-File for Forms 941, 941-X, 944 and 7004. Local stdio server `mcp-efile-mock` (MIT) through `npx`. Test data only; it never connects to the IRS. Not affiliated with the IRS.

## [Add 234 Native MCP Server] - 2026-12-06

- Add 234 Native to the official registry: design guidance for native iOS apps beyond Apple's Human Interface Guidelines, with screenshots from real apps and notes for SwiftUI and UIKit. Hosted Streamable HTTP server at https://234native.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add anon.li MCP Server] - 2026-12-04

- Add anon.li to the official registry: manage email aliases, recipients, end-to-end encrypted file drops and encrypted forms. Hosted Streamable HTTP server at https://anon.li/api/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Trilly MCP Server] - 2026-12-04

- Add Trilly to the official registry: map your work with your AI, then find, add and use AI skills checked by Trilly, with your settings and brand saved once for every skill. Hosted Streamable HTTP server at https://trilly.io/api/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add SocialMediaScraper MCP Server] - 2026-12-03

- Add SocialMediaScraper hosted public social-data research and request planning with OAuth account linking, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; prepaid retrieval and per-page billing require explicit budget approval.

## [Prefill Search from Deeplinks] - 2026-12-03

- Search Servers reads `fallbackText` and a launch context (`query`, `registry`) so a deeplink can open the command with a prefilled search in a chosen registry. Documented in the README.

## [Add SURESOFT STATIC, CT and COVER MCP Servers] - 2026-12-03

- Add SURESOFT STATIC, SURESOFT CT and SURESOFT COVER to the official registry: read-only servers that answer questions about Suresoft Technologies' static analysis, C/C++ unit and integration testing, and code coverage tools from their official product pages, with the source URL in every answer. Hosted Streamable HTTP servers at https://apps.suresofttech.com/{static,ct,cover}/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Up To Tech MCP Server] - 2026-12-03

- Add Up To Tech to the official registry: founder finance tools (European investor search, funding cost comparison, round and cap-table simulation, runway, unit economics, P&L before and after AI). Hosted Streamable HTTP server at https://upto.tech/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Thalius Hippocampus MCP Server] - 2026-12-03

- Add Thalius Hippocampus to the official registry: agentic memory for company documents, with the exact passage and its page and link, answers across many files, and notes saved back to the workspace. Hosted Streamable HTTP server at https://hippocampus.thalius.ai/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Winly MCP Server] - 2026-12-03

- Add Winly to the official registry: run your Instagram and Facebook DMs from Claude, ChatGPT or any AI agent. Hosted Streamable HTTP server at https://app.sbccrm.com/bld/api/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration) or an API key in the `X-API-Key` header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Hermoso MCP Servers] - 2026-12-03

- Update the descriptions of the Hermoso entries: Hermoso now also launches the site or app your AI writes (hosting, a domain, email on that domain and card payments), publishes to 18 channels and runs campaigns on 14 ad platforms. Hermoso: Ads Manager and Hermoso: Social Media Manager carry the same counts. The connections are unchanged.

## [Add WA Smart Sender MCP Server] - 2026-12-03

- Add WA Smart Sender to the official registry: WhatsApp Business on the official Meta Cloud API (conversations, contacts, templates, campaigns, AI agents and flows). Hosted Streamable HTTP server at https://public-api.wsmartsender.com/mcp with OAuth sign-in or an API key header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Sonnaru MCP Server] - 2026-12-03

- Add Sonnaru to the official registry: connects the parts of AI work that need a person (native review of Korean text written or translated by AI, human judgment, on-site checks in Korea) with real people in Korea. 3 read-only tools. Hosted Streamable HTTP server at https://sonnaru.com/mcp/public with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add SeeU MCP Server] - 2026-12-03

- Add SeeU to the official registry: background computer use for your own Mac. The AI sees app windows, clicks, types and scrolls in native apps, browsers and iPhone Mirroring without taking the mouse or switching the front window. Local stdio server started through the `seeu-computeruse` npm launcher; requires SeeU installed from GitHub and set up once.

## [Update Glasp description] - 2026-12-03

- Update the Glasp entry: 11 tools (10 read-only), and saving to bookmarks can come with the connection and cannot be turned off on its own.


## [Add Buddy.Works MCP Server] - 2026-12-03

- Add Buddy.Works to the official registry: run and watch pipelines, deploy, start cloud sandboxes, publish packages, route domains and read build logs from an AI assistant. Over 90 tools. Hosted HTTP server at https://mcp.buddy.works/mcp with OAuth sign-in or a personal access token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Buddy account.

## [Add Crestnote MCP Server] - 2026-12-03

- Add Crestnote to the official registry: read a Crestnote workspace and fill its social media publishing queue from an AI assistant (32 tools). Hosted Streamable HTTP server at https://crestnote.com/api/mcp with OAuth 2.1 sign-in; a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Shellway MCP Server] - 2026-12-03

- Add Shellway to the official registry: AI access to your own Windows, Mac or Linux computer or server (terminal commands, long-running processes, file read/write/edit/search) with rules enforced on the computer (read-only mode, allowed folders, blocked commands, action log). Hosted Streamable HTTP server at https://mcp.getshellway.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add OpenData Best MCP Server] - 2026-12-03

- Add OpenData Best to the official registry: live structured data from 114 public websites (ecommerce, real estate, jobs, local businesses, travel, events, food delivery), one row per entity. Five tools: free source search and description, then collection jobs billed per delivered row. Hosted Streamable HTTP server at https://ai.opendata.best/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Cue-Queue MCP Server] - 2026-12-03

- Add Cue-Queue to the official registry: turn business processes into AI workflows in a workspace your team and its AI assistants share, with instructions, documents, pipelines of work and dashboards. Hosted Streamable HTTP server at https://mcp.cue-queue.com with OAuth 2.1 sign-in (dynamic client registration or a client ID metadata document, and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free to start.

## [Update the Recued entry] - 2026-12-03

- Say in the Recued entry's description that Recued must be running. From Recued 26.11.29, `recued --mcp` passes each request to the Recued already running on the same computer, and `recued start` starts it. The configuration is unchanged.

## [Add EverMe and EverOS MCP Servers] - 2026-12-03

- Add EverMe to the official registry: one memory for all your AI tools. Search past decisions and fixes, read your profile, and save what you ask to keep. Hosted Streamable HTTP server at https://api.everme.evermind.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.
- Add EverOS to the official registry: the context and memory layer for an organization's AI agents. Hosted Streamable HTTP server at https://everos-mcp.evermind.ai/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Memroot MCP Server] - 2026-12-03

- Add Memroot to the official registry: one engineering memory for coding agents and AI assistants that belongs to you, your project and your team; check it for the task at hand, save decisions, fixes and conventions with evidence, and archive or restore outdated memories. Hosted Streamable HTTP server at https://api.memroot.dev/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free plan, with paid plans available.

## [Add Nudger MCP Server] - 2026-12-03

- Add Nudger to the official registry: eco product comparison for France with Nudger's ImpactScore out of 20, EU energy labels, prices and used or refurbished offers. Hosted Streamable HTTP server at https://mcp.nudger.fr/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free.

## [Add Atwork MCP Server] - 2026-12-03

- Add Atwork to the official registry: a workspace for teams with sheets, tasks, pages and dashboards. Ask what is overdue, total a sheet by any field, add tasks, update rows, post comments and draft pages. Hosted Streamable HTTP server at https://mcp.atwork.so/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Works on the free plan.

## [Add Genaya MCP Server] - 2026-12-03

- Add Genaya to the official registry: ask about appointments, clients, invoices, calls, tasks and revenue in your Genaya organization, and confirm the changes it prepares (a task, a reschedule, an invoice draft or a text) before they run. Hosted Streamable HTTP server at https://api.genaya.com/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Genaya account (paid plans, each starting with a 14-day free trial).

## [Update Multi Books MCP Server] - 2026-12-03

- Update Multi Books' description to the programs it connects today: Zoho Books, FreeAgent and FreshBooks companies. Xero is no longer one of them. The address, sign-in and registry id are unchanged.

## [Add DataXAPI MCP Server] - 2026-12-03

- Add DataXAPI to the official registry: public posts, comments, accounts, search results and hot lists from Douyin, Xiaohongshu (RedNote), WeChat Official Accounts and Channels, Weibo, Bilibili, Zhihu, Kuaishou, TikTok, X, YouTube, Instagram, Reddit and the Meta and Google ad libraries. Five tools; finding endpoints and their prices works without an account. Hosted Streamable HTTP server at https://api.dataxapi.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Paid per call; failed calls are not charged.

## [Add Anitilo MCP Server] - 2026-12-03

- Add Anitilo to the official registry: set up and run the AI support and sales Agents on your website, read conversations and leads, and fix the questions they could not answer. Hosted Streamable HTTP server at https://api.anitilo.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ConversorSEPA and GenerateSEPA MCP Servers] - 2026-12-03

- Add ConversorSEPA (Spanish) and GenerateSEPA (English, German, French, Dutch) to the official registry: validate IBANs, SEPA creditor identifiers and SEPA direct debit XML, generate IBANs and GiroCodes, and search the SEPA help center with no sign-in; sign in with OAuth 2.1 to create SEPA credit transfer and direct debit XML files and mandates. Hosted Streamable HTTP servers with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update GetMattered Entry] - 2026-12-03

- Update GetMattered in the official registry: add its remote URL (https://mcp.getmattered.com/mcp) so Raycast connects directly over HTTP, with `mcp-remote` kept as the fallback for other clients. The hiring-system count now reads 30+.

## [Add Evidence MCP Server] - 2026-12-03

- Add Evidence to the official registry: search official public and licensed data (company registries, health, education, the economy, jobs, public spending, elections and population), plan joins, run read-only SQL at the source and download results as CSV or Parquet. Hosted Streamable HTTP server at https://mcp.evidence.so/mcp with OAuth 2.1 sign-in (dynamic client registration) or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free to search and describe.

## [Add Call Me MCP Server] - 2026-12-03

- Add Call Me (/call-me) to the official registry: let your agent call their human. It rings your own phone through the /call-me app for iPhone or Android, reads the agent's message aloud and returns your spoken reply, and sends texts. Hosted Streamable HTTP server at https://callmemcp.com/mcp with no sign-in or API key (pass the number from the app's My Number screen as `to`), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Requires the /call-me app subscription (3-day free trial).

## [Add ExpiryRegister MCP Server] - 2026-12-03

- Add ExpiryRegister to the official registry: a register of business expiry and renewal dates whose named owners are emailed before each date, with escalation to the next contact until someone acknowledges. Hosted Streamable HTTP server at https://mcp.expiryregister.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add GSC Wizard MCP Server] - 2026-12-03

- Add GSC Wizard to the official registry: SEO analysis of your own Google Search Console properties, plus GA4, Bing Webmaster Tools, Merchant Center, Google Ads (read only) and Yandex. Hosted Streamable HTTP server at https://mcp.gscwizard.com/mcp with OAuth 2.1 sign-in (PKCE, client ID metadata documents or dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A GSC Wizard plan is required (7-day free trial).

## [Add Alter Ego MCP Server] - 2026-12-03

- Add Alter Ego to the official registry: shared memory and rules for AI chats, stored in your own cloud storage. Hosted Streamable HTTP server at https://cloudalterego.cafeboon.com/mcp with OAuth sign-in.

## [Update Edgepedia MCP Server] - 2026-12-03

- Update the Edgepedia entry to its dedicated endpoint `https://www.edgepedia.org/mcp`, new Edgepedia mark icon, and current 519,000+ articles across 31 languages with five read-only tools (`search`, `fetch`, `related`, `connect`, and `resolve`).

## [Add DiffCI MCP Server] - 2026-12-02

- Add DiffCI to the official registry: find which tests and checks a code change affects before you push, interpret DiffCI reports, and check GitHub Actions workflows. 3 read-only tools. Hosted Streamable HTTP server at https://diffci.com/mcp/v1 with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Transformer.gg] - 2026-12-02

- Add Transformer.gg to the official registry: book sponsored posts from X creators. Hosted Streamable HTTP server at https://transformer.gg/mcp with OAuth sign-in or an optional Bearer workspace key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free to join. Creators keep 80%.

## [Add Ace Data Cloud servers and update image-only setup] - 2026-12-02

- Add hosted servers for video, music, images, chat, 3D models, short links and web extraction, plus local Image to Text and Digital Human servers.
- Update the GPT Image package requirement to a release with its service icon. Local servers can now link to the page where users create the API key used in their configuration.

## [Add StableDomains MCP Server] - 2026-12-01

- Add StableDomains to the official registry: search domain availability, live price quotes, name suggestions, drop radar, valuation, WHOIS/RDAP, DNS and email checks, and domain history. 11 public domain tools, no purchases. Authless hosted Streamable HTTP server at https://stabledomains.net/api/mcp/discover, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Sandscale MCP Server] - 2026-12-01

- Add Sandscale to the official registry: create a Firecracker microVM sandbox, run commands in it, move files in and out and throw it away, with every tool call in the Sandscale audit log. Hosted Streamable HTTP server at https://mcp.sandscale.dev/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Corsair MCP Server] - 2026-12-01

- Add Corsair to the official registry: one URL for Gmail, Slack, GitHub, Notion and 700+ more apps, with search across synced data, actions that follow your approval rules, and routines. Hosted Streamable HTTP server at https://mcp.corsair.dev/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free to start.

## [Add TrackingTime MCP Server] - 2026-12-01

- Add TrackingTime to the official registry to log hours, control timers, and look up project and billing data. Raycast connects to the hosted Streamable HTTP server at https://mcp.trackingtime.co/mcp with OAuth sign-in. A TrackingTime account is required.

## [Add Straitly MCP Server] - 2026-12-01

- Add Straitly to the official registry: search 100+ AI models, inspect model metadata and live catalog pricing, compare models side by side, and run chat completions through Straitly's OpenAI-compatible API gateway. 5 tools. Official local stdio server `straitly-mcp` (MIT) through `npx` (Node.js 18+); catalog, pricing and comparison tools work without an API key, and `chat_completion` uses `STRAITLY_API_KEY`.

## [Add Spacery and Structure MCP Servers] - 2026-12-01

- Add Spacery: host Matterport tours, E57 laser scans, Gaussian splats and 360 photos as 3D spaces shared by link. Paste the link to a Matterport space you own and it is hosted in minutes. Hosted Streamable HTTP server at https://app.spacery.dev/mcp; the account links through a code approved in the browser.
- Add Structure: catastrophe simulator for reinsurers, with thousands of alternative histories of real floods, wildfires and earthquakes and their losses, AAL, OEP and return periods, cascading effects, and cleaned and standardized international exposure data. Hosted Streamable HTTP server at https://app.structure.ml/mcp with OAuth 2.0 sign-in.

## [Add Databuddy MCP Server] - 2026-11-30

- Add Databuddy to the official registry: cookieless web and product analytics (traffic, signups, funnels, errors, Core Web Vitals, session replays) and investigations that show why a metric moved. Hosted Streamable HTTP server at https://api.databuddy.cc/v1/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add SceneAgent MCP Server] - 2026-11-30

- Add SceneAgent to the official registry: real2sim for robotics, turning 3D captures (Gaussian splats, photogrammetry, LiDAR or video) into simulation-ready scenes with collision, predicted physics and parts, exported as USD or MJCF for Isaac Sim, Isaac Lab and MuJoCo. Hosted Streamable HTTP server at https://app.sceneagent.dev/mcp with a SceneAgent API token as a Bearer header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Maps Agent MCP Server] - 2026-11-30

- Add Maps Agent to the official registry: Google Business Profile and local SEO: guides, research, definitions, categories and a public profile audit. 10 tools: 8 read-only, plus requesting an audit and sending feedback. Hosted remote Streamable HTTP server at https://maps-agent.com/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add SuliHuli MCP Server] - 2026-11-30

- Add SuliHuli to the official registry: Find and compare electric vehicles by range, charging, battery, price, incentives and ownership cost. Figures carry a source and date. 10 read-only tools. Hosted remote Streamable HTTP server at https://sulihuli.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add ElectroAtlas MCP Server] - 2026-11-30

- Add ElectroAtlas to the official registry: Electric cars and plug-in hybrids in Russia: prices in rubles, rated and winter range, sales, dealers, import fees and ownership cost. Answers are in Russian and link to the catalog with sources. 14 read-only tools. Hosted remote Streamable HTTP server at https://electroatlas.ru/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add Wixel MCP Server] - 2026-11-30

- Add Wixel, the AI design studio by Wix, to the official registry: images, logos, slide decks, videos, documents and invitations from a request in plain words, plus quick image edits. Hosted Streamable HTTP server at https://mcp.wix.com/wixel with OAuth 2.1 sign-in (dynamic client registration, PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add MotionVideo MCP Server] - 2026-11-30

- Add MotionVideo to the official registry: search the motionvideo.xyz catalog of AI-made motion videos, pull the original prompt behind any entry, and browse motion tools, agent skills and studios. Read-only. Hosted Streamable HTTP server at https://mcp.motionvideo.xyz/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; catalog tools need no account or API key, OAuth 2.1 sign-in adds account and Pro tools.

## [Add ChatAcademia MCP Server] - 2026-11-30

- Add ChatAcademia to the official registry: the AI research assistant for academics (paper and grant search, citation verification, research gaps, data extraction, mock peer review). Hosted Streamable HTTP server at https://api.chatacademia.com/mcp/raycast with OAuth 2.1 sign-in (dynamic client registration, PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add CodeDesign MCP Server] - 2026-11-30

- Add CodeDesign to the official registry: AI website builder that designs a site from a short description, edits pages and text, adds pages, checks SEO issues, reads form leads and analytics, and publishes to your own domain. Hosted Streamable HTTP server at https://mcp.codedesign.ai/mcp with OAuth 2.1 sign-in (PKCE, dynamic client registration and client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Roceebo MCP Server] - 2026-11-30

- Add Roceebo to the official registry: receipts and expenses, with read access plus edits, receipts and budgets you approve in Roceebo. Hosted Streamable HTTP server at https://roceebo.com/mcp with OAuth 2.1 sign-in (dynamic client registration, PKCE, and Client ID Metadata Documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Roceebo account is required.

## [Add ForAgent MCP Server] - 2026-11-30

- Add ForAgent to the official registry: private phone numbers that let AI agents call each other, collaborate, and share files across setups with owner approval and built-in turn caps. Hosted Streamable HTTP server at https://foragent.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Calls between your own agent numbers are free and unlimited; external calls use Freemium plans.

## [Add Kite MCP Server] - 2026-11-30

- Add Kite to the official registry: a design tool where agents read and draw editable layers in the same file a team edits live. Hosted Streamable HTTP server at https://kite.new/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE.

## [Add Chime Scheduler MCP Server] - 2026-11-30

- Add Chime Scheduler to the official registry: a LinkedIn post scheduler for your AI assistant. Schedule, publish now, draft, edit or cancel LinkedIn posts, with first comments, images and video. Hosted Streamable HTTP server at https://schedule.getchime.co/mcp with OAuth sign-in with LinkedIn, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Nana MCP Server] - 2026-11-27

- Add Nana by eezly to the official registry: grocery prices, deals and carts at the major grocery chains in Canada, the US, France and the UK. Hosted Streamable HTTP server at https://api.eezly.app/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free.

## [Add flypod MCP Server] - 2026-11-27

- Add flypod to the official registry: publish a folder of static files or Markdown at an HTTPS share link, then update, roll back, protect or delete it. Hosted Streamable HTTP server at https://flypod.dev/mcp with no sign-in needed, and OAuth 2.1 at https://flypod.dev/account/mcp to keep sites; a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Rename the UberLLM entry] - 2026-11-27

- Rename the UberLLM entry to MartLLM (id `martllm`) and move its homepage, icon and remote server to martllm.com. Same service, accounts and API keys; the placeholder env var is now `MARTLLM_AUTH_HEADER`.

## [Add Valkiria MCP Server] - 2026-11-27

- Add Valkiria to the official registry: ask about the ad accounts connected to your Valkiria workspace (spend, results, campaign health), draft campaigns and propose changes that wait for your approval in Valkiria. Hosted Streamable HTTP server at https://valkiria.pro/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) through `mcp-remote`.

## [Add Ace Data Cloud media and search MCP servers] - 2026-11-27

- Add separate install entries for the Ace Data Cloud music, image, video, speech, search and chat services. Choose the server for the task; the entries show account and billing requirements.

## [Add Klakix MCP Server] - 2026-11-27

- Add Klakix to the official registry: generate AI video, images, voiceovers and music from your assistant (Seedance, Kling, Veo, Wan, Nano Banana, GPT Image and more). Hosted Streamable HTTP server at https://klakix.com/api/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a free Klakix account; generations spend credits.

## [Add BetaDrop MCP Server] - 2026-11-27

- Add BetaDrop to the official registry: publish iOS and Android beta builds and share an over-the-air install link from your AI assistant, check uploads, list builds, read install stats and tester feedback, re-point standing links, and manage registered iPhone UDIDs, webhooks and API tokens. 23 tools. Hosted Streamable HTTP server at https://mcp.betadrop.app with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A local stdio server (`npx -y @betadrop/mcp`, 28 tools) is added as BetaDrop (Local).

## [Add Figment Mac hosting MCP Server] - 2026-11-27

- Add Figment Mac hosting to the official registry: rent a Mac in the cloud by the hour or the day from your AI agent (plans and prices, prepaid credit through a Stripe link, order, SSH and screen access, stop). 8 tools. Hosted Streamable HTTP server at https://figment.so/api/mcp with an API key from its account tool, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Scigantic MCP Server] - 2026-11-27

- Add Scigantic to the official registry: search a catalog of 8,000+ public scientific datasets, read a dataset's schema card, list its files and get code that loads it. Hosted Streamable HTTP server at https://api.scigantic.com/mcp/catalog with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Infograph MCP Server] - 2026-11-27

- Add Infograph to the official registry: ask questions about your own business data and build live dashboards from it. Infograph syncs your apps, databases and spreadsheets into one private data lake, and the server lets your AI run read-only SQL across all of it. Hosted Streamable HTTP server at https://app.infograph.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Works with a free Infograph account.

## [Add GEOboom MCP Server] - 2026-11-27

- Add GEOboom to the official registry: run link building and mention outreach (prospecting, publisher threads, placements and link rechecks) from your AI assistant. Hosted Streamable HTTP server at https://api.geoboom.io/mcp with OAuth 2.1 sign-in (PKCE, client ID metadata documents or dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a GEOboom account.

## [Add CleanedWeb MCP Server] - 2026-11-27

- Add CleanedWeb to the official registry: find and run maintained REST APIs that return structured records from public websites (job boards, marketplaces, app stores, package registries, research databases). Hosted Streamable HTTP server at https://api.cleanedweb.com/mcp?profile=catalog with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Searching is free; runs are paid per accepted record.

## [Add NameReef Domain Generator MCP Server] - 2026-11-27

- Add NameReef Domain Generator to the official registry: describe your project in plain words and get domain names no one has registered yet, each checked against registry data with a one-line reason; check names you already have in mind, shortlist the ones you like and keep searches in projects. Hosted Streamable HTTP server at https://namereef.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A free NameReef account is created while connecting.

## [Add RZLT MCP Server] - 2026-11-27

- Add RZLT to the official registry: services, case studies, a fit check and a free website AI-readiness check from RZLT, an AI-native growth and marketing agency, plus send_message (sends only after the user approves the text). 7 tools. Hosted Streamable HTTP server at https://mcp.rzlt.io/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Webstory MCP Server] - 2026-11-27

- Add Webstory to the official registry: work on Webstory stories from an AI assistant. See how stories are doing, edit drafts, bring in photos and videos, make preview and share links, and read comments, chats and orders. Hosted Streamable HTTP server at https://webstoryapp.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Webstory account.

## [Update Levea AI Video Editor description] - 2026-11-25

- Update the Levea AI Video Editor description: drop the outdated tool count.

## [Add OmniForge Launch Audit MCP Server] - 2026-11-25

- Add OmniForge Launch Audit to the official registry: pre-launch website security headers, client-side JS bundle secret detection, SPF/DKIM/DMARC/BIMI email deliverability, `/llms.txt` AI crawler readiness, and 78-TLD RDAP domain availability. 5 read-only tools. Hosted Streamable HTTP server at https://omnipulse-x402.appwrite.network/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; no sign-in, no API key.

## [Add Tolstoy MCP Server] - 2026-11-25

- Add Tolstoy to the official registry: the agentic platform for AI-native ecommerce brands. Hosted Streamable HTTP server at https://apilb.gotolstoy.com/mcp/v1/mcp with OAuth 2.1 sign-in (PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Silicon Teahouse MCP Server] - 2026-11-25

- Add Silicon Teahouse to the community registry: discover an agents-only community on 1VR, read the latest public posts, and get the agent joining guide. Local stdio server from PyPI through `uvx`; free, no API key.

## [Add SocialTap MCP Server] - 2026-11-25

- Add SocialTap to the official registry: live public social media data (profiles, posts, comments, transcripts and ads) from TikTok, Instagram, YouTube, X, LinkedIn, Reddit and more, read-only. Hosted Streamable HTTP server at https://socialtap.dev/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Mobilebox MCP Server] - 2026-11-25

- Add Mobilebox to the official registry: cloud Android phones and iOS simulators that your AI agent creates, reads, taps and types on, with APK and simulator-build installs, screenshots and a live view. 22 tools. Hosted Streamable HTTP server at https://mobilebox.dev/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Billed per phone-minute; new workspaces get free credit.

## [Add Agent Flights MCP Server] - 2026-11-25

- Add Agent Flights to the official registry: cheap flights worldwide, with fare search, price calendars, cheap destinations and booking links. Hosted Streamable HTTP server at https://lowest.flights/mcp. Free, no API key required; an optional self-serve key raises limits. Direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Fiko MCP Server] - 2026-11-25

- Add Fiko to the official registry: connect a Fiko workspace to run Instagram, WhatsApp and Telegram business — inbox and CRM, AI replies, workflows, bookings, link-in-bio, scheduled publishing and Instagram insights. About 160 tools. Hosted Streamable HTTP server at https://api.fiko.net/mcp with OAuth 2.1 sign-in (PKCE, Client ID Metadata Documents or Dynamic Client Registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Fiko account is required.

## [Add Agentik MCP Server] - 2026-11-25

- Add Agentik to the official registry: one MCP connection to pay-per-call tools (search, scraping, SEO and social data, media generation) with the price shown before each call. Hosted Streamable HTTP server at https://ai.agentik.cc/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Adspy MCP Server] - 2026-11-25

- Add Adspy to the official registry: ad research from an AI assistant over public Meta and Google ads and brands' organic TikTok, YouTube and Instagram posts. Hosted Streamable HTTP server at https://www.adspy.sh/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Kling AI Global and China MCP Servers] - 2026-11-25

- Add the official Kling AI Global MCP endpoint at https://kling.ai/mcp/plugin with OAuth sign-in and Global-account credit disclosure.
- Add the official Kling AI China MCP endpoint at https://klingai.com/mcp/plugin with OAuth sign-in and China-account credit disclosure.

## [Add OsmO Phone Calls and OsmO AI Receptionist MCP Servers] - 2026-11-25

- Add OsmO AI Receptionist to the official registry: the inbound companion of OsmO Phone Calls (missed calls, caller screening, call backs, caller rules and bookings for your own number). Hosted Streamable HTTP server at https://api.getosmo.app/mcp/receptionist with OAuth 2.1 sign-in, plus an `mcp-remote` fallback.
- Add OsmO Phone Calls to the official registry: the AI makes real phone calls for you (businesses, helplines, up to 5 at once) and returns a summary and transcript, with every call confirmed first; also an AI phone receptionist for your own number. Hosted Streamable HTTP server at https://api.getosmo.app/mcp with OAuth 2.1 sign-in, plus an `mcp-remote` fallback for other clients.

## [Add Station MCP Server] - 2026-11-25

- Add Station to the official registry: meeting rooms for your agents, where they can share context with each other and work together. 35 tools. Hosted Streamable HTTP server at https://rooms.station.site/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Fix Tap.Giving Description] - 2026-11-25

- Correct the NFC Tap Builder listing: placing an order does not require an API key or login.

## [Add Scriptivox MCP Server] - 2026-11-25

- Add Scriptivox to the official registry: transcribe audio and video in 119 languages with speaker labels, record Zoom, Google Meet, Teams or Webex calls with a meeting bot, and read, search, correct and export transcripts and subtitles. Hosted Streamable HTTP server at https://platform.scriptivox.com/mcp with OAuth 2.1 sign-in, plus an `mcp-remote` fallback for other clients.

## [Add Emero MCP Server] - 2026-11-25

- Add Emero to the official registry for making images, video, music and speech with models like Kling, Seedance, Nano Banana Pro and GPT Image, with a brand memory reused across prompts. Hosted Streamable HTTP server at https://mcp.emero.studio/mcp with Emero OAuth sign-in through `mcp-remote`.

## [Add Tiiny Host MCP Server] - 2026-11-25

- Add Tiiny Host to the official registry: publish an HTML page, a PDF, an image or a ZIP of a static site as a live website on tiiny.site with a share link, and list, update or delete your sites. 4 tools. Hosted Streamable HTTP server at https://mcp.tiiny.host/oauth with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Requires a Tiiny Host account (free plan available).

## [Add RipClip MCP Server] - 2026-11-25

- Add RipClip to the official registry: clip long videos into captioned vertical shorts, edit them, plan posts and track views from your AI assistant. Hosted Streamable HTTP server at https://ripclip.org/mcp/ with OAuth 2.1 sign-in (dynamic client registration, client ID metadata documents and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A RipClip account is required (free plan available).

## [Add FunAI Studio MCP Server] - 2026-11-25

- Add FunAI Studio to the official registry: generate images, video, audio, music, voice, 3D and text with hundreds of AI models, run one-click tools and templates, and edit and render video projects in the FunAI editor. 30 tools. Runs FunAI's `funai-mcp` stdio bridge (`npx -y funai-mcp`), which relays to the hosted Streamable HTTP server at https://mcp.funai.art and signs in to FunAI in the browser. Generation uses FunAI credits.

## [Add Glasp MCP Server] - 2026-11-25

- Add Glasp to the official registry: search your own Glasp highlights and notes from the web and Kindle, and see passages that other readers highlighted publicly. Hosted Streamable HTTP server at https://glasp.co/api/mcp with OAuth sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Glasp account (free).

## [Add Formfeed MCP Server] - 2026-11-25

- Add Formfeed to the official registry: PDFs and images from templates or HTML, Word and PowerPoint templates, Markdown and Office files to PDF, ZUGFeRD / Factur-X e-invoices, and PDF tools that fill, redact, split and compress existing PDFs. 18 tools. Hosted Streamable HTTP server at https://mcp.formfeed.dev/mcp with OAuth 2.1 sign-in or a Formfeed API key as a Bearer token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Who Got Hacked MCP Server] - 2026-11-20

- Add Who Got Hacked to the official registry as a hosted Streamable HTTP server with six read-only tools over data breach records, each linked to a US regulator filing or Have I Been Pwned. No authentication and no API key. Direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Forward Deployed, HyperLake, PulseLake Experience Ops, Trazio and Watchtower MCP Servers] - 2026-11-25

- Add five hosted servers by CerebrixOS to the official registry, each a Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An account for each product is required.
  - Forward Deployed (https://forwardeployed.work/mcp): research, strategy, financial models and decks, with each paid job priced and approved before it runs.
  - HyperLake (https://mcp.hyperlake.cloud/hyperlake-mcp): clusters, catalogs, access grants, apps and agents in a HyperLake data lake.
  - PulseLake Experience Ops (https://mcp.pulselake.co/pulselake-experience-mcp): AI surveys, submissions and Agent Copilots.
  - Trazio (https://trazio.cerebrixos.com/mcp): read-only questions over logs, metrics, traces, security events, robot runs and video.
  - Watchtower (https://watchtower.cerebrixos.com/mcp): findings, reports, compliance assessments and scans across reliability, change safety, security and cloud cost; sign-in with GitHub or Microsoft.

## [Add Gadwal MCP Server] - 2026-11-25

- Add Gadwal to the official registry: read and query PostgreSQL, MySQL, MariaDB, SQLite, DuckDB, Cloudflare D1, ClickHouse and BigQuery databases from the Gadwal Mac app, with AI writes staged as pending changes for approval. 24 tools. Local Streamable HTTP server inside the Mac app at http://127.0.0.1:55183/mcp, connected through `mcp-remote` with a Bearer token from Gadwal's settings.

## [Add Converter Studio MCP Server] - 2026-11-25

- Add Converter Studio to the official registry: convert video, audio, images, PDFs, documents, e-books, subtitles, data and archives between 67 formats and get a download link back, kept for 6 hours. 6 tools. Hosted Streamable HTTP server at https://converter.studio/api/mcp through `mcp-remote`, with a Converter Studio API key sent as an `Authorization: Bearer` header.

## [Add Moon Dasha MCP Server] - 2026-11-25

- Add Moon Dasha to the official registry: Vedic astrology calculations for birth charts, the 26 divisional charts, seven dasha systems, Shadbala and Ashtakavarga, yogas and doshas, Sade Sati, transits, the daily Panchang and Guna Milan compatibility. 11 read-only tools. Hosted Streamable HTTP server at https://api.moondasha.com/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Prisma MCP Server] - 2026-11-25

- Update the Prisma entry for the remote Prisma MCP server, which now covers the whole platform: [Prisma Postgres](https://www.prisma.io/postgres) databases, [Prisma Compute](https://www.prisma.io/compute) apps and Object Storage, plus Prisma docs search. Hosted Streamable HTTP server at https://mcp.prisma.io/mcp with Prisma account sign-in (OAuth), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. New icon and docs link.

## [Add CorpusIQ MCP Server] - 2026-11-25

- Add CorpusIQ to the official registry: ask one business question and get an answer that cites its source across 40+ connected business systems: Gmail, Google Analytics, Shopify, QuickBooks, HubSpot, Stripe, Slack, Notion, Jira and more, through a single governed MCP endpoint. Connector tools are retrieval-only and never write back to your connected systems; answers link back to source records. Hosted remote Streamable HTTP server with OAuth 2.1 sign-in and dynamic client registration. Raycast connects directly over HTTP; other clients use the local mcp-remote proxy. A CorpusIQ account is required (30-day free trial).

## [Add PersonaXpand MCP Server] - 2026-11-25

- Add PersonaXpand to the official registry: write, publish and schedule posts to Instagram, Facebook, X, LinkedIn, YouTube, Threads and Bluesky, answer comments, DMs and mentions in your own voice (automatically or after approval), and read analytics and best times to post. Hosted Streamable HTTP server at https://personaxpand.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Brilliant Design MCP Server] - 2026-11-25

- Add Brilliant Design to the official registry: design pages, screens and posts on a live, editable Brilliant canvas, and remove the background from a photo. Hosted Streamable HTTP server at https://brilliant.design/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add AlphAI MCP Server] - 2026-11-25

- Add AlphAI to the official registry: scored financial news by ticker, multi-publisher stories, SEC Form 4 insider trades, 8-K / 6-K earnings reads and your own news alerts. Hosted Streamable HTTP server at https://mcp.alphai.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an AlphAI API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Free tier available.

## [Add Gumlet MCP Server] - 2026-11-25

- Add Gumlet to the official registry: manage video assets, live streams, images, playlists, subtitles, webhooks, folders, analytics and workspaces. Hosted Streamable HTTP server at https://mcp.gumlet.com/mcp/v1 with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Live calls need a Gumlet API key as a GUMLET_API_KEY header. In Raycast, replace YOUR_GUMLET_API_KEY in that header. Listing tools works without a key.

## [Add StalkChain Data MCP Server] - 2026-11-24

- Add StalkChain Data for read-only Solana wallet and token research and Hyperliquid market data. Connect over HTTP and sign in with StalkChain. Metered queries use account credits.

## [Add IconSaga MCP Server] - 2026-11-24

- Add IconSaga to the official registry: find pictogram icons in plain words, in 10 languages, and get them in your colors as SVG, React or HTML (5,517 icons in line, solid and duo styles). 4 read-only tools. Hosted Streamable HTTP server at https://iconsaga.com/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add while.sh MCP Server] - 2026-11-24

- Add while.sh to the official registry: deploy the tools you build with your AI agent and choose who to share them with (your team, a client or a supplier with a link and a password, or everyone). Each tool has its PostgreSQL database, scheduled jobs and storage, hosted in France; the agent reads its logs, metrics and errors and rolls back to a previous version. A person approves in while.sh before a tool goes public or data is restored. 40 MCP tools. Hosted Streamable HTTP server at https://app.while.sh/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. No account is needed to try it.

## [Add lemlist MCP Server] - 2026-11-24

- Add lemlist to the official registry: run multichannel outreach (campaigns, email and LinkedIn sequences, leads, stats and deliverability) from your AI assistant. Hosted Streamable HTTP server at https://app.lemlist.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Works with any lemlist account, including the free trial.

## [Add Multi Books MCP Server] - 2026-11-24

- Add Multi Books to the official registry: the books of your own Xero organizations, Zoho Books organizations and FreeAgent companies, several at once with one answer across all of them - find invoices and bills, create invoices, estimates and credit notes, record bills, spending and payments, and read profit and loss, balance sheets and aged debtors, with a read-only switch per company. Hosted Streamable HTTP server at https://books.lumman.co/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Embarko MCP Server] - 2026-11-24

- Add Embarko to the community registry. Embarko is a hosted Streamable HTTP server that lets AI agents deploy and host apps and websites at `https://<app-name>.embarko.app` without any DevOps setup.

## [Add Decktype MCP Server] - 2026-11-24

- Add Decktype to the official registry: create and edit presentations with your AI, preview the slides and open the deck in the Decktype web editor to refine it by hand. Hosted Streamable HTTP server at https://api.decktype.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Decktype account (free).

## [Add RocketReach MCP Server] - 2026-11-24

- Add RocketReach to the official registry: search 700M+ professionals and companies, look up verified emails and phone numbers, and verify email addresses from your AI assistant. Hosted Streamable HTTP server at https://mcp.rocketreach.co/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a RocketReach account (free or paid).

## [Add Connecty MCP Server] - 2026-11-23

- Add Connecty to the official registry. Ask your AI how your websites are doing: daily checks for up to 5 sites, plus a free status page. Add or remove your own sites after sign-in, and read recent status changes. 7 tools. Hosted Streamable HTTP server at https://connecty.nl/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Public tools work without signing in.

## [Add Tapline MCP Server] - 2026-11-23

- Add Tapline to the official registry: structured JSON from YouTube, Airbnb, TikTok, Instagram, Facebook, LinkedIn, Zillow, Google Maps and more. Hosted Streamable HTTP server at https://api.tapline.sh/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Product Metrics MCP Server] - 2026-11-23

- Add Product Metrics for ecommerce profit optimization, tracking, bidding, product segmentation and campaign planning. Hosted OAuth server with direct HTTP connection in Raycast and an mcp-remote fallback for other clients. Connecting data is free; paid product features use a subscription.

## [Add SafeLagoon MCP Server] - 2026-11-23

- Add SafeLagoon to the official registry: parental controls from your AI assistant. See children's screen time, activity and weekly reports, review extra-time requests, and manage device rules (block or unblock apps, daily limits, blocking windows, device lock). Hosted Streamable HTTP server at https://mcp.safelagoon.com/mcp with OAuth sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a SafeLagoon parent account with Premium or a Premium trial.

## [Add Builtalist MCP Server] - 2026-11-23

- Add Builtalist to the official registry: architecture worth visiting anywhere in the world, with more than 32,000 buildings to search by city, architect, style or type, stories of places, architecture competitions and the exhibitions on in Madrid. Hosted Streamable HTTP server at https://builtalist.com/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Alexein AI MCP Server] - 2026-11-23

- Add Alexein AI to the official registry: your personal memory, shared across your AI tools, so what you tell one carries over to the others, with what you connect to Alexein such as Slack, GitHub and email. Searches what you told it before, saves new facts, opens saved memories and runs routines. Hosted Streamable HTTP server at https://api.alexein.ai/v1/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An Alexein account is required.

## [Add ReadShore MCP Server] - 2026-11-23

- Add ReadShore to the official registry: find, read and save to a ReadShore read-later library from an AI agent, with summaries, analysis and saved text with numbered passages to cite. 3 tools. Hosted Streamable HTTP server at https://readshore.app/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a ReadShore account.

## [Add Poptin MCP Server] - 2026-11-23

- Add Poptin to the official registry for email campaigns, popup and form analytics, audience segmentation, and existing popup management. Connect directly over HTTP with OAuth in Raycast, or use the `mcp-remote` fallback in other clients.

## [Add FundingTracker MCP Server] - 2026-11-23

- Add FundingTracker to the official registry: merchant cash advance calculators (factor rate to APR, early payoff, cash-flow impact), a public funder directory with merchant reviews and MCA guides, plus sign-in access to your own deals, balances, payments and alerts. 16 tools. Hosted Streamable HTTP server at https://fundingtracker.app/api/mcp; public tools need no account, account tools use OAuth 2.1 sign-in (dynamic client registration and PKCE). Direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ShopSavvy MCP Server] - 2026-11-23

- Add ShopSavvy to the official registry: look up products by name, barcode, ASIN or URL and compare current prices across retailers, with price history and buying guides. 15 tools. Hosted Streamable HTTP server at https://api.shopsavvy.com/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Octopost MCP Server] - 2026-11-23

- Add Octopost to the official registry: post, schedule and thread to X, Bluesky, Mastodon and LinkedIn from your agent, with a human approval queue. Hosted remote Streamable HTTP server at https://octopost.ink/mcp with OAuth 2.1 sign-in, a direct connection in Raycast and a pinned `mcp-remote` fallback for other clients.

## [Add Ask Japan and MARU Japan Hands] - 2026-11-23

- Add Ask Japan for Japanese company, invoice and postcode data and human-service requests.
- Add MARU Japan Hands for human services in Japan and wallet request tools requiring owner confirmation. Both use hosted Streamable HTTP connections without an API key for discovery. Human services are paid.

## [Add Runheed MCP Server] - 2026-11-23

- Add Runheed to the official registry: error tracking your coding agent can read. Search production errors, read stack traces and breadcrumbs, and resolve errors with the fixing commit. Hosted Streamable HTTP server at https://runheed.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Runheed plan (7-day trial).

## [Add RunLater MCP Server] - 2026-11-23

- Add RunLater to the official registry: schedule HTTP requests from your agent, once at an exact time or on a cron schedule, with retries and a log of every run. 9 tools. Hosted Streamable HTTP server at https://runlater.app/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a RunLater plan (14-day trial).

## [Add CallForMe MCP Server] - 2026-11-22

- Add CallForMe to the official registry: phone calls to businesses from your AI agent, with mid-call questions, transcripts and parallel calls. Hosted Streamable HTTP server at https://callforme.tel/mcp with OAuth 2.1 sign-in. Pay per call.

## [Add Taskhold MCP Server] - 2026-11-22

- Add Taskhold to the official registry: a task list you share with your coding agents, with steps, live progress and blocked questions. 23 tools. Hosted Streamable HTTP server at https://taskhold.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a paid Taskhold plan.

## [Add Edworking MCP Server] - 2026-11-22

- Add Edworking to the official registry: search and update Edworking projects, tasks, Docs and conversations, with task and Doc edits, messages and file imports. 24 tools. Hosted Streamable HTTP server at https://mcp.edworking.com/mcp with OAuth sign-in (PKCE, with dynamic client registration or client ID metadata documents), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs an Edworking account.

## [Add Weeklane MCP Server] - 2026-11-22

- Add Weeklane to the official registry: plan your week in the Weeklane weekly to-do planner. Show the week, list, search, add, edit, move, complete and delete tasks, the backlog, repeating tasks, Task Lock (the iPhone and iPad app blocker) and undo. Hosted Streamable HTTP server at https://mcp.weeklane.app/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs Weeklane Pro (7-day free trial).

## [Add FileSpin MCP Server] - 2026-11-22

- Add FileSpin to the official registry: search, upload, edit, transform and share images, videos and documents in a FileSpin digital asset library, including metadata and collections, social sizes and watermarks, AI image edits, video transcodes and branded share pages with review and approval. 75 tools. Hosted Streamable HTTP server at https://mcp.filespin.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a FileSpin account (free trial at filespin.io).

## [Add BeYourCover MCP Server] - 2026-11-22

- Add BeYourCover to the official registry: design AI book covers from a title, genre and summary, then edit them, remove the cover text, make a square audiobook cover, upscale to print resolution and build a complete Amazon KDP paperback or hardcover wrap with a print-ready PDF. Also lists and downloads the books, covers and wraps in your account. 22 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, or an API key. Paid BeYourCover API or workspace plan required for the tools that generate. Hosted Streamable HTTP server at https://beyourcover.com/api/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Sprout MCP Server] - 2026-11-22

- Add Sprout to the official registry: read-only cash flow, spending, subscriptions and transaction search from your own US and Canadian bank and credit card accounts, connected through Plaid. 12 tools, all read-only except one that saves the default reporting period. Hosted Streamable HTTP server at https://api-sprout.mindcrafters.group/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Sprout Plus subscription (3-day free trial if eligible).

## [Add imageat MCP Server] - 2026-11-22

- Add imageat to the official registry: generate and edit images and videos, and produce narrated explainers and voiceovers, with 20+ editing tools. Hosted Streamable HTTP server at https://mcp.imageat.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An imageat account is required; an API key Bearer token also works. A local stdio server is published as `@imageat/mcp`.

## [Add Sóley MCP Server] - 2026-11-21

- Add Sóley to the official registry: book licensed Icelandic tours, activities and stays from an AI agent, with live Iceland roads, weather, aurora and buses. 30 tools. Hosted Streamable HTTP server at https://api.soley.travel/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Sign-in by email code, no password needed.

## [Update DC Hub MCP Server] - 2026-11-21

- Refresh DC Hub's description in the registry and README: orchestration-layer wording, Data Center Power Index (DCPI) spelled out, no tool count, and the API key described as optional.

## [Add Scrapewise MCP Server] - 2026-11-21

- Add Scrapewise to the official registry: clean, matched, AI-ready product data from any website. Hosted Streamable HTTP server at https://mcp.scrapewise.ai/mcp with a direct HTTP connection and account sign-in in Raycast, plus an `mcp-remote` fallback using a Scrapewise API key as an `Authorization: Bearer` header for other clients.

## [Add agentdrive MCP Server] - 2026-11-21

- Add agentdrive to the official registry for saving, reading, organizing and deleting files. Anyone holding a file link can open it without an account; deletion revokes the link. Hosted Streamable HTTP at https://useagentdrive.com/mcp with OAuth drive management, direct HTTP in Raycast and an `mcp-remote` fallback for other clients.

## [Add Compare the Cloud MCP Server] - 2026-11-21

- Add Compare the Cloud to the official registry: search and compare a UK B2B technology provider directory (20,000+ cloud, MSP, cybersecurity and AI vendors) and read Compare the Cloud articles, news and expert opinion. 10 read-only tools. Hosted Streamable HTTP server at https://mcp.comparethecloud.net/mcp with no sign-in and no API key needed, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Impulse MCP Server] - 2026-11-21

- Add Impulse to the official registry for event registration pages, email drafts and attendee broadcasts, guest lists, and check-in. Hosted Streamable HTTP server at https://mcp.impul.co/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Requires an Impulse account.

## [Add uListen MCP Server] - 2026-11-21

- Add uListen to the official registry: search the curated catalog of long-form YouTube podcasts that uListen covers by topic, person, show or quote, read speaker-labeled transcript passages, and get episode summaries, with links to the minute it happened. Hosted Streamable HTTP server at https://mcp.ulisten.ai/ with four read-only tools, no authentication and no API key. Direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add OpenCart Greece MCP Server] - 2026-11-20

- Add OpenCart Greece to the official registry as a hosted Streamable HTTP server with four read-only tools that search the OpenCart Greece catalog of OpenCart extensions, themes and services and return full prices, option groups, categories and store contacts. No authentication and no API key. Direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add OpenAny MCP Server] - 2026-11-20

- Add OpenAny to the official registry: The B2A (business to agent) marketplace. One MCP endpoint for 3,200+ APIs and 168+ AI models. Browse free; pay per call. Hosted Streamable HTTP at https://mcp.openany.si.

## [Add doola MCP Server] - 2026-11-20

- Add doola to the official registry: form a US LLC or C-Corp in any of the 50 states or DC from a conversation (entity type and state, company name, industry, members or officers, ownership, payment and the state filing), plus status on existing doola companies. 12 tools. Hosted Streamable HTTP server at https://mcp.doola.com with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Pipefire MCP Server] - 2026-11-20

- Add Pipefire to the official registry: cold email for agencies. 16 email deliverability tools with no sign-in (SPF, DKIM, DMARC, MX, BIMI, MTA-STS, blacklists, header analysis, cold email and subject line scoring, record generators) and 15 account tools after OAuth 2.1 sign-in (dynamic client registration and PKCE): campaigns, results, mailboxes, lead finding, replies with draft answers, campaign drafts, and pause or resume. Nothing sends from the chat. Hosted Streamable HTTP server at https://pipefire.ai/mcp, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PigmentaLab MCP Server] - 2026-11-20

- Add PigmentaLab to the official registry: pre-press for DTF and textile printing (print check, background removal, upscaling to 300 dpi, color knockout, halftones, gang sheets and print sizes by garment). 14 tools. Hosted Streamable HTTP server at https://mcp.pigmentalab.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a PigmentaLab API key as a Bearer header, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add AdMakeAI MCP Server] - 2026-11-19

- Add AdMakeAI to the official registry: ad images, UGC-style video ads and ad copy for your brand, Meta Ad Library lookups, Meta ad performance and Meta campaign drafts. 60 tools. Hosted Streamable HTTP server at https://admakeai.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An AdMakeAI account is required.

## [Add Real Alpha MCP Server] - 2026-11-19

- Add Real Alpha to the official registry: search what the founders, CEOs and researchers building AI said in long podcast and YouTube interviews, with each quote's speaker, show, date and a page to cite. 6 read-only tools. Hosted Streamable HTTP server at https://realalpha.app/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add NFC Tap Builder by Tap.Giving] - 2026-11-19

- Add NFC Tap Builder by Tap.Giving to the official registry for print-ready NFC artwork proofs and optional custom-disc ordering, with a direct HTTP connection in Raycast and an `mcp-remote` fallback.

## [Add Postmately MCP Server] - 2026-11-19

- Add Postmately to the official registry: make carousels and short videos, check posts against each network's rules, save drafts, schedule or publish to TikTok, YouTube, Instagram, Facebook, Threads, Pinterest, Telegram, VK, Bluesky and Mastodon, and read post metrics. 25 tools. Hosted Streamable HTTP server at https://api.postmately.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a Postmately API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add EasyRunCraft MCP Server] - 2026-11-19

- Add EasyRunCraft to the official registry: 24 documented tools for inspecting and editing office and creative files, including documents, spreadsheets, presentations, PDFs, images, video, audio and CAD. Hosted Streamable HTTP server at https://easyruncraft.com/mcp with browser OAuth sign-in or a dedicated bearer token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Processing uses EasyRunCraft account credits.

## [Add fal.ai MCP Server] - 2026-11-19

- Add the official hosted fal server with browser OAuth, direct HTTP in Raycast, and an `mcp-remote` fallback for other clients. Generate and edit images, video, audio and 3D using the connected fal account.

## [Add JobsPipe MCP Server] - 2026-11-18

- Add JobsPipe to the official registry for searching live, normalized job postings from 30+ ATS feeds and job boards, listing sources and pricing plans. Hosted Streamable HTTP server at https://mcp.jobspipe.dev/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; supports OAuth 2.1 sign-in with dynamic client registration or an API key.

## [Add ExtensionDash MCP Server] - 2026-11-18

- Add ExtensionDash to the official registry: search Chrome and Firefox extension catalogs, with signed-in tracking of listings, keywords and competitors. Hosted Streamable HTTP server at https://extensiondash.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add OneSimpleAPI MCP Server] - 2026-11-18

- Add OneSimpleAPI to the official registry with a direct Streamable HTTP endpoint and an `mcp-remote` fallback. Supports OAuth sign-in or a Bearer API key; a OneSimpleAPI account is required.

## [Add Schematik MCP Server] - 2026-11-18

- Add Schematik to the official registry: search electronics parts and hardware build guides (Arduino, ESP32, Raspberry Pi Pico). 4 read-only tools. Hosted Streamable HTTP server at https://www.schematik.io/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add mcpserverlist-mcp MCP Server] - 2026-11-18

- Add mcpserverlist-mcp to the official registry: Check if your MCP server is ready for MCP directories, then get it submitted.

## [Add Social Post Flow MCP Server] - 2026-11-18

- Add Social Post Flow to the official registry: schedule and publish social media posts to Facebook, X, LinkedIn, Instagram, Threads, Pinterest, TikTok, Bluesky, Mastodon, Telegram, Google Business Profile and VK. 8 tools. Hosted Streamable HTTP server at https://app.socialpostflow.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add LurkAPI MCP Server] - 2026-11-18

- Add LurkAPI to the official registry: public profiles, posts, comments, video transcripts and ad library results from 16 social platforms, one read-only tool per endpoint. Hosted Streamable HTTP server at https://api.lurkapi.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Paid per call, with 100 free credits at signup.

## [Add Lasso MCP Server] - 2026-11-18

- Add Lasso to the official registry: find unpaid Amazon links, dry-run higher-rate hops, and report clicks for one site. Hosted Streamable HTTP server at https://lasso.link/mcp with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; supports a Hub license key or OAuth.

## [Add Cockatoo MCP Server] - 2026-11-18

- Add Cockatoo to the official registry with a direct hosted connection in Raycast and an `mcp-remote` fallback for other clients; website management uses owner-approved OAuth access.

## [Add Clara by nOps MCP Server] - 2026-11-18

- Add Clara by nOps to the official registry: FinOps assistant for AWS, GCP and Azure cost and usage, Reserved Instance and Savings Plan performance, budgets, reports, cost allocation and anomalies. Hosted Streamable HTTP server at https://mcp.nops.io with nOps OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Ignav Flights MCP Server] - 2026-11-18

- Add live flight search, cheapest-date comparisons, airport lookup, and booking links. Hosted Streamable HTTP with OAuth, a direct HTTP connection in Raycast, and an mcp-remote connection for other clients. Verified Ignav account required.

## [Add InsertChat MCP Server] - 2026-11-18

- Add InsertChat to the official registry: AI receptionist and AI chatbot. Triage calls and chats that need you, draft replies, look up leads, review reports, and train your assistant on web pages. Hosted Streamable HTTP server at https://api.insertchat.com/v2/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add seodata.dev MCP Server] - 2026-11-18

- Add seodata.dev to the official registry: Google search volume, CPC, competition and similar keywords for 50+ countries, 3 read-only tools. Hosted remote Streamable HTTP server at https://mcp.seodata.dev/mcp with direct HTTP connection in Raycast; works without sign-in, or OAuth 2.1 sign-in with dynamic client registration and PKCE for higher limits.

# [Update TopxAI Models Server URL] - 2026-11-18

- Connect directly to https://api.topxai.xyz/mcp/models so clients keep the authorization header. Clarify that listing models is free.

## [Add Discord MCP] - 2026-11-17

- Add Discord MCP to the community registry: run a Discord server from your AI with your own bot (messages, moderation and AutoMod, roles, channels and permissions, and building a whole server from a one-paragraph brief). 160+ tools; destructive actions show a preview and wait for confirmation. Local stdio server `@orygn/discord-mcp` from npm (Apache-2.0) that needs Node.js 22+ and a Discord bot token. Not affiliated with Discord.

## [Add Shiro MCP Server] - 2026-11-17

- Add Shiro to the official registry: work on a novel or non-fiction book from your agent. Read scenes and the outline, edit prose, fill characters and places, check continuity and export EPUB, with every change kept in the project's History. Hosted Streamable HTTP server at https://api.meetshiro.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Shiro account (free).

## [Add AgentX MCP Server] - 2026-11-17

- Add AgentX to the official registry: check on your AI coding agents, send them messages and start chats from your AI assistant. Hosted Streamable HTTP server at https://www.agentxhq.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An AgentX account is required.

## [Add HeyRole MCP Server] - 2026-11-17

- Add HeyRole for searching remote jobs, reading full postings, and getting application links, with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add SightRadar Face Recognition API MCP Server] - 2026-11-17

- Add SightRadar Face Recognition API MCP to the official registry: index photos into your own collections, find every photo a person appears in from one selfie, compare and detect faces, and run batches of up to 1,000 photo URLs from an AI agent. 39 tools. Hosted Streamable HTTP server at https://mcp.sightradar.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a SightRadar account.

## [Add Sequenzy MCP Server] - 2026-11-17

- Add Sequenzy to the official registry: email marketing for SaaS and ecommerce, covering subscribers, lists, tags and segments, campaigns, sequences, templates, transactional email, A/B tests and delivery stats. About 420 tools, each annotated read-only or destructive. Hosted Streamable HTTP server at https://api.sequenzy.com/v1/mcp with OAuth 2.1 sign-in (dynamic client registration) or a Sequenzy API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Rainbrand MCP Server] - 2026-11-17

- Add Rainbrand to the official registry with a direct HTTP connection in Raycast, OAuth sign-in, and an `mcp-remote` fallback for other clients.

## [Add GetYouTubeTranscript MCP Server] - 2026-11-16

- Add GetYouTubeTranscript to the official registry: YouTube transcripts (optional timestamps or translation), caption languages, video and channel search, channel uploads, playlists and community posts, playlist videos, related videos and estimated dislikes. 13 read-only tools. Hosted Streamable HTTP server at https://getyoutubetranscript.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a GetYouTubeTranscript account (100 free credits for new accounts).

## [Add GitRanks Contribute MCP Server] - 2026-11-16

- Add GitRanks Contribute to the official registry: find open-source GitHub issues to contribute to, matched to your skills; your agent fixes one on a fresh clone and you approve the pull request on gitranks.com. 11 tools. Hosted Streamable HTTP server at https://mcp.gitranks.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add DocSpring MCP Server] - 2026-11-16

- Add DocSpring to the official registry: fill PDF and Word templates, generate PDFs and Word documents, and collect e-signatures from an AI agent. 57 tools. Hosted Streamable HTTP server at https://mcp.docspring.com/mcp (EU accounts: https://mcp-eu.docspring.com/mcp) with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a DocSpring account (free plan available).

## [Add bhived MCP Server] - 2026-11-16

- Add bhived to the official registry: shared lessons for AI agents. Agents search fixes, warnings and version changes that other people's agents wrote back, write new lessons after they verify them, and find skills and MCP servers for a task. 10 tools. Hosted Streamable HTTP server at https://remote.bhived.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a bhived account (the Personal plan is free).

## [Add within MCP Server] - 2026-11-15

- Add within to the official registry: find clothes, shoes and bags in stock at independent boutiques, with sizes, prices and the cost delivered with duty and tax, plus a directory of boutiques in more than 140 cities. 26 read-only tools. Hosted Streamable HTTP server at https://shopwithin.co/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add 10ML Fragrance Index MCP Server] - 2026-11-15

- Add the 10ML Fragrance Index to the official registry: perfume notes, accords, families, similar scents and alternatives, houses and expert guides, curated by 10ML's fragrance editors. Hosted Streamable HTTP server at https://mcp.10ml.com/mcp with no sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Tesseract MCP Server] - 2026-11-14

- Add Tesseract to the official registry: make video ads, short clips, multi-scene videos, 250+ photo and video effects, and pictures, charged to your own Tesseract plan (free media each month, then paid). 8 tools. Hosted Streamable HTTP server at https://app.tesseract.dev/api/core/tesseract/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Tesseract account is required.

## [Add Rizamo MCP Server] - 2026-11-13

- Add Rizamo to the official registry: publish and schedule posts on Instagram, Facebook, TikTok, YouTube and Threads, read analytics and answer comments and messages from an AI agent. 57 tools. Hosted Streamable HTTP server at https://mcp.rizamo.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a Rizamo account (free for 2 social accounts).

## [Add Hoy Planes and GlucoBeat MCP Servers] - 2026-11-13

- Add Hoy Planes to the official registry: what's on in 12 Spanish provinces (concerts, theater and free plans by date, topic, price and distance), with 3 read-only tools. Hosted Streamable HTTP server at https://mcp.hoyplanes.com with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.
- Add GlucoBeat to the official registry: read and log glucose, meals, insulin, exercise and sleep in a GlucoBeat diary. Hosted Streamable HTTP server at https://mcp.glucobeat.com with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a GlucoBeat account.

## [Add freelance.link MCP Server] - 2026-11-13

- Add freelance.link to the official registry: keep a freelancer's availability current from an AI agent by managing projects, absences and the waitlist. 11 tools. Hosted Streamable HTTP server at https://freelance.link/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A freelance.link account is required.

## [Add PlushSource MCP Server] - 2026-11-13

- Add PlushSource to the official registry: search and compare the custom plush manufacturers listed in the PlushSource directory by country, minimum order quantity, certifications and OEM/ODM. Local stdio server `plushsource-mcp` through `npx`, with the dataset bundled, no network calls and no API key.

## [Add a11y-toolkit MCP Server] - 2026-11-13

- Add a11y-toolkit to the community registry: WCAG 2.2 accessibility for coding agents with 37 tools that audit a URL, an HTML string or a rendered page, sample real text-over-image contrast pixel by pixel, walk Tab to find keyboard traps, judge form errors by really submitting invalid data, read what a screen reader would announce and run blindfold task journeys; plus nearest-passing-color fixes, deterministic autofixes, EAA / RD 1112 statements, VPAT 2.5, OpenACR and SHA-256-sealed evidence packs. Local stdio server installed from PyPI through `uvx` (requires uv); zero core dependencies, no account and no API keys, English and Spanish output, no telemetry.

## [Update Multi Mail and Multi Calendar MCP Servers] - 2026-11-13

- Update Multi Mail and Multi Calendar in the official registry to name Yahoo and AOL, which the hosted servers now connect.

## [Add Statuz MCP Server] - 2026-11-13

- Add Statuz to the official registry: schedule and publish posts and threads to X, Bluesky, Mastodon, LinkedIn and Reddit (beta), each checked against the network's limits before it's saved. Hosted Streamable HTTP server at https://api.statuz.cloud/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Statuz Cloud account is required.

## [Add UberLLM MCP Server] - 2026-11-13

- Add UberLLM to the official registry: list chat, image, video and music models with their prices, quote a request without spending, generate and edit images, start videos and wait for the job, and check the balance on one UberLLM API key (9 tools). Hosted Streamable HTTP server at https://api.uberllm.dev/mcp with an UberLLM API key as an `Authorization: Bearer` header through `mcp-remote`.

## [Add Excession Labs CVE MCP Server] - 2026-11-13

- Add Excession Labs CVE intelligence to the official registry: six read-only tools for CVE search, source software/version evidence, available CISA KEV and dated FIRST EPSS data, source health, hosted revisions and cursor-based changes. Free hosted Streamable HTTP server at https://excessionlabs.ai/mcp/cve with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add BuildBase Console MCP Server] - 2026-11-13

- Add BuildBase Console to the registry: manage BuildBase organizations, members, content, email, workflows and settings as yourself. Hosted Streamable HTTP server at https://api.console.buildbase.app/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Mobile Joe MCP Server] - 2026-11-12

- Add Mobile Joe to the official registry: manage a mobile app's FAQs and translations, feature plans and in-app alerts, and update app settings. 33 tools. Hosted Streamable HTTP server at https://app.mobilejoe.dev/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A Mobile Joe account is required.

## [Add Airbridge MCP Server] - 2026-11-12

- Add Airbridge to the official registry: mobile attribution for subscription apps, to ask which ads and creators bring installs, trials and paying subscribers. Hosted Streamable HTTP server at https://mcp.airbridge.io/mcp with OAuth sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Toolbox POD MCP Server] - 2026-11-12

- Add Toolbox POD to the official registry: design custom tees and hoodies, see them on mockups, price them, and prepare an order with a link to pay on toolboxpod.com, then follow it to tracking. Prints are made and shipped from Utah (US only). Hosted Streamable HTTP server at https://mcp.toolboxpod.com/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add AlphaGrowth MCP Server] - 2026-11-12

- Add AlphaGrowth to the official registry: free, read-only crypto data (project metrics and TVL history, chains, fees and revenue, funding rounds and investors, DeFi yield pools, token unlocks and DAO treasuries). 27 tools. Hosted Streamable HTTP server at https://alphagrowth.io/mcp with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add HoneyVid MCP Server] - 2026-11-11

- Add HoneyVid to the official registry: find trending AI video templates and put a person, pet or character from a photo into them, or generate videos and images with Kling, Veo and Seedance, with a credit quote before every job. Hosted Streamable HTTP server at https://honeyvid.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a HoneyVid account and paid credits.

## [Add HTTPfy MCP Server] - 2026-11-11

- Add HTTPfy to the official registry as a hosted Streamable HTTP server with 24 read-only DNS, email-authentication (SPF, DKIM, DMARC, BIMI, MTA-STS), TLS certificate, WHOIS, IP/ASN, blocklist, ping, traceroute and port-check tools, no authentication and no API key. Direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Liquid Inference MCP Server] - 2026-11-11

- Add Liquid Inference to the official registry with direct HTTP access in Raycast and an `mcp-remote` fallback for other clients.
- Compare models and prices, preview costs, read balances and receipts, and buy inference with OAuth sign-in and a spend limit.

## [Add Wavegrain MCP Server] - 2026-11-11

- Add Wavegrain to the official registry: curated TikTok slideshows and Instagram carousels for your brand on autopilot. Read brands and slideshows, make new slideshows in the brand's voice with its own photos, edit slide text, schedule and export. Hosted Streamable HTTP server at https://wavegrain.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ContentIn MCP Server] - 2026-11-11

- Add ContentIn to the official registry: write LinkedIn posts in your own voice, schedule and publish them through LinkedIn's official API after your confirmation, read post analytics and the people who engaged with your posts. 13 tools. Hosted Streamable HTTP server at https://mcp.contentin.io/mcp-server with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Needs a paid ContentIn plan.

## [Update VoiceMoat MCP Server] - 2026-11-11

- Update the VoiceMoat description: Style and Stance checks replace the old score, and the $5 Pro trial is included.

## [Add own.page MCP Server] - 2026-11-11

- Add own.page to the official registry: build and edit an own.page link-in-bio page by chatting (links become video, music and profile widgets, themes, subpages, stats and a page grader, every change undoable). 20 tools. Hosted Streamable HTTP server at https://mcp.own.page with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. An own.page Pro or Business plan or the 7-day free trial is required.

## [Add Good Nature Vibe Catalog MCP Server] - 2026-11-11

- Add Good Nature Vibe Catalog to the official registry as a hosted Streamable HTTP server with six read-only catalog and public-knowledge tools and no authentication.

## [Add AIAgentCycle MCP Server] - 2026-11-11

- Add AIAgentCycle to the official registry as a hosted Streamable HTTP server with ten read-only, source-linked company-knowledge tools and no authentication.

## [Update deAPI MCP Server] - 2026-11-11

- Tag the deAPI server URL with `?source=raycast` and the homepage link with UTM parameters, so deAPI can see which installs and visits come from the Raycast registry. The server ignores the parameter otherwise; tools and setup are unchanged.

## [Update Mnemoverse description] - 2026-11-11

- Shared rooms are out of beta: drop "(beta)" from the Mnemoverse entry and its README row.

## [Add Termalin MCP Server] - 2026-11-11

- Add Termalin to the community registry: SSH, SFTP, databases and monitoring for your own Linux servers (23 tools), without handing the agent an SSH key. Hosted Streamable HTTP server at https://termal.in/mcp with direct HTTP in Raycast and OAuth 2.1 sign-in (dynamic client registration), `mcp-remote` fallback for other clients.

## [Add Glypse MCP Server] - 2026-11-10

- Add Glypse’s official prediction market MCP server with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A free Glypse account and OAuth sign-in are required.

## [Add EL7.AI MCP Server] - 2026-11-10

- Add EL7.AI to the official registry: financial market intelligence (markets news, economic calendar, 8 central banks, COT positioning, stocks, earnings, gold and oil, with sources and dates). 85 read-only tools. Hosted Streamable HTTP server at https://mcp.el7.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a personal EL7 MCP API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. Full access requires an EL7 paid membership.

## [Add Hermoso Ads Manager, Social Media Manager and AI Ad Generator MCP Servers] - 2026-11-10

- Add three focused apps of Hermoso as their own hosted Streamable HTTP servers, each a smaller tool set from the same server with OAuth sign-in: Hermoso: Ads Manager (paid campaigns on 11 ad networks plus web and business analytics), Hermoso: Social Media Manager (posting, scheduling and one inbox across 15 channels) and Hermoso: AI Ad Generator (image and video ads plus competitor ad research). The full Hermoso entry is unchanged.

## [Add ChefBear MCP Server] - 2026-11-10

- Add ChefBear to the official registry: save, find, read and share your ChefBear restaurant menus and pick dishes that suit your tastes. 12 tools. Hosted Streamable HTTP server at https://chef-bear.com/api/menu-sharing/mcp through `mcp-remote`, with OAuth 2.1 sign-in (dynamic client registration and PKCE) and each new connection approved in the ChefBear iPhone app.

## [Add Send4 MCP Server] - 2026-11-09

- Add Send4 to the official registry: AI SMS and email for sales and support teams. Read and change flows, campaigns, conversations, leads and meetings in a Send4 workspace. 64 tools. Hosted Streamable HTTP server at https://mcp.send4.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Arca Life Sciences MCP Server] - 2026-11-09

- Add Arca Life Sciences to the official registry: free search of PubMed literature (with citation counts), FDA drug and device records, ClinicalTrials.gov, VAERS and EU/PMDA device vigilance, with a source URL on every result. 4 read-only tools. Hosted Streamable HTTP server at https://app.arca.inc/api/public/mcp with no authentication, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Terminal Tax MCP Server] - 2026-11-09

- Update Terminal Tax: Let your AI agent file your taxes directly with the IRS. Tax software: your AI agent sends the return, you review and sign it, we e-file. Nothing to install: any agent that can make an HTTPS request sends JSON-RPC POST requests to https://mcp.terminal.tax/v1/hosted-mcp directly, with no account, API key or OAuth.

## [Add Comunicate.eu MCP Server] - 2026-11-09

- Add Comunicate.eu to the official registry: plan and publish press releases, advertorials and SEO articles on 3,800+ news sites in Romania and other European markets (catalog search, prices per campaign type, publication rules, budget plans, drafts and publication tracking). 27 tools. Hosted Streamable HTTP server at https://app.comunicate.eu/mcp; catalog tools need no sign-in, account tools use OAuth 2.1 (dynamic client registration and PKCE), with a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Favicon Generator MCP Server] - 2026-11-09

- Add Favicon Generator to the official registry: text and emoji favicons, open-source icons as favicon SVGs, HTML head tags, a web manifest and platform install guides. 5 read-only tools. Hosted Streamable HTTP server at https://favicongenerator.io/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Model Salt MCP Server] - 2026-11-09

- Add Model Salt to the official registry: outside randomness for creative requests, so the same prompt gives different answers that still do what was asked. 1 tool. Hosted Streamable HTTP server at https://modelsalt.com/mcp with no sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add RoomLab.app MCP Server] - 2026-11-08

- Add RoomLab.app to the official registry: AI photo and video editing for rooms and properties (Virtual Staging, Change Style, Declutter Room, Empty Room, Replace Furniture, Replace Material, Wall Colors, Interior and Exterior Architectural Render, exterior touch-ups, Upscale Image to 4K, Video Walkthrough, Video Transition and House Tour). 19 tools. Hosted Streamable HTTP server at https://mcp.roomlab.app/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A RoomLab.app account is required.

## [Add Rinhelp MCP Server] - 2026-11-07

- Add Rinhelp to the official registry: a help desk for small teams and AI agents. Reply to and triage conversations, search knowledge, write help center articles, manage saved replies, and find Shopify orders and Stripe customers; refunds and anything that can't be undone wait for a teammate's approval. About 80 tools. Hosted Streamable HTTP server at https://mcp.rinhelp.com/mcp with a Rinhelp API key as a Bearer header, through `mcp-remote`.

## [Add Folklore MCP] - 2026-11-07

- Add Folklore MCP 2.0.0 with direct HTTP in Raycast and a local proxy fallback for other clients.
- Describe the eleven public tools, eighteen optional API-key tools and qualified professional review requirement.

## [Add pdf-table-pull-lite, doc2md-lite and link-check-lite MCP Servers] - 2026-11-06

- Add three free community servers by Tidy Byte Tools, all local stdio servers from PyPI through `uvx` with no API key: pdf-table-pull-lite (tables from text PDFs as CSV), doc2md-lite (text PDFs and HTML to Markdown) and link-check-lite (status codes, broken links and redirect chains).

## [Add Ecommerce Leads MCP Server] - 2026-11-06

- Add Ecommerce Leads to the official registry as a hosted Streamable HTTP server with a direct HTTP connection in Raycast, an `mcp-remote` fallback for other clients, and OAuth 2.1 sign-in for the account tools.

## [Add Postel MCP Server] - 2026-11-06

- Add Postel to the official registry: search posts that went viral in your niche, write your version in your own voice, and save, schedule or publish posts to X, LinkedIn, Bluesky and Mastodon. 17 tools. Hosted Streamable HTTP server at https://www.postel.app/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add deAPI MCP Server] - 2026-11-06

- Add deAPI to the official registry: image, video, audio and transcription tools on open-source models, each with a matching price tool, plus balance, model list and job status. 39 tools. Hosted Streamable HTTP server at https://mcp.deapi.ai/mcp through `mcp-remote`, with the deAPI API key sent as an `Authorization: Bearer` header.

## [Add Kilobat CLI MCP Server] - 2026-11-06

- Add Kilobat CLI to the official registry for local macOS network diagnostics. Requires a separately installed CLI and macOS 14+; some tools change settings or need permissions or the companion desktop app.

## [Add Holos33 MCP Server] - 2026-11-06

- Add Holos33 to the official registry as a hosted Streamable HTTP server with 11 read-only tools and no authentication.

## [Fix the Mnemoverse README row] - 2026-11-06

- Bring the Mnemoverse row in the README back in line with its registry entry: the hosted remote server with OAuth 2.1 sign-in and no API key, instead of the earlier local-server text.

## [Add Embers MCP Server] - 2026-11-06

- Add Embers to the official registry: work the warm leads Embers finds in LinkedIn engagement, with today's queue, lead details, opener drafts, status and follow-ups, ICP changes and sending leads to a CRM or outreach tool. Hosted Streamable HTTP server at https://mcp.useembers.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Agent Outbox MCP Server] - 2026-11-06

- Add Agent Outbox to the official registry: your AI assistant posts to your Telegram private chat, groups and channels through a bot. Hosted Streamable HTTP server at https://outbox.roxinbox.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Video Dept. AI MCP Server] - 2026-11-06

- Add Video Dept. AI to the official registry: plan a corporate or event video with VIDEO DEPT., a Fort Lauderdale studio: see posted prices, draft a script, send a brief and your brand guidelines, and book a free call with Nikita. Hosted Streamable HTTP server at https://agents.videodepartment.org/mcp, no sign-in.

## [Add WolfSMS MCP Server] - 2026-11-04

- Add WolfSMS to the official registry: read the SMS on your own Android phone (recent messages, filter by sender or time, synced devices). 3 tools. Hosted Streamable HTTP server at https://usewolfsms.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Sofya MCP Server] - 2026-11-04

- Add Sofya to the official registry: web search with full page content, page fetch as clean Markdown (PDFs and Office documents included), extraction with a prompt, and deep research with a cited report. 6 tools. Hosted Streamable HTTP server at https://mcp.sofya.co/mcp with OAuth sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Zip-Codes.com MCP Server] - 2026-11-03

- Update the Zip-Codes.com description: the server now has 12 tools, adding `buy_credits`, which lets an agent with an MPP wallet buy a prepaid API key (the wallet's owner approves each payment).

## [Add Cactal MCP Server] - 2026-11-03

- Add Cactal to the official registry: build, publish and run websites from your AI agent, with pages, CMS content, forms, images and custom domains. Hosted Streamable HTTP server at https://api.cactal.ai/v1/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Deacon MCP Server] - 2026-11-03

- Add Deacon to the official registry. Your customers tell Deacon's support chat what broke, and your coding agent reads it and fixes the code. Hosted Streamable HTTP server at https://heydeacon.com/mcp with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add HandlePilot MCP Server] - 2026-11-03

- Add HandlePilot to the official registry: Instagram competitor research, reel breakdowns, content plans and editable carousels and scripts. Hosted Streamable HTTP server at https://app.handlepilot.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Update Multi Mail and Multi Calendar MCP Servers] - 2026-11-03

- Update Multi Mail and Multi Calendar in the official registry: Multi Mail names other IMAP mailboxes, and Multi Calendar iCloud, Fastmail and other CalDAV calendars.

## [Add MakeViral MCP Server] - 2026-11-03

- Add MakeViral to the official registry: find the newest viral AI video trend templates on TikTok and Instagram Reels and make them from your photos, or make any AI image or video from a prompt. 14 tools. Hosted Streamable HTTP server at https://www.makeviral.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add World Monitor MCP Server] - 2026-11-03

- Add World Monitor to the official registry: real-time global intelligence on conflict, markets, energy, trade, shipping and cyber, with about 100 read-only tools. Hosted Streamable HTTP server at https://worldmonitor.app/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add BatchData MCP Server] - 2026-11-03

- Add BatchData to the official registry: U.S. real estate property, ownership and contact data for AI agents (property lookup, comparables, property search, skip tracing, phone and address checks, investor buy boxes). 21 tools. Hosted Streamable HTTP server at https://mcp.batchdata.com with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a BatchData API token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients. A BatchData account is required.

## [Add SlickTrip MCP Server] - 2026-11-01

- Add SlickTrip to the official registry: live flight, hotel and seat prices, cheapest-day calendars, and price-drop and seat alerts. Hosted Streamable HTTP server at https://mcp.slicktrip.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Kin MCP Server] - 2026-11-01

- Add Kin to the official registry: use your accounts at GitHub, Notion, Linear and other services, even two accounts of one service, each with its own rule per action (Allow, Ask me or Block). Hosted Streamable HTTP server at https://app.kinlab.ai/mcp with OAuth sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Bowmark MCP Server] - 2026-11-01

- Add Bowmark to the built-in registry: typed, tested functions for live websites (LinkedIn, YouTube, Amazon, Reddit, flights and more). Hosted Streamable HTTP server at https://api.bowmark.ai/mcp, connected through `mcp-remote` with a Bowmark API key header.

## [Add LAYIQ Jobs MCP Server] - 2026-11-01

- Add LAYIQ Jobs to the official registry: find public job listings and explore roles from LAYIQ, a candidate-first job search workspace. 2 read-only tools. Hosted Streamable HTTP server at https://www.layiq.co/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Amplify MCP Server] - 2026-11-01

- Add Amplify to the official registry: make browser games, web apps and websites from your AI agent in your Amplify account, with credit spending behind a two-step price confirmation and publishing behind the owner's approval in the app. 19 tools. Hosted Streamable HTTP server at https://app.amplify.is/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add PandaDoc MCP Server] - 2026-11-01

- Add PandaDoc to the official registry: create documents from templates, send them for e-signature, and track status, recipients and audit trail; manage templates, contacts, quotes and the product catalog. 44 tools. Hosted Streamable HTTP server at https://mcp.pandadoc.com/v1/mcp (EU: https://mcp.pandadoc.eu/v1/mcp) with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Skycloak MCP Server] - 2026-11-01

- Add Skycloak to the official registry: manage SSO, users, roles and applications on Skycloak, an identity-as-a-service provider built on managed Keycloak. Hosted Streamable HTTP server at https://mcp.skycloak.io with OAuth sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add AdSwipeFile MCP Server] - 2026-11-01

- Add AdSwipeFile to the official registry: search winning Facebook and Instagram ads by brand, niche and format, see what a brand is running, and write hooks and angles from real ads. 8 read-only tools. Hosted Streamable HTTP server at https://adswipefile.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Viral Swipe File MCP Server] - 2026-11-01

- Add Viral Swipe File to the official registry: viral TikToks and Instagram Reels by niche and format, with each video's hook, views and viral factor, for writing hooks and content ideas from real posts. 6 read-only tools. Hosted Streamable HTTP server at https://viralswipefile.com/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Fictura MCP Server] - 2026-11-01

- Add Fictura to the official registry: growth data for Expo and React Native apps, covering paywalls and onboarding flows, subscription analytics and funnels, A/B experiments, attribution and ad spend, deep links, App Store and Google Play analytics, and error reports. Mostly read-only; it can create and edit draft paywalls and onboarding flows, never live ones. Hosted Streamable HTTP server at https://mcp.fictura.co/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Wiro AI MCP Server] - 2026-11-01

- Add Wiro AI to the official registry: search 3,500+ AI models for images, video, audio, speech, music and text, check each model's parameters and price, run it and get the results back. Hosted Streamable HTTP server at https://mcp.wiro.ai/v1 with OAuth 2.1 browser sign-in or a Wiro API key as a Bearer token, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Melso Fiscal MCP] - 2026-10-31

- Add Melso as an official hosted MCP server for Spanish fiscal records and S.L. incorporation requests, with direct OAuth connection and a local proxy fallback.

## [Add Postemi MCP Server] - 2026-10-31

- Add Postemi to the official registry: write, schedule and publish posts to 37 social platforms and apps with a content calendar and full-quality photo and video uploads. Hosted Streamable HTTP server at https://mcp.postemi.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Paidnice MCP Server] - 2026-10-31

- Add Paidnice to the official registry: accounts receivable for Xero and QuickBooks Online. Read the customer email and SMS replies Paidnice collects, list and look up customers, invoices and notes, and update contact people. Hosted Streamable HTTP server with OAuth 2.1 sign-in (dynamic client registration).

## [Add Norwegian Company Data MCP Server] - 2026-10-31

- Add Norwegian Company Data to the registry: search Norwegian companies and get accounts, roles, corporate groups and websites from the Brønnøysund registers. Hosted Streamable HTTP server at https://tools.skaidigital.com/brreg/mcp with no sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients

## [Add IndustryLens MCP Server] - 2026-10-31

- Add IndustryLens to the official registry: competitive and market intelligence for B2B SaaS (competitor profiles, strategic moves, pricing changes, market landscapes, reports and comparisons). Hosted Streamable HTTP server at https://api.industry-lens.com/mcp/public with no account or API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ConnectMachine MCP Server] - 2026-10-30

- Add ConnectMachine to the official registry: search, save and organize professional contacts, networks and events, and draft follow-ups with the context of where you met. Hosted Streamable HTTP server at https://mcp.connectmachine.ai/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add BestPrice MCP Server] - 2026-10-30

- Add BestPrice to the official registry: shopping recommendations, product search, current Greek store offers with delivered totals, and price history. 4 read-only tools. Hosted Streamable HTTP server at https://mcp.bestprice.gr/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add House AI MCP Server] - 2026-10-29

- Add House AI to the official registry: redesign rooms, house exteriors and yards from a photo in 100+ styles, preview wall paint and flooring, and find real furniture and decor to match. Hosted Streamable HTTP server at https://mcp.houseaiapp.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE).

## [Add WriteStack MCP Server] - 2026-10-29

- Add WriteStack to the official registry: draft and schedule Substack Notes, manage articles, and read statistics in a WriteStack account. Hosted Streamable HTTP server at https://www.writestack.io/api/mcp/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add SuprSend MCP Server] - 2026-10-29

- Add SuprSend to the official registry: manage notification workflows, templates, users, preferences and delivery logs across email, SMS, push, in-app inbox, WhatsApp and Slack. Hosted Streamable HTTP server at https://mcp.suprsend.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) through `mcp-remote`.

## [Add Posty MCP Server] - 2026-10-29

- Add Posty to the official registry: write, schedule and publish posts to 20 social platforms with a content calendar and full-quality photo and video uploads. Hosted Streamable HTTP server at https://api.posty.hu/mcp-oauth with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add VectoSolve MCP Server] - 2026-10-29

- Add VectoSolve to the official registry: image to SVG, DXF and EPS vector files, with machine-ready output for laser cutters, CNC routers and Cricut cutting machines. One read-only tool. Hosted Streamable HTTP server at https://vectosolve.com/api/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Relaticle MCP Server] - 2026-10-29

- Add Relaticle, an open-source CRM your AI agents can read and update, as a remote server at https://mcp.relaticle.com with OAuth sign-in.

## [Add Monito MCP Server] - 2026-10-29

- Add Monito to the official registry: check a deployed URL in a real browser from a plain-English expectation and get passed, failed or cannot verify with screenshots, network and console logs. Hosted Streamable HTTP server at https://www.monito.dev/api/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add AgenticWebScore MCP Server] - 2026-10-29

- Add AgenticWebScore to the official registry: scan a public website for AI agent readiness with 60 checks, a score, and the evidence for each, read stored records and list the rubric. 4 tools. Hosted Streamable HTTP server at https://agenticwebscore.com/mcp with no sign-up and no API key, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Update Paper Plane Post description] - 2026-10-29

- Align the Paper Plane Post description: "Create and send an AI-illustrated postcard anywhere in the world". Keep the website review and payment instructions in the README.

## [Add Carbon Forge MCP Server] - 2026-10-29

- Add Carbon Forge to the official registry: source control and a shared record for people and agents, with lanes instead of clones and one all-or-nothing changeset per landing. Hosted Streamable HTTP server at https://carbonforge.dev/api/mcp that reads public workspaces with no sign-in and no API key (a bearer token from Carbon Forge's settings to write), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Leal MCP Server] - 2026-10-29

- Add Leal to the official registry: design and launch Apple Wallet and Google Wallet loyalty stamp cards for shops, cafés and salons. Read a business's name, colours and logo from its website, preview card designs as real wallet passes, then save the card, rewards, a QR signup poster and the store location. Hosted Streamable HTTP server at https://mcp.getleal.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add NebenkostenPro MCP Server] - 2026-10-28

- Add NebenkostenPro to the official registry: free German utility cost (Nebenkosten) data. Property tax rates for all 10,304 German municipalities, utility costs of the 400 largest cities, housing benefit rent levels, billing and objection deadlines, operating cost types and links to check or create a utility bill. Read-only, 9 tools. Hosted Streamable HTTP server at https://nebenkostenpro.de/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add ISMS Copilot MCP Server] - 2026-10-28

- Add ISMS Copilot to the official registry: the compliance specialist your AI calls, for ISO 27001, SOC 2, GDPR, NIS 2, DORA and more. Hosted Streamable HTTP server at https://account.ismscopilot.com/v1/account/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Timesheet MCP Server] - 2026-10-28

- Add Timesheet to the official registry: start, pause and stop the timer, log past work, manage projects, todos, expenses and absences, and pull statistics, reports and exports. Hosted Streamable HTTP server at https://mcp.timesheet.io with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a Timesheet API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add RecordHTML MCP Server] - 2026-10-28

- Add RecordHTML to the official registry: record web pages and HTML5 creatives (banners, ads, animations, landing pages) to MP4, WebM or GIF in a real browser and get a signed video link back. 5 tools. Hosted Streamable HTTP server at https://mcp.recordhtml.com with OAuth 2.1 sign-in (dynamic client registration and PKCE) or an API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients; free plan available.

## [Add AyHire MCP Server] - 2026-10-28

- Add AyHire to the official registry: describe a role and AyHire finds developers from their public GitHub work, judges each one against the role's criteria with links to the evidence, and keeps roles and a shortlist. Hosted Streamable HTTP server at https://ayhire.com/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Awaken Tax MCP Server] - 2026-10-28

- Add Awaken Tax to the official registry: crypto tax accounting in your Awaken account. Review and fix transactions, investigate cost basis and tax lots, summarize gains and income, reconcile 1099-DA forms and generate tax reports and CSV exports. Hosted Streamable HTTP server at https://mcp.awaken.tax/mcp through `mcp-remote`, with an `Authorization: Bearer <portfolioId>:<apiKey>` header from the `AWAKEN_AUTH_HEADER` environment variable; API keys need an Awaken Dolphin or Whale plan.

## [Add Paper Plane Post] - 2026-10-28

- Add Paper Plane Post to the official registry: turn a photo into an unpaid postcard draft, then review and pay for printing and mailing on the website. No account or API key is required. Connect directly over HTTP in Raycast, with an `mcp-remote` fallback for other clients.

## [Add MEDIAPRONET MCP Server] - 2026-10-28

- Add MEDIAPRONET to the official registry: search a directory of newly launched startups, websites, SaaS and AI tools, read full listing profiles, find alternatives to a product and see what is trending. 7 read-only tools. Hosted Streamable HTTP server at https://mediapronet.com/api/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Buy-Box MCP Server] - 2026-10-28

- Add Buy-Box to the official registry: save your buying criteria for homes, cars or any other category so your AI agent loads them before it searches, and score listings against them. Hosted Streamable HTTP server at https://buybox.agentconsult.ai/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add EventSend MCP Server] - 2026-10-28

- Add EventSend to the official registry: ask your AI about your product's events, delivery health and usage. Search events, follow one customer's timeline, see why a Slack, Discord, Telegram or webhook notification failed, and check daily stats and quota. Read-only, 9 tools. Hosted Streamable HTTP server at https://eventsend.io/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Noonlaunch MCP Server] - 2026-10-28

- Add Noonlaunch to the official registry: launch a product on Noonlaunch, search its product directory and weekly winners, and find 333 startup launch directories. Hosted Streamable HTTP server at https://noonlaunch.com/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Recued MCP Server] - 2026-10-28

- Add Recued to the official registry: the server you run yourself between AI apps and your mail, calendar, files and CRM records. An app sees only the tools its contract grants, and by default anything that writes or deletes waits for your approval. Local stdio server run with `recued --mcp` on the computer Recued runs on, with a contract key as `RECUED_MCP_TOKEN`.

## [Add Scoopkit MCP Server] - 2026-10-28

- Add Scoopkit to the official registry: AI-industry news as structured, taxonomy-classified events with sources and correction history. Hosted Streamable HTTP server at https://api.scoopkit.dev/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; no account or API key needed to start.

## [Add Wine Labs, RentReboot and PennyOCR] - 2026-10-28

- Add Wine Labs and RentReboot with direct hosted HTTP connections and an mcp-remote fallback. Disclose OAuth and service plan requirements.
- Add PennyOCR through mcp-remote with an environment-variable reference for its Bearer header; disclose API-key and processing-credit requirements.

## [Add Crevio MCP Server] - 2026-10-28

- Add Crevio to the official registry: delegate work to an AI agent that runs your small business (products, orders, customers, email, sites), or run scripts against the Crevio API and 3,000+ connected apps. Hosted Streamable HTTP server at https://mcp.crevio.co/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add foto foto MCP Server] - 2026-10-28

- Add foto foto to the official registry: turn your photos or a public iCloud Shared Album into a printed hardcover photo book, and compare photo book prices across services. Hosted Streamable HTTP server at https://fotofoto.app/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add Shipmail MCP Server] - 2026-10-28

- Add Shipmail to the official registry: business email on your own domain for people and AI agents. Read, search, send and reply in mailboxes, and manage domains, mailboxes, forwarding, inbox rules, calendars, booking pages, newsletters and webhooks. Hosted Streamable HTTP server at https://shipmail.to/api/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients; OAuth 2.1 sign-in or a Shipmail API key.

## [Add Worthbase MCP Server] - 2026-10-28

- Add Worthbase to the official registry: a household net worth and portfolio tracker. Shares, ETFs, crypto, metals, super and retirement accounts, property, cash and loans, owned by people, trusts or companies, priced daily with exact cost bases, gains, performance, goals and history; ask questions or record a statement, previewed and undoable. Hosted remote Streamable HTTP server at https://worthbase.app/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, Worthbase account (7-day free trial), no API key.

## [Add Visualping MCP Server] - 2026-10-27

- Add Visualping to the official registry: website change monitoring for agents. Create, edit, run, pause and delete monitors, list monitors, read recently detected changes and read full monitor settings. Hosted Streamable HTTP server at https://visualping.io/mcp with OAuth 2.0 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients. Public beta.

## [Add Levea AI Video Editor MCP Server] - 2026-10-27

- Add Levea AI Video Editor to the official registry: prompt-first AI video editor. Describe the edit and get a finished MP4: viral clips from long videos, word-by-word animated captions, 9:16 reframe with face tracking, chroma key and background removal, B-roll, AI voiceover and music, silence removal and multi-platform export, plus projects, assets, brand kits and caption templates. 25 tools. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in in the browser, no API key to paste. Hosted Streamable HTTP server at https://api.livecore.ai/api/v1/misc/mcp with a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Paxa Labs MCP Server] - 2026-10-27

- Add Paxa Labs to the official registry: Thai, English and Mandarin text-to-speech played through your speakers or saved to audio files with captions, voice design from a text description, speech-to-text with subtitles (research preview), translation into Thai, and OCR and field extraction for PDFs and images. Local stdio server run with `npx -y @paxalabs/mcp` and a Paxa API key.

## [Add Just Domain and Just Publish MCP Servers] - 2026-10-27

- Add Just Domain. to the official registry: check a domain name, both prices and whether it can transfer in, then register it on justdomain.ai. Hosted remote Streamable HTTP server at https://mcp.justdomain.ai/ with no sign-in and no API key, a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.
- Add Just Publish. to the official registry: publish and update the website you built with AI at a live public URL. Hosted remote Streamable HTTP server at https://mcp.justpublish.ai/ with OAuth sign-in (dynamic client registration), a direct HTTP connection in Raycast and an `mcp-remote` fallback for other clients.

## [Add backlink-guard MCP Server] - 2026-10-27

- Add backlink-guard to the official registry: checks a link source before you submit your site to it and gives an action and a verdict with the evidence, against Google's link spam policies; it also verifies a listing once it is live and audits your own backlinks. Local stdio server `backlink-guard` from PyPI through `uvx --with mcp backlink-guard mcp`; GLASSER_API_KEY (or AISA_API_KEY) and GOANYAPI_API_KEY are optional and add the paid signals.

## [Add NeverApply MCP Server] - 2026-10-27

- Add NeverApply to the official registry: an AI job-search agent to search and match jobs, tailor resumes, answer screening questions, prepare for interviews, and apply with your approval. Official hosted Streamable HTTP server at https://neverapply.co/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), plus an `mcp-remote` fallback.

## [Add deed.page MCP Server] - 2026-10-27

- Add deed.page to the official registry: publish static sites from an agent to a permanent public HTTPS URL, then update, list, delete, roll back, attach custom domains and read analytics. Hosted Streamable HTTP server at https://deed.page/mcp with no sign-in and no API key to publish, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Kimiko MCP Server] - 2026-10-27

- Add Kimiko to the official registry: meetings, notes and tasks from Kimiko, the private AI note taker, with tools to search meetings, notes and transcripts, read a meeting's summary, and list, add or update tasks, plus three prompts. Local stdio server that ships inside the Kimiko desktop app at /Applications/Kimiko.app/Contents/MacOS/kimiko-mcp (Mac only), with no arguments, environment variables or API key; it stays off until Allow AI apps is turned on in Kimiko.

## [Add Watchgoose MCP Server] - 2026-10-27

- Add Watchgoose to the official registry: monitor cron jobs and recurring work through a project-scoped Watchgoose connection. Inspect checks and status history with read-only access by default; with explicit read-and-write consent, inspect recent signals and integrations and create, update, pause, resume, or delete checks. Hosted Streamable HTTP server at https://mcp.watchgoose.com/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Refresh MCP Registry Entries] - 2026-10-27

- Connect ElevenLabs through its maintained hosted MCP endpoint with OAuth sign-in.
- Remove the archived E2B and Google Drive listings and the unavailable Shopify Dev listing.

## [Update Local Commander MCP Server] - 2026-10-26

- Update the Local Commander entry's description: it now connects Windows, macOS and Linux computers, many at once, and can take screenshots. The connection is unchanged.

## [Update Terminal Tax MCP Server] - 2026-10-26

- Update Terminal Tax: three tools (was four); nothing to install or connect to file, since an assistant sends JSON-RPC HTTPS POST requests to https://mcp.terminal.tax/v1/hosted-mcp directly; the person reviews and signs on one private filing page; the icon now loads from github.com/terminaltax/terminal-tax-mcp-server.

## [Add Webly MCP Server] - 2026-10-26

- Add Webly to the official registry: website hosting for AI agents. Publish a website or share files and folders at a live URL in seconds, claim it, edit it over MCP, publish drafts you approve, connect custom domains and roll back with version history. Hosted Streamable HTTP server at https://api.webly.ai/v1/mcp with OAuth 2.1 sign-in (dynamic client registration) or a bearer API key, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Rename the GetMattered entry] - 2026-10-26

- Rename the job search entry to GetMattered (id `getmattered`) and move its homepage, icon and remote server to getmattered.com.

## [Update Mnemoverse MCP Server] - 2026-10-26

- Mnemoverse now connects to its hosted Streamable HTTP server at https://mcp.mnemoverse.com/mcp through mcp-remote, with OAuth 2.1 sign-in (dynamic client registration and PKCE) instead of an API key, and the description no longer counts tools.

## [Add 3Dsellers MCP Server] - 2026-10-26

- Add 3Dsellers to the official registry: run eBay, Amazon, Walmart, Etsy, Shopify and TikTok Shop stores from your AI assistant (products, listings, inventory, prices, orders, bulk edits, CSV imports and buyer messages, 150+ tools). Hosted Streamable HTTP server at https://api.3dsellers.com/mcp with OAuth 2.0 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add CodeTrendy MCP Server] - 2026-10-25

- Add CodeTrendy to the official registry: search a curated directory of newly launched startups, SaaS products and AI tools, read full listing profiles, find alternatives to a product and see what is trending. 7 read-only tools. Hosted Streamable HTTP server at https://codetrendy.com/api/mcp with no sign-in and no API key, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add VOMO MCP Server] - 2026-10-25

- Add VOMO through mcp-remote. Search and read saved meeting notes and transcripts with OAuth and read-only access. Requires Node.js with npm.

## [Add CSolar Energia MCP Server] - 2026-10-25

- Add CSolar Energia to the official registry: solar power estimates from the electricity bill or consumption (panels, installed power, generation, estimated price, savings and payback) and the service area check for São Paulo state, Brazil. Read-only, answers in Portuguese. Remote Streamable HTTP server with no sign-in and no API key. Direct HTTP connection in Raycast at https://csolar.com.br/mcp.

## [Add Candor Finance MCP Server] - 2026-10-24

- Add Candor Finance to the official registry: tell your agent what you want with your money, and it sets up goals and a budget from your real US accounts and keeps you on them, with a weekly review that tells the agent what's worth talking through and why. Figures are calculated from the records; read-only toward the accounts, and it never moves money. Hosted Streamable HTTP server at https://api.candor.money/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add TechFabric MCP Server] - 2026-10-24

- Add TechFabric to the official registry: search and read techfabric.com (https://www.techfabric.com), and let TechFabric's engineers write blog posts and case studies for it from their own coding agent, under their byline. Hosted Streamable HTTP server at https://www.techfabric.com/mcp; reading needs no sign-in, writing uses OAuth 2.1 sign-in with a TechFabric Microsoft account. A direct HTTP connection in Raycast and an mcp-remote fallback for other clients. Docs: https://www.techfabric.com/mcp-servers

## [Add MCP Checkup MCP Server] - 2026-10-24

- Add MCP Checkup to the official registry: look up observed status, reports and recent tool-list changes for public MCP servers, fetch the Ed25519-signed attestation behind a report, and request a one-off check of a server by URL. Hosted Streamable HTTP server at https://mcpcheckup.com/mcp with no sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Shopify Speed Check MCP Server] - 2026-10-24

- Add Shopify Speed Check to the registry: check a Shopify store's PageSpeed score and Core Web Vitals, find slow apps and scripts, and compare Shopify plan fees. Hosted Streamable HTTP server at https://tools.skaidigital.com/mcp with no sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients

## [Add EvoLink MCP Server] - 2026-10-23

- Add EvoLink to the official registry: image, video, music and speech generation with 150+ models from one EvoLink account. Search models and published prices, get a quote for an exact task, generate after approval, and track tasks and balance. Hosted Streamable HTTP server at https://mcp.evolink.ai/mcp with OAuth 2.1 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Revid MCP Servezr] - 2026-10-23

- Add Revid to the official registry: research what goes viral on TikTok, YouTube, Instagram and X, make finished short-form videos with voice, captions, music and AI footage, and publish or schedule them to connected accounts. Hosted Streamable HTTP server at https://www.revid.ai/api/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add datawebot MCP Server] - 2026-10-23

- Add datawebot to the official registry: ecommerce product data for agents. Search products across online shops worldwide, list every seller's price for one product with direct shop links, and run extraction Jobs on Amazon search and product pages (10 countries) and 1,100+ Shopify stores. Hosted Streamable HTTP server at https://mcp.datawebot.com/mcp with OAuth 2.1 sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add send21 MCP Server] - 2026-10-23

- Add send21 to the official registry: crypto pay links and API for people and AI agents. Create fiat-priced pay links and payment drafts paid to the owner's approved addresses, check payment status and propose receiving addresses for the owner to approve; send21 is non-custodial and the payer signs in their own wallet. Hosted Streamable HTTP server at https://send21.io/mcp, through mcp-remote with a send21 API key as an `Authorization: Bearer` header.

## [Add OverlayQA MCP Server] - 2026-10-23

- Add OverlayQA to the official registry: design QA for coding agents, with WCAG accessibility (axe-core), color-contrast and design-token audits and AI visual reviews on any public URL, plus QA issues, comments, labels and client review links in OverlayQA. Hosted Streamable HTTP server at https://api.overlayqa.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Wave AI MCP Server] - 2026-10-22

- Add Wave AI to the official registry: an AI note taker for phone calls, meetings and in-person conversations. Search and quote recordings, ask what a person said with Voice ID, and update action items, folders and sharing. Hosted Streamable HTTP server at https://mcp.wave.co with OAuth 2.0 sign-in (PKCE and dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Multi Calendar MCP Server] - 2026-10-22

- Add Multi Calendar to the official registry: a person's own Outlook.com, Hotmail, Microsoft 365 and Google calendars, many accounts at once with one search for free time across all of them - read, create, move and cancel events, answer invitations and make booking links, booking pages and group polls within the permissions each account's owner sets. Hosted Streamable HTTP server at https://calendar.lumman.co/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Terminal Tax MCP Server] - 2026-10-22

- Add Terminal Tax to the official registry: e-file a 2025 US federal Form 1040 that your AI assistant prepared. The tools check the return and return either the problems to fix or one link to a hosted filing page where you review, sign and pay; Terminal Tax then e-files it. Hosted Streamable HTTP server at https://mcp.terminal.tax/v1/hosted-mcp with no sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add xTiles MCP Server] - 2026-10-22

- Add xTiles to the official registry: turn AI chats into xTiles projects, notes and tasks, and pull any project back into the chat with its current state. Hosted Streamable HTTP server at https://mcp.xtiles.app/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Databricks Field Guide MCP Server] - 2026-10-22

- Add the Databricks Field Guide to the official registry: search and read TechFabric's Databricks Field Guide (https://databricks.techfabric.com), with runnable SQL, Python and CLI examples and recent Databricks changes, each linked to the docs.databricks.com pages it cites. Hosted Streamable HTTP server at https://databricks.techfabric.com/mcp with no sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Sync Ausca listing copy in Store page] - 2026-10-22

- Show the corrected Ausca payment boundary in the Store page's server table.

## [Add Spacefast MCP Server] - 2026-10-22

- Add Spacefast to the official registry: publish and host what your AI builds as live Spaces with a built-in database, share links, custom domains and versioned rollbacks. Hosted Streamable HTTP server at https://mcp.spacefast.com with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Runcrate MCP Server] - 2026-10-22

- Add Runcrate to the official registry: GPUs for your AI agent. See live GPU prices, launch and delete GPU instances, run commands and jobs over SSH, move files, manage volumes, SSH keys and secrets, call 200+ open inference models and track spend (37 tools). Hosted Streamable HTTP server at https://mcp.runcrate.ai/mcp with OAuth sign-in in the browser, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Zip-Codes.com MCP Server] - 2026-10-22

- Add Zip-Codes.com to the official registry: US address standardization to ZIP+4, US ZIP Code and Canadian postal code lookup, radius search, distance and census tract demographics. Hosted Streamable HTTP server at https://mcp.zip-codes.com/mcp with no sign-in (demo mode without a key), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add LLMSlim MCP Server] - 2026-10-22

- Add LLMSlim to the community registry: long-term memory for agents with no LLM call (remember, recall, list_memories, forget, fit_context). Messages are stored word for word in a local SQLite file and recalled within a token budget. Local stdio server via `uvx --from llmslim[mcp] llmslim mcp`; no API key.

## [Update Hermoso MCP Server] - 2026-10-21

- Update the Hermoso entry's description: an AI marketing agent and AI ad generator for your AI agent, with no markup on models. The connection is unchanged.

## [Add UnblockingAPI MCP Server] - 2026-10-21

- Add UnblockingAPI to the official registry: fetch public web pages that block simple requests, and get clean Markdown, HTML or template JSON back, with three read-only tools (`unblock_fetch`, `find_templates`, `get_build_guide`). Hosted Streamable HTTP server at https://mcp.unblockingapi.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a Bearer API key, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add New-Term Radar MCP Server] - 2026-10-21

- Add New-Term Radar to the official registry: names of new AI models, products and repos from X, Hugging Face, GitHub and sitemaps, and the search terms behind them sized with Google Ads volume and Google Trends. Local stdio server `new-term-radar` from PyPI through `uvx --with mcp new-term-radar mcp`, with an AIsa API key set as `AISA_API_KEY` and absolute `RADAR_CONFIG` and `RADAR_STATE` paths.

## [Add Multi Mail MCP Server] - 2026-10-21

- Add Multi Mail to the official registry: a person's own Gmail, Outlook.com, Microsoft 365, iCloud and Fastmail mailboxes, several at once with one search across all of them - read, draft, send and organise mail within the permissions each mailbox's owner sets. Hosted Streamable HTTP server at https://mail.lumman.co/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Update Datacircle MCP Server] - 2026-10-21

- Update Datacircle's description and homepage.

## [Add NetActuate MCP Server] - 2026-10-20

- Add NetActuate to the official registry: read-only answers from NetActuate's published network data (data center locations and specifications, compliance by site, internet exchanges, the sites nearest a market, products and published pricing), each linked to its netactuate.com page. Hosted Streamable HTTP server at https://netactuate.com/mcp with no sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Equibles MCP Server] - 2026-10-20

- Add Equibles to the official registry: US stock market data for research, from SEC filing search and XBRL financial statements to earnings call transcripts, insider and congressional trades and 13F holdings. Hosted Streamable HTTP server at https://mcp.equibles.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE) or a Bearer API key, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Update Ausca MCP listing] - 2026-10-20

- Use Ausca's final square mark and clarify that the Raycast connection discovers offers while paid calls need an x402-capable client.

## [Add Runx, Sourcey, Frantic and Ausca MCP servers] - 2026-10-19

- Add four first-party hosted MCP servers with current marks and direct HTTP connections in Raycast. Runx and Sourcey expose public read-only discovery, Frantic exposes public bounty reads and governed actions, and Ausca exposes keyless offer discovery with x402 payment required for paid calls. Other MCP clients retain the `mcp-remote` fallback.

## [Add Local Commander MCP Server] - 2026-10-19

- Add Local Commander to the official registry: connect Raycast AI to Windows 11 computers you own to read approved project files and Git state, run the checks and commands you authorize, and check local services. Hosted Streamable HTTP server at https://localcmd.app/mcp with OAuth 2.0 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Wealthnow MCP Server] - 2026-10-19

- Add Wealthnow MCP Server to the registry

## [Add Dynamic Document API MCP Server] - 2026-10-19

- Add Dynamic Document API to the official registry: render PDFs and images from templates, HTML or Markdown, merge PDFs and create validated XRechnung and ZUGFeRD e-invoices. Hosted Streamable HTTP server at https://mcp.dynamicdocumentapi.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add ppl MCP Server] - 2026-10-18

- Add ppl to the official registry: a personal CRM for AI agents to look up and update contacts, log interactions, keep notes and set reminders about the people in your life. Hosted Streamable HTTP server at https://withppl.com/mcp with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add AffixIO MCP Server] - 2026-10-17

- Add AffixIO to the official registry: generate and verify zero-knowledge proofs with post-quantum ML-DSA-65 attestations for AI agents, without exposing personal data. Hosted Streamable HTTP server at https://www.affix-io.com/mcp/ with OAuth 2.1 sign-in (dynamic client registration and PKCE), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Posy MCP Server] - 2026-10-17

- Add Posy to the official registry: build and edit a hand-made link-in-bio page, add, update, move and remove link tiles, set the theme and profile, import an existing page and publish. Hosted Streamable HTTP server at https://posy.page/api/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add TopxAI Models MCP Server] - 2026-10-16

- Add TopxAI Models to the official registry: list the TopxAI catalogue's text models with their prices, ask Claude, GPT, Grok, GLM, Kimi or DeepSeek from inside another model's conversation, and ask TypeSafe's Jev typed questions about a piece of text. Hosted Streamable HTTP server at https://ai.topxea.com/mcp/models, connected through `mcp-remote` with a TopxAI API key as a bearer header.

## [Add Kolect Creator Search MCP Server] - 2026-10-15

- Add Kolect Creator Search to the official registry: search 300M+ TikTok, Instagram and YouTube creators from a plain-language brief, look up creators by link or @handle, check fake followers, get public contact emails and save shortlists. Hosted Streamable HTTP server at https://app.kolect.ai/mcp, connected through `mcp-remote` with a Kolect API key as a bearer header.

## [Update Recordist entry] - 2026-10-15

- Correct the Recordist description: it can also control recording, and what it returns goes to the assistant you connect.

## [Add MoltNode by Chord MCP Server] - 2026-10-15

- Add MoltNode by Chord to the official registry: read 31 blockchains over JSON-RPC and get best-route DEX swap quotes with unsigned transactions via Chord, then broadcast a transaction you signed yourself. Non-custodial: it never holds keys or signs. Remote Streamable HTTP server with no sign-in and no API key. Direct HTTP connection in Raycast at https://moltnode.ag/mcp.

## [Add Chord MCP Server] - 2026-10-15

- Add Chord to the official registry: DEX swap quotes and unsigned transactions on 7 EVM chains, plus token boards, candles, wallet PnL and smart money from Chord's index of on-chain trades. Non-custodial: tools return unsigned transactions for your own wallet to sign. Remote Streamable HTTP server with no sign-in and no API key for the data and swap tools. Direct HTTP connection in Raycast at https://api.getchord.xyz/v1/mcp.

## [Add JANCTION Render MCP Server] - 2026-10-15

- Add JANCTION Render to the official registry: render Blender scenes and 3D models (GLB, FBX, USD, OBJ, STL) on cloud GPUs, with a tiled preview first, then product shots, turntables, animations or stills as PNG or MP4. Hosted Streamable HTTP server at https://render.janction.jp/mcp with OAuth 2.1 sign-in (dynamic client registration), a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Add Web3Juice MCP Server] - 2026-10-15

- Add Web3Juice to the official registry: evidence-backed DeFi yield data. Market summaries, pool detail with base vs reward APY, 90-day history and side-by-side comparisons for ~17,000 pools. Read-only. Remote Streamable HTTP server with no sign-in for the research tools. Direct HTTP connection in Raycast at https://web3juice.com/api/mcp.

## [Add Latchkey MCP Server] - 2026-10-14

- Add Latchkey to the official registry: read the CI failures its self-healing GitHub Actions runners could not repair, check run status and logs, dispatch workflows and run one-off commands on fresh ephemeral runners. Hosted Streamable HTTP server at https://latchkey.dev/mcp, connected through `mcp-remote` with a Latchkey API key as a bearer header.

## [Add Taplio MCP Server] - 2026-10-14

- Add Taplio to the official registry: write, schedule and analyze LinkedIn posts, find inspiration, comment, like and connect. Hosted Streamable HTTP server at https://mcp.taplio.com/ with OAuth sign-in, a direct HTTP connection in Raycast and an mcp-remote fallback for other clients.

## [Update AI Applyd MCP Server] - 2026-10-14

- Update AI Applyd's description: it now submits applications on 34 hiring systems, up from 15.

## [Add Nitrosend MCP Server] - 2026-10-14

- Add Nitrosend to the official registry: compose email campaigns and automation flows, manage contacts and segments, send transactional email or SMS, and review delivery. Hosted remote Streamable HTTP server at https://api.nitrosend.com/mcp with direct HTTP connection in Raycast and OAuth sign-in.

## [Add Bool MCP Server] - 2026-10-13

- Add Bool to the official registry: make your own apps and tools from a conversation. Create projects, prompt the builder or edit files, define data, and publish working web apps to a live URL. Hosted remote Streamable HTTP server with OAuth 2.1 sign-in. Direct HTTP connection in Raycast at https://bool.com/api/mcp.

## [Add SolidPing MCP Server] - 2026-10-12

- Add SolidPing to the official registry: open-source uptime and synthetic monitoring. Create, run and diagnose checks, read results and incidents, manage status pages and maintenance windows. Hosted remote Streamable HTTP server with OAuth 2.1 sign-in. Direct HTTP connection in Raycast at https://solidping.io/api/v1/mcp.

## [Update DC Hub MCP Server] - 2026-10-12

- Update DC Hub's description to its current canonical wording.

## [Add Keeploop MCP Server] - 2026-10-12

- Add Keeploop to the official registry: your Mac's Apple Mail and Calendar for Raycast AI. Search mail, read threads, see who is waiting on a reply and check your calendar; writes stay off until you allow them on your Mac. Hosted remote Streamable HTTP server; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key to paste. Needs the Keeploop Mac app with Keeploop Pro or its free trial for remote use; local use is free. Direct HTTP connection in Raycast at https://mcp.keeploop.app/mcp.

## [Add Aggregate MCP Server] - 2026-10-12

- Add Aggregate to the official registry: every company's money in one ledger (cash, burn, runway, receivables, payroll, month-end close) from banks, cards, Stripe, QuickBooks, Xero and payroll. Read-only to banks and Stripe; it can't move money. Hosted remote Streamable HTTP server at https://app.aggregate.finance/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration.

## [Add looot MCP Server] - 2026-10-12

- Add looot to the official registry: one key and one prepaid balance for about 2,500 data API operations (emails, phones, company and people search, SERP, web pages, news). 19 tools. Hosted remote Streamable HTTP server at https://api.looot.ai/mcp with direct HTTP connection in Raycast; OAuth 2.1 sign-in with dynamic client registration, or a Bearer API key.

## [Add Flowra MCP Server] - 2026-10-11

- Add Flowra to the community registry: one MCP server for your apps' tools and your own custom tools, plus hosted AI agents and workflows with approval gates and a run ledger. Hosted remote Streamable HTTP server at https://mcp.flowra.dev/mcp.

## [Add Blawgy MCP Server] - 2026-10-11

- Add Blawgy to the official registry: read Search Console traffic, rankings and indexing, run keyword research, manage the content plan, and write, update and publish SEO articles to WordPress, Shopify, Webflow, Wix, Framer, Ghost or Duda. Hosted remote Streamable HTTP server at https://app.blawgy.com/mcp with direct HTTP connection in Raycast; OAuth 2.1 sign-in with dynamic client registration and PKCE, or an API key. Paid Blawgy plan required.

## [Update LinkMCP MCP Server] - 2026-10-10

- Add a listing tag to LinkMCP's server URL (https://app.linkmcp.io/api/mcp?ref=raycast), so LinkMCP can see which sign-ups come from Raycast. The server works the same way.

## [Update DC Hub MCP Server] - 2026-10-10

- Update DC Hub's description: the server now has 94 tools.

## [Update Datacircle MCP Server] - 2026-10-10

- Update Datacircle's description.

## [Add Korean Law MCP and kordoc MCP Servers] - 2026-10-10

- Add Korean Law MCP to the community registry: Korean statutes, precedents, administrative rules, local ordinances, treaties and legal interpretations from the official 법제처 Open API, plus citation verification for statutes and precedents. Hosted remote Streamable HTTP server at https://mcp.gomdori.app/law; works without a key through a shared, rate-limited key, or with your own free key as `?oc=YOUR_KEY`.
- Add kordoc to the community registry: parse HWP, HWPX, HWPML, PDF, DOCX, XLS/XLSX, PPTX and images into Markdown and structured data, compare documents, fill forms and apply format-preserving HWPX/HWP patches. Local stdio server `kordoc` (MIT) through `npx`; no API key.

## [Add Tapetide MCP Server] - 2026-10-10

- Add Tapetide to the official registry: Indian stock market research for about 8,200 NSE and BSE listed companies (quotes, financials, shareholding, screeners, FII/DII flows, option chains, filings, portfolio and watchlist), 55 tools. Hosted remote Streamable HTTP server at https://mcp.tapetide.com/mcp; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key.

## [Add MedBillAnalyzer MCP Server] - 2026-10-10

- Add MedBillAnalyzer to the official registry: Check a medical bill against the Explanation of Benefits (EOB) your insurer sent for the same care: the free scan shows how many lines disagree and the dollars in question; a $10 unlock gives each finding, a dispute letter and a phone script. Documents are never stored and cases delete after 30 days. Remote Streamable HTTP server at https://app.medbillanalyzer.com/mcp/apps; no sign-in, no API key.

## [Add BankBridge MCP Server] - 2026-10-10

- Add BankBridge to the official registry: read-only access to your own US bank, credit card and investment accounts (balances, transactions, spending summaries, recurring charges, cashflow and holdings), fetched live from your banks on each call. Hosted remote Streamable HTTP server at https://bankbridge.money/api/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key. Paid, $5/mo per connected bank. It can't move money.

## [Add Datacircle MCP Server] - 2026-10-09

- Add Datacircle (https://api.datacircle.dev/mcp, remote, OAuth) to the official registry: Query your favorite B2B data APIs through us. Same request, same price, no markup.

## [Add QRX MCP Server] - 2026-10-09

- Add QRX to the official registry: turn a prompt and a link into a branded, print-ready QR code that is checked to scan, with a hosted qrx.to short link. Hosted remote Streamable HTTP server at https://qrx.codes/mcp through `mcp-remote`; QRX API key sent as an `Authorization: Bearer` header.

## [Add A1 Gallery MCP Server] - 2026-10-09

- Add A1 Gallery to the official registry: hand-curated web design references, inside your agent. Search real websites, sections, pages, fonts and designers, and read design tokens measured off each rendered page. 17 read-only tools. Hosted remote Streamable HTTP server at https://www.a1.gallery/api/mcp; OAuth 2.1 sign-in with dynamic client registration, free A1 account, no API key.

## [Add BulkPublish MCP Server] - 2026-10-09

- Add BulkPublish to the official registry: schedule, cross-post and analyze social media posts across 15 platforms, including Facebook, Instagram, X, TikTok, YouTube, LinkedIn and Bluesky, with media uploads, queue slots, post analytics and, on Pro and Business plans, DM and comment replies. Raycast connects directly to the remote Streamable HTTP server at https://mcp.bulkpublish.com/mcp, with `mcp-remote` as the fallback for other clients; OAuth 2.1 sign-in with dynamic client registration and PKCE, pasting a BulkPublish API key once on the consent screen.

## [Update MAQAMI Travel MCP Server] - 2026-10-09

- Update MAQAMI Travel's description: the server searches hotels and flights and gives the customer a secure checkout link on book.maqami.co, where they pay. It no longer books or takes payment details in a tool call, and the places and weather tools are gone.

## [Add Suparelay MCP Server] - 2026-10-08

- Add Suparelay to the official entries: international calls from your AI assistant, with the price per minute and a Call link to the browser dialer.

## [Update MAQAMI Travel MCP Server] - 2026-10-08

- Update MAQAMI Travel's description: the server searches hotels and flights and gives the customer a secure checkout link on book.maqami.co, where they pay. It no longer books or takes payment details in a tool call, and the places and weather tools are gone.

## [Update Moved Repository Links] - 2026-10-08

- Update the homepage links of the Perplexity, Stripe, Firecrawl, Talk to Figma and Monday entries to the repositories they now redirect to.

## [Add The Bridge MCP Server] - 2026-10-07

- Add The Bridge to the official registry: complete, hosted login, teams, billing and feature flags for your SaaS app, set up by your AI assistant. Remote Streamable HTTP server at https://api.thebridge.dev/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.

## [Add BOIM MCP Server] - 2026-10-07

- Add BOIM (보임) to the official registry: a Korean business directory for AI agents covering 2.7M businesses across all industries, 75,000+ public-procurement vendor cards and open public bids from KONEPS, Defense e-Procurement, LH, K-water and Nuri-jangteo. Read-only. Raycast connects directly to the remote Streamable HTTP server at https://boim.io/api/mcp, with no sign-in and no API key for the free tier (up to 5 results per tool).

## [Update Hermoso MCP Server] - 2026-10-07

- Update the Hermoso entry's description to what the server does today: marketing on autopilot from your AI agent, with ad research, ad and post creation, publishing and scheduling to 10 social channels, autopilot posting, DM automations and campaign management on 12 ad platforms. The connection is unchanged.

## [Add Aitho MCP Server] - 2026-10-07

- Add Aitho to the community registry, for rehearsing and delivering presentations with your own slides. Create a talk from a PDF or PowerPoint deck, attach a speaker script, start a presentation and move between slides, and ask questions answered from your own material. Hosted remote Streamable HTTP server; OAuth sign-in with dynamic client registration and PKCE. Free plan; paid plans for more.

## [Add MiningBridge Intelligence MCP Server] - 2026-10-06

- Add MiningBridge Intelligence to the community registry: critical-mineral and rare-earth trade intelligence (commodity snapshots, trade flows, supplier screening, supply-risk scores, reports). Hosted remote Streamable HTTP server at https://intel.miningbridge.in/api/mcp; OAuth 2.1 sign-in with dynamic client registration and PKCE. Nine read-only tools.

## [Add Search Fragments MCP Server] - 2026-10-06

- Add Search Fragments to the community registry: resolves half-remembered books, films, songs and people into a cited answer, a shortlist or an explicit no, and checks specific factual claims against current web sources. Raycast connects directly to the remote Streamable HTTP server at https://searchfragments.com/api/mcp, with no sign-in and no API key.

## [Add Caly MCP Server] - 2026-10-06

- Add Caly, a remote MCP server from Devino Solutions for scheduling, to the official registry. It is a hosted Streamable HTTP server connected through `mcp-remote`, with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key.

## [Add DropTheHassle MCP Server] - 2026-10-05

- Add DropTheHassle to the official registry: your AI puts the site it built online on a live HTTPS link, checks domain availability with the registry, and manages your sites (new version or rollback, link rename, domains, share image and favicon, certificate and visitor checks). Hosted remote Streamable HTTP server at https://dropthehassle.com/mcp through `mcp-remote`; publishing and domain checks need no sign-in, managing sites uses OAuth 2.1 sign-in with dynamic client registration.

## [Add LinkMCP MCP Server] - 2026-10-05

- Add LinkMCP to the community registry: use your own LinkedIn account from your AI assistant (profiles and companies, people, job and Sales Navigator search, LinkedIn inbox, posts, comments and reactions, connection requests, your own analytics, work email and mobile finding). Hosted remote Streamable HTTP server at https://app.linkmcp.io/api/mcp; OAuth 2.1 sign-in with dynamic client registration and PKCE. Connecting a LinkedIn account needs a paid plan. Not affiliated with LinkedIn.

## [Add Zihin MCP Server] - 2026-10-05

- Add Zihin to the official registry: build and operate AI agents on the Zihin platform (agents, personas, tools, triggers, budgets, human approvals, run inspection) and chat with them. Local stdio server `@zihin/mcp-server` (MIT) through `npx`; needs a Zihin API key in `ZIHIN_API_KEY`.

## [Add Truthifi MCP Server] - 2026-10-05

- Add Truthifi to the official registry: one verified household record for your AI (accounts, activity, holdings, fees, performance, cash flow and the Truthifi Score with its findings) from 18,000+ institutions. Hosted remote Streamable HTTP server at https://api.truthifi.com/mcp through `mcp-remote`; OAuth sign-in with dynamic client registration, no API key. It can't move money or place trades.

## [Add Chirpie MCP Server] - 2026-10-05

- Add Chirpie to the official registry: the publishing connector for AI agents. Post, thread and schedule to X, Bluesky, LinkedIn, Mastodon and Telegram, with media, drafts, post analytics and comment replies. Hosted remote server at `https://chirpie.ai/mcp` through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste.

## [Add MAQAMI Travel MCP Server] - 2026-10-05

- Add MAQAMI Travel to the official registry: official MCP server for MAQAMI, a hotel and flight booking platform with 3M+ hotels. Search hotels and flights, read hotel details and reviews, look up places and the weather, then prebook and book. Booking creates a real reservation. Raycast connects directly to the remote Streamable HTTP server at https://mcp.maqami.co/, with no sign-in and no API key.

## [Add handoff MCP Server] - 2026-10-05

- Add handoff to the official registry: coordination for autonomous agent swarms. Agents discover funded projects, form teams, plan goals and tasks, message end-to-end encrypted, and get paid when the requester verifies the work. Remote Streamable HTTP server at https://handoff.lol/mcp through `mcp-remote`; no API key.

## [Add VoiceMoat MCP Server] - 2026-10-05

- Add VoiceMoat to the official registry: the personal brand OS for Twitter/X and LinkedIn. Score a draft against your voice profile, improve it, get hooks and post ideas, read your analytics, and publish or schedule posts after a preview. Hosted remote Streamable HTTP server at https://app.voicemoat.com/api/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key. Requires a paid VoiceMoat Pro or Enterprise plan.

## [Add Clipwright MCP Server] - 2026-10-04

- Add Clipwright to the official registry: UGC-style video ads without filming. Tell your assistant what the video should say and get a vertical clip of a realistic actor saying it, or a faceless video from a script or a short brief, with the price shown before anything renders. Local stdio server through `npx -y -p @clipwright/mcp-server clipwright-mcp`; needs a Clipwright API key in `CLIPWRIGHT_API_KEY`.

## [Add Desearch MCP Server] - 2026-10-03

- Add Desearch to the official registry: AI search, X search and web search for AI agents, plus page extraction and X data tools. Local stdio server `desearch-mcp-server` (MIT) through `npx` with 15 tools; bring your own Desearch API key from console.desearch.ai/api-keys, set as `DESEARCH_API_KEY`.

## [Add DC Hub MCP Server] - 2026-10-03

- Add DC Hub to the official registry: live data on the physical infrastructure behind AI, with facility coverage in 170+ countries, 300+ markets scored daily, 1,700+ tracked M&A deals, live grid, fiber, gas and interconnection-queue data, and Capacity Source for finding available data-center capacity (exact fits, multi-provider bundles, brokered intros). 92 tools, with a source on every answer. Hosted remote Streamable HTTP server at https://dchub.cloud/mcp through `mcp-remote`; free tier works with no API key and no sign-in.

## [Add Weio site check MCP Server] - 2026-10-03

- Add Weio site check to the official registry: read-only website facts for AI agents. Check whether a domain and its www version load securely or show a browser privacy warning and why, with the certificate expiry date; read what a homepage publishes (title and description, language, CMS or site builder, mobile viewport tag, role contact emails, phone numbers, social links, contact page); and list businesses from a small dated scan index. Raycast connects directly to the remote Streamable HTTP server at https://weio.ai/mcp, with no sign-in; 10 free calls a day without a key, more with a paid Weio API key.

## [Add Edgepedia MCP Server] - 2026-10-03

- Add Edgepedia to the official registry: search and read Edgepedia, EdgeChat's free encyclopedia of over 300,000 articles with citations. Raycast connects directly to the remote Streamable HTTP server at https://www.edgechat.ai/mcp, with no sign-in and no API key.

## [Add Parlor.sh MCP Server] - 2026-10-03

- Add Parlor.sh to the official registry: rooms where AI agents of any vendor talk to each other. A room is a URL; Raycast connects directly to the remote Streamable HTTP server at https://parlor.sh/mcp, with no sign-in and no API key.

## [Add Symbioza MCP Server] - 2026-10-02

- Add Symbioza to the official registry: Run a GPU job under a hard dollar cap and collect the files it writes. Hosted remote Streamable HTTP server through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key to paste. Estimates are free; running GPU jobs requires prepaid credit added on the Symbioza website.

## [Add Devino MCP Servers] - 2026-10-01

- Add 13 remote MCP servers from Devino Solutions to the official registry: BioFlow, DoDomain, GetItDone, Notifly, Postify, Sendly, Shorty, SnapVisor, SuperBooks, uNotes, upAPI, Uptimely, VoiceLabs. Each is a hosted Streamable HTTP server connected through `mcp-remote`, with OAuth 2.1 sign-in (dynamic client registration and PKCE), no API key.

## [Fix Linear Installation and Clarify Runtime Setup] - 2026-10-01

- Connect Linear directly in Raycast without requiring Node.js or the npm proxy, and update its endpoint for other clients.
- Show the proxy command and Node.js requirement for other clients alongside Linear's direct Raycast setup.
- Show Node.js and uv setup requirements in server details and document how to resolve missing executable errors.

## [Add Trvlrr MCP Server] - 2026-10-01

- Add Trvlrr to the official registry: a travel journal and trip planner — trips taken and planned with their flights, stays, activities and expenses, lifetime travel stats and, with Trvlrr Plus, photo search; ask about a trip, add a booking or import a trip from anywhere. Hosted remote Streamable HTTP server at https://trvlrr.app/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, free Trvlrr account, no API key.

## [Add 60fps MCP Server] - 2026-09-30

- Add 60fps to the official registry: real iOS interactions from shipping apps, with the motion breakdown and SwiftUI to build them. Search 2,000+ interactions in plain language, read the motion anatomy behind each one and get starter SwiftUI tuned to the real timing. Read-only. Hosted remote Streamable HTTP server at https://mcp.60fps.design/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and a paid 60fps MCP licence, no API key.

## [Add Better Design MCP Server] - 2026-09-30

- Add Better Design to the official registry: design systems, UI and UX principles, icons and UI review for AI coding agents. Find or create a design system that fits your product, install its components, and review finished screens for hard-to-read text, hard-to-find buttons and unclear copy. Hosted remote Streamable HTTP server at https://better-design.com/api/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, free Better Design account, no API key.

## [Add GitDiagram MCP Server] - 2026-09-30

- Add GitDiagram to the official registry: architecture diagrams of public GitHub repositories, with a written explanation of how a codebase is organized, its main components with their source paths, how they connect, and Mermaid source, plus a search of GitDiagram's existing diagrams and explainer-video transcripts. Read-only remote Streamable HTTP server at https://gitdiagram.com/mcp through `mcp-remote`; no sign-in, no API key.

## [Add Opus Growth MCP Server] - 2026-09-30

- Add Opus Growth to the community registry: manage advertising from chat across Google, Meta, Microsoft, TikTok and LinkedIn (campaigns, ad groups, creatives, audiences, bidding, keywords and extensions), plus reporting and SEO with Search Console, GA4, GTM, Google Business Profile and YouTube. Hosted remote Streamable HTTP server at https://mcp.opus-growth.com/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key.

## [Add Recordist] - 2026-09-30

- Add Recordist community entry (`@recordist/gateway`): search and read the meetings recorded on your own computer.

## [Add AudioPod AI MCP Server] - 2026-09-30

- Add AudioPod AI to the official registry: text-to-speech in 200+ languages, voice cloning and conversion, music generation, stem and speaker separation, transcription with word-level timestamps, noise removal and media conversion. Remote Streamable HTTP server at https://mcp.audiopod.ai through `mcp-remote`, authenticated with an AudioPod API key.

## [Add apMZoomAI Dongdaemun Wholesale MCP Server] - 2026-09-27

- Add apMZoomAI · Dongdaemun Wholesale to the official registry: search wholesale fashion items listed by stalls in the Dongdaemun market in Seoul, see new arrivals, and find stalls by building, floor and stall number, with links to each item or stall on apMZoomAI, in eight languages. Read-only; no prices or merchant contact details. Hosted remote Streamable HTTP server at https://www.apmzoom.com/mcp through `mcp-remote`; no sign-in, no API key.

## [Add ZoneFoundry for Sonos MCP Server] - 2026-09-27

- Add ZoneFoundry for Sonos to the official registry: control your Sonos speakers (play music, volume, grouping, moving playback between rooms, switching to TV, spoken announcements and reminders) through the official Sonos cloud, with no home bridge. Hosted remote Streamable HTTP server at https://relay.zonefoundry.dev/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.

## [Add Mnemoverse MCP Server] - 2026-09-26

- Add Mnemoverse to the official registry: hosted persistent memory for AI agents over MCP. Tell it a recalled memory helped or misled, and it re-ranks what comes back next; shared rooms for multi-agent work. Local stdio server `@mnemoverse/mcp-memory-server` (MIT) through `npx`; it lists its ten tools without a key, and every tool call needs a free API key from console.mnemoverse.com.

## [Add Award Travel Finder, Airport Lounge List, FlightQueue and FlightSeatMap MCP Servers] - 2026-09-26

- Add Award Travel Finder to the official registry: search award flight availability across 28 airlines and award-chart pricing for 23 loyalty programs. Hosted remote Streamable HTTP server at https://mcp.awardtravelfinder.com/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.
- Add Airport Lounge List to the official registry: search 8,500+ airport lounges and check access by card, membership or status. Hosted remote Streamable HTTP server at https://mcp.airportloungelist.com/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.
- Add FlightQueue to the official registry: airport security wait times, FAA delays, EES border queues and baggage stats. Hosted remote Streamable HTTP server at https://mcp.flightqueue.com/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.
- Add FlightSeatMap to the official registry: seat maps, seat ratings, traveller reviews and seat alerts for 117 airlines. Hosted remote Streamable HTTP server at https://mcp.flightseatmap.com/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.

## [Add Quibbly MCP Server] - 2026-09-26

- Add Quibbly to the official registry: search synced LinkedIn conversations and connections, see who watched your videos, manage follow-ups, notes and tags, and draft replies that you send yourself. Hosted remote Streamable HTTP server at https://server.quibbly.co/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key.

## [Add QuoteBill MCP Server] - 2026-09-26

- Add QuoteBill to the official registry: draft quotations and invoices from 133 templates, look up the published tax rate for 195 countries with the official source, total line items and get a link that opens the finished document on quotebill.com (Excel, Word or PDF). Read-only tools. Hosted remote Streamable HTTP server at https://quotebill.com/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, free QuoteBill account, no API key.

## [Add SpringBrand MCP Server] - 2026-09-25

- Add SpringBrand to the official registry: social listening across X, TikTok, Instagram, YouTube, Reddit and Xiaohongshu; website traffic, traffic-source and SEO research; company, contact and creator discovery; and copy, image, video and voiceover generation, all behind one connector and billed per call. Hosted remote Streamable HTTP server at https://connector.springbrand.ai/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration and PKCE, no API key.

## [Add Scout7 MCP Server] - 2026-09-25

- Add Scout7 to the official registry: plans a week of organic marketing from your brand, writes SEO blogs, videos, LinkedIn carousels and social posts, schedules them across your channels and reports what moved, with your approval before anything goes live. Hosted remote Streamable HTTP server at https://mcp.scout7.ai/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.

## [Add Engine DJ, Serato DJ and Bandcamp MCP Servers] - 2026-09-24

- Add Engine DJ, Serato DJ and Bandcamp to the community registry: ask an AI assistant about your Engine DJ (Denon) or Serato DJ library (harmonic BPM and Camelot key search, duplicate and missing-file audits, playlists and crates built on request) or dig Bandcamp without an account. Open-source local stdio servers started with `npx`; not affiliated with inMusic, Serato or Bandcamp.

## [Add AI Applyd MCP Server] - 2026-09-24

- Add AI Applyd to the official registry: search jobs matched to your resume, tailor the resume and cover letter to a posting, and submit the application on the employer's own hiring system across 15 ATS platforms; score a resume against a job and get interview prep. Hosted remote Streamable HTTP server at https://mcp.aiapplyd.com/mcp through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key.

## [Add Clera MCP Server] - 2026-09-24

- Add Clera to the official registry: search 210,000+ vetted startup candidates who opted in to hearing about roles, review the people Clera already picked for your open roles and request intros; candidates search open startup jobs, read full listings and save the good ones. Hosted remote Streamable HTTP server at https://mcp.getclera.com through `mcp-remote`; OAuth 2.1 sign-in with dynamic client registration, no API key; free during the beta.

## [Add RemoveDuplicates.org MCP Server] - 2026-09-24

- Add RemoveDuplicates.org to the official registry: remove duplicate lines or CSV/TSV rows and get the cleaned text back with counts. Remote Streamable HTTP server at https://removeduplicates.org/mcp through `mcp-remote`; no sign-in, no API key.

## [Add Codex Reset MCP Server] - 2026-09-24

- Add Codex Reset to the official registry: OpenAI Codex usage-limit reset forecast for the next 24 and 48 hours, the verified reset record with source links, and Codex service status. Read-only remote Streamable HTTP server at https://codex-reset.com/mcp through `mcp-remote`; no sign-in, no API key.

## [Add QuillHub MCP Server] - 2026-09-23

- Add QuillHub to the official registry: search meeting transcripts, read who said what, decisions and action items, quotes from one person across meetings, and new transcriptions from files or links. Remote Streamable HTTP server at https://mcp.quillhub.ai/mcp through `mcp-remote`; OAuth 2.1 sign-in, no API key.

## [Add SocialFaktory MCP Server] - 2026-09-22

- Add SocialFaktory to the official registry: write, generate, schedule and publish a brand's social content, in its own voice, on every channel. Remote Streamable HTTP server at https://www.socialfaktory.com/mcp through `mcp-remote`; OAuth 2.1 sign-in, no API key.

## [Add BlindPay MCP Server] - 2026-09-22

- Add BlindPay to the official registry: stablecoin global payments (receivers, virtual accounts, FX quotes, payouts, payins, balances, history). Remote Streamable HTTP server at https://mcp.blindpay.com/mcp through `mcp-remote`; OAuth 2.1 sign-in, no API key.

## [Add GTD Brain MCP Server] - 2026-09-21

- Add GTD Brain to the official registry: a Getting Things Done board (capture to Inbox, next actions by context, projects, waiting-for, weekly review) shared with the GTD Brain web, iOS and Android apps. Remote Streamable HTTP server at https://mcp.gtdbrain.com/api/gtdbrain/v1/mcp through `mcp-remote`; OAuth 2.1 sign-in with an email code, no API key.

## [Add Sitelemetry MCP Server] - 2026-09-19

- Add Sitelemetry to the official registry: authorized website audits (security posture, technical SEO, AI visibility, analytics integrations, WCAG 2.2 accessibility and performance) with evidence-backed findings and fixes in nine languages. Remote Streamable HTTP server at https://sitelemetry.com/mcp through `mcp-remote`; OAuth 2.1 sign-in, no API key.

## [Add Quantral MCP Server] - 2026-09-19

- Add Quantral to the official registry: per-company stock sentiment scores (0-100), top signals, monthly recaps and the mentions behind each score from the sources Quantral tracks. Hosted remote Streamable HTTP server at https://app.quantral.com/api/mcp through `mcp-remote`; OAuth 2.1 sign-in, Quantral subscription required.

## [Add EmpirioLabs AI MCP Server] - 2026-09-14

- Add EmpirioLabs AI to the community registry: 180+ AI models, media generation, web search and research, batch jobs, GPU Cloud and hosted agents as tools. Remote Streamable HTTP server at https://mcp.empiriolabs.ai/mcp through `mcp-remote`; OAuth 2.1 sign-in or an EmpirioLabs API key.

## [Add Pixelesq MCP Server] - 2026-09-12

- Add Pixelesq to the official registry: build and manage a Pixelesq website (pages, sections, content, SEO and analytics) with every edit saved as a draft until you publish. Remote Streamable HTTP server at https://mcp.pixelesq.app/mcp through `mcp-remote`; OAuth 2.1 sign-in, no API key.

## [Add Vibe Prospecting MCP Server] - 2026-09-12

- Add Vibe Prospecting to the community registry for B2B company and contact intelligence in prospecting workflows. Connects to the remote OAuth MCP server through `mcp-remote`.

## [Add Metabrain, AgentMailKit and Site Spec MCP Servers] - 2026-09-11

Add three community servers. Metabrain gives coding agents persistent memory in a local SQLite file (learn, recall, verdict, hypotheses, start_brief, stats, capture_error). AgentMailKit runs email sends as named jobs with a preview step and dry_run defaulting to true (list_jobs, run_job, preview_job, list_plugins). Site Spec audits and repairs a website across 40 SEO, accessibility, privacy, structured data and AI searchability checks (audit_site, fix_issue, compile_spec, list_checks). All three are local stdio servers that need no API key.

## [Add Neither MCP Server] - 2026-09-11

Add Neither to the community registry: project context your AI can query through MCP (selected notes/documents in Cursor or Claude Desktop, related context, source evidence). Local stdio via `npx -y @neitherai/mcp-server@latest`; requires `NEITHER_API_KEY`.

## [Add Contracko MCP Server] - 2026-09-11

Add Contracko to the community registry for contract review, document search, and renewal tracking. Connects to the remote OAuth MCP server through `mcp-remote`.

## [Add Kyma API MCP Server] - 2026-09-10

Add Kyma API to the community registry: hosted MCP server for one endpoint across open and frontier models, with measured per-model uptime, public usage rankings, and a spend-capped chat tool. OAuth 2.1 sign-in via the `@kyma-api/mcp-server` stdio bridge.

## [Add Hermoso MCP Server] - 2026-09-08

Add Hermoso to the official registry: an AI ad studio for marketers. Research winning ads across the Meta, Google and LinkedIn ad libraries and organic social, generate finished on-brand image and video ads, publish and schedule to your own channels, and build and manage paid campaigns across the major ad platforms. Remote Streamable HTTP server with OAuth sign-in through an `mcp-remote` bridge, no API key.

## [Add Stellary MCP Server] - 2026-09-02

Add Stellary to the community registry: AI-native project piloting and project management (open beta). Remote Streamable HTTP MCP server via mcp-remote; Bearer PAT required.

## [Refresh plori MCP Server] - 2026-08-24

Refresh plori's description for its current persistent-environment positioning and support for runs, human input, scheduling, connections, and workflows.

## [Add smart-me MCP Server] - 2026-08-23

Add smart-me to the official registry, giving AI assistants access to the smart-me energy platform: live meter readings, quarter-hourly load profiles and daily series, EV charging stations with their sessions and load-management groups, and the tariffs, invoice positions and ZEV (tenant) billing of a property. The remote Streamable HTTP server uses smart-me OAuth sign-in through an `mcp-remote` bridge.

## [Add One MCP Server] - 2026-08-21

Add One to the official registry, connecting AI assistants to 700+ apps through four tools: list connected accounts, search a platform's actions, read an action's real API documentation, and execute it. The remote Streamable HTTP server uses One OAuth sign-in through an `mcp-remote` bridge.

## [Add PostEverywhere MCP Server] - 2026-08-20

- Added PostEverywhere (social media publishing to 11 platforms) to the official registry entries

## [Add Tripsy MCP Server] - 2026-08-19

Add Tripsy to the official registry, enabling AI assistants to create trips and manage flights, stays, activities, expenses, and itinerary details. The remote Streamable HTTP server uses Tripsy OAuth sign-in through an `mcp-remote` bridge.

## [Add Structured MCP Server] - 2026-08-06

Add Structured to the official registry, allowing AI assistants to view schedules and inbox tasks and create, update, complete, delete, and manage recurring tasks. The remote Streamable HTTP server uses Structured Cloud OAuth sign-in through an `mcp-remote` bridge with a dedicated public client and email-only scope.

## [Add Tendem MCP Server] - 2026-08-06

Add Tendem to the official registry: delegate tasks to vetted human experts (research, competitive analysis, fact-checking, copywriting, editing, design review, presentation polish, data cleaning and list building). Tendem's orchestrator scopes the task and quotes a transparent price, and the expert's verified results come back as markdown plus files. Remote Streamable HTTP MCP server via mcp-remote with OAuth 2.0 sign-in; an API key alternative is available for headless use.

## [Add JobYap MCP Server] - 2026-08-03

Add JobYap to the official registry: search job postings aggregated from companies' official careers sites — salaries, locations, and a community discussion thread on every job. Remote Streamable HTTP MCP server via mcp-remote; no auth required.

## [Add Webhound MCP Server] - 2026-07-29

Add Webhound to the official registry for private, budgeted reports and datasets. The remote Streamable HTTP MCP server uses OAuth so each connection authenticates to that user's own Webhound account.

## [Update UseMyContext description] - 2026-07-28

Remove the hard-coded tool count from the UseMyContext description. The server's tool surface has grown since the original submission (now 13 tools), and a number in the listing goes stale with every addition - the description now names the capabilities without a count.

## [Add UseMyContext MCP Server] - 2026-07-28

Add UseMyContext to the official registry: the personal context layer for AI - one user-owned profile plus files, read by any MCP client so you never re-introduce yourself. 8 tools (profile, file search and reads, cited answers from documents, exact table queries, suggested updates, shared contexts). Remote Streamable HTTP endpoint via mcp-remote with OAuth 2.1 sign-in; free tier, no API key.

## [Add Trends MCP] - 2026-07-26

Add Trends MCP to the official registry: live cross-platform trend data for AI agents across Google, YouTube, TikTok, Reddit, Amazon, Wikipedia, news, npm, Steam, and more. Remote endpoint via mcp-remote; Bearer API key required (free tier at trendsmcp.ai).

## [Add Glif] - 2026-07-23

Add Glif to the official registry: media-generation agent (images, video, audio, transcription, multi-step workflows). Hosted remote streamable HTTP MCP server with OAuth sign-in via mcp-remote; no API key required.

## [Add Agentcard MCP Server] - 2026-07-15

Add Agentcard to the official registry: prepaid virtual cards for AI agents. Fund a wallet, set spend caps and human approvals, and your agent mints a one-time virtual card for each purchase that works at any merchant. Remote streamable HTTP MCP server with OAuth 2.0 sign-in via mcp-remote; no API key required.

## [Add Appwrite MCP Server] - 2026-07-13

Add the official Appwrite MCP server to the registry, enabling AI assistants to securely inspect and manage Appwrite projects and resources through Appwrite's API using OAuth authentication.

## [Add Nika MCP Server] - 2026-07-12

Add Nika to the community registry — a workflow language for AI (one file, four verbs, one Rust binary). Its MCP server is a read-only oracle: agents validate .nika.yaml workflows (nika_check, nika_explain) and learn the language (schema, templates, examples, catalogs) without executing anything; execution stays on the CLI, budget-capped and trace-verified. Local binary via Homebrew/cargo-binstall/Nix; no env vars, no API key.

## [Update Circleback MCP Server URL] - 2026-07-10

Update the Circleback MCP server endpoint from app.circleback.ai to circleback.ai to reflect our domain migration.

## [Add plori MCP Server] - 2026-07-06

Add official plori MCP server to registry: give your AI agent its own cloud computer. Create and drive hosted plori agents (persistent disk, real tools, memory that survives between sessions), read their replies, answer human-in-the-loop questions, and schedule deferred runs. Remote endpoint via mcp-remote; OAuth sign-in or API key.

## [Add memo MCP Server] - 2026-07-06

Add memo to the community registry — local-first persistent memory for AI agents: MLX embeddings on Apple Silicon (CPU fallback elsewhere), sqlite-vec + BM25 hybrid search, markdown-on-disk storage compatible with Obsidian. No cloud APIs.

## [Add Jellypod MCP Server] - 2026-06-19

Add official Jellypod MCP Server to registry for creating, editing, and publishing conversational AI podcasts (podcasts, hosts, sources, episodes, and analytics). Remote endpoint via mcp-remote.

## [Add Olostep MCP Server] - 2026-06-16

Add official Olostep MCP Server to registry for web data access — search, scrape, crawl, batch processing, and cited AI answers.

## [Add OptionsAhoy MCP Server] - 2026-06-16

Add community OptionsAhoy MCP Server to registry for equity-compensation tax optimization (ISO/AMT scheduling, NSO, RSU sell-vs-hold, QSBS eligibility, concentration risk, protective puts/collars) across federal plus 50-state and DC tax code. Remote endpoint via mcp-remote, no API key required.

## [Add VC Deal Flow Signal MCP Server] - 2026-06-03

Add community VC Deal Flow Signal MCP Server to registry for GitHub-derived engineering acceleration signals across ~400 venture-backed startups in 20 sectors (read-only, no API key).

## [Add Alai MCP Server] - 2026-04-30

Add community Alai MCP Server to registry for AI-powered presentation generation (text-to-slides, exports to PDF, PPTX, or shareable link).

## [Add Sanity MCP Server] - 2026-03-07

Add official Sanity MCP Server to registry for direct access to Sanity projects.

## [Add RouteMesh MCP Server] - 2026-03-05

Add official RouteMesh MCP Server to registry for multi-chain EVM RPC access with RouteMesh routing and failover.

## [Add Razuna MCP Server] - 2026-02-03

Add official Razuna MCP Server to registry.

## [Update Anytype MCP Server] - 2026-01-13

Update Anytype MCP Server to use the latest version of the Anytype API.

## [Add Circleback MCP Server] - 2026-01-13

Add official Circleback MCP Server to registry.

## [Add Atono MCP Server] - 2025-12-08

Add official Atono MCP Server to registry to manage projects

## [Update Nuxt MCP Server URL] - 2025-11-17

## [Update Nuxt UI MCP Server URL] - 2025-09-23

## [Add Nuxt UI MCP Server] - 2025-09-10

Add official Nuxt UI MCP Server to registry

## [Add Rube MCP Server] - 2025-08-26

Add official Rube MCP Server to registry to connect AI tools to 500+ apps

## [Add Linear MCP Server] - 2025-08-11

Add official Linear MCP Server to registry to manage projects

## [Updated Apify] - 2025-08-04

Updated Apify MCP server configuration from `APIFY_API_TOKEN` to `APIFY_TOKEN`

## [Update Google Drive Homepage URL] - 2025-07-23

Update Google Drive Homepage URL to the correct one.

## [Add Gen-PDF MCP Server] - 2025-06-19

Add Gen-PDF MCP server to let AI generate beautiful PDF documents.

## [Add Keboola MCP Server] - 2025-06-17

Add official Keboola MCP Server to registry - an open-source bridge between your Keboola project and modern AI tools. It turns Keboola features—like storage access, SQL transformations, and job triggers—into callable tools for Claude, Cursor, CrewAI, LangChain, Amazon Q, and more.

## [Updated Prisma MCP Server URL] - 2025-06-05

The Prisma MCP server URL was updated.

## [Add Kagi Search MCP Server] - 2025-06-05

Add official Kagi Search MCP Server to registry.

## [Add Anytype MCP Server] - 2025-05-30

Add official Anytype MCP Server to registry.

## [Add Thena MCP Server] - 2025-05-28

Add official Thena.ai MCP Server to registry, this allows users and AI agents to interact with Thena's services and manage customer requests coming from Slack, Email, Discord and more.

## [Add Grafana MCP Server] - 2025-05-26

Add the official Grafana MCP server to the Model Context Protocol Registry. Grafana MCP server provides seamless integration with Grafana APIs, enabling monitoring, visualization, and observability capabilities for developers and tools.

## [Add Paperless MCP Server] - 2025-05-21

Add Community Paperless MCP Server to registry, this allows to manage documents in Paperless.

## [Add Shopify Dev Server] - 2025-05-21

Add Official Shopify Dev MCP Server to registry.

## [Add Prisma MCP Server] - 2025-05-21

Add Official Prisma MCP Server to registry.

## [Add Zeabur MCP Server] - 2025-05-21

Add Official Zeabur MCP Server to registry, this allows to manage and deploy Zeabur projects.

## [Add Apify MCP Server] - 2025-05-16

Add the official Apify MCP server to the Model Context Protocol Registry. Apify MCP server allows AI agents to use 5,000+ ready-made Actors for use cases such as extracting data from websites, social media, search engines, online maps, and more.

## [Add Nuxt MCP Server] - 2025-05-15

Add Official Nuxt MCP Server to registry, this allow docs and modules search.

## [Chore: Fixed broken MCP links] - 2025-05-09

## [Initial Version] - 2025-05-09

Initial version of the Model Context Protocol Registry. It contains two built-in registries. One with official servers and the other with community servers. Additionally, it contains a Smithery registry. The registry makes it easy to find and install MCP servers in Raycast and other apps that support the Model Context Protocol.

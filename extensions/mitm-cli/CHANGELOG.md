# MITM Proxy Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Set up MITM Proxy installs mitmproxy and `jq` with Homebrew and reports which dependency is missing
- Recent Flows says when nothing has been captured or the proxy is not running
- Starting the proxy no longer opens the mitmweb UI in the browser
- Toggle a local mitmproxy intercept on and off
- Show process, network service, system proxy, root CA and UI state
- Browse recent captured HTTP/HTTPS flows
- Install Root CA opens the generated mitmproxy certificate so Keychain Access can trust it

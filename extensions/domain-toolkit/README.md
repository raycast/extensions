# Domain Toolkit

Look up everything about a domain in one place: DNS, mail authentication, website, certificate, hosting, whois and
DNS propagation. No account or API key needed.

## Commands

- **Check Domain** shows hosting, DNS, mail, web and whois results. Enter a domain, URL or email address. DNS records
  come from 1.1.1.1 or from the authoritative nameservers, selectable in the dropdown.
- **Check DNS Propagation** compares an A, AAAA, CNAME, MX, NS or TXT record across public resolvers with the
  authoritative answer.

Without an argument, both commands prefill the search bar with a domain found on your clipboard. Nothing is sent until
you press Enter.

## Preferences

**Extra DKIM Selectors**: DNS offers no way to list DKIM selectors, so only common ones are tried. Add your own here,
separated by commas.

## Where Your Queries Go

The domain you check is sent to:

- Cloudflare's resolver (1.1.1.1) and the domain's authoritative nameservers
- The public resolvers listed by **Check DNS Propagation** (including operators in China and Russia)
- Whois servers of the registry and registrar
- [Team Cymru](https://www.team-cymru.com/ip-asn-mapping), which receives the IP addresses of the web and mail servers
  to name their network
- The website itself, through HTTP requests, a TLS connection and ping

Nothing is stored or sent anywhere else.

## Limitations

- HTTP checks only contact public addresses. Redirects to private or local addresses are not followed.
- Behind a CDN or proxy the real web host is not visible, and a mail filter hides where the mailboxes are.
- Some registries publish little whois data. `.de` has no registrar or expiry date.
- Most public resolvers are anycast, so the region describes the operator rather than the answering server.
- A network that redirects DNS traffic (port 53) makes propagation results meaningless.

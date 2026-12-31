# EU AI Ledger — European AI Act Compliance Observatory (euailedger.com)

Static SEO pre-renderer and automated Cloudflare Pages deployment pipeline for **https://euailedger.com**.

## Autonomous Daily Rebuild

- **Build command:** `node build.mjs` (Node.js 22+, zero npm dependencies)
- **Output directory:** `dist/` (pre-rendered homepage, individual `/v/<vendor>/<doc>/` SEO pages with Schema.org `Dataset` JSON-LD, `sitemap.xml`, `llms.txt`, `llms-full.txt`, `openapi.json`, and `feed.xml`)
- **Schedule:** Rebuilt automatically every morning at `06:30 UTC` via GitHub Actions (plus on-demand `workflow_dispatch` after the `06:25 UTC` self-healing verification) and deployed to Cloudflare Pages project `euailedger-site`.
- **Offline Verifier & Daily Merkle Log:** https://github.com/cadan19/avl-verify

## Digest-Only Boundary

Only factual SHA-256 digests, HTTP metadata, and RFC 3161 timestamps are rendered. No copyrighted vendor policy text is stored or redistributed.
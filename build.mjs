#!/usr/bin/env node
/**
 * AI Vendor Ledger Suite — Zero-Dependency Node 22 Static SEO & AI-Discovery Builder
 * Builds a single edition cleanly into ./dist from live public API feeds:
 *   SITE_EDITION=hub | avl | eual node build.mjs
 * Zero n8n URLs, zero copyrighted vendor text, zero private secrets.
 */
import fs from 'node:fs';
import path from 'node:path';

const EDITION = (process.env.SITE_EDITION || 'eual').toLowerCase();
const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const DIST_DIR = path.join(ROOT, 'dist');

const DOC_LABELS = {
  tos: 'Terms of Service',
  privacy_policy: 'Privacy Policy',
  dpa: 'Data Processing Addendum (DPA)',
  api_terms: 'API Terms',
  subprocessors: 'Subprocessors',
  acceptable_use: 'Acceptable Use Policy',
  security_policy: 'Security Policy',
  ai_act_notice: 'EU AI Act Notice',
  model_card: 'Model Card',
  training_summary: 'Training Data Summary',
  transparency_report: 'Transparency / Register',
  regulatory_guidance: 'EU Regulatory Guidance',
  other: 'Legal Document',
};

const escHtml = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const escXml = (v) => escHtml(v).replace(/'/g, '&apos;');
const slugify = (s) =>
  String(s || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

function fmtUtc(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? String(iso).slice(0, 16)
    : d.toISOString().replace('T', ' ').slice(0, 16) + 'Z';
}

function fmtBytes(n) {
  if (n === null || n === undefined || n === '') return '—';
  const v = Number(n);
  if (Number.isNaN(v)) return '—';
  return v < 1024 ? `${Math.round(v)} B` : `${(v / 1024).toFixed(1)} KB`;
}

function writeUtf8(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function assignSlugs(rows) {
  const used = new Set();
  return rows.map((r) => {
    const vSlug = slugify(r.vendor);
    const parts = String(r.canonical_key || '').split(':');
    let dSlug = parts.length >= 2 ? slugify(parts[parts.length - 1]) : slugify(r.doc_class);
    let rel = `v/${vSlug}/${dSlug}`;
    if (used.has(rel)) {
      dSlug = slugify(r.canonical_key);
      rel = `v/${vSlug}/${dSlug}`;
    }
    used.add(rel);
    return { ...r, vendor_slug: vSlug, doc_slug: dSlug, detail_path: `/${rel}/` };
  });
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'AIVendorLedger-StaticBuilder/2.0 (+https://aivendorledger.org)',
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

function buildOpenApi(origin, title, siteCode, sampleKey) {
  return JSON.stringify(
    {
      openapi: '3.1.0',
      info: {
        title: `${title} Public Verification API`,
        version: '1.0.0',
        description:
          'Digest-only cryptographic observatory API providing SHA-256 policy digests, append-only hash-chain continuity, RFC 3161 TSA metadata, and structural shift indicators. Zero copyrighted vendor text is redistributed.',
        license: { name: 'Digest-Only Factual Metadata' },
      },
      servers: [{ url: origin, description: 'Cloudflare Edge Cached API' }],
      paths: {
        '/api/v1/latest.json': {
          get: {
            summary: `List latest attested policy observations (${siteCode})`,
            responses: { '200': { description: 'JSON feed of latest observations' } },
          },
        },
        '/api/v1/evidence.json': {
          get: {
            summary: 'Fetch verifiable JSON Evidence Pack for a canonical key',
            parameters: [
              {
                name: 'key',
                in: 'query',
                required: true,
                schema: { type: 'string', example: sampleKey },
              },
            ],
            responses: { '200': { description: 'Digest-only compliance Evidence Pack JSON' } },
          },
        },
        '/api/v1/badge.svg': {
          get: {
            summary: 'Embeddable live cryptographic verification SVG badge',
            parameters: [
              {
                name: 'key',
                in: 'query',
                required: true,
                schema: { type: 'string', example: sampleKey },
              },
            ],
            responses: { '200': { description: 'image/svg+xml badge' } },
          },
        },
      },
    },
    null,
    2
  );
}

function buildFeedXml(origin, title, rows, generatedUtc) {
  const sorted = [...rows]
    .sort((a, b) => String(b.observed_utc || '').localeCompare(String(a.observed_utc || '')))
    .slice(0, 50);
  const items = sorted
    .map((r) => {
      const link = `${origin}${r.detail_path}`;
      const h = r.norm_sha256 || r.sha256 || 'n/a';
      const pubDate = r.observed_utc ? new Date(r.observed_utc).toUTCString() : new Date(generatedUtc).toUTCString();
      return `    <item>
      <title>${escXml(`${r.vendor} — ${r.scope} [${r.fetch_outcome}]`)}</title>
      <link>${escXml(link)}</link>
      <guid isPermaLink="false">${escXml(r.snapshot_ref || link)}</guid>
      <pubDate>${escXml(pubDate)}</pubDate>
      <description>${escXml(`Key: ${r.canonical_key} | HTTP ${r.http_status} | norm_sha256: ${h} | RFC 3161: ${r.tsa_verified ? 'verified' : 'pending'}`)}</description>
    </item>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escXml(title)} — Verified Policy Digest Feed</title>
    <link>${escXml(origin)}/</link>
    <atom:link href="${escXml(origin)}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Daily digest-only SHA-256 attestations of AI vendor legal policies and EU AI Act disclosures.</description>
    <lastBuildDate>${escXml(new Date(generatedUtc).toUTCString())}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

function renderVendorPage(cfg, r, generatedUtc) {
  const pageUrl = `${cfg.origin}${r.detail_path}`;
  const evUrl = `${cfg.origin}/api/v1/evidence.json?key=${encodeURIComponent(r.canonical_key)}`;
  const badgeUrl = `${cfg.origin}/api/v1/badge.svg?key=${encodeURIComponent(r.canonical_key)}`;
  const normHash = r.norm_sha256 || r.sha256 || 'null';
  const rawHash = r.raw_sha256 || 'null';
  const rowHash = r.row_hash || 'null';
  const prevHash = r.prev_hash || 'null';
  const docLabel = DOC_LABELS[r.doc_class] || 'Legal Document';
  const arts = Array.isArray(r.eu_ai_act_articles) ? r.eu_ai_act_articles.filter(Boolean) : [];
  const tags = Array.isArray(r.clause_tags) ? r.clause_tags.filter(Boolean) : [];
  const domains = Array.isArray(r.outbound_domains) ? r.outbound_domains.filter(Boolean) : [];
  const isVerified = r.fetch_outcome === 'verified';
  const statusBadge = isVerified
    ? `<span class="pill ok">Verified HTTP ${escHtml(r.http_status)}</span>`
    : `<span class="pill warn">${escHtml(r.fetch_outcome)} (HTTP ${escHtml(r.http_status)})</span>`;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    license: "https://creativecommons.org/licenses/by/4.0/",
    name: `${r.vendor} — ${r.scope} Cryptographic Policy Ledger`,
    description: `Independent digest-only SHA-256 and RFC 3161 timestamp attestation record for ${r.vendor} (${r.scope}). No copyrighted policy text is reproduced.`,
    url: pageUrl,
    identifier: r.canonical_key,
    dateModified: r.observed_utc || generatedUtc,
    creator: { '@type': 'Organization', name: cfg.brand, url: cfg.origin },
    distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: evUrl }],
    keywords: [r.vendor, docLabel, 'SHA-256', 'RFC 3161', 'AI Vendor TPRM', ...arts, ...tags],
  });

  const euBlock =
    arts.length > 0
      ? `<section class="card"><h2>EU AI Act Regulatory Mapping</h2><div class="chips">${arts.map((a) => `<span class="chip eu">${escHtml(a)}</span>`).join('')}</div></section>`
      : '';

  const domainsHtml =
    domains.length > 0
      ? `<div class="chips">${domains.slice(0, 40).map((d) => `<span class="chip">${escHtml(d)}</span>`).join('')}</div>`
      : '<p class="muted">No third-party outbound domains extracted in the latest normalized snapshot.</p>';

  const mdSnippet = `[![${r.vendor} Policy Attestation](${badgeUrl})](${pageUrl})`;
  const curlSnippet = `curl -sS "${evUrl}" | jq .integrity_summary`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>${escHtml(r.vendor)} — ${escHtml(r.scope)} | ${escHtml(cfg.brand)}</title>
  <meta name="description" content="Independent digest-only SHA-256 and RFC 3161 cryptographic verification for ${escHtml(r.vendor)} ${escHtml(r.scope)} (${escHtml(r.canonical_key)})."/>
  <link rel="canonical" href="${escHtml(pageUrl)}"/>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg"/>
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    :root{--bg:#0b1020;--panel:#111932;--border:#243054;--text:#e6ecf8;--muted:#9fb0d0;--accent:${cfg.accent};--ok:#10b981;--warn:#f59e0b}
    *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.55}
    .wrap{max-width:980px;margin:0 auto;padding:24px 18px 56px}
    a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
    nav{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:22px;font-size:14px;color:var(--muted)}
    h1{font-size:28px;margin:8px 0 6px}h2{font-size:16px;margin:0 0 12px;color:#fff;letter-spacing:.01em}
    .card{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:18px;margin-top:16px}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:14px}
    .kv{background:#0d1428;border:1px solid var(--border);border-radius:9px;padding:12px}
    .k{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}.v{font-size:14px;font-weight:600;margin-top:4px;word-break:break-word}
    .mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;word-break:break-all;background:#090e1d;padding:8px 10px;border-radius:8px;border:1px solid #1c2745}
    .pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600}
    .pill.ok{background:rgba(16,185,129,.15);color:#6ee7b7;border:1px solid rgba(16,185,129,.4)}
    .pill.warn{background:rgba(245,158,11,.15);color:#fcd34d;border:1px solid rgba(245,158,11,.4)}
    .chips{display:flex;flex-wrap:wrap;gap:7px}.chip{font-size:12px;padding:3px 9px;border-radius:999px;background:#182344;border:1px solid var(--border);color:#d7e3fc}
    .chip.eu{background:rgba(59,130,246,.2);border-color:rgba(96,165,250,.5);color:#bfdbfe}
    .actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
    .btn{display:inline-block;padding:8px 14px;border-radius:8px;font-size:13px;font-weight:600;border:1px solid var(--border);background:#172242;color:#fff}
    .btn.primary{background:var(--accent);border-color:var(--accent);color:#06101f}
    .muted{color:var(--muted);font-size:13.5px}footer{margin-top:34px;font-size:12.5px;color:var(--muted);border-top:1px solid var(--border);padding-top:16px}
  </style>
</head>
<body>
  <div class="wrap">
    <nav>
      <div><a href="/">← ${escHtml(cfg.brand)}</a> · <a href="https://aivendorledger.org/" target="_blank" rel="noopener noreferrer">Global Hub ↗</a></div>
      <div><code>${escHtml(r.canonical_key)}</code></div>
    </nav>

    <div>${statusBadge} <span class="chip">${escHtml(docLabel)}</span> ${r.tsa_verified ? '<span class="pill ok">RFC 3161 Stamped</span>' : ''} ${r.has_vault_copy ? '<span class="pill ok">Private Vault Archived</span>' : ''}</div>
    <h1>${escHtml(r.vendor)} — ${escHtml(r.scope)}</h1>
    <p class="muted">Monitored Source URL: <a href="${escHtml(r.source_url)}" target="_blank" rel="noopener noreferrer">${escHtml(r.source_url)}</a></p>

    <div class="actions">
      <a class="btn primary" href="${escHtml(evUrl)}">Download Evidence Pack JSON</a>
      <a class="btn" href="${escHtml(badgeUrl)}">Live Verification Badge SVG</a>
      <a class="btn" href="https://github.com/cadan19/avl-verify" target="_blank" rel="noopener noreferrer">Offline CLI Verifier ↗</a>
    </div>

    <div class="grid">
      <div class="kv"><div class="k">Latest Observation (UTC)</div><div class="v">${escHtml(fmtUtc(r.observed_utc))}</div></div>
      <div class="kv"><div class="k">Snapshot Reference</div><div class="v">${escHtml(r.snapshot_ref || '—')}</div></div>
      <div class="kv"><div class="k">Normalized Size</div><div class="v">${escHtml(fmtBytes(r.content_length_bytes))}</div></div>
      <div class="kv"><div class="k">RFC 3161 Authority</div><div class="v">${escHtml(r.tsa_provider || 'Pending')} ${r.tsa_serial_hex ? `(0x${escHtml(r.tsa_serial_hex)})` : ''}</div></div>
    </div>

    <section class="card">
      <h2>Cryptographic Digest &amp; Hash-Chain Proof</h2>
      <p class="k">Normalized Content SHA-256 (norm_sha256 · canon_version ${escHtml(r.canon_version || 2)})</p>
      <div class="mono">${escHtml(normHash)}</div>
      <p class="k" style="margin-top:12px">Raw HTTP 200 Bytes SHA-256 (raw_sha256 · Private Vault)</p>
      <div class="mono">${escHtml(rawHash)}</div>
      <p class="k" style="margin-top:12px">Append-Only Ledger Chain Link (prev_hash → row_hash)</p>
      <div class="mono">prev_hash: ${escHtml(prevHash)}<br/>row_hash : ${escHtml(rowHash)}</div>
    </section>

    ${euBlock}

    <section class="card">
      <h2>Structural Intelligence (Digest-Only)</h2>
      <p class="k">Detected Clause Tags</p>
      <div class="chips" style="margin-bottom:12px">${tags.length ? tags.map((t) => `<span class="chip">${escHtml(t)}</span>`).join('') : '<span class="muted">Baseline — no shift flags</span>'}</div>
      <p class="k">Extracted Outbound Domains (${domains.length})</p>
      ${domainsHtml}
    </section>

    <section class="card">
      <h2>Audit Badge &amp; Offline Verification</h2>
      <p><img src="${escHtml(badgeUrl)}" alt="${escHtml(r.vendor)} verification badge" height="22"/></p>
      <p class="k">Markdown Embed</p>
      <div class="mono">${escHtml(mdSnippet)}</div>
      <p class="k" style="margin-top:10px">Verify Evidence Pack via CLI</p>
      <div class="mono">${escHtml(curlSnippet)}</div>
    </section>

    <footer>
      <strong>Digest-Only Boundary:</strong> This page publishes factual SHA-256 digests, HTTP telemetry, structural headings/domain metadata, and RFC 3161 timestamps only. No copyrighted vendor policy text is reproduced. Contact: <a href="mailto:ops@aivendorledger.org">ops@aivendorledger.org</a>. © 2026 ${escHtml(cfg.brand)}.
    </footer>
  </div>
</body>
</html>
`;
}

async function buildEdition(cfg) {
  const data = await fetchJson(cfg.feedUrl);
  const generatedUtc = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const todayIso = generatedUtc.slice(0, 10);
  const rows = assignSlugs(Array.isArray(data.rows) ? data.rows : []);

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  let html = fs.readFileSync(path.join(SRC_DIR, 'index.html'), 'utf8');
  const verifiedCount = rows.filter((r) => r.fetch_outcome === 'verified').length;
  const vaultCount = rows.filter((r) => r.has_vault_copy).length;
  const tsaCount = rows.filter((r) => r.tsa_verified).length;
  const anomalyCount = rows.filter((r) => r.has_anomaly).length;

  html = html
    .replace('<code id="metaGenerated">Loading…</code>', `<code id="metaGenerated">${fmtUtc(generatedUtc)}</code>`)
    .replace('<div class="kpi-val" id="kpiTotal">—</div>', `<div class="kpi-val" id="kpiTotal">${rows.length}</div>`)
    .replace('<div class="kpi-val" id="kpiVerified">—</div>', `<div class="kpi-val" id="kpiVerified">${verifiedCount}</div>`)
    .replace('<div class="kpi-val" id="kpiVault">—</div>', `<div class="kpi-val" id="kpiVault">${vaultCount}</div>`)
    .replace('<div class="kpi-val" id="kpiTsa">—</div>', `<div class="kpi-val" id="kpiTsa">${tsaCount}</div>`)
    .replace('<div class="kpi-val" id="kpiAnomalies">—</div>', `<div class="kpi-val" id="kpiAnomalies">${anomalyCount}</div>`)
    .replace(/©\s*2027/g, '© 2026');

  const rowsHtml = rows
    .map((r) => {
      const evUrl = `${cfg.origin}/api/v1/evidence.json?key=${encodeURIComponent(r.canonical_key)}`;
      const h = r.norm_sha256 || r.sha256 || '';
      return `<tr><td><div class="vendor-name"><a href="${r.detail_path}">${escHtml(r.vendor)}</a></div><div class="scope-name">${escHtml(r.scope)}</div></td><td>${escHtml(r.fetch_outcome)} (HTTP ${escHtml(r.http_status)})</td><td><div class="mono">${h ? escHtml(h.slice(0, 12)) + '…' : 'null'}</div></td><td>${r.has_vault_copy ? 'Vault Archived' : 'No Copy'} · ${r.tsa_verified ? 'RFC 3161' : 'Pending'}</td><td class="mono">${fmtUtc(r.observed_utc)}</td><td><a class="btn btn-primary" href="${r.detail_path}">Ledger Page</a> <a class="btn" href="${evUrl}">Evidence JSON</a></td></tr>`;
    })
    .join('\n');

  html = html.replace(/<tbody id="ledgerBody">[\s\S]*?<\/tbody>/, `<tbody id="ledgerBody">\n${rowsHtml}\n</tbody>`);
  writeUtf8(path.join(DIST_DIR, 'index.html'), html);
  fs.copyFileSync(path.join(SRC_DIR, 'favicon.svg'), path.join(DIST_DIR, 'favicon.svg'));
  writeUtf8(path.join(DIST_DIR, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${cfg.origin}/sitemap.xml\n`);
  writeUtf8(path.join(DIST_DIR, 'openapi.json'), buildOpenApi(cfg.origin, cfg.brand, cfg.siteCode, cfg.sampleKey));
  writeUtf8(path.join(DIST_DIR, 'feed.xml'), buildFeedXml(cfg.origin, cfg.brand, rows, generatedUtc));

  const urls = [
    `  <url><loc>${cfg.origin}/</loc><lastmod>${todayIso}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `  <url><loc>${cfg.origin}/llms.txt</loc><lastmod>${todayIso}</lastmod><changefreq>daily</changefreq><priority>0.6</priority></url>`,
    `  <url><loc>${cfg.origin}/openapi.json</loc><lastmod>${todayIso}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>`,
    `  <url><loc>${cfg.origin}/feed.xml</loc><lastmod>${todayIso}</lastmod><changefreq>daily</changefreq><priority>0.7</priority></url>`,
  ];

  const llmsLines = [
    `# ${cfg.brand} (${cfg.origin})`,
    '',
    `> Independent digest-only cryptographic observatory tracking ${rows.length} AI vendor legal agreements, DPAs, subprocessors, and regulatory disclosures with append-only SHA-256 hash chains and RFC 3161 timestamps.`,
    '',
    `- Public Latest Feed: ${cfg.origin}/api/v1/latest.json`,
    `- Evidence Pack API: ${cfg.origin}/api/v1/evidence.json?key=${cfg.sampleKey}`,
    `- Verification Badge SVG: ${cfg.origin}/api/v1/badge.svg?key=${cfg.sampleKey}`,
    `- OpenAPI 3.1 Spec: ${cfg.origin}/openapi.json`,
    `- RSS Feed: ${cfg.origin}/feed.xml`,
    `- Offline CLI Verifier & Daily Merkle Roots: https://github.com/cadan19/avl-verify`,
    '',
    `## Tracked Sources (${rows.length} Active)`,
    '',
  ];

  for (const r of rows) {
    const pageUrl = `${cfg.origin}${r.detail_path}`;
    writeUtf8(path.join(DIST_DIR, r.detail_path.replace(/^\/|\/$/g, ''), 'index.html'), renderVendorPage(cfg, r, generatedUtc));
    urls.push(`  <url><loc>${escXml(pageUrl)}</loc><lastmod>${todayIso}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`);
    const h = r.norm_sha256 || r.sha256 || 'n/a';
    llmsLines.push(`- [${r.vendor} — ${r.scope}](${pageUrl}) | key: \`${r.canonical_key}\` | status: ${r.fetch_outcome} (${r.http_status}) | norm_sha256: \`${h.slice(0, 16)}\` | observed: ${fmtUtc(r.observed_utc)}`);
  }

  writeUtf8(path.join(DIST_DIR, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
  writeUtf8(path.join(DIST_DIR, 'llms.txt'), llmsLines.slice(0, 15).join('\n') + `\n- Full Index: ${cfg.origin}/llms-full.txt\n`);
  writeUtf8(path.join(DIST_DIR, 'llms-full.txt'), llmsLines.join('\n') + '\n');

  console.log(`Built ${cfg.siteCode} (${cfg.origin}): ${rows.length} vendor pages, ${urls.length} sitemap URLs`);
}

async function buildHub() {
  const [avl, eual] = await Promise.all([
    fetchJson('https://aivendorledger.com/api/v1/latest.json'),
    fetchJson('https://euailedger.com/api/v1/latest.json'),
  ]);
  const avlCount = Array.isArray(avl.rows) ? avl.rows.length : 0;
  const eualCount = Array.isArray(eual.rows) ? eual.rows.length : 0;
  const todayIso = new Date().toISOString().slice(0, 10);

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });
  const html = fs.readFileSync(path.join(SRC_DIR, 'index.html'), 'utf8').replace(/©\s*2027/g, '© 2026');
  writeUtf8(path.join(DIST_DIR, 'index.html'), html);
  fs.copyFileSync(path.join(SRC_DIR, 'favicon.svg'), path.join(DIST_DIR, 'favicon.svg'));
  writeUtf8(path.join(DIST_DIR, 'robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: https://aivendorledger.org/sitemap.xml\n');
  writeUtf8(
    path.join(DIST_DIR, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://aivendorledger.org/</loc><lastmod>${todayIso}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>\n  <url><loc>https://aivendorledger.org/llms.txt</loc><lastmod>${todayIso}</lastmod><changefreq>daily</changefreq><priority>0.6</priority></url>\n</urlset>\n`
  );
  const llms = [
    '# AI Vendor Ledger Observatory Hub (https://aivendorledger.org)',
    '',
    `> Independent digest-only cryptographic observatory tracking ${avlCount + eualCount} AI vendor policies & EU AI Act disclosures (${avlCount} Global + ${eualCount} European Edition).`,
    '',
    '- Global B2B AI Ledger: https://aivendorledger.com/ (API: https://aivendorledger.com/api/v1/latest.json)',
    '- European AI Act Ledger: https://euailedger.com/ (API: https://euailedger.com/api/v1/latest.json)',
    '- Offline Verifier & Daily Merkle Transparency Log: https://github.com/cadan19/avl-verify',
  ].join('\n') + '\n';
  writeUtf8(path.join(DIST_DIR, 'llms.txt'), llms);
  writeUtf8(path.join(DIST_DIR, 'llms-full.txt'), llms);
  console.log(`Built hub (aivendorledger.org): total=${avlCount + eualCount} (${avlCount} avl + ${eualCount} eual)`);
}

if (EDITION === 'hub') {
  buildHub().catch((e) => { console.error(e); process.exit(1); });
} else if (EDITION === 'avl') {
  buildEdition({
    siteCode: 'avl',
    origin: 'https://aivendorledger.com',
    brand: 'AI Vendor Ledger',
    accent: '#38bdf8',
    feedUrl: 'https://aivendorledger.com/api/v1/latest.json',
    sampleKey: 'xai:tos',
  }).catch((e) => { console.error(e); process.exit(1); });
} else if (EDITION === 'eual') {
  buildEdition({
    siteCode: 'eual',
    origin: 'https://euailedger.com',
    brand: 'EU AI Ledger',
    accent: '#60a5fa',
    feedUrl: 'https://euailedger.com/api/v1/latest.json',
    sampleKey: 'eual:ec:ai-office',
  }).catch((e) => { console.error(e); process.exit(1); });
} else {
  console.error(`Unknown SITE_EDITION: ${EDITION}`);
  process.exit(1);
}

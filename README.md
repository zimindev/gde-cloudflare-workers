# ⚡ Cloudflare Workers — Static Sites and Code at the Edge

**Workers** run your JavaScript / TypeScript (also Python, Rust → WASM) in Cloudflare's network, close to visitors,
without servers. Since 2025 Workers also host **static sites** (*static assets*) — Cloudflare now recommends Workers
instead of Pages for new projects.

*Written December 2026 for **Wrangler 4** (tested with 4.170.0). Both examples in [`examples/`](examples/) were checked with
`wrangler deploy --dry-run`, the API example also with `wrangler dev`.*

More Cloudflare guides: [gde-cloudflare-info](https://github.com/zimindev/gde-cloudflare-info) ·
Wrangler CLI: [cli-cloudflare-wrangler](https://github.com/zimindev/cli-cloudflare-wrangler) ·
Deploy from GitHub: [gde-cloudflare-github-pages](https://github.com/zimindev/gde-cloudflare-github-pages)

---

## 💰 Free vs Paid

| | **Free** | **Paid** ($5 / mo minimum per account) |
| --- | --- | --- |
| Requests | 100,000 / day | 10M / mo included, then $0.30 / million |
| CPU time | 10 ms per request | 30M CPU-ms / mo included, then $0.02 / million; up to 5 min per request |
| **Static asset requests** | **free, unlimited** | free, unlimited |
| Egress / bandwidth | free | free |
| KV | 100k reads, 1k writes / day | 10M reads, 1M writes / mo |
| D1 (SQLite) | 5M rows read, 100k written / day, 5 GB | 25B reads, 50M writes / mo |

A static site on Workers costs **$0** no matter how many visitors.

---

## 📦 Setup

You need **Node.js** (current LTS) and a free Cloudflare account.

### New project (recommended)

```bash
npm create cloudflare@latest -- my-site
```

The wizard (C3) asks what to create: *Hello World* Worker, static site, a framework (React, Vue, Astro, Next.js, Svelte…),
TypeScript or JS, Git, and whether to deploy right away.

### Or take an example from this repo

```bash
cp -r examples/static-site my-site && cd my-site
npm install            # installs wrangler locally (recommended over global install)
npx wrangler login     # opens the browser once
npx wrangler dev       # http://localhost:8787
npx wrangler deploy    # → https://my-site.<your-subdomain>.workers.dev
```

---

## 🌐 Example 1: static site / SPA

[`examples/static-site`](examples/static-site) — no code at all, only files in `public/`:

```jsonc
// wrangler.jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "my-site",
  "compatibility_date": "2026-12-01",
  "assets": {
    "directory": "./public",
    "not_found_handling": "404-page"
  }
}
```

* `not_found_handling`:
  * `"404-page"` — serves the nearest `404.html` (classic sites)
  * `"single-page-application"` — unknown paths return `index.html` (React / Vue router)
* Built sites: point `directory` to the build output (`./dist`, `./build`) and run `npm run build && npx wrangler deploy`.
* Limits per asset: 25 MiB per file.

---

## 🔧 Example 2: API + static files + KV + cron

[`examples/api-worker`](examples/api-worker):

```js
// src/index.js
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/hello") {
      return Response.json({ message: `${env.GREETING} from ${request.cf?.city ?? "the edge"}` });
    }
    // … POST /api/notes stores text in KV (needs a Bearer token)
    return env.ASSETS.fetch(request);        // everything else → ./public
  },
  async scheduled(event, env, ctx) {         // cron trigger
    console.log("cron ran at", new Date(event.scheduledTime).toISOString());
  },
};
```

```bash
cd examples/api-worker && npm install
npx wrangler kv namespace create NOTES --update-config   # creates KV and writes its id into wrangler.jsonc
echo 'API_TOKEN=dev-token' > .dev.vars                    # local secrets (git-ignored)
npx wrangler dev

curl localhost:8787/api/hello
curl -X POST -H 'Authorization: Bearer dev-token' -d '{"text":"hi"}' localhost:8787/api/notes   # → {"id":"…"}
curl localhost:8787/api/notes/<id>                                                              # → hi

npx wrangler secret put API_TOKEN    # production secret (asked interactively, never in git)
npx wrangler deploy
```

### Bindings — how a Worker reaches data

| In `wrangler.jsonc` | In code | Create with |
| --- | --- | --- |
| `"vars": { "GREETING": "Hello" }` | `env.GREETING` | — (plain text, in git) |
| secret | `env.API_TOKEN` | `npx wrangler secret put API_TOKEN` |
| `"kv_namespaces": [...]` | `env.NOTES.get/put` | `npx wrangler kv namespace create NOTES --update-config` |
| `"d1_databases": [...]` | `env.DB.prepare(sql)` | `npx wrangler d1 create my-db --update-config` |
| `"r2_buckets": [...]` | `env.FILES.put/get` | `npx wrangler r2 bucket create my-files --update-config` |
| `"assets": { "binding": "ASSETS" }` | `env.ASSETS.fetch(req)` | — |

D1 quick start:

```bash
npx wrangler d1 create my-db --update-config
npx wrangler d1 execute my-db --local  --command "CREATE TABLE posts (id INTEGER PRIMARY KEY, title TEXT)"
npx wrangler d1 execute my-db --remote --file schema.sql
```

---

## 🌍 Your own domain

The domain must be on Cloudflare (see [gde-cloudflare-dns-ssl](https://github.com/zimindev/gde-cloudflare-dns-ssl)).

**Custom Domain** — the whole hostname goes to the Worker, DNS record and certificate are created automatically:

```jsonc
"routes": [
  { "pattern": "example.com", "custom_domain": true },
  { "pattern": "www.example.com", "custom_domain": true }
]
```

then `npx wrangler deploy`. Or in the dashboard: **Workers & Pages → your Worker → Settings → Domains & Routes → Add → Custom Domain**.

* The hostname must **not** already have a CNAME — delete it first.
* **Route** (`"route": "example.com/api/*"`) — only some paths go to the Worker, the rest to your normal server.
* To turn off the `*.workers.dev` URL: `"workers_dev": false`.

---

## 🔄 Deploy from GitHub automatically

Two ways:

1. **Workers Builds (Git integration):** dashboard → **Workers & Pages** → create → import a **GitHub / GitLab** repository →
   build command (e.g. `npm run build`) and deploy command `npx wrangler deploy`. Every push to the main branch deploys;
   other branches get preview URLs.
2. **GitHub Actions:**

   ```yaml
   # .github/workflows/deploy.yml
   name: Deploy
   on: { push: { branches: [main] } }
   jobs:
     deploy:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-node@v4
           with: { node-version: 22 }
         - run: npm ci
         - run: npx wrangler deploy
           env:
             CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
             CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
   ```

   Token: **My Profile → API Tokens → Create Token → "Edit Cloudflare Workers"** template.

More: [gde-cloudflare-github-pages](https://github.com/zimindev/gde-cloudflare-github-pages).

---

## 🔍 Logs, versions, rollback

```bash
npx wrangler tail                 # live logs of the deployed Worker
npx wrangler deployments list     # deploy history
npx wrangler rollback             # back to the previous version
```

`"observability": { "enabled": true }` in `wrangler.jsonc` keeps logs in the dashboard (**Workers → your Worker → Logs**).

---

## 🧭 Pages or Workers?

| | **Workers (static assets)** | **Pages** |
| --- | --- | --- |
| Status | ✅ recommended for new projects | works, existing projects fine |
| Static files | free, unlimited | free |
| Cron, Queues, Durable Objects, logs, gradual deploys | ✅ | limited |
| Config | `wrangler.jsonc` → `assets.directory` | `pages_build_output_dir` |

Moving a Pages project: rename `pages_build_output_dir` → `assets.directory`, set `not_found_handling`, deploy with
`wrangler deploy`, move the custom domain, then `npx wrangler pages project delete <name>`.

---

## 🧩 Tips

* `wrangler.jsonc` is the recommended config format (TOML still works). Keep `compatibility_date` recent.
* Use `npx wrangler …` (project-local Wrangler), not a global install — every project pins its own version.
* Free plan CPU limit is 10 ms — enough for routing, APIs, KV/D1 calls (waiting for I/O doesn't count).
* Never commit secrets: `.dev.vars` locally, `wrangler secret put` in production.
* `request.cf` gives country, city, ASN of the visitor — handy for redirects and geo content.

---

## 📚 More info

* Workers docs: [developers.cloudflare.com/workers](https://developers.cloudflare.com/workers/)
* Static assets: [developers.cloudflare.com/workers/static-assets](https://developers.cloudflare.com/workers/static-assets/)
* Pricing: [developers.cloudflare.com/workers/platform/pricing](https://developers.cloudflare.com/workers/platform/pricing/)
* Custom domains: [developers.cloudflare.com/workers/configuration/routing/custom-domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
* Migrate from Pages: [developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)
* Examples: [developers.cloudflare.com/workers/examples](https://developers.cloudflare.com/workers/examples/)

# Clean Suite

**Clean Suite** is the shared umbrella brand and launcher hub for a family of zero-media, kid-safe Cloudflare Workers PWAs:

| App | Monogram | Color | Live URL | Local Folder |
|---|---|---|---|---|
| **Clean Suite** | `CS` | Slate `#0f172a` | https://clean-suite.tvstandselect.workers.dev | `clean-suite` |
| **Clean AI** | `CA` | Deep Violet `#6d28d9` | https://clean-gemini.tvstandselect.workers.dev | `clean-gemini` |
| **Clean Music** | `CM` | Emerald `#15803d` | https://clean-player.tvstandselect.workers.dev | `clean-player` |
| **Clean Browser** | `CB` | Royal Blue `#1d4ed8` | https://cleanbrowse.tvstandselect.workers.dev | `CleanBrowse` |
| **Clean TV** | `CT` | Burnt Orange `#c2410c` | https://clean-tv.tvstandselect.workers.dev | `clean-tv` |

---

## Optional: Matching Custom Domain Subdomains

If you purchase a custom domain on Cloudflare (for example `cleansuite.app`), you can map all four apps to clean, matching URLs in 2 minutes:

1. In **Cloudflare Dashboard → Workers & Pages**, open each Worker → **Settings → Domains & Routes → Add → Custom Domain**:
   - `clean-suite` → `cleansuite.app` (and `www.cleansuite.app`)
   - `clean-gemini` (Clean AI) → `ai.cleansuite.app`
   - `clean-player` (Clean Music) → `music.cleansuite.app`
   - `cleanbrowse` (Clean Browser) → `browse.cleansuite.app`
   - `clean-tv` (Clean TV) → `tv.cleansuite.app`
2. Update the 3 `href` links in `clean-suite/index.html` and the `Clean Suite` links in each app to your new domain.

## Publishing `clean-suite` to GitHub
Open **GitHub Desktop** → **File → Add Local Repository...** → choose `C:\Users\tpott\Documents\GitHub\clean-suite` → initialize/commit → **Publish repository**.

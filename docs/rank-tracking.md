# Rank tracking

`rank-tracking.csv` is append-only: one row per keyword per check (date, keyword, engine, market, results checked, position, URL). Keywords come from `TARGET-KEYWORDS.md`.

Method for the 2026-10-19 baseline: Google India (gl=in, hl=en), logged-in Chrome, top 2 result pages (about 15-20 organic results). Google showed a CAPTCHA after 20 queries, so repeated scripted checks are not reliable. Do not bypass it.

Reliable tracking: Google Search Console > Performance > Queries and Pages (average position per query, no CAPTCHA). Export weekly and append to the CSV.

## 2026-10-21 check

Google India returned a CAPTCHA on the first query (a leftover from the 2026-10-19 runs), so no Google positions were taken. I did not bypass it. As a substitute, Bing (en-IN, top ~30 results) was checked for 28 queries: the 20 original keywords plus the new reach guide and the new Theyyam pages (Kudiveeran, Thai Paradevatha, Vettakkorumakan, Kandakarnan, Neeliyar Bhagavathi, Onapottan, Vairajathan). The site did not appear for any of them, and `site:theyyamtrips.com` returned nothing on Bing, so Bing has not indexed the site yet. Rows are in `rank-tracking.csv` under engine `bing.com`.

Next step stays Search Console (Performance > Queries and Pages, URL Inspection) for Google positions and indexing, and Bing Webmaster Tools (import the Search Console property, submit the sitemap).

### 2026-10-21 Google check (normal page loads in Chrome, page 1 only)

Google worked when searches were loaded as ordinary pages (the scripted fetch was what hit the CAPTCHA). `site:theyyamtrips.com` now shows about 38 results (6 on 2026-10-19), with the logo showing. Positions on page 1: theyyam glossary 3 (was not in top 19), theyyam etiquette 2 (journal page; was not in top 19), what does koladhari mean 6 (was 8), how to reach kannur for theyyam 7. Not on page 1: kudiveeran theyyam, thai paradevatha theyyam, vettakkorumakan theyyam, is theyyam a dance, theyyam tour packages, theyyamtrips. Rows are tagged `2026-10-21c`. Only page 1 was read, so "not in top" means not on page 1.

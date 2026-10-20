# Rank tracking

`rank-tracking.csv` is append-only: one row per keyword per check (date, keyword, engine, market, results checked, position, URL). Keywords come from `TARGET-KEYWORDS.md`.

Method for the 2026-10-19 baseline: Google India (gl=in, hl=en), logged-in Chrome, top 2 result pages (about 15-20 organic results). Google showed a CAPTCHA after 20 queries, so repeated scripted checks are not reliable. Do not bypass it.

Reliable tracking: Google Search Console > Performance > Queries and Pages (average position per query, no CAPTCHA). Export weekly and append to the CSV.

## 2026-10-21 check

Google India returned a CAPTCHA on the first query (a leftover from the 2026-10-19 runs), so no Google positions were taken. I did not bypass it. As a substitute, Bing (en-IN, top ~30 results) was checked for 28 queries: the 20 original keywords plus the new reach guide and the new Theyyam pages (Kudiveeran, Thai Paradevatha, Vettakkorumakan, Kandakarnan, Neeliyar Bhagavathi, Onapottan, Vairajathan). The site did not appear for any of them, and `site:theyyamtrips.com` returned nothing on Bing, so Bing has not indexed the site yet. Rows are in `rank-tracking.csv` under engine `bing.com`.

Next step stays Search Console (Performance > Queries and Pages, URL Inspection) for Google positions and indexing, and Bing Webmaster Tools (import the Search Console property, submit the sitemap).

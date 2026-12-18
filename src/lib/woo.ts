// Group trips: LetsGoForACamp's WooCommerce store is the source of truth.
// At build we read the TheyyamTrips brand (content, price, dates) and join the live record (expiry, seats).
// The copy is rendered as Woo has it (cleaned of styling only, never shortened). A trip whose expiry has passed is dropped
// here, again by the PHP endpoints, and again in the browser, so a stale build never shows a closed trip.
import sanitizeHtml from 'sanitize-html';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://www.letsgoforacamp.com/lgfc-admin/TripDetailsApi';
export const BRAND = 'TheyyamTrips';
export const BRAND_PARAM = 'theyyamtrips';
// build runs from the website folder (the bundled module does not sit next to its source)
const SNAPSHOT = join(process.cwd(), 'src/data/woo-trips.snapshot.json');

export interface GroupTrip {
  id: string;
  slug: string;
  sku: string;
  title: string;
  fee: number;
  /** site path of our own copy of the cover (assets/group-trips/<slug>.jpg), or the Woo URL if it could not be copied */
  cover: string;
  coverW: number;
  coverH: number;
  start: string; // YYYY-MM-DD
  end: string;
  location: string;
  /** ISO instant (IST) after which the trip must not be shown or sold */
  expiresAt: string;
  seatsLeft: number | null;
  seatsTotal: number | null;
  depositPct: number | null;
  depositAmount: number | null;
  instalments: number;
  overview: string;
  itinerary: string;
  inclusions: string;
  exclusions: string;
  other: string;
  /** Payment Plan and Cancellation Policy blocks that WordPress builds from product metadata (not in the API feed); read from the product page */
  policyHtml: string;
}

const authKey = () => {
  if (process.env.TRIP_SYNC_API_AUTH) return process.env.TRIP_SYNC_API_AUTH;
  for (const name of ['.env.production', '.env.local']) {
    const f = join(process.cwd(), name);
    if (!existsSync(f)) continue;
    for (const l of readFileSync(f, 'utf8').split(/\r?\n/)) { const m = l.match(/^TRIP_SYNC_API_AUTH=(.*)$/); if (m && m[1].trim()) return m[1].trim().replace(/^"|"$/g, ''); }
  }
  return '';
};

const decode = (s: string) => s.replace(/&#0*38;|&amp;/g, '&').replace(/&#8211;/g, '–').replace(/&#8217;/g, '’').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

/** "February 7, 2027, 10:45 pm" (store time, IST) -> ISO with +05:30; falls back to the end of the last trip day */
export const parseExpiry = (raw: string | undefined, endDate: string) => {
  const m = (raw ?? '').match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),?\s*(\d{1,2}):(\d{2})\s*(am|pm)/i);
  if (m) {
    const mon = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(m[1].toLowerCase());
    if (mon >= 0) {
      let h = +m[4] % 12; if (m[6].toLowerCase() === 'pm') h += 12;
      const p = (n: number) => String(n).padStart(2, '0');
      return `${m[3]}-${p(mon + 1)}-${p(+m[2])}T${p(h)}:${m[5]}:00+05:30`;
    }
  }
  return `${endDate}T23:59:59+05:30`;
};

/** Woo stores copy the way WordPress prints it: blank lines mean paragraphs, single newlines mean <br>. Same rule as wpautop. */
const BLOCKS = 'table|thead|tbody|tfoot|tr|th|td|div|h[1-6]|ul|ol|li|p|blockquote|pre';
const autop = (html: string) => {
  let s = html.replace(/\r\n?/g, '\n') + '\n\n';
  s = s.replace(new RegExp(`(<(?:${BLOCKS})[\\s/>])`, 'gi'), '\n\n$1').replace(new RegExp(`(</(?:${BLOCKS})>)`, 'gi'), '$1\n\n').replace(/\n[ \t]*\n/g, '\n\n');
  return s.split(/\n{2,}/).map((c) => c.trim()).filter(Boolean)
    .map((c) => (new RegExp(`^</?(?:${BLOCKS})[\\s>]`, 'i').test(c) ? c : `<p>${c.replace(/\n/g, '<br>')}</p>`)).join('\n');
};

/** Content from Woo speaks as LetsGoForACamp; on this site it is TheyyamTrips. Text only: links, emails and the .com checkout address stay as they are. */
export const rebrand = (html: string) =>
  html.replace(/(<[^>]*>)|([^<]+)/g, (m, tag, text) => (tag ? tag : text.replace(/\bLet[’']?s\s*Go\s*For\s*A\s*Camp\b(?!\.)/gi, 'TheyyamTrips')));

const clean = (raw: string | undefined) => {
  if (!raw) return '';
  const html = rebrand(autop(raw));
  const out = sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'span', 'div'],
    allowedAttributes: { a: ['href', 'name', 'target', 'rel'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    transformTags: { a: sanitizeHtml.simpleTransform('a', { rel: 'noopener' }), h2: 'h3', h6: 'h5' },
    exclusiveFilter: (f) => ['p', 'li', 'h3', 'h4', 'h5', 'span', 'div'].includes(f.tag) && !f.text.replace(/ /g, '').trim(),
  });
  return out.replace(/<table/g, '<div class="gt-scroll"><table').replace(/<\/table>/g, '</table></div>');
};

/** The store now sets the payment plan and the cancellation fee table from product metadata, so they are not in other_details_html.
 *  The product page prints them as <div class="lgfc-pay-plan"> and <div class="lgfc-cancel-policy">; read them from there.
 *  Older trips keep these tables inside the copy and have no such blocks. Returns '' when the page has none. Throws if the page cannot be read. */
async function policyBlocks(url: string): Promise<string> {
  const r = await fetch(url, { headers: { 'User-Agent': 'TheyyamTripsBuild/1.0' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`product page HTTP ${r.status}`);
  const page = await r.text();
  const grab = (cls: string) => page.match(new RegExp(`<div class="${cls}"[^>]*>[\\s\\S]*?</table></div>`))?.[0] ?? '';
  const html = [grab('lgfc-pay-plan'), grab('lgfc-cancel-policy')].filter(Boolean).join('\n');
  return html ? clean(html) : '';
}

const num = (v: unknown) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.-]/g, '')); return Number.isFinite(n) ? n : null; };

const get = async (path: string) => {
  const r = await fetch(`${API}/${path}`, { headers: { Authorization: authKey() }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
};

/** width/height of a JPEG or PNG buffer (no image library needed) */
const imgSize = (b: Buffer): [number, number] | null => {
  if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length - 9;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
};

/** Google wants a product image on the product's own site: copy the Woo cover into public/assets/group-trips once. */
async function hostCover(slug: string, url: string): Promise<{ cover: string; w: number; h: number }> {
  const dir = join(process.cwd(), 'public/assets/group-trips');
  const fallback = { cover: url, w: 1200, h: 800 };
  try {
    if (!url) return fallback;
    const ext = /\.png(\?|$)/i.test(url) ? 'png' : 'jpg';
    const file = join(dir, `${slug}.${ext}`);
    if (!existsSync(file)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    }
    const size = imgSize(readFileSync(file));
    return { cover: `assets/group-trips/${slug}.${ext}`, w: size?.[0] ?? 1200, h: size?.[1] ?? 800 };
  } catch (e) {
    console.warn(`[group-trips] cover for ${slug} not copied (${(e as Error).message}); using the Woo URL`);
    return fallback;
  }
}

async function load(): Promise<GroupTrip[]> {
  try {
    if (!authKey()) throw new Error('TRIP_SYNC_API_AUTH not set');
    const brand = await get(`tripdetailsbybrand?brand=${BRAND}`);
    if (!Array.isArray(brand)) throw new Error('brand feed has no trips');
    const live: any[] = await get('tripdetails');
    const prev: GroupTrip[] = existsSync(SNAPSHOT) ? JSON.parse(readFileSync(SNAPSHOT, 'utf8')) : [];
    const trips: GroupTrip[] = await Promise.all(brand.filter((t: any) => t.status === 'publish').map(async (t: any) => {
      const l = live.find((x) => String(x.id) === String(t.product_id)) ?? {};
      const fee = num(t.trip_fee) ?? 0;
      let plan: any = t.payment_plan; if (typeof plan === 'string') { try { plan = JSON.parse(plan); } catch { plan = null; } }
      const pct = plan ? num(plan.deposit_percentage) : null;
      const end = String(t.end_date || t.start_date);
      let policyHtml = '';
      try { policyHtml = await policyBlocks(String(l.url || `https://letsgoforacamp.com/product/${t.slug}`)); }
      catch (e) { policyHtml = prev.find((x) => x.slug === String(t.slug))?.policyHtml ?? ''; console.warn(`[group-trips] ${t.slug}: payment and cancellation blocks not read (${(e as Error).message}); ${policyHtml ? 'kept the last snapshot' : 'none available'}`); }
      const img = await hostCover(String(t.slug), String(t.cover_image ?? ''));
      return {
        id: String(t.product_id), slug: String(t.slug), sku: String(t.sku ?? ''), title: rebrand(decode(String(t.trip_desc))), fee,
        cover: img.cover, coverW: img.w, coverH: img.h, start: String(t.start_date), end, location: String(l.trip_location ?? ''),
        expiresAt: parseExpiry(l['_expiration-date'], end),
        seatsLeft: num(l.vacancy ?? l._stock), seatsTotal: num(l._stock),
        depositPct: pct, depositAmount: pct ? Math.round((pct / 100) * fee) : null,
        instalments: Array.isArray(plan?.payment_details?.['payment-plan']) ? plan.payment_details['payment-plan'].length : 0,
        overview: clean(t.overview_html), itinerary: clean(t.itinerary_html), inclusions: clean(t.inclusions_html), exclusions: clean(t.exclusions_html), other: clean(t.other_details_html), policyHtml,
      };
    }));
    writeFileSync(SNAPSHOT, JSON.stringify(trips, null, 1));
    return trips;
  } catch (e) {
    console.warn(`[group-trips] live fetch failed (${(e as Error).message}); using the last snapshot`);
    return existsSync(SNAPSHOT) ? JSON.parse(readFileSync(SNAPSHOT, 'utf8')) : [];
  }
}

let memo: Promise<GroupTrip[]> | undefined;
const warned = new Set<string>();
/** open trips only (expiry in the future), soonest first */
export const groupTrips = async (): Promise<GroupTrip[]> => {
  memo ??= load();
  const now = Date.now();
  const open = (await memo).filter((t) => Date.parse(t.expiresAt) > now).sort((a, b) => a.start.localeCompare(b.start));
  const banned = /\b(dance\w*|perform\w*|audience|spectators?|costumes?)\b/gi;
  for (const t of open) {
    if (warned.has(t.slug)) continue; warned.add(t.slug);
    const hits = new Set((t.overview + t.itinerary + t.inclusions + t.exclusions + t.other).replace(/<[^>]+>/g, ' ').match(banned)?.map((w) => w.toLowerCase()));
    if (hits.size) console.warn(`[group-trips] ${t.slug}: Woo copy uses words our ritual wording avoids (${[...hits].join(', ')}). Rendered as supplied.`);
  }
  return open;
};

const IST = { timeZone: 'Asia/Kolkata' } as const;
const dt = (iso: string) => new Date(`${iso}T12:00:00+05:30`);
export const fmtRange = (a: string, b: string) => {
  const A = dt(a), B = dt(b);
  const d = (x: Date, o: Intl.DateTimeFormatOptions) => x.toLocaleDateString('en-GB', { ...o, ...IST });
  if (a === b) return d(A, { day: 'numeric', month: 'short', year: 'numeric' });
  return A.getMonth() === B.getMonth() && A.getFullYear() === B.getFullYear()
    ? `${d(A, { day: 'numeric' })}–${d(B, { day: 'numeric', month: 'short', year: 'numeric' })}`
    : `${d(A, { day: 'numeric', month: 'short' })} – ${d(B, { day: 'numeric', month: 'short', year: 'numeric' })}`;
};
export const fmtClose = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, ...IST });
export const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

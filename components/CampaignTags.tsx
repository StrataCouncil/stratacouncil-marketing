"use client";

import { useEffect } from "react";
import { SIGNUP_URL } from "@/components/SiteChrome";

/**
 * Campaign attribution, free version (doc10 §4.5). When someone arrives on
 * a link with campaign tags (utm_source and friends, as in our social
 * posts), the browser keeps the first set for 90 days. Every sign-up link
 * on the page then carries them to the app, which saves them on the new
 * account (app migration 0066), and the demo request form sends them
 * along. Nothing identifies the visitor; without storage it simply does
 * nothing.
 *
 * First visit (app migration 0112): the site that sent the visitor here
 * (its domain only, from the browser's referrer; nothing when they typed the
 * address or the referrer was withheld) and the page they landed on (its
 * path only) are kept the same way, for 90 days, and sign-up links carry
 * them as `ref` and `landing`. The app records them with the new account,
 * for Super Admins only.
 */
export const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
export type Campaign = Partial<Record<(typeof CAMPAIGN_KEYS)[number], string>>;

const STORAGE_KEY = "sc_campaign";
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

function fromSearch(search: string): Campaign | null {
  const params = new URLSearchParams(search);
  const out: Campaign = {};
  for (const key of CAMPAIGN_KEYS) {
    const value = params.get(key)?.trim().slice(0, 100);
    if (value) out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}

/** The kept campaign tags, if any and not older than 90 days. */
export function storedCampaign(): Campaign | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as { tags?: Campaign; at?: number } | null;
    if (!saved?.tags || typeof saved.at !== "number" || Date.now() - saved.at > KEEP_MS) return null;
    return saved.tags;
  } catch {
    return null;
  }
}

const FIRST_VISIT_KEY = "sc_first_visit";
type FirstVisit = { ref?: string; landing?: string };

/** The referring site's domain, if it isn't this site; null otherwise. */
function referringDomain(referrer: string): string | null {
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === window.location.hostname.replace(/^www\./, "") || host.endsWith(".stratacouncil.ca") || host === "stratacouncil.ca") return null;
    return host.slice(0, 100);
  } catch {
    return null;
  }
}

/** Where the first visit came from, kept 90 days; recorded on the first page seen. */
function firstVisit(): FirstVisit {
  try {
    const saved = JSON.parse(window.localStorage.getItem(FIRST_VISIT_KEY) ?? "null") as { visit?: FirstVisit; at?: number } | null;
    if (saved?.visit && typeof saved.at === "number" && Date.now() - saved.at <= KEEP_MS) return saved.visit;
  } catch {
    // Storage blocked: fall through and use this page.
  }
  const visit: FirstVisit = { landing: window.location.pathname.slice(0, 200) };
  const ref = referringDomain(document.referrer);
  if (ref) visit.ref = ref;
  try {
    window.localStorage.setItem(FIRST_VISIT_KEY, JSON.stringify({ visit, at: Date.now() }));
  } catch {
    // Storage blocked: this page's links still carry it.
  }
  return visit;
}

export function CampaignTags() {
  useEffect(() => {
    const visit = firstVisit();
    const arrived = fromSearch(window.location.search);
    // First touch: a new campaign only replaces one that has expired.
    if (arrived && !storedCampaign()) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ tags: arrived, at: Date.now() }));
      } catch {
        // Storage blocked: the tags still go on this page's sign-up links below.
      }
    }
    const tags = storedCampaign() ?? arrived ?? {};
    const extra: Record<string, string> = { ...tags };
    if (visit.ref) extra.ref = visit.ref;
    if (visit.landing) extra.landing = visit.landing;
    if (!Object.keys(extra).length) return;
    document.querySelectorAll<HTMLAnchorElement>(`a[href^="${SIGNUP_URL}"]`).forEach((a) => {
      const url = new URL(a.href);
      for (const [key, value] of Object.entries(extra)) if (value) url.searchParams.set(key, value);
      a.href = url.toString();
    });
  }, []);

  return null;
}

import { z } from "zod";
import { db } from "../../db";
import { securityConfig } from "../config";
import { securityLog } from "../audit";
import { failedResult, SIGNAL_WEIGHTS, type CheckInput, type IntelligenceProvider, type ProviderResult, type Signal } from "./types";

// Optional external IP intelligence. Server-side only; the request carries
// nothing but the IP. Results are cached by IP hash for ANTI_VPN_CACHE_TTL
// so historical re-evaluation never re-queries the vendor for a known IP.
// Adding a vendor = implementing `ExternalAdapter` and registering it below.

export interface ExternalVerdict { vpn: boolean; proxy: boolean; tor: boolean; hosting: boolean; abuser: boolean; asn?: string; org?: string; country?: string; region?: string; city?: string; isp?: string }
export interface ExternalAdapter {
  name: string;
  fetchVerdict(ip: string, apiKey: string, signal: AbortSignal): Promise<ExternalVerdict>;
}

const ipapiSchema = z.object({
  is_vpn: z.boolean().optional(), is_proxy: z.boolean().optional(), is_tor: z.boolean().optional(),
  is_datacenter: z.boolean().optional(), is_abuser: z.boolean().optional(),
  asn: z.object({ asn: z.number().optional(), org: z.string().optional() }).partial().optional(),
  company: z.object({ name: z.string().optional() }).partial().optional(),
  location: z.object({ country: z.string().optional(), state: z.string().optional(), city: z.string().optional() }).partial().optional(),
}).passthrough();

const ipapiIs: ExternalAdapter = {
  name: "ipapi-is",
  async fetchVerdict(ip, apiKey, signal) {
    const url = new URL("https://api.ipapi.is/");
    url.searchParams.set("q", ip);
    url.searchParams.set("key", apiKey);
    const response = await fetch(url, { signal, headers: { accept: "application/json" }, cache: "no-store" });
    if (response.status === 429) throw Object.assign(new Error("RateLimited"), { name: "RateLimited", retryable: true });
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { name: `Http${response.status}`, retryable: response.status >= 500 });
    const parsed = ipapiSchema.safeParse(await response.json());
    if (!parsed.success) throw Object.assign(new Error("InvalidResponse"), { name: "InvalidResponse", retryable: false });
    const v = parsed.data;
    return {
      vpn: !!v.is_vpn, proxy: !!v.is_proxy, tor: !!v.is_tor, hosting: !!v.is_datacenter, abuser: !!v.is_abuser,
      asn: v.asn?.asn?.toString(), org: v.asn?.org, isp: v.company?.name ?? v.asn?.org,
      country: v.location?.country, region: v.location?.state, city: v.location?.city,
    };
  },
};

export const EXTERNAL_ADAPTERS: Record<string, ExternalAdapter> = { "ipapi-is": ipapiIs };

// Bounded concurrency so one slow vendor cannot pile up connections.
const MAX_CONCURRENT = 4;
let active = 0;
const waiters: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>(resolve => waiters.push(resolve));
  active++;
  try { return await fn(); } finally { active--; waiters.shift()?.(); }
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function recordHealth(provider: string, ok: boolean, latencyMs: number, error?: string) {
  const now = new Date();
  await db().securityProviderHealth.upsert({
    where: { provider },
    create: { provider, status: ok ? "ok" : "failed", lastAttemptAt: now, lastSuccessAt: ok ? now : null, lastLatencyMs: latencyMs, consecutiveFailures: ok ? 0 : 1, errorSummary: error ?? null },
    update: { status: ok ? "ok" : "failed", lastAttemptAt: now, lastLatencyMs: latencyMs, errorSummary: error ?? null, ...(ok ? { lastSuccessAt: now, consecutiveFailures: 0 } : { consecutiveFailures: { increment: 1 } }) },
  }).catch(() => {});
}

function verdictSignals(v: ExternalVerdict, source: string): Signal[] {
  const at = new Date().toISOString();
  const group = `external:${source}`;
  const out: Signal[] = [];
  if (v.tor) out.push({ code: "external_tor", category: "TOR", source, confidence: 90, weight: SIGNAL_WEIGHTS.TOR, group, detail: `${source} classifies this IP as a Tor exit`, observedAt: at });
  if (v.vpn) out.push({ code: "external_vpn", category: "VPN", source, confidence: 85, weight: SIGNAL_WEIGHTS.VPN, group, detail: `${source} classifies this IP as a VPN endpoint`, observedAt: at });
  if (v.proxy) out.push({ code: "external_proxy", category: "PROXY", source, confidence: 85, weight: SIGNAL_WEIGHTS.PROXY, group, detail: `${source} classifies this IP as a proxy`, observedAt: at });
  if (v.hosting) out.push({ code: "external_hosting", category: "HOSTING", source, confidence: 80, weight: SIGNAL_WEIGHTS.HOSTING, group: "network-class", detail: `${source} classifies the network as hosting/datacenter${v.asn ? ` (AS${v.asn}${v.org ? ` ${v.org}` : ""})` : ""}`, observedAt: at });
  if (v.abuser) out.push({ code: "external_abuse", category: "MALICIOUS", source, confidence: 70, weight: SIGNAL_WEIGHTS.MALICIOUS, group: `${group}:abuse`, detail: `${source} reports abusive activity from this IP`, observedAt: at });
  return out;
}

// Cache-first vendor lookup keyed by IP hash. Shared by the review pipeline
// and the admin IP-tracking enrichment path; returns null when no provider is
// configured or every attempt fails (never throws).
async function fetchVerdictCached(ip: string, ipHash: string): Promise<{ verdict: ExternalVerdict | null; error: string }> {
  const config = securityConfig();
  const adapter = EXTERNAL_ADAPTERS[config.externalProvider];
  if (!adapter || !config.externalApiKey) return { verdict: null, error: "Unconfigured" };
  const cached = await db().ipProviderCache.findUnique({ where: { provider_ipHash: { provider: adapter.name, ipHash } } }).catch(() => null);
  if (cached && cached.expiresAt > new Date()) return { verdict: cached.result as unknown as ExternalVerdict, error: "" };
  let lastError = "Unknown";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const verdict = await withSlot(() => adapter.fetchVerdict(ip, config.externalApiKey, AbortSignal.timeout(config.requestTimeoutMs)));
      await db().ipProviderCache.upsert({
        where: { provider_ipHash: { provider: adapter.name, ipHash } },
        create: { provider: adapter.name, ipHash, result: verdict as object, expiresAt: new Date(Date.now() + config.cacheTtlSeconds * 1000) },
        update: { result: verdict as object, fetchedAt: new Date(), expiresAt: new Date(Date.now() + config.cacheTtlSeconds * 1000) },
      }).catch(() => {});
      return { verdict, error: "" };
    } catch (error) {
      const name = error instanceof Error ? error.name : "Error";
      lastError = name === "TimeoutError" || name === "AbortError" ? "Timeout" : name;
      const retryable = lastError === "Timeout" || (error as { retryable?: boolean }).retryable === true;
      securityLog("external_provider_attempt_failed", { provider: adapter.name, attempt, error: lastError, retryable });
      if (!retryable || attempt === 2) break;
      await sleep(300 * 2 ** attempt + Math.floor(Math.random() * 200));
    }
  }
  return { verdict: null, error: lastError };
}

// Cache-first vendor lookup for display enrichment (admin IP tracking). Never
// throws; returns null when no provider is configured or every attempt fails.
export async function externalVerdict(ip: string, ipHash: string): Promise<ExternalVerdict | null> {
  return (await fetchVerdictCached(ip, ipHash)).verdict;
}

export function externalProvider(adapterName?: string): IntelligenceProvider {
  const config = securityConfig();
  const adapter = EXTERNAL_ADAPTERS[adapterName ?? config.externalProvider];
  return {
    name: adapter ? `external:${adapter.name}` : "external", kind: "external",
    async check(input: CheckInput): Promise<ProviderResult> {
      const started = Date.now();
      if (!adapter) return failedResult("external", "external", "disabled", "No external provider configured.", 0, false);
      if (!config.externalApiKey) return failedResult(this.name, "external", "unconfigured", "API key missing.", 0, false);
      const { verdict, error } = await fetchVerdictCached(input.ip, input.ipHashes[0]);
      const latencyMs = Date.now() - started;
      await recordHealth(adapter.name, !!verdict, latencyMs, verdict ? undefined : error);
      if (!verdict) return failedResult(this.name, "external", error === "Timeout" ? "timeout" : "error", error, latencyMs, true);
      return { provider: this.name, kind: "external", status: "ok", authoritative: true, signals: verdictSignals(verdict, adapter.name), latencyMs, datasetVersion: `live:${new Date().toISOString().slice(0, 10)}` };
    },
  };
}

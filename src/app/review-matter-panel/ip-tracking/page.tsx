import Link from "next/link";
import { Prisma } from "@prisma/client";
import { panelUser } from "@/lib/admin";
import { db } from "@/lib/db";
import { pageNumber } from "@/lib/data";
import { securityConfig } from "@/lib/security/config";
import { ipHashes } from "@/lib/security/ip-resolver";
import { parseIp } from "@/lib/security/cidr";
import { localIntelCategories } from "@/lib/security/providers/local";
import type { ExternalVerdict } from "@/lib/security/providers/external";
import { EmptyState, Pagination } from "@/components/shared";
import { ActionForm } from "@/components/forms";

const BASE = "/review-matter-panel/ip-tracking";

// Account-level IP tracking for staff. Registration and sign-in IPs are
// stored in plaintext for administrator visibility, alongside keyed HMACs for
// shared-network correlation that survives HMAC key rotation. Sign-in history
// rows are deleted ANTI_VPN_IP_RETENTION_DAYS after creation. Never exposed
// publicly.
export default async function IpTracking({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await panelUser("ADMIN");
  const params = await searchParams;
  const q = (params.q || "").slice(0, 100);
  const sharedOnly = params.shared === "1";
  const sort = params.sort === "oldest" ? "oldest" : params.sort === "shared" ? "shared" : "newest";
  const page = pageNumber(params.page), take = 25, skip = (page - 1) * take;
  const config = securityConfig();

  // A literal IP searches by keyed hash — columns are encrypted with a random
  // IV so equality has to go through the deterministic hash.
  const parsedQ = parseIp(q);
  const search: Prisma.UserWhereInput = parsedQ
    ? { OR: [{ registrationIpHash: { in: ipHashes(parsedQ.text) } }, { loginHistory: { some: { ipHash: { in: ipHashes(parsedQ.text) } } } }] }
    : q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { displayName: { contains: q, mode: "insensitive" } }] } : {};
  const where: Prisma.UserWhereInput = { ...search, ...(sharedOnly ? { registrationIpHash: { not: null } } : {}) };
  const orderBy: Prisma.UserOrderByWithRelationInput = sort === "oldest" ? { createdAt: "asc" } : { createdAt: "desc" };

  const [users, count] = await Promise.all([
    db().user.findMany({ where, orderBy, take, skip, include: { loginHistory: { orderBy: { createdAt: "desc" }, take: 1, select: { ipAddress: true, createdAt: true } }, _count: { select: { reviews: true } } } }),
    db().user.count({ where }),
  ]);

  // Shared-account counts: where the plaintext IP survives, re-hash across key
  // versions so matches hold after an HMAC key rotation; otherwise compare the
  // stored hash directly.
  const rows = users.map(u => {
    const ip = u.registrationIp;
    const hashes = ip ? ipHashes(ip) : u.registrationIpHash ? [u.registrationIpHash] : [];
    return { u, ip, hashes, lastLoginIp: u.loginHistory[0]?.ipAddress ?? null, lastLoginAt: u.loginHistory[0]?.createdAt ?? null };
  });
  const sharedCounts = new Map<string, number>();
  for (const r of rows) {
    if (!r.hashes.length) continue;
    sharedCounts.set(r.u.id, await db().user.count({ where: { registrationIpHash: { in: r.hashes } } }));
  }

  // Local feed intel is a cheap CIDR query per IP. External vendor verdicts are
  // read from the shared provider cache only — a live lookup runs when staff
  // press Enrich, so page loads never block on the vendor.
  const intel = new Map<string, { local: string[]; cached: ExternalVerdict | null }>();
  for (const r of rows) {
    for (const ip of [r.ip, r.lastLoginIp]) {
      if (!ip || intel.has(ip)) continue;
      const local = (await localIntelCategories(ip)).map(row => row.category);
      const cache = await db().ipProviderCache.findFirst({ where: { ipHash: ipHashes(ip)[0], expiresAt: { gt: new Date() } }, orderBy: { fetchedAt: "desc" } });
      intel.set(ip, { local, cached: cache ? (cache.result as unknown as ExternalVerdict) : null });
    }
  }

  const sortedRows = sort === "shared" ? [...rows].sort((a, b) => (sharedCounts.get(b.u.id) ?? 0) - (sharedCounts.get(a.u.id) ?? 0)) : rows;
  const filtered = sharedOnly ? sortedRows.filter(r => (sharedCounts.get(r.u.id) ?? 0) > 1) : sortedRows;
  const query = { q, shared: params.shared ?? "", sort };

  return <>
    <div className="page-heading"><span className="eyebrow purple">IP TRACKING</span><h1>Account networks.</h1>
      <p>Registration and sign-in addresses per account, visible to administrators. Sign-in history rows are deleted {config.ipRetentionDays} days after they are recorded; keyed hashes remain for shared-network detection. Signals flag accounts for review — they never suspend or invalidate on their own.</p></div>

    <form className="search-bar" style={{ gridTemplateColumns: "2fr 1fr auto" }} action={BASE}>
      <input name="q" aria-label="Search" defaultValue={q} placeholder="IP address, name, or email…" maxLength={100} />
      <input type="hidden" name="shared" value={params.shared ?? ""} />
      <label><span className="sr-only">Sort</span><select name="sort" defaultValue={sort}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="shared">Most shared</option></select></label>
      <button className="button primary">Filter</button>
    </form>
    <div className="panel-tabs">
      <Link href={`${BASE}?q=${encodeURIComponent(q)}&sort=${sort}`} className={!sharedOnly ? "active" : ""}>All accounts</Link>
      <Link href={`${BASE}?q=${encodeURIComponent(q)}&sort=${sort}&shared=1`} className={sharedOnly ? "active" : ""}>Shared networks</Link>
    </div>

    {count === 0 ? <EmptyState title="No accounts found." description="Accounts appear here once they register through the tracked proxy configuration." /> :
      <table className="data-table"><thead><tr><th>Account</th><th>Registration IP</th><th>Location</th><th>ISP</th><th>Flags</th><th>Shared</th><th>Last sign-in</th><th></th></tr></thead><tbody>
        {filtered.map(r => {
          const reg = r.ip ? intel.get(r.ip) : null;
          const login = r.lastLoginIp ? intel.get(r.lastLoginIp) : null;
          const verdict = reg?.cached ?? login?.cached ?? null;
          const localCats = new Set([...(reg?.local ?? []), ...(login?.local ?? [])]);
          const vpn = verdict?.vpn || localCats.has("VPN");
          const proxy = verdict?.proxy || localCats.has("PROXY");
          const tor = verdict?.tor || localCats.has("TOR");
          const hosting = verdict?.hosting || localCats.has("HOSTING");
          const malicious = verdict?.abuser || localCats.has("MALICIOUS");
          const shared = sharedCounts.get(r.u.id) ?? 0;
          const suspicious = shared > 2 || vpn || proxy || tor || malicious;
          const location = verdict && (verdict.city || verdict.region || verdict.country)
            ? [verdict.city, verdict.region, verdict.country].filter(Boolean).join(", ") : "—";
          return <tr key={r.u.id}>
            <td><strong>{r.u.displayName}</strong><br /><small style={{ color: "var(--muted)" }}>{r.u.email}</small><br />
              {suspicious && <span className="badge warn">suspicious</span>}</td>
            <td>{r.ip ? <code>{r.ip}</code> : <small style={{ color: "var(--muted)" }}>unresolved</small>}<br />
              <small>{r.u.createdAt.toLocaleDateString()}</small></td>
            <td><small>{location}</small></td>
            <td><small>{verdict?.isp ?? "—"}{verdict?.asn ? <><br />AS{verdict.asn}</> : null}</small></td>
            <td><small>
              {[["VPN", vpn], ["Proxy", proxy], ["Tor", tor], ["Datacenter", hosting], ["Abuse", malicious]].filter(([, on]) => on).map(([label]) => <span key={label as string} className="badge warn" style={{ marginRight: 4 }}>{label}</span>)}
              {!vpn && !proxy && !tor && !hosting && !malicious && <span style={{ color: "var(--muted)" }}>{verdict || localCats.size ? "clean" : "—"}</span>}
            </small></td>
            <td>{shared > 0 ? shared : "—"}</td>
            <td>{r.lastLoginIp ? <code>{r.lastLoginIp}</code> : <small style={{ color: "var(--muted)" }}>—</small>}<br />
              <small>{r.lastLoginAt ? r.lastLoginAt.toLocaleString() : ""}</small></td>
            <td>
              <Link className="text-link" href={`/review-matter-panel/users/${r.u.id}`}>Manage →</Link><br />
              {r.ip && !verdict && config.externalProvider !== "none" && <ActionForm action="admin-ip-enrich" label="Enrich" fixed={{ id: r.u.id }} className="inline-action" />}
            </td>
          </tr>;
        })}
      </tbody></table>}
    {filtered.length < rows.length && <p><small style={{ color: "var(--muted)" }}>{rows.length - filtered.length} row(s) on this page have no shared network.</small></p>}
    <Pagination base={BASE} query={query} page={page} total={count} pageSize={take} />
  </>;
}

export const BODY_CAP_BYTES = 48_000
export const FETCH_TIMEOUT_MS = 15_000
export const CHILD_FETCH_CAP = 5
export const BUSY_TIMEOUT_MS = 5_000

export const OFFICIAL_SOURCE_INPUTS = [
  {
    id: "fortinet-sitemap",
    name: "Fortinet sitemap",
    kind: "sitemap",
    url: "https://www.fortinet.com/sitemap.xml",
    audiences: ["security", "infrastructure", "engineer", "partner"],
    enabled: true,
  },
  {
    id: "fortinet-blog",
    name: "Fortinet blog",
    kind: "article-index",
    url: "https://www.fortinet.com/blog",
    audiences: ["security", "engineer"],
    enabled: true,
  },
  {
    id: "fortiguard-psirt",
    name: "FortiGuard PSIRT",
    kind: "article-index",
    url: "https://www.fortiguard.com/psirt",
    audiences: ["engineer", "security"],
    enabled: true,
  },
  {
    id: "cisco-secops-article",
    name: "Cisco newsroom article",
    kind: "article",
    url: "https://newsroom.cisco.com/c/r/newsroom/en/us/a/y2026/m11/cisco-launches-security-operations-solution-with-aws-for-the-agentic-era.html",
    audiences: ["security", "customer"],
    enabled: true,
  },
  {
    id: "cisco-psirt",
    name: "Cisco PSIRT listing",
    kind: "article-index",
    url: "https://sec.cloudapps.cisco.com/security/center/publicationListing.x",
    audiences: ["engineer"],
    enabled: true,
  },
  {
    id: "kaytus-news",
    name: "KAYTUS news",
    kind: "article-index",
    url: "https://www.kaytus.com/about/news/",
    audiences: ["infrastructure", "engineer"],
    enabled: true,
  },
  {
    id: "netand-media",
    name: "NETAND media index",
    kind: "article-index",
    url: "https://www.netand.co.kr/",
    audiences: ["security", "customer", "partner"],
    enabled: true,
  },
] as const

const hosts = OFFICIAL_SOURCE_INPUTS.map((source) => new URL(source.url).hostname)

export function allowlistedHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return hosts.some((allowed) => host === allowed)
}

export function sourceUserAgent(): string {
  return "BLRO-automation/1.0"
}

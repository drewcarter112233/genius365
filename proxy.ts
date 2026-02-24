import { type NextRequest, NextResponse } from "next/server"
import { updateSession } from "@/lib/supabase/middleware"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

// In-memory cache for partner resolution to avoid redundant API calls
// TTL: 60 seconds for successful lookups, 15 seconds for failures
const partnerCache = new Map<string, { data: { is_platform_partner: boolean } | null; timestamp: number }>()
const PARTNER_CACHE_TTL = 60 * 1000
const PARTNER_CACHE_NEGATIVE_TTL = 15 * 1000

const isDev = process.env.NODE_ENV === "development"
const PROXY_QUERY_TIMEOUT_MS = isDev ? 4000 : 8000

// Singleton Supabase admin client for proxy (avoids re-creating per request)
let _proxySupabaseClient: SupabaseClient | null = null
function getProxySupabaseClient(): SupabaseClient | null {
  if (_proxySupabaseClient) return _proxySupabaseClient

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseServiceKey) return null

  _proxySupabaseClient = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(PROXY_QUERY_TIMEOUT_MS) }) },
  })
  return _proxySupabaseClient
}

/**
 * Partner Domain Access Control Proxy
 *
 * This proxy enforces strict access control for white-label partner domains:
 *
 * PLATFORM PARTNER (genius365.ai):
 * - Full access to all routes (marketing, auth, dashboard, etc.)
 *
 * WHITE-LABEL PARTNERS (partner subdomains/custom domains):
 * - Allowed routes: /pricing, /login, /signup, /w/*, /org/*, /select-workspace
 * - Root "/" redirects to /pricing (entry point for new visitors)
 * - /pricing shows agency's custom subscription plans
 * - /signup with plan ID creates workspace with selected plan
 * - Team invitations work via /signup?token=xxx
 * - Most marketing pages return 404
 * - Logged-in users on restricted pages → redirect to dashboard
 * 
 * @see https://nextjs.org/docs/app/api-reference/file-conventions/proxy
 */

// Routes that are ALWAYS allowed on partner domains
const PARTNER_ALLOWED_ROUTES = [
  "/login",
  "/signup",
  "/pricing", // White-label partners have their own pricing page
  "/forgot-password",
  "/reset-password",
  "/accept-partner-invitation",
  "/accept-workspace-invitation",
  "/select-workspace",
  "/setup-profile",
  "/workspace-onboarding",
  "/org", // Organization dashboard root (exact path, prefix /org/ handles sub-routes)
]

// Route prefixes that are ALWAYS allowed on partner domains
const PARTNER_ALLOWED_PREFIXES = [
  "/w/", // Workspace dashboard routes
  "/org/", // Organization dashboard routes
  "/api/partner", // Partner API routes (no trailing slash to match both /api/partner and /api/partner/*)
  "/api/w/", // Workspace API routes
  "/api/auth/", // Auth API routes
  "/api/webhooks/", // Webhook routes
  "/api/public/", // Public API routes (pricing, etc.)
  "/api/upload/", // File upload routes (logo, etc.)
  "/_next/", // Next.js internals
  "/favicon", // Favicon
]

// API routes that should be blocked for partners
const PARTNER_BLOCKED_API_ROUTES = [
  "/api/partner-requests", // New partner request form
  "/api/super-admin", // Super admin routes
]

// Static files and special routes to always allow
const STATIC_ROUTES = ["/_next", "/favicon.ico", "/robots.txt", "/sitemap.xml", "/manifest.json"]

/**
 * Check if a route should be allowed for partner domains
 */
function isRouteAllowedForPartner(pathname: string): boolean {
  // Check exact matches
  if (PARTNER_ALLOWED_ROUTES.includes(pathname)) {
    return true
  }

  // Check prefixes
  for (const prefix of PARTNER_ALLOWED_PREFIXES) {
    if (pathname.startsWith(prefix)) {
      return true
    }
  }

  // Check if it's a static file
  for (const staticRoute of STATIC_ROUTES) {
    if (pathname.startsWith(staticRoute)) {
      return true
    }
  }

  return false
}

/**
 * Check if an API route should be blocked for partners
 */
function isApiBlockedForPartner(pathname: string): boolean {
  for (const blockedRoute of PARTNER_BLOCKED_API_ROUTES) {
    if (pathname.startsWith(blockedRoute)) {
      return true
    }
  }
  return false
}

/**
 * Resolve partner from hostname using Supabase directly.
 * Uses in-memory caching to avoid redundant API calls per request.
 * Caches both successful and failed lookups to prevent retry storms.
 */
async function resolvePartnerFromHostname(
  hostname: string,
  fullHostname?: string
): Promise<{ is_platform_partner: boolean } | null> {
  const cacheKey = `${hostname}|${fullHostname || ""}`

  // Check cache (respects different TTLs for positive vs negative results)
  const cached = partnerCache.get(cacheKey)
  if (cached) {
    const ttl = cached.data ? PARTNER_CACHE_TTL : PARTNER_CACHE_NEGATIVE_TTL
    if (Date.now() - cached.timestamp < ttl) {
      return cached.data
    }
  }

  // Dev fast-path: treat plain "localhost" as platform partner immediately
  if (isDev && (hostname === "localhost" || hostname === "127.0.0.1")) {
    const devResult = { is_platform_partner: true }
    partnerCache.set(cacheKey, { data: devResult, timestamp: Date.now() })
    return devResult
  }

  const supabase = getProxySupabaseClient()
  if (!supabase) {
    console.error("[Proxy] Supabase credentials not configured")
    partnerCache.set(cacheKey, { data: null, timestamp: Date.now() })
    return null
  }

  const platformDomain = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN || "localhost:3000"

  // Build list of hostnames to try (handles both with and without port)
  const hostnamesToTry = [hostname]
  if (fullHostname && fullHostname !== hostname) {
    hostnamesToTry.push(fullHostname)
  }
  if (platformDomain.includes(":")) {
    const port = platformDomain.split(":")[1]
    const hostnameWithPort = `${hostname}:${port}`
    if (!hostnamesToTry.includes(hostnameWithPort)) {
      hostnamesToTry.push(hostnameWithPort)
    }
  }

  try {
    // Step 1: Try exact domain match in partner_domains table
    const { data: domainMatches, error: domainError } = await supabase
      .from("partner_domains")
      .select(`hostname, partner:partners!inner(is_platform_partner)`)
      .in("hostname", hostnamesToTry)

    if (domainError) {
      console.error("[Proxy] Domain lookup error:", domainError.message)
    }

    if (domainMatches && domainMatches.length > 0) {
      for (const hostnameVariant of hostnamesToTry) {
        const match = domainMatches.find((d: any) => d.hostname === hostnameVariant)
        if (match?.partner) {
          const result = (match.partner as { is_platform_partner: boolean }[])?.[0] ?? null
          if (result) {
            partnerCache.set(cacheKey, { data: result, timestamp: Date.now() })
            return result
          }
        }
      }
    }

    // Step 2: Try subdomain pattern (e.g., "test81.localhost" -> slug "test81")
    const parts = hostname.split(".")
    if (parts.length >= 2) {
      const potentialSlug = parts[0]
      const isLocalDevSubdomain = parts.length === 2 && parts[1] === "localhost"
      const platformParts = platformDomain.split(":")[0]?.split(".") || []
      const isProductionSubdomain = parts.length > platformParts.length &&
        parts.slice(-platformParts.length).join(".") === platformParts.join(".")

      if (isLocalDevSubdomain || isProductionSubdomain) {
        const { data: slugMatch, error: slugError } = await supabase
          .from("partners")
          .select("is_platform_partner, slug")
          .eq("slug", potentialSlug)
          .is("deleted_at", null)
          .maybeSingle()

        if (slugError) {
          console.error(`[Proxy] Slug lookup error for "${potentialSlug}":`, slugError.message)
        }

        if (slugMatch) {
          const result = { is_platform_partner: slugMatch.is_platform_partner }
          partnerCache.set(cacheKey, { data: result, timestamp: Date.now() })
          return result
        }
      }
    }

    // Step 3: Fallback to platform partner
    const { data: platformPartner, error: platformError } = await supabase
      .from("partners")
      .select("is_platform_partner")
      .eq("is_platform_partner", true)
      .maybeSingle()

    if (platformError) {
      console.error("[Proxy] Platform partner lookup error:", platformError.message)
    }

    if (platformPartner) {
      partnerCache.set(cacheKey, { data: platformPartner, timestamp: Date.now() })
      return platformPartner
    }
  } catch (err: any) {
    // Network errors, timeouts, etc. - cache the failure to avoid retrying immediately
    const isTimeout = err?.cause?.code === "UND_ERR_CONNECT_TIMEOUT" || err?.name === "AbortError"
    if (isTimeout) {
      console.warn(`[Proxy] Supabase query timed out for hostname: ${hostname} (cached for ${PARTNER_CACHE_NEGATIVE_TTL / 1000}s)`)
    } else {
      console.error("[Proxy] Partner resolution error:", err?.message || err)
    }
  }

  // Cache the failure so we don't retry on every request
  partnerCache.set(cacheKey, { data: null, timestamp: Date.now() })
  return null
}

/**
 * Next.js 16 Proxy function (formerly middleware)
 * Runs on the server before a request is completed
 * 
 * @see https://nextjs.org/docs/app/api-reference/file-conventions/proxy
 */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  const hostname =
    request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost"
  const cleanHostname = hostname.split(":")[0]?.toLowerCase() || "localhost"

  // Always allow static files
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname === "/robots.txt"
  ) {
    return NextResponse.next()
  }

  // Update Supabase session
  const { supabaseResponse, user } = await updateSession(request)

  // Resolve partner from hostname (pass both clean and full hostname for port handling)
  const partner = await resolvePartnerFromHostname(cleanHostname, hostname)

  // If we couldn't resolve partner, allow request (fail open for safety)
  if (!partner) {
    console.warn(`[Proxy] Could not resolve partner for hostname: ${cleanHostname}`)
    return supabaseResponse
  }

  // Platform partner: allow all routes
  if (partner.is_platform_partner) {
    return supabaseResponse
  }

  // ============================================================================
  // WHITE-LABEL PARTNER RESTRICTIONS
  // ============================================================================

  // Check if route is allowed for partners
  const isAllowed = isRouteAllowedForPartner(pathname)

  // Root path "/" - redirect to pricing for partners (where they can see plans and sign up)
  if (pathname === "/") {
    return NextResponse.redirect(new URL("/pricing", request.url))
  }

  // If user is logged in and trying to access a restricted route, redirect to dashboard
  if (user && !isAllowed) {
    return NextResponse.redirect(new URL("/select-workspace", request.url))
  }

  // Check blocked API routes
  if (pathname.startsWith("/api/") && isApiBlockedForPartner(pathname)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  // If route is not allowed and user is not logged in, return 404
  if (!isAllowed) {
    // Create a response that will trigger Next.js 404 page
    return NextResponse.rewrite(new URL("/404", request.url))
  }

  // Special handling for /signup - only allow with invitation token for partners
  // The signup page component handles showing the invitation-only message
  // if no token is present

  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (public folder)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}

import { createServerClient, type CookieOptions } from "@supabase/ssr"
import { type NextRequest, NextResponse } from "next/server"

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))

          supabaseResponse = NextResponse.next({ request })

          /**
           * Prevent cookie bloat: Supabase may chunk large auth cookies into `.0`, `.1`, ... parts.
           * If the chunk count shrinks, older chunk cookies can stick around and accumulate (HTTP 431).
           * We proactively delete stale chunk cookies not present in the latest `cookiesToSet`.
           */
          const toSetNames = new Set(cookiesToSet.map((c) => c.name))
          const baseOptions = new Map<string, CookieOptions | undefined>()
          for (const c of cookiesToSet) {
            const base = c.name.replace(/\.\d+$/, "")
            if (!baseOptions.has(base)) baseOptions.set(base, c.options)
          }

          for (const existing of request.cookies.getAll()) {
            const existingBase = existing.name.replace(/\.\d+$/, "")
            if (baseOptions.has(existingBase) && !toSetNames.has(existing.name)) {
              supabaseResponse.cookies.set(existing.name, "", {
                ...(baseOptions.get(existingBase) || {}),
                maxAge: 0,
              })
            }
          }

          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options)
          })
        },
      },
      // No AbortSignal.timeout here. getSession() reads the JWT from cookies locally
      // and only makes a network call when the token needs refreshing.
      // Token refresh must be allowed to complete — an artificial timeout here
      // causes noisy DOMException errors and treats valid users as unauthenticated.
    }
  )

  // getSession() instead of getUser(): reads JWT locally, only hits the network
  // when the token is expired. The RSC/API layer validates via getUser().
  let user = null
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    user = session?.user ?? null
  } catch {
    // Token refresh failed (network issue). Treat as unauthenticated in proxy;
    // the RSC layer will perform its own validated auth check.
  }

  return { supabaseResponse, user }
}

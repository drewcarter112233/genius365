import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

const SUPABASE_FETCH_TIMEOUT_MS = process.env.NODE_ENV === "development" ? 10_000 : 15_000

/**
 * Resilient fetch: applies a timeout and retries once on timeout/network failure.
 * The retry uses 1.5x the original timeout to tolerate intermittent slowness.
 */
function resilientFetch(timeoutMs: number) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const doFetch = (t: number) =>
      fetch(input, {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(t),
      })

    try {
      return await doFetch(timeoutMs)
    } catch (error: unknown) {
      const isTimeout =
        error instanceof DOMException && error.name === "TimeoutError"
      const isNetwork =
        error instanceof TypeError && error.message === "fetch failed"

      if (isTimeout || isNetwork) {
        return doFetch(Math.round(timeoutMs * 1.5))
      }
      throw error
    }
  }
}

export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {}
        },
      },
      global: {
        fetch: resilientFetch(SUPABASE_FETCH_TIMEOUT_MS),
      },
    }
  )
}

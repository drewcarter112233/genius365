"use client"

import { useState, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Loader2, CheckCircle2, AlertCircle, ArrowRight, Eye, EyeOff } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Redirect loading overlay shown after successful login
 */
function RedirectOverlay({ message }: { message: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 backdrop-blur-sm">
      <div className="text-center space-y-4 animate-in fade-in-0 zoom-in-95 duration-300">
        <div className="relative mx-auto w-16 h-16">
          {/* Spinning ring */}
          <div className="absolute inset-0 rounded-full border-4 border-primary/20" />
          <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-primary animate-spin" />
          {/* Inner checkmark */}
          <div className="absolute inset-2 rounded-full bg-primary/10 flex items-center justify-center">
            <CheckCircle2 className="h-6 w-6 text-primary animate-in zoom-in-50 duration-500 delay-200" />
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-lg font-medium text-foreground">{message}</p>
          <p className="text-sm text-muted-foreground">Please wait...</p>
        </div>
      </div>
    </div>
  )
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = searchParams.get("redirect")
  const subscriptionStatus = searchParams.get("subscription")
  const workspaceSlug = searchParams.get("workspace")

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [isRedirecting, setIsRedirecting] = useState(false)
  const [redirectMessage, setRedirectMessage] = useState("")

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) throw error

      // Show redirect overlay with appropriate message
      setIsRedirecting(true)
      
      if (redirectTo) {
        setRedirectMessage("Redirecting you back...")
        router.push(redirectTo)
      } else if (workspaceSlug) {
        setRedirectMessage("Opening your workspace...")
        router.push(`/w/${workspaceSlug}/dashboard${subscriptionStatus === 'success' ? '?subscription=success' : ''}`)
      } else {
        // Generic message works for both single workspace (auto-redirect) and multi-workspace users
        setRedirectMessage("Signing you in...")
        router.push("/select-workspace")
      }
      router.refresh()
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Failed to login"
      setError(errorMessage)
      setLoading(false)
    }
    // Note: Don't set loading to false on success - keep showing the redirect overlay
  }

  return (
    <>
      {/* Redirect overlay shown after successful login */}
      {isRedirecting && <RedirectOverlay message={redirectMessage} />}
      
      <Card className={cn(isRedirecting && "opacity-50 pointer-events-none")}>
        <CardHeader className="text-center pb-2">
          <CardTitle>Welcome back</CardTitle>
          <CardDescription>
            {subscriptionStatus === 'success'
              ? 'Payment successful! Sign in to continue.'
              : subscriptionStatus === 'canceled'
              ? 'Payment was canceled. Sign in to try again.'
              : 'Sign in to your account to continue'}
          </CardDescription>
        </CardHeader>
        <CardContent>
        {/* Status Messages */}
        {subscriptionStatus === 'success' && (
          <div className="flex items-center gap-3 bg-green-500/10 border border-green-500/20 text-green-600 dark:text-green-400 px-4 py-3 rounded-lg text-sm mb-4">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Your subscription is active! Sign in to access your workspace.</span>
          </div>
        )}

        {subscriptionStatus === 'canceled' && (
          <div className="flex items-center gap-3 bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 px-4 py-3 rounded-lg text-sm mb-4">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Payment was canceled. You can try again after signing in.</span>
          </div>
        )}

        {error && (
          <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg text-sm mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={loading}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link 
                href="/forgot-password" 
                className="text-xs text-muted-foreground hover:text-primary transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                disabled={loading}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                Sign in
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground mt-4">
          Don't have an account?{" "}
          <Link
            href={redirectTo ? `/signup?redirect=${encodeURIComponent(redirectTo)}` : "/pricing"}
            className="text-primary hover:underline"
          >
            Get started
          </Link>
        </p>
      </CardContent>
    </Card>
    </>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardContent className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </CardContent>
        </Card>
      }
    >
      <LoginForm />
    </Suspense>
  )
}

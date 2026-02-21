"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  AlertTriangle,
  ChevronDown,
  ExternalLink,
  Loader2,
  CheckCircle2,
  Wrench,
  Mail,
  Key,
} from "lucide-react"

interface DevResetPasswordPanelProps {
  email?: string
  onPasswordReset?: () => void
}

export function DevResetPasswordPanel({
  email: initialEmail = "",
  onPasswordReset,
}: DevResetPasswordPanelProps) {
  const [isOpen, setIsOpen] = useState(true)
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  // Detect if using local Supabase (port 54321 indicates local)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  const isLocalSupabase =
    supabaseUrl.includes("localhost") || supabaseUrl.includes("127.0.0.1")
  const inbucketUrl = "http://localhost:54324"

  const handleDirectReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) {
      setError("Email and password are required")
      return
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters")
      return
    }

    setLoading(true)
    setError(null)

    try {
      const response = await fetch("/api/dev/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to reset password")
      }

      setSuccess(true)
      onPasswordReset?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password")
    } finally {
      setLoading(false)
    }
  }

  // Only render in development mode
  if (process.env.NODE_ENV !== "development") {
    return null
  }

  return (
    <div className="mt-6">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="w-full flex items-center justify-between p-3 h-auto text-left bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg"
          >
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-amber-500" />
              <span className="text-sm font-medium text-amber-500">
                Development Mode
              </span>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-amber-500 transition-transform ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </Button>
        </CollapsibleTrigger>

        <CollapsibleContent className="mt-3">
          <div className="space-y-4 p-4 bg-card/50 border border-border/50 rounded-lg">
            {/* Warning */}
            <div className="flex items-start gap-2 text-xs text-muted-foreground bg-amber-500/5 p-3 rounded-md border border-amber-500/20">
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-amber-500 mb-1">
                  Development Only
                </p>
                <p>
                  These options are only available in development mode and won't
                  appear in production.
                </p>
              </div>
            </div>

            {/* Inbucket Link - Only show if local Supabase */}
            {isLocalSupabase && (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground flex items-center gap-2">
                  <Mail className="h-3 w-3" />
                  Local Email Inbox (Inbucket)
                </Label>
                <a
                  href={inbucketUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between p-3 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-md transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium text-blue-400">
                      Open Inbucket
                    </p>
                    <p className="text-xs text-muted-foreground">
                      View password reset emails here
                    </p>
                  </div>
                  <ExternalLink className="h-4 w-4 text-blue-400" />
                </a>
              </div>
            )}

            {/* Supabase Dashboard Links - Only show if hosted Supabase */}
            {!isLocalSupabase && (
              <div className="space-y-3">
                <Label className="text-xs text-muted-foreground flex items-center gap-2">
                  <Mail className="h-3 w-3" />
                  Hosted Supabase - Quick Links
                </Label>
                
                {/* Extract project ref from Supabase URL */}
                {(() => {
                  const projectRef = supabaseUrl.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1] || ""
                  const dashboardBase = projectRef 
                    ? `https://supabase.com/dashboard/project/${projectRef}`
                    : "https://supabase.com/dashboard"
                  
                  return (
                    <div className="space-y-2">
                      {/* Auth Settings Link */}
                      <a
                        href={`${dashboardBase}/auth/templates`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-3 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-md transition-colors"
                      >
                        <div>
                          <p className="text-sm font-medium text-emerald-400">
                            Email Templates
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Check reset password email template
                          </p>
                        </div>
                        <ExternalLink className="h-4 w-4 text-emerald-400" />
                      </a>
                      
                      {/* URL Configuration Link */}
                      <a
                        href={`${dashboardBase}/auth/url-configuration`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-3 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-md transition-colors"
                      >
                        <div>
                          <p className="text-sm font-medium text-blue-400">
                            URL Configuration
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Add localhost:3000 to redirect URLs
                          </p>
                        </div>
                        <ExternalLink className="h-4 w-4 text-blue-400" />
                      </a>

                      {/* Auth Logs Link */}
                      <a
                        href={`${dashboardBase}/auth/users`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-3 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 rounded-md transition-colors"
                      >
                        <div>
                          <p className="text-sm font-medium text-purple-400">
                            Auth Users
                          </p>
                          <p className="text-xs text-muted-foreground">
                            View users & auth activity
                          </p>
                        </div>
                        <ExternalLink className="h-4 w-4 text-purple-400" />
                      </a>
                    </div>
                  )
                })()}

                {/* Troubleshooting tips */}
                <div className="p-3 bg-muted/30 border border-border/50 rounded-md">
                  <p className="text-xs font-medium text-muted-foreground mb-2">
                    ⚠️ Common Issues:
                  </p>
                  <ul className="text-xs text-muted-foreground space-y-1">
                    <li>• Check spam/junk folder for the email</li>
                    <li>• Ensure <code className="bg-muted px-1 rounded">http://localhost:3000</code> is in Redirect URLs</li>
                    <li>• Supabase sends from <code className="bg-muted px-1 rounded">noreply@mail.app.supabase.io</code></li>
                    <li>• Pro plan: 4000 emails/month limit</li>
                  </ul>
                </div>
              </div>
            )}

            {/* Divider */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border/50" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card/50 px-2 text-muted-foreground">
                  Or reset directly
                </span>
              </div>
            </div>

            {/* Direct Reset Form */}
            {success ? (
              <div className="text-center py-4">
                <div className="mx-auto w-12 h-12 bg-green-500/10 rounded-full flex items-center justify-center mb-3">
                  <CheckCircle2 className="h-6 w-6 text-green-500" />
                </div>
                <p className="text-sm font-medium text-green-500">
                  Password reset successfully!
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  You can now{" "}
                  <a href="/login" className="text-primary hover:underline">
                    sign in
                  </a>{" "}
                  with your new password.
                </p>
              </div>
            ) : (
              <form onSubmit={handleDirectReset} className="space-y-3">
                <div className="space-y-2">
                  <Label
                    htmlFor="dev-email"
                    className="text-xs flex items-center gap-2"
                  >
                    <Mail className="h-3 w-3" />
                    Email
                  </Label>
                  <Input
                    id="dev-email"
                    type="email"
                    placeholder="user@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-9 text-sm"
                    disabled={loading}
                  />
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor="dev-password"
                    className="text-xs flex items-center gap-2"
                  >
                    <Key className="h-3 w-3" />
                    New Password
                  </Label>
                  <Input
                    id="dev-password"
                    type="password"
                    placeholder="New password (min 8 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-9 text-sm"
                    disabled={loading}
                  />
                </div>

                {error && (
                  <div className="text-xs text-destructive bg-destructive/10 p-2 rounded">
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="outline"
                  className="w-full h-9 text-sm"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                      Resetting...
                    </>
                  ) : (
                    <>
                      <Wrench className="mr-2 h-3 w-3" />
                      Reset Password (Dev)
                    </>
                  )}
                </Button>
              </form>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}


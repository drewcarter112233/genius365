# Genius365 - Codebase Reference

> **Genius365** is a white-label AI Voice Agent Management Platform for agencies. It enables organizations to manage AI voice agents across multiple providers (VAPI, Retell, Inspra) with full multi-tenancy, white-labeling, workspace isolation, campaign management, billing, and telephony support.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Multi-Tenancy Architecture](#2-multi-tenancy-architecture)
3. [Directory Structure](#3-directory-structure)
4. [Database Schema (Prisma)](#4-database-schema-prisma)
5. [API Routes](#5-api-routes)
6. [Frontend Pages](#6-frontend-pages)
7. [Components](#7-components)
8. [React Hooks](#8-react-hooks)
9. [Core Libraries](#9-core-libraries)
10. [Integration Architecture](#10-integration-architecture)
11. [Key Application Flows](#11-key-application-flows)
12. [MCP Server](#12-mcp-server)
13. [Configuration and Environment](#13-configuration-and-environment)
14. [Testing](#14-testing)

---

## 1. Project Overview

### What is Genius365?

Genius365 is a SaaS platform that allows agencies to create, manage, and deploy AI voice agents at scale. Agencies (called **Partners**) get their own white-labeled instance with custom domains and branding. Each agency manages multiple **Workspaces** (client projects), each containing AI agents, campaigns, and call records.

### Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Framework | Next.js (App Router) | 16.0.8 |
| Language | TypeScript | 5.x |
| UI | React | 19.2.1 |
| Styling | Tailwind CSS | 4.x |
| Component Library | Radix UI + shadcn/ui | Latest |
| Database | PostgreSQL (Supabase) | - |
| ORM | Prisma | 6.19.1 |
| Authentication | Supabase Auth | 2.87.1 |
| State Management | TanStack React Query + Zustand | 5.90 / 5.0 |
| Voice Providers | VAPI, Retell, Inspra | 2.5 / 4.66 / REST |
| Payments | Stripe | 20.0 |
| Search | Algolia | 5.46 |
| Caching | Upstash Redis | 1.36 |
| Rate Limiting | Upstash Ratelimit | 2.0 |
| Email | Nodemailer + React Email | 7.0 / 2.0 |
| Monitoring | Sentry | 10.32 |
| Charts | Recharts | 3.5 |
| Animations | Framer Motion | 12.26 |
| Forms | React Hook Form + Zod 4 | 7.68 / 4.2 |
| Testing | Vitest + Testing Library | 4.0 / 16.2 |
| Deployment | Vercel | - |

### High-Level Architecture

```mermaid
graph TB
    Browser["Browser (React 19)"]
    NextJS["Next.js 16 App Router"]
    Proxy["proxy.ts (Route Guard)"]
    SupaAuth["Supabase Auth"]
    Prisma["Prisma ORM"]
    Postgres["PostgreSQL"]
    Redis["Upstash Redis"]

    Browser --> Proxy
    Proxy --> NextJS
    NextJS --> SupaAuth
    NextJS --> Prisma
    Prisma --> Postgres
    NextJS --> Redis

    subgraph external ["External Services"]
        VAPI["VAPI"]
        Retell["Retell AI"]
        Inspra["Inspra AI"]
        Stripe["Stripe"]
        Algolia["Algolia"]
        GCal["Google Calendar"]
        MCP["MCP Server"]
        Sentry["Sentry"]
    end

    NextJS --> VAPI
    NextJS --> Retell
    NextJS --> Inspra
    NextJS --> Stripe
    NextJS --> Algolia
    NextJS --> GCal
    NextJS --> MCP
    NextJS --> Sentry
```

---

## 2. Multi-Tenancy Architecture

### Hierarchy

```mermaid
graph TD
    Platform["Platform (Genius365)"]
    Partner1["Partner / Agency"]
    Partner2["Partner / Agency"]
    WS1["Workspace A"]
    WS2["Workspace B"]
    WS3["Workspace C"]
    Agent1["AI Agent"]
    Agent2["AI Agent"]
    Campaign1["Campaign"]
    Call1["Conversation"]

    Platform --> Partner1
    Platform --> Partner2
    Partner1 --> WS1
    Partner1 --> WS2
    Partner2 --> WS3
    WS1 --> Agent1
    WS1 --> Agent2
    WS1 --> Campaign1
    Agent1 --> Call1
```

| Level | Model | Description |
|-------|-------|-------------|
| Platform | `Partner` (is_platform_partner=true) | The main Genius365 platform. Full access to all routes. |
| Partner / Agency | `Partner` | White-label agencies with custom domains, branding, and billing. |
| Workspace | `Workspace` | Client projects within a partner. Isolated agents, calls, and settings. |
| Agent | `AiAgent` | Individual AI voice agents (VAPI or Retell). |
| Campaign | `CallCampaign` | Outbound calling campaigns targeting lists of recipients. |
| Conversation | `Conversation` | Individual call records with transcripts, costs, and metadata. |

### White-Label System

Partners receive their own subdomain (e.g., `acme.genius365.app`) or custom domain. The `proxy.ts` file enforces route restrictions:

- **Platform partner**: Full access to all routes (marketing, auth, dashboard, admin).
- **White-label partners**: Restricted to `/pricing`, `/login`, `/signup`, `/w/*`, `/org/*`, `/select-workspace`, and associated API routes. Root `/` redirects to `/pricing`.

### Partner Resolution Flow

1. Request arrives at `proxy.ts`
2. Hostname extracted from `x-forwarded-host` or `host` header
3. Exact match attempted against `partner_domains` table
4. If no match, subdomain slug extracted and matched against `partners` table
5. Falls back to platform partner if no match found
6. Results cached in-memory for 60 seconds

---

## 3. Directory Structure

```
genius365/                          # Root workspace
├── genius365/                      # Main Next.js application
│   ├── app/                        # Next.js App Router (pages + API routes)
│   │   ├── (auth)/                 # Auth route group (login, signup, etc.)
│   │   ├── (marketing)/            # Marketing route group (partner requests)
│   │   ├── (public)/               # Public route group (pricing)
│   │   ├── w/[workspaceSlug]/      # Workspace dashboard routes
│   │   ├── org/                    # Organization/partner dashboard routes
│   │   ├── super-admin/            # Super admin panel routes
│   │   ├── api/                    # API route handlers (137 routes)
│   │   │   ├── w/[workspaceSlug]/  # Workspace-scoped API routes
│   │   │   ├── partner/            # Partner/org API routes
│   │   │   ├── webhooks/           # Webhook handlers (VAPI, Retell, Inspra, Stripe, MCP)
│   │   │   ├── auth/               # Authentication routes
│   │   │   ├── public/             # Public API routes
│   │   │   ├── cron/               # Cron job handlers
│   │   │   ├── super-admin/        # Super admin API routes
│   │   │   └── health/             # Health check endpoint
│   │   ├── layout.tsx              # Root layout
│   │   └── page.tsx                # Home/landing page
│   ├── components/                 # React components (~122 files)
│   │   ├── ui/                     # shadcn/ui primitives
│   │   ├── workspace/              # Workspace UI (agents, campaigns, calls)
│   │   ├── org/                    # Organization UI (integrations, telephony)
│   │   ├── auth/                   # Auth UI (login, MFA)
│   │   ├── agents/                 # Shared agent components
│   │   ├── billing/                # Billing components
│   │   ├── marketing/              # Marketing components
│   │   ├── pricing/                # Pricing calculator
│   │   ├── shared/                 # Shared components (pagination)
│   │   └── super-admin/            # Super admin UI
│   ├── lib/                        # Core libraries and utilities
│   │   ├── api/                    # API helpers, auth context, workspace auth
│   │   ├── integrations/           # Third-party integrations
│   │   │   ├── vapi/               # VAPI: agent sync, calls, batch-calls
│   │   │   ├── retell/             # Retell: agent sync, calls, phone numbers
│   │   │   ├── inspra/             # Inspra: agent sync, calls, native batch API
│   │   │   │   ├── agent/          # Agent CRUD, mapper, sync, response
│   │   │   │   ├── calls.ts        # Single call creation, logs, polling
│   │   │   │   ├── batch-calls.ts  # Native batch API (create/pause/resume/terminate)
│   │   │   │   ├── types.ts        # Inspra API type definitions
│   │   │   │   └── index.ts        # Barrel exports
│   │   │   ├── calendar/           # Google Calendar integration
│   │   │   ├── function_tools/     # Function tool registries (VAPI/Retell/Inspra)
│   │   │   ├── mcp/               # MCP server client
│   │   │   └── elevenlabs/         # ElevenLabs voice listing
│   │   ├── hooks/                  # React hooks (~50 files)
│   │   ├── billing/                # Usage tracking and billing logic
│   │   ├── campaigns/              # Campaign processing engine
│   │   ├── supabase/               # Supabase client and middleware
│   │   ├── prisma/                 # Prisma client singleton
│   │   ├── stripe/                 # Stripe payment processing
│   │   ├── email/                  # Email sending (Nodemailer + React Email)
│   │   ├── algolia/                # Algolia search client
│   │   ├── redis/                  # Upstash Redis with in-memory fallback
│   │   ├── cache/                  # Application caching layer
│   │   ├── rbac/                   # Role-based access control
│   │   ├── stores/                 # Zustand stores
│   │   ├── tools/                  # Tool registry and handlers
│   │   ├── partner/                # Partner provisioning
│   │   ├── providers/              # React Query provider
│   │   ├── utils/                  # Utility functions (timezones)
│   │   ├── generated/prisma/       # Generated Prisma client (gitignored)
│   │   ├── rate-limit.ts           # Rate limiting (574 lines, tiered)
│   │   ├── env.ts                  # Environment variable definitions
│   │   └── logger.ts               # Logging utility
│   ├── types/                      # TypeScript type definitions
│   │   ├── api.types.ts            # API schemas (Zod) and interfaces
│   │   ├── database.types.ts       # Database model types
│   │   ├── papaparse.d.ts          # PapaParse type augmentation
│   │   └── zod-to-openapi.d.ts     # Zod-to-OpenAPI type augmentation
│   ├── config/                     # Application configuration
│   │   ├── plans.ts                # Workspace plan definitions (Free/Pro/Agency)
│   │   └── site.ts                 # Site metadata and navigation
│   ├── context/                    # React context providers
│   │   ├── branding-context.tsx    # Partner branding context
│   │   └── theme-context.tsx       # Theme provider
│   ├── prisma/                     # Prisma schema and migrations
│   │   ├── schema.prisma           # Database schema (1452 lines)
│   │   └── migrations/             # Database migration files
│   ├── public/                     # Static assets
│   ├── proxy.ts                    # Route access control (Next.js 16 proxy)
│   ├── package.json                # Dependencies and scripts
│   ├── next.config.ts              # Next.js configuration (Sentry, headers)
│   ├── tsconfig.json               # TypeScript configuration
│   ├── vitest.config.ts            # Vitest test configuration
│   ├── eslint.config.mjs           # ESLint configuration
│   ├── postcss.config.mjs          # PostCSS configuration
│   ├── vercel.json                 # Vercel deployment (cron schedule)
│   ├── components.json             # shadcn/ui configuration
│   ├── sentry.client.config.ts     # Sentry client config
│   ├── sentry.server.config.ts     # Sentry server config
│   ├── sentry.edge.config.ts       # Sentry edge config
│   └── README.md                   # Project README
│
└── genius365-mcp-server/           # Separate MCP Server service
    ├── src/
    │   ├── index.ts                # Express server entry point
    │   ├── routes/mcp.ts           # MCP protocol endpoints (for Retell)
    │   ├── routes/api.ts           # Management API (for Next.js app)
    │   ├── registry/tool-registry.ts # In-memory tool storage
    │   ├── middleware/auth.ts       # API key authentication
    │   ├── executor/tool-executor.ts # Tool execution engine
    │   └── types/index.ts          # TypeScript interfaces
    ├── package.json                # Express, Helmet, Zod, UUID
    ├── tsconfig.json               # TypeScript config
    └── README.md                   # MCP server documentation
```

### File Statistics

| Type | Count |
|------|-------|
| TypeScript (`.ts`) | ~350 |
| React/TSX (`.tsx`) | ~200 |
| API Routes (`route.ts`) | 137 |
| Components | ~122 |
| React Hooks | ~50 |
| Pages (`page.tsx`) | 48 |
| Layouts (`layout.tsx`) | 7 |
| Test files | 6 |
| Prisma Models | 28 |
| Prisma Enums | 21 |

---

## 4. Database Schema (Prisma)

The database uses PostgreSQL via Supabase. Schema is defined in `prisma/schema.prisma` (1452 lines). Supabase manages the `auth` schema; Prisma manages the `public` schema only.

### Entity-Relationship Overview

```mermaid
erDiagram
    WhiteLabelVariant ||--o{ Partner : "plan tier"
    Partner ||--o{ PartnerDomain : "domains"
    Partner ||--o{ PartnerMember : "members"
    Partner ||--o{ Workspace : "workspaces"
    Partner ||--o{ PartnerInvitation : "invitations"
    Partner ||--o{ PartnerIntegration : "integrations"
    Partner ||--o{ SipTrunk : "sip trunks"
    Partner ||--o{ PhoneNumber : "phone numbers"
    Partner ||--o| BillingCredits : "credits"
    Partner ||--o{ WorkspaceSubscriptionPlan : "plans"
    Partner ||--o| GoogleCalendarCredential : "calendar creds"

    Workspace ||--o{ WorkspaceMember : "members"
    Workspace ||--o{ AiAgent : "agents"
    Workspace ||--o{ Conversation : "conversations"
    Workspace ||--o{ WorkspaceIntegrationAssignment : "integration assignments"
    Workspace ||--o| WorkspaceCredits : "credits"
    Workspace ||--o| WorkspaceSubscription : "subscription"

    AiAgent ||--o{ Conversation : "calls"
    AiAgent ||--o| AgentCalendarConfig : "calendar config"
    AiAgent ||--o{ Appointment : "appointments"
    AiAgent ||--o{ AgentKnowledgeDocument : "knowledge docs"

    PartnerIntegration ||--o{ WorkspaceIntegrationAssignment : "assignments"
    GoogleCalendarCredential ||--o{ AgentCalendarConfig : "agent calendars"

    User ||--o{ PartnerMember : "memberships"
    User ||--o{ AiAgent : "created agents"

    WorkspaceSubscriptionPlan ||--o{ WorkspaceSubscription : "subscriptions"
    BillingCredits ||--o{ CreditTransaction : "transactions"
    WorkspaceCredits ||--o{ WorkspaceCreditTransaction : "transactions"
```

### Enums

| Enum | Values | Table Mapping |
|------|--------|---------------|
| `AgentProvider` | `vapi`, `retell`, `inspra` | `agent_provider` |
| `VoiceProvider` | `elevenlabs`, `deepgram`, `azure`, `openai`, `cartesia` | `voice_provider` |
| `ModelProvider` | `openai`, `anthropic`, `google`, `groq` | `model_provider` |
| `TranscriberProvider` | `deepgram`, `assemblyai`, `openai` | `transcriber_provider` |
| `CallDirection` | `inbound`, `outbound` | `call_direction` |
| `CallStatus` | `initiated`, `ringing`, `in_progress`, `completed`, `failed`, `no_answer`, `busy`, `canceled` | `call_status` |
| `UserRole` | `org_owner`, `org_admin`, `org_member` | `user_role` |
| `UserStatus` | `pending_invitation`, `active`, `inactive`, `suspended` | `user_status` |
| `PartnerRequestStatus` | `pending`, `approved`, `rejected`, `provisioning` | `partner_request_status` |
| `ResourceType` | `voice_minutes`, `api_calls`, `storage_gb`, `tts_characters`, `llm_tokens`, `stt_minutes`, `phone_number_rental`, `sms_messages` | `resource_type` |
| `SyncStatus` | `not_synced`, `pending`, `synced`, `error` | `sync_status` |
| `AgentDirection` | `inbound`, `outbound` | `agent_direction` |
| `PhoneNumberStatus` | `available`, `assigned`, `pending`, `inactive`, `error` | `phone_number_status` |
| `PhoneNumberProvider` | `sip`, `vapi`, `retell`, `twilio`, `inspra` | `phone_number_provider` |
| `LeadStatus` | `new`, `contacted`, `qualified`, `converted`, `lost`, `nurturing` | `lead_status` |
| `LeadSource` | `voice_agent`, `manual`, `import`, `api`, `webhook` | `lead_source` |
| `KnowledgeDocumentType` | `document`, `faq`, `product_info`, `policy`, `script`, `other` | `knowledge_document_type` |
| `KnowledgeDocumentStatus` | `draft`, `processing`, `active`, `archived`, `error` | `knowledge_document_status` |
| `AppointmentStatus` | `scheduled`, `cancelled`, `rescheduled`, `completed`, `no_show` | `appointment_status` |
| `AppointmentType` | `book`, `reschedule`, `cancel` | `appointment_type` |
| `CreditTransactionType` | `topup`, `usage`, `refund`, `adjustment` | `credit_transaction_type` |
| `WorkspaceSubscriptionStatus` | `active`, `past_due`, `canceled`, `incomplete`, `trialing`, `paused` | `workspace_subscription_status` |
| `BillingType` | `prepaid`, `postpaid` | `billing_type` |

### Models

#### Core Models

**`WhiteLabelVariant`** (`white_label_variants`) - Super-admin-managed plan tiers for agencies.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key |
| `slug` | String(50) | Unique URL-friendly identifier |
| `name` | String(100) | Display name |
| `description` | String? | Plan description |
| `monthlyPriceCents` | Int | Price in cents (default 0) |
| `stripeProductId` | String? | Stripe product ID |
| `stripePriceId` | String? | Stripe price ID |
| `maxWorkspaces` | Int | Max workspaces allowed (-1 = unlimited) |
| `isActive` | Boolean | Whether this variant is active |
| `sortOrder` | Int | Display ordering |

**`Partner`** (`partners`) - Top-level organization / agency.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key |
| `name` | String | Organization name |
| `slug` | String | Unique URL slug |
| `branding` | JSON | Logo, colors, company name |
| `planTier` | String | `"platform"` or `"partner"` |
| `features` | JSON | Feature flags (api_access, white_label, custom_domain) |
| `resourceLimits` | JSON | Max workspaces, users, agents |
| `stripeCustomerId` | String? | Stripe customer ID |
| `stripeSubscriptionId` | String? | Stripe subscription ID |
| `subscriptionStatus` | String | Subscription status |
| `isPlatformPartner` | Boolean | True for the main Genius365 platform |
| `isBillingExempt` | Boolean | Exempt from platform billing |
| `whiteLabelVariantId` | UUID? | FK to WhiteLabelVariant |
| `requestId` | UUID? | FK to originating PartnerRequest |

Relations: `domains`, `members`, `workspaces`, `invitations`, `integrations`, `sipTrunks`, `phoneNumbers`, `billingCredits`, `subscriptionPlans`, `googleCalendarCredential`

**`Workspace`** (`workspaces`) - Projects within a Partner.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key |
| `partnerId` | UUID | FK to Partner |
| `name` | String | Workspace name |
| `slug` | String | URL slug (unique per partner) |
| `description` | String? | Description |
| `resourceLimits` | JSON | Max users, agents, minutes |
| `settings` | JSON | Workspace settings |
| `currentMonthMinutes` | Decimal | Minutes used this month |
| `currentMonthCost` | Decimal | Cost this month |
| `status` | String | `"active"` or other |
| `isBillingExempt` | Boolean | Exempt from billing |
| `perMinuteRateCents` | Int | Inherited from partner (default $0.15) |

Relations: `partner`, `members`, `invitations`, `agents`, `conversations`, `integrationAssignments`, `workspaceCredits`, `subscription`

**`AiAgent`** (`ai_agents`) - AI voice agents.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key |
| `workspaceId` | UUID? | FK to Workspace |
| `name` | String | Agent name |
| `description` | String? | Description |
| `provider` | AgentProvider | `vapi`, `retell`, or `inspra` |
| `voiceProvider` | VoiceProvider? | Voice synthesis provider |
| `modelProvider` | ModelProvider? | LLM provider |
| `transcriberProvider` | TranscriberProvider? | Speech-to-text provider |
| `config` | JSON | Full agent configuration (prompt, voice, model, tools, etc.) |
| `externalAgentId` | String? | ID in provider system (VAPI/Retell) |
| `syncStatus` | String | `not_synced`, `pending`, `synced`, `error` |
| `agentDirection` | AgentDirection | `inbound` or `outbound` |
| `assignedPhoneNumberId` | UUID? | FK to PhoneNumber |
| `totalConversations` | Int | Aggregate call count |
| `totalMinutes` | Decimal | Aggregate minutes |
| `totalCost` | Decimal | Aggregate cost |

Relations: `workspace`, `creator`, `conversations`, `leads`, `knowledgeDocuments`, `calendarConfig`, `appointments`, `assignedPhoneNumbers`

**`Conversation`** (`conversations`) - Call records.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key |
| `workspaceId` | UUID? | FK to Workspace |
| `agentId` | UUID? | FK to AiAgent |
| `externalId` | String? | Provider call ID |
| `direction` | CallDirection | `inbound` or `outbound` |
| `status` | CallStatus | Call status enum |
| `phoneNumber` | String? | Caller/callee phone number |
| `durationSeconds` | Int | Call duration |
| `recordingUrl` | String? | URL to recording |
| `transcript` | String? | Full transcript text |
| `summary` | String? | AI-generated summary |
| `sentiment` | String? | Sentiment analysis result |
| `totalCost` | Decimal | Provider cost (internal tracking) |
| `costBreakdown` | JSON | Detailed cost breakdown |
| `requiresFollowUp` | Boolean | Flagged for follow-up |

Relations: `workspace`, `agent`, `followUpUser`, `usageTracking`, `appointments`

**`User`** (`users`) - User profiles linked to Supabase Auth.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | PK, references auth.users(id) |
| `email` | String | Email address |
| `firstName` | String? | First name |
| `lastName` | String? | Last name |
| `role` | UserRole | `org_owner`, `org_admin`, `org_member` |
| `status` | UserStatus | `active`, `inactive`, etc. |

Relations: `partnerMembers`, `createdAgents`, `followedUpConversations`, `createdDocuments`, `assignedLeads`, `createdIntegrations`

**`SuperAdmin`** (`super_admin`) - Super admin users (separate from regular User model).

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | PK, references auth.users(id) |
| `email` | String | Unique email |
| `firstName` | String? | First name |
| `lastName` | String? | Last name |

#### Membership Models

**`PartnerMember`** (`partner_members`) - Links users to partners. Fields: `partnerId`, `userId`, `role` (owner/admin/member). Unique on `[partnerId, userId]`.

**`WorkspaceMember`** (`workspace_members`) - Links users to workspaces. Fields: `workspaceId`, `userId`, `role` (owner/admin/member/viewer). Unique on `[workspaceId, userId]`.

**`PartnerInvitation`** (`partner_invitations`) - Pending partner invitations with token, expiry (7 days), and status.

**`WorkspaceInvitation`** (`workspace_invitations`) - Pending workspace invitations with token, expiry (7 days), and status.

#### Integration Models

**`PartnerIntegration`** (`partner_integrations`) - Org-level API keys for VAPI/Retell/Inspra/Algolia/ElevenLabs.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key |
| `partnerId` | UUID | FK to Partner |
| `provider` | String(50) | `vapi`, `retell`, `inspra`, `algolia`, `elevenlabs`, `google_calendar` |
| `name` | String(255) | Display name (e.g., "Production VAPI") |
| `apiKeys` | JSON | `{ default_secret_key, default_public_key, additional_keys }` |
| `isDefault` | Boolean | Auto-assigned to new workspaces |
| `isActive` | Boolean | Whether active |

Relations: `partner`, `creator`, `assignments`

**`WorkspaceIntegrationAssignment`** (`workspace_integration_assignments`) - Links org-level integrations to workspaces. Unique on `[workspaceId, provider]`.

**`WorkspaceIntegration`** (`workspace_integrations`) - **DEPRECATED** (sunset 2026-06-01). Legacy workspace-level API key storage. Use `PartnerIntegration` + `WorkspaceIntegrationAssignment` instead.

#### Campaign & Telephony Models

**`PartnerRequest`** (`partner_requests`) - White-label onboarding requests. Fields: `status`, `companyName`, `contactEmail`, `desiredSubdomain`, `customDomain`, `businessDescription`, `selectedPlan`, `assignedWhiteLabelVariantId`.

**`PartnerDomain`** (`partner_domains`) - Hostname-to-partner mapping for white-label domains. Fields: `partnerId`, `hostname` (unique), `isPrimary`, `verifiedAt`.

**`SipTrunk`** (`sip_trunks`) - Partner-level SIP trunk configuration for telephony. Fields: `sipServer`, `sipPort`, `sipUsername`, `sipPassword`, `isActive`, `isDefault`.

**`PhoneNumber`** (`phone_numbers`) - Partner-level phone number inventory.

| Field | Type | Description |
|-------|------|-------------|
| `phoneNumber` | String(50) | The phone number |
| `phoneNumberE164` | String? | E.164 format |
| `provider` | PhoneNumberProvider | `sip`, `vapi`, `retell`, `twilio` |
| `status` | PhoneNumberStatus | `available`, `assigned`, etc. |
| `assignedAgentId` | UUID? | FK to AiAgent |
| `assignedWorkspaceId` | UUID? | FK to Workspace |
| `sipTrunkIdRef` | UUID? | FK to SipTrunk |

#### Calendar Models

**`GoogleCalendarCredential`** (`google_calendar_credentials`) - Partner-level Google Calendar OAuth credentials. Fields: `clientId`, `clientSecret`, `refreshToken`, `accessToken`, `googleEmail`, `scopes`.

**`AgentCalendarConfig`** (`agent_calendar_configs`) - Per-agent calendar settings.

| Field | Type | Description |
|-------|------|-------------|
| `agentId` | UUID | FK to AiAgent (unique) |
| `googleCredentialId` | UUID | FK to GoogleCalendarCredential |
| `calendarId` | String | Google Calendar ID |
| `timezone` | String | IANA timezone |
| `slotDurationMinutes` | Int | Default 30 |
| `preferredDays` | String[] | Default Mon-Fri |
| `preferredHoursStart` | String | Default "09:00" |
| `preferredHoursEnd` | String | Default "17:00" |
| `minNoticeHours` | Int | Minimum booking notice |
| `maxAdvanceDays` | Int | Maximum advance booking |

**`Appointment`** (`appointments`) - Calendar appointments booked via AI agents.

| Field | Type | Description |
|-------|------|-------------|
| `appointmentType` | AppointmentType | `book`, `reschedule`, `cancel` |
| `status` | AppointmentStatus | `scheduled`, `cancelled`, `completed`, etc. |
| `scheduledStart` | DateTime | Start time |
| `scheduledEnd` | DateTime | End time |
| `attendeeName` | String | Attendee name |
| `attendeeEmail` | String | Attendee email |
| `googleEventId` | String? | Google Calendar event ID |

#### Knowledge & Leads

**`KnowledgeDocument`** (`knowledge_documents`) - Knowledge base documents for AI agents. Fields: `title`, `content`, `documentType`, `status`, `tags`, `fileUrl`, `fileSizeBytes`, `embeddingStatus`.

**`AgentKnowledgeDocument`** (`agent_knowledge_documents`) - Many-to-many junction between agents and knowledge documents.

**`Lead`** (`leads`) - Leads captured from voice interactions. Fields: `firstName`, `lastName`, `email`, `phone`, `company`, `status`, `source`, `score`, `agentId`.

#### Billing Models

**`BillingCredits`** (`billing_credits`) - Partner-level credit balance. Fields: `balanceCents`, `lowBalanceThresholdCents`, `perMinuteRateCents` (canonical pricing rate, propagated to workspaces via DB trigger).

**`CreditTransaction`** (`credit_transactions`) - Credit transaction log. Fields: `type` (topup/usage/refund/adjustment), `amountCents`, `balanceAfterCents`, `stripePaymentIntentId`.

**`WorkspaceCredits`** (`workspace_credits`) - Workspace-level credit balance. Fields: `balanceCents`, `lowBalanceThresholdCents`.

**`WorkspaceCreditTransaction`** (`workspace_credit_transactions`) - Workspace credit transaction log.

**`WorkspaceSubscriptionPlan`** (`workspace_subscription_plans`) - Partner-defined subscription plans for their workspaces. Fields: `name`, `monthlyPriceCents`, `includedMinutes`, `overageRateCents`, `billingType` (prepaid/postpaid), `maxAgents`, `stripeProductId`.

**`WorkspaceSubscription`** (`workspace_subscriptions`) - Active subscriptions. Fields: `workspaceId`, `planId`, `status`, `minutesUsedThisPeriod`, `overageChargesCents`, `stripeSubscriptionId`.

#### Other Models

**`UsageTracking`** (`usage_tracking`) - Granular usage records. Fields: `resourceType`, `quantity`, `unitCost`, `totalCost`, `billingPeriod`.

**`AuditLog`** (`audit_log`) - System-wide audit trail. Fields: `userId`, `partnerId`, `workspaceId`, `action`, `entityType`, `entityId`, `oldValues`, `newValues`, `ipAddress`.

---

## 5. API Routes

The application has **137 API route handlers** organized by domain. All routes use the Next.js App Router `route.ts` convention.

### Workspace Routes (`/api/w/[workspaceSlug]/...`)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/w/[workspaceSlug]/agents` | List workspace agents |
| POST | `/api/w/[workspaceSlug]/agents` | Create new agent |
| GET | `/api/w/[workspaceSlug]/agents/[id]` | Get agent details |
| PATCH | `/api/w/[workspaceSlug]/agents/[id]` | Update agent |
| DELETE | `/api/w/[workspaceSlug]/agents/[id]` | Delete agent |
| POST | `/api/w/[workspaceSlug]/agents/[id]/outbound-call` | Make outbound call |
| POST | `/api/w/[workspaceSlug]/agents/[id]/calendar/setup` | Setup calendar for agent |
| GET | `/api/w/[workspaceSlug]/agents/[id]/calendar` | Get calendar config |
| GET | `/api/w/[workspaceSlug]/agents/[id]/calendar/availability` | Get available slots |
| GET | `/api/w/[workspaceSlug]/agents/[id]/calendar/appointments` | List appointments |
| PATCH | `/api/w/[workspaceSlug]/agents/[id]/calendar/appointments/[appointmentId]` | Update appointment |
| GET | `/api/w/[workspaceSlug]/agents/webhook-status` | Check webhook configuration |
| POST | `/api/w/[workspaceSlug]/agents/resync-webhooks` | Re-sync agent webhooks |
| GET | `/api/w/[workspaceSlug]/campaigns` | List campaigns |
| POST | `/api/w/[workspaceSlug]/campaigns` | Create campaign |
| GET | `/api/w/[workspaceSlug]/campaigns/[id]` | Get campaign details |
| PATCH | `/api/w/[workspaceSlug]/campaigns/[id]` | Update campaign |
| DELETE | `/api/w/[workspaceSlug]/campaigns/[id]` | Delete campaign |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/start` | Start campaign immediately |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/start-scalable` | Start with scalable processing |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/start-optimized` | Start with optimized batching |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/terminate` | Terminate running campaign |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/cleanup` | Clean up stuck campaign |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/process-calls` | Process campaign calls |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/process-chunk` | Process campaign chunk |
| GET | `/api/w/[workspaceSlug]/campaigns/[id]/recipients` | List campaign recipients |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/recipients` | Add recipients |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/recipients/import-optimized` | Optimized CSV import |
| POST | `/api/w/[workspaceSlug]/campaigns/[id]/test-call` | Make test call |
| GET | `/api/w/[workspaceSlug]/campaigns/draft` | Get draft campaigns |
| POST | `/api/w/[workspaceSlug]/campaigns/draft/create` | Create draft |
| POST | `/api/w/[workspaceSlug]/campaigns/process-stuck` | Process stuck campaigns |
| GET | `/api/w/[workspaceSlug]/calls` | List calls |
| GET | `/api/w/[workspaceSlug]/calls/search` | Search calls (Algolia) |
| POST | `/api/w/[workspaceSlug]/calls/ingest` | Ingest call data from provider |
| POST | `/api/w/[workspaceSlug]/calls/resync-algolia` | Re-sync Algolia index |
| POST | `/api/w/[workspaceSlug]/calls/clear-algolia` | Clear Algolia index |
| GET | `/api/w/[workspaceSlug]/dashboard/stats` | Dashboard statistics |
| GET | `/api/w/[workspaceSlug]/dashboard/charts` | Dashboard chart data |
| GET | `/api/w/[workspaceSlug]/analytics` | Workspace analytics |
| GET | `/api/w/[workspaceSlug]/settings` | Get workspace settings |
| PATCH | `/api/w/[workspaceSlug]/settings` | Update workspace settings |
| GET | `/api/w/[workspaceSlug]/limits` | Get workspace resource limits |
| GET | `/api/w/[workspaceSlug]/calendars` | List connected calendars |
| GET | `/api/w/[workspaceSlug]/voices/elevenlabs` | List ElevenLabs voices |
| GET | `/api/w/[workspaceSlug]/voices/retell` | List Retell voices |
| GET | `/api/w/[workspaceSlug]/outbound-config/[provider]` | Get outbound config |
| GET | `/api/w/[workspaceSlug]/phone-numbers/available` | List available phone numbers |
| GET | `/api/w/[workspaceSlug]/assigned-integration/[provider]` | Get assigned integration |
| GET | `/api/w/[workspaceSlug]/integrations` | List integrations (deprecated) |
| POST | `/api/w/[workspaceSlug]/integrations` | Create integration (deprecated) |
| GET | `/api/w/[workspaceSlug]/integrations/[provider]` | Get integration (deprecated) |
| PATCH | `/api/w/[workspaceSlug]/integrations/[provider]` | Update integration (deprecated) |
| DELETE | `/api/w/[workspaceSlug]/integrations/[provider]` | Delete integration (deprecated) |
| GET | `/api/w/[workspaceSlug]/integrations/algolia-search-config` | Get Algolia config |

### Partner/Organization Routes (`/api/partner/...`)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/partner` | Get current partner details |
| PATCH | `/api/partner` | Update partner settings/branding |
| GET | `/api/partner/integrations` | List org-level integrations |
| POST | `/api/partner/integrations` | Create org-level integration |
| GET | `/api/partner/integrations/[id]` | Get integration details |
| PATCH | `/api/partner/integrations/[id]` | Update integration |
| DELETE | `/api/partner/integrations/[id]` | Delete integration |
| POST | `/api/partner/integrations/[id]/set-default` | Set as default integration |
| GET | `/api/partner/workspaces/[id]/integrations` | Get workspace integration assignments |
| POST | `/api/partner/workspaces/[id]/integrations` | Assign integration to workspace |
| DELETE | `/api/partner/workspaces/[id]/integrations/[provider]` | Remove integration assignment |
| GET | `/api/partner/pricing` | Get partner pricing info |
| GET | `/api/partner/google-credentials` | List Google Calendar credentials |
| POST | `/api/partner/google-credentials` | Create Google Calendar credentials |
| GET | `/api/partner/google-credentials/[id]` | Get credential details |
| PATCH | `/api/partner/google-credentials/[id]` | Update credentials |
| DELETE | `/api/partner/google-credentials/[id]` | Delete credentials |
| GET | `/api/partner/google-credentials/status` | Check credential status |
| GET | `/api/partner/subscription-plans` | List subscription plans |
| POST | `/api/partner/subscription-plans` | Create subscription plan |
| GET | `/api/partner/telephony/sip-trunks` | List SIP trunks |
| POST | `/api/partner/telephony/sip-trunks` | Create SIP trunk |
| GET | `/api/partner/telephony/phone-numbers` | List phone numbers |
| POST | `/api/partner/telephony/phone-numbers` | Add phone number |
| POST | `/api/partner/telephony/phone-numbers/[id]/sync` | Sync phone number with provider |

### Webhook Routes (`/api/webhooks/...`)

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/webhooks/w/[workspaceId]/vapi` | VAPI call event webhook (workspace-scoped) |
| POST | `/api/webhooks/w/[workspaceId]/retell` | Retell call event webhook (workspace-scoped) |
| POST | `/api/webhooks/w/[workspaceId]/inspra` | Inspra call event webhook (workspace-scoped) |
| POST | `/api/webhooks/vapi` | VAPI webhook (global) |
| POST | `/api/webhooks/retell` | Retell webhook (global) |
| POST | `/api/webhooks/inspra` | Inspra webhook (global, auto-routes to workspace handler) |
| POST | `/api/webhooks/stripe` | Stripe payment event webhook |
| POST | `/api/webhooks/mcp/execute` | MCP tool execution webhook |

### Auth Routes (`/api/auth/...`)

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/auth/signup` | User signup |
| POST | `/api/auth/mfa` | MFA enrollment/verification |
| GET | `/api/auth/google-calendar/authorize` | Google Calendar OAuth initiation |
| GET | `/api/auth/google-calendar/callback` | Google Calendar OAuth callback |

### Cron Routes (`/api/cron/...`)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/cron/master` | Master cron coordinator (daily at midnight via Vercel) |
| POST | `/api/cron/process-campaigns` | Process campaign queue chunks |

### Public Routes (`/api/public/...`)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/public/pricing` | Public pricing information |
| POST | `/api/public/pricing/calculator` | Pricing calculator |
| GET | `/api/public/white-label-plans` | White-label plan listing |
| POST | `/api/public/agency-checkout` | Agency checkout session |

### Super Admin Routes (`/api/super-admin/...`)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/super-admin/white-label-variants` | List white-label variants |
| POST | `/api/super-admin/white-label-variants` | Create variant |
| GET | `/api/super-admin/white-label-variants/[id]` | Get variant |
| PATCH | `/api/super-admin/white-label-variants/[id]` | Update variant |
| DELETE | `/api/super-admin/white-label-variants/[id]` | Delete variant |
| GET | `/api/super-admin/partner-requests/[id]` | Get partner request |
| PATCH | `/api/super-admin/partner-requests/[id]` | Approve/reject request |

### Other Routes

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/health` | Health check (DB + Redis connectivity) |
| GET | `/api/docs` | API documentation |
| GET | `/api/workspaces` | List user's workspaces |
| POST | `/api/workspaces` | Create workspace |
| POST | `/api/partner-requests` | Submit partner request |
| GET | `/api/mcp/agents/[agentId]/tools` | List MCP tools for agent |
| POST | `/api/mcp/agents/[agentId]/tools` | Register MCP tools |
| POST | `/api/tools/book-appointment` | Book appointment endpoint |

---

## 6. Frontend Pages

### Layouts (7 files)

| File | Route | Description |
|------|-------|-------------|
| `app/layout.tsx` | `/` | Root layout (theme, query provider, global styles) |
| `app/(auth)/layout.tsx` | `/login`, `/signup`, etc. | Auth page layout |
| `app/(marketing)/layout.tsx` | `/request-partner` | Marketing page layout |
| `app/(public)/layout.tsx` | `/pricing` | Public page layout |
| `app/org/layout.tsx` | `/org/*` | Organization dashboard layout |
| `app/super-admin/(dashboard)/layout.tsx` | `/super-admin/*` | Super admin layout |
| `app/w/[workspaceSlug]/layout.tsx` | `/w/*` | Workspace dashboard layout |

### Pages (48 files)

#### Auth Pages

| Route | File | Description |
|-------|------|-------------|
| `/login` | `(auth)/login/page.tsx` | Login page |
| `/signup` | `(auth)/signup/page.tsx` | Signup page |
| `/forgot-password` | `(auth)/forgot-password/page.tsx` | Password reset request |
| `/reset-password` | `(auth)/reset-password/page.tsx` | Password reset form |

#### Marketing Pages

| Route | File | Description |
|-------|------|-------------|
| `/request-partner` | `(marketing)/request-partner/page.tsx` | Partner/agency application |

#### Public Pages

| Route | File | Description |
|-------|------|-------------|
| `/pricing` | `(public)/pricing/page.tsx` | Pricing page (partner-aware) |

#### Workspace Pages (`/w/[workspaceSlug]/...`)

| Route | File | Description |
|-------|------|-------------|
| `/w/[slug]/dashboard` | `dashboard/page.tsx` | Workspace dashboard with stats and charts |
| `/w/[slug]/agents` | `agents/page.tsx` | Agent listing |
| `/w/[slug]/agents/new` | `agents/new/page.tsx` | Create new agent wizard |
| `/w/[slug]/agents/[id]` | `agents/[id]/page.tsx` | Agent details/edit |
| `/w/[slug]/agents/[id]/appointments` | `agents/[id]/appointments/page.tsx` | Agent appointments |
| `/w/[slug]/campaigns` | `campaigns/page.tsx` | Campaign listing |
| `/w/[slug]/campaigns/new` | `campaigns/new/page.tsx` | Create campaign wizard |
| `/w/[slug]/campaigns/[id]` | `campaigns/[id]/page.tsx` | Campaign details/live dashboard |
| `/w/[slug]/calls` | `calls/page.tsx` | Call history |
| `/w/[slug]/calls/[callId]` | `calls/[callId]/page.tsx` | Call detail (transcript, recording) |
| `/w/[slug]/conversations` | `conversations/page.tsx` | Conversation listing |
| `/w/[slug]/analytics` | `analytics/page.tsx` | Workspace analytics |
| `/w/[slug]/knowledge-base` | `knowledge-base/page.tsx` | Knowledge base management |
| `/w/[slug]/members` | `members/page.tsx` | Team member management |
| `/w/[slug]/billing` | `billing/page.tsx` | Workspace billing |
| `/w/[slug]/settings` | `settings/page.tsx` | Workspace settings |

#### Organization Pages (`/org/...`)

| Route | File | Description |
|-------|------|-------------|
| `/org` | `org/page.tsx` | Organization dashboard |
| `/org/integrations` | `org/integrations/page.tsx` | API key management |
| `/org/telephony` | `org/telephony/page.tsx` | SIP trunks and phone numbers |
| `/org/plans` | `org/plans/page.tsx` | Subscription plan management |
| `/org/invitations` | `org/invitations/page.tsx` | Pending invitations |
| `/org/billing` | `org/billing/page.tsx` | Organization billing |
| `/org/settings` | `org/settings/page.tsx` | Organization settings |

#### Super Admin Pages (`/super-admin/...`)

| Route | File | Description |
|-------|------|-------------|
| `/super-admin/login` | `super-admin/login/page.tsx` | Super admin login |
| `/super-admin` | `(dashboard)/page.tsx` | Admin dashboard |
| `/super-admin/partners` | `(dashboard)/partners/page.tsx` | Partner listing |
| `/super-admin/partners/[id]` | `(dashboard)/partners/[id]/page.tsx` | Partner details |
| `/super-admin/partner-requests` | `(dashboard)/partner-requests/page.tsx` | Partner request listing |
| `/super-admin/partner-requests/[id]` | `(dashboard)/partner-requests/[id]/page.tsx` | Request details |
| `/super-admin/plans` | `(dashboard)/plans/page.tsx` | Plan management |
| `/super-admin/variants` | `(dashboard)/variants/page.tsx` | White-label variant management |
| `/super-admin/billing` | `(dashboard)/billing/page.tsx` | Platform billing |

#### Other Pages

| Route | File | Description |
|-------|------|-------------|
| `/` | `page.tsx` | Home/landing page |
| `/select-workspace` | `select-workspace/page.tsx` | Workspace picker |
| `/setup-profile` | `setup-profile/page.tsx` | Profile setup on first login |
| `/workspace-onboarding` | `workspace-onboarding/page.tsx` | New workspace onboarding |
| `/accept-partner-invitation` | `accept-partner-invitation/page.tsx` | Accept partner invitation |
| `/accept-workspace-invitation` | `accept-workspace-invitation/page.tsx` | Accept workspace invitation |
| `/agency-checkout` | `agency-checkout/page.tsx` | Agency checkout flow |
| `/agency-checkout/success` | `agency-checkout/success/page.tsx` | Checkout success |
| `/docs` | `docs/page.tsx` | API documentation |

---

## 7. Components

### `components/ui/` - shadcn/ui Primitives

| File | Description |
|------|-------------|
| `calendar.tsx` | Date picker calendar |
| `popover.tsx` | Popover overlay |
| `radio-group.tsx` | Radio button group |
| `skeleton.tsx` | Loading skeleton |
| `skip-link.tsx` | Accessibility skip link |
| `slider.tsx` | Range slider |
| `theme-toggle.tsx` | Dark/light mode toggle |
| `visually-hidden.tsx` | Screen-reader-only text |

### `components/workspace/` - Workspace Layout

| File | Description |
|------|-------------|
| `workspace-dashboard-layout.tsx` | Main workspace layout wrapper |
| `workspace-sidebar.tsx` | Navigation sidebar |
| `workspace-mobile-sidebar.tsx` | Mobile navigation |
| `workspace-header.tsx` | Top header bar |
| `workspace-selector.tsx` | Workspace switcher dropdown |
| `create-workspace-form.tsx` | Workspace creation form |

### `components/workspace/agents/` - Agent Management

| File | Description |
|------|-------------|
| `agent-wizard.tsx` | Multi-step agent creation wizard |
| `workspace-agent-form.tsx` | Agent edit form |
| `workspace-agent-card.tsx` | Agent card in listing |
| `system-prompt-editor.tsx` | System prompt textarea with variable support |
| `function-tool-editor.tsx` | Function tool configuration UI |
| `calendar-config.tsx` | Calendar integration settings |
| `calendar-tool-config.tsx` | Calendar tool configuration |
| `appointments-list.tsx` | Appointment listing |
| `agent-custom-variables-section.tsx` | Custom variable management |

### `components/workspace/campaigns/` - Campaign Management

| File | Description |
|------|-------------|
| `campaign-wizard-optimized.tsx` | Multi-step campaign creation wizard |
| `campaign-wizard-dynamic.tsx` | Dynamic campaign wizard variant |
| `campaign-card.tsx` | Campaign card in listing |
| `campaign-live-dashboard.tsx` | Real-time campaign monitoring |
| `campaign-analytics.tsx` | Campaign performance analytics |
| `campaign-hero-stats.tsx` | Hero stats section |
| `campaign-stats-card.tsx` | Individual stat card |
| `campaign-progress-ring.tsx` | Circular progress indicator |
| `campaign-status-badge.tsx` | Status badge (running, paused, etc.) |
| `campaign-activity-feed.tsx` | Real-time activity log |
| `campaign-action-overlay.tsx` | Campaign action buttons overlay |
| `campaign-empty-state.tsx` | Empty state for no campaigns |
| `campaign-loading.tsx` | Loading state |
| `campaign-toast.tsx` | Campaign toast notifications |
| `import-recipients-dialog.tsx` | CSV import dialog |
| `wizard-draft-card.tsx` | Draft campaign card |
| `webhook-status-alert.tsx` | Webhook configuration alert |
| `index.ts` | Barrel exports |
| `steps/step-details.tsx` | Wizard step: campaign details |
| `steps/step-import.tsx` | Wizard step: recipient import |
| `steps/step-variables.tsx` | Wizard step: variable mapping |
| `steps/step-schedule.tsx` | Wizard step: scheduling |
| `steps/step-review.tsx` | Wizard step: review and confirm |

### `components/workspace/calls/` - Call Management

| File | Description |
|------|-------------|
| `transcript-player.tsx` | Call transcript viewer with audio playback |
| `algolia-search-panel.tsx` | Algolia-powered call search |
| `algolia-search-box.tsx` | Search input for Algolia |
| `algolia-benefits-banner.tsx` | Banner promoting Algolia setup |
| `fallback-search-panel.tsx` | Fallback search when Algolia not configured |

### `components/workspace/settings/` and `components/workspace/integrations/`

| File | Description |
|------|-------------|
| `settings/custom-variables-section.tsx` | Workspace-level custom variables |
| `integrations/connect-integartion-dialog.tsx` | Legacy integration dialog (deprecated, shows migration banner) |

### `components/org/` - Organization

| File | Description |
|------|-------------|
| `org-dashboard-layout.tsx` | Organization dashboard layout |
| `integrations/add-integration-dialog.tsx` | Add new org-level integration |
| `integrations/manage-integration-dialog.tsx` | Edit/manage existing integration |
| `integrations/workspace-integrations-dialog.tsx` | Assign integrations to workspaces |
| `integrations/google-account-switch-dialog.tsx` | Switch Google account |
| `telephony/phone-number-dialog.tsx` | Phone number management dialog |
| `telephony/sip-trunk-dialog.tsx` | SIP trunk configuration dialog |

### `components/auth/` - Authentication

| File | Description |
|------|-------------|
| `auth-layout-client.tsx` | Client-side auth layout wrapper |
| `mfa-challenge.tsx` | MFA verification UI |
| `mfa-enrollment.tsx` | MFA setup/enrollment UI |
| `dev-reset-password-panel.tsx` | Dev-only password reset tool |

### `components/agents/` - Shared Agent Components

| File | Description |
|------|-------------|
| `agent-card.tsx` | Reusable agent card component |
| `test-call-modal.tsx` | In-browser test call modal (VAPI/Retell web SDK) |
| `test-outbound-call-modal.tsx` | Outbound test call modal |

### Other Component Directories

| Directory | Files | Description |
|-----------|-------|-------------|
| `components/billing/` | `change-plan-dialog.tsx` | Plan change dialog |
| `components/marketing/` | `partner-request-form.tsx` | Agency application form |
| `components/pricing/` | `call-cost-calculator.tsx` | Interactive pricing calculator |
| `components/shared/` | `data-pagination.tsx` | Reusable pagination component |
| `components/super-admin/` | `approve-partner-dialog.tsx`, `edit-partner-request-dialog.tsx`, `sidebar.tsx`, `super-admin-layout-client.tsx` | Super admin UI components |

---

## 8. React Hooks

All hooks are in `lib/hooks/` and follow React Query patterns for data fetching.

### Workspace Data Hooks

| Hook | Description |
|------|-------------|
| `use-workspace-stats.ts` | Dashboard stats (total calls, minutes, agents) |
| `use-workspace-agents.ts` | Agent CRUD operations |
| `use-workspace-calls.ts` | Call listing and filtering |
| `use-workspace-conversations.ts` | Conversation data with pagination |
| `use-workspace-analytics.ts` | Analytics data queries |
| `use-workspace-settings.ts` | Workspace settings CRUD |
| `use-workspace-members.ts` | Member management (invite, remove, update role) |
| `use-workspace-limits.ts` | Resource limits and usage |
| `use-workspace-knowledge-base.ts` | Knowledge document CRUD |

### Campaign Hooks

| Hook | Description |
|------|-------------|
| `use-campaigns.ts` | Campaign CRUD and listing |
| `use-campaign-draft.ts` | Draft campaign management |
| `use-campaign-polling.ts` | Poll for campaign status updates |
| `use-campaign-progress.ts` | Real-time campaign progress tracking |
| `use-realtime-campaign.ts` | Supabase realtime campaign updates |

### Billing Hooks

| Hook | Description |
|------|-------------|
| `use-billing.ts` | Billing data and usage |
| `use-workspace-credits.ts` | Workspace credit balance |
| `use-workspace-paywall.ts` | Paywall enforcement checks |
| `use-workspace-subscription.ts` | Subscription status and plan |
| `use-subscription-plans.ts` | Available subscription plans |

### Partner/Organization Hooks

| Hook | Description |
|------|-------------|
| `use-partner.ts` | Current partner data |
| `use-partner-auth.ts` | Partner authentication context |
| `use-partner-team.ts` | Partner team management |
| `use-partner-workspaces.ts` | Partner workspace listing |
| `use-partner-integrations.tsx` | Org-level integration CRUD |
| `use-partner-dashboard-stats.ts` | Partner dashboard statistics |
| `use-partner-requests.ts` | Partner request management |

### Voice/Call Hooks

| Hook | Description |
|------|-------------|
| `use-web-call/vapi.ts` | VAPI web SDK call management |
| `use-web-call/retell.ts` | Retell web SDK call management |
| `use-web-call/suppress-sdk-errors.ts` | SDK error suppression |
| `use-realtime-call-status.ts` | Real-time call status via Supabase |
| `use-outbound-call-validation.tsx` | Outbound call precondition checks |
| `use-test-call-validations.tsx` | Test call validation logic |
| `use-retell-voices.ts` | Retell voice listing |
| `use-elevenlabs-voices.ts` | ElevenLabs voice listing |
| `use-webhook-status.ts` | Webhook configuration status |

### Other Hooks

| Hook | Description |
|------|-------------|
| `use-algolia-search.ts` | Algolia search integration |
| `use-auth.ts` | Authentication state |
| `use-branding.ts` | Partner branding context |
| `use-toast.ts` | Toast notification management |
| `use-keyboard-shortcuts.ts` | Keyboard shortcut bindings |
| `use-optimistic.ts` | Optimistic UI updates |
| `use-prefetch.ts` | Data prefetching |
| `use-dashboard-charts.ts` | Dashboard chart data |
| `use-dashboard-data.ts` | Dashboard data aggregation |
| `use-super-admin-partners.ts` | Super admin partner management |
| `use-white-label-variants.ts` | White-label variant CRUD |
| `use-telephony.ts` | SIP trunk and phone number management |
| `use-agent-custom-variables.ts` | Agent-level custom variables |
| `use-workspace-integrations.tsx` | Workspace integrations (deprecated) |
| `use-workspace-assigned-integration.tsx` | Current workspace integration assignment |

---

## 9. Core Libraries

### `lib/api/` - API Utilities

**`helpers.ts`** - Standardized API response helpers.

```typescript
apiResponse<T>(data: T, status?: number)    // Success response
apiError(error: string, status?: number)     // Error response
serverError(message?: string)                // 500 response
notFound(resource?: string)                  // 404 response
unauthorized()                               // 401 response
forbidden(message?: string)                  // 403 response
getValidationError(error: ZodError)          // User-friendly Zod error
getAllValidationErrors(error: ZodError)       // All validation errors
```

**`auth.ts`** - Partner-aware authentication. Provides `getPartnerAuthContext()` which resolves the current user, partner, and workspace memberships with caching.

**`workspace-auth.ts`** - Workspace-scoped helpers. Provides `getWorkspaceContext()` (validates workspace access), `checkWorkspacePaywall()` (blocks mutations when credits exhausted), and `withWorkspace()` (higher-order function wrapping workspace routes).

**`super-admin-auth.ts`** - Super admin authentication, separate from partner auth.

### `lib/integrations/vapi/` - VAPI Integration

- **`agent/mapper.ts`** - Maps internal agent config to VAPI API format.
- **`calls.ts`** - Outbound call creation, call retrieval, E.164 phone normalization.
- **`batch-calls.ts`** (717 lines) - Batch calling engine for campaigns. Smart concurrency, exponential backoff on rate limits, variable substitution in prompts, business hours scheduling.

### `lib/integrations/retell/` - Retell Integration

- **`agent/sync.ts`** - Agent sync to Retell (create/update/delete).
- **`agent/mapper.ts`** - Maps internal config to Retell API format.
- **`agent/config.ts`** - Retell agent configuration.
- **`calls.ts`** - Outbound call creation via Retell SDK.
- **`phone-numbers.ts`** - Phone number management via Retell.

### `lib/integrations/inspra/` - Inspra Integration

- **`agent/config.ts`** - Inspra API client (CRUD: create/update/delete/get agents via REST API with Bearer token auth).
- **`agent/mapper.ts`** - Maps internal `AgentConfig` to Inspra's flat format (`agentName`, `prompt`, `firstSay`, `llmModel`, `voiceId`, `voiceSource`, `functions[]`, `webhooks[]`).
- **`agent/sync.ts`** - `safeInspraSync()` orchestrator with API key resolution from `partner_integrations`, sync status management.
- **`agent/response.ts`** - Response processor for storing `external_agent_id`, merged config, and webhook URLs.
- **`calls.ts`** - Outbound call creation (`POST /call`), call log fetching (`GET /call/{id}`), listing (`GET /call`), polling for completion, `mapInspraCallToConversation()`.
- **`batch-calls.ts`** - Native batch API integration: `createInspraBatch()` (`POST /batch`), `pauseInspraBatch()`, `resumeInspraBatch()`, `terminateInspraBatch()`.
- **`types.ts`** - Full TypeScript interfaces for all Inspra API request/response schemas.
- **`index.ts`** - Barrel exports for the entire module.

### `lib/integrations/calendar/` - Google Calendar (11 files)

- **`google-calendar.ts`** - Core Google Calendar API client.
- **`availability.ts`** - Slot availability calculation.
- **`appointments.ts`** - Appointment CRUD operations.
- **`setup-agent-calendar.ts`** - Agent calendar provisioning.
- **`reminders.ts`** - Appointment reminder scheduling.
- **`transcript-extraction.ts`** - Extract appointment details from call transcripts.
- **`vapi-tools.ts`** - VAPI function tool definitions for calendar operations.
- **`tool-handler.ts`** - Handles calendar tool invocations.
- **`encryption.ts`** - OAuth credential encryption.
- **`types.ts`** - Calendar-specific TypeScript types.
- **`index.ts`** - Barrel exports.

### `lib/integrations/function_tools/` - Function Tool Registries

- **`vapi/registry.ts`** - VAPI function tool registry (API call, calendar, CRM, etc.).
- **`vapi/mapper.ts`** - Maps tools to VAPI format.
- **`retell/registry.ts`** - Retell function tool registry.
- **`retell/mapper.ts`** - Maps tools to Retell format.
- **`retell/types.ts`** - Retell tool type definitions.
- **`inspra/registry.ts`** - Inspra function tool registry (custom_function, end_call, calendar).
- **`inspra/mapper.ts`** - Maps `FunctionTool` to Inspra's `AgentFunction` format (`type`, `name`, `eventKey`, `functionPrompt`).
- **`inspra/types.ts`** - Inspra function tool type definitions.
- **`types.ts`** - Shared function tool types (includes `inspra?: boolean` in `ToolProviderSupport`).

### `lib/integrations/mcp/` - MCP Client

- **`client.ts`** - HTTP client for communicating with the MCP server.
- **`index.ts`** - Barrel export.

### `lib/integrations/elevenlabs/` - ElevenLabs

- **`voices.ts`** - Fetches available ElevenLabs voices via API.

### `lib/campaigns/` - Campaign Processing Engine

- **`batch-caller.ts`** (917 lines) - Core batch calling engine. Chunked processing (50/chunk), concurrent calls (5 concurrent), business hours validation, timeout handling for serverless.
- **`queue-processor.ts`** (605 lines) - Queue-based processing. Tracks campaign state in DB, supports chunked processing across API calls, automatic resume from interruptions.
- **`batch-processor.ts`** - Alternative batch processing strategy.
- **`call-queue-manager.ts`** - Queue management utilities.
- **`start-scheduled.ts`** - Starts scheduled campaigns when their time arrives.

### `lib/billing/` - Billing

- **`usage.ts`** - Usage tracking, cost calculation, billing period management.

### `lib/stripe/` - Stripe

- **`workspace-credits.ts`** - Stripe payment intent creation, credit top-ups, workspace-level credit management.

### `lib/redis/` - Redis (310 lines)

- **`index.ts`** - Upstash Redis client with in-memory fallback for development. Functions: `redisGet()`, `redisSet()`, `redisDel()`, `redisKeys()`, `redisIncr()`, `redisExpire()`.

### `lib/cache/` - Caching

- **`index.ts`** - Application-level caching layer (wraps Redis).

### `lib/email/` - Email

- **`client.ts`** - Nodemailer SMTP client configuration.
- **`send.ts`** - Email sending with React Email templates.
- **`templates/agency-checkout-link.tsx`** - Agency checkout email template.

### `lib/rbac/` - Role-Based Access Control

Permission checking for partner and workspace operations based on user roles.

### `lib/stores/` - Zustand Stores

- **`campaign-wizard-store.ts`** - Multi-step campaign wizard state management.

### `lib/tools/` - Tool Registry

- **`registry.ts`** - Tool type definitions and registry.
- **`handlers/index.ts`** - Tool execution handlers.
- **`index.ts`** - Barrel exports.

### `lib/partner/` - Partner Management

- **`provision.ts`** - Automated partner provisioning (creates partner, admin user, default workspace, billing credits).

### `lib/rate-limit.ts` (574 lines)

Tiered rate limiting using Upstash Ratelimit with in-memory fallback.

| Limit | Window | Max |
|-------|--------|-----|
| Login | 15 min | 5 attempts |
| Signup | 1 hour | 3 attempts |
| API (Starter) | 1 min | 100 requests |
| API (Professional) | 1 min | 500 requests |
| API (Enterprise) | 1 min | 2000 requests |
| API (Platform) | 1 min | 10000 requests |

### `lib/env.ts`

Centralized environment variable access with required/optional validation. See [Section 13](#13-configuration-and-environment) for the full variable list.

---

## 10. Integration Architecture

Genius365 uses a two-tier integration model for managing external provider API keys (VAPI, Retell, Inspra, Algolia, ElevenLabs). See `lib/integrations/README.md` for full details.

### Org-Level Integrations (Recommended)

API keys are managed at the **Partner (organization) level** and assigned to workspaces:

```mermaid
graph LR
    Partner["Partner"] --> PI["PartnerIntegration\n(API Keys)"]
    PI --> WIA["WorkspaceIntegrationAssignment"]
    WIA --> Workspace["Workspace"]
    Workspace --> AgentSync["Agent Sync\n(VAPI/Retell)"]
```

1. Org admin creates integration at `/org/integrations`
2. Integration optionally marked as default (auto-assigned to new workspaces)
3. Org admin assigns integrations to workspaces
4. Agent sync operations (VAPI/Retell/Inspra) fetch keys via: `workspace` -> `workspace_integration_assignments` -> `partner_integrations`

### Workspace-Level Integrations (Deprecated)

Legacy model storing API keys directly on workspaces. Sunset date: **2026-06-01**.

### Key Fetching Priority

When sync operations need API keys:
1. Check `workspace_integration_assignments` -> `partner_integrations` (preferred)
2. Fall back to `workspace_integrations` (legacy, for backwards compatibility)

---

## 11. Key Application Flows

### Request Flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant P as proxy.ts
    participant S as Supabase Auth
    participant R as Route Handler
    participant WA as Workspace Auth
    participant BL as Business Logic
    participant DB as Database

    B->>P: HTTP Request
    P->>P: Resolve partner from hostname
    P->>P: Check route permissions
    P->>S: Update session (cookies)
    P->>R: Forward to route handler
    R->>WA: getWorkspaceContext()
    WA->>DB: Validate workspace access
    WA->>WA: checkWorkspacePaywall()
    WA->>BL: Execute business logic
    BL->>DB: Database operations
    BL->>B: JSON response
```

### Campaign Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft: Create draft
    Draft --> Ready: Add recipients + configure
    Ready --> Scheduled: Schedule for future
    Ready --> Running: Start now
    Scheduled --> Running: Cron triggers at scheduled time
    Running --> Processing: Queue chunks created
    Processing --> Processing: Process next chunk
    Processing --> Completed: All recipients processed
    Processing --> Paused: Business hours ended
    Paused --> Processing: Business hours resume
    Running --> Terminated: User terminates
    Processing --> Failed: Unrecoverable error
```

1. User creates campaign via multi-step wizard (details, import recipients, map variables, schedule, review)
2. Campaign saved as `draft` -> converted to `ready` or `scheduled`
3. Recipients inserted into `call_recipients` table
4. Campaign starts: queue entry created in `campaign_queue`
5. Cron (`/api/cron/process-campaigns`) processes chunks via `processQueueChunk()`
6. Each chunk calls VAPI, Retell, or Inspra to create outbound calls (5 concurrent per chunk; Inspra supports native batch API)
7. Webhooks update call status as calls progress
8. Campaign completes when all recipients are processed

### Agent Sync Flow

```mermaid
sequenceDiagram
    participant UI as Agent Form
    participant API as API Route
    participant DB as Database
    participant Sync as Agent Sync
    participant Keys as Key Resolver
    participant Provider as VAPI/Retell/Inspra

    UI->>API: Create/Update Agent
    API->>DB: Save agent record
    API->>Sync: Trigger sync
    Sync->>Keys: getApiKeyForAgent()
    Keys->>DB: workspace_integration_assignments
    Keys->>DB: partner_integrations
    Keys-->>Sync: API key
    Sync->>Provider: Create/Update external agent
    Provider-->>Sync: external_agent_id
    Sync->>DB: Store external_agent_id + sync_status
```

### Call Flow (Webhook-Driven)

```mermaid
sequenceDiagram
    participant Caller as Phone/Browser
    participant Provider as VAPI/Retell/Inspra
    participant WH as Webhook Handler
    participant DB as Database
    participant Algolia as Algolia

    Caller->>Provider: Inbound/Outbound call
    Provider->>Provider: AI agent handles call
    Provider->>WH: Call status webhook
    WH->>DB: Create/update Conversation
    WH->>DB: Update agent stats
    WH->>DB: Track usage (billing)
    Provider->>WH: Call ended webhook
    WH->>DB: Store transcript + recording URL
    WH->>DB: Calculate cost breakdown
    WH->>Algolia: Index call for search
```

---

## 12. MCP Server

The **Genius365 MCP Server** (`genius365-mcp-server/`) is a separate Express.js service that provides custom tool execution for Retell AI agents via the Model Context Protocol.

### Architecture

```mermaid
graph LR
    NextJS["Next.js App\n(Genius365)"] -->|"Register tools\n(/api)"| MCP["MCP Server\n(Express)"]
    Retell["Retell AI"] -->|"List/Execute tools\n(/mcp)"| MCP
    MCP -->|"Webhook callback"| NextJS
```

### Tech Stack

- Express 4.21, Helmet 7.1, CORS, Zod 3.24
- TypeScript 5.5, tsx (development)
- Port 3001 (default)

### Source Files

| File | Description |
|------|-------------|
| `src/index.ts` | Express app setup, middleware, route mounting, error handling |
| `src/routes/mcp.ts` | MCP protocol endpoints (for Retell): `GET /mcp/tools`, `POST /mcp/execute` |
| `src/routes/api.ts` | Management API (for Next.js): agent tool CRUD, health, stats |
| `src/registry/tool-registry.ts` | In-memory tool storage, isolated per agent |
| `src/middleware/auth.ts` | API key authentication, request logging |
| `src/executor/tool-executor.ts` | Tool execution engine (webhook callbacks) |
| `src/types/index.ts` | TypeScript interfaces |

### Endpoints

**MCP Protocol** (called by Retell, no API key required):
- `GET /mcp/tools?agent_id=xxx` - List tools for an agent
- `POST /mcp/execute?agent_id=xxx` - Execute a tool

**Management API** (called by Next.js, requires `Authorization: Bearer <API_KEY>`):
- `GET /api/health` - Health check
- `GET /api/stats` - Registry statistics
- `POST /api/agents/:agentId/tools` - Register tools
- `GET /api/agents/:agentId/tools` - List tools
- `DELETE /api/agents/:agentId/tools` - Delete all tools
- `DELETE /api/agents/:agentId/tools/:name` - Delete specific tool

### Agent Isolation

Each agent's tools are isolated by `agent_id`. Retell includes `agent_id` in query parameters, and the server only returns/executes tools registered for that specific agent.

---

## 13. Configuration and Environment

### `next.config.ts`

- Sentry integration with source map upload and tunnel route (`/monitoring` in production)
- Image optimization for Supabase, GitHub, Google avatars (AVIF + WebP, 24h cache)
- Server actions body size limit: 2MB
- Optimized package imports: `lucide-react`, `recharts`, `@radix-ui/react-icons`
- React strict mode enabled
- Security headers: `X-DNS-Prefetch-Control`, `X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`
- API routes: `Cache-Control: no-store, max-age=0`

### `tsconfig.json`

- Target: ES2017
- Strict mode with `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUncheckedIndexedAccess`
- Module resolution: bundler
- Path alias: `@/*` -> `./*`
- JSX: react-jsx
- Incremental compilation enabled

### `vercel.json`

```json
{
  "crons": [
    {
      "path": "/api/cron/master",
      "schedule": "0 0 * * *"
    }
  ]
}
```

Master cron runs daily at midnight UTC.

### `config/plans.ts`

Three workspace plans:

| Plan | Price | Agents | Minutes | Key Features |
|------|-------|--------|---------|-------------|
| **Free** | $0/mo | 1 | Pay-as-you-go ($10 free credits) | Web calls, basic knowledge base, transcription |
| **Pro** | $99/mo | 10 | 3,000 included ($0.08/min overage) | Phone calls, campaigns, 25GB storage, 5 members, API access |
| **Agency** | Custom | Unlimited | Custom | White-label, custom domain, 30 workspaces, dedicated support |

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service role key |
| `DATABASE_URL` | No | Pooled connection string (pgbouncer) |
| `DIRECT_URL` | No | Direct connection for migrations |
| `NEXT_PUBLIC_APP_URL` | No | Application URL (default: `http://localhost:3000`) |
| `NEXT_PUBLIC_PLATFORM_DOMAIN` | No | Platform domain (default: `genius365.app`) |
| `STRIPE_SECRET_KEY` | No | Stripe secret key |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | No | Stripe publishable key |
| `STRIPE_WEBHOOK_SECRET` | No | Stripe webhook signing secret |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | No | Stripe Connect webhook secret |
| `STRIPE_CONNECT_PLATFORM_FEE_PERCENT` | No | Platform fee % (default: 10) |
| `STRIPE_PRICE_FREE` | No | Stripe Price ID for Free plan |
| `STRIPE_PRICE_PRO` | No | Stripe Price ID for Pro plan |
| `STRIPE_PRICE_AGENCY` | No | Stripe Price ID for Agency plan |
| `SMTP_HOST` | No | SMTP host (default: `smtp.mailgun.org`) |
| `SMTP_PORT` | No | SMTP port (default: 465) |
| `SMTP_USER` | No | SMTP username |
| `SMTP_PASS` | No | SMTP password |
| `FROM_EMAIL` | No | Sender email (default: `noreply@genius365.ai`) |
| `SUPER_ADMIN_EMAIL` | No | Super admin email address |
| `MCP_SERVER_URL` | No | MCP server URL |
| `MCP_API_KEY` | No | MCP server API key |
| `UPSTASH_REDIS_REST_URL` | No | Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | No | Upstash Redis REST token |
| `DEV_PARTNER_SLUG` | No | Dev-only: bypass hostname resolution |

### NPM Scripts

| Script | Command | Description |
|--------|---------|-------------|
| `dev` | `next dev` | Development server |
| `build` | `prisma generate && next build` | Production build |
| `start` | `next start` | Production server |
| `lint` | `eslint` | Run ESLint |
| `format` | `prettier --write` | Format code |
| `type-check` | `tsc --noEmit` | TypeScript check |
| `test` | `vitest` | Run tests (watch mode) |
| `test:run` | `vitest run` | Run tests once |
| `test:coverage` | `vitest run --coverage` | Coverage report |
| `db:generate` | `prisma generate` | Generate Prisma client |
| `db:push` | `prisma db push` | Push schema changes |
| `db:pull` | `prisma db pull` | Introspect database |
| `db:migrate` | `prisma migrate dev` | Create/apply migrations |
| `db:studio` | `prisma studio` | Open database GUI |

---

## 14. Testing

### Framework

- **Vitest** 4.0 - Test runner (Vite-based, fast)
- **Testing Library** (React) 16.2 - Component testing
- **jsdom** 26.1 - DOM environment
- **MSW** 2.9 - API mocking

### Test Files

| File | Coverage Area |
|------|--------------|
| `lib/__tests__/billing/credits.test.ts` | Partner and workspace credit operations |
| `lib/__tests__/billing/usage.test.ts` | Usage tracking and calculation |
| `lib/__tests__/billing/workspace-paywall.test.ts` | Paywall enforcement logic |
| `lib/__tests__/integrations/vapi/sync.test.ts` | VAPI agent sync operations |
| `lib/__tests__/integrations/retell/sync.test.ts` | Retell agent sync operations |
| `lib/__tests__/rbac/permissions.test.ts` | Role-based access control |

### Running Tests

```bash
npm run test           # Watch mode
npm run test:run       # Single run
npm run test:coverage  # With coverage report
npm run test:ui        # Visual UI runner
```

---

*Last updated: February 25, 2026* (Inspra voice provider integration added)

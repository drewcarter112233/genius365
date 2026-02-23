# Genius365 - AI Voice Agent Platform

Genius365 is a white-label AI Voice Agent Management Platform for agencies. It enables organizations to manage AI voice agents across multiple providers (VAPI, Retell) with full multi-tenancy support, white-labeling, workspace isolation, campaign management, billing, and telephony.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Database](#database)
- [API Overview](#api-overview)
- [Key Concepts](#key-concepts)
- [Configuration](#configuration)
- [Testing](#testing)
- [Deployment](#deployment)
- [Documentation](#documentation)

---

## Features

- **Multi-Provider Voice Agents** -- Create and manage AI agents on VAPI and Retell from a single interface
- **White-Label Platform** -- Custom domains, branding (logo, colors), and route restrictions per agency
- **Multi-Tenancy** -- Platform > Partner (agency) > Workspace (client project) > Agent hierarchy
- **Outbound Campaigns** -- Batch calling with CSV import, variable substitution, business hours scheduling, and real-time monitoring
- **Google Calendar Integration** -- AI agents can book, reschedule, and cancel appointments during calls
- **Billing & Credits** -- Per-minute pricing at partner level, workspace credits, Stripe payments, subscription plans (Free / Pro / Agency)
- **Knowledge Base** -- Upload documents that AI agents reference during conversations
- **Call Analytics** -- Transcripts, recordings, sentiment analysis, cost breakdowns, and Algolia-powered search
- **Role-Based Access Control** -- Partner and workspace-level roles (owner, admin, member, viewer)
- **MCP Server** -- Separate service for custom tool execution with Retell agents
- **SIP Trunks & Phone Numbers** -- Partner-level telephony management with number assignment to agents
- **Super Admin Panel** -- Manage partners, white-label variants, and platform-wide settings

---

## Tech Stack

| Category | Technologies |
|----------|-------------|
| **Framework** | Next.js 16 (App Router), React 19, TypeScript 5 |
| **Styling** | Tailwind CSS 4, Radix UI, shadcn/ui |
| **Database** | PostgreSQL (Supabase), Prisma 6.19 ORM |
| **Auth** | Supabase Auth (email, MFA) |
| **State** | TanStack React Query 5, Zustand 5 |
| **Voice** | VAPI, Retell AI |
| **Payments** | Stripe (subscriptions, credits, Connect) |
| **Search** | Algolia (call transcripts) |
| **Cache** | Upstash Redis (rate limiting, caching) |
| **Email** | Nodemailer + React Email |
| **Monitoring** | Sentry |
| **Testing** | Vitest 4, Testing Library, MSW |
| **Deployment** | Vercel |

---

## Architecture

```mermaid
graph TB
    Browser["Browser (React 19)"]
    Proxy["proxy.ts (Route Guard)"]
    NextJS["Next.js 16 App Router"]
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
        Stripe["Stripe"]
        Algolia["Algolia"]
        GCal["Google Calendar"]
        MCP["MCP Server"]
        Sentry["Sentry"]
    end

    NextJS --> VAPI
    NextJS --> Retell
    NextJS --> Stripe
    NextJS --> Algolia
    NextJS --> GCal
    NextJS --> MCP
    NextJS --> Sentry
```

### Multi-Tenancy Model

```
Platform (Genius365)
  └── Partner / Agency (custom domain, branding, billing)
       └── Workspace (client project, isolated data)
            ├── AI Agents (VAPI or Retell)
            ├── Campaigns (outbound batch calling)
            ├── Conversations (call records, transcripts)
            ├── Knowledge Base (documents for agents)
            └── Leads (captured from calls)
```

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm or pnpm
- Supabase project (PostgreSQL + Auth)
- Provider API keys (VAPI and/or Retell)

### Installation

```bash
# Clone and install
cd genius365
npm install

# Set up environment
cp .env.example .env.local
# Edit .env.local with your credentials (see Configuration section)

# Generate Prisma client
npm run db:generate

# Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the application.

### Required Environment Variables

At minimum, you need:

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key |
| `DATABASE_URL` | PostgreSQL connection string (pooled) |
| `DIRECT_URL` | PostgreSQL connection string (direct, for migrations) |

See [CODEBASE_REFERENCE.md - Section 13](./CODEBASE_REFERENCE.md#13-configuration-and-environment) for the full list of 30+ environment variables.

---

## Project Structure

```
genius365/
├── app/                    # Next.js App Router
│   ├── (auth)/             # Login, signup, password reset
│   ├── (marketing)/        # Partner request form
│   ├── (public)/           # Pricing page
│   ├── w/[workspaceSlug]/  # Workspace dashboard (agents, campaigns, calls)
│   ├── org/                # Organization dashboard (integrations, telephony)
│   ├── super-admin/        # Platform admin panel
│   └── api/                # 137 API route handlers
├── components/             # ~122 React components
│   ├── ui/                 # shadcn/ui primitives
│   ├── workspace/          # Workspace UI (agents, campaigns, calls)
│   ├── org/                # Org UI (integrations, telephony)
│   └── ...                 # auth, billing, marketing, super-admin
├── lib/                    # Core business logic
│   ├── api/                # API helpers, auth context
│   ├── integrations/       # VAPI, Retell, Calendar, MCP, ElevenLabs
│   ├── hooks/              # ~50 React Query hooks
│   ├── campaigns/          # Batch calling engine
│   ├── billing/            # Usage tracking
│   └── ...                 # redis, stripe, email, rbac, cache
├── types/                  # TypeScript types and Zod schemas
├── config/                 # Plan definitions, site config
├── context/                # React context (branding, theme)
├── prisma/                 # Database schema (28 models, 21 enums)
└── proxy.ts                # Route access control (white-label)
```

---

## Database

The database uses **PostgreSQL via Supabase** with **Prisma ORM**. The schema has **28 models** and **21 enums** defined in `prisma/schema.prisma`.

### Key Models

| Model | Table | Description |
|-------|-------|-------------|
| `Partner` | `partners` | Agencies / organizations (top-level tenant) |
| `Workspace` | `workspaces` | Client projects within a partner |
| `AiAgent` | `ai_agents` | Voice agents (VAPI or Retell) |
| `Conversation` | `conversations` | Call records with transcripts and costs |
| `PartnerIntegration` | `partner_integrations` | Org-level API keys (VAPI/Retell/Algolia) |
| `BillingCredits` | `billing_credits` | Partner-level credit balance |
| `WorkspaceSubscription` | `workspace_subscriptions` | Workspace plan subscriptions |
| `PhoneNumber` | `phone_numbers` | Telephony number inventory |
| `Appointment` | `appointments` | Calendar bookings via AI agents |
| `Lead` | `leads` | Leads captured from voice interactions |

### Database Commands

```bash
npm run db:generate    # Generate Prisma client
npm run db:pull        # Introspect database and update schema
npm run db:migrate     # Create and apply migrations (dev)
npm run db:studio      # Open Prisma Studio GUI
```

See [CODEBASE_REFERENCE.md - Section 4](./CODEBASE_REFERENCE.md#4-database-schema-prisma) for the complete schema documentation with all fields, types, and relationships.

---

## API Overview

The application exposes **137 API routes** organized by domain:

| Domain | Prefix | Routes | Examples |
|--------|--------|--------|----------|
| **Workspace** | `/api/w/[slug]/` | ~55 | Agents, campaigns, calls, dashboard, analytics |
| **Partner** | `/api/partner/` | ~25 | Integrations, telephony, pricing, Google Calendar |
| **Webhooks** | `/api/webhooks/` | 6 | VAPI, Retell, Stripe, MCP |
| **Auth** | `/api/auth/` | 4 | Signup, MFA, Google Calendar OAuth |
| **Cron** | `/api/cron/` | 2 | Master scheduler, campaign processing |
| **Public** | `/api/public/` | 4 | Pricing, calculator, checkout |
| **Super Admin** | `/api/super-admin/` | 7 | White-label variants, partner requests |
| **Other** | `/api/` | ~8 | Health, docs, workspaces, MCP tools |

See [CODEBASE_REFERENCE.md - Section 5](./CODEBASE_REFERENCE.md#5-api-routes) for the complete route table with HTTP methods and descriptions.

---

## Key Concepts

### White-Label Partners

Partners get a subdomain (`acme.genius365.app`) or custom domain. The `proxy.ts` file resolves partners from hostnames and enforces route restrictions. Platform partners have full access; white-label partners are restricted to their dashboard, pricing, and auth pages.

### Integration Architecture

API keys for voice providers are managed at the **organization level** and assigned to workspaces:

```
Partner -> PartnerIntegration (API Keys) -> WorkspaceIntegrationAssignment -> Workspace
```

Legacy workspace-level integrations are deprecated (sunset: 2026-06-01). See `lib/integrations/README.md`.

### Campaign Processing

Campaigns use a queue-based architecture for serverless environments:

1. Wizard creates campaign with imported recipients
2. Campaign queue entry created on start
3. Cron processes chunks (50 recipients/chunk, 5 concurrent calls)
4. Webhooks update call status in real-time
5. Business hours enforcement with timezone support

### Billing Model

- **Partner level**: Per-minute rate (default $0.15/min), credit balance, Stripe integration
- **Workspace level**: Credits, subscription plans (Free/Pro/Agency), overage tracking
- Per-minute rate cascades from partner to workspaces via database trigger

---

## Configuration

### Workspace Plans

| Plan | Price | Agents | Minutes | Highlights |
|------|-------|--------|---------|------------|
| **Free** | $0/mo | 1 | Pay-as-you-go ($10 credits) | Web calls, transcription |
| **Pro** | $99/mo | 10 | 3,000 included | Phone calls, campaigns, API access |
| **Agency** | Custom | Unlimited | Custom | White-label, 30 workspaces |

### Key Configuration Files

| File | Purpose |
|------|---------|
| `next.config.ts` | Sentry, image optimization, security headers |
| `tsconfig.json` | TypeScript strict mode, path aliases |
| `vercel.json` | Cron job schedule (daily midnight) |
| `config/plans.ts` | Workspace plan definitions |
| `config/site.ts` | Site metadata and navigation |
| `proxy.ts` | White-label route access control |

---

## Testing

### Framework

Vitest 4 + Testing Library + jsdom + MSW

### Test Files

| File | Area |
|------|------|
| `lib/__tests__/billing/credits.test.ts` | Credit operations |
| `lib/__tests__/billing/usage.test.ts` | Usage tracking |
| `lib/__tests__/billing/workspace-paywall.test.ts` | Paywall logic |
| `lib/__tests__/integrations/vapi/sync.test.ts` | VAPI agent sync |
| `lib/__tests__/integrations/retell/sync.test.ts` | Retell agent sync |
| `lib/__tests__/rbac/permissions.test.ts` | Access control |

### Commands

```bash
npm run test           # Watch mode
npm run test:run       # Single run
npm run test:coverage  # Coverage report
npm run test:ui        # Visual UI
```

---

## Deployment

The application is deployed on **Vercel**:

```bash
npm run build    # prisma generate && next build
npm run start    # Production server
```

The MCP server (`genius365-mcp-server/`) is deployed separately (Railway, Render, Fly.io, or Docker).

---

## Documentation

| Document | Description |
|----------|-------------|
| [CODEBASE_REFERENCE.md](./CODEBASE_REFERENCE.md) | Complete codebase reference (1500+ lines) -- all models, routes, components, hooks, libraries, flows |
| [lib/integrations/README.md](./lib/integrations/README.md) | Integration architecture (org-level vs workspace-level) |
| [genius365-mcp-server/README.md](../genius365-mcp-server/README.md) | MCP server setup and API reference |

---

## NPM Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Production build (Prisma generate + Next.js) |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run format` | Format with Prettier |
| `npm run type-check` | TypeScript type checking |
| `npm run test` | Run tests (watch mode) |
| `npm run test:run` | Run tests once |
| `npm run test:coverage` | Coverage report |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:pull` | Introspect database |
| `npm run db:migrate` | Create/apply migrations |
| `npm run db:studio` | Open Prisma Studio |

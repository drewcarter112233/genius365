-- Add 'inspra' to agent_provider enum
ALTER TYPE public.agent_provider ADD VALUE IF NOT EXISTS 'inspra';

-- Add 'inspra' to phone_number_provider enum
ALTER TYPE public.phone_number_provider ADD VALUE IF NOT EXISTS 'inspra';

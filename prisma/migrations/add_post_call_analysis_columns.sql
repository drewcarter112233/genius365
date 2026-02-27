-- Add post-call analysis columns to conversations table
ALTER TABLE public.conversations
ADD COLUMN IF NOT EXISTS structured_data JSONB,
ADD COLUMN IF NOT EXISTS analysis_data JSONB,
ADD COLUMN IF NOT EXISTS call_successful BOOLEAN;

-- Add comment for documentation
COMMENT ON COLUMN public.conversations.structured_data IS 'VAPI structured outputs / Retell custom_analysis_data';
COMMENT ON COLUMN public.conversations.analysis_data IS 'Full analysis response from provider';
COMMENT ON COLUMN public.conversations.call_successful IS 'Whether call achieved its objective';

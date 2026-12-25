create table if not exists collections (
  id uuid primary key default gen_random_uuid(),
  recovery_token_hash text unique,
  created_at timestamptz not null default now()
);
create table if not exists stories (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references collections(id) on delete cascade,
  template_id text check (template_id in ('trip','college','laughter')),
  language text not null check (language in ('en','hi')),
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  title text, share_token text unique, published_at timestamptz
);
alter table collections enable row level security;
alter table stories enable row level security;
create table if not exists clips (
  id uuid primary key,
  story_id uuid not null references stories(id) on delete cascade,
  position integer not null check (position >= 0),
  audio_path text not null,
  duration_ms integer not null check (duration_ms > 0 and duration_ms <= 30000),
  transcript_raw text,
  transcript_edited text,
  status text not null default 'pending' check (status in ('pending', 'transcribed')),
  unique(story_id, position)
);
alter table clips enable row level security;

create table if not exists followups (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  position integer not null check (position >= 0 and position < 3),
  question text not null,
  language text not null check (language in ('en','hi','hinglish')),
  start_position integer not null,
  status text not null check (status in ('pending','answered','skipped')),
  audio_path text,
  unique(story_id, position)
);
create table if not exists storyboards (
  story_id uuid primary key references stories(id) on delete cascade,
  revision text not null,
  proposal jsonb not null,
  approved boolean not null default false
);
alter table followups enable row level security;
alter table followups add column if not exists generation_mode text not null default 'sarvam';
alter table storyboards enable row level security;
alter table followups drop constraint if exists followups_language_check;
alter table followups add constraint followups_language_check
  check (language in ('en','hi','hinglish'));

alter table clips add column if not exists recording_id uuid;
create table if not exists recording_edits (
  story_id uuid not null references stories(id) on delete cascade,
  recording_id uuid not null,
  transcript text not null,
  primary key(story_id, recording_id)
);
alter table recording_edits enable row level security;

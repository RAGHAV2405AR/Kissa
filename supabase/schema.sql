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

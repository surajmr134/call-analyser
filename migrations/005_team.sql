create table if not exists team_members (
  id text primary key,
  username text not null unique,
  name text not null,
  role text not null,
  title text not null,
  status text not null default 'active',
  access_hash text not null,
  access_code_enc text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table practice_events add column if not exists actor_type text not null default 'client';

create index if not exists practice_events_actor_created
  on practice_events (actor_type, created_at desc);

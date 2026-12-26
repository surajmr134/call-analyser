create table if not exists portal_clients (
  id text primary key,
  email text not null unique,
  name text not null,
  access_hash text not null,
  status text not null default 'active',
  source text not null default 'local',
  demo boolean not null default false,
  tracker_client_id text,
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists portal_sessions (
  id text primary key,
  token_hash text not null unique,
  role text not null,
  client_id text,
  email text not null,
  name text not null,
  checked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists portal_sessions_client
  on portal_sessions (client_id);

create table if not exists portal_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists practice_events (
  id text primary key,
  client_id text not null,
  client_email text not null,
  client_name text not null,
  activity_type text not null,
  call_type text,
  prospect_type text,
  difficulty text,
  score integer,
  duration_minutes numeric not null default 0,
  blind_spots text not null default '[]',
  weak_moments text not null default '[]',
  feedback_applied_count integer not null default 0,
  feedback_total_count integer not null default 0,
  record_id text,
  payload_json text not null default '{}',
  sync_status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists practice_events_client_created
  on practice_events (client_id, created_at desc);

create table if not exists sync_queue (
  id text primary key,
  event_id text,
  payload_json text not null,
  attempts integer not null default 0,
  last_error text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table call_records add column if not exists client_id text;
alter table call_records add column if not exists duration_minutes numeric;
alter table action_steps add column if not exists client_id text;

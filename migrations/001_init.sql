create table if not exists call_records (
  id text primary key,
  owner_sub text not null,
  kind text not null,
  call_type text not null,
  niche text,
  prospect_type text,
  persona_id text,
  difficulty text,
  score integer not null,
  title text not null,
  transcript text not null,
  result_json text not null,
  created_at timestamptz not null default now()
);

create index if not exists call_records_owner_created
  on call_records (owner_sub, created_at desc);

create table if not exists action_steps (
  id text primary key,
  record_id text not null,
  owner_sub text not null,
  step_index integer not null,
  title text not null,
  detail text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists action_steps_owner
  on action_steps (owner_sub, created_at desc);

create table if not exists mock_sessions (
  id text primary key,
  owner_sub text not null,
  call_type text not null,
  persona_id text not null,
  difficulty text not null,
  niche text,
  state_json text not null,
  transcript text not null,
  status text not null default 'live',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mock_sessions_owner
  on mock_sessions (owner_sub, updated_at desc);

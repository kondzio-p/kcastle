-- Serwery: agent na hoście czyta SSH, próby na zamknięte porty, fail2ban i logi reverse proxy.

create table server (
  id serial primary key,
  slug text not null unique,
  name text not null,
  key_hash text not null unique,
  key_prefix text not null,
  last_seen timestamptz,
  info jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- source: ssh | port | http | fail2ban
-- kind:   ssh: failed | invalid_user | accepted | preauth
--         port: probe
--         http: ok | client_error | server_error | scan
--         fail2ban: ban | unban
create table server_event (
  id bigserial primary key,
  server_id int not null references server(id) on delete cascade,
  source text not null,
  kind text not null,
  ip text,
  country text,
  city text,
  lat double precision,
  lon double precision,
  host text,
  port int,
  method text,
  path text,
  status int,
  username text,
  user_agent text,
  detail text,
  created_at timestamptz not null default now()
);
create index server_event_time on server_event (server_id, created_at desc);
create index server_event_source on server_event (server_id, source, created_at desc);
create index server_event_ip on server_event (server_id, ip, created_at desc);

-- Stan banów fail2ban, który agent odsyła co kilka sekund (cała lista naraz).
create table server_ban (
  server_id int not null references server(id) on delete cascade,
  jail text not null,
  ip text not null,
  country text,
  city text,
  since timestamptz not null default now(),
  primary key (server_id, jail, ip)
);

-- Polecenia z panelu dla agenta (ban / unban przez fail2ban).
create table server_command (
  id bigserial primary key,
  server_id int not null references server(id) on delete cascade,
  action text not null check (action in ('ban', 'unban')),
  jail text not null,
  ip text not null,
  reason text,
  created_by text,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  ok boolean,
  result text
);
create index server_command_pending on server_command (server_id) where done_at is null;

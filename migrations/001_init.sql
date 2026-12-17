-- KCastle: projekty, zdarzenia logowania, użytkownicy aplikacji, blokady i konta panelu.

create table project (
  id            serial primary key,
  slug          text not null unique,
  name          text not null,
  key_hash      text not null unique,
  key_prefix    text not null,
  altcha_key    text not null,
  config        jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create table event (
  id          bigserial primary key,
  project_id  int not null references project(id) on delete cascade,
  type        text not null,
  ip          text,
  email       text,
  user_id     text,
  user_name   text,
  user_agent  text,
  country     text,
  city        text,
  lat         double precision,
  lon         double precision,
  reason      text,
  path        text,
  created_at  timestamptz not null default now()
);
create index event_project_time on event (project_id, created_at desc);
create index event_project_ip_time on event (project_id, ip, created_at desc);
create index event_project_type_time on event (project_id, type, created_at desc);

create table app_user (
  project_id  int not null references project(id) on delete cascade,
  user_id     text not null,
  email       text,
  name        text,
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  last_ip     text,
  country     text,
  city        text,
  primary key (project_id, user_id)
);
create index app_user_project_created on app_user (project_id, created_at desc);
create index app_user_project_seen on app_user (project_id, last_seen desc);

-- Dni aktywności użytkownika: z nich liczy się aktywnych i retencję.
create table user_day (
  project_id  int not null,
  user_id     text not null,
  day         date not null,
  primary key (project_id, user_id, day)
);

create table block (
  id          bigserial primary key,
  project_id  int not null references project(id) on delete cascade,
  ip          text not null,
  rule        text not null,
  reason      text,
  manual      boolean not null default false,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz,
  lifted_at   timestamptz,
  lifted_by   text
);
create index block_project_ip on block (project_id, ip);

-- Od kiedy liczyć zdarzenia danego IP (po odblokowaniu albo po wygaśnięciu blokady licznik startuje od zera).
create table ip_reset (
  project_id  int not null,
  ip          text not null,
  reset_at    timestamptz not null,
  primary key (project_id, ip)
);

-- Zużyte rozwiązania ALTCHA, żeby jednego nie dało się użyć dwa razy.
create table used_solution (
  signature   text primary key,
  expires_at  timestamptz not null
);

create table admin (
  id             serial primary key,
  email          text not null unique,
  password_hash  text not null,
  created_at     timestamptz not null default now()
);

create table admin_session (
  token_hash  text primary key,
  admin_id    int not null references admin(id) on delete cascade,
  ip          text,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create table admin_login_attempt (
  id          bigserial primary key,
  ip          text,
  ok          boolean not null,
  created_at  timestamptz not null default now()
);

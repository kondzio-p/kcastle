-- Dwuetapowe logowanie (TOTP) do panelu i blokada po wielu nieudanych próbach na jedno konto.
alter table admin add column totp_secret text;
alter table admin add column totp_pending text;
alter table admin add column totp_last_step bigint;
alter table admin_login_attempt add column email text;
create index admin_login_attempt_email on admin_login_attempt (email, created_at desc);

-- Dziennik zmian w panelu (kto odblokował, zmienił reguły, wygenerował klucz).
create table audit (
  id          bigserial primary key,
  admin_email text not null,
  action      text not null,
  detail      text,
  ip          text,
  created_at  timestamptz not null default now()
);

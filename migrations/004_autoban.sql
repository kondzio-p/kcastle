-- Automatyczne bany skanerów stron: próg liczony z różnych ścieżek w oknie czasu, lista wyjątków.
alter table server add column autoban jsonb not null default '{"enabled": true, "threshold": 5, "windowMin": 10, "allow": []}';

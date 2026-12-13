-- Invoka AR · revisión de mazos con IA: registro para los límites diarios.
-- Pégalo en Supabase → SQL Editor → New query → Run. Se puede ejecutar varias veces.
-- Sólo la usa la función «deck-review» (con la clave de servicio): la app no puede leerla.

create table if not exists public.deck_reviews (
  id bigint generated always as identity primary key,
  ip text,
  user_id uuid,
  created_at timestamptz not null default now()
);
alter table public.deck_reviews enable row level security;
revoke all on public.deck_reviews from anon, authenticated;
create index if not exists deck_reviews_ip on public.deck_reviews (ip, created_at);
create index if not exists deck_reviews_user on public.deck_reviews (user_id, created_at);
create index if not exists deck_reviews_time on public.deck_reviews (created_at);

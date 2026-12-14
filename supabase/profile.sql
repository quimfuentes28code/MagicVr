-- Invoka AR · perfil personalizable (estilo «perfil de invocador»)
-- Lo ejecuta solo .github/workflows/supabase.yml. Se puede ejecutar varias veces.
--
-- Campos nuevos en profiles (públicos, los ve cualquiera):
--   avatar     carta para la foto de perfil (id de imagen de Scryfall)
--   banner     carta para el fondo del perfil (id de imagen de Scryfall)
--   frame      marco de la foto (algunos se ganan subiendo en la clasificación)
--   motto      lema (hasta 60 caracteres)
--   showcase   hasta 3 cartas para presumir: [{ "i": idImagen, "n": nombre }]
--   top_cards  cartas más usadas en sus mazos (las calcula su app): [{ "i", "n", "c" }]
--   stats      resumen: { "cards", "decks", "games", "botwins" }

alter table public.profiles add column if not exists avatar text;
alter table public.profiles add column if not exists banner text;
alter table public.profiles add column if not exists frame text not null default 'basico';
alter table public.profiles add column if not exists motto text;
alter table public.profiles add column if not exists showcase jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists top_cards jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists stats jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists updated_at timestamptz;

do $$ begin
  alter table public.profiles add constraint profiles_avatar_ok check (avatar is null or avatar ~ '^[0-9a-f-]{36}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_banner_ok check (banner is null or banner ~ '^[0-9a-f-]{36}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_frame_ok check (frame ~ '^[a-z]{2,16}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_motto_ok check (motto is null or char_length(motto) <= 60);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_lists_ok check (
    jsonb_typeof(showcase) = 'array' and jsonb_array_length(showcase) <= 3
    and jsonb_typeof(top_cards) = 'array' and jsonb_array_length(top_cards) <= 6
    and jsonb_typeof(stats) = 'object' and pg_column_size(showcase) + pg_column_size(top_cards) + pg_column_size(stats) < 4000);
exception when duplicate_object then null; end $$;

-- El jugador puede cambiar su aspecto (la puntuación sigue siendo cosa del servidor).
grant update (username, avatar, banner, frame, motto, showcase, top_cards, stats, updated_at) on public.profiles to authenticated;

-- Marcos que se ganan: si no llegas a la puntuación, se queda el básico.
create or replace function public.frame_min_rating(f text) returns int language sql immutable as $$
  select case f
    when 'basico' then 0 when 'bronce' then 0 when 'arcano' then 0
    when 'plata' then 100 when 'oro' then 250 when 'platino' then 500
    when 'diamante' then 800 when 'mitico' then 1200
    else null end;
$$;
create or replace function public.profiles_frame_guard() returns trigger language plpgsql as $$
begin
  if public.frame_min_rating(new.frame) is null or new.rating < public.frame_min_rating(new.frame) then
    new.frame := 'basico';
  end if;
  return new;
end $$;
drop trigger if exists profiles_frame_guard on public.profiles;
create trigger profiles_frame_guard before insert or update of frame, rating on public.profiles
  for each row execute function public.profiles_frame_guard();

-- Clasificación con lo necesario para enseñar el avatar y abrir el perfil.
drop view if exists public.leaderboard;
create view public.leaderboard with (security_invoker = true) as
  select id, username, rating, wins, losses, avatar, frame from public.profiles order by rating desc, wins desc;
grant select on public.leaderboard to anon, authenticated;

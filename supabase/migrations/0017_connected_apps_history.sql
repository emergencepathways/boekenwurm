-- PRELAUNCH-REMOVE: connected apps are for the owner's own use and are removed before any public release
-- (docs/PRELAUNCH.md). Boekenwurm: earlier days' numbers for Poortwachter's vacation mode (2026-12-05, the owner's
-- decision).
--
-- On vacation the owner's computer may be off for days, so Poortwachter can't ask for "today" each day. It now asks,
-- when it is back, for each day of the last 62: pages read (and at or above her level), active reading minutes, cards
-- reviewed and whether she wrote in her diary. The same numbers as connection_summary(), never more.
--
-- Pages, active time and diary days are already in her synced data. Cards are not: a card keeps only its last
-- review, so a card reviewed again later would vanish from the day before. So, only while an approved connection
-- exists, each review is logged as a time and a hash of the card (not the word), kept 62 days, and deleted with the
-- last connection. Readers without a connection log nothing; only the owner's account can connect (0015).

create table if not exists app_card_reviews (
  user_id     uuid not null references auth.users (id) on delete cascade,
  card_hash   text not null check (card_hash ~ '^[0-9a-f]{32}$'),   -- md5 of the card's word: tells reviews apart only
  reviewed_at timestamptz not null,
  primary key (user_id, card_hash, reviewed_at)
);
alter table app_card_reviews enable row level security;
alter table app_card_reviews force row level security;
-- No policies: only the functions below read or write the log.
revoke all on app_card_reviews from authenticated, anon;

create or replace function log_card_review_when_connected() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.last_review is null or (tg_op = 'UPDATE' and new.last_review is not distinct from old.last_review) then
    return null;
  end if;
  if not exists (select 1 from app_connections where user_id = new.user_id and approved_at is not null) then
    return null;
  end if;
  insert into app_card_reviews (user_id, card_hash, reviewed_at)
    values (new.user_id, md5(new.lemma), new.last_review) on conflict do nothing;
  delete from app_card_reviews where user_id = new.user_id and reviewed_at < now() - interval '62 days';
  return null;
end $$;
revoke all on function log_card_review_when_connected() from public, anon, authenticated;
drop trigger if exists cards_review_log on cards;
create trigger cards_review_log after insert or update of last_review on cards
  for each row execute function log_card_review_when_connected();

-- Disconnecting the last app (or erasing them all) deletes the log.
create or replace function clear_card_log_after_disconnect() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from app_connections where user_id = old.user_id and approved_at is not null) then
    delete from app_card_reviews where user_id = old.user_id;
  end if;
  return null;
end $$;
revoke all on function clear_card_log_after_disconnect() from public, anon, authenticated;
drop trigger if exists app_connections_card_log_cleared on app_connections;
create trigger app_connections_card_log_cleared after delete on app_connections
  for each row execute function clear_card_log_after_disconnect();

-- One day's numbers for a reader: the day runs from p_from to p_to. Internal: only connection_history() calls it.
create or replace function app_day_numbers(p_user uuid, p_day date, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (
    select rs.*, (rs.text_level is not null and rs.reader_rank is not null
                  and level_index(rs.text_level) >= level_index(rs.reader_rank)) as at_level
    from reading_sessions rs
    where rs.user_id = p_user and rs.started_at >= p_from and rs.started_at < p_to
  ), read as (
    select distinct s.at_level, s.book_id, x ->> 'paragraphId' as pid
    from s, jsonb_array_elements(s.results) x
    where x ? 'paragraphId'
  ), paras as (
    select read.at_level, p.book_id, p.page_number, p.countable
    from read join paragraphs p on p.user_id = p_user and (
      p.id = case when read.pid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then read.pid::uuid end
      or (p.book_id = read.book_id
          and p.ord = case when read.pid ~ '^p[0-9]{1,6}$' then substr(read.pid, 2)::integer end))
  ), pages as (
    select at_level,
           count(distinct (book_id, page_number)) filter (where page_number is not null)
           + floor(coalesce(sum(countable) filter (where page_number is null), 0) / 250.0)::int as n
    from paras group by at_level
  )
  select jsonb_build_object(
    'day', p_day,
    'pages', coalesce((select sum(n) from pages), 0),
    'pages_at_level', coalesce((select n from pages where at_level), 0),
    'active_minutes', round(coalesce((select sum(active_seconds) from s), 0) / 60.0, 1),
    'active_minutes_at_level', round(coalesce((select sum(active_seconds) from s where at_level), 0) / 60.0, 1),
    'cards_reviewed', (select count(distinct card_hash) from app_card_reviews
                        where user_id = p_user and reviewed_at >= p_from and reviewed_at < p_to),
    'diary_done', coalesce((select (progress -> 'play' -> 'diaryDays') ? p_day::text from profiles where user_id = p_user), false))
$$;
revoke all on function app_day_numbers(uuid, date, timestamptz, timestamptz) from public, anon, authenticated;

-- Each day from p_first to p_last (at most 31 days, none before 62 days ago, none after today), days starting at
-- p_start_hour in p_tz. Cards are counted from the log, so days before the connection (or before this migration)
-- say 0 cards.
create or replace function connection_history(p_token text, p_first date, p_last date, p_tz text,
                                              p_start_hour integer default 0)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  st jsonb;
  uid uuid;
  local_today date;
  d date;
  f timestamptz;
  days jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from pg_timezone_names where name = p_tz) then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;
  if p_start_hour not between 0 and 6 then
    raise exception 'A day starts between 00:00 and 06:00' using errcode = '22023';
  end if;
  local_today := (now() at time zone p_tz)::date;
  if p_first is null or p_last is null or p_last < p_first or p_last - p_first > 30 then
    raise exception 'Ask for 1 to 31 days at a time' using errcode = '22023';
  end if;
  if p_last > local_today or p_first < local_today - 62 then
    raise exception 'Only the last 62 days can be shared' using errcode = '22023';
  end if;
  st := app_connection_state(p_token);
  if st ->> 'state' = 'pending' then
    return jsonb_build_object('error', 'pending',
      'message', 'Waiting for approval: allow this app in Boekenwurm (Account → Settings → Connected apps).');
  elsif st ->> 'state' <> 'ok' then
    return jsonb_build_object('error', 'gone', 'message', 'This app is no longer connected to Boekenwurm. Pair it again.');
  end if;
  uid := (st ->> 'user_id')::uuid;
  d := p_first;
  while d <= p_last loop
    f := (d + make_interval(hours => p_start_hour)) at time zone p_tz;
    if f <= now() then
      days := days || jsonb_build_array(app_day_numbers(uid, d, f, f + interval '1 day'));
    end if;
    d := d + 1;
  end loop;
  return jsonb_build_object('version', 1, 'days', days);
end $$;
revoke all on function connection_history(text, date, date, text, integer) from public;
grant execute on function connection_history(text, date, date, text, integer) to anon, authenticated;

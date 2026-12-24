-- 1d1 backend. tables live in a private schema; the site can only call the functions below.
-- every call carries a secret token that says which player it is. dice are rolled here, not in the browser.
create schema if not exists app;
revoke all on schema app from public;

create table app.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  topic text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  name text not null,
  rev bigint not null default 1,
  scene text not null default '',
  fight jsonb,
  look jsonb not null default '{}',
  adventure int not null default 1,
  closed boolean not null default false, -- between adventures: the last one ended and nobody has set a scene yet
  created_at timestamptz not null default now()
);
create table app.members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references app.rooms on delete cascade,
  name text not null,
  is_gm boolean not null default false,
  recovery_hash text,
  prefs jsonb not null default '{"game":true,"table":true}',
  active_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index members_name on app.members (room_id, lower(name));
create table app.tokens (
  hash text primary key,
  member_id uuid not null references app.members on delete cascade
);
create index tokens_member on app.tokens (member_id);
create table app.characters (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references app.rooms on delete cascade,
  owner uuid not null references app.members on delete cascade,
  npc boolean not null default false,
  name text not null,
  template text not null default '',
  aspects jsonb not null default '[]',
  notes text not null default '',
  class text not null default '',
  created_at timestamptz not null default now()
);
create index characters_room on app.characters (room_id);
create index characters_owner on app.characters (owner);
-- classes belong to everyone, not to a game. a game just ticks the ones it uses.
create table app.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  body text not null,
  examples jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table app.game_classes (
  room_id uuid not null references app.rooms on delete cascade,
  class_id uuid not null references app.classes on delete cascade,
  primary key (room_id, class_id)
);
create index game_classes_class on app.game_classes (class_id);
create table app.messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references app.rooms on delete cascade,
  rev bigint not null,
  channel text not null check (channel in ('game','table')),
  kind text not null,
  member_id uuid references app.members on delete set null,
  speaker text not null default '',
  body text not null default '',
  data jsonb not null default '{}',
  visible_to uuid[],
  edited boolean not null default false,
  deleted boolean not null default false,
  pushed boolean not null default false,
  key text, -- made up by the sender, so sending again after a dropped connection can't post twice
  created_at timestamptz not null default now()
);
create index messages_room_rev on app.messages (room_id, rev);
create index messages_room_id on app.messages (room_id, id);
create index messages_member on app.messages (member_id);
create unique index messages_key on app.messages (member_id, key) where key is not null;
create table app.push_subs (
  endpoint text primary key,
  member_id uuid not null references app.members on delete cascade,
  p256dh text not null,
  auth text not null
);
create index push_subs_member on app.push_subs (member_id);
create table app.push_keys (id int primary key check (id = 1), keys jsonb not null);

alter table app.rooms enable row level security;
alter table app.members enable row level security;
alter table app.tokens enable row level security;
alter table app.characters enable row level security;
alter table app.classes enable row level security;
alter table app.game_classes enable row level security;
alter table app.messages enable row level security;
alter table app.push_subs enable row level security;
alter table app.push_keys enable row level security;

-- ---------- helpers ----------
create function app.hash(t text) returns text language sql immutable set search_path = '' as
$$ select encode(extensions.digest(coalesce(t,''), 'sha256'), 'hex') $$;

create function app.code(n int) returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + get_byte(b, i) % 31, 1), '')
  from (select extensions.gen_random_bytes(n) b) x, generate_series(0, n - 1) i
$$;

create function app.me(t text) returns app.members language plpgsql stable set search_path = '' as $$
declare m app.members;
begin
  select mm.* into m from app.tokens k join app.members mm on mm.id = k.member_id where k.hash = app.hash(t);
  if m.id is null then raise exception 'signed out'; end if;
  return m;
end $$;

create function app.clean(t text, n int) returns text language sql immutable set search_path = '' as
$$ select left(btrim(coalesce(t,''), E' \n\t\r'), n) $$;

-- bump the room's revision and poke everyone listening. the poke carries no content.
create function app.bump(r uuid) returns bigint language plpgsql volatile set search_path = '' as $$
declare v bigint; tp text;
begin
  update app.rooms set rev = rev + 1 where id = r returning rev, topic into v, tp;
  perform realtime.send(jsonb_build_object('rev', v), 'poke', tp, false);
  return v;
end $$;

create function app.post(r uuid, ch text, k text, mem uuid, sp text, b text, d jsonb default '{}', vis uuid[] default null)
returns bigint language plpgsql volatile set search_path = '' as $$
declare v bigint := app.bump(r); i bigint;
begin
  insert into app.messages (room_id, rev, channel, kind, member_id, speaker, body, data, visible_to)
  values (r, v, ch, k, mem, sp, b, coalesce(d,'{}'), vis) returning id into i;
  return i;
end $$;

create function app.look(l jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if l is null or jsonb_typeof(l) <> 'object' or length(l::text) > 400 then raise exception 'bad look'; end if;
  return l;
end $$;

create function app.issue(mem uuid) returns text language plpgsql volatile set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into app.tokens values (app.hash(t), mem);
  return t;
end $$;

create function app.d6(n int) returns int[] language plpgsql volatile set search_path = '' as $$
declare o int[] := '{}'; b int;
begin
  while cardinality(o) < n loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    if b < 252 then o := o || (1 + b % 6); end if;  -- drop the last 4 values so faces stay even odds
  end loop;
  return o;
end $$;

-- evens are hits. matching pairs: even pair = something good, odd pair = something bad.
create function app.throw(n int, diff int default null) returns jsonb language plpgsql volatile set search_path = '' as $$
declare r int[] := app.d6(n); e int; g int[]; b int[];
begin
  select count(*) into e from unnest(r) x where x % 2 = 0;
  select coalesce(array_agg(x order by x) filter (where x % 2 = 0), '{}'), coalesce(array_agg(x order by x) filter (where x % 2 = 1), '{}')
    into g, b from (select x from unnest(r) x group by x having count(*) > 1) q;
  return jsonb_build_object('rolls', r, 'evens', e, 'good', g, 'bad', b,
    'seed', get_byte(extensions.gen_random_bytes(1),0) * 256 + get_byte(extensions.gen_random_bytes(1),0),
    'difficulty', diff, 'success', case when diff is null then null else e >= diff end);
end $$;

create function app.aspect(c app.characters, a text) returns jsonb language sql stable set search_path = '' as
$$ select x from jsonb_array_elements(c.aspects) x where x->>'id' = a $$;

create function app.char_for(m app.members, c uuid) returns app.characters language plpgsql stable set search_path = '' as $$
declare o app.characters;
begin
  select * into o from app.characters where id = c and room_id = m.room_id and (owner = m.id or m.is_gm);
  if o.id is null then raise exception 'not your character'; end if;
  return o;
end $$;

create function app.room_classes(r uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'body', c.body, 'examples', c.examples) order by c.created_at), '[]')
  from app.game_classes g join app.classes c on c.id = g.class_id where g.room_id = r $$;

create function app.last_end(r uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(max(id), 0) from app.messages where room_id = r and kind = 'end' $$;

-- is the game waiting on this person? their move in a fight, a roll called for them, or growth to roll
create function app.waiting(m app.members) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from app.rooms r join app.characters c on c.room_id = r.id where r.id = m.room_id and c.owner = m.id and not (r.fight->>'over')::boolean
      and c.id::text = case when r.fight->>'phase' = 'defend' then r.fight->'atk'->>'target' else r.fight->>'turn' end)
    or exists (select 1 from app.messages q join app.characters c on c.room_id = q.room_id where q.room_id = m.room_id and c.owner = m.id and q.kind = 'call' and not q.deleted
      and q.data->'for' ? c.id::text and q.id > coalesce((select max(id) from app.messages where room_id = m.room_id and kind in ('scene','end') and not deleted), 0)
      and not exists (select 1 from app.messages x where x.room_id = m.room_id and x.id > q.id and x.kind = 'roll' and not x.deleted and x.data->>'call' = q.id::text and x.data->>'char' = c.id::text))
    or exists (select 1 from app.rooms r join app.messages e on e.id = app.last_end(r.id), jsonb_array_elements(e.data->'chars') u, jsonb_array_elements(u->'aspects') a, app.characters c, jsonb_array_elements(c.aspects) n
      where r.id = m.room_id and r.closed and c.id::text = u->>'char' and c.owner = m.id and n->>'id' = a->>'id' and (n->>'rating')::int < 6
      and not exists (select 1 from app.messages x where x.room_id = m.room_id and x.id > e.id and x.kind = 'grow' and x.data->>'char' = u->>'char' and x.data->>'aid' = a->>'id')) $$;

-- a plain npc's only aspect is its own name, so don't say the name twice
create function app.loss(nm text, asp text, n int) returns text language sql immutable set search_path = '' as $$
  select case when n = 0 and asp = nm then nm || ' is out' when n = 0 then nm || ' is out: ' || asp || ' hit 0'
    when asp = nm then nm || ' loses a die (' || n || ' left)' else nm || ' loses a die from ' || asp || ' (' || n || ' left)' end $$;

-- ---------- rooms and players ----------
create function public.create_room(p_room text, p_name text, p_look jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.rooms; m uuid; nm text := app.clean(p_name, 30);
begin
  if nm = '' then raise exception 'pick a name'; end if;
  insert into app.rooms (code, name, look) values (app.code(10), coalesce(nullif(app.clean(p_room, 60), ''), 'untitled'), app.look(p_look)) returning * into r;
  insert into app.members (room_id, name, is_gm) values (r.id, nm, true) returning id into m;
  return jsonb_build_object('token', app.issue(m), 'code', r.code);
end $$;

create function public.room_peek(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', name) from app.rooms where code = lower(btrim(p_code)) $$;

create function public.join_room(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.rooms; m uuid; nm text := app.clean(p_name, 30);
begin
  select * into r from app.rooms where code = lower(btrim(p_code));
  if r.id is null then raise exception 'no such room'; end if;
  if nm = '' then raise exception 'pick a name'; end if;
  if (select count(*) from app.members where room_id = r.id) >= 40 then raise exception 'room is full'; end if;
  begin
    insert into app.members (room_id, name) values (r.id, nm) returning id into m;
  exception when unique_violation then
    raise exception 'that name is taken. if it''s you, use your recovery code';
  end;
  perform app.post(r.id, 'table', 'system', null, '', nm || ' joined');
  return jsonb_build_object('token', app.issue(m), 'code', r.code);
end $$;

create function public.recovery_code(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); c text := app.code(16);
begin
  update app.members set recovery_hash = app.hash(c) where id = m.id;
  return (select code from app.rooms where id = m.room_id) || '-' || c;
end $$;

create function public.restore(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m app.members; p text := lower(btrim(p_code)); rc text := split_part(p, '-', 1);
begin
  select mm.* into m from app.members mm join app.rooms r on r.id = mm.room_id
    where r.code = rc and mm.recovery_hash = app.hash(split_part(p, '-', 2));
  if m.id is null then raise exception 'that code doesn''t work'; end if;
  return jsonb_build_object('token', app.issue(m.id), 'code', rc);
end $$;

create function public.sync(p_token text, p_since bigint default 0, p_active boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); r app.rooms; ms jsonb; lo bigint := 0;
begin
  update app.members set active_until = case when p_active then now() + interval '40 seconds' end
    where id = m.id and (p_active or active_until is not null);
  select * into r from app.rooms where id = m.room_id;
  if p_since >= r.rev then return jsonb_build_object('rev', r.rev); end if;
  if p_since = 0 then -- the first load gets the last 150, plus every scene and ending before that so you can jump around
    select coalesce(min(id), 0) into lo from (select x.id from app.messages x where x.room_id = r.id and not x.deleted
      and (x.visible_to is null or m.id = any(x.visible_to)) order by x.id desc limit 150) q;
  end if;
  select coalesce(jsonb_agg(to_jsonb(q) - 'room_id' - 'pushed' - 'rev' order by q.id), '[]') into ms from (
    select x.* from app.messages x
    where x.room_id = r.id and x.rev > p_since and (x.visible_to is null or m.id = any(x.visible_to))
      and (p_since > 0 or (not x.deleted and (x.id >= lo or x.kind in ('scene','end','grow'))))
    order by x.id desc limit 1000) q;
  return jsonb_build_object('rev', r.rev, 'messages', ms, 'low', lo,
    'more', exists (select 1 from app.messages x where x.room_id = r.id and x.id < lo and not x.deleted and (x.visible_to is null or m.id = any(x.visible_to))),
    'me', jsonb_build_object('id', m.id, 'name', m.name, 'gm', m.is_gm, 'prefs', m.prefs, 'wait', app.waiting(m)),
    'room', jsonb_build_object('code', r.code, 'topic', r.topic, 'name', r.name, 'scene', r.scene, 'classes', app.room_classes(r.id), 'fight', r.fight, 'look', r.look, 'adventure', r.adventure, 'closed', r.closed),
    'members', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'gm', is_gm) order by created_at) from app.members where room_id = r.id),
    'characters', (select coalesce(jsonb_agg(to_jsonb(c) - 'room_id' order by c.npc, c.created_at), '[]') from app.characters c
      where c.room_id = r.id and (m.is_gm or not c.npc)));
end $$;

-- the front page: how each of your games is doing. games that don't come back are gone.
create function public.glance(p_games jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'gm', m.is_gm, 'me', m.name, 'scene', r.scene, 'adventure', r.adventure, 'closed', r.closed, 'wait', app.waiting(m),
    'new', (select count(*) from (select 1 from app.messages x where x.room_id = r.id and not x.deleted and x.kind not in ('system','grow') and x.member_id is distinct from m.id
      and (x.visible_to is null or m.id = any(x.visible_to)) and x.id > case when x.channel = 'game' then (g->>'game')::bigint else (g->>'table')::bigint end limit 100) q))), '[]')
  from (select e from jsonb_array_elements(p_games) e limit 60) j(g) join app.tokens t on t.hash = app.hash(j.g->>'token') join app.members m on m.id = t.member_id join app.rooms r on r.id = m.room_id $$;

create function public.older(p_token text, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  return (select coalesce(jsonb_agg(to_jsonb(q) - 'room_id' - 'pushed' - 'rev' order by q.id), '[]') from (
    select * from app.messages where room_id = m.room_id and id < p_before and not deleted
      and (visible_to is null or m.id = any(visible_to)) order by id desc limit 100) q);
end $$;

create function public.update_room(p_token text, p_name text default null, p_look jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  if not m.is_gm then raise exception 'gm only'; end if;
  update app.rooms set name = coalesce(nullif(app.clean(p_name, 60), ''), name),
    look = case when p_look is null then look else app.look(p_look) end where id = m.room_id;
  perform app.bump(m.room_id);
end $$;

create function public.delete_room(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  if not m.is_gm then raise exception 'gm only'; end if;
  perform app.bump(m.room_id);
  delete from app.rooms where id = m.room_id;
end $$;

create function public.set_prefs(p_token text, p_game boolean, p_table boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  update app.members set prefs = jsonb_build_object('game', p_game, 'table', p_table) where id = m.id;
  perform app.bump(m.room_id);
end $$;

-- ---------- talking ----------
create function public.say(p_token text, p_channel text, p_kind text, p_body text, p_char uuid default null, p_to uuid default null, p_difficulty int default null, p_for uuid[] default null, p_key text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); b text := app.clean(p_body, 4000); c app.characters; vis uuid[]; d jsonb := '{}'; sp text := m.name; ids jsonb; nms jsonb; i bigint; shut boolean;
begin
  if p_key is not null then
    select id into i from app.messages where member_id = m.id and key = left(p_key, 40);
    if i is not null then return i; end if;
  end if;
  if p_kind not in ('say','do','narrate','scene','call') then raise exception 'bad message'; end if;
  if p_kind in ('scene','call','narrate') and not m.is_gm then raise exception 'gm only'; end if;
  if b = '' and p_kind <> 'call' then raise exception 'say something'; end if;
  if p_kind <> 'say' or p_channel = 'game' then
    select closed into shut from app.rooms where id = m.room_id for update;
    if shut and p_kind <> 'scene' then raise exception 'the adventure is over. the next one starts when the gm sets a scene'; end if;
  end if;
  if p_kind = 'call' then
    if p_difficulty is null or p_difficulty not between 1 and 6 then raise exception 'pick a difficulty'; end if;
    d := jsonb_build_object('difficulty', p_difficulty);
    if cardinality(p_for) > 0 then
      select jsonb_agg(id order by created_at), jsonb_agg(name order by created_at) into ids, nms from app.characters where room_id = m.room_id and id = any(p_for);
      if ids is null then raise exception 'who?'; end if;
      d := d || jsonb_build_object('for', ids, 'names', nms);
    end if;
  end if;
  if p_kind = 'scene' then update app.rooms set scene = left(b, 120), adventure = adventure + closed::int, closed = false where id = m.room_id; end if;
  if p_char is null and (p_kind = 'do' or (p_kind = 'say' and p_channel = 'game')) then raise exception 'you need a character for that'; end if;
  if p_channel = 'game' and p_char is not null then
    c := app.char_for(m, p_char); sp := c.name; d := d || jsonb_build_object('char', c.id);
  end if;
  if p_to is not null and p_channel = 'table' then
    if not exists (select 1 from app.members where id = p_to and room_id = m.room_id) then raise exception 'who?'; end if;
    vis := array[m.id, p_to];
    d := d || jsonb_build_object('to', (select name from app.members where id = p_to));
  end if;
  i := app.post(m.room_id, case when p_kind = 'say' then p_channel else 'game' end, p_kind, m.id, sp, b, d, vis);
  if p_key is not null then update app.messages set key = left(p_key, 40) where id = i; end if;
  return i;
end $$;

create function public.edit_message(p_token text, p_id bigint, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); b text := app.clean(p_body, 4000);
begin
  if b = '' then raise exception 'say something'; end if;
  update app.messages set body = b, edited = true, rev = app.bump(m.room_id)
    where id = p_id and room_id = m.room_id and member_id = m.id and kind in ('say','do','narrate','scene','attack','clash') and not deleted;
  if not found then raise exception 'can''t edit that'; end if;
end $$;

create function public.delete_message(p_token text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  update app.messages set body = '', data = '{}', deleted = true, rev = app.bump(m.room_id)
    where id = p_id and room_id = m.room_id and (member_id = m.id or (m.is_gm and visible_to is null)) and not deleted and kind not in ('end','grow')
      and (kind not in ('roll','attack','clash') or m.is_gm);
  if not found then raise exception 'can''t delete that'; end if;
end $$;

-- ---------- characters ----------
create function public.save_character(p_token text, p_id uuid, p_name text, p_npc boolean, p_template text, p_aspects jsonb, p_notes text, p_class text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); a jsonb; o app.characters; nm text := app.clean(p_name, 60); i uuid;
begin
  if nm = '' then raise exception 'give them a name'; end if;
  if jsonb_typeof(p_aspects) <> 'array' or jsonb_array_length(p_aspects) not between 1 and 12 then raise exception 'needs 1 to 12 aspects'; end if;
  select jsonb_agg(jsonb_build_object('id', coalesce(nullif(left(x->>'id', 20), ''), app.code(8)), 'text', app.clean(x->>'text', 120),
      'rating', q.r, 'cur', greatest(0, least(q.r, coalesce((x->>'cur')::int, q.r)))) order by n)
    into a from jsonb_array_elements(p_aspects) with ordinality t(x, n),
      lateral (select greatest(1, least(6, coalesce((x->>'rating')::int, 1))) r) q;
  if exists (select 1 from jsonb_array_elements(a) x where x->>'text' = '') then raise exception 'fill in every aspect'; end if;
  if p_id is null then
    if (select count(*) from app.characters where room_id = m.room_id) >= 200 then raise exception 'too many characters'; end if;
    insert into app.characters (room_id, owner, npc, name, template, aspects, notes, class)
      values (m.room_id, m.id, m.is_gm and coalesce(p_npc, false), nm, app.clean(p_template, 400), a, app.clean(p_notes, 8000), app.clean(p_class, 40)) returning id into i;
  else
    o := app.char_for(m, p_id); i := o.id;
    update app.characters set name = nm, aspects = a, notes = app.clean(p_notes, 8000) where id = i;
  end if;
  perform app.bump(m.room_id);
  return i;
end $$;

create function public.delete_character(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); c app.characters := app.char_for(m, p_id);
begin
  if exists (select 1 from app.rooms r, jsonb_array_elements(r.fight->'fighters') f where r.id = m.room_id and f->>'char' = p_id::text)
    then raise exception 'they''re in a fight'; end if;
  delete from app.characters where id = c.id;
  perform app.bump(m.room_id);
end $$;

-- ---------- classes ----------
-- the sentence marks each aspect with brackets around exactly one blank: a [_] who's [good at _]
-- anyone at any table can write, change or delete one. it changes for every game that uses it; characters already made keep their own words.
create function app.poke_class(c uuid) returns void language sql volatile set search_path = '' as $$
  select app.bump(room_id) from app.game_classes where class_id = c order by room_id $$;

create function public.save_class(p_token text, p_id uuid, p_name text, p_body text, p_examples jsonb default '[]', p_use boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); nm text := app.clean(p_name, 40); b text := app.clean(p_body, 400); n int; ex jsonb; i uuid;
begin
  if nm = '' then raise exception 'give the class a name'; end if;
  n := length(b) - length(replace(b, '_', ''));
  if n not between 1 and 6 then raise exception 'a class needs 1 to 6 blanks'; end if;
  if regexp_replace(b, '\[[^][_]*_[^][_]*\]', '', 'g') ~ '[][_]' then raise exception 'every blank needs its own aspect'; end if;
  if jsonb_typeof(coalesce(p_examples, '[]')) <> 'array' then raise exception 'bad examples'; end if;
  select coalesce(jsonb_agg(app.clean(x, 80) order by o), '[]') into ex from jsonb_array_elements_text(coalesce(p_examples, '[]')) with ordinality t(x, o) where o <= n;
  if p_id is null then
    if (select count(*) from app.classes) >= 1000 then raise exception 'that''s a lot of classes. delete one first'; end if;
    insert into app.classes (name, body, examples) values (nm, b, ex) returning id into i;
    if p_use and m.is_gm then insert into app.game_classes values (m.room_id, i); end if;
  else
    update app.classes set name = nm, body = b, examples = ex where id = p_id returning id into i;
    if i is null then raise exception 'someone deleted that class'; end if;
  end if;
  perform app.poke_class(i);
  return i;
end $$;

create function public.use_class(p_token text, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  if not m.is_gm then raise exception 'gm only'; end if;
  if p_on then insert into app.game_classes select m.room_id, id from app.classes where id = p_id on conflict do nothing;
  else delete from app.game_classes where room_id = m.room_id and class_id = p_id; end if;
  perform app.bump(m.room_id);
end $$;

create function public.delete_class(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  perform app.poke_class(p_id);
  delete from app.classes where id = p_id;
end $$;

create function public.class_library(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'body', c.body, 'examples', c.examples,
      'uses', (select count(*) from app.game_classes g where g.class_id = c.id)) order by lower(c.name), c.created_at), '[]') from app.classes c);
end $$;

-- ---------- dice ----------
-- dice only roll outside a fight when the gm calls for it, once per character, at the difficulty the gm set.
-- a call can name who it's for. if it doesn't, anyone may answer.
create function public.roll(p_token text, p_char uuid, p_aspect text, p_call bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); c app.characters; a jsonb; q app.messages;
begin
  perform 1 from app.rooms where id = m.room_id for update;
  select * into q from app.messages where id = p_call and room_id = m.room_id and kind = 'call' and not deleted;
  if q.id is null then raise exception 'wait for the gm to call for a roll'; end if;
  if q.id < app.last_end(m.room_id) then raise exception 'that moment has passed'; end if;
  c := app.char_for(m, p_char); a := app.aspect(c, p_aspect);
  if q.data ? 'for' and not q.data->'for' ? c.id::text then raise exception 'that roll isn''t for %', c.name; end if;
  if exists (select 1 from app.messages where room_id = m.room_id and id > p_call and kind = 'roll' and not deleted
    and data->>'call' = p_call::text and data->>'char' = p_char::text) then raise exception 'already rolled for that'; end if;
  if a is null then raise exception 'no such aspect'; end if;
  if (a->>'cur')::int < 1 then raise exception 'that aspect is spent'; end if;
  return app.post(m.room_id, 'game', 'roll', m.id, c.name, '',
    app.throw((a->>'cur')::int, (q.data->>'difficulty')::int) || jsonb_build_object('aspect', a->>'text', 'aid', p_aspect, 'char', c.id, 'call', p_call));
end $$;

create function app.set_cur(c uuid, a text, delta int) returns int language plpgsql volatile set search_path = '' as $$
declare v int;
begin
  update app.characters set aspects = (select jsonb_agg(case when x->>'id' = a
      then jsonb_set(x, '{cur}', to_jsonb(greatest(0, (x->>'cur')::int + delta))) else x end order by n)
    from jsonb_array_elements(aspects) with ordinality t(x, n)) where id = c;
  select (x->>'cur')::int into v from app.characters ch, jsonb_array_elements(ch.aspects) x where ch.id = c and x->>'id' = a;
  return v;
end $$;

create function app.heal(ids uuid[]) returns void language sql volatile set search_path = '' as $$
  update app.characters set aspects = (select jsonb_agg(jsonb_set(x, '{cur}', x->'rating') order by n)
    from jsonb_array_elements(aspects) with ordinality t(x, n)) where id = any(ids) $$;

create function public.fight_start(p_token text, p_chars uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); f jsonb; names text;
begin
  if not m.is_gm then raise exception 'gm only'; end if;
  perform 1 from app.rooms where id = m.room_id for update;
  if (select closed from app.rooms where id = m.room_id) then raise exception 'set a scene first'; end if;
  if (select fight from app.rooms where id = m.room_id) is not null then raise exception 'already fighting'; end if;
  select jsonb_agg(jsonb_build_object('char', id, 'name', name, 'npc', npc, 'out', false, 'hurt', '[]'::jsonb) order by array_position(p_chars, id)),
    string_agg(name, ', ' order by array_position(p_chars, id))
    into f, names from app.characters where room_id = m.room_id and id = any(p_chars);
  if coalesce(jsonb_array_length(f), 0) < 2 then raise exception 'a fight needs two'; end if;
  update app.rooms set fight = jsonb_build_object('round', 1, 'turn', f->0->'char', 'phase', 'attack', 'atk', null, 'fighters', f, 'over', false) where id = m.room_id;
  perform app.post(m.room_id, 'game', 'fight', null, '', 'a fight breaks out: ' || names, '{"event":"start"}');
end $$;

-- combat is turn by turn. the attacker describes a move and picks an aspect, the target answers the same way,
-- then both roll together. fewer evens loses a die from the aspect used. a tie costs nothing. an aspect at 0 puts you out.
-- npcs and players are two sides; if everyone is on the same side it's last one standing.
create function app.next_turn(f jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare n int := jsonb_array_length(f->'fighters'); i int; k int; r int := (f->>'round')::int;
begin
  select o - 1 into i from jsonb_array_elements(f->'fighters') with ordinality t(e, o) where e->'char' = f->'turn';
  for k in 1..n loop
    i := i + 1; if i >= n then i := 0; r := r + 1; end if;
    exit when not (f->'fighters'->i->>'out')::boolean;
  end loop;
  return f || jsonb_build_object('round', r, 'turn', f->'fighters'->i->'char', 'phase', 'attack', 'atk', null);
end $$;

create function app.fight_side(f jsonb, x jsonb) returns text language sql immutable set search_path = '' as $$
  select case when (select count(distinct e->>'npc') from jsonb_array_elements(f->'fighters') e) = 2 then x->>'npc' else x->>'char' end $$;

create function public.fight_act(p_token text, p_char uuid, p_aspect text, p_text text, p_target uuid default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); c app.characters; o app.characters; a jsonb; oa jsonb; f jsonb; k jsonb; b text := app.clean(p_text, 4000);
  da jsonb; dd jsonb; lines text[] := '{}'; l app.characters; la jsonb; left_ int; hurt jsonb; sides int; win text; i bigint;
begin
  select fight into f from app.rooms where id = m.room_id for update;
  if f is null or (f->>'over')::boolean then raise exception 'no fight on'; end if;
  c := app.char_for(m, p_char);
  if b = '' then raise exception 'describe it'; end if;
  a := app.aspect(c, p_aspect);
  if a is null then raise exception 'pick an aspect'; end if;
  if (a->>'cur')::int < 1 then raise exception 'that aspect is spent'; end if;

  if f->>'phase' = 'attack' then
    if f->>'turn' <> c.id::text then raise exception 'not your turn'; end if;
    select e into k from jsonb_array_elements(f->'fighters') e where e->>'char' = p_target::text and not (e->>'out')::boolean and p_target <> c.id;
    if k is null then raise exception 'pick a target'; end if;
    i := app.post(m.room_id, 'game', 'attack', m.id, c.name, b, jsonb_build_object('char', c.id, 'aspect', a->>'text', 'aid', p_aspect, 'dice', a->'cur', 'target', k->>'name'));
    update app.rooms set fight = f || jsonb_build_object('phase', 'defend', 'atk', jsonb_build_object('char', c.id, 'name', c.name, 'target', p_target, 'aid', p_aspect, 'aspect', a->>'text', 'text', b))
      where id = m.room_id;
    return i;
  end if;

  k := f->'atk';
  if k->>'target' <> c.id::text then raise exception 'not your turn'; end if;
  select * into o from app.characters where id = (k->>'char')::uuid;
  oa := app.aspect(o, k->>'aid');
  da := app.throw(greatest(1, coalesce((oa->>'cur')::int, 1))) || jsonb_build_object('name', o.name, 'aspect', k->>'aspect');
  dd := app.throw((a->>'cur')::int) || jsonb_build_object('name', c.name, 'aspect', a->>'text');
  if da->'evens' = dd->'evens' then lines := array['a tie. nobody gives ground'];
  else
    if (da->>'evens')::int > (dd->>'evens')::int then l := c; la := a; else l := o; la := oa; end if;
    left_ := app.set_cur(l.id, la->>'id', -1);
    select coalesce(jsonb_agg(jsonb_build_object('text', x->'text', 'cur', x->'cur', 'rating', x->'rating') order by n) filter (where x->'cur' <> x->'rating'), '[]') into hurt
      from app.characters ch, jsonb_array_elements(ch.aspects) with ordinality t(x, n) where ch.id = l.id;
    lines := array[app.loss(l.name, la->>'text', left_)];
    f := jsonb_set(f, '{fighters}', (select jsonb_agg(case when e->>'char' = l.id::text then e || jsonb_build_object('hurt', hurt, 'out', left_ = 0) else e end order by n)
      from jsonb_array_elements(f->'fighters') with ordinality t(e, n)));
  end if;
  select count(distinct app.fight_side(f, e)), string_agg(e->>'name', ' and ') into sides, win from jsonb_array_elements(f->'fighters') e where not (e->>'out')::boolean;
  if sides < 2 then
    lines := lines || (win || case when win like '% and %' then ' win the fight' else ' wins the fight' end);
    f := f || '{"over":true,"atk":null}';
  else f := app.next_turn(f); end if;
  update app.rooms set fight = f where id = m.room_id;
  return app.post(m.room_id, 'game', 'clash', m.id, c.name, b, jsonb_build_object('char', c.id, 'aid', p_aspect, 'a', da, 'd', dd, 'lines', lines));
end $$;

create function public.fight_skip(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); f jsonb; c app.characters;
begin
  select fight into f from app.rooms where id = m.room_id for update;
  if f is null or (f->>'over')::boolean then raise exception 'no fight on'; end if;
  select * into c from app.characters where id = (f->>'turn')::uuid;
  if not m.is_gm and (c.owner <> m.id or f->>'phase' <> 'attack') then raise exception 'not your turn'; end if;
  update app.rooms set fight = app.next_turn(f) where id = m.room_id;
  perform app.post(m.room_id, 'game', 'fight', null, '', c.name || ' lets the moment pass', '{"event":"skip"}');
end $$;

create function public.fight_end(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); f jsonb;
begin
  if not m.is_gm then raise exception 'gm only'; end if;
  select fight into f from app.rooms where id = m.room_id for update;
  if f is null then return; end if;
  perform app.heal(array(select (e->>'char')::uuid from jsonb_array_elements(f->'fighters') e));
  update app.rooms set fight = null where id = m.room_id;
  perform app.post(m.room_id, 'game', 'fight', null, '', 'the fight ends', '{"event":"end"}');
end $$;

-- ---------- adventures ----------
-- ending one closes the story until the next scene, gives everyone their dice back and lists what each character used.
create function public.end_adventure(p_token text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); r app.rooms; e bigint; d jsonb; u jsonb;
begin
  if not m.is_gm then raise exception 'gm only'; end if;
  select * into r from app.rooms where id = m.room_id for update;
  if r.closed then raise exception 'it''s already over'; end if;
  e := app.last_end(r.id);
  select jsonb_build_object('n', r.adventure, 'first', min(x.id), 'from', min(x.created_at), 'scenes', count(*) filter (where x.kind = 'scene'),
      'rolls', count(*) filter (where x.kind in ('roll','clash')), 'fights', count(*) filter (where x.kind = 'fight' and x.data->>'event' = 'start'))
    into d from app.messages x where x.room_id = r.id and x.id > e and x.channel = 'game' and x.kind <> 'grow' and not x.deleted;
  if d->>'first' is null then raise exception 'nothing has happened yet'; end if;
  d := d || jsonb_build_object('out', (select coalesce(jsonb_agg(distinct split_part(l, ' is out', 1)), '[]') from app.messages x, jsonb_array_elements_text(x.data->'lines') l
    where x.room_id = r.id and x.id > e and x.kind = 'clash' and not x.deleted and l like '% is out%'));
  with used as (select x.data->>'char' c, x.data->>'aid' i, case when x.kind = 'clash' then x.data->'d'->>'aspect' else x.data->>'aspect' end t
    from app.messages x where x.room_id = r.id and x.id > e and x.kind in ('roll','attack','clash') and not x.deleted)
  select coalesce(jsonb_agg(jsonb_build_object('char', q.id, 'name', q.name, 'aspects', q.a) order by q.created_at), '[]') into u from (
    select c.id, c.name, c.created_at, jsonb_agg(jsonb_build_object('id', a->>'id', 'text', a->>'text', 'rating', a->'rating') order by n) a
    from app.characters c, jsonb_array_elements(c.aspects) with ordinality t(a, n)
    where c.room_id = r.id and not c.npc and exists (select 1 from used where used.c = c.id::text and (used.i = a->>'id' or (used.i is null and used.t = a->>'text')))
    group by c.id) q;
  perform app.heal(array(select id from app.characters where room_id = r.id));
  update app.rooms set fight = null, closed = true where id = r.id;
  return app.post(r.id, 'game', 'end', m.id, '', '', d || jsonb_build_object('chars', u));
end $$;

-- growth: once per aspect used in the last adventure, roll its dice. if every one is even, it gains a die.
create function public.grow(p_token text, p_char uuid, p_aspect text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); e bigint; c app.characters; a jsonb; n int; t jsonb; up boolean;
begin
  perform 1 from app.rooms where id = m.room_id for update;
  c := app.char_for(m, p_char); a := app.aspect(c, p_aspect); e := app.last_end(m.room_id);
  if a is null or not exists (select 1 from app.messages x, jsonb_array_elements(x.data->'chars') u, jsonb_array_elements(u->'aspects') q
    where x.id = e and u->>'char' = c.id::text and q->>'id' = p_aspect) then raise exception 'only what you used can grow'; end if;
  if exists (select 1 from app.messages x where x.room_id = m.room_id and x.id > e and x.kind = 'grow' and x.data->>'char' = c.id::text and x.data->>'aid' = p_aspect)
    then raise exception 'already rolled that one'; end if;
  n := (a->>'rating')::int;
  if n >= 6 then raise exception 'that can''t go any higher'; end if;
  t := app.throw(n); up := (t->>'evens')::int = n;
  if up then
    update app.characters set aspects = (select jsonb_agg(case when x->>'id' = p_aspect then x || jsonb_build_object('rating', n + 1, 'cur', (x->>'cur')::int + 1) else x end order by o)
      from jsonb_array_elements(aspects) with ordinality q(x, o)) where id = c.id;
  end if;
  return app.post(m.room_id, 'game', 'grow', m.id, c.name, '', t || jsonb_build_object('char', c.id, 'aid', p_aspect, 'aspect', a->>'text', 'end', e, 'grew', up, 'to', n + up::int));
end $$;

-- ---------- notifications ----------
create function public.save_push(p_token text, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin
  if p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|push\.apple\.com|windows\.com)/' or length(p_endpoint) > 1000 then raise exception 'unknown push service'; end if;
  insert into app.push_subs values (p_endpoint, m.id, left(p_p256dh, 200), left(p_auth, 100))
    on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create function public.drop_push(p_token text, p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token);
begin delete from app.push_subs where endpoint = p_endpoint and member_id = m.id; end $$;

-- called only by the push function. hands out each message once.
create function public.push_claim(p_token text, p_msg bigint, p_test boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m app.members := app.me(p_token); x app.messages; r app.rooms; mv text;
begin
  select * into r from app.rooms where id = m.room_id;
  if p_test then
    return jsonb_build_object('room', r.name, 'code', r.code, 'test', true, 'subs',
      (select coalesce(jsonb_agg(to_jsonb(s) - 'member_id'), '[]') from app.push_subs s where member_id = m.id));
  end if;
  update app.messages set pushed = true where id = p_msg and room_id = m.room_id and member_id = m.id and not pushed and not deleted returning * into x;
  if x.id is null then return null; end if;
  if x.kind in ('attack','clash') and not (r.fight->>'over')::boolean then
    mv := case when r.fight->>'phase' = 'defend' then r.fight->'atk'->>'target' else r.fight->>'turn' end;
  end if;
  return jsonb_build_object('room', r.name, 'code', r.code, 'msg', to_jsonb(x) - 'visible_to', 'subs',
    (select coalesce(jsonb_agg(to_jsonb(s) - 'member_id' || jsonb_build_object('up', exists (select 1 from app.characters c where c.owner = t.id
        and (c.id::text = mv or x.data->'for' ? c.id::text or x.data->'chars' @> jsonb_build_array(jsonb_build_object('char', c.id)))))), '[]')
      from app.push_subs s join app.members t on t.id = s.member_id
      where t.room_id = r.id and t.id <> m.id and coalesce((t.prefs->>x.channel)::boolean, true)
        and (x.visible_to is null or t.id = any(x.visible_to)) and (t.active_until is null or t.active_until < now())));
end $$;
create function public.push_gone(p_endpoints text[]) returns void
language sql security definer set search_path = '' as $$ delete from app.push_subs where endpoint = any(p_endpoints) $$;
create function public.push_keys(p_new jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_new is not null then insert into app.push_keys values (1, p_new) on conflict do nothing; end if;
  return (select keys from app.push_keys where id = 1);
end $$;

revoke execute on all functions in schema app from public, anon, authenticated;
revoke execute on function public.push_claim(text,bigint,boolean), public.push_gone(text[]), public.push_keys(jsonb) from public, anon, authenticated;
grant execute on function public.push_claim(text,bigint,boolean), public.push_gone(text[]), public.push_keys(jsonb) to service_role;

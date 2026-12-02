-- WADs Workspace database setup. Paste all of this into Supabase > SQL Editor and press Run. Safe to run again.
create table if not exists public.docs (
  coll text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (coll, id)
);
alter table public.docs enable row level security;
alter table public.docs replica identity full;

-- who is signed in, matched to a team member by email
create or replace function public.my_member() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_set(data, '{_id}', to_jsonb(id)) from public.docs
  where coll = 'members'
    and lower(data->>'email') = lower(coalesce(auth.jwt()->>'email',''))
    and coalesce(data->>'status','active') <> 'inactive'
  limit 1
$$;
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$ select public.my_member() is not null $$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.my_member()->>'level','') = 'admin' $$;
create or replace function public.is_fulltime() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_member() is not null
     and coalesce(public.my_member()->>'level','') <> 'freelancer'
     and (coalesce(public.my_member()->>'level','') = 'admin' or coalesce(public.my_member()->>'employment','') <> 'freelancer')
$$;
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('member', public.is_member(), 'admin', public.is_admin(), 'fulltime', public.is_fulltime())
$$;

drop policy if exists docs_read on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;

create policy docs_read on public.docs for select to authenticated using (
  case coll
    when 'vault' then public.is_fulltime()
    when 'invoices' then public.is_admin() or id = public.my_member()->>'_id'
    else public.is_member()
  end);

create policy docs_insert on public.docs for insert to authenticated with check (
  case coll
    when 'members' then public.is_admin()
    when 'meta' then public.is_admin()
    when 'payouts' then public.is_admin()
    when 'vault' then public.is_fulltime()
    when 'invoices' then public.is_admin() or id = public.my_member()->>'_id'
    else public.is_member()
  end);

create policy docs_update on public.docs for update to authenticated using (
  case coll
    when 'members' then public.is_admin()
    when 'meta' then public.is_admin()
    when 'payouts' then public.is_admin()
    when 'vault' then public.is_fulltime()
    when 'invoices' then public.is_admin() or id = public.my_member()->>'_id'
    else public.is_member()
  end) with check (
  case coll
    when 'members' then public.is_admin()
    when 'meta' then public.is_admin()
    when 'payouts' then public.is_admin()
    when 'vault' then public.is_fulltime()
    when 'invoices' then public.is_admin() or id = public.my_member()->>'_id'
    else public.is_member()
  end);

create policy docs_delete on public.docs for delete to authenticated using (
  case coll
    when 'members' then public.is_admin()
    when 'meta' then public.is_admin()
    when 'payouts' then public.is_admin()
    when 'vault' then public.is_fulltime()
    when 'invoices' then public.is_admin()
    else public.is_member()
  end);

-- live updates
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- team, settings and name directory carried over from the claude.ai version
insert into public.docs (coll,id,data) values
('members','m11yogcmv6ylj','{"birthday": "", "brands": [], "capacity": null, "code": "AA", "employment": "freelancer", "level": "editor", "name": "amina akhtar", "notionId": "270ff75b-c893-491d-bc39-40b1f96bc8f1", "notionName": "amina akhtar", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','m2d838si36rzf','{"birthday": "", "brands": [], "capacity": null, "code": "F", "employment": "freelancer", "level": "editor", "name": "Frankie", "notionId": "292d872b-594c-8187-a2e8-0002f87b93ea", "notionName": "Frankie", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','m2daos7th6t80','{"birthday": "", "brands": [], "capacity": null, "code": "M", "employment": "freelancer", "level": "editor", "name": "Mavi", "notionId": "3a0d872b-594c-814e-8172-0002fc98089e", "notionName": "Mavi", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','m4rxuzgxj6wkt','{"birthday": "", "brands": [], "capacity": null, "code": "MZ", "employment": "freelancer", "level": "editor", "name": "Muhammad zain", "notionId": "319d872b-594c-81e4-9aa0-000217a51235", "notionName": "Muhammad zain", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','m98z0rlwjhasw','{"birthday": "", "brands": [], "capacity": 4, "code": "HA", "employment": "full time", "level": "editor", "name": "Hasnain Ali", "notionId": "3e3d872b-594c-818e-982b-000260231269", "notionName": "Hasnain Ali", "pods": [], "rate": 80, "showInPlanner": false, "status": "active", "title": ""}'::jsonb),
('members','m9j39v7bt1ybq','{"birthday": "09-04", "brands": [], "capacity": null, "code": "", "employment": "full time", "level": "admin", "name": "John", "notionId": "1afd872b-594c-8148-8eda-00022a6bd622", "pods": [], "rate": 80, "showInPlanner": false, "status": "active", "title": "Ops", "email": "johnelueme@gmail.com"}'::jsonb),
('members','mbsdcauvw6ucm','{"birthday": "", "brands": [], "capacity": null, "code": "SK", "employment": "freelancer", "level": "editor", "name": "Sami King", "notionId": "246d872b-594c-81a2-ae17-0002ca665601", "notionName": "Sami King", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','md3s03p4n71kn','{"birthday": "", "brands": [], "capacity": null, "code": "FJ", "employment": "freelancer", "level": "editor", "name": "Fazlul Joarder", "notionId": "3d4d872b-594c-819a-ae15-00024daf7bdb", "notionName": "Fazlul Joarder", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mdjh4ftkc6ty8','{"birthday": "", "brands": [], "capacity": null, "code": "I", "employment": "freelancer", "level": "editor", "name": "isaiah", "notionId": "3eed872b-594c-8130-bc64-00027e358aeb", "notionName": "isaiah", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','me4x5vyjogxki','{"birthday": "", "brands": [], "capacity": null, "code": "LN", "employment": "full time", "level": "editor", "name": "Lebohang Nkwanyane", "notionId": "2f6d872b-594c-81c4-add7-0002d3fc0b23", "notionName": "Lebohang Nkwanyane", "pods": [], "rate": 80, "showInPlanner": false, "status": "active", "title": ""}'::jsonb),
('members','me8ik676m6uur','{"birthday": "", "brands": [], "capacity": null, "code": "RR", "employment": "freelancer", "level": "editor", "name": "Rohit Raj", "notionId": "384d872b-594c-81b9-b7bd-0002090bc010", "notionName": "Rohit Raj", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mh1jfmvt570r0','{"birthday": "", "brands": [], "capacity": null, "code": "SS", "employment": "freelancer", "level": "editor", "name": "Sujan Subedi", "notionId": "3f2d872b-594c-81e1-a7ba-0002887480e3", "notionName": "Sujan Subedi", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mh4e62ngs6sqp','{"birthday": "", "brands": [], "capacity": null, "code": "OV", "employment": "freelancer", "level": "editor", "name": "ops Vloom", "notionId": "160d872b-594c-8155-aa92-0002cd4e6ae3", "notionName": "ops Vloom", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mhsy99ldnh35z','{"birthday": "", "brands": [], "capacity": 5, "code": "ZS", "employment": "full time", "level": "editor", "name": "Zy Santos", "notionId": "3f6d872b-594c-81f4-8544-00027d3ebcbb", "notionName": "Zy Santos", "payPlans": [{"amount": 80, "from": "2000-01", "type": "concept"}, {"amount": 2200, "from": "2026-12", "type": "retainer"}], "pods": [], "rate": 80, "showInPlanner": false, "status": "active", "title": ""}'::jsonb),
('members','mj3rt0s3b6z0j','{"birthday": "", "brands": [], "capacity": null, "code": "WT", "employment": "freelancer", "level": "editor", "name": "Wahaj Toor", "notionId": "379d872b-594c-8151-b201-0002fe7fc39b", "notionName": "Wahaj Toor", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mjoma438unof8','{"birthday": "", "brands": [], "capacity": null, "code": "MA", "employment": "full time", "level": "admin", "name": "Marzook Ali", "notionId": "3c1d872b-594c-8109-982e-0002aebfce70", "notionName": "Marzook Ali", "pods": [], "rate": 80, "showInPlanner": true, "status": "active", "title": ""}'::jsonb),
('members','mky8m0y5e72is','{"birthday": "", "brands": [], "capacity": null, "code": "IA", "employment": "freelancer", "level": "editor", "name": "Izhar Ali", "notionId": "40cd872b-594c-8185-ab69-0002a952ccad", "notionName": "Izhar Ali", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','ml0w5p77uns0m','{"birthday": "", "brands": [], "capacity": null, "code": "J", "employment": "full time", "level": "admin", "name": "Jonah", "notionId": "313881e1-c3f0-46d9-95b7-20f9433d6561", "notionName": "Jonah", "pods": [], "rate": 80, "showInPlanner": true, "status": "active", "title": ""}'::jsonb),
('members','mnlgltzq2nqtp','{"birthday": "", "brands": [], "capacity": null, "code": "L", "employment": "full time", "level": "admin", "name": "Leyna", "notionId": "912b7fef-d945-4756-aac4-48290afe0412", "notionName": "Leyna", "pods": [], "rate": 80, "showInPlanner": true, "status": "active", "title": ""}'::jsonb),
('members','motpgqmdsh13x','{"birthday": "", "brands": [], "capacity": 5, "code": "RM", "employment": "freelancer", "level": "editor", "name": "RAMS MEDIA", "notionId": "3dbd872b-594c-8141-9612-0002754e067c", "notionName": "RAMS MEDIA", "payPlans": [{"amount": 80, "from": "2000-01", "type": "concept"}, {"amount": 100, "from": "2026-12", "type": "concept"}], "pods": [], "rate": 100, "showInPlanner": false, "status": "active", "title": ""}'::jsonb),
('members','movjsty8bol9d','{"birthday": "", "brands": [], "capacity": 5, "code": "AE", "employment": "full time", "level": "editor", "name": "Abdelrahman Elrawy", "notionId": "d33466d2-45e1-4ce9-8697-e3d87a38bf31", "notionName": "Abdelrahman Elrawy", "pods": [], "rate": 80, "showInPlanner": false, "status": "active", "title": ""}'::jsonb),
('members','mt8bi8tc66zeh','{"birthday": "", "brands": [], "capacity": null, "code": "JM", "employment": "freelancer", "level": "editor", "name": "Jerome Monzon", "notionId": "780f27de-5673-4f32-b8be-704b59438fe1", "notionName": "Jerome Monzon", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mvxrzc3yzh8s0','{"birthday": "", "brands": [], "capacity": null, "code": "XS", "employment": "freelancer", "level": "editor", "name": "X SAMY", "notionId": "26bd872b-594c-8127-8856-000250c241f5", "notionName": "X SAMY", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mxmtun23i6wxa','{"birthday": "", "brands": [], "capacity": null, "code": "MA", "employment": "freelancer", "level": "editor", "name": "Muhammad Aryan", "notionId": "23ed872b-594c-814f-8e7c-000226af8835", "notionName": "Muhammad Aryan", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','myfmlv8lu6tm5','{"birthday": "", "brands": [], "capacity": null, "code": "P", "employment": "freelancer", "level": "editor", "name": "paoloparducho1", "notionId": "359d872b-594c-818c-bfd9-00025916e5b1", "notionName": "paoloparducho1", "pods": [], "rate": 80, "showInPlanner": false, "status": "inactive", "title": ""}'::jsonb),
('members','mzaz3d0tzp98c','{"birthday": "", "brands": [], "capacity": 5, "code": "SD", "employment": "full time", "level": "editor", "name": "shad dtc", "notionId": "401d872b-594c-817b-98cc-0002945637d6", "notionName": "shad dtc", "payPlans": [{"amount": 80, "from": "2000-01", "type": "concept"}, {"amount": 2200, "from": "2026-12", "type": "retainer"}], "pods": [], "rate": 80, "showInPlanner": false, "status": "active", "title": ""}'::jsonb),
('members','mznjtapuchdq3','{"birthday": "", "brands": [], "capacity": 5, "code": "KD", "employment": "full time", "level": "editor", "name": "Karim Darwiesh", "notionId": "419d872b-594c-811b-b1ce-0002b4c27b9c", "notionName": "Karim Darwiesh", "pods": [], "rate": 80, "showInPlanner": false, "status": "active", "title": ""}'::jsonb),
('meta','people','{"names": {"160d872b-594c-8155-aa92-0002cd4e6ae3": "ops Vloom", "23ed872b-594c-814f-8e7c-000226af8835": "Muhammad Aryan", "246d872b-594c-81a2-ae17-0002ca665601": "Sami King", "26bd872b-594c-8127-8856-000250c241f5": "X SAMY", "270ff75b-c893-491d-bc39-40b1f96bc8f1": "amina akhtar", "292d872b-594c-8187-a2e8-0002f87b93ea": "Frankie", "2f6d872b-594c-81c4-add7-0002d3fc0b23": "Lebohang Nkwanyane", "319d872b-594c-81e4-9aa0-000217a51235": "Muhammad zain", "359d872b-594c-818c-bfd9-00025916e5b1": "paoloparducho1", "379d872b-594c-8151-b201-0002fe7fc39b": "Wahaj Toor", "384d872b-594c-81b9-b7bd-0002090bc010": "Rohit Raj", "3a0d872b-594c-814e-8172-0002fc98089e": "Mavi", "3d4d872b-594c-819a-ae15-00024daf7bdb": "Fazlul Joarder", "3dbd872b-594c-8141-9612-0002754e067c": "RAMS MEDIA", "3e3d872b-594c-818e-982b-000260231269": "Hasnain Ali", "3eed872b-594c-8130-bc64-00027e358aeb": "isaiah", "3f2d872b-594c-81e1-a7ba-0002887480e3": "Sujan Subedi", "3f6d872b-594c-81f4-8544-00027d3ebcbb": "Zy Santos", "401d872b-594c-817b-98cc-0002945637d6": "shad dtc", "40cd872b-594c-8185-ab69-0002a952ccad": "Izhar Ali", "419d872b-594c-811b-b1ce-0002b4c27b9c": "Karim Darwiesh", "780f27de-5673-4f32-b8be-704b59438fe1": "Jerome Monzon", "d33466d2-45e1-4ce9-8697-e3d87a38bf31": "Abdelrahman Elrawy"}}'::jsonb),
('meta','settings','{"brands": [{"clientPays": false, "code": "ZAP", "name": "Zapply", "target": null, "tracker": ""}, {"clientPays": false, "code": "OM", "name": "Omni", "target": null, "tracker": ""}, {"clientPays": false, "code": "AL", "name": "Alua", "target": null, "tracker": ""}, {"clientPays": false, "code": "BB", "name": "Bloom and Bond", "target": null, "tracker": ""}, {"clientPays": false, "code": "BL", "name": "Bloom", "target": null, "tracker": ""}, {"clientPays": false, "code": "CEL", "name": "Cellu", "target": null, "tracker": ""}, {"clientPays": false, "code": "FC", "name": "Fluff Co", "target": null, "tracker": ""}, {"clientPays": true, "code": "GP", "name": "Gympro", "target": 7, "tracker": ""}, {"clientPays": false, "code": "MAN", "name": "Man Up", "target": null, "tracker": ""}, {"clientPays": false, "code": "ME", "name": "Mothers Earth", "target": null, "tracker": ""}, {"clientPays": false, "code": "TB", "name": "TryBloomin", "target": null, "tracker": ""}], "impDays": 90, "thresholds": {"newCap": 4}, "tools": [{"desc": "Tasks, brands, creators", "name": "Notion (PowerHouse)", "owner": "Ops", "url": "https://app.notion.com/p/29130c7cb759809d9ff6dbd631292234"}, {"desc": "Review and share edits", "name": "Frame.io", "owner": "Editors", "url": "https://next.frame.io/"}, {"desc": "Raw footage library", "name": "Playbook", "owner": "Ops", "url": "https://www.playbook.com/wads/nWAJLxv8WCwNpsvB71UWyoHT"}, {"desc": "Client Creative Trackers", "name": "All Trackers sheet", "owner": "Ops", "url": ""}, {"desc": "Team chat", "name": "Slack", "owner": "Team", "url": "https://app.slack.com/"}], "slack": {"toggles": {}}}'::jsonb),
('plans','2026-11-30_ml0w5p77uns0m','{"assignments": [], "off": true}'::jsonb),
('plans','2026-11-30_mnlgltzq2nqtp','{"assignments": [], "off": true}'::jsonb)
on conflict (coll,id) do nothing;

-- Everything lives in its own schema. Hosts such as Supabase publish the "public"
-- schema through a web API; this one is not published, and row level security with
-- no policies keeps it shut even if someone publishes it by mistake.
create schema if not exists app;

create table app.users (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  email         text not null,
  role          text not null check (role in ('admin', 'professor', 'ta')),
  password_hash text,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index users_email on app.users (lower(email));

-- Sessions and one-time links are stored as hashes, so a copy of the database signs nobody in.
create table app.sessions (
  token_hash text primary key,
  user_id    uuid not null references app.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user on app.sessions (user_id);

create table app.links (
  token_hash text primary key,
  user_id    uuid not null references app.users on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz
);

create table app.login_attempts (
  key text not null,
  at  timestamptz not null default now()
);
create index login_attempts_key on app.login_attempts (key, at);

create table app.courses (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  batch         text not null default '',
  academic_year text not null default '',
  term          text not null default '',
  -- Goes up with every change that can affect a mark, a total or a mail.
  rev           integer not null default 1,
  created_by    uuid references app.users on delete set null,
  created_at    timestamptz not null default now(),
  closed_at     timestamptz
);

create table app.course_members (
  course_id uuid not null references app.courses on delete cascade,
  user_id   uuid not null references app.users on delete cascade,
  role      text not null check (role in ('professor', 'ta')),
  added_at  timestamptz not null default now(),
  primary key (course_id, user_id)
);
create index course_members_user on app.course_members (user_id);

create table app.sections (
  id        uuid primary key default gen_random_uuid(),
  course_id uuid not null references app.courses on delete cascade,
  name      text not null,
  unique (course_id, name),
  unique (id, course_id)
);

create table app.students (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references app.courses on delete cascade,
  section_id uuid not null,
  roll       text not null,
  roll_key   text not null,
  name       text not null,
  email      text not null,
  active     boolean not null default true,
  position   integer not null default 0,
  unique (course_id, roll_key),
  unique (id, course_id),
  foreign key (section_id, course_id) references app.sections (id, course_id)
);
-- Two students can never share an address: one would receive the other's marks.
create unique index students_email on app.students (course_id, lower(email)) where active;

create table app.groups (
  id        uuid primary key default gen_random_uuid(),
  course_id uuid not null references app.courses on delete cascade,
  name      text not null,
  best      integer not null check (best >= 1),
  unique (id, course_id)
);

create table app.exams (
  id        uuid primary key default gen_random_uuid(),
  course_id uuid not null references app.courses on delete cascade,
  group_id  uuid,
  name      text not null,
  max       numeric(9,4) not null check (max > 0),
  weight    numeric(7,4) not null check (weight >= 0 and weight <= 100),
  position  integer not null default 0,
  unique (id, course_id),
  foreign key (group_id, course_id) references app.groups (id, course_id)
);
create unique index exams_name on app.exams (course_id, lower(name));

create table app.marks (
  exam_id    uuid not null,
  student_id uuid not null,
  course_id  uuid not null,
  status     text not null check (status in ('mark', 'absent', 'excused')),
  value      numeric(9,4),
  updated_by uuid references app.users on delete set null,
  updated_at timestamptz not null default now(),
  primary key (exam_id, student_id),
  -- A mark can only join an exam and a student of the same course.
  foreign key (exam_id, course_id) references app.exams (id, course_id) on delete cascade,
  foreign key (student_id, course_id) references app.students (id, course_id) on delete cascade,
  check ((status = 'mark') = (value is not null)),
  check (value is null or value >= 0)
);
create index marks_course on app.marks (course_id);

-- The last guard: whatever the code does, a mark above the exam's maximum cannot be stored.
create function app.check_mark() returns trigger language plpgsql as $$
begin
  if new.value is not null and new.value > (select max from app.exams where id = new.exam_id) then
    raise exception 'mark % is above the maximum for this exam', new.value using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger marks_check before insert or update on app.marks for each row execute function app.check_mark();

create function app.check_exam_max() returns trigger language plpgsql as $$
begin
  if new.max < old.max and exists (select 1 from app.marks where exam_id = new.id and value > new.max) then
    raise exception 'marks above % already exist for this exam', new.max using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger exams_check before update on app.exams for each row execute function app.check_exam_max();

create table app.mark_history (
  id         bigint generated always as identity primary key,
  course_id  uuid not null references app.courses on delete cascade,
  exam_id    uuid not null,
  exam_name  text not null,
  student_id uuid not null,
  old_value  text,
  new_value  text,
  changed_by uuid references app.users on delete set null,
  source     text not null default 'typed',
  at         timestamptz not null default now()
);
create index mark_history_course on app.mark_history (course_id, id desc);

-- Written by the database itself, so no path through the code can skip it.
create function app.log_mark() returns trigger language plpgsql as $$
declare
  was text; now_is text; r record;
begin
  r := coalesce(new, old);
  if tg_op <> 'INSERT' then
    was := case old.status when 'mark' then trim_scale(old.value)::text when 'absent' then 'AB' else 'EX' end;
  end if;
  if tg_op <> 'DELETE' then
    now_is := case new.status when 'mark' then trim_scale(new.value)::text when 'absent' then 'AB' else 'EX' end;
  end if;
  if was is distinct from now_is and exists (select 1 from app.courses where id = r.course_id) then
    insert into app.mark_history (course_id, exam_id, exam_name, student_id, old_value, new_value, changed_by, source)
    values (r.course_id, r.exam_id, coalesce((select name from app.exams where id = r.exam_id), 'Deleted exam'), r.student_id, was, now_is,
      nullif(current_setting('app.user', true), '')::uuid, coalesce(nullif(current_setting('app.source', true), ''), 'typed'));
  end if;
  return null;
end $$;
create trigger marks_log after insert or update or delete on app.marks for each row execute function app.log_mark();

create table app.sends (
  id          uuid primary key,
  course_id   uuid not null references app.courses on delete cascade,
  kind        text not null check (kind in ('exam', 'standing')),
  -- Practice mails go to the person who pressed send, never to a student.
  practice    boolean not null default false,
  exam_id     uuid,
  title       text not null,
  section_id  uuid,
  rev         integer not null,
  fingerprint text not null,
  snapshot    jsonb not null,
  status      text not null default 'sending' check (status in ('sending', 'paused', 'stopped', 'done')),
  note        text,
  created_by  uuid references app.users on delete set null,
  created_at  timestamptz not null default now()
);
create index sends_course on app.sends (course_id, created_at desc);

create table app.messages (
  id          uuid primary key default gen_random_uuid(),
  send_id     uuid not null references app.sends on delete cascade,
  course_id   uuid not null references app.courses on delete cascade,
  student_id  uuid not null,
  exam_id     uuid,
  email       text not null,
  value       text not null,
  payload     jsonb not null,
  status      text not null default 'queued'
              check (status in ('queued', 'sending', 'sent', 'failed', 'bounced', 'unsure', 'cancelled', 'changed')),
  error       text,
  position    integer not null,
  claimed_at  timestamptz,
  sent_at     timestamptz,
  unique (send_id, student_id)
);
create index messages_queue on app.messages (send_id, status, position);
create index messages_latest on app.messages (course_id, exam_id, student_id, sent_at desc);
create index messages_sent on app.messages (sent_at) where sent_at is not null;

create table app.audit (
  id        bigint generated always as identity primary key,
  course_id uuid references app.courses on delete cascade,
  user_id   uuid references app.users on delete set null,
  action    text not null,
  at        timestamptz not null default now()
);
create index audit_course on app.audit (course_id, id desc);

alter table app.users enable row level security;
alter table app.sessions enable row level security;
alter table app.links enable row level security;
alter table app.login_attempts enable row level security;
alter table app.courses enable row level security;
alter table app.course_members enable row level security;
alter table app.sections enable row level security;
alter table app.students enable row level security;
alter table app.groups enable row level security;
alter table app.exams enable row level security;
alter table app.marks enable row level security;
alter table app.mark_history enable row level security;
alter table app.sends enable row level security;
alter table app.messages enable row level security;
alter table app.audit enable row level security;

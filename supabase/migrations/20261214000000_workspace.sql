-- Only the authenticated ERP server may read or update workspace extensions.
create table public.erp_workspace (
 id integer primary key check (id=1),
 revision bigint not null default 0,
 payload jsonb not null default '{}',
 updated_at timestamptz not null default now()
);
alter table public.erp_workspace enable row level security;
revoke all on public.erp_workspace from public, anon, authenticated;
grant select, update on public.erp_workspace to service_role;
insert into public.erp_workspace(id) values (1);

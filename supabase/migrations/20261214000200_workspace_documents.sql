begin;
-- Keep file metadata, certificates and workspace state in the same transaction.
create or replace function public.save_erp_workspace_files(p_revision bigint,p_payload jsonb,p_changes jsonb,p_files jsonb)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 f jsonb; sid uuid; did uuid; folder text;
begin
 if not public.save_erp_workspace(p_revision,p_payload,p_changes) then return false;end if;
 for f in select value from jsonb_array_elements(p_files) loop
  sid:=(f->>'student_id')::uuid;
  did:=(f->>'id')::uuid;
  if f->>'action'='upload' then
    folder:=f->>'kind';
    if folder not in ('resume','photo','id_proof','other') or not starts_with(f->>'path',sid::text||'/'||folder||'/') then
      raise exception 'Invalid document location';
    end if;
    insert into public.student_documents(id,student_id,kind,storage_path,verified)
      values(did,sid,folder,f->>'path',false);
    if folder='resume' then
      insert into public.student_resumes(student_id,document_id,title,domain,version)
        values(sid,did,f->>'title',f->>'domain',coalesce(nullif(f->>'version',''),'v1'));
    end if;
  elsif f->>'action'='verify' then
    update public.student_documents set verified=true where id=did and student_id=sid;
    if not found then raise exception 'Document missing';end if;
  elsif f->>'action'='issue' then
    insert into public.issued_letters(id,student_id,serial_no,template,data,issued_by)
    values(did,sid,f->>'serial',(f->>'template')::public.letter_template,f->'data',(f->>'actor')::uuid);
  else raise exception 'Unknown file action';
  end if;
 end loop;
 return true;
end $$;
revoke all on function public.save_erp_workspace_files(bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_erp_workspace_files(bigint,jsonb,jsonb,jsonb) to service_role;
commit;

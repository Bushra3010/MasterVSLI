begin;
do $$
declare sid uuid:=gen_random_uuid(); did uuid:=gen_random_uuid(); rev bigint;
begin
 select revision into strict rev from public.erp_workspace where id=1;
 insert into public.students(id,full_name,enrollment_no) values(sid,'Workspace files QA','QA-'||sid);
 if has_function_privilege('authenticated','public.save_erp_workspace_files(bigint,jsonb,jsonb,jsonb)','execute') then raise exception 'unsafe permissions'; end if;
 if not public.save_erp_workspace_files(rev,'{}','[]',jsonb_build_array(
   jsonb_build_object('action','upload','id',did,'student_id',sid,'kind','resume','path',sid||'/resume/test.pdf','title','QA'),
   jsonb_build_object('action','verify','id',did,'student_id',sid),
   jsonb_build_object('action','issue','id',gen_random_uuid(),'student_id',sid,'template','training_certificate','data','{}'::jsonb,'serial','QA-'||did)
 )) then raise exception 'save failed'; end if;
 if not exists(select 1 from public.student_documents where id=did and verified)
 or not exists(select 1 from public.student_resumes where document_id=did and student_id=sid)
 or not exists(select 1 from public.issued_letters where student_id=sid) then raise exception 'file sync failed';end if;
end $$;
select 'file, resume and certificate assertions passed' as result;
rollback;

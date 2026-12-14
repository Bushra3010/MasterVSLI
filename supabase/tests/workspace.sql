-- Isolated integration test; every data change is rolled back.
begin;
do $$
declare
 rev bigint; sid uuid:=gen_random_uuid(); course uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid();
 did uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); patch jsonb;
begin
 if has_function_privilege('authenticated','public.save_erp_workspace(bigint,jsonb,jsonb)','execute')
  or has_function_privilege('anon','public.save_erp_workspace(bigint,jsonb,jsonb)','execute')
  or has_table_privilege('authenticated','public.erp_workspace','select') then raise exception 'workspace grants'; end if;
 select revision into strict rev from public.erp_workspace where id=1;
 insert into public.students(id,full_name,enrollment_no) values(sid,'Workspace QA','QA-'||sid);
 insert into public.courses(id,name,code,duration_months,validity_months,fee) values(course,'QA course','QA-'||course,3,3,0);
 patch=jsonb_build_array(
  jsonb_build_object('table','students','where',jsonb_build_object('id',sid),'values',jsonb_build_object('full_name','Workspace Updated')),
  jsonb_build_object('table','student_education','values',jsonb_build_object('student_id',sid,'level','UG','stream','ECE')),
  jsonb_build_object('table','attendance_records','values',jsonb_build_object('student_id',sid,'source','zoom','session_date',current_date)),
  jsonb_build_object('table','student_requests','values',jsonb_build_object('id',req,'student_id',sid,'kind','support','subject','QA')),
  jsonb_build_object('table','course_modules','values',jsonb_build_object('id',mid,'course_id',course,'seq',1,'name','QA','total_videos',2)),
  jsonb_build_object('table','module_progress','values',jsonb_build_object('student_id',sid,'module_id',mid,'videos_done',1)),
  jsonb_build_object('table','module_progress','values',jsonb_build_object('student_id',sid,'module_id',mid,'videos_done',2)),
  jsonb_build_object('table','placement_drives','values',jsonb_build_object('id',did,'company','QA','job_role','QA')),
  jsonb_build_object('table','drive_responses','values',jsonb_build_object('student_id',sid,'drive_id',did,'response','yes')),
  jsonb_build_object('table','lifecycle','where',jsonb_build_object('id',sid),'values',jsonb_build_object('status','on_hold','hold',jsonb_build_object('kind','admin'),'reason','QA'))
 );
 if not public.save_erp_workspace(rev,'{}',patch) then raise exception 'save failed';end if;
 if public.save_erp_workspace(rev,'{}','[]') then raise exception 'stale revision accepted';end if;
 if not exists(select 1 from students where id=sid and status='on_hold' and full_name='Workspace Updated')
 or not exists(select 1 from module_progress where student_id=sid and videos_done=2)
 or not exists(select 1 from drive_responses where student_id=sid and response='yes')
 or not exists(select 1 from student_education where student_id=sid and stream='ECE')
 or not exists(select 1 from attendance_records where student_id=sid) then raise exception 'module sync failed';end if;
 perform public.save_erp_workspace(rev+1,'{}',jsonb_build_array(
  jsonb_build_object('table','student_requests','where',jsonb_build_object('id',req,'status','open'),'values',jsonb_build_object('status','approved')),
  jsonb_build_object('table','lifecycle','where',jsonb_build_object('id',sid),'values',jsonb_build_object('status','active','reason','QA'))
 ));
 if not exists(select 1 from students where id=sid and status='active') or not exists(select 1 from student_requests where id=req and status='approved') then raise exception 'approval failed';end if;
end $$;
select 'workspace and module assertions passed' as result;
rollback;

begin;
-- Only the ERP server may submit the typed, allowlisted changes. The revision
-- check, core records and supplementary form fields commit together.
create or replace function public.save_erp_workspace(p_revision bigint,p_payload jsonb,p_changes jsonb)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 op jsonb; t text; v jsonb; k jsonb; cols text; vals text; sets text; conditions text;
 n int; conflict_cols text; target uuid; submission public.payment_submissions%rowtype;
begin
 update public.erp_workspace set payload=p_payload,revision=revision+1,updated_at=now()
 where id=1 and revision=p_revision;
 if not found then return false; end if;
 for op in select value from jsonb_array_elements(p_changes) loop
  t:=op->>'table'; v:=op->'values'; k:=op->'where';
  if t='lifecycle' then
    target:=(k->>'id')::uuid;
    if v->>'status'='on_hold' then
      update public.students set extra=jsonb_set(coalesce(extra,'{}'),'{hold}',v->'hold') where id=target and status='active';
    elsif v->>'status'='active' then
      update public.students set extra=coalesce(extra,'{}')-'hold' where id=target and status='on_hold' and coalesce(extra#>>'{hold,kind}','admin')='admin';
    else raise exception 'Invalid transition';
    end if;
    if not found then raise exception 'Student status changed';end if;
    perform public.set_student_status(target,(v->>'status')::public.student_status,v->>'reason');
    continue;
  end if;
  if t is null or t not in ('students','student_education','student_requests','attendance_records','payment_submissions','leads','staff','colleges','hr_contacts','lab_systems','projects','tenants','staff_tasks','vendors','course_modules','module_progress','placement_drives','drive_responses') then
    raise exception 'Unsupported ERP table';
  end if;
  if t='students' and (k->>'id' is null or v ?| array['id','user_id','enrollment_no','status','total_fee','profile_verified_at','profile_verified_by']) then
    raise exception 'Protected student fields';
  end if;
  if t='payment_submissions' and v->>'status'='approved' then
    select * into strict submission from public.payment_submissions where id=(k->>'id')::uuid and status='pending' for update;
    if submission.installment_id is null or not exists (
      select 1 from public.installments where id=submission.installment_id and student_id=submission.student_id
    ) then raise exception 'No matching installment';end if;
    if nullif(trim(submission.reference),'') is not null and exists (
      select 1 from public.payments where lower(trim(reference))=lower(trim(submission.reference))
    ) then raise exception 'Duplicate payment reference';end if;
    insert into public.payments(id,student_id,installment_id,amount,mode,reference,paid_at)
      values((v->>'payment_id')::uuid,submission.student_id,submission.installment_id,submission.amount,submission.mode,submission.reference,submission.paid_on);
  end if;
  if t='students' and v->>'email' is not null and exists (
    select 1 from public.students where id<>(k->>'id')::uuid and lower(trim(email))=lower(trim(v->>'email'))
  ) then raise exception 'Duplicate student email'; end if;
  select string_agg(format('%I',c),','), string_agg(format('r.%I',c),','),string_agg(format('%I = r.%I',c,c),',')
    into cols,vals,sets from jsonb_object_keys(v) c;
  if k is not null then
    if not (k ? 'id') or k->>'id' is null then raise exception 'Missing record ID'; end if;
    select string_agg(format('a.%I = w.%I',c,c),' and ') into conditions from jsonb_object_keys(k) c;
    execute format('update public.%1$I a set %2$s from jsonb_populate_record(null::public.%1$I,$1) r,jsonb_populate_record(null::public.%1$I,$2) w where %3$s',t,sets,conditions) using v,k;
    get diagnostics n=row_count;
    if n<>1 then raise exception 'Stale ERP record in %',t;end if;
  else
    conflict_cols:=case t when 'drive_responses' then 'drive_id,student_id' when 'module_progress' then 'student_id,module_id' end;
    if conflict_cols is not null then
      select string_agg(format('%I=excluded.%I',c,c),',') into sets from jsonb_object_keys(v) c where c<>all(string_to_array(conflict_cols,','));
    end if;
    execute format('insert into public.%1$I (%2$s) select %3$s from jsonb_populate_record(null::public.%1$I,$1) r%4$s',t,cols,vals,
       case when conflict_cols is null then '' else ' on conflict ('||conflict_cols||') do update set '||sets end) using v;
  end if;
 end loop;
 return true;
end $$;
revoke all on function public.save_erp_workspace(bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_erp_workspace(bigint,jsonb,jsonb) to service_role;
commit;

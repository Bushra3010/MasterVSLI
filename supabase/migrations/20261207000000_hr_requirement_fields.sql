-- Hiring requirement form: interview window and mode, technical domain and passout-year range.
-- (expected_date = interview start, package = expected CTC, experience = category, notes = special requirements.)
alter table hr_requirements add column if not exists interview_to date;
alter table hr_requirements add column if not exists interview_mode text;
alter table hr_requirements add column if not exists domain text;
alter table hr_requirements add column if not exists passout_from int;
alter table hr_requirements add column if not exists passout_to int;

-- HR conversations keep the follow-up set in them (date-time and planned action, e.g. share CVs).
alter table hr_calls add column if not exists next_at timestamptz;
alter table hr_calls add column if not exists next_note text;

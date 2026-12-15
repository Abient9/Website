-- Cyber Vault: Courses section.
-- Courses reuse the books/notes tables (a course is a container with
-- notes inside it, exactly like a book), distinguished by
-- section = 'courses'. Course status uses 'In Progress' instead of the
-- book-only 'Reading'. This migration only widens the two check
-- constraints; no data is changed and existing RLS policies already
-- cover the new rows.

do $$
declare
  con record;
begin
  -- Drop the existing section/status check constraints on books,
  -- whatever they were named when the table was created.
  for con in
    select conname
    from pg_constraint
    where conrelid = 'public.books'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%section%'
        or pg_get_constraintdef(oid) ilike '%status%'
      )
  loop
    execute format('alter table public.books drop constraint %I', con.conname);
  end loop;
end $$;

alter table public.books
  add constraint books_section_check
  check (section in ('cybersec', 'ethical-hacking', 'courses'));

alter table public.books
  add constraint books_status_check
  check (status in ('Reading', 'In Progress', 'Queued', 'Completed'));

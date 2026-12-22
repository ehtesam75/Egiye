-- Run in the Supabase SQL Editor after enabling Firebase Third-Party Auth and
-- creating the private `egiye-resources` bucket. This file only adds RLS
-- policies; it does not create or make the bucket public.
--
-- Firebase ID tokens for Egiye have these verified claims:
--   iss = https://securetoken.google.com/egiye-7f736
--   aud = egiye-7f736
--   sub = the Firebase UID
-- Firebase tokens do not contain a `role` claim. With Supabase Third-Party
-- Auth configured for this Firebase project, the API request uses the anon
-- Postgres role. These policies therefore explicitly target `anon`.

drop policy if exists egiye_resources_select_own on storage.objects;
drop policy if exists egiye_resources_insert_own on storage.objects;
drop policy if exists egiye_resources_delete_own on storage.objects;

create policy egiye_resources_select_own
on storage.objects
for select
to anon
using (
  bucket_id = 'egiye-resources'
  and ((select auth.jwt()) ->> 'iss') = 'https://securetoken.google.com/egiye-7f736'
  and ((select auth.jwt()) ->> 'aud') = 'egiye-7f736'
  and ((select auth.jwt()) ->> 'sub') is not null
  and (
    (
      cardinality(storage.foldername(name)) = 3
      and (storage.foldername(name))[1] = 'users'
      and (storage.foldername(name))[2] = ((select auth.jwt()) ->> 'sub')
      and (storage.foldername(name))[3] = 'resources'
      and split_part(name, '/', 4) <> ''
    )
    or
    (
      cardinality(storage.foldername(name)) = 5
      and (storage.foldername(name))[1] = 'users'
      and (storage.foldername(name))[2] = ((select auth.jwt()) ->> 'sub')
      and (storage.foldername(name))[3] = 'workspaces'
      and (storage.foldername(name))[4] <> ''
      and (storage.foldername(name))[5] = 'resources'
      and split_part(name, '/', 6) <> ''
    )
  )
);

create policy egiye_resources_insert_own
on storage.objects
for insert
to anon
with check (
  bucket_id = 'egiye-resources'
  and ((select auth.jwt()) ->> 'iss') = 'https://securetoken.google.com/egiye-7f736'
  and ((select auth.jwt()) ->> 'aud') = 'egiye-7f736'
  and ((select auth.jwt()) ->> 'sub') is not null
  and (
    (
      cardinality(storage.foldername(name)) = 3
      and (storage.foldername(name))[1] = 'users'
      and (storage.foldername(name))[2] = ((select auth.jwt()) ->> 'sub')
      and (storage.foldername(name))[3] = 'resources'
      and split_part(name, '/', 4) <> ''
    )
    or
    (
      cardinality(storage.foldername(name)) = 5
      and (storage.foldername(name))[1] = 'users'
      and (storage.foldername(name))[2] = ((select auth.jwt()) ->> 'sub')
      and (storage.foldername(name))[3] = 'workspaces'
      and (storage.foldername(name))[4] <> ''
      and (storage.foldername(name))[5] = 'resources'
      and split_part(name, '/', 6) <> ''
    )
  )
);

create policy egiye_resources_delete_own
on storage.objects
for delete
to anon
using (
  bucket_id = 'egiye-resources'
  and ((select auth.jwt()) ->> 'iss') = 'https://securetoken.google.com/egiye-7f736'
  and ((select auth.jwt()) ->> 'aud') = 'egiye-7f736'
  and ((select auth.jwt()) ->> 'sub') is not null
  and (
    (
      cardinality(storage.foldername(name)) = 3
      and (storage.foldername(name))[1] = 'users'
      and (storage.foldername(name))[2] = ((select auth.jwt()) ->> 'sub')
      and (storage.foldername(name))[3] = 'resources'
      and split_part(name, '/', 4) <> ''
    )
    or
    (
      cardinality(storage.foldername(name)) = 5
      and (storage.foldername(name))[1] = 'users'
      and (storage.foldername(name))[2] = ((select auth.jwt()) ->> 'sub')
      and (storage.foldername(name))[3] = 'workspaces'
      and (storage.foldername(name))[4] <> ''
      and (storage.foldername(name))[5] = 'resources'
      and split_part(name, '/', 6) <> ''
    )
  )
);

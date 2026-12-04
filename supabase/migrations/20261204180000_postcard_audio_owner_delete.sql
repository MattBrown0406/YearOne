-- The person in recovery can delete audio postcards sent to them.
create policy "postcard audio: owner can delete" on storage.objects for delete to authenticated
  using (bucket_id = 'postcard-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

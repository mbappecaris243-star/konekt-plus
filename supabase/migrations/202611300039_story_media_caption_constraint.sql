begin;

-- The legacy check only accepted text or an inline data URL. Storage-backed
-- media has media_data = NULL and media_path populated, so it was rejected.
alter table public.stories drop constraint if exists stories_check1;
alter table public.stories drop constraint if exists stories_story_content_check;
alter table public.stories add constraint stories_story_content_check check(
  length(trim(coalesce(body,''))) > 0 or media_data is not null or media_path is not null
);

commit;

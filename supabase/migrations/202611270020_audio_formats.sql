begin;

-- The file picker accepts FLAC, but the original bucket allow-list omitted it.
-- Keep the bucket private and allow the formats the application advertises.
update storage.buckets
set public = false,
    file_size_limit = 52428800,
    allowed_mime_types = array[
      'audio/mpeg','audio/mp3','audio/mp4','audio/x-m4a','audio/wav','audio/x-wav',
      'audio/ogg','audio/aac','audio/webm','audio/flac','audio/x-flac','audio/aiff','audio/x-aiff'
    ]
where id = 'ambience-tracks';

commit;

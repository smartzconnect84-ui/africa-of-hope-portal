-- Allow video uploads for private documents (My Files, profile documents and
-- self-paced submissions). The documents bucket only accepted PDF, image and
-- Word files with a 10 MB limit. Add the video types and raise the bucket limit
-- to 50 MB so video files can be stored. The app keeps the 10 MB limit for
-- other file types.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'video/mp4',
      'video/webm',
      'video/quicktime'
    ]
where id = 'documents';

-- Certificate design, wording and signature editing — 2026-12-24
--
-- These objects were first applied directly to production for the certificate
-- redesign. This migration recreates them on another database:
--   1. public.update_certificate_branding: lets a certificate manager
--      (certificates.manage) or a CMS manager (cms.manage) save only the
--      certificate block and the certificate logo, without full CMS rights.
--   2. storage policy site_assets_certificate_manage: lets certificate managers
--      upload logos and signatures under site-assets/certificate/...
--   3. The live certificate settings (official document wording, three
--      signatories, footer fraud notice). The uploaded logo and signature
--      image files are not SQL data; upload them in Certificate Studio.
--
-- Safe to run more than once. Section 3 overwrites the certificate wording
-- with the 2026-12-24 production text.

begin;

-- ---------------------------------------------------------------------------
-- 1. Targeted certificate branding save
-- ---------------------------------------------------------------------------
create or replace function public.update_certificate_branding(
  p_certificate jsonb,
  p_logo text default null
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  target_id uuid;
begin
  if not (
    public.has_permission('certificates.manage')
    or public.has_permission('cms.manage')
  ) then
    raise exception 'not authorized to update certificate settings' using errcode = '42501';
  end if;
  if p_certificate is null or jsonb_typeof(p_certificate) <> 'object' then
    raise exception 'certificate settings must be a JSON object';
  end if;
  select id into target_id
  from public.system_settings
  order by updated_at desc nulls last
  limit 1;
  if target_id is null then
    return false;
  end if;
  update public.system_settings
     set website_settings = jsonb_set(
           coalesce(website_settings, '{}'::jsonb),
           '{certificate}',
           p_certificate,
           true
         )
         || case
              when p_logo is not null then
                jsonb_build_object(
                  'logos',
                  coalesce(website_settings->'logos', '{}'::jsonb)
                    || jsonb_build_object('certificate', p_logo)
                )
              else '{}'::jsonb
            end,
         updated_at = now()
   where id = target_id;
  return true;
end;
$function$;

revoke all on function public.update_certificate_branding(jsonb, text) from public, anon;
grant execute on function public.update_certificate_branding(jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Certificate logo and signature uploads
-- ---------------------------------------------------------------------------
drop policy if exists site_assets_certificate_manage on storage.objects;
create policy site_assets_certificate_manage on storage.objects
  for all to authenticated
  using (
    bucket_id = 'site-assets'
    and (storage.foldername(name))[1] = 'certificate'
    and public.has_permission('certificates.manage')
  )
  with check (
    bucket_id = 'site-assets'
    and (storage.foldername(name))[1] = 'certificate'
    and public.has_permission('certificates.manage')
  );

-- ---------------------------------------------------------------------------
-- 3. Live certificate settings (format and wording from the official document)
-- ---------------------------------------------------------------------------
update public.system_settings
set website_settings = jsonb_set(
      coalesce(website_settings, '{}'::jsonb),
      '{certificate}',
      $certificate$
{
  "motto": "“We are here to heal, educate and empower”",
  "tagline": "",
  "descriptor": "SCHOOL OF PROFESSIONAL STUDIES (ONLINE/ON-SITE)",
  "parentName": "AFRICA OF HOPE, INC.",
  "websiteUrl": "https://africaofhopelr.org",
  "sealCaption": "AOH",
  "signatories": [
    {
      "id": "director",
      "name": "Shedrick K. Nungehn",
      "title": "Director of Education",
      "signatureUrl": ""
    },
    {
      "id": "registrar",
      "name": "Mark G. Gray",
      "title": "Registrar/Business Manager",
      "signatureUrl": ""
    },
    {
      "id": "ceo",
      "name": "Emmanuel Barzon",
      "title": "CEO/Executive Director",
      "signatureUrl": ""
    }
  ],
  "awardingLine": "offered by AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES.",
  "contactEmail": "admin@africaofhopelr.org",
  "contactPhone": "0776679963 | 0888061379",
  "reportNotice": "Report any alteration/fraud to the registrar or verify online via website: {verifyUrl} • Email: {email} • Tel: {phone}",
  "completionLine": "For successfully completing the required or prescribed manuals, curriculum and training modules, and assessment and evaluations for the {duration} {course} programme offered by {institution}.",
  "contactAddress": "BoysTown, Lower-Margibi, Republic Of Liberia.",
  "institutionName": "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES",
  "presentationLine": "IS PROUDLY PRESENTED TO",
  "verificationBaseUrl": "https://www.africaofhopelr.org/verify"
}
$certificate$::jsonb,
      true
    ),
    updated_at = now()
where id = (
  select id
  from public.system_settings
  order by updated_at desc nulls last
  limit 1
);

commit;

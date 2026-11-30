-- Share the published itinerary across both segments for confirmed Brasil members only.
-- Membership segments still govern bookings, personal records, and segment-specific actions.
create policy cruise_brasil_confirmed_itinerary_read on public.cruise_content
for select to authenticated
using (
  published
  and edition_id = 'bda4d5d0-3378-4864-aeee-202600000001'::uuid
  and jd_cruise_private.can_read_segment(edition_id, 'both')
  and exists (select 1 from public.cruise_editions e where e.id = cruise_content.edition_id and e.published)
);

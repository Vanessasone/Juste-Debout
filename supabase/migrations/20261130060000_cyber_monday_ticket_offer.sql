-- Paris time; 30 Nov to 4 Dec inclusive. Keep the existing inventory and validation logic.
alter function public.create_ticket_order_reserved(uuid,uuid,text,jsonb,text)
  rename to create_ticket_order_reserved_before_cyber;
revoke execute on function public.create_ticket_order_reserved_before_cyber(uuid,uuid,text,jsonb,text) from service_role;

create function public.create_ticket_order_reserved(p_user uuid,p_event uuid,p_email text,p_items jsonb,p_promo_code text default null)
returns json language plpgsql security definer set search_path=public,pg_temp as $$
declare result json; reserved_id uuid; discount integer;
begin
  result := public.create_ticket_order_reserved_before_cyber(p_user,p_event,p_email,p_items,p_promo_code);
  if not coalesce((result->>'ok')::boolean,false)
     or nullif(btrim(p_promo_code),'') is not null
     or p_event <> 'eb0025ca-b597-4708-9d47-b24ebbf507b5'::uuid
     or now() < timestamptz '2026-11-30 00:00:00+01'
     or now() >= timestamptz '2026-12-05 00:00:00+01' then
    return result;
  end if;

  reserved_id := (result->>'order_id')::uuid;
  select round(min(i.unit_price_cents)::numeric * 0.20)::integer into discount
  from public.ticket_order_items i
  where i.order_id=reserved_id and i.quantity>=2
    and i.product_code in ('two_days','three_days','four_days','vip_sat','vip_sun','vip_two_days','black_card');
  if coalesce(discount,0)=0 then return result; end if;

  update public.ticket_orders o set discount_cents=discount,total_cents=o.subtotal_cents-discount
  where o.id=reserved_id;
  return (result::jsonb || jsonb_build_object('discount_cents',discount,'total_cents',(result->>'subtotal_cents')::int-discount))::json;
end;
$$;
revoke all on function public.create_ticket_order_reserved(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.create_ticket_order_reserved(uuid,uuid,text,jsonb,text) to service_role;

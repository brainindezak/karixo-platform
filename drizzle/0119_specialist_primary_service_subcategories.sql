-- A specialist's onboarding selection has exactly one active primary service.
-- Optional subcategory tags are stored on that claim (not as extra service
-- claims/qualifications) and are resolved against the active catalog by API.
--> statement-breakpoint
ALTER TABLE public.specialist_services
  ADD COLUMN subcategory_ids text[] NOT NULL DEFAULT ARRAY[]::text[];
--> statement-breakpoint
ALTER TABLE public.specialist_services
  ADD CONSTRAINT specialist_services_subcategory_ids_max
  CHECK (cardinality(subcategory_ids) <= 40);
--> statement-breakpoint
-- Claims to retired or unreachable catalog entries are not eligible primaries.
-- A selectable service must have a complete active root → subcategory →
-- optional group ancestry, matching the runtime DB catalog resolver.
WITH RECURSIVE service_category_path(service_id,parent_id,all_active,depth) AS (
  SELECT s.id,c.parent_id,(s.is_active AND c.is_active),0
    FROM public.services s
    JOIN public.categories c ON c.id=s.category_id
   WHERE s.is_active=true
  UNION ALL
  SELECT path.service_id,c.parent_id,(path.all_active AND c.is_active),path.depth+1
    FROM public.categories c
    JOIN service_category_path path ON c.id=path.parent_id
   WHERE path.depth < 2
), selectable_services AS (
  SELECT service_id
    FROM service_category_path
   GROUP BY service_id
  HAVING count(*) BETWEEN 2 AND 3
     AND bool_and(all_active)
     AND bool_or(parent_id IS NULL)
)
UPDATE public.specialist_services claim
   SET is_active=false
 WHERE claim.is_active=true
   AND NOT EXISTS (
     SELECT 1 FROM selectable_services selectable
      WHERE selectable.service_id=claim.service_id
   );
--> statement-breakpoint
-- Existing accounts may have several active claims from the former multi-select
-- flow. Keep the most recently configured selectable one as primary (falling
-- back to its claim creation time) and retire the rest.
WITH ranked_active_claims AS (
  SELECT ss.id,
         row_number() OVER (
           PARTITION BY ss.specialist_id
           ORDER BY coalesce(config.updated_at,ss.created_at) DESC,ss.created_at DESC,ss.id DESC
         ) AS position
    FROM public.specialist_services ss
    LEFT JOIN public.service_booking_configs config
      ON config.specialist_id=ss.specialist_id AND config.service_id=ss.service_id AND config.is_active=true
   WHERE ss.is_active=true
)
UPDATE public.specialist_services ss
   SET is_active=false
  FROM ranked_active_claims r
 WHERE ss.id=r.id AND r.position>1;
--> statement-breakpoint
-- A delivery configuration is active only for the retained primary service.
UPDATE public.service_booking_configs config
   SET is_active=false, updated_at=now()
 WHERE config.is_active=true
   AND NOT EXISTS (
     SELECT 1 FROM public.specialist_services claim
      WHERE claim.specialist_id=config.specialist_id
        AND claim.service_id=config.service_id
        AND claim.is_active=true
   );
--> statement-breakpoint
CREATE UNIQUE INDEX idx_specialist_services_one_active_primary
  ON public.specialist_services(specialist_id)
  WHERE is_active=true;
--> statement-breakpoint
GRANT INSERT(subcategory_ids) ON public.specialist_services TO karixo_runtime;
--> statement-breakpoint
GRANT UPDATE(subcategory_ids) ON public.specialist_services TO karixo_runtime;
--> statement-breakpoint
DO $primary_service_subcategories_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT INSERT(subcategory_ids) ON public.specialist_services TO karixo_backend_api;
    GRANT UPDATE(subcategory_ids) ON public.specialist_services TO karixo_backend_api;
  END IF;
END
$primary_service_subcategories_backend$;
--> statement-breakpoint
DO $primary_service_subcategories_migrator$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_migrator') THEN
    GRANT SELECT(subcategory_ids),INSERT(subcategory_ids),UPDATE(subcategory_ids)
      ON public.specialist_services TO karixo_migrator;
  END IF;
END
$primary_service_subcategories_migrator$;

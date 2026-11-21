-- Disposable local QA only. Never apply against an existing Karixo DB.
BEGIN;
DO $$ BEGIN
  IF current_user <> 'seo_test' OR current_database() <> 'postgres'
    OR inet_server_addr() IS NOT NULL OR current_setting('listen_addresses') <> ''
    OR EXISTS (SELECT 1 FROM users) OR EXISTS (SELECT 1 FROM services) THEN
    RAISE EXCEPTION 'SEO fixture requires a fresh socket-only seo_test database';
  END IF;
END $$;
INSERT INTO provinces (id,name,slug) VALUES ('seo_province_tehran','تهران','tehran'), ('seo_province_fars','فارس','fars'), ('seo_legacy','محدودهٔ قدیمی','legacy-region');
INSERT INTO cities (id,province_id,name,slug) VALUES ('tehran-city-0','seo_province_tehran','تهران','tehran-city-0');
INSERT INTO categories (id,name,slug) VALUES ('seo_fixture_category','خدمات آزمایشی','seo-fixture');
INSERT INTO services (id,category_id,name,slug,is_active) VALUES
  ('svc_home_cleaning','seo_fixture_category','نظافت منزل','home-cleaning',TRUE),
  ('svc_ac_repair','seo_fixture_category','تعمیر کولر','ac-repair',TRUE),
  ('svc_evap_cooler','seo_fixture_category','کولر آبی','evap-cooler',FALSE);
INSERT INTO users (id,phone,first_name,last_name,role,suspended_at,deleted_at) VALUES
  ('seo_public_user','09000000101','نمونهٔ','آزمایشی','specialist',NULL,NULL),
  ('seo_suspended_user','09000000102','تعلیق','آزمایشی','specialist',now(),NULL),
  ('seo_deleted_user','09000000103','حذف','آزمایشی','specialist',NULL,now()),
  ('seo_client_user','09000000104','کارفرمای','آزمایشی','client',NULL,NULL),
  ('seo_legacy_user','09000000105','قدیمی','آزمایشی','specialist',NULL,NULL);
INSERT INTO specialist_profiles (id,user_id,verification_status,province_id,city_id,bio,skills,total_reviews,rating)
  SELECT replace(id,'_user','_profile'),id,'approved',
    CASE WHEN id='seo_legacy_user' THEN 'seo_legacy' ELSE 'seo_province_tehran' END,
    CASE WHEN id='seo_legacy_user' THEN NULL ELSE 'tehran-city-0' END,
    'پروفایل مصنوعی برای بررسی بازتاب اطلاعات در نتایج جستجو.','["نظافت منزل"]'::jsonb,5,4.90
  FROM users;
INSERT INTO specialist_services (specialist_id,service_id) VALUES
  ('seo_public_profile','svc_home_cleaning'),('seo_suspended_profile','svc_ac_repair'),
  ('seo_deleted_profile','svc_ac_repair'),('seo_client_profile','svc_ac_repair'),
  ('seo_public_profile','svc_evap_cooler'),('seo_legacy_profile','svc_home_cleaning');
COMMIT;

-- Varsayılan tema yenilendi. Yalnızca hiç değiştirilmemiş eski varsayılan ve örnek temalar güncellenir;
-- elle düzenlenen temalara ve arşivlenen etkinliklere dokunulmaz.
UPDATE "events" SET "theme" = "theme" || '{"background":"#143C36","ink":"#F4F7F2","accent":"#F2B544"}'::jsonb
WHERE "status" <> 'archived' AND "theme" @> '{"background":"#FFC93C","ink":"#0C2622","accent":"#E2365B"}'::jsonb;
--> statement-breakpoint
UPDATE "events" SET "theme" = "theme" || '{"background":"#12365C","ink":"#F2F7FB","accent":"#FF9F6B"}'::jsonb
WHERE "status" <> 'archived' AND "theme" @> '{"background":"#BFE3F2","ink":"#10284A","accent":"#C2410C"}'::jsonb;
--> statement-breakpoint
UPDATE "events" SET "theme" = "theme" || '{"background":"#4A1F3D","ink":"#FBF3F7","accent":"#F0A6C0"}'::jsonb
WHERE "status" <> 'archived' AND "theme" @> '{"background":"#F7B9C4","ink":"#3A1030","accent":"#1F5FA8"}'::jsonb;

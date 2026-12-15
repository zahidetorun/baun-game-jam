-- Denetim kaydı yalnızca eklenebilir.
CREATE FUNCTION audit_logs_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs kayitlari degistirilemez';
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
--> statement-breakpoint
-- Arşivlenen etkinlik, uygulama hatası olsa bile değişmez.
CREATE FUNCTION events_archive_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'arsivlenen etkinlik degistirilemez';
END $$;
--> statement-breakpoint
CREATE TRIGGER events_archive_immutable BEFORE UPDATE OR DELETE ON events
  FOR EACH ROW WHEN (OLD.status = 'archived') EXECUTE FUNCTION events_archive_immutable();


-- === REFERENCE TABLES ===
CREATE TABLE public.lead_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_sources TO authenticated;
GRANT ALL ON public.lead_sources TO service_role;
ALTER TABLE public.lead_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read lead_sources" ON public.lead_sources FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin manage lead_sources" ON public.lead_sources FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE TRIGGER trg_lead_sources_updated BEFORE UPDATE ON public.lead_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.industries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.industries TO authenticated;
GRANT ALL ON public.industries TO service_role;
ALTER TABLE public.industries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read industries" ON public.industries FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin manage industries" ON public.industries FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE TRIGGER trg_industries_updated BEFORE UPDATE ON public.industries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#64748b',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tags TO authenticated;
GRANT ALL ON public.tags TO service_role;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read tags" ON public.tags FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin manage tags" ON public.tags FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE TRIGGER trg_tags_updated BEFORE UPDATE ON public.tags
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- === TAG LINKS ===
CREATE TABLE public.contact_tags (
  contact_id UUID NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (contact_id, tag_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_tags TO authenticated;
GRANT ALL ON public.contact_tags TO service_role;
ALTER TABLE public.contact_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view contact_tags" ON public.contact_tags FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = contact_id AND (public.is_admin(auth.uid()) OR c.owner_id = auth.uid())));
CREATE POLICY "manage contact_tags" ON public.contact_tags FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = contact_id AND (public.is_admin(auth.uid()) OR c.owner_id = auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = contact_id AND (public.is_admin(auth.uid()) OR c.owner_id = auth.uid())));

CREATE TABLE public.company_tags (
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (company_id, tag_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_tags TO authenticated;
GRANT ALL ON public.company_tags TO service_role;
ALTER TABLE public.company_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view company_tags" ON public.company_tags FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND (public.is_admin(auth.uid()) OR c.owner_id = auth.uid())));
CREATE POLICY "manage company_tags" ON public.company_tags FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND (public.is_admin(auth.uid()) OR c.owner_id = auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND (public.is_admin(auth.uid()) OR c.owner_id = auth.uid())));

-- === LINK EXISTING TABLES TO REFERENCES ===
ALTER TABLE public.leads ADD COLUMN source_id UUID REFERENCES public.lead_sources(id) ON DELETE SET NULL;
ALTER TABLE public.companies ADD COLUMN industry_id UUID REFERENCES public.industries(id) ON DELETE SET NULL;

-- === ACTIVITIES ===
CREATE TABLE public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  entity_title TEXT,
  action TEXT NOT NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  owner_id UUID,
  changes JSONB,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_activities_entity ON public.activities(entity_type, entity_id, created_at DESC);
CREATE INDEX idx_activities_created ON public.activities(created_at DESC);
GRANT SELECT, INSERT ON public.activities TO authenticated;
GRANT ALL ON public.activities TO service_role;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view activities" ON public.activities FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()) OR owner_id = auth.uid() OR actor_id = auth.uid());
CREATE POLICY "insert comments" ON public.activities FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid() AND action = 'comment');

-- === GENERIC ACTIVITY LOGGER ===
CREATE OR REPLACE FUNCTION public.log_activity()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_entity_id UUID;
  v_owner UUID;
  v_title TEXT;
  v_action TEXT;
  v_changes JSONB := '{}'::jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_entity_id := OLD.id;
    v_owner := OLD.owner_id;
    v_action := 'deleted';
    v_title := COALESCE(to_jsonb(OLD)->>'title', to_jsonb(OLD)->>'name',
                        NULLIF(concat_ws(' ', to_jsonb(OLD)->>'first_name', to_jsonb(OLD)->>'last_name'), ''),
                        OLD.id::text);
    v_changes := to_jsonb(OLD);
  ELSIF TG_OP = 'INSERT' THEN
    v_entity_id := NEW.id;
    v_owner := NEW.owner_id;
    v_action := 'created';
    v_title := COALESCE(to_jsonb(NEW)->>'title', to_jsonb(NEW)->>'name',
                        NULLIF(concat_ws(' ', to_jsonb(NEW)->>'first_name', to_jsonb(NEW)->>'last_name'), ''),
                        NEW.id::text);
    v_changes := to_jsonb(NEW);
  ELSE
    v_entity_id := NEW.id;
    v_owner := NEW.owner_id;
    v_title := COALESCE(to_jsonb(NEW)->>'title', to_jsonb(NEW)->>'name',
                        NULLIF(concat_ws(' ', to_jsonb(NEW)->>'first_name', to_jsonb(NEW)->>'last_name'), ''),
                        NEW.id::text);
    SELECT jsonb_object_agg(o.key, jsonb_build_object('old', o.value, 'new', n.value))
      INTO v_changes
      FROM jsonb_each(to_jsonb(OLD)) o
      JOIN jsonb_each(to_jsonb(NEW)) n USING (key)
     WHERE o.value IS DISTINCT FROM n.value
       AND o.key NOT IN ('updated_at','created_at');
    IF v_changes IS NULL OR v_changes = '{}'::jsonb THEN
      RETURN NEW;
    END IF;
    IF v_changes ? 'stage' THEN
      v_action := 'stage_changed';
    ELSIF v_changes ? 'status' THEN
      v_action := 'status_changed';
    ELSE
      v_action := 'updated';
    END IF;
  END IF;

  INSERT INTO public.activities (entity_type, entity_id, entity_title, action, actor_id, owner_id, changes)
  VALUES (TG_TABLE_NAME, v_entity_id, v_title, v_action, auth.uid(), v_owner, v_changes);

  RETURN COALESCE(NEW, OLD);
END; $$;

CREATE TRIGGER trg_log_leads AFTER INSERT OR UPDATE OR DELETE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER trg_log_deals AFTER INSERT OR UPDATE OR DELETE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER trg_log_contacts AFTER INSERT OR UPDATE OR DELETE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER trg_log_companies AFTER INSERT OR UPDATE OR DELETE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER trg_log_tasks AFTER INSERT OR UPDATE OR DELETE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.log_activity();

-- === SEED REFERENCES ===
INSERT INTO public.lead_sources (name, sort_order) VALUES
  ('Сайт', 10), ('Входящий звонок', 20), ('Email', 30),
  ('Реклама', 40), ('Партнёр', 50), ('Соцсети', 60),
  ('Выставка', 70), ('Рекомендация', 80), ('Другое', 999)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.industries (name, sort_order) VALUES
  ('IT и разработка ПО', 10), ('Производство', 20), ('Ритейл', 30),
  ('Финансы и банки', 40), ('Строительство', 50), ('Логистика', 60),
  ('Медицина', 70), ('Образование', 80), ('Услуги', 90), ('Другое', 999)
ON CONFLICT (name) DO NOTHING;

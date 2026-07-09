
-- Enums
DO $$ BEGIN
  CREATE TYPE public.visit_status AS ENUM ('scheduled','confirmed','completed','cancelled','no_show');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Helper role checks
CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _roles public.app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = ANY(_roles));
$$;
REVOKE ALL ON FUNCTION public.has_any_role(uuid, public.app_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid, public.app_role[]) TO authenticated, service_role;

-- Clients
CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text,
  phone text,
  email text,
  birth_date date,
  gender text,
  source_id uuid REFERENCES public.lead_sources(id) ON DELETE SET NULL,
  notes text,
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "clients read all" ON public.clients FOR SELECT TO authenticated USING (true);
CREATE POLICY "clients insert" ON public.clients FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "clients update own or elevated" ON public.clients FOR UPDATE TO authenticated USING (
  auth.uid() = owner_id OR public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE POLICY "clients delete elevated" ON public.clients FOR DELETE TO authenticated USING (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE TRIGGER trg_clients_updated BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Cabinets
CREATE TABLE public.cabinets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  color text NOT NULL DEFAULT '#6366f1',
  is_active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cabinets TO authenticated;
GRANT ALL ON public.cabinets TO service_role;
ALTER TABLE public.cabinets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cabinets read" ON public.cabinets FOR SELECT TO authenticated USING (true);
CREATE POLICY "cabinets manage" ON public.cabinets FOR ALL TO authenticated USING (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
) WITH CHECK (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE TRIGGER trg_cabinets_updated BEFORE UPDATE ON public.cabinets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Executors (врачи/мастера)
CREATE TABLE public.executors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  specialization text,
  color text NOT NULL DEFAULT '#0ea5e9',
  is_active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.executors TO authenticated;
GRANT ALL ON public.executors TO service_role;
ALTER TABLE public.executors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "executors read" ON public.executors FOR SELECT TO authenticated USING (true);
CREATE POLICY "executors manage" ON public.executors FOR ALL TO authenticated USING (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
) WITH CHECK (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE TRIGGER trg_executors_updated BEFORE UPDATE ON public.executors FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Visits
CREATE TABLE public.visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  executor_id uuid REFERENCES public.executors(id) ON DELETE SET NULL,
  cabinet_id uuid REFERENCES public.cabinets(id) ON DELETE SET NULL,
  service_name text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status public.visit_status NOT NULL DEFAULT 'scheduled',
  price numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX visits_starts_at_idx ON public.visits(starts_at);
CREATE INDEX visits_client_idx ON public.visits(client_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.visits TO authenticated;
GRANT ALL ON public.visits TO service_role;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "visits read" ON public.visits FOR SELECT TO authenticated USING (true);
CREATE POLICY "visits insert" ON public.visits FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "visits update own or elevated" ON public.visits FOR UPDATE TO authenticated USING (
  auth.uid() = owner_id OR public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE POLICY "visits delete elevated" ON public.visits FOR DELETE TO authenticated USING (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE TRIGGER trg_visits_updated BEFORE UPDATE ON public.visits FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Payments
CREATE TABLE public.client_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  visit_id uuid REFERENCES public.visits(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL,
  currency text NOT NULL DEFAULT 'RUB',
  method text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_payments TO authenticated;
GRANT ALL ON public.client_payments TO service_role;
ALTER TABLE public.client_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "payments read finance" ON public.client_payments FOR SELECT TO authenticated USING (
  auth.uid() = owner_id OR public.has_any_role(auth.uid(), ARRAY['admin','owner','accountant','sysadmin']::public.app_role[])
);
CREATE POLICY "payments insert" ON public.client_payments FOR INSERT TO authenticated WITH CHECK (
  auth.uid() = owner_id AND public.has_any_role(auth.uid(), ARRAY['admin','owner','accountant']::public.app_role[])
);
CREATE POLICY "payments update finance" ON public.client_payments FOR UPDATE TO authenticated USING (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','accountant']::public.app_role[])
);
CREATE POLICY "payments delete finance" ON public.client_payments FOR DELETE TO authenticated USING (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','accountant']::public.app_role[])
);
CREATE TRIGGER trg_payments_updated BEFORE UPDATE ON public.client_payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Documents
CREATE TABLE public.client_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  url text,
  doc_type text,
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_documents TO authenticated;
GRANT ALL ON public.client_documents TO service_role;
ALTER TABLE public.client_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "docs read" ON public.client_documents FOR SELECT TO authenticated USING (true);
CREATE POLICY "docs insert" ON public.client_documents FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "docs update" ON public.client_documents FOR UPDATE TO authenticated USING (
  auth.uid() = owner_id OR public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE POLICY "docs delete" ON public.client_documents FOR DELETE TO authenticated USING (
  auth.uid() = owner_id OR public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE TRIGGER trg_docs_updated BEFORE UPDATE ON public.client_documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Communications
CREATE TABLE public.client_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  channel text NOT NULL,
  direction text NOT NULL DEFAULT 'out',
  subject text,
  body text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_communications TO authenticated;
GRANT ALL ON public.client_communications TO service_role;
ALTER TABLE public.client_communications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "comm read" ON public.client_communications FOR SELECT TO authenticated USING (true);
CREATE POLICY "comm insert" ON public.client_communications FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "comm update" ON public.client_communications FOR UPDATE TO authenticated USING (
  auth.uid() = owner_id OR public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);
CREATE POLICY "comm delete" ON public.client_communications FOR DELETE TO authenticated USING (
  auth.uid() = owner_id OR public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);

-- Audit log
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name text NOT NULL,
  record_id uuid,
  action text NOT NULL,
  actor_id uuid,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_table_idx ON public.audit_log(table_name, created_at DESC);
GRANT SELECT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "audit read elevated" ON public.audit_log FOR SELECT TO authenticated USING (
  public.has_any_role(auth.uid(), ARRAY['admin','owner','sysadmin']::public.app_role[])
);

CREATE OR REPLACE FUNCTION public.audit_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.audit_log(table_name, record_id, action, actor_id, old_values, new_values)
  VALUES (
    TG_TABLE_NAME,
    COALESCE((NEW).id, (OLD).id),
    lower(TG_OP),
    auth.uid(),
    CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('UPDATE','INSERT') THEN to_jsonb(NEW) END
  );
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER trg_audit_clients AFTER INSERT OR UPDATE OR DELETE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER trg_audit_visits AFTER INSERT OR UPDATE OR DELETE ON public.visits
  FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();
CREATE TRIGGER trg_audit_payments AFTER INSERT OR UPDATE OR DELETE ON public.client_payments
  FOR EACH ROW EXECUTE FUNCTION public.audit_trigger();

-- Auto-task for admin: incomplete client profile
CREATE OR REPLACE FUNCTION public.autotask_client_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.phone IS NULL OR NEW.email IS NULL THEN
    INSERT INTO public.tasks(title, description, type, status, due_at, owner_id)
    VALUES (
      'Дозаполнить профиль клиента: ' || NEW.first_name || ' ' || COALESCE(NEW.last_name,''),
      'Проверьте контактные данные клиента (телефон/email).',
      'call', 'open', now() + interval '1 day', NEW.owner_id
    );
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_autotask_client_profile AFTER INSERT ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.autotask_client_profile();

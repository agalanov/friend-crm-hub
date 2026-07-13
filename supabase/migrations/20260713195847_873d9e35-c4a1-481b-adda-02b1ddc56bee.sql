
DROP POLICY IF EXISTS "auth update templates" ON public.document_templates;
CREATE POLICY "auth update templates" ON public.document_templates FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (auth.uid() = owner_id OR public.has_role(auth.uid(), 'admin'));

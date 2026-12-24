-- Tighten access so only active accounts added by an admin can use app data.
-- Safe to run more than once. Changes access rules only; no rows are modified.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND NOT is_active)
$$;
--> statement-breakpoint
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
--> statement-breakpoint
DROP POLICY IF EXISTS "Authenticated can view profiles" ON public.profiles;
--> statement-breakpoint
DROP POLICY IF EXISTS "Members can view profiles" ON public.profiles;
--> statement-breakpoint
CREATE POLICY "Members can view profiles" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_app_member() OR public.has_role(auth.uid(), 'admin'));
--> statement-breakpoint
DROP POLICY IF EXISTS "Authenticated can view roles" ON public.user_roles;
--> statement-breakpoint
DROP POLICY IF EXISTS "Members can view roles" ON public.user_roles;
--> statement-breakpoint
CREATE POLICY "Members can view roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_app_member() OR public.has_role(auth.uid(), 'admin'));
--> statement-breakpoint
DROP POLICY IF EXISTS "Insert own rows" ON public.exhibitors;
--> statement-breakpoint
DROP POLICY IF EXISTS "Authenticated can view directory" ON public.exhibitor_directory;
--> statement-breakpoint
DROP POLICY IF EXISTS "Authenticated can add directory entries" ON public.exhibitor_directory;
--> statement-breakpoint
DROP POLICY IF EXISTS "Authenticated can update directory entries" ON public.exhibitor_directory;
--> statement-breakpoint
DROP POLICY IF EXISTS "Authenticated can delete directory entries" ON public.exhibitor_directory;
--> statement-breakpoint
DROP POLICY IF EXISTS "Members can view directory" ON public.exhibitor_directory;
--> statement-breakpoint
CREATE POLICY "Members can view directory" ON public.exhibitor_directory FOR SELECT TO authenticated
  USING (public.is_app_member());
--> statement-breakpoint
DROP POLICY IF EXISTS "Members can add directory entries" ON public.exhibitor_directory;
--> statement-breakpoint
CREATE POLICY "Members can add directory entries" ON public.exhibitor_directory FOR INSERT TO authenticated
  WITH CHECK (public.is_app_member() AND (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin')));
--> statement-breakpoint
DROP POLICY IF EXISTS "Members can update directory entries" ON public.exhibitor_directory;
--> statement-breakpoint
CREATE POLICY "Members can update directory entries" ON public.exhibitor_directory FOR UPDATE TO authenticated
  USING (public.is_app_member()) WITH CHECK (public.is_app_member());
--> statement-breakpoint
DROP POLICY IF EXISTS "Members can delete directory entries" ON public.exhibitor_directory;
--> statement-breakpoint
CREATE POLICY "Members can delete directory entries" ON public.exhibitor_directory FOR DELETE TO authenticated
  USING (public.is_app_member());
--> statement-breakpoint
DROP POLICY IF EXISTS "Owners or admins delete updates" ON public.shipment_updates;
--> statement-breakpoint
CREATE POLICY "Owners or admins delete updates" ON public.shipment_updates FOR DELETE TO authenticated
  USING (public.is_app_member() AND (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin')));

-- Microsoft sign-in: admins add people by work email; the first Microsoft
-- sign-in with that email connects to the person's existing account.
CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value text NOT NULL
);
--> statement-breakpoint
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.app_settings FROM anon, authenticated;
--> statement-breakpoint
GRANT ALL ON public.app_settings TO service_role;
--> statement-breakpoint
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS password_login_id uuid;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.member_emails (
  email text PRIMARY KEY CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  initials text NOT NULL DEFAULT '',
  role public.app_role NOT NULL DEFAULT 'user',
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE public.member_emails ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.member_emails FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_emails TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.member_emails TO service_role;
--> statement-breakpoint
DROP POLICY IF EXISTS "Admins can view member emails" ON public.member_emails;
--> statement-breakpoint
CREATE POLICY "Admins can view member emails" ON public.member_emails FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
--> statement-breakpoint
DROP POLICY IF EXISTS "Admins can add member emails" ON public.member_emails;
--> statement-breakpoint
CREATE POLICY "Admins can add member emails" ON public.member_emails FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND claimed_at IS NULL);
--> statement-breakpoint
DROP POLICY IF EXISTS "Admins can change unused member emails" ON public.member_emails;
--> statement-breakpoint
CREATE POLICY "Admins can change unused member emails" ON public.member_emails FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND claimed_at IS NULL)
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND claimed_at IS NULL);
--> statement-breakpoint
DROP POLICY IF EXISTS "Admins can remove unused member emails" ON public.member_emails;
--> statement-breakpoint
CREATE POLICY "Admins can remove unused member emails" ON public.member_emails FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND claimed_at IS NULL);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.claim_membership()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_active boolean;
  v_iss text;
  v_email text;
  v_tenant text;
  v_base text;
  v_username text;
  v_n int := 1;
  v_member public.member_emails%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RETURN 'signed_out'; END IF;

  SELECT is_active INTO v_active FROM public.profiles WHERE id = v_uid;
  IF FOUND THEN RETURN CASE WHEN v_active THEN 'ok' ELSE 'inactive' END; END IF;

  -- auth.identities is written by the sign-in service and cannot be edited by users.
  SELECT i.identity_data ->> 'iss', lower(btrim(i.identity_data ->> 'email'))
    INTO v_iss, v_email
    FROM auth.identities i WHERE i.user_id = v_uid AND i.provider = 'azure' LIMIT 1;
  IF NOT FOUND THEN RETURN 'no_access'; END IF;

  -- Never attach to a login that somebody could also open with a password.
  IF EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = v_uid AND i.provider <> 'azure')
     OR EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_uid AND coalesce(u.encrypted_password, '') <> '') THEN
    RETURN 'conflict';
  END IF;

  SELECT lower(btrim(value)) INTO v_tenant FROM public.app_settings WHERE key = 'microsoft_tenant_id';
  IF coalesce(v_tenant, '') = '' THEN RETURN 'not_configured'; END IF;
  IF v_iss IS NULL OR lower(v_iss) NOT IN (
       'https://login.microsoftonline.com/' || v_tenant || '/v2.0',
       'https://sts.windows.net/' || v_tenant || '/') THEN
    RETURN 'wrong_tenant';
  END IF;

  SELECT * INTO v_member FROM public.member_emails WHERE email = v_email FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_invited'; END IF;
  IF v_member.claimed_at IS NOT NULL THEN RETURN 'conflict'; END IF;

  IF v_member.profile_id IS NOT NULL THEN
    SELECT is_active INTO v_active FROM public.profiles WHERE id = v_member.profile_id;
    IF NOT v_active THEN RETURN 'inactive'; END IF;
    UPDATE public.profiles SET id = v_uid, password_login_id = v_member.profile_id
      WHERE id = v_member.profile_id;
    UPDATE public.user_roles SET user_id = v_uid WHERE user_id = v_member.profile_id;
    UPDATE public.exhibitors SET created_by = v_uid WHERE created_by = v_member.profile_id;
    UPDATE public.exhibitor_directory SET created_by = v_uid WHERE created_by = v_member.profile_id;
    UPDATE public.shipment_updates SET created_by = v_uid WHERE created_by = v_member.profile_id;
  ELSE
    v_base := split_part(v_email, '@', 1);
    v_username := v_base;
    WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username) LOOP
      v_n := v_n + 1;
      v_username := v_base || v_n;
    END LOOP;
    INSERT INTO public.profiles (id, username, first_name, last_name, initials)
      VALUES (v_uid, v_username, v_member.first_name, v_member.last_name, v_member.initials);
    INSERT INTO public.user_roles (user_id, role) VALUES (v_uid, v_member.role);
  END IF;

  UPDATE public.member_emails SET claimed_at = now(), profile_id = v_uid WHERE email = v_email;
  RETURN 'ok';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.claim_membership() FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.claim_membership() TO authenticated, service_role;

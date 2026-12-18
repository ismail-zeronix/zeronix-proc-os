-- The ledger only grows: posted entries and lines are never changed or removed; a mistake is reversed.
-- app.ledger_maintenance = 'on' (SET LOCAL, tests and supervised repairs only) lets a transaction delete.
CREATE FUNCTION ledger_refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.ledger_maintenance', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Posted ledger entries cannot be changed or deleted: post a reversal instead';
END $$;
--> statement-breakpoint
CREATE TRIGGER journal_entries_no_change BEFORE UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION ledger_refuse_change();
--> statement-breakpoint
CREATE TRIGGER journal_lines_no_change BEFORE UPDATE OR DELETE ON journal_lines FOR EACH ROW EXECUTE FUNCTION ledger_refuse_change();
--> statement-breakpoint
-- Every entry balances, has two lines or more, and its total matches its lines (checked at commit).
CREATE FUNCTION ledger_check_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  eid integer;
  d numeric;
  c numeric;
  n integer;
  t numeric;
BEGIN
  -- (an IF, not a CASE: PL/pgSQL would look up NEW.entry_id on journal_entries rows too)
  IF TG_TABLE_NAME = 'journal_entries' THEN
    eid := NEW.id;
  ELSE
    eid := NEW.entry_id;
  END IF;
  SELECT total INTO t FROM journal_entries WHERE id = eid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*) INTO d, c, n FROM journal_lines WHERE entry_id = eid;
  IF n < 2 THEN RAISE EXCEPTION 'Journal entry % needs at least two lines', eid; END IF;
  IF d <> c THEN RAISE EXCEPTION 'Journal entry % does not balance: debits % and credits %', eid, d, c; END IF;
  IF d <> t THEN RAISE EXCEPTION 'Journal entry % total % does not match its lines (%)', eid, t, d; END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_entries_balanced AFTER INSERT ON journal_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check_balance();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_lines_balanced AFTER INSERT ON journal_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check_balance();
--> statement-breakpoint
-- Nothing is posted on or before the lock date; a reversal undoes an entry of the same organisation.
CREATE FUNCTION ledger_check_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  locked date;
BEGIN
  SELECT lock_date INTO locked FROM accounting_settings WHERE organization_id = NEW.organization_id;
  IF locked IS NOT NULL AND NEW.date <= locked THEN
    RAISE EXCEPTION 'The books are locked up to %: date it after that day', locked;
  END IF;
  IF NEW.reversal_of_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM journal_entries WHERE id = NEW.reversal_of_id AND organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'A reversal must undo an entry of the same organisation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER journal_entries_check BEFORE INSERT ON journal_entries FOR EACH ROW EXECUTE FUNCTION ledger_check_entry();
--> statement-breakpoint
-- A line posts to a leaf account of its own organisation, inside an entry of that organisation.
CREATE FUNCTION ledger_check_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  acc_org integer;
  acc_group boolean;
  entry_org integer;
BEGIN
  SELECT organization_id, is_group INTO acc_org, acc_group FROM accounts WHERE id = NEW.account_id;
  SELECT organization_id INTO entry_org FROM journal_entries WHERE id = NEW.entry_id;
  IF acc_org <> NEW.organization_id OR entry_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'A journal line must use an account and entry of its own organisation';
  END IF;
  IF acc_group THEN
    RAISE EXCEPTION 'Cannot post to a group account: pick one of the accounts under it';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER journal_lines_check BEFORE INSERT ON journal_lines FOR EACH ROW EXECUTE FUNCTION ledger_check_line();
--> statement-breakpoint
-- sign-in: the email is global and the organisation is not known yet (the only read of users across organisations)
CREATE OR REPLACE FUNCTION app_login_user(p_email text)
RETURNS TABLE (id integer, organization_id integer, name text, email text, role text, password_hash text, is_active boolean, session_version integer, org_active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT u.id, u.organization_id, u.name, u.email, u.role, u.password_hash, u.is_active, u.session_version, o.status = 'active'
  FROM users u JOIN organizations o ON o.id = u.organization_id
  WHERE u.email = p_email
  LIMIT 1
$fn$;
--> statement-breakpoint
-- the worker: which organisations to run background jobs for
CREATE OR REPLACE FUNCTION app_active_org_ids()
RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT id FROM organizations WHERE status = 'active' ORDER BY id
$fn$;
--> statement-breakpoint
-- an invitation link: the person following it is not signed in to the organisation yet
CREATE OR REPLACE FUNCTION app_invite_lookup(p_token_hash text)
RETURNS TABLE (id integer, organization_id integer, org_name text, org_active boolean, email text, name text, role text, expires_at timestamptz, used_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT i.id, i.organization_id, o.name, o.status = 'active', i.email, i.name, i.role, i.expires_at, i.used_at
  FROM invites i JOIN organizations o ON o.id = i.organization_id
  WHERE i.token_hash = p_token_hash
  LIMIT 1
$fn$;
--> statement-breakpoint
-- a "forgot password" link is opened before anyone is signed in, so the organisation is not known yet: this finds the
-- link by its hash (the only read of password_resets across organisations), with what the reset page needs
CREATE OR REPLACE FUNCTION app_reset_lookup(p_token_hash text)
RETURNS TABLE (id integer, organization_id integer, user_id integer, email text, user_active boolean, org_active boolean, expires_at timestamptz, used_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT r.id, r.organization_id, r.user_id, u.email, u.is_active, o.status = 'active', r.expires_at, r.used_at
  FROM password_resets r JOIN users u ON u.id = r.user_id JOIN organizations o ON o.id = r.organization_id
  WHERE r.token_hash = p_token_hash
  LIMIT 1
$fn$;
--> statement-breakpoint
-- the billing job emails the platform admins about unpaid organisations; the app's role cannot read platform_admins,
-- so this hands it their addresses only
CREATE OR REPLACE FUNCTION app_platform_notify_emails()
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT email FROM platform_admins WHERE is_active ORDER BY id
$fn$;
--> statement-breakpoint
-- the public "Request a free trial" form: adds a request, or returns the open one from the same email this week
CREATE OR REPLACE FUNCTION app_trial_request(p_company text, p_contact text, p_email text, p_phone text, p_size text, p_message text, p_ip text)
RETURNS TABLE (id integer, is_new boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE r integer;
BEGIN
  SELECT t.id INTO r FROM trial_requests t
  WHERE lower(t.email) = lower(p_email) AND t.status = 'new' AND t.created_at > now() - interval '7 days'
  ORDER BY t.id DESC LIMIT 1;
  IF r IS NOT NULL THEN
    RETURN QUERY SELECT r, false;
    RETURN;
  END IF;
  INSERT INTO trial_requests (company, contact_name, email, phone, team_size, message, ip)
  VALUES (left(p_company, 160), left(p_contact, 120), lower(left(p_email, 200)), left(p_phone, 40), left(p_size, 20), left(p_message, 600), left(p_ip, 64))
  RETURNING trial_requests.id INTO r;
  RETURN QUERY SELECT r, true;
END
$fn$;
--> statement-breakpoint
-- Closing an organisation for good (platform console only: src/db/roles.ts takes it away from the app's role). Deletes
-- every row of the organisation in every table that has organization_id, keeps the platform's own audit trail (its
-- link to the organisation is cleared), unlinks its trial request, then the organisation itself. Refuses an
-- organisation that is not paused, and one whose deletion date has not come (unless nobody ever joined it).
-- Foreign keys and the ledger's locks are triggers: they are off for this transaction only (session_replication_role),
-- since everything they protect goes too.
CREATE OR REPLACE FUNCTION platform_delete_org(p_org integer)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  o record;
  t record;
  c integer;
  n integer := 0;
BEGIN
  SELECT id, status, delete_after INTO o FROM organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no organisation %', p_org;
  END IF;
  IF o.status <> 'suspended' THEN
    RAISE EXCEPTION 'pause the organisation first';
  END IF;
  IF NOT ((o.delete_after IS NOT NULL AND o.delete_after <= current_date) OR NOT EXISTS (SELECT 1 FROM users WHERE organization_id = p_org)) THEN
    RAISE EXCEPTION 'its deletion date has not come yet';
  END IF;
  PERFORM set_config('session_replication_role', 'replica', true);
  FOR t IN
    SELECT c.table_name::text AS name
    FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name = 'organization_id' AND c.table_name <> 'platform_audit_log'
  LOOP
    EXECUTE format('DELETE FROM %I WHERE organization_id = $1', t.name) USING p_org;
    GET DIAGNOSTICS c = ROW_COUNT;
    n := n + c;
  END LOOP;
  UPDATE platform_audit_log SET organization_id = NULL WHERE organization_id = p_org;
  UPDATE trial_requests SET org_id = NULL WHERE org_id = p_org;
  DELETE FROM organizations WHERE id = p_org;
  PERFORM set_config('session_replication_role', 'origin', true);
  RETURN n;
END
$fn$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_delete_org(integer) FROM PUBLIC;
--> statement-breakpoint
-- the platform console's own tables (zx_platform skips row-level security): no policy, so the app's role sees no row
ALTER TABLE "platform_admins" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "platform_admins" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trial_requests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trial_requests" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- a company sees its own row only, for the table owner too
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;

--> statement-breakpoint
-- packages and the platform's settings are the console's alone, like the two tables above
ALTER TABLE "platform_packages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "platform_packages" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "platform_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "platform_settings" FORCE ROW LEVEL SECURITY;

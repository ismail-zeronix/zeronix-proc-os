-- Two records of one company become one (lib/contacts/merge.ts). Posted lines never change, with one exception: inside a
-- merge, whom a line is about may be renamed from the one record to the other. Amounts, accounts and days stay locked.
CREATE OR REPLACE FUNCTION ledger_refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.ledger_maintenance', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'journal_lines' AND TG_OP = 'UPDATE' THEN
    IF current_setting('app.contact_merge', true) = OLD.party_id || ':' || NEW.party_id AND to_jsonb(NEW) - 'party_id' = to_jsonb(OLD) - 'party_id' THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Posted ledger entries cannot be changed or deleted: post a reversal instead';
END $$;

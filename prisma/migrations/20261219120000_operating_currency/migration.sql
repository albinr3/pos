BEGIN;

-- Conservar los tipos de importes para que las conexiones Prisma de la versión anterior
-- puedan seguir registrando operaciones mientras se despliega la aplicación nueva.
ALTER TABLE "Account"
  ADD COLUMN "operatingCountry" CHAR(2) NOT NULL DEFAULT 'DO',
  ADD COLUMN "operatingCurrency" CHAR(3) NOT NULL DEFAULT 'DOP',
  ADD COLUMN "operatingCurrencyRevision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "operatingCurrencyLockedAt" TIMESTAMP(3);

-- Los contadores conservan también el uso previo cuando se ha borrado todo el catálogo.
-- En este esquema, toda cuenta por cobrar pertenece a una venta, que ya se comprueba aquí.
UPDATE "Account" a SET "operatingCurrencyLockedAt" = CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Product" p WHERE p."accountId" = a.id AND NOT p."isOnboardingDemo")
   OR EXISTS (SELECT 1 FROM "ProductSequence" p WHERE p."accountId" = a.id AND p."lastNumber" > CASE WHEN EXISTS (SELECT 1 FROM "AccountOnboarding" o WHERE o."accountId" = a.id AND o."demoProductsSeededAt" IS NOT NULL) THEN 3 ELSE 0 END)
   OR EXISTS (SELECT 1 FROM "InvoiceSequence" s WHERE s."accountId" = a.id AND s."lastNumber" > 0)
   OR EXISTS (SELECT 1 FROM "ReturnSequence" s WHERE s."accountId" = a.id AND s."lastNumber" > 0)
   OR EXISTS (SELECT 1 FROM "QuoteSequence" s WHERE s."accountId" = a.id AND s."lastNumber" > 0)
   OR EXISTS (SELECT 1 FROM "AuditLog" l WHERE l."accountId" = a.id AND l."resourceType" IN ('Product', 'Sale', 'Quote', 'Return', 'Purchase', 'Payment', 'SupplierPayment', 'OperatingExpense', 'AccountPayable', 'TreasuryOpeningBalance', 'TreasuryTransfer'))
   OR EXISTS (SELECT 1 FROM "Sale" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "Quote" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "Return" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "AccountPayable" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "Purchase" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "OperatingExpense" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "CashControl" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "CashShift" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "CashMovement" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "TreasuryOpeningBalance" x WHERE x."accountId" = a.id)
   OR EXISTS (SELECT 1 FROM "TreasuryTransfer" x WHERE x."accountId" = a.id);

-- La primera escritura comercial y el cambio de moneda usan la misma fila.
CREATE FUNCTION lock_operating_currency() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'Product' THEN
    -- Las cuentas internacionales operan al 0% hasta que exista un perfil local.
    IF EXISTS (SELECT 1 FROM "Account" WHERE id = NEW."accountId" AND "operatingCountry" <> 'DO') THEN
      NEW."itbisRateBp" := 0;
    END IF;
    IF TG_OP = 'INSERT' AND NEW."isOnboardingDemo" THEN
      RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND OLD."isOnboardingDemo" AND NEW."isOnboardingDemo"
       AND ((OLD."priceCents" = NEW."priceCents" AND OLD."costCents" = NEW."costCents")
         OR current_setting('movopos.initializing_currency', true) = NEW."accountId") THEN
      RETURN NEW;
    END IF;
  END IF;
  UPDATE "Account" SET "operatingCurrencyLockedAt" = CURRENT_TIMESTAMP
  WHERE id = NEW."accountId" AND "operatingCurrencyLockedAt" IS NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER lock_product_operating_currency
BEFORE INSERT OR UPDATE ON "Product"
FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "Sale" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "Quote" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "Return" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "AccountPayable" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "Purchase" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "OperatingExpense" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "CashControl" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "CashShift" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "CashMovement" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "TreasuryOpeningBalance" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE TRIGGER lock_operating_currency BEFORE INSERT ON "TreasuryTransfer" FOR EACH ROW EXECUTE FUNCTION lock_operating_currency();

CREATE FUNCTION apply_operating_country_defaults() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  market RECORD;
BEGIN
  -- FOR SHARE evita leer la moneda anterior mientras se configura una cuenta nueva.
  SELECT "operatingCountry", "operatingCurrency" INTO market
  FROM "Account" WHERE id = NEW."accountId" FOR SHARE;
  IF TG_TABLE_NAME = 'TreasuryAccount' AND market."operatingCurrency" <> 'DOP' THEN
    NEW.currency := market."operatingCurrency";
  ELSIF market."operatingCountry" <> 'DO' THEN
    IF TG_TABLE_NAME = 'CompanySettings' THEN
      NEW."itbisRateBp" := 0;
      NEW."legalTipEnabled" := false;
      NEW."showItbisOnReceipts" := false;
    ELSIF TG_TABLE_NAME = 'Supplier' THEN
      NEW."itbisRateBp" := 0;
      NEW."chargesItbis" := false;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER apply_operating_country_defaults BEFORE INSERT OR UPDATE ON "CompanySettings"
FOR EACH ROW EXECUTE FUNCTION apply_operating_country_defaults();
CREATE TRIGGER apply_operating_country_defaults BEFORE INSERT OR UPDATE ON "Supplier"
FOR EACH ROW EXECUTE FUNCTION apply_operating_country_defaults();
CREATE TRIGGER apply_operating_country_defaults BEFORE INSERT OR UPDATE ON "TreasuryAccount"
FOR EACH ROW EXECUTE FUNCTION apply_operating_country_defaults();

COMMIT;

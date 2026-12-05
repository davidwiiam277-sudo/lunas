BEGIN;

-- Add tax treatment to bill charges.
ALTER TABLE public.bill_charges
ADD COLUMN IF NOT EXISTS tax_treatment TEXT
NOT NULL DEFAULT 'excluded';

-- Restrict tax treatment to supported values.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'bill_charges_tax_treatment_check'
          AND conrelid = 'public.bill_charges'::regclass
    ) THEN
        ALTER TABLE public.bill_charges
        ADD CONSTRAINT bill_charges_tax_treatment_check
        CHECK (tax_treatment IN ('included', 'excluded'));
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_bill_with_payment_settings(
    p_bill_title TEXT,
    p_bill_date DATE,
    p_merchant TEXT,
    p_notes TEXT,
    p_split_evenly_enabled BOOLEAN,
    p_proof_required BOOLEAN,
    p_participants JSONB,
    p_items JSONB,
    p_share_token_hash TEXT,
    p_share_token_ciphertext TEXT,
    p_charges JSONB,
    p_payment_destination JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_bill_id UUID;
    v_tax_amount BIGINT := 0;
    v_tax_treatment TEXT := 'excluded';
    v_service_charge_amount BIGINT := 0;
    v_discount_amount BIGINT := 0;

    v_destination_type TEXT;
    v_provider TEXT;
    v_account_number TEXT;
    v_account_holder_name TEXT;
    v_other_details TEXT;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    -- Validasi charges
    IF p_charges IS NULL OR jsonb_typeof(p_charges) <> 'object' THEN
        RAISE EXCEPTION 'Invalid charges payload.';
    END IF;

    v_tax_amount :=
        COALESCE((p_charges->>'taxAmount')::BIGINT, 0);

    v_tax_treatment :=
        COALESCE(p_charges->>'taxTreatment', 'excluded');

    v_service_charge_amount :=
        COALESCE((p_charges->>'serviceChargeAmount')::BIGINT, 0);

    v_discount_amount :=
        COALESCE((p_charges->>'discountAmount')::BIGINT, 0);

    IF v_tax_amount < 0
        OR v_service_charge_amount < 0
        OR v_discount_amount < 0 THEN
        RAISE EXCEPTION 'Charge amounts cannot be negative.';
    END IF;

    IF v_tax_treatment NOT IN ('included', 'excluded') THEN
        RAISE EXCEPTION 'Invalid tax treatment.';
    END IF;

    -- Validasi tujuan pembayaran jika dipilih
    IF p_payment_destination IS NOT NULL
        AND p_payment_destination <> 'null'::JSONB THEN

        IF jsonb_typeof(p_payment_destination) <> 'object' THEN
            RAISE EXCEPTION 'Invalid payment destination.';
        END IF;

        v_destination_type := p_payment_destination->>'type';

        IF v_destination_type IN ('Bank', 'E-Wallet') THEN
            v_provider := NULLIF(
                btrim(p_payment_destination->>'provider'), ''
            );

            v_account_number := NULLIF(
                btrim(p_payment_destination->>'accountNumber'), ''
            );

            v_account_holder_name := NULLIF(
                btrim(p_payment_destination->>'accountHolderName'), ''
            );

            IF v_provider IS NULL
                OR v_account_number IS NULL
                OR v_account_holder_name IS NULL THEN
                RAISE EXCEPTION 'Incomplete payment destination.';
            END IF;

        ELSIF v_destination_type IS NULL
            OR v_destination_type = 'Other'
            OR p_payment_destination ? 'details' THEN

            v_destination_type := 'Other';

            v_other_details := NULLIF(
                btrim(p_payment_destination->>'details'), ''
            );

            IF v_other_details IS NULL THEN
                RAISE EXCEPTION 'Payment destination details are required.';
            END IF;

        ELSE
            RAISE EXCEPTION 'Unsupported payment destination type.';
        END IF;
    END IF;

    -- Publish tagihan
    v_bill_id := public.publish_bill_with_items(
        p_bill_title,
        p_bill_date,
        p_merchant,
        p_notes,
        p_split_evenly_enabled,
        p_proof_required,
        p_participants,
        p_items,
        p_share_token_hash,
        p_share_token_ciphertext
    );

    -- Simpan charges beserta perlakuan pajak
    INSERT INTO public.bill_charges (
        bill_id,
        tax_amount,
        tax_treatment,
        service_charge_amount,
        discount_amount
    )
    VALUES (
        v_bill_id,
        v_tax_amount,
        v_tax_treatment,
        v_service_charge_amount,
        v_discount_amount
    );

    -- Simpan snapshot tujuan pembayaran
    IF p_payment_destination IS NOT NULL
        AND p_payment_destination <> 'null'::JSONB THEN

        INSERT INTO public.bill_payment_destinations (
            bill_id,
            destination_type,
            provider,
            account_number,
            account_holder_name,
            other_details
        )
        VALUES (
            v_bill_id,
            v_destination_type,
            v_provider,
            v_account_number,
            v_account_holder_name,
            v_other_details
        );
    END IF;

    -- Setiap peserta mulai dengan status Unpaid
    INSERT INTO public.participant_payments (
        bill_id,
        participant_id,
        status
    )
    SELECT
        v_bill_id,
        p.id,
        'Unpaid'
    FROM public.participants p
    WHERE p.bill_id = v_bill_id
    ON CONFLICT (bill_id, participant_id) DO NOTHING;

    RETURN v_bill_id;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_bill_with_payment_settings(
    TEXT, DATE, TEXT, TEXT, BOOLEAN, BOOLEAN,
    JSONB, JSONB, TEXT, TEXT, JSONB, JSONB
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.publish_bill_with_payment_settings(
    TEXT, DATE, TEXT, TEXT, BOOLEAN, BOOLEAN,
    JSONB, JSONB, TEXT, TEXT, JSONB, JSONB
) TO authenticated;

COMMIT;
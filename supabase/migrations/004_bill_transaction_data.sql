
BEGIN;

-- =========================================================
-- 1. ITEM TAGIHAN
-- =========================================================

CREATE TABLE IF NOT EXISTS public.bill_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id UUID NOT NULL
        REFERENCES public.bills(id) ON DELETE CASCADE,
    name TEXT NOT NULL
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
    quantity INTEGER NOT NULL
        CHECK (quantity > 0),
    unit_price BIGINT NOT NULL
        CHECK (unit_price >= 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT bill_items_id_bill_unique
        UNIQUE (bill_id, id)
);

CREATE INDEX IF NOT EXISTS bill_items_bill_order_idx
    ON public.bill_items (bill_id, sort_order);


-- =========================================================
-- 2. ALOKASI ITEM PER PESERTA
-- =========================================================

ALTER TABLE public.participants
    ADD CONSTRAINT participants_bill_id_id_unique
    UNIQUE (bill_id, id);

CREATE TABLE IF NOT EXISTS public.bill_item_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id UUID NOT NULL,
    item_id UUID NOT NULL,
    participant_id UUID NOT NULL,
    amount BIGINT NOT NULL CHECK (amount >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT allocation_item_fk
        FOREIGN KEY (bill_id, item_id)
        REFERENCES public.bill_items (bill_id, id)
        ON DELETE CASCADE,

    CONSTRAINT allocation_participant_fk
        FOREIGN KEY (bill_id, participant_id)
        REFERENCES public.participants (bill_id, id)
        ON DELETE CASCADE,

    CONSTRAINT allocation_item_participant_unique
        UNIQUE (item_id, participant_id)
);

CREATE INDEX IF NOT EXISTS bill_allocations_bill_idx
    ON public.bill_item_allocations (bill_id);


-- =========================================================
-- 3. PAJAK, SERVICE CHARGE, DAN DISKON
-- =========================================================

CREATE TABLE IF NOT EXISTS public.bill_charges (
    bill_id UUID PRIMARY KEY
        REFERENCES public.bills(id) ON DELETE CASCADE,

    tax_amount BIGINT NOT NULL DEFAULT 0
        CHECK (tax_amount >= 0),

    service_charge_amount BIGINT NOT NULL DEFAULT 0
        CHECK (service_charge_amount >= 0),

    discount_amount BIGINT NOT NULL DEFAULT 0
        CHECK (discount_amount >= 0),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =========================================================
-- 4. SNAPSHOT TUJUAN PEMBAYARAN
-- =========================================================

CREATE TABLE IF NOT EXISTS public.bill_payment_destinations (
    bill_id UUID PRIMARY KEY
        REFERENCES public.bills(id) ON DELETE CASCADE,

    destination_type TEXT
        CHECK (
            destination_type IS NULL
            OR destination_type IN ('Bank', 'E-Wallet', 'Other')
        ),

    provider TEXT,
    account_number TEXT,
    account_holder_name TEXT,
    other_details TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT destination_data_consistency CHECK (
        (
            destination_type IS NULL
            AND provider IS NULL
            AND account_number IS NULL
            AND account_holder_name IS NULL
            AND other_details IS NULL
        )
        OR
        (
            destination_type IN ('Bank', 'E-Wallet')
            AND provider IS NOT NULL
            AND account_number IS NOT NULL
            AND account_holder_name IS NOT NULL
            AND other_details IS NULL
        )
        OR
        (
            destination_type = 'Other'
            AND other_details IS NOT NULL
            AND provider IS NULL
            AND account_number IS NULL
            AND account_holder_name IS NULL
        )
    )
);


-- =========================================================
-- 5. STATUS PEMBAYARAN PESERTA
-- =========================================================

CREATE TABLE IF NOT EXISTS public.participant_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    bill_id UUID NOT NULL,
    participant_id UUID NOT NULL,

    status TEXT NOT NULL DEFAULT 'Unpaid'
        CHECK (
            status IN (
                'Unpaid',
                'Waiting Confirmation',
                'Paid'
            )
        ),

    confirmed_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT participant_payment_identity_unique
        UNIQUE (bill_id, participant_id),

    CONSTRAINT participant_payment_participant_fk
        FOREIGN KEY (bill_id, participant_id)
        REFERENCES public.participants (bill_id, id)
        ON DELETE CASCADE,

    CONSTRAINT participant_payment_status_dates CHECK (
        (
            status = 'Unpaid'
            AND confirmed_at IS NULL
            AND paid_at IS NULL
        )
        OR
        (
            status = 'Waiting Confirmation'
            AND confirmed_at IS NOT NULL
            AND paid_at IS NULL
        )
        OR
        (
            status = 'Paid'
            AND paid_at IS NOT NULL
        )
    )
);

CREATE INDEX IF NOT EXISTS participant_payments_bill_status_idx
    ON public.participant_payments (bill_id, status);


-- =========================================================
-- 6. METADATA BUKTI PEMBAYARAN
-- File fisik disimpan di Supabase Storage, bukan di tabel ini.
-- =========================================================

CREATE TABLE IF NOT EXISTS public.payment_proofs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    bill_id UUID NOT NULL,
    participant_id UUID NOT NULL,

    storage_path TEXT NOT NULL UNIQUE,
    original_file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL
        CHECK (
            mime_type IN (
                'image/jpeg',
                'image/png',
                'image/webp',
                'application/pdf'
            )
        ),

    file_size BIGINT NOT NULL
        CHECK (file_size > 0 AND file_size <= 10485760),

    status TEXT NOT NULL DEFAULT 'Waiting Confirmation'
        CHECK (
            status IN (
                'Waiting Confirmation',
                'Accepted',
                'Rejected'
            )
        ),

    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ,

    CONSTRAINT payment_proof_participant_fk
        FOREIGN KEY (bill_id, participant_id)
        REFERENCES public.participants (bill_id, id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS payment_proofs_bill_participant_idx
    ON public.payment_proofs (bill_id, participant_id);


-- =========================================================
-- 7. UPDATED_AT TRIGGERS
-- =========================================================

DROP TRIGGER IF EXISTS bill_items_set_updated_at
    ON public.bill_items;

CREATE TRIGGER bill_items_set_updated_at
BEFORE UPDATE ON public.bill_items
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS bill_charges_set_updated_at
    ON public.bill_charges;

CREATE TRIGGER bill_charges_set_updated_at
BEFORE UPDATE ON public.bill_charges
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS bill_payment_destinations_set_updated_at
    ON public.bill_payment_destinations;

CREATE TRIGGER bill_payment_destinations_set_updated_at
BEFORE UPDATE ON public.bill_payment_destinations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS participant_payments_set_updated_at
    ON public.participant_payments;

CREATE TRIGGER participant_payments_set_updated_at
BEFORE UPDATE ON public.participant_payments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();



-- =========================================================
-- 8. ROW LEVEL SECURITY
-- =========================================================

ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_item_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_payment_destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participant_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_proofs ENABLE ROW LEVEL SECURITY;

-- BILL ITEMS
CREATE POLICY organizer_read_bill_items
ON public.bill_items
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_items.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
);

CREATE POLICY organizer_insert_bill_items
ON public.bill_items
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_items.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_update_bill_items
ON public.bill_items
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_items.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_items.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_delete_bill_items
ON public.bill_items
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_items.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);


-- ITEM ALLOCATIONS
CREATE POLICY organizer_read_bill_allocations
ON public.bill_item_allocations
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_item_allocations.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
);

CREATE POLICY organizer_insert_bill_allocations
ON public.bill_item_allocations
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_item_allocations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_update_bill_allocations
ON public.bill_item_allocations
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_item_allocations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_item_allocations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_delete_bill_allocations
ON public.bill_item_allocations
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_item_allocations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);


-- CHARGES
CREATE POLICY organizer_read_bill_charges
ON public.bill_charges
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_charges.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
);

CREATE POLICY organizer_insert_bill_charges
ON public.bill_charges
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_charges.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_update_bill_charges
ON public.bill_charges
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_charges.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_charges.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_delete_bill_charges
ON public.bill_charges
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_charges.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);


-- PAYMENT DESTINATION
CREATE POLICY organizer_read_bill_destinations
ON public.bill_payment_destinations
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_payment_destinations.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
);

CREATE POLICY organizer_insert_bill_destinations
ON public.bill_payment_destinations
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_payment_destinations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_update_bill_destinations
ON public.bill_payment_destinations
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_payment_destinations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_payment_destinations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);

CREATE POLICY organizer_delete_bill_destinations
ON public.bill_payment_destinations
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = bill_payment_destinations.bill_id
          AND b.owner_id = (SELECT auth.uid())
          AND b.status = 'draft'
    )
);


-- PARTICIPANT PAYMENTS: Organizer dapat mengelola status
CREATE POLICY organizer_manage_participant_payments
ON public.participant_payments
FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = participant_payments.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = participant_payments.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
);


-- PAYMENT PROOFS: Organizer dapat melihat dan mengelola bukti
CREATE POLICY organizer_manage_payment_proofs
ON public.payment_proofs
FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = payment_proofs.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        WHERE b.id = payment_proofs.bill_id
          AND b.owner_id = (SELECT auth.uid())
    )
);


-- =========================================================
-- 9. TABLE PRIVILEGES
-- =========================================================

REVOKE ALL ON public.bill_items FROM anon;
REVOKE ALL ON public.bill_item_allocations FROM anon;
REVOKE ALL ON public.bill_charges FROM anon;
REVOKE ALL ON public.bill_payment_destinations FROM anon;
REVOKE ALL ON public.participant_payments FROM anon;
REVOKE ALL ON public.payment_proofs FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.bill_items TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.bill_item_allocations TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.bill_charges TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.bill_payment_destinations TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.participant_payments TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.payment_proofs TO authenticated;

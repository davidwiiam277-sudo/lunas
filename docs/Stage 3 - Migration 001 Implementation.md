LUNAS — Database Migration Specification
Versi: 1.0
Tanggal: 28 November 2026
Status: APPROVED
Project: LUNAS
Phase: 5 — Technical Planning
Related Document: LUNAS Technical Design v1.4
1. Document Purpose
Dokumen ini menetapkan spesifikasi implementasi database LUNAS secara bertahap.
Cakupan:
Database schema.
Migration sequence.
Table definitions.
Primary key dan foreign key.
Database constraints.
Indexes.
Triggers.
Database functions.
Row Level Security.
Database grants.
Transaction requirements.
Storage metadata.
Migration testing.
Dokumen ini merupakan turunan dari Technical Design dan tidak boleh mengubah keputusan produk.
2. Migration Principles
2.1 Incremental Migration
Database dibangun berdasarkan kebutuhan setiap stage.
Migration tidak boleh membuat seluruh tabel sejak awal jika tabel tersebut belum dibutuhkan oleh stage berjalan.
2.2 RLS Per Migration
Setiap migration yang membuat tabel wajib langsung:
Membuat tabel.
Mengaktifkan RLS.
Membuat policy.
Menerapkan grants.
Membuat index yang diperlukan.
Membuat constraints.
Menjalankan pengujian akses yang diizinkan.
Menjalankan pengujian akses yang ditolak.
Tidak boleh ada tabel baru yang menunggu RLS pada migration berikutnya.
2.3 Least Privilege
Setiap role hanya memperoleh akses yang diperlukan.
anon: tidak memperoleh akses tabel Organizer atau Participant secara langsung.
authenticated: akses Organizer berdasarkan ownership.
Service Role: privileged server-side access dengan validasi authorization eksplisit.
2.4 Database as Source of Truth
Frontend tidak boleh menjadi sumber kebenaran untuk:
Bill ownership.
Bill status.
Participant payment status.
Shared token validity.
Submission state.
Payment amount.
Allocation result.
Proof relationship.
2.5 Migration Naming
Format:
NNN_descriptive_name.sql
Contoh:
001_access_control_foundation.sql
002_bill_items.sql
003_item_allocations.sql
Migration yang sudah diterapkan pada environment bersama tidak boleh diedit secara retroaktif. Perubahan dilakukan melalui migration baru.

3. Migration Sequence
Migration
Name
Stage
Scope
001
access_control_foundation
3
Bills, Participants, ownership, RLS
002
bill_items
4
Bill items
003
item_allocations
4
Item allocations
004
bill_charges
4
Tax, Service Charge, Discount, participant charge allocations
005
calculation_constraints
5
Calculation integrity and reconciliation
006
payment_destinations
5
Saved destinations and bill snapshots
007
payment_upload_intents
6
Temporary upload authorization
008
payment_system
7
Payment summaries, submissions, proofs
009
activity_and_cleanup
7
Activity events and file cleanup jobs
010
idempotency
Saat dibutuhkan
Idempotency records and enforcement

Migration 010 tidak harus menunggu seluruh stage selesai. Jika workflow tertentu sudah membutuhkan idempotency, tabel dan mekanismenya harus dibuat sebelum workflow tersebut dirilis.
Migration 007 hanya membuat upload intent. Relasi ke payment submission dan proof aktif harus ditambahkan ketika tabel payment system tersedia pada Migration 008.

4. Migration 001 — Access Control Foundation
4.1 Scope
Membuat:
bills
participants
Migration ini hanya membangun fondasi ownership dan access control.
Tidak membuat:
Bill items.
Item allocations.
Charges.
Payment destinations.
Payment submissions.
Payment proofs.
Activity events.
Cleanup jobs.
4.2 Table: bills
Column
Type
Constraint
id
UUID
Primary key, default gen_random_uuid()
owner_id
UUID
FK auth.users(id), NOT NULL
name
TEXT
Nullable
status
TEXT
NOT NULL, default draft
share_token_hash
TEXT
Nullable, UNIQUE
split_evenly_enabled
BOOLEAN
NOT NULL, default false
proof_required
BOOLEAN
NOT NULL, default false
created_at
TIMESTAMPTZ
NOT NULL, default now()
updated_at
TIMESTAMPTZ
NOT NULL, default now()
shared_at
TIMESTAMPTZ
Nullable
completed_at
TIMESTAMPTZ
Nullable

Catatan:
Nama bill bersifat opsional.
Fallback judul “Tagihan Bersama” merupakan aturan presentation, bukan nilai yang otomatis disimpan.
owner_id tidak boleh diambil dari request body.
owner_id diisi melalui authenticated user identity.
split_evenly_enabled harus dipersistenkan sejak Draft dibuat.
proof_required default false sesuai User Flow.
Constraints
Status
Hanya menerima:
draft
active
completed
Shared token hash
Jika tidak NULL:
Harus berupa SHA-256 hexadecimal.
Panjang tepat 64 karakter.
UNIQUE.
Lifecycle consistency
Draft:
share_token_hash IS NULL
shared_at IS NULL
completed_at IS NULL
Active:
share_token_hash IS NOT NULL
shared_at IS NOT NULL
completed_at IS NULL
Completed:
share_token_hash IS NOT NULL
shared_at IS NOT NULL
completed_at IS NOT NULL
CHECK constraint digunakan untuk menjaga konsistensi kombinasi field, bukan untuk menggantikan validasi transisi status.
Ownership
owner_id wajib mengacu pada auth.users(id).
Owner tidak boleh berubah setelah bill dibuat.
Indexes
Primary key index pada id.
Index pada owner_id.
Index pada status.
Unique index pada share_token_hash.
Index tambahan hanya dibuat jika didukung kebutuhan query dan hasil pengujian.
4.3 Table: participants
Column
Type
Constraint
id
UUID
Primary key, default gen_random_uuid()
bill_id
UUID
FK bills(id), NOT NULL
name
TEXT
NOT NULL
sort_order
INTEGER
NOT NULL, default 0
created_at
TIMESTAMPTZ
NOT NULL, default now()
updated_at
TIMESTAMPTZ
NOT NULL, default now()

Foreign key:
bill_id → bills.id
ON DELETE CASCADE
Constraints
Name:
Tidak boleh kosong.
Tidak boleh hanya whitespace.
Disimpan dalam bentuk trimmed.
Unik secara case-insensitive dalam satu bill.
Unique index:
(bill_id, lower(btrim(name)))
Dengan demikian:
Andi dan andi dianggap duplikat.
Andi dan ANDI dianggap duplikat.
Nama yang sama pada bill berbeda diperbolehkan.
Sort order:
Tidak boleh negatif.
Tidak wajib unik.
Nilai yang sama diperbolehkan untuk menghindari kebutuhan reorder yang tidak perlu.
Indexes
Primary key index pada id.
Index pada bill_id.
Unique index (bill_id, lower(btrim(name))).
4.4 RLS: bills
RLS wajib diaktifkan pada migration ini.
SELECT
Authenticated Organizer hanya dapat membaca bill dengan:
owner_id = auth.uid()
INSERT
Organizer hanya dapat membuat bill dengan:
Owner ditetapkan dari authenticated identity.
Status awal Draft.
Shared token NULL.
Shared timestamp NULL.
Client tidak boleh menentukan owner lain.
UPDATE
Organizer hanya dapat memperbarui bill miliknya.
Perubahan melalui direct UPDATE dibatasi pada field yang memang diperbolehkan untuk operasi biasa.
Field sensitif:
owner_id
status
share_token_hash
shared_at
completed_at
Tidak boleh diubah melalui unrestricted direct UPDATE.
DELETE
Bill hanya dapat dihapus jika:
Draft.
Completed.
Bill Active tidak boleh dihapus.
Penghapusan Completed dan Draft harus melalui controlled server-side operation agar storage cleanup tetap terlacak.
4.5 RLS: participants
SELECT
Authenticated Organizer dapat membaca peserta jika bill induknya dimiliki oleh:
bills.owner_id = auth.uid()
INSERT
Hanya dapat dilakukan jika:
Bill dimiliki oleh Organizer.
Bill masih Draft.
UPDATE
Hanya dapat dilakukan jika:
Bill dimiliki oleh Organizer.
Bill masih Draft.
DELETE
Hanya dapat dilakukan jika:
Bill dimiliki oleh Organizer.
Bill masih Draft.
Participant tidak memperoleh direct database access.
4.6 Database Grants
Grant hanya diberikan sesuai kebutuhan.
Prinsip:
Revoke akses default yang tidak diperlukan.
Jangan memberikan unrestricted table privileges.
Jangan memberikan akses anon ke tabel bills atau participants.
authenticated hanya memperoleh operasi yang memang didukung oleh policy.
Sensitive lifecycle fields dikendalikan melalui server-side operations atau database functions.
Service Role tidak diperlakukan sebagai role aplikasi yang boleh digunakan frontend.
Grants harus diuji terpisah dari RLS.
RLS yang benar tidak cukup jika role masih memperoleh privilege yang tidak seharusnya.
4.7 Triggers
updated_at
Kedua tabel menggunakan trigger untuk memperbarui updated_at.
owner_id immutability
Owner ID harus immutable.
Perubahan harus ditolak oleh database trigger atau mekanisme database yang tetap berlaku terhadap privileged database operation.
Trigger tidak boleh hanya mengandalkan RLS karena Service Role dapat melewati RLS.
Participant deletion lifecycle
Tidak boleh membuat trigger sederhana yang menolak seluruh DELETE terhadap participant ketika bill bukan Draft tanpa mempertimbangkan cascade deletion.
Alasan:
Bill Completed tetap dapat dihapus.
Bill deletion menggunakan ON DELETE CASCADE.
Trigger yang tidak dirancang dengan benar dapat menghalangi penghapusan bill.
Aturan peserta hanya dapat dihapus saat Draft harus diterapkan melalui controlled operation dan authorization policy yang tepat.
Cascade deletion harus diuji terhadap PostgreSQL aktual.
4.8 activate_bill Function
Aktivasi bill menjadi operasi terkontrol.
Function atau server-side transaction harus:
Memvalidasi Organizer.
Memvalidasi ownership.
Memastikan bill masih Draft.
Memvalidasi seluruh persyaratan bill sebelum share.
Memvalidasi minimal satu participant jika diwajibkan oleh validasi produk.
Memvalidasi seluruh item dan alokasi ketika tabel terkait sudah tersedia.
Memvalidasi Grand Total dan final reconciliation.
Menerima hash token yang dihasilkan menggunakan cryptographically secure random generator di server.
Memastikan hash belum digunakan.
Mengubah status menjadi Active.
Mengisi shared_at.
Membuat Payment Destination snapshot jika dipilih.
Melakukan seluruh perubahan database secara atomik.
Function:
Memiliki signature yang eksplisit.
Menggunakan safe search_path.
EXECUTE dibatasi.
PUBLIC tidak memperoleh akses yang tidak diperlukan.
Tidak menerima owner ID dari request sebagai sumber authorization.
Raw token dibuat di server dan hanya diberikan kepada Organizer setelah aktivasi berhasil.
4.9 Migration 001 Test Matrix
Bills
Insert Draft valid.
Insert tanpa owner ditolak.
Insert dengan owner user lain ditolak.
Insert status tidak dikenal ditolak.
Insert nama whitespace ditolak jika nama diberikan.
Draft dengan token ditolak.
Active tanpa token ditolak.
Completed tanpa token ditolak.
Token hash tidak valid ditolak.
Token hash duplikat ditolak.
Owner ID tidak dapat diubah.
Updated_at diperbarui.
Participants
Insert peserta valid.
Nama kosong ditolak.
Nama whitespace ditolak.
Nama duplikat case-insensitive dalam bill yang sama ditolak.
Nama sama pada bill berbeda diperbolehkan.
Sort order negatif ditolak.
Participant pada Active tidak dapat ditambah atau diubah.
Participant pada Completed tidak dapat ditambah atau diubah.
Participant dapat dihapus pada Draft.
RLS
Organizer A dapat membaca bill miliknya.
Organizer A tidak dapat membaca bill Organizer B.
Organizer A tidak dapat mengubah bill Organizer B.
Organizer A tidak dapat membaca participant bill Organizer B.
Anonymous unauthenticated role tidak dapat membaca tabel.
Anonymous Auth Organizer yang memiliki session dapat mengakses bill miliknya.
Service Role bypass RLS harus dikenali sebagai privileged access, bukan dianggap otomatis aman.
Deletion
Draft bill cascade delete participants.
Completed bill cascade delete participants.
Active bill deletion ditolak.
Cascade tidak diblokir oleh participant lifecycle enforcement.

5. Migration 002 — Bill Items
5.1 Table: bill_items
Column
Type
Constraint
id
UUID
Primary key
bill_id
UUID
FK bills(id), NOT NULL
name
TEXT
NOT NULL
unit_price
BIGINT
NOT NULL
quantity
INTEGER
NOT NULL
sort_order
INTEGER
NOT NULL, default 0
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Foreign key:
bill_id → bills.id
ON DELETE CASCADE
Constraints
Nama item tidak boleh kosong.
unit_price >= 0.
quantity > 0.
sort_order >= 0.
Nilai uang menggunakan integer rupiah.
Hasil perkalian harus berada dalam rentang integer yang aman.
item_subtotal dihitung melalui calculation engine. Nilai turunan tidak boleh menjadi sumber kebenaran yang tidak dapat direkonsiliasi.
RLS
SELECT: bill owner.
INSERT: bill owner dan bill Draft.
UPDATE: bill owner dan bill Draft.
DELETE: bill owner dan bill Draft.
Tidak ada akses Participant langsung.
Indexes
Primary key.
bill_id.
(bill_id, sort_order).
Tests
Item valid.
Nama kosong ditolak.
Harga negatif ditolak.
Quantity nol atau negatif ditolak.
Item pada bill milik user lain ditolak.
Item pada Active ditolak untuk mutation.
Item pada Completed ditolak untuk mutation.
Bill deletion menghapus item terkait.

6. Migration 003 — Item Allocations
6.1 Table: item_allocations
Column
Type
Constraint
id
UUID
Primary key
item_id
UUID
FK bill_items(id), NOT NULL
participant_id
UUID
FK participants(id), NOT NULL
allocated_amount
BIGINT
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Foreign key:
item_id → bill_items.id
participant_id → participants.id
Referential integrity wajib memastikan item dan participant berasal dari bill yang sama.
Implementasi dapat menggunakan composite foreign key atau mekanisme constraint database yang setara.
Constraints
allocated_amount >= 0.
Satu participant hanya memiliki satu allocation row per item.
Total allocation harus sama dengan item subtotal pada saat bill siap diaktivasi.
Unique:
(item_id, participant_id).
RLS
SELECT melalui ownership bill induk.
INSERT/UPDATE/DELETE hanya jika bill Draft dan dimiliki Organizer.
Tidak ada direct Participant access.
Indexes
item_id.
participant_id.
Unique (item_id, participant_id).
Tests
Alokasi valid.
Duplicate allocation ditolak.
Alokasi negatif ditolak.
Participant dari bill berbeda ditolak.
Mutation pada Active ditolak.
Mutation pada Completed ditolak.
Total allocation mismatch ditolak oleh final validation sebelum aktivasi.

7. Migration 004 — Bill Charges
Migration ini membuat:
bill_charges
participant_charge_allocations
7.1 Table: bill_charges
Column
Type
Constraint
id
UUID
Primary key
bill_id
UUID
FK bills(id), NOT NULL
charge_type
TEXT
NOT NULL
calculation_type
TEXT
NOT NULL
percentage
NUMERIC
Nullable
fixed_amount
BIGINT
Nullable
calculated_amount
BIGINT
NOT NULL
sort_order
INTEGER
NOT NULL, default 0
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Constraints
charge_type:
tax
service_charge
discount
calculation_type:
percentage
fixed
Percentage:
Wajib diisi untuk percentage.
Tidak digunakan untuk fixed.
Fixed amount:
Wajib diisi untuk fixed.
Tidak digunakan untuk percentage.
Nominal tidak boleh negatif.
Perhitungan percentage menggunakan Subtotal sebagai dasar.
7.2 Table: participant_charge_allocations
Column
Type
Constraint
id
UUID
Primary key
charge_id
UUID
FK bill_charges(id), NOT NULL
participant_id
UUID
FK participants(id), NOT NULL
allocated_amount
BIGINT
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL

Unique:
(charge_id, participant_id).
Nominal alokasi menggunakan integer rupiah.
Referential integrity memastikan participant berasal dari bill yang sama dengan charge.
7.3 RLS
Kedua tabel:
SELECT berdasarkan ownership bill.
INSERT/UPDATE/DELETE hanya pada bill Draft milik Organizer.
Tidak ada akses Participant langsung.
7.4 Indexes
bill_charges.bill_id.
participant_charge_allocations.charge_id.
participant_charge_allocations.participant_id.
Unique (charge_id, participant_id).
7.5 Tests
Charge type valid.
Calculation type valid.
Percentage calculation.
Fixed calculation.
Negative amount ditolak.
Duplicate allocation ditolak.
Participant dari bill berbeda ditolak.
Mutation pada Active ditolak.
Mutation pada Completed ditolak.

8. Migration 005 — Calculation Constraints
Migration ini melengkapi database dengan mekanisme integritas kalkulasi.
8.1 Scope
Calculation validation.
Final reconciliation.
Calculation version.
Additional indexes atau constraints yang dibutuhkan.
8.2 Calculation Integrity
Sebelum aktivasi, backend wajib memvalidasi:
Setiap item memiliki alokasi yang valid.
Total alokasi setiap item sama dengan subtotal item.
Tax allocation sama dengan nominal Tax.
Service Charge allocation sama dengan nominal Service Charge.
Discount allocation sama dengan nominal Discount.
Total kewajiban seluruh peserta sama dengan Grand Total.
Rumus:
participant_total = item_allocations + tax_allocations + service_charge_allocations - discount_allocations
Σ(participant_total) = grand_total
8.3 Calculation Version
Simpan versi algoritma per bill atau pada data kalkulasi final.
Tujuan:
Reproducibility.
Regression testing.
Menghindari perubahan hasil bill lama secara diam-diam ketika algoritma diperbarui.
8.4 Atomic Validation
Aktivasi tidak boleh berhasil jika final reconciliation gagal.
Validasi dilakukan menggunakan data database terbaru dalam transaksi aktivasi.
8.5 Tests
Participant allocation mismatch ditolak.
Tax mismatch ditolak.
Service Charge mismatch ditolak.
Discount mismatch ditolak.
Grand Total mismatch ditolak.
Integer rounding konsisten.
Participant order tie-breaker konsisten.
Largest Remainder konsisten.
Bill tidak dapat diaktivasi ketika kalkulasi tidak valid.

9. Migration 006 — Payment Destinations
Migration ini membuat:
payment_destinations
bill_payment_destination_snapshots
9.1 Table: payment_destinations
Column
Type
Constraint
id
UUID
Primary key
owner_id
UUID
FK auth.users(id), NOT NULL
destination_type
TEXT
NOT NULL
label
TEXT
Nullable
account_name
TEXT
NOT NULL
account_number
TEXT
NOT NULL
provider_name
TEXT
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Jenis:
Bank.
E-wallet.
Saved destination hanya dapat dikelola oleh pemiliknya.
9.2 Table: bill_payment_destination_snapshots
Column
Type
Constraint
id
UUID
Primary key
bill_id
UUID
FK bills(id), NOT NULL
destination_type
TEXT
NOT NULL
label
TEXT
Nullable
account_name
TEXT
NOT NULL
account_number
TEXT
NOT NULL
provider_name
TEXT
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL

Constraint:
Maksimal satu snapshot per bill.
Snapshot tidak berubah ketika saved destination diubah atau dihapus.
9.3 RLS
Saved destination:
Organizer hanya dapat membaca dan mengubah miliknya.
Bill snapshot:
Organizer dapat membaca snapshot bill miliknya.
Participant tidak memperoleh direct table access.
Snapshot dibuat melalui activation workflow.
Snapshot tidak dapat diedit pada Active atau Completed.
9.4 Tests
Organizer A tidak dapat membaca destination Organizer B.
Organizer A tidak dapat mengubah destination Organizer B.
Snapshot berhasil dibuat saat aktivasi.
Snapshot tidak berubah setelah saved destination diperbarui.
Snapshot tetap ada setelah saved destination dihapus.
Bill tidak menggunakan lebih dari satu snapshot.

10. Migration 007 — Payment Upload Intents
10.1 Table: payment_upload_intents
Column
Type
Constraint
id
UUID
Primary key
bill_id
UUID
FK bills(id), NOT NULL
participant_id
UUID
FK participants(id), NOT NULL
storage_path
TEXT
NOT NULL, UNIQUE
original_filename
TEXT
NOT NULL
mime_type
TEXT
NOT NULL
file_size_bytes
BIGINT
NOT NULL
status
TEXT
NOT NULL
expires_at
TIMESTAMPTZ
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Status:
pending
uploaded
finalized
failed
expired
Upload intent tidak menjadi payment submission.
10.2 Constraints
Maksimal satu file per intent.
File size tidak lebih dari 3 MB.
File harus memiliki format yang diperbolehkan setelah konflik daftar format diselesaikan.
Storage path unik.
Intent memiliki expiration.
Intent terkait bill dan participant yang sama.
Format file tidak dibuat sebagai enum database karena format final masih perlu diselaraskan pada sumber produk.
10.3 RLS
Participant tidak mendapatkan akses tabel.
Upload intent dibuat dan dikelola melalui server-side API.
Organizer tidak boleh mengubah intent secara langsung melalui client.
10.4 Storage Rules
Private bucket.
Random storage path.
Tidak menggunakan nama file pengguna sebagai path utama.
Upload authorization memiliki scope terbatas.
Server memverifikasi ukuran dan file signature.
File tidak menjadi bukti aktif sebelum submission berhasil.
10.5 Tests
Intent valid.
Intent tanpa membership ditolak.
Intent pada bill Completed ditolak.
Intent pada bill yang dihapus ditolak.
File lebih dari 3 MB ditolak.
File tidak valid ditolak.
Intent expired ditolak.
Retry tidak membuat intent aktif duplikat yang tidak diperlukan.

11. Migration 008 — Payment System
Migration ini membuat:
participant_payment_summaries
payment_submissions
payment_proofs
11.1 Table: participant_payment_summaries
Column
Type
Constraint
id
UUID
Primary key
participant_id
UUID
FK participants(id), NOT NULL
payment_status
TEXT
NOT NULL, default unpaid
obligation_amount
BIGINT
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Unique:
participant_id.
Payment status:
unpaid
waiting_confirmation
paid
Obligation amount merupakan hasil final calculation dan harus direkonsiliasi dengan Grand Total.
11.2 Table: payment_submissions
Column
Type
Constraint
id
UUID
Primary key
participant_id
UUID
FK participants(id), NOT NULL
status
TEXT
NOT NULL
submitted_at
TIMESTAMPTZ
NOT NULL
reviewed_by
UUID
FK auth.users(id), Nullable
reviewed_at
TIMESTAMPTZ
Nullable
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Status:
pending
accepted
rejected
Tidak ada:
cancelled
rejection_reason
Satu participant hanya boleh memiliki satu pending submission aktif pada satu waktu.
Submission yang telah rejected dapat tetap tercatat sebagai metadata operasional, tetapi proof yang ditolak harus dihapus.
Tidak ada fitur riwayat atau arsip bukti pembayaran.
11.3 Table: payment_proofs
Column
Type
Constraint
id
UUID
Primary key
submission_id
UUID
FK payment_submissions(id), NOT NULL
storage_path
TEXT
NOT NULL, UNIQUE
original_filename
TEXT
NOT NULL
mime_type
TEXT
NOT NULL
file_size_bytes
BIGINT
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL

Constraint:
Maksimal satu proof per submission.
Storage path unik.
Ukuran file maksimal 3 MB.
Proof harus terkait submission yang benar.
11.4 Upload Intent Finalization
Migration ini menambahkan relasi antara upload intent dan payment submission/proof sesuai kebutuhan workflow.
Finalization harus:
Memvalidasi intent.
Memvalidasi bill masih Active.
Memvalidasi participant masih Unpaid.
Memverifikasi file telah diunggah.
Memverifikasi file berada pada path yang benar.
Memverifikasi file size dan format.
Membuat submission pending.
Membuat proof record jika file diwajibkan atau disediakan.
Mengubah participant menjadi Waiting Confirmation.
Menandai upload intent finalized.
Seluruh perubahan database dilakukan secara atomik.
Jika transaksi gagal:
Participant tetap Unpaid.
Submission tidak menjadi aktif.
Proof tidak menjadi bukti aktif.
File yang tidak lagi digunakan masuk cleanup workflow.
11.5 RLS
Ketiga tabel menggunakan RLS.
Organizer:
Hanya dapat membaca data pembayaran bill miliknya melalui policy yang sesuai.
Participant:
Tidak memiliki direct database access.
Membaca data melalui server API.
Tidak dapat membaca proof.
Server privileged operations:
Harus memvalidasi token dan membership.
Harus memvalidasi bill dan participant state.
Tidak boleh mengandalkan Service Role sebagai satu-satunya authorization.
11.6 Indexes
participant_payment_summaries.participant_id UNIQUE.
payment_submissions.participant_id.
payment_submissions.status.
Index untuk pending submission lookup.
payment_proofs.submission_id UNIQUE.
payment_proofs.storage_path UNIQUE.
11.7 Tests
Participant Unpaid dapat submit.
Waiting Confirmation tidak dapat submit ulang.
Paid tidak dapat submit.
Completed bill tidak dapat menerima submission.
Pending submission duplikat ditolak.
Accept mengubah participant menjadi Paid.
Reject mengubah participant menjadi Unpaid.
Reject tidak menyimpan rejection reason.
Accept mempertahankan proof.
Reject menghapus proof.
Mark as Paid dari Waiting Confirmation menerima submission.
Mark as Paid mempertahankan proof.
Koreksi Paid → Unpaid menghapus proof.
Participant tidak dapat membaca proof.
Organizer lain tidak dapat membaca proof.
Upload failure tidak membuat participant Waiting Confirmation.

12. Migration 009 — Activity and Cleanup
Migration ini membuat:
bill_activity_events
file_cleanup_jobs
12.1 Table: bill_activity_events
Column
Type
Constraint
id
UUID
Primary key
bill_id
UUID
Nullable FK bills(id)
actor_user_id
UUID
Nullable FK auth.users(id)
event_type
TEXT
NOT NULL
entity_type
TEXT
NOT NULL
entity_id
UUID
Nullable
metadata
JSONB
NOT NULL, default {}
created_at
TIMESTAMPTZ
NOT NULL

Event:
Bill activated.
Payment submitted.
Payment accepted.
Payment rejected.
Participant marked paid.
Bill marked done.
Payment corrected.
Bill deleted.
Cleanup failed.
Cleanup succeeded.
Metadata tidak boleh memuat:
Raw shared token.
Credentials.
Rejection reason.
Isi file.
Data sensitif yang tidak diperlukan.
Bill deletion harus tetap dapat dicatat meskipun bill akhirnya dihapus. Implementasi harus menentukan apakah event deletion dipertahankan melalui metadata atau mekanisme event yang tidak bergantung pada foreign key cascade.
12.2 Table: file_cleanup_jobs
Column
Type
Constraint
id
UUID
Primary key
storage_path
TEXT
NOT NULL
file_category
TEXT
NOT NULL
related_entity_id
UUID
Nullable
status
TEXT
NOT NULL
available_at
TIMESTAMPTZ
NOT NULL
attempt_count
INTEGER
NOT NULL, default 0
last_error
TEXT
Nullable
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL
completed_at
TIMESTAMPTZ
Nullable

Status:
pending
processing
failed
completed
File category dapat mencakup:
Temporary upload.
Rejected proof.
Corrected proof.
Deleted bill attachment.
Orphan file.
Cleanup Rules
Temporary dan orphan file dibersihkan setelah 7 hari.
Proof aktif tidak boleh masuk cleanup queue.
Reject menghapus proof terkait.
Correction menghapus proof lama.
Bill deletion menjadwalkan penghapusan seluruh file terkait.
Kegagalan deletion dicatat.
Retry harus tersedia.
File yang gagal dihapus tetap dapat dilacak.
12.3 RLS
Activity:
Organizer hanya dapat membaca event bill miliknya.
Event dibuat melalui controlled server operations.
Cleanup jobs:
Tidak tersedia untuk akses client.
Hanya worker/server privileged process yang boleh mengelola job.
12.4 Tests
Event tercatat untuk operasi penting.
Event tidak menyimpan raw token.
Cleanup job dibuat ketika proof harus dihapus.
Cleanup job dibuat ketika bill dihapus.
Active proof tidak masuk cleanup.
Retry meningkatkan attempt count.
Error deletion tercatat.
Job completed tidak dijalankan ulang tanpa alasan.
File gagal dihapus tetap dapat dilacak.

13. Migration 010 — Idempotency
13.1 Table: idempotency_records
Column
Type
Constraint
id
UUID
Primary key
scope
TEXT
NOT NULL
idempotency_key_hash
TEXT
NOT NULL
request_hash
TEXT
NOT NULL
status
TEXT
NOT NULL
response_reference
JSONB
Nullable
expires_at
TIMESTAMPTZ
NOT NULL
created_at
TIMESTAMPTZ
NOT NULL
updated_at
TIMESTAMPTZ
NOT NULL

Unique:
(scope, idempotency_key_hash).
Raw idempotency key tidak disimpan.
13.2 Behavior
Jika key yang sama dikirim ulang:
Request yang sama tidak boleh membuat operasi baru.
Request dengan payload berbeda harus ditolak.
Request yang masih processing tidak boleh mengeksekusi operasi kedua.
Request yang telah berhasil mengembalikan hasil sebelumnya sesuai kebijakan response.
Request yang gagal mengikuti aturan retry yang ditentukan workflow.
13.3 Scope
Idempotency digunakan terutama untuk:
Payment submission.
Upload finalization.
Operasi pembayaran yang berisiko dikirim ulang.
Operasi lain yang memiliki side effect dan membutuhkan retry protection.
13.4 Retention
Masa retensi ditentukan berdasarkan workflow dan risiko duplicate request.
Cleanup idempotency record tidak boleh menghapus data bisnis yang menjadi sumber kebenaran.
13.5 Tests
Key baru diterima.
Key sama dengan payload sama tidak membuat duplikat.
Key sama dengan payload berbeda ditolak.
Concurrent request hanya menghasilkan satu operasi.
Retry setelah response timeout tidak membuat submission ganda.
Expired key mengikuti aturan retensi.

14. Database Functions and Transaction Requirements
Database functions dibuat sesuai kebutuhan migration dan workflow.
Daftar operasi:
Function / Operation
Stage
Purpose
activate_bill
3
Draft → Active
update_draft
3–5
Controlled Draft update
add_participant
3
Add participant to Draft
update_participant
3
Update participant in Draft
delete_participant
3
Delete participant in Draft
reorder_participants
3
Reorder participants in Draft
submit_payment
7
Unpaid → Waiting Confirmation
accept_payment
7
Waiting Confirmation → Paid
reject_payment
7
Waiting Confirmation → Unpaid
mark_participant_paid
7
Mark Unpaid/Waiting Confirmation as Paid
mark_bill_done
7
Set all participants Paid
correct_payment_status
7
Paid → Unpaid
delete_bill
7
Permanent deletion
create_payment_upload_intent
6
Create temporary upload authorization
finalize_payment_upload
7
Finalize proof and submission

Function tidak harus semuanya menjadi PostgreSQL stored function.
Operasi dapat dijalankan melalui server transaction jika desainnya lebih aman dan mudah diuji.
Namun setiap operasi harus memiliki:
Explicit authorization.
Explicit state validation.
Defined transaction boundary.
Defined failure behavior.
Defined concurrency behavior.
Integration tests.
14.1 Function Security
Untuk setiap SECURITY DEFINER function:
Safe search_path.
Explicit EXECUTE grants.
Revoke PUBLIC bila tidak dibutuhkan.
Validasi ownership.
Validasi state.
Tidak mempercayai owner ID dari client.

15. RLS and Grants Test Matrix
Setiap migration wajib memiliki pengujian terpisah untuk RLS dan grants.
Test
Expected Result
Organizer A reads own bill
Allowed
Organizer A reads Organizer B bill
Denied
Organizer A updates Organizer B bill
Denied
Organizer A reads own participants
Allowed
Organizer A reads other bill participants
Denied
Anonymous unauthenticated reads bills
Denied
Anonymous Auth Organizer reads own bill
Allowed
Participant direct table read
Denied
Participant direct table update
Denied
Organizer updates Active item
Denied
Organizer updates Completed item
Denied
Service Role operation without business validation
Must be rejected by server-side authorization layer

RLS tests tidak boleh hanya menggunakan mocked Supabase client.
Gunakan database test environment yang benar-benar menjalankan PostgreSQL RLS dan grants.

16. Migration Execution Requirements
Sebelum menjalankan migration:
Pastikan migration file sesuai versi dokumen.
Pastikan tidak ada perubahan tidak sengaja pada migration lama.
Pastikan target Supabase project benar.
Pastikan environment variables benar tanpa mengekspos secret.
Pastikan migration dapat dijalankan pada environment test.
Jalankan schema validation.
Jalankan RLS/grants tests.
Jalankan regression tests.
Setelah migration:
Verifikasi tabel dan constraints.
Verifikasi indexes.
Verifikasi policies.
Verifikasi grants.
Verifikasi triggers dan functions.
Jalankan integration tests.
Catat hasil migration.
Simpan bukti pengujian.
Migration tidak boleh dinyatakan selesai hanya karena perintah migration berhasil.

17. Rollback and Recovery
Setiap migration harus memiliki strategi penanganan kegagalan.
Prinsip:
Migration yang gagal tidak boleh meninggalkan schema setengah jadi tanpa diketahui.
Perubahan schema yang sudah digunakan data produksi tidak boleh di-rollback secara destruktif.
Perubahan setelah migration diterapkan dilakukan dengan migration baru.
Data bisnis tidak boleh dihapus hanya untuk mempermudah rollback.
Storage cleanup harus memiliki retry.
Migration yang mengubah data harus memiliki rencana verifikasi hasil.
Untuk perubahan yang tidak aman di-rollback:
Gunakan forward migration.
Pertahankan kompatibilitas aplikasi selama proses transisi.
Validasi data sebelum dan sesudah perubahan.

18. Migration Acceptance Criteria
Migration Specification dinyatakan siap implementasi apabila:
Semua tabel memiliki definisi kolom dan tipe data.
Primary key dan foreign key jelas.
Constraints jelas.
Indexes jelas.
RLS policy tersedia untuk setiap tabel.
Grants menerapkan least privilege.
Tidak ada akses langsung Participant ke tabel.
Service Role usage dibatasi.
Cascade deletion telah dirancang dan diuji.
Lifecycle transition memiliki controlled operation.
Upload workflow memiliki pemisahan upload intent dan submission.
File cleanup dapat diobservasi dan di-retry.
Idempotency diterapkan ketika workflow membutuhkannya.
Setiap migration memiliki test matrix.
Migration dapat diuji pada PostgreSQL/Supabase environment nyata.
Tidak ada migration yang mengimplementasikan keputusan produk yang belum diselaraskan.

19. Source Conflict Register
ID
Konflik
Dasar Implementasi
Tindakan
SRC-001
Split Evenly manual override
PRD 5.6 dan 18.1
Perbaiki User Flow 3.3.5
SRC-002
Reject reason
PRD 8.5 dan DEC-015
Perbaiki User Flow bagian 9
SRC-003
Proof formats
PRD 9.2 vs DEC-013
Selaraskan daftar format sebelum upload dirilis

Tidak ada migration yang boleh secara diam-diam menentukan keputusan produk pada SRC-003.

20. Approval Status
Area
Status
Migration Sequence
Drafted
Migration 001
Drafted
Migration 002
Drafted
Migration 003
Drafted
Migration 004
Drafted
Migration 005
Drafted
Migration 006
Drafted
Migration 007
Drafted
Migration 008
Drafted
Migration 009
Drafted
Migration 010
Drafted
RLS Policy Design
Requires technical review
Database Grants
Requires technical review
Function Security
Requires technical review
Migration Tests
Not yet executed
PostgreSQL Integration Tests
Not yet executed
Final Migration Approval
Pending

Tidak ada migration Stage 3 yang dinyatakan telah dibuat atau dijalankan oleh dokumen ini.
END OF DOCUMENT — LUNAS MIGRATION SPECIFICATION v1.0

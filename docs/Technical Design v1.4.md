LUNAS — Technical Design
Versi: 1.4
Tanggal: 28 November 2026
Status: APPROVED
Project: LUNAS
Phase: 5 — Technical Planning
Scope: MVP Technical Architecture & System Design
1. Document Purpose
Dokumen ini menerjemahkan kebutuhan produk dan user flow LUNAS menjadi rancangan teknis yang dapat diimplementasikan dan diuji.
Dokumen ini menjadi acuan untuk:
Arsitektur frontend dan backend.
Authentication dan authorization.
Database dan data integrity.
Bill lifecycle dan participant payment lifecycle.
Perhitungan tagihan.
Shared link.
Payment proof storage.
OCR integration.
API dan server-side operations.
Security, concurrency, dan reliability.
Migration Specification.
Integration dan acceptance testing.
1.1 Source of Truth
Dokumen ini mengacu pada:
Dokumen
Versi
Status
LUNAS — Product & Requirement
1.0
Approved
LUNAS — User Flow & Screen Specification
1.0
Approved
LUNAS — Decision & Change Log
1.0
Approved

Urutan penyelesaian konflik:
Keputusan produk terbaru yang berstatus Approved dalam Decision & Change Log.
Product & Requirement sebagai sumber aturan produk dan business rules.
User Flow & Screen Specification sebagai sumber perilaku layar dan interaksi.
Technical Design sebagai rancangan implementasi teknis.
Technical Design tidak boleh mengubah keputusan produk yang telah disetujui.
1.2 Scope Boundary
Technical Design ini mencakup MVP LUNAS.
Fitur berikut tidak boleh diimplementasikan sebagai fitur aktif:
Payment gateway.
Automatic bank transfer.
Escrow.
Automatic bank reconciliation.
Participant OTP.
Participant account requirement.
Shared Expenses group management.
Archive dan Trash Bin.
Deactivate Link dan Regenerate Link.
Generic Reopen untuk Completed bill.

2. Technical Architecture Overview
2.1 Architecture
LUNAS menggunakan arsitektur web application dengan Next.js sebagai frontend dan backend application layer, Supabase sebagai authentication, PostgreSQL database, serta private object storage untuk bukti pembayaran.
Komponen utama:
Layer
Teknologi / Tanggung Jawab
Frontend
Next.js, React, TypeScript
UI
Existing CSS Modules dan global CSS
Backend
Next.js Route Handlers / Server Actions sesuai kebutuhan
Authentication
Supabase Auth
Database
Supabase PostgreSQL
Database Security
PostgreSQL RLS, grants, constraints, functions
Storage
Supabase Private Storage
OCR
External OCR provider melalui server-side integration
Validation
Shared TypeScript validation + database constraints
Testing
Unit, integration, security, dan end-to-end tests
Deployment
Next.js hosting + Supabase managed services

Frontend tidak menjadi sumber kebenaran untuk:
Ownership.
Authorization.
Bill status.
Participant payment status.
Nominal kewajiban.
Hasil kalkulasi final.
Validitas submission.
File ownership.
Backend dan database menjadi sumber kebenaran untuk seluruh data dan operasi tersebut.
2.2 Architectural Principles
Server-side authorization wajib dilakukan untuk seluruh operasi sensitif.
Database constraints melindungi integritas data.
RLS diterapkan secara incremental pada setiap migration.
Participant tidak mendapatkan akses langsung ke tabel database.
Shared link diperlakukan sebagai bearer credential.
Service Role tidak boleh digunakan di browser.
Operasi perubahan state wajib atomik.
Perhitungan uang menggunakan integer rupiah.
File bukti pembayaran disimpan pada private storage.
Kegagalan storage tidak boleh menghasilkan status pembayaran yang tidak konsisten.
Database dan storage diperlakukan sebagai dua sistem terpisah yang membutuhkan mekanisme konsistensi.
Tidak ada hard cap produk arbitrer untuk jumlah item atau peserta.
2.3 Request Flow
Organizer request
Browser → Next.js Server → Supabase Auth Session → Authorization → Server DAL → PostgreSQL → Response DTO.
Participant request
Browser → Next.js Server → Shared Token Validation → Participant Membership Validation → Bill State Validation → Server DAL / Privileged Operation → PostgreSQL → Restricted DTO.
Participant tidak diberikan Supabase database credentials maupun akses tabel secara langsung.

3. Authentication Design
3.1 Organizer Authentication
Organizer memiliki dua jalur:
Guest/manual Organizer.
Google-authenticated Organizer.
Manual Bill Splitting tidak mewajibkan Google Login.
OCR mewajibkan Google Login.
3.2 Guest/manual Authentication
Guest menggunakan Supabase Anonymous Auth.
Ketentuan:
Anonymous Auth menghasilkan Supabase Auth User ID.
Bill yang dibuat dihubungkan dengan auth.uid().
Anonymous Organizer menggunakan database role authenticated setelah memiliki Anonymous Auth session.
Role anon yang tidak memiliki sesi autentikasi tidak boleh memperoleh akses langsung ke data Organizer.
Guest tetap dapat mengelola bill miliknya selama memiliki akses autentikasi yang valid.
Umur bill tidak boleh menjadi dasar penghapusan ownership atau akses Organizer.
Penting: masa berlaku sesi dan kepemilikan bill merupakan dua hal berbeda. Sesi dapat berakhir, tetapi sistem tidak boleh menghapus bill atau menghilangkan ownership hanya karena sesi berakhir atau bill berumur lama.
3.3 Guest Access Recovery
Sistem harus menyediakan mekanisme pemulihan akses Guest/manual yang aman.
Rancangan:
Guest dapat menghubungkan Anonymous Auth identity ke Google identity melalui Supabase identity linking.
Proses linking mempertahankan Supabase Auth User ID yang sama.
Google identity yang telah terhubung ke akun lain tidak boleh otomatis digabung.
Konflik identity harus menghasilkan error yang dapat ditangani.
Proses OAuth menggunakan PKCE.
Callback menukar authorization code melalui exchangeCodeForSession(code).
Session dan cookie harus dipertahankan selama callback.
Setelah linking, backend memverifikasi bahwa User ID tetap sama.
Identity linking merupakan mekanisme pemulihan akses, bukan alasan untuk mewajibkan Google Login pada Manual Bill Splitting.
3.4 Google Authentication untuk OCR
OCR hanya dapat digunakan setelah Google Login berhasil.
Backend wajib:
Memvalidasi session.
Memastikan user memiliki Google identity yang valid.
Menolak OCR request dari Guest yang belum menghubungkan Google identity.
Tidak mempercayai status login yang hanya dikirim dari frontend.
Hasil OCR diteruskan sebagai data awal ke Manual Bill Splitting Draft.
OCR tidak membuat bill Active dan tidak membuat shared link.
3.5 Participant Authentication
Participant tidak diwajibkan memiliki akun.
Participant menggunakan shared link dan memilih identitas peserta.
Pemilihan identitas:
Bukan autentikasi kuat.
Tidak membuktikan identitas seseorang.
Tidak memberikan hak Organizer.
Tidak boleh digunakan sebagai satu-satunya mekanisme authorization tanpa validasi shared token dan membership.

4. Authorization Design
4.1 Organizer Authorization
Organizer hanya boleh mengakses bill jika:
Session valid.
auth.uid() tersedia.
Bill ditemukan.
bills.owner_id = auth.uid().
Backend tidak boleh menerima owner_id dari request sebagai dasar authorization.
Owner ID harus diperoleh dari session terverifikasi atau ditentukan oleh auth.uid() di database.
4.2 Participant Authorization
Participant request harus melewati:
Validasi shared token.
Pencarian bill berdasarkan hash token.
Validasi bill belum dihapus.
Validasi status bill.
Validasi participant merupakan anggota bill tersebut.
Validasi operasi diizinkan untuk status bill.
Validasi status participant.
Eksekusi operasi yang sesuai.
Pengembalian DTO dengan data minimum yang dibutuhkan.
4.3 Participant Data Access
Shared Bill Entry
Nama bill.
Nama Organizer sesuai data yang tersedia.
Jumlah peserta.
Daftar nama peserta.
Tidak menampilkan nominal kewajiban atau rincian item.
Payment Overview
Identitas peserta terpilih.
Kewajiban peserta terpilih.
Status pembayaran peserta terpilih.
Payment Destination jika tersedia.
Aksi yang diizinkan.
Review Bill
Rincian item.
Total bill.
Daftar peserta.
Kewajiban seluruh peserta.
Status pembayaran seluruh peserta.
Review Bill bersifat read-only.
4.4 Completed Bill Authorization
Completed tetap dapat diakses melalui shared link.
Operasi yang diperbolehkan:
Membaca informasi bill.
Membaca rincian tagihan.
Membaca status peserta.
Operasi yang ditolak:
Submit payment.
Upload proof.
Accept atau Reject.
Mark as Paid.
Mark as Done.
Perubahan item.
Perubahan peserta.
Perubahan alokasi.
Perubahan Payment Destination.
Pengecualian Organizer:
Koreksi Paid menjadi Unpaid.
Penghapusan bill Completed.
Dengan demikian, Completed bersifat read-only untuk aktivitas normal, bukan larangan mutlak terhadap seluruh perubahan.

5. Bill Lifecycle Design
5.1 Canonical States
Bill hanya memiliki:
draft
active
completed
Tidak ada status bill-level Waiting Payment.
5.2 Allowed Transitions
Current
Operation
Next
Draft
Activate / Share
Active
Active
All participants Paid
Completed
Active
Mark as Done
Completed
Completed
Correct Paid to Unpaid
Active

Transisi lain harus ditolak.
5.3 Draft
Draft:
Belum memiliki shared link aktif.
Dapat diedit Organizer.
Dapat dihapus Organizer.
Belum dapat menerima pembayaran Participant.
Data Draft mencakup:
Informasi bill.
Item.
Peserta.
Alokasi.
Additional charges.
Split Evenly mode.
Payment Destination pilihan.
Pengaturan proof requirement.
Status Split Evenly harus dipersistenkan.
5.4 Active
Active:
Memiliki shared token.
Memiliki shared_at.
Payment Destination snapshot sudah dibuat jika dipilih.
Peserta dapat mengakses shared link.
Peserta dapat mengirim konfirmasi sesuai status.
Organizer dapat mengelola pembayaran.
Organizer boleh mengubah nama bill.
Organizer tidak boleh mengubah item, alokasi, peserta, atau Payment Destination.
Organizer tidak boleh menghapus bill Active.
5.5 Completed
Completed terjadi ketika seluruh peserta berstatus Paid.
Completed:
Tetap dapat dilihat melalui History.
Shared link tetap aktif dalam mode read-only.
Tidak dapat menerima submission baru.
Tidak dapat menerima upload bukti baru.
Tidak dapat menjalankan Mark as Done.
Dapat dikoreksi melalui Paid → Unpaid.
Dapat dihapus secara permanen.
5.6 State Transition Enforcement
Validasi transisi tidak boleh hanya mengandalkan CHECK constraint.
Transisi harus dijalankan melalui operasi server-side atau database function yang:
Mengunci atau memvalidasi state terbaru.
Memastikan ownership.
Memastikan state awal sesuai.
Melakukan seluruh perubahan terkait dalam satu transaksi.
Menolak transisi yang tidak valid.
Perubahan status melalui direct table update tidak boleh menjadi jalur umum.

6. Participant Management
6.1 Participant Lifecycle
Berdasarkan Product & Requirement bagian 4.2, pengelolaan peserta merupakan bagian dari pengeditan Draft.
Operation
Draft
Active
Completed
Add participant
Allowed
Denied
Denied
Rename participant
Allowed
Denied
Denied
Delete participant
Allowed
Denied
Denied
Reorder participant
Allowed
Denied
Denied

6.2 Participant Name
Nama peserta:
Wajib terisi.
Tidak boleh hanya whitespace.
Disimpan dalam bentuk trimmed.
Unik secara case-insensitive dalam satu bill.
Nama yang sama pada bill berbeda diperbolehkan.
Contoh:
Andi, andi, dan ANDI dianggap duplikat dalam bill yang sama.
6.3 Participant Deletion
Penghapusan peserta hanya diperbolehkan selama Draft.
Penghapusan bill Draft atau Completed tetap harus dapat menjalankan cascade delete terhadap peserta.
Database implementation tidak boleh menggunakan trigger yang secara tidak sengaja memblokir cascade deletion.

7. Split Evenly Design
7.1 Persistent Mode
Split Evenly direpresentasikan oleh flag:
bills.split_evenly_enabled
Flag tersebut:
Disimpan di database.
Dipulihkan saat Draft dibuka kembali.
Tidak boleh otomatis kembali ke default.
Tidak mengubah alokasi yang sudah tersimpan hanya karena Draft dibuka kembali.
7.2 Activation
Saat Organizer mengaktifkan Split Evenly:
Seluruh peserta dipilih pada seluruh item yang ada.
Alokasi sebelumnya ditimpa.
Setiap item dibagi merata kepada seluruh peserta.
Mode menjadi aktif.
Jika belum ada item:
Mode tetap aktif.
Item baru otomatis menggunakan seluruh peserta.
7.3 New Participant
Jika peserta baru ditambahkan saat mode aktif:
Peserta baru ditambahkan ke seluruh item yang sudah ada.
Peserta lain tetap dipertahankan.
Alokasi setiap item dihitung ulang agar terbagi merata.
Item berikutnya otomatis memilih seluruh peserta yang tersedia.
Mode tetap aktif.
7.4 Manual Override
Mengikuti Product & Requirement bagian 5.6 dan 18.1:
Organizer dapat mengubah alokasi secara manual.
Perubahan manual tidak menonaktifkan Split Evenly.
Alokasi manual disimpan.
Item lain yang tidak diubah tetap dipertahankan.
Item baru tetap mengikuti mode aktif.
Peserta baru berikutnya tetap mengikuti aturan Split Evenly.
Perilaku ini mengesampingkan kalimat yang bertentangan di User Flow bagian 3.3.5. Konflik sumber harus diperbaiki pada User Flow sebelum implementasi.
7.5 Rounding
Pembagian rata item menggunakan integer rupiah.
Sisa rupiah diberikan berdasarkan urutan peserta.
Largest Remainder tidak digunakan untuk pembagian rata item.

8. Calculation Engine
8.1 Monetary Representation
Seluruh uang menggunakan integer rupiah.
Contoh:
Rp10.000 disimpan sebagai 10000.
Bukan 10000.0.
Bukan floating-point sebagai sumber kebenaran.
8.2 Item Calculation
item_subtotal = unit_price × quantity
bill_subtotal = Σ(item_subtotal)
Backend memvalidasi:
Harga tidak negatif.
Kuantitas valid.
Hasil perkalian berada dalam rentang integer yang aman.
Total item tidak overflow.
8.3 Additional Charges
Komponen:
Tax.
Service Charge.
Discount.
Jenis:
Percentage.
Fixed amount.
Calculation order:
Subtotal → Tax → Service Charge → Discount → Grand Total.
Persentase:
component_amount = Math.round(subtotal × percentage / 100)
Grand Total:
grand_total = subtotal + tax_amount + service_charge_amount - discount_amount
Setiap nominal dihitung di backend.
8.4 Participant Item Allocation
Untuk item yang dibagi rata:
Hitung pembagian integer.
Berikan sisa rupiah berdasarkan participant order.
Pastikan total alokasi sama dengan item subtotal.
Jika alokasi manual:
Total alokasi harus sama dengan subtotal item.
Backend menolak alokasi yang tidak seimbang.
8.5 Additional Charge Allocation
Tax, Service Charge, dan Discount dialokasikan proporsional berdasarkan subtotal item setiap peserta.
Untuk setiap peserta:
exact_share = component_amount × participant_weight / total_weight
base_share = floor(exact_share)
fractional_remainder = exact_share - base_share
Sisa rupiah diberikan berdasarkan:
Fractional remainder terbesar.
Participant order sebagai tie-breaker.
Setiap komponen direkonsiliasi secara terpisah.
8.6 Final Reconciliation
Wajib terpenuhi:
Σ(participant_total) = grand_total
Backend harus menolak:
Selisih alokasi item.
Selisih alokasi Tax.
Selisih alokasi Service Charge.
Selisih alokasi Discount.
Total kewajiban peserta yang berbeda dari Grand Total.
Hasil kalkulasi yang gagal rekonsiliasi tidak boleh disimpan sebagai hasil final atau dibagikan.
8.7 Calculation Versioning
Setiap kalkulasi final harus dapat direproduksi menggunakan:
Input nominal.
Participant order.
Allocation data.
Additional charge configuration.
Calculation algorithm version.
Versi algoritma disimpan bersama hasil kalkulasi agar perubahan algoritma di masa depan tidak mengubah bill lama secara diam-diam.

9. Participant Payment Design
9.1 Canonical States
Participant payment status:
unpaid
waiting_confirmation
paid
Submission status:
pending
accepted
rejected
Submission status tidak menjadi participant payment status.
9.2 Submit Payment
Unpaid → Waiting Confirmation.
Ketentuan:
Bill harus Active.
Participant harus anggota bill.
Participant harus Unpaid.
Jika proof diwajibkan, file harus valid dan tersedia.
Submission harus dibuat secara atomik.
Retry tidak boleh membuat submission ganda.
9.3 Accept
Waiting Confirmation → Paid.
Dalam satu transaksi:
Validasi bill Active.
Validasi participant Waiting Confirmation.
Validasi pending submission.
Ubah submission menjadi accepted.
Isi reviewed_by.
Isi reviewed_at.
Ubah participant menjadi Paid.
Pertahankan proof.
Periksa apakah seluruh peserta sudah Paid.
Jika ya, ubah bill menjadi Completed.
9.4 Reject
Waiting Confirmation → Unpaid.
Dalam satu operasi:
Validasi bill Active.
Validasi participant Waiting Confirmation.
Validasi pending submission.
Ubah submission menjadi rejected.
Isi metadata review.
Hapus proof yang ditolak melalui mekanisme cleanup yang dapat diobservasi.
Ubah participant menjadi Unpaid.
Izinkan submission baru.
Tidak boleh ada:
Rejection reason.
Rejection reason column.
Rejection reason API input.
Rejection reason DTO.
Rejection reason event payload.
9.5 Mark as Paid
Dapat dilakukan dari:
Unpaid.
Waiting Confirmation.
Jika Unpaid:
Participant menjadi Paid.
Jika Waiting Confirmation:
Pending submission dianggap accepted.
reviewed_by dan reviewed_at diisi.
Proof dipertahankan.
Participant menjadi Paid.
Setelah perubahan, sistem memeriksa apakah seluruh peserta Paid.
9.6 Mark as Done
Tersedia kapan saja selama bill Active.
Dalam satu transaksi:
Validasi ownership.
Validasi bill masih Active.
Ambil seluruh participant.
Ubah seluruh participant Unpaid menjadi Paid.
Ubah seluruh participant Waiting Confirmation menjadi Paid.
Submission pending yang terkait Waiting Confirmation menjadi accepted.
Isi reviewed_by dan reviewed_at.
Pertahankan proof.
Pastikan seluruh participant Paid.
Ubah bill menjadi Completed.
Mark as Done harus atomic. Tidak boleh terjadi kondisi sebagian peserta Paid sementara bill sudah Completed.
9.7 Payment Correction
Koreksi hanya tersedia untuk participant Paid pada bill Active atau Completed.
Dalam satu operasi:
Validasi ownership.
Validasi participant Paid.
Ubah participant menjadi Unpaid.
Hapus proof lama melalui cleanup workflow.
Pertahankan status participant lain.
Jika bill Completed, ubah bill menjadi Active.
Jika bill sudah Active, pertahankan Active.
Shared token tidak berubah.
Bill kembali tampil di Activity jika sebelumnya Completed.
Koreksi tidak membuat submission baru.

10. Shared Link Design
10.1 Token Generation
Shared token:
Dibuat saat aktivasi bill.
Menggunakan cryptographically secure random generator.
Memiliki entropy minimal 256 bit.
Bukan ID database.
Tidak boleh berurutan.
Tidak boleh dicatat dalam application log.
Raw token hanya diberikan kepada Organizer saat Share Success.
Database menyimpan SHA-256 hash token.
10.2 Token Validation
Setiap request Participant:
Mengambil token dari URL.
Menghitung hash.
Mencari bill berdasarkan hash.
Memvalidasi status dan membership.
Raw token tidak boleh dikirim ke database untuk disimpan sebagai nilai permanen.
10.3 Token Stability
Token tidak berubah otomatis ketika:
Bill Active.
Bill Completed.
Bill Completed dikoreksi menjadi Active.
Tidak ada fitur Regenerate Link atau Deactivate Link pada MVP.
10.4 Token Exposure
Token tidak boleh:
Dicatat dalam log.
Dimasukkan ke analytics event.
Dimasukkan ke error monitoring payload.
Dibagikan ke pihak lain selain kebutuhan akses Participant.
Rate limiting diterapkan pada endpoint shared link dan operasi Participant.

11. Payment Proof Storage
11.1 Storage Policy
Proof disimpan dalam private Supabase Storage bucket.
Ketentuan:
Bucket tidak public.
File tidak dapat diakses melalui public URL.
Organizer hanya dapat melihat proof untuk bill miliknya.
Participant tidak dapat membaca proof setelah submission.
Akses file menggunakan server-side authorization dan signed URL berumur pendek.
11.2 File Validation
Validasi dilakukan di server:
Ukuran maksimal 3 MB.
Maksimal satu file per submission.
MIME type.
File signature / magic bytes.
Extension.
Ownership dan bill state.
Format final mengikuti keputusan produk setelah konflik PRD dan DEC-013 diselaraskan. Migration tidak boleh mengunci format file ke enum database.
11.3 Upload Workflow
Participant meminta upload intent.
Backend memvalidasi shared token, participant, dan bill Active.
Backend membuat upload intent.
Backend memberikan upload authorization terbatas.
File diunggah ke private storage.
Backend memverifikasi file yang diunggah.
Participant mengirim submission.
Backend memvalidasi ulang bill state.
Backend mengikat proof ke submission dan mengubah status Participant menjadi Waiting Confirmation secara atomik.
Upload yang gagal tidak boleh mengubah participant menjadi Waiting Confirmation.
11.4 Proof Retention
Event
Proof
Upload gagal sebelum submit
Temporary, cleanup
Reject
Dihapus
Accept
Dipertahankan
Mark as Paid dari Waiting Confirmation
Dipertahankan
Mark as Done
Dipertahankan
Correction Paid → Unpaid
Dihapus
Bill deletion
Seluruh proof dihapus

11.5 Cleanup
Temporary dan orphan files:
Retensi 7 hari.
Masuk cleanup queue.
Kegagalan deletion dicatat.
Retry tersedia.
Status cleanup dapat diobservasi.
File proof yang masih memiliki referensi aktif tidak boleh menjadi target cleanup berdasarkan umur file.

12. Payment Destination
12.1 Saved Destination
Organizer dapat memiliki beberapa saved destinations.
Saved destination dikelola melalui pengaturan pembayaran pada profil.
12.2 Bill Snapshot
Saat aktivasi:
Data destination disalin ke snapshot bill.
Snapshot menjadi sumber data Participant.
Perubahan saved destination tidak mengubah snapshot.
Penghapusan saved destination tidak menghapus snapshot.
12.3 Bill Constraint
Satu bill hanya memiliki maksimal satu Payment Destination snapshot.
Draft dapat mengubah pilihan destination.
Active dan Completed tidak dapat mengubah snapshot.

13. Database Design Overview
Database menggunakan PostgreSQL dengan UUID primary key.
Tabel dirancang secara incremental. Tidak seluruh tabel dibuat pada Stage 3.
13.1 Core Tables
Table
Purpose
bills
Bill ownership, lifecycle, shared token, draft configuration
participants
Participant dalam bill
bill_items
Item tagihan
item_allocations
Alokasi item kepada participant
bill_charges
Tax, Service Charge, Discount
participant_charge_allocations
Alokasi biaya tambahan
participant_payment_summaries
Status dan nominal pembayaran peserta
payment_submissions
Submission konfirmasi pembayaran
payment_proofs
Metadata file proof
payment_destinations
Saved Organizer destinations
bill_payment_destination_snapshots
Snapshot destination per bill
payment_upload_intents
Temporary upload authorization
file_cleanup_jobs
Cleanup dan retry storage
bill_activity_events
Aktivitas Organizer
idempotency_records
Perlindungan request duplikat

13.2 Database Constraints
Database wajib melindungi:
Ownership.
Status enum.
Foreign key.
Unique participant name per bill.
Unique shared token hash.
Nonnegative money values.
Valid quantity.
Valid sort order.
Referential integrity.
Submission uniqueness untuk workflow yang aktif.
Konsistensi relasi proof.
Valid bill state transition melalui controlled operations.
13.3 Incremental RLS
Setiap migration yang membuat tabel wajib:
Mengaktifkan RLS.
Membuat policy yang diperlukan.
Menerapkan database grants.
Menggunakan least privilege.
Menyediakan pengujian akses yang diizinkan.
Menyediakan pengujian akses yang ditolak.
Tidak boleh membuat tabel baru lalu menunda RLS ke migration berikutnya.
13.4 Participant Database Access
Participant tidak memperoleh akses langsung ke tabel.
Participant mengakses sistem melalui Next.js API dan server DAL.
Service Role:
Hanya digunakan server-side.
Tidak pernah dikirim ke browser.
Tidak boleh menjadi pengganti authorization.
Setiap operasi tetap memvalidasi token, membership, bill state, dan participant state.
Penggunaan Service Role harus dibatasi pada operasi yang memang memerlukan privilege tersebut.

14. API and Server Operation Design
Nama route final dapat mengikuti struktur repository, tetapi operasi harus memenuhi kontrak berikut.
14.1 Organizer Operations
Operation
Authorization
State
Create Draft
Owner session
New
Update Draft
Bill owner
Draft
Add Participant
Bill owner
Draft
Update Participant
Bill owner
Draft
Delete Participant
Bill owner
Draft
Reorder Participant
Bill owner
Draft
Activate Bill
Bill owner
Draft
Rename Bill
Bill owner
Active
Accept Submission
Bill owner
Active
Reject Submission
Bill owner
Active
Mark as Paid
Bill owner
Active
Mark as Done
Bill owner
Active
Correct Payment
Bill owner
Active / Completed
Delete Bill
Bill owner
Draft / Completed

14.2 Participant Operations
Operation
Authorization
State
Open Shared Bill
Shared token
Active / Completed
Select Participant
Token + membership
Active / Completed
Read Payment Overview
Token + membership
Active / Completed
Read Review Bill
Shared token
Active / Completed
Create Upload Intent
Token + membership
Active + Unpaid
Finalize Upload
Token + membership
Active + Unpaid
Submit Payment
Token + membership
Active + Unpaid

14.3 API Validation
Setiap mutation wajib:
Validate request schema.
Validate session atau shared token.
Validate ownership atau membership.
Validate latest bill state.
Validate participant state.
Validate resource relationship.
Execute atomic operation.
Return sanitized DTO.
Return structured error.
Frontend validation hanya untuk UX dan tidak menggantikan validasi backend.

15. Atomicity, Concurrency, and Idempotency
15.1 Atomic Operations
Operasi berikut wajib atomic:
Activate Bill.
Submit Payment.
Accept.
Reject.
Mark as Paid.
Mark as Done.
Payment Correction.
Permanent Bill Deletion.
Finalize Upload.
15.2 Concurrent Accept and Reject
Jika Accept dan Reject dijalankan bersamaan:
Hanya satu operasi yang boleh berhasil.
Operasi pertama yang berhasil memvalidasi state dan mengubahnya menjadi final.
Operasi berikutnya harus ditolak karena submission tidak lagi pending atau participant tidak lagi Waiting Confirmation.
15.3 Idempotency
Idempotency key diperlukan pada operasi yang rentan retry, terutama:
Submit Payment.
Finalize Upload.
Operasi pembayaran yang berpotensi dikirim ulang.
Permanent deletion request bila retry dapat menghasilkan side effect berulang.
Idempotency record harus memiliki scope dan masa retensi yang ditentukan sesuai workflow.
15.4 Transaction Boundary
Perubahan database yang saling bergantung harus berada dalam satu transaksi.
Operasi storage tidak dapat dianggap atomic bersama transaksi PostgreSQL. Gunakan upload intent, file state, cleanup queue, dan retry untuk mengelola kegagalan lintas sistem.

16. OCR Design
16.1 Workflow
Google Login → Select Receipt → Preview → OCR Processing → Review & Edit → Manual Bill Splitting Draft.
16.2 OCR Rules
OCR:
Tidak membuat bill Active.
Tidak membuat shared link.
Tidak boleh mengarang data.
Tidak boleh menjadikan hasil ekstraksi sebagai data final tanpa review.
Menghasilkan struktur data awal yang dapat dikoreksi.
Mengizinkan item ditambah atau dihapus.
Mengarahkan hasil ke Manual Bill Splitting.
16.3 Failure Handling
Jika OCR gagal:
Tampilkan error.
Jangan membuat bill Active.
Jangan membuat shared link.
Jangan menyimpan hasil yang gagal sebagai data final.
Manual Bill Splitting tetap dapat digunakan.
16.4 OCR Provider Boundary
OCR provider hanya dipanggil melalui backend.
API key dan credential provider tidak boleh berada di frontend.

17. Activity, History, and Events
17.1 Activity
Activity menampilkan bill Active yang memiliki minimal satu participant:
Unpaid.
Waiting Confirmation.
Participant Paid tidak ditampilkan pada daftar Activity, tetapi tetap tersedia pada Detail Tagihan.
17.2 History
History menampilkan:
Draft.
Active.
Completed.
Filter:
All.
Draft.
Active.
Completed.
Sorting:
Newest first.
Oldest first.
Count adalah total bill, bukan jumlah bill per status.
17.3 Activity Events
Event digunakan untuk observability dan audit operasional, bukan sebagai sumber kebenaran status.
Event dapat mencatat:
Bill activated.
Payment submitted.
Payment accepted.
Payment rejected.
Participant marked paid.
Bill marked done.
Payment corrected.
Bill deleted.
File cleanup failed / succeeded.
Event tidak boleh menyimpan:
Raw shared token.
Credential.
Rejection reason.
Isi file proof.
Data sensitif yang tidak dibutuhkan.

18. Permanent Deletion
18.1 Eligible States
Bill hanya dapat dihapus ketika:
Draft.
Completed.
Bill Active tidak dapat dihapus.
18.2 Database Deletion
Bill deletion menggunakan relational cascade untuk data database yang memang menjadi bagian bill.
Foreign key ON DELETE CASCADE digunakan secara selektif.
18.3 Storage Deletion
PostgreSQL cascade tidak menghapus object Storage.
Sebelum atau selama penghapusan:
Identifikasi seluruh file terkait.
Catat cleanup job.
Hapus file dari Storage.
Catat hasil penghapusan.
Retry jika gagal.
Pastikan shared token tidak lagi dapat mengakses bill yang telah dihapus.
Kegagalan penghapusan file tidak boleh mengembalikan bill menjadi dapat diakses.
18.4 Deletion Consistency
Database deletion dan storage deletion merupakan dua operasi berbeda.
Desain harus memastikan:
Bill tidak lagi dapat diakses setelah deletion berhasil.
File yang gagal dihapus tetap terlacak.
Cleanup job dapat diulang.
Tidak ada file orphan yang tidak memiliki mekanisme penanganan.

19. Security Requirements
19.1 Secrets
Supabase Service Role key hanya server-side.
OCR credentials hanya server-side.
Environment secrets tidak boleh dikirim ke client bundle.
Raw shared token tidak boleh masuk log.
19.2 RLS and Grants
RLS aktif pada setiap tabel.
Grants menerapkan least privilege.
anon tidak memperoleh akses langsung yang tidak diperlukan.
authenticated hanya mengakses data Organizer miliknya.
Participant tidak memiliki akses langsung ke tabel.
Service Role bypass RLS, sehingga setiap operasi privileged harus memiliki validasi authorization eksplisit.
19.3 Database Functions
Jika menggunakan SECURITY DEFINER:
Gunakan hanya jika diperlukan.
Tetapkan search_path secara aman.
Batasi EXECUTE.
Revoke akses PUBLIC yang tidak diperlukan.
Validasi ownership dan state di dalam function.
Jangan menerima owner identity yang tidak diverifikasi.
19.4 Rate Limiting
Terapkan rate limiting pada:
Shared link lookup.
Participant identity selection.
Payment submission.
Upload intent creation.
OCR processing.
Authentication dan identity linking yang relevan.
19.5 Input Validation
Semua input wajib divalidasi server-side:
UUID.
String.
Money integer.
Quantity.
Participant IDs.
Item IDs.
Shared token.
File metadata.
Bill state.
Participant state.
19.6 Capacity
Tidak ada hard cap produk arbitrer untuk item atau peserta.
Sistem menggunakan:
Request payload limits.
Pagination.
Query optimization.
Resource limits.
Timeout.
Rate limiting.
Performance testing.
Batas teknis tidak boleh secara diam-diam menjadi batas produk.

20. Testing Strategy
20.1 Unit Tests
Calculation engine.
Item allocation.
Participant-order rounding.
Largest Remainder.
Final reconciliation.
State transition validation.
DTO mapping.
Input validation.
20.2 Database Integration Tests
Menggunakan PostgreSQL/Supabase test environment yang nyata untuk menguji:
Constraints.
Foreign keys.
RLS.
Grants.
Triggers.
Database functions.
Transaction rollback.
Cascade deletion.
Ownership.
Cross-owner denial.
Mock tidak cukup untuk menyatakan RLS atau database constraints telah lulus.
20.3 Authorization Tests
Organizer A:
Dapat mengakses bill miliknya.
Tidak dapat mengakses bill Organizer B.
Tidak dapat mengubah owner_id.
Organizer Guest:
Menggunakan Anonymous Auth session.
Dapat mengelola bill miliknya.
Tidak dapat mengakses bill milik Guest lain.
Participant:
Dapat membaca data melalui shared token.
Tidak dapat mengakses tabel secara langsung.
Tidak dapat mengubah bill.
Tidak dapat membaca proof.
Tidak dapat submit ketika Completed.
20.4 Lifecycle Tests
Uji seluruh transisi:
Draft → Active.
Active → Completed.
Completed → Active melalui koreksi.
Unpaid → Waiting Confirmation.
Waiting Confirmation → Paid.
Waiting Confirmation → Unpaid melalui Reject.
Unpaid → Paid melalui Mark as Paid.
Waiting Confirmation → Paid melalui Mark as Paid.
Seluruh peserta → Paid melalui Mark as Done.
20.5 Storage Tests
Upload valid.
Upload invalid.
Upload melebihi 3 MB.
Upload ketika bill Completed.
Upload ketika bill dihapus.
Reject deletion.
Correction deletion.
Proof retention setelah Accept.
Proof retention setelah Mark as Paid.
Proof retention setelah Mark as Done.
Cleanup retry.
Active proof exclusion.
20.6 End-to-End Tests
Organizer:
Guest create Draft.
Edit Draft.
Split Evenly.
Share bill.
Monitor Activity.
Accept/Reject.
Mark as Paid.
Mark as Done.
Correct payment.
Delete eligible bill.
Participant:
Open shared link.
Select identity.
View Payment Overview.
View Review Bill.
Submit payment.
Upload proof.
Switch participant.
Access Completed read-only.
OCR:
Google Login.
Receipt upload.
OCR result.
Review and edit.
Continue to Manual Bill Splitting.

21. Development and Migration Scope
Development mengikuti incremental implementation.
Stage
Scope
Stage 1
Project and Backend Foundation
Stage 2
Supabase Integration
Stage 3
Access Control
Stage 4
Bill Items and Allocation
Stage 5
Calculation and Payment Destination
Stage 6
Payment Proof Upload and Storage
Stage 7
Payment Lifecycle and Organizer Operations
Stage 8
OCR Integration
Stage 9
Final Integration, Security, and E2E Validation

Setiap stage harus memiliki:
Scope.
Database migration.
RLS dan grants.
API/server operations.
Unit tests.
Integration tests.
Acceptance criteria.
Regression tests.
Stage tidak boleh dinyatakan PASS hanya karena migration berhasil dijalankan. PASS membutuhkan bukti pengujian sesuai acceptance criteria.

22. Source Conflicts and Technical Decisions
22.1 Split Evenly Manual Override
Conflict:
PRD 5.6 dan 18.1: manual override tidak menonaktifkan mode.
User Flow 3.3.5: manual override menonaktifkan mode.
Technical basis: PRD menjadi acuan perilaku. Mode tetap aktif setelah manual override.
User Flow perlu diperbaiki sebelum implementasi.
22.2 Reject Reason
Conflict:
PRD 8.5 dan DEC-015: tidak ada alasan penolakan.
User Flow 9: tertulis alasan wajib tersedia.
Technical basis: tidak ada rejection reason di UI, API, database, event, atau DTO.
User Flow perlu diperbaiki.
22.3 Proof File Format
Conflict:
PRD 9.2: JPG, JPEG, PNG, PDF.
DEC-013: JPG, PNG, WEBP, PDF.
Status: Product clarification required.
Technical implementation tidak boleh mengasumsikan salah satu daftar sebagai keputusan final sampai sumber diselaraskan.
22.4 Guest Recovery
PRD mewajibkan hak kepemilikan Guest tidak kedaluwarsa berdasarkan umur bill dan meminta mekanisme pemulihan yang aman.
Technical Design menggunakan Anonymous Auth dengan optional identity linking sebagai rancangan pemulihan.
Rancangan ini tidak mewajibkan Google Login untuk Manual Bill Splitting.
22.5 Participant Management
Penambahan, pengubahan nama, penghapusan, dan pengurutan peserta merupakan bagian pengelolaan Draft.
Semua operasi tersebut ditolak ketika bill Active atau Completed.

23. Technical Acceptance Criteria
Technical Design dianggap siap implementasi apabila:
Architecture dan request flow jelas.
Organizer authentication dan Guest recovery jelas.
Ownership validation menggunakan authenticated user identity.
Participant authorization menggunakan shared token dan membership.
Bill lifecycle dan payment lifecycle memiliki transisi eksplisit.
Split Evenly konsisten dengan PRD.
Calculation engine memiliki aturan deterministik.
Atomic operations terdefinisi.
Payment proof lifecycle terdefinisi.
Storage cleanup dan retry terdefinisi.
Database schema dan migration plan tersedia.
RLS dan grants diterapkan incremental.
Service Role usage dibatasi.
API contract dan DTO terdefinisi.
Security test matrix tersedia.
Integration dan E2E test strategy tersedia.
Konflik sumber produk telah diselaraskan sebelum fitur terkait diimplementasikan.

24. Approval Status
Area
Status
Product Requirements
Approved
User Flow
Approved
Decision & Change Log
Approved
Architecture Design
Drafted
Authentication Design
Drafted
Authorization Design
Drafted
Database Design
Drafted
Migration Specification
Requires review
API Contract
Requires review
Security Design
Requires review
Test Strategy
Drafted
Technical Review
Pending

END OF DOCUMENT — LUNAS TECHNICAL DESIGN v1.4
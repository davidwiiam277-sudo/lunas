// Match the existing split trigger and group event templates before pagination.
export const notificationFilter = [
  'message.like."Pengeluaran baru · *"',
  'message.like."* meminta bergabung"',
  'message.like."* mengirim konfirmasi pembayaran"',
  'message.like."* mengirim konfirmasi pembayaran ke *"',
].join(",");

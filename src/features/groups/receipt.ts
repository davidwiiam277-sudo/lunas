type Charge = { mode: string; value: number };
export type Scan = {
  date?: string;
  merchant?: string;
  notes?: string;
  aiNotes?: string;
  total: number | null;
  taxTreatment: "included" | "excluded";
  tax: Charge;
  serviceCharge: Charge;
  discount: Charge;
  items: { name: string; unitPrice: number; quantity: number }[];
};
export function computeReceipt(d: Scan, subtotal: number) {
  const fee = (charge: Charge) =>
    charge.mode === "percentage"
      ? Math.round((subtotal * charge.value) / 100)
      : Math.round(charge.value);
  if (d.taxTreatment !== "included" && d.taxTreatment !== "excluded")
    throw Error("Cek kembali pajak pada struk.");
  const tax = d.taxTreatment === "included" ? 0 : fee(d.tax),
    service = fee(d.serviceCharge),
    discount = fee(d.discount);
  return {
    tax,
    service,
    discount,
    expected: subtotal + tax + service - discount,
  };
}

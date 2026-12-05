
import type { Participant } from "@/app/bill/components/ParticipantsScreen";
import type {
  BillItem,
  BillCharges,
} from "@/app/bill/components/ItemsAllocationScreen";

export interface ParticipantBillBreakdown {
  participant: Participant;
  items: {
    id: string;
    name: string;
    amount: number;
  }[];
  itemTotal: number;
  tax: number;
  service: number;
  discount: number;
  total: number;
}

export interface BillCalculation {
  subtotal: number;
  grandTotal: number;
  participantDetails: ParticipantBillBreakdown[];
  participantGrandTotal: number;
  isParticipantTotalMatching: boolean;
}

function distributeProportionally(
  amount: number,
  weights: number[]
): number[] {
  const totalWeight = weights.reduce(
    (total, weight) => total + weight,
    0
  );

  if (amount === 0 || totalWeight === 0) {
    return weights.map(() => 0);
  }

  const exactAmounts = weights.map(
    (weight) => (amount * weight) / totalWeight
  );

  const roundedAmounts = exactAmounts.map(Math.floor);

  const remainder =
    amount -
    roundedAmounts.reduce((total, value) => total + value, 0);

  const remainderOrder = exactAmounts
    .map((value, index) => ({
      index,
      fraction: value - Math.floor(value),
    }))
    .sort((a, b) => b.fraction - a.fraction);

  for (let index = 0; index < remainder; index += 1) {
    const target = remainderOrder[index % remainderOrder.length];

    if (target) {
      roundedAmounts[target.index] += 1;
    }
  }

  return roundedAmounts;
}

export function calculateBillBreakdown(
  participants: Participant[],
  items: BillItem[],
  charges: BillCharges
): BillCalculation {
  const taxTreatment = charges.taxTreatment ?? "excluded";

  const subtotal = items.reduce(
    (total, item) =>
      total + item.unitPrice * item.quantity,
    0
  );

  const participantSubtotals = participants.map((participant) =>
    items.reduce((total, item) => {
      const allocation = item.allocations.find(
        (entry) => entry.participantId === participant.id
      );

      return total + (allocation?.amount ?? 0);
    }, 0)
  );

  const taxAllocations = distributeProportionally(
    charges.tax.amount,
    participantSubtotals
  );

  const serviceAllocations = distributeProportionally(
    charges.serviceCharge.amount,
    participantSubtotals
  );

  const discountAllocations = distributeProportionally(
    charges.discount.amount,
    participantSubtotals
  );

  const participantDetails = participants.map(
    (participant, index): ParticipantBillBreakdown => {
      const participantItems = items
        .map((item) => {
          const allocation = item.allocations.find(
            (entry) => entry.participantId === participant.id
          );

          if (!allocation) return null;

          return {
            id: item.id,
            name: item.name,
            amount: allocation.amount,
          };
        })
        .filter(
          (
            item
          ): item is {
            id: string;
            name: string;
            amount: number;
          } => item !== null
        );

      const itemTotal = participantSubtotals[index] ?? 0;
      const tax = taxAllocations[index] ?? 0;
      const service = serviceAllocations[index] ?? 0;
      const discount = discountAllocations[index] ?? 0;

      return {
        participant,
        items: participantItems,
        itemTotal,
        tax,
        service,
        discount,
        total:
          itemTotal +
          (taxTreatment === "included" ? 0 : tax) +
          service -
          discount,
      };
    }
  );

  const grandTotal =
    subtotal +
    (taxTreatment === "included" ? 0 : charges.tax.amount) +
    charges.serviceCharge.amount -
    charges.discount.amount;

  const participantGrandTotal = participantDetails.reduce(
    (total, detail) => total + detail.total,
    0
  );

  return {
    subtotal,
    grandTotal,
    participantDetails,
    participantGrandTotal,
    isParticipantTotalMatching:
      participantGrandTotal === grandTotal,
  };
}
import { GroupMember, OptimizedTransfer } from '../types/models';

export interface RawGroupTransaction {
  id: string;
  payer_id: string;
  payee_id: string;
  amount: number | string;
  description?: string;
  status?: string;
}

export interface GroupOptimizationResult {
  membersWithBalances: GroupMember[];
  optimizedTransfers: OptimizedTransfer[];
  originalTransferCount: number;
  transfersSaved: number;
  isAllSettled: boolean;
}

/**
 * Runs a greedy debt-simplification algorithm strictly scoped to the provided
 * group members and the confirmed/completed transactions between them.
 *
 * Uses integer cents internally to avoid floating-point rounding drift.
 */
export function optimizeGroupDebts(
  members: Omit<GroupMember, 'netBalance'>[],
  groupTransactions: RawGroupTransaction[]
): GroupOptimizationResult {
  const memberIds = new Set(members.map((m) => m.id));
  const netCentsByUser: Record<string, number> = {};
  const pairwiseCents: Record<string, number> = {};

  members.forEach((m) => {
    netCentsByUser[m.id] = 0;
  });

  groupTransactions.forEach((tx) => {
    if (!memberIds.has(tx.payer_id) || !memberIds.has(tx.payee_id)) return;
    if (tx.payer_id === tx.payee_id) return;

    const status = (tx.status || 'confirmed').toLowerCase();
    if (status === 'pending' || status === 'declined') return;

    const cents = Math.round((Number(tx.amount) || 0) * 100);
    if (cents <= 0) return;

    const isSettlement =
      status === 'completed' ||
      status === 'settled' ||
      (tx.description || '').includes('Settled Up');

    // Pairwise key sorted lexicographically so (A, B) and (B, A) share one entry
    const [firstId, secondId] =
      tx.payer_id < tx.payee_id ? [tx.payer_id, tx.payee_id] : [tx.payee_id, tx.payer_id];
    const pairKey = `${firstId}|${secondId}`;

    if (isSettlement) {
      // payer_id sent cash to payee_id to reduce debt
      netCentsByUser[tx.payer_id] += cents;
      netCentsByUser[tx.payee_id] -= cents;

      const delta = tx.payer_id === firstId ? cents : -cents;
      pairwiseCents[pairKey] = (pairwiseCents[pairKey] || 0) + delta;
    } else {
      // Confirmed expense: payer_id owes payee_id
      netCentsByUser[tx.payer_id] -= cents;
      netCentsByUser[tx.payee_id] += cents;

      const delta = tx.payer_id === firstId ? -cents : cents;
      pairwiseCents[pairKey] = (pairwiseCents[pairKey] || 0) + delta;
    }
  });

  const membersWithBalances: GroupMember[] = members.map((m) => ({
    ...m,
    netBalance: Math.round(netCentsByUser[m.id] || 0) / 100,
  }));

  const memberMap: Record<string, GroupMember> = {};
  membersWithBalances.forEach((m) => {
    memberMap[m.id] = m;
  });

  // Count how many 1-on-1 pairwise transfers would be required without optimization
  const originalTransferCount = Object.values(pairwiseCents).filter(
    (cents) => Math.abs(cents) >= 1
  ).length;

  // Separate into debtors (negative net balance) and creditors (positive net balance)
  const debtors: { id: string; cents: number }[] = [];
  const creditors: { id: string; cents: number }[] = [];

  Object.entries(netCentsByUser).forEach(([uid, cents]) => {
    if (cents <= -1) {
      debtors.push({ id: uid, cents: Math.abs(cents) });
    } else if (cents >= 1) {
      creditors.push({ id: uid, cents });
    }
  });

  // Greedy step: repeatedly match the largest debtor with the largest creditor
  const optimizedTransfers: OptimizedTransfer[] = [];

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) => b.cents - a.cents);
    creditors.sort((a, b) => b.cents - a.cents);

    const biggestDebtor = debtors[0];
    const biggestCreditor = creditors[0];
    const transferCents = Math.min(biggestDebtor.cents, biggestCreditor.cents);

    if (transferCents >= 1) {
      optimizedTransfers.push({
        id: `${biggestDebtor.id}->${biggestCreditor.id}-${optimizedTransfers.length}`,
        fromUser: memberMap[biggestDebtor.id],
        toUser: memberMap[biggestCreditor.id],
        amount: transferCents / 100,
      });
    }

    biggestDebtor.cents -= transferCents;
    biggestCreditor.cents -= transferCents;

    if (biggestDebtor.cents < 1) {
      debtors.shift();
    }
    if (biggestCreditor.cents < 1) {
      creditors.shift();
    }
  }

  const transfersSaved = Math.max(0, originalTransferCount - optimizedTransfers.length);

  return {
    membersWithBalances,
    optimizedTransfers,
    originalTransferCount,
    transfersSaved,
    isAllSettled: optimizedTransfers.length === 0,
  };
}
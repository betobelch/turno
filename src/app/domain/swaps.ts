import type { SessionUser, SwapRequest, SwapStatus } from './models';

export type SwapAction = 'accept' | 'decline' | 'cancel' | 'approve' | 'reject';

export const SWAP_RESULT: Record<SwapAction, SwapStatus> = {
  accept: 'accepted',
  decline: 'declined',
  cancel: 'cancelled',
  approve: 'approved',
  reject: 'rejected',
};

/** Situações em que cada ação cabe. */
export const SWAP_FROM: Record<SwapAction, readonly SwapStatus[]> = {
  accept: ['pending'],
  decline: ['pending'],
  cancel: ['pending', 'accepted'],
  approve: ['accepted'],
  reject: ['accepted'],
};

export function isOpen(swap: SwapRequest): boolean {
  return swap.status === 'pending' || swap.status === 'accepted';
}

/** O que esta pessoa pode fazer com o pedido agora. `sectorId` é o setor do turno pedido. */
export function swapActions(
  swap: SwapRequest,
  user: Pick<SessionUser, 'role' | 'sectorIds' | 'employeeId'>,
  sectorId: string | undefined,
): SwapAction[] {
  const inScope = user.role === 'admin' || user.sectorIds.includes(sectorId ?? '');
  if (!isOpen(swap)) return [];
  if (user.role === 'employee') {
    if (swap.requesterId === user.employeeId) return ['cancel'];
    if (swap.status !== 'pending' || !inScope) return [];
    if (swap.type === 'offer') return ['accept'];
    return swap.colleagueId === user.employeeId ? ['accept', 'decline'] : [];
  }
  return inScope && swap.status === 'accepted' ? ['approve', 'reject'] : [];
}

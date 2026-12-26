import type { SessionUser, SwapRequest, SwapStatus } from './models';

export type SwapAction = 'accept' | 'decline' | 'cancel' | 'approve' | 'reject';

export const SWAP_RESULT: Record<SwapAction, SwapStatus> = {
  accept: 'accepted',
  decline: 'declined',
  cancel: 'cancelled',
  approve: 'approved',
  reject: 'rejected',
};

export function isOpen(swap: SwapRequest): boolean {
  return swap.status === 'pending' || swap.status === 'accepted';
}

/** O que esta pessoa pode fazer com o pedido agora. `sectorId` é o setor do turno pedido. */
export function swapActions(
  swap: SwapRequest,
  user: Pick<SessionUser, 'role' | 'sectorId' | 'employeeId'>,
  sectorId: string | undefined,
): SwapAction[] {
  if (!isOpen(swap)) return [];
  if (user.role === 'employee') {
    if (swap.requesterId === user.employeeId) return ['cancel'];
    if (swap.status !== 'pending' || user.sectorId !== sectorId) return [];
    if (swap.type === 'offer') return ['accept'];
    return swap.colleagueId === user.employeeId ? ['accept', 'decline'] : [];
  }
  const inScope = user.role === 'admin' || user.sectorId === sectorId;
  return inScope && swap.status === 'accepted' ? ['approve', 'reject'] : [];
}

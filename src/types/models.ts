export interface UserProfile {
  id: string;
  name: string;
  email: string;
  friend_code: string;
}

export interface FriendRequestItem {
  friendshipId: string;
  userId: string;
  name: string;
  email: string;
  code: string;
  initials: string;
  color: string;
  direction: 'incoming' | 'outgoing';
  createdAt?: string;
}

export interface TransactionItem {
  id: string;
  payerId: string;
  payeeId: string;
  friendId: string;
  initials: string;
  color: string;
  name: string;
  email: string;
  handle: string;
  code: string;
  note: string;
  amount: string;
  status: string;
  dbStatus: string;
  isSettlement: boolean;
  isPositive: boolean;
  rawAmount: number;
  createdAt?: string;
}

export interface FriendSummary {
  id: string;
  friendId: string;
  initials: string;
  color: string;
  name: string;
  email: string;
  handle: string;
  code: string;
  note: string;
  netBalance: number;
  rawAmount: number;
  isPositive: boolean;
  isSettled: boolean;
  amount: string;
  status: string;
  hasBadge: boolean;
  pendingCount: number;
  history: TransactionItem[];
}

export interface NotificationItem {
  id: string;
  icon: string;
  iconColor: string;
  text: string;
  time: string;
  unread: boolean;
}

export interface GroupMember {
  id: string;
  name: string;
  email: string;
  code: string;
  initials: string;
  color: string;
  netBalance: number;
}

export interface OptimizedTransfer {
  id: string;
  fromUser: GroupMember;
  toUser: GroupMember;
  amount: number;
}

export interface GroupSummary {
  id: string;
  name: string;
  createdBy: string;
  createdAt?: string;
  members: GroupMember[];
  optimizedTransfers: OptimizedTransfer[];
  originalTransferCount: number;
  transfersSaved: number;
  isAllSettled: boolean;
}
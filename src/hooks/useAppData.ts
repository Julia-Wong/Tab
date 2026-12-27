import { useCallback, useEffect, useRef, useState } from 'react';
import {
  acceptFriendRequest,
  acceptGroupInvite,
  confirmTransactionById,
  createFriendGroup,
  declineOrCancelFriendRequest,
  deleteFriendGroup,
  deleteTransactionById,
  ensureAndFetchUserProfile,
  fetchUserAppData,
  fetchUserGroupsData,
  leaveFriendGroup,
  settleGroupTransfer,
} from '../services/api';
import { supabase } from '../services/supabase';
import {
  FriendRequestItem,
  FriendSummary,
  GroupInviteItem,
  GroupSummary,
  NotificationItem,
  OptimizedTransfer,
  TransactionItem,
  UserProfile,
} from '../types/models';
import { showAlert } from '../utils/alert';

export function useAppData() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<UserProfile>({
    id: '',
    name: '',
    email: '',
    friend_code: '',
  });
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);

  const isInSignupFlowRef = useRef(false);

  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [groupInvites, setGroupInvites] = useState<GroupInviteItem[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingFriendRequests, setOutgoingFriendRequests] = useState<FriendRequestItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<TransactionItem[]>([]);
  const [friendSummaries, setFriendSummaries] = useState<FriendSummary[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);

  const loadAppData = useCallback(
    async (userId: string) => {
      if (!userId) return;
      const [appResult, groupResult] = await Promise.all([
        fetchUserAppData(userId, readNotificationIds),
        fetchUserGroupsData(userId),
      ]);

      setTransactions(appResult.formattedTransactions);
      setPendingRequests(appResult.pendingRequests);
      setFriendSummaries(appResult.friendSummaries);
      setFriends(appResult.friendSummaries);
      setIncomingFriendRequests(appResult.incomingFriendRequests);
      setOutgoingFriendRequests(appResult.outgoingFriendRequests);
      setNotifications(appResult.liveNotifications);
      setGroups(groupResult.groups);
      setGroupInvites(groupResult.groupInvites);
      setSchemaError(appResult.schemaError || groupResult.groupsSchemaError);
    },
    [readNotificationIds]
  );

  useEffect(() => {
    let active = true;

    const checkSession = async (isInitialBoot = false) => {
      if (isInSignupFlowRef.current && !isInitialBoot) {
        return;
      }

      if (isInitialBoot) {
        setInitialLoading(true);
      }

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (!active) return;

        if (sessionError || !session?.user) {
          setIsAuthenticated(false);
          setNeedsProfile(false);
          return;
        }

        const authUser = session.user;
        const resolvedProfile = await ensureAndFetchUserProfile(authUser);

        if (!active) return;

        if (!resolvedProfile) {
          setIsAuthenticated(false);
          setNeedsProfile(true);
        } else {
          setUser(resolvedProfile);
          setNeedsProfile(false);
          setIsAuthenticated(true);
          await loadAppData(authUser.id);
        }
      } finally {
        if (active && isInitialBoot) {
          setInitialLoading(false);
        }
      }
    };

    checkSession(true);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setIsAuthenticated(false);
        setUser({ id: '', name: '', email: '', friend_code: '' });
        setTransactions([]);
        setFriends([]);
        setGroups([]);
        setGroupInvites([]);
        setFriendSummaries([]);
        setIncomingFriendRequests([]);
        setOutgoingFriendRequests([]);
        setSchemaError(null);
        return;
      }
      setTimeout(() => {
        if (active && !isInSignupFlowRef.current) {
          checkSession(false);
        }
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadAppData]);

  const handleRefreshData = useCallback(async () => {
    if (!user.id) return;
    setIsRefreshing(true);
    try {
      await loadAppData(user.id);
    } finally {
      setIsRefreshing(false);
    }
  }, [user.id, loadAppData]);

  const handleAcceptPending = async (txId: string) => {
    const { error } = await confirmTransactionById(txId);
    if (error) {
      showAlert('Error', 'Could not confirm request: ' + error.message);
      return;
    }
    await handleRefreshData();
  };

  const handleDeclinePending = async (txId: string) => {
    const { error } = await deleteTransactionById(txId);
    if (error) {
      showAlert('Error', 'Could not remove request: ' + error.message);
      return;
    }
    await handleRefreshData();
  };

  const handleAcceptFriendRequest = async (friendshipId: string, friendName: string) => {
    const { error } = await acceptFriendRequest(friendshipId);
    if (error) {
      showAlert('Error', 'Could not accept friend request: ' + error.message);
      return;
    }
    showAlert('Friend Added!', `You and ${friendName} are now friends and can log transactions!`);
    await handleRefreshData();
  };

  const handleDeclineFriendRequest = async (friendshipId: string) => {
    const { error } = await declineOrCancelFriendRequest(friendshipId);
    if (error) {
      showAlert('Error', 'Could not remove friend request: ' + error.message);
      return;
    }
    await handleRefreshData();
  };

  const handleCreateGroup = async (name: string, memberFriendIds: string[]) => {
    if (!user.id) return false;
    const { error } = await createFriendGroup({
      name,
      creatorId: user.id,
      memberFriendIds,
    });

    if (error) {
      showAlert('Could Not Create Group', error.message);
      return false;
    }

    showAlert(
      'Group Created!',
      `Invites have been sent to your selected friends. Once they accept, their balances will be included in "${name.trim()}".`
    );
    await handleRefreshData();
    return true;
  };

  const handleAcceptGroupInvite = async (groupId: string, groupName: string) => {
    const { error } = await acceptGroupInvite(groupId);
    if (error) {
      showAlert('Error', 'Could not join group: ' + error.message);
      return;
    }
    showAlert('Joined Group!', `You are now a member of "${groupName}".`);
    await handleRefreshData();
  };

  const handleDeclineGroupInvite = async (groupId: string) => {
    if (!user.id) return;
    const { error } = await leaveFriendGroup(groupId, user.id);
    if (error) {
      showAlert('Error', 'Could not decline invite: ' + error.message);
      return;
    }
    await handleRefreshData();
  };

  const handleDeleteGroup = async (groupId: string) => {
    const { error } = await deleteFriendGroup(groupId);
    if (error) {
      showAlert('Error', 'Could not delete group: ' + error.message);
      return false;
    }
    await handleRefreshData();
    return true;
  };

  const handleLeaveGroup = async (groupId: string) => {
    if (!user.id) return false;
    const { error } = await leaveFriendGroup(groupId, user.id);
    if (error) {
      showAlert('Error', 'Could not leave group: ' + error.message);
      return false;
    }
    await handleRefreshData();
    return true;
  };

  const handleSettleGroupTransfer = async (
    groupId: string,
    groupName: string,
    transfer: OptimizedTransfer
  ): Promise<{ ok: boolean; status?: 'completed' | 'pending'; error?: string }> => {
    const { status, error } = await settleGroupTransfer({
      groupId,
      payerId: transfer.fromUser.id,
      payeeId: transfer.toUser.id,
      amount: transfer.amount,
      description: `Settled Up (${groupName})`,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    await handleRefreshData();
    return { ok: true, status: status || 'completed' };
  };

  const handleMarkNotificationsRead = (updated: NotificationItem[]) => {
    setNotifications(updated);
    const readIds = updated.filter((n) => !n.unread).map((n) => n.id);
    setReadNotificationIds((prev) => Array.from(new Set([...prev, ...readIds])));
  };

  const handleLoginSuccess = async (userData: UserProfile) => {
    isInSignupFlowRef.current = false;
    setUser(userData);
    setNeedsProfile(false);
    setIsAuthenticated(true);
    if (userData?.id) {
      await loadAppData(userData.id);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setIsAuthenticated(false);
    setUser({ id: '', name: '', email: '', friend_code: '' });
    setTransactions([]);
    setFriends([]);
    setGroups([]);
    setGroupInvites([]);
    setFriendSummaries([]);
    setIncomingFriendRequests([]);
    setOutgoingFriendRequests([]);
    setSchemaError(null);
  };

  const setSignupFlowActive = (inFlow: boolean) => {
    isInSignupFlowRef.current = inFlow;
  };

  return {
    isAuthenticated,
    user,
    initialLoading,
    isRefreshing,
    needsProfile,
    schemaError,
    friends,
    groups,
    groupInvites,
    incomingFriendRequests,
    outgoingFriendRequests,
    transactions,
    pendingRequests,
    friendSummaries,
    notifications,
    unreadCount: notifications.filter((n) => n.unread).length,
    handleRefreshData,
    handleAcceptPending,
    handleDeclinePending,
    handleAcceptFriendRequest,
    handleDeclineFriendRequest,
    handleCreateGroup,
    handleAcceptGroupInvite,
    handleDeclineGroupInvite,
    handleDeleteGroup,
    handleLeaveGroup,
    handleSettleGroupTransfer,
    handleMarkNotificationsRead,
    handleLoginSuccess,
    handleLogout,
    setSignupFlowActive,
  };
}
import {
  FriendRequestItem,
  GroupInviteItem,
  GroupSummary,
  UserProfile,
} from '../types/models';
import { optimizeGroupDebts } from '../utils/debtOptimizer';
import {
  buildTransactionsAndSummaries,
  formatFriendCodeDisplay,
  getAvatarColor,
  getInitials,
  normalizeFriendCodeCore,
} from '../utils/formatters';
import { supabase } from './supabase';

export const SECURE_RLS_AND_GROUPS_SQL = `-- Run the full Security Migration SQL in Supabase -> SQL Editor -> New Query`;

const isMissingSchemaError = (errorMessage?: string): boolean => {
  if (!errorMessage) return false;
  const lower = errorMessage.toLowerCase();
  return (
    lower.includes('schema cache') ||
    lower.includes('does not exist') ||
    lower.includes('could not find')
  );
};

const deriveCodeFromId = (uid: string): string => {
  const clean = (uid || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return '#' + (clean.substring(0, 6) || '000000').padEnd(6, '0');
};

export const ensureAndFetchUserProfile = async (authUser: any): Promise<UserProfile | null> => {
  if (!authUser?.id) return null;

  const { data: existingProfile, error: selectError } = await supabase
    .from('users')
    .select('id, name, email, friend_code')
    .eq('id', authUser.id)
    .maybeSingle();

  if (selectError) {
    console.log('Error querying user profile:', selectError.message);
  }

  if (existingProfile) {
    let code = formatFriendCodeDisplay(existingProfile.friend_code);
    if (!code) {
      code =
        formatFriendCodeDisplay(authUser.user_metadata?.friend_code) ||
        deriveCodeFromId(authUser.id);
      await supabase.from('users').update({ friend_code: code }).eq('id', authUser.id);
    } else if (code !== existingProfile.friend_code) {
      await supabase.from('users').update({ friend_code: code }).eq('id', authUser.id);
    }
    return {
      id: existingProfile.id,
      name: existingProfile.name,
      email: existingProfile.email || authUser.email || '',
      friend_code: code,
    };
  }

  const metaName = authUser.user_metadata?.name?.trim();
  const fallbackName = metaName || (authUser.email ? authUser.email.split('@')[0] : '');

  if (!fallbackName) {
    return null;
  }

  const code =
    formatFriendCodeDisplay(authUser.user_metadata?.friend_code) ||
    deriveCodeFromId(authUser.id);
  const newProfile: UserProfile = {
    id: authUser.id,
    name: fallbackName,
    email: authUser.email || '',
    friend_code: code,
  };

  const { error: upsertError } = await supabase
    .from('users')
    .upsert([newProfile], { onConflict: 'id' });

  if (upsertError) {
    console.log('Auto-heal profile upsert error:', upsertError.message);
  }

  return newProfile;
};

export const fetchUserAppData = async (userId: string, readNotificationIds: string[]) => {
  const [friendshipRes, pendingReqRes, txRes] = await Promise.all([
    supabase
      .from('friendships')
      .select('id, user_id, friend_id, status, created_at')
      .eq('status', 'accepted')
      .or(`user_id.eq.${userId},friend_id.eq.${userId}`)
      .order('created_at', { ascending: false }),
    supabase.rpc('get_pending_friend_requests'),
    supabase
      .from('transactions')
      .select('*')
      .or(`payer_id.eq.${userId},payee_id.eq.${userId}`)
      .order('created_at', { ascending: false }),
  ]);

  let schemaError: string | null = null;
  if (friendshipRes.error && isMissingSchemaError(friendshipRes.error.message)) {
    schemaError = friendshipRes.error.message;
  } else if (pendingReqRes.error && isMissingSchemaError(pendingReqRes.error.message)) {
    schemaError = pendingReqRes.error.message;
  }

  const acceptedFriendIdSet = new Set<string>();
  const allRelatedUserIdSet = new Set<string>();

  (friendshipRes.data || []).forEach((row: any) => {
    const otherId = row.user_id === userId ? row.friend_id : row.user_id;
    if (otherId && otherId !== userId) {
      acceptedFriendIdSet.add(otherId);
      allRelatedUserIdSet.add(otherId);
    }
  });

  const validTxRows = (txRes.data || []).filter((tx: any) => tx.status !== 'declined');
  validTxRows.forEach((tx: any) => {
    const otherId = tx.payer_id === userId ? tx.payee_id : tx.payer_id;
    if (otherId && otherId !== userId) {
      allRelatedUserIdSet.add(otherId);
    }
  });

  const allProfileIds = Array.from(allRelatedUserIdSet);
  const userMap: Record<string, any> = {};

  if (allProfileIds.length > 0) {
    const { data: userProfiles, error: profilesErr } = await supabase
      .from('users')
      .select('id, name, email, friend_code')
      .in('id', allProfileIds);

    if (profilesErr) {
      console.log('Error loading friend profiles:', profilesErr.message);
    }

    (userProfiles || []).forEach((u: any) => {
      const displayCode =
        formatFriendCodeDisplay(u.friend_code) || deriveCodeFromId(u.id);
      userMap[u.id] = {
        id: u.id,
        name: u.name || 'User',
        email: u.email || '',
        code: displayCode,
        handle: u.email ? `@${u.email.split('@')[0]}` : displayCode || '@user',
        initials: getInitials(u.name || 'User'),
        color: getAvatarColor(u.id || u.name),
      };
    });
  }

  const incomingFriendRequests: FriendRequestItem[] = [];
  const outgoingFriendRequests: FriendRequestItem[] = [];

  (Array.isArray(pendingReqRes.data) ? pendingReqRes.data : []).forEach((row: any) => {
    const displayCode =
      formatFriendCodeDisplay(row.friend_code) || deriveCodeFromId(row.user_id);
    const item: FriendRequestItem = {
      friendshipId: row.friendship_id,
      userId: row.user_id,
      name: row.name || 'User',
      code: displayCode,
      initials: getInitials(row.name || 'User'),
      color: getAvatarColor(row.user_id || row.name),
      direction: row.direction === 'incoming' ? 'incoming' : 'outgoing',
      createdAt: row.created_at,
    };
    if (item.direction === 'incoming') {
      incomingFriendRequests.push(item);
    } else {
      outgoingFriendRequests.push(item);
    }
  });

  const acceptedFriendIds = Array.from(acceptedFriendIdSet);

  const built = buildTransactionsAndSummaries(
    userId,
    acceptedFriendIds,
    userMap,
    validTxRows,
    readNotificationIds,
    incomingFriendRequests
  );

  return {
    ...built,
    incomingFriendRequests,
    outgoingFriendRequests,
    schemaError,
  };
};

export const fetchUserGroupsData = async (
  userId: string
): Promise<{
  groups: GroupSummary[];
  groupInvites: GroupInviteItem[];
  groupsSchemaError: string | null;
}> => {
  const { data: groupRows, error: groupsErr } = await supabase
    .from('groups')
    .select('id, name, created_by, created_at')
    .order('created_at', { ascending: false });

  if (groupsErr) {
    console.log('Error loading groups:', groupsErr.message);
    return {
      groups: [],
      groupInvites: [],
      groupsSchemaError: isMissingSchemaError(groupsErr.message) ? groupsErr.message : null,
    };
  }

  if (!groupRows || groupRows.length === 0) {
    return { groups: [], groupInvites: [], groupsSchemaError: null };
  }

  const groupIds = groupRows.map((g: any) => g.id);

  const { data: memberRows, error: membersErr } = await supabase
    .from('group_members')
    .select('group_id, user_id, status')
    .in('group_id', groupIds);

  if (membersErr) {
    console.log('Error loading group members:', membersErr.message);
    return {
      groups: [],
      groupInvites: [],
      groupsSchemaError: isMissingSchemaError(membersErr.message) ? membersErr.message : null,
    };
  }

  const allProfileIdSet = new Set<string>([userId]);
  const acceptedIdsByGroup: Record<string, string[]> = {};
  const pendingIdsByGroup: Record<string, string[]> = {};
  const myStatusByGroup: Record<string, string> = {};

  groupRows.forEach((g: any) => {
    acceptedIdsByGroup[g.id] = [];
    pendingIdsByGroup[g.id] = [];
    if (g.created_by) allProfileIdSet.add(g.created_by);
  });

  (memberRows || []).forEach((row: any) => {
    const rowStatus = (row.status || 'accepted').toLowerCase();
    allProfileIdSet.add(row.user_id);

    if (row.user_id === userId) {
      myStatusByGroup[row.group_id] = rowStatus;
    }

    if (rowStatus === 'accepted') {
      if (!acceptedIdsByGroup[row.group_id].includes(row.user_id)) {
        acceptedIdsByGroup[row.group_id].push(row.user_id);
      }
    } else if (rowStatus === 'pending') {
      if (!pendingIdsByGroup[row.group_id].includes(row.user_id)) {
        pendingIdsByGroup[row.group_id].push(row.user_id);
      }
    }
  });

  const allProfileIds = Array.from(allProfileIdSet);

  const { data: memberProfiles } = await supabase
    .from('users')
    .select('id, name, email, friend_code')
    .in('id', allProfileIds);

  const profileMap: Record<string, any> = {};
  (memberProfiles || []).forEach((u: any) => {
    const displayCode = formatFriendCodeDisplay(u.friend_code) || deriveCodeFromId(u.id);
    profileMap[u.id] = {
      id: u.id,
      name: u.name || 'User',
      email: u.email || '',
      code: displayCode,
      initials: getInitials(u.name || 'User'),
      color: getAvatarColor(u.id || u.name),
    };
  });

  // Collect IDs from groups where the current user is ACCEPTED
  const acceptedCoMemberIds = new Set<string>([userId]);
  groupRows.forEach((g: any) => {
    if (myStatusByGroup[g.id] === 'accepted') {
      (acceptedIdsByGroup[g.id] || []).forEach((uid) => acceptedCoMemberIds.add(uid));
    }
  });

  const coMemberIdList = Array.from(acceptedCoMemberIds);
  let allGroupTxs: any[] = [];

  if (coMemberIdList.length > 1) {
    const { data: groupTxRows } = await supabase
      .from('transactions')
      .select('id, payer_id, payee_id, amount, description, status, is_settlement')
      .in('payer_id', coMemberIdList)
      .in('payee_id', coMemberIdList);
    allGroupTxs = groupTxRows || [];
  }

  const groups: GroupSummary[] = [];
  const groupInvites: GroupInviteItem[] = [];

  groupRows.forEach((g: any) => {
    const myStatus = myStatusByGroup[g.id];

    if (myStatus === 'pending') {
      const creator = profileMap[g.created_by] || {
        name: 'A friend',
        initials: '??',
        color: '#6b4eff',
      };
      groupInvites.push({
        groupId: g.id,
        groupName: g.name,
        creatorId: g.created_by,
        creatorName: creator.name,
        creatorInitials: creator.initials,
        creatorColor: creator.color,
        createdAt: g.created_at,
      });
      return;
    }

    if (myStatus !== 'accepted' && g.created_by !== userId) {
      return;
    }

    const acceptedIds = acceptedIdsByGroup[g.id] || [];
    const pendingIds = pendingIdsByGroup[g.id] || [];
    const acceptedIdSet = new Set(acceptedIds);

    const acceptedMembers = acceptedIds.map((uid) => {
      return (
        profileMap[uid] || {
          id: uid,
          name: 'User',
          email: '',
          code: '',
          initials: '??',
          color: '#6b4eff',
        }
      );
    });

    const pendingMembers = pendingIds.map((uid) => {
      const p = profileMap[uid] || {
        id: uid,
        name: 'User',
        email: '',
        code: '',
        initials: '??',
        color: '#6b4eff',
      };
      return { ...p, netBalance: 0 };
    });

    const scopedTxs = allGroupTxs.filter(
      (tx: any) => acceptedIdSet.has(tx.payer_id) && acceptedIdSet.has(tx.payee_id)
    );

    const optimization = optimizeGroupDebts(acceptedMembers, scopedTxs);

    groups.push({
      id: g.id,
      name: g.name,
      createdBy: g.created_by,
      createdAt: g.created_at,
      members: optimization.membersWithBalances,
      pendingMembers,
      optimizedTransfers: optimization.optimizedTransfers,
      originalTransferCount: optimization.originalTransferCount,
      transfersSaved: optimization.transfersSaved,
      isAllSettled: optimization.isAllSettled,
    });
  });

  return { groups, groupInvites, groupsSchemaError: null };
};

export const createFriendGroup = async (params: {
  name: string;
  creatorId: string;
  memberFriendIds: string[];
}) => {
  const trimmedName = params.name.trim();
  if (!trimmedName) {
    return { error: { message: 'Please enter a group name.' } };
  }

  const invitedFriendIds = Array.from(
    new Set(params.memberFriendIds.filter((id) => id && id !== params.creatorId))
  );

  if (invitedFriendIds.length < 1) {
    return { error: { message: 'Please select at least 1 accepted friend for the group.' } };
  }

  const { data: createdGroup, error: groupErr } = await supabase
    .from('groups')
    .insert([{ name: trimmedName, created_by: params.creatorId }])
    .select('id, name, created_by, created_at')
    .single();

  if (groupErr || !createdGroup) {
    return { error: groupErr || { message: 'Could not create group.' } };
  }

  // Creator joins immediately as 'accepted'; friends receive a 'pending' invite for consent
  const rowsToInsert = [
    { group_id: createdGroup.id, user_id: params.creatorId, status: 'accepted' },
    ...invitedFriendIds.map((uid) => ({
      group_id: createdGroup.id,
      user_id: uid,
      status: 'pending',
    })),
  ];

  const { error: membersErr } = await supabase.from('group_members').insert(rowsToInsert);

  if (membersErr) {
    await supabase.from('groups').delete().eq('id', createdGroup.id);
    return { error: membersErr };
  }

  return { error: null, group: createdGroup };
};

export const acceptGroupInvite = async (groupId: string) => {
  return await supabase.rpc('accept_group_invite', { p_group_id: groupId });
};

export const deleteFriendGroup = async (groupId: string) => {
  return await supabase.from('groups').delete().eq('id', groupId);
};

export const leaveFriendGroup = async (groupId: string, userId: string) => {
  return await supabase
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId);
};

export const confirmTransactionById = async (txId: string) => {
  return await supabase.rpc('confirm_transaction', { p_tx_id: txId });
};

export const deleteTransactionById = async (txId: string) => {
  return await supabase.from('transactions').delete().eq('id', txId);
};

export const createPendingTransaction = async (params: {
  user?: UserProfile;
  payerId: string;
  payeeId: string;
  myUserId: string;
  friendId: string;
  amount: number;
  description: string;
}) => {
  const { data: acceptedRows, error: checkErr } = await supabase
    .from('friendships')
    .select('id, status')
    .or(
      `and(user_id.eq.${params.myUserId},friend_id.eq.${params.friendId}),and(user_id.eq.${params.friendId},friend_id.eq.${params.myUserId})`
    );

  if (checkErr) {
    return { error: { message: checkErr.message } };
  }

  const hasAcceptedFriendship = (acceptedRows || []).some(
    (row: any) => (row.status || '').toLowerCase() === 'accepted'
  );

  if (!hasAcceptedFriendship) {
    return {
      error: {
        message:
          'You can only log transactions with accepted friends. Send a friend request and wait for them to accept first.',
      },
    };
  }

  const { error } = await supabase.from('transactions').insert([
    {
      payer_id: params.payerId,
      payee_id: params.payeeId,
      amount: params.amount,
      description: params.description,
      status: 'pending',
      is_settlement: false,
      created_by: params.myUserId,
    },
  ]);

  if (error) {
    return { error };
  }

  return { error: null };
};

export const settleFriendBalance = async (params: {
  payerId: string;
  payeeId: string;
  amount: number;
  description?: string;
}) => {
  const { data, error } = await supabase.rpc('settle_friend_balance', {
    p_payer_id: params.payerId,
    p_payee_id: params.payeeId,
    p_amount: params.amount,
    p_description: params.description || 'Settled Up',
  });

  if (error) {
    return { status: null, error };
  }

  return { status: data as 'completed' | 'pending', error: null };
};

export const settleGroupTransfer = async (params: {
  groupId: string;
  payerId: string;
  payeeId: string;
  amount: number;
  description?: string;
}) => {
  const { data, error } = await supabase.rpc('settle_group_transfer', {
    p_group_id: params.groupId,
    p_payer_id: params.payerId,
    p_payee_id: params.payeeId,
    p_amount: params.amount,
    p_description: params.description || 'Settled Up',
  });

  if (error) {
    return { status: null, error };
  }

  return { status: data as 'completed' | 'pending', error: null };
};

export const fetchUserFriendCode = async (userId: string): Promise<string | null> => {
  const { data } = await supabase
    .from('users')
    .select('friend_code')
    .eq('id', userId)
    .maybeSingle();

  if (data?.friend_code) {
    return formatFriendCodeDisplay(data.friend_code);
  }
  return null;
};

export const acceptFriendRequest = async (friendshipId: string) => {
  return await supabase.rpc('accept_friend_request', { p_friendship_id: friendshipId });
};

export const declineOrCancelFriendRequest = async (friendshipId: string) => {
  return await supabase.from('friendships').delete().eq('id', friendshipId);
};

export const sendFriendRequestByCode = async (params: {
  myUserId?: string | null;
  user?: UserProfile;
  myFriendCode?: string;
  formattedCode: string;
}) => {
  let currentUserId = params.myUserId || params.user?.id || null;
  if (!currentUserId) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    currentUserId = session?.user?.id || null;
  }

  if (!currentUserId) {
    return {
      status: 'error' as const,
      message: 'Could not verify your active session. Please log out and sign back in.',
    };
  }

  const { data: myRow } = await supabase
    .from('users')
    .select('id, friend_code')
    .eq('id', currentUserId)
    .maybeSingle();

  if (!myRow && params.user?.name) {
    const validOwnCode =
      formatFriendCodeDisplay(params.user.friend_code) ||
      formatFriendCodeDisplay(params.myFriendCode || '') ||
      deriveCodeFromId(currentUserId);

    await supabase.from('users').upsert(
      [
        {
          id: currentUserId,
          name: params.user.name,
          email: params.user.email || '',
          friend_code: validOwnCode,
        },
      ],
      { onConflict: 'id' }
    );
  }

  const rawSearchInput = (params.formattedCode || '').trim();
  const targetCore = normalizeFriendCodeCore(rawSearchInput);

  if (!targetCore && !rawSearchInput) {
    return {
      status: 'not_found' as const,
      message: 'Please enter a valid friend code (e.g. #A1B2C3) or email address.',
    };
  }

  const myOwnCore = normalizeFriendCodeCore(
    myRow?.friend_code || params.myFriendCode || params.user?.friend_code || ''
  );
  if (myOwnCore && targetCore === myOwnCore) {
    return {
      status: 'self' as const,
      message: "You can't send a friend request to yourself.",
    };
  }

  const searchParam = rawSearchInput.includes('@') ? rawSearchInput.toLowerCase() : targetCore;
  const { data: rpcRows, error: rpcError } = await supabase.rpc('lookup_user_by_friend_code', {
    search_code: searchParam,
  });

  if (rpcError) {
    if (isMissingSchemaError(rpcError.message)) {
      return {
        status: 'missing_table' as const,
        message:
          'The secure lookup_user_by_friend_code function was not found in Supabase. Please run the Security Migration SQL in your Supabase SQL Editor.',
      };
    }
    return { status: 'error' as const, message: rpcError.message };
  }

  const matchedFriend =
    Array.isArray(rpcRows) && rpcRows.length > 0
      ? (rpcRows[0] as { id: string; name: string; friend_code: string })
      : null;

  if (!matchedFriend) {
    return {
      status: 'not_found' as const,
      message: `No account found matching "${rawSearchInput}". Double-check the friend code or email.`,
    };
  }

  if (matchedFriend.id === currentUserId) {
    return {
      status: 'self' as const,
      message: "You can't send a friend request to yourself.",
    };
  }

  const { data: existingRows, error: checkErr } = await supabase
    .from('friendships')
    .select('id, user_id, friend_id, status')
    .or(
      `and(user_id.eq.${currentUserId},friend_id.eq.${matchedFriend.id}),and(user_id.eq.${matchedFriend.id},friend_id.eq.${currentUserId})`
    );

  if (checkErr) {
    return { status: 'error' as const, message: checkErr.message };
  }

  if (existingRows && existingRows.length > 0) {
    const existing = existingRows[0];
    const existingStatus = (existing.status || 'pending').toLowerCase();

    if (existingStatus === 'accepted') {
      return {
        status: 'already_friends' as const,
        friendName: matchedFriend.name,
        message: `You and ${matchedFriend.name} are already friends!`,
      };
    }

    if (existing.user_id === matchedFriend.id && existing.friend_id === currentUserId) {
      const { error: acceptErr } = await acceptFriendRequest(existing.id);

      if (acceptErr) {
        return { status: 'error' as const, message: acceptErr.message };
      }

      return {
        status: 'auto_accepted' as const,
        friendName: matchedFriend.name,
        message: `${matchedFriend.name} had already sent you a request — you are now friends!`,
      };
    }

    return {
      status: 'already_sent' as const,
      friendName: matchedFriend.name,
      message: `You already sent a pending friend request to ${matchedFriend.name}.`,
    };
  }

  const { error: insertError } = await supabase.from('friendships').insert([
    {
      user_id: currentUserId,
      friend_id: matchedFriend.id,
      status: 'pending',
    },
  ]);

  if (insertError) {
    return { status: 'error' as const, message: insertError.message };
  }

  return {
    status: 'request_sent' as const,
    friendName: matchedFriend.name,
    message: `Friend request sent to ${matchedFriend.name}! They can now accept or decline it in their Friends tab.`,
  };
};
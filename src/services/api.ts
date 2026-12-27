import { FriendRequestItem, GroupSummary, UserProfile } from '../types/models';
import { optimizeGroupDebts } from '../utils/debtOptimizer';
import {
  buildTransactionsAndSummaries,
  formatFriendCodeDisplay,
  getAvatarColor,
  getInitials,
  normalizeFriendCodeCore,
} from '../utils/formatters';
import { supabase } from './supabase';

export const SECURE_RLS_AND_GROUPS_SQL = `-- Run in Supabase Dashboard -> SQL Editor -> New Query
-- Enables strict RLS on all tables and creates groups + group_members
create table if not exists public.groups (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  created_by uuid not null references public.users(id) on delete cascade,
  created_at timestamptz default now()
);
create table if not exists public.group_members (
  id uuid default gen_random_uuid() primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  joined_at timestamptz default now(),
  unique(group_id, user_id)
);
notify pgrst, 'reload schema';`;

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
  const { data: friendshipRows, error: friendsErr } = await supabase
    .from('friendships')
    .select('id, user_id, friend_id, status, created_at')
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`)
    .order('created_at', { ascending: false });

  let schemaError: string | null = null;
  if (friendsErr) {
    console.log('Error loading friendships:', friendsErr.message);
    if (isMissingSchemaError(friendsErr.message)) {
      schemaError = friendsErr.message;
    }
  }

  const acceptedFriendIdSet = new Set<string>();
  const allRelatedUserIdSet = new Set<string>();

  const pendingIncomingRows: any[] = [];
  const pendingOutgoingRows: any[] = [];

  if (friendshipRows) {
    friendshipRows.forEach((row: any) => {
      const otherId = row.user_id === userId ? row.friend_id : row.user_id;
      if (!otherId || otherId === userId) return;

      allRelatedUserIdSet.add(otherId);
      const rowStatus = (row.status || 'pending').toLowerCase();

      if (rowStatus === 'accepted') {
        acceptedFriendIdSet.add(otherId);
      } else if (rowStatus === 'pending') {
        if (row.friend_id === userId) {
          pendingIncomingRows.push({ ...row, otherId });
        } else if (row.user_id === userId) {
          pendingOutgoingRows.push({ ...row, otherId });
        }
      }
    });
  }

  const { data: txRows, error: txErr } = await supabase
    .from('transactions')
    .select('*')
    .or(`payer_id.eq.${userId},payee_id.eq.${userId}`)
    .order('created_at', { ascending: false });

  if (txErr) {
    console.log('Error loading transactions:', txErr.message);
  }

  const validTxRows = (txRows || []).filter((tx: any) => tx.status !== 'declined');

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

    if (userProfiles) {
      userProfiles.forEach((u: any) => {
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
  }

  const formatRequestItem = (
    row: any,
    direction: 'incoming' | 'outgoing'
  ): FriendRequestItem => {
    const profile = userMap[row.otherId] || {
      id: row.otherId,
      name: 'User',
      email: '',
      code: '',
      initials: '??',
      color: '#6b4eff',
    };
    return {
      friendshipId: row.id,
      userId: row.otherId,
      name: profile.name,
      email: profile.email,
      code: profile.code,
      initials: profile.initials,
      color: profile.color,
      direction,
      createdAt: row.created_at,
    };
  };

  const incomingFriendRequests = pendingIncomingRows.map((row) =>
    formatRequestItem(row, 'incoming')
  );
  const outgoingFriendRequests = pendingOutgoingRows.map((row) =>
    formatRequestItem(row, 'outgoing')
  );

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
): Promise<{ groups: GroupSummary[]; groupsSchemaError: string | null }> => {
  const { data: groupRows, error: groupsErr } = await supabase
    .from('groups')
    .select('id, name, created_by, created_at')
    .order('created_at', { ascending: false });

  if (groupsErr) {
    console.log('Error loading groups:', groupsErr.message);
    return {
      groups: [],
      groupsSchemaError: isMissingSchemaError(groupsErr.message) ? groupsErr.message : null,
    };
  }

  if (!groupRows || groupRows.length === 0) {
    return { groups: [], groupsSchemaError: null };
  }

  const groupIds = groupRows.map((g: any) => g.id);

  const { data: memberRows, error: membersErr } = await supabase
    .from('group_members')
    .select('group_id, user_id')
    .in('group_id', groupIds);

  if (membersErr) {
    console.log('Error loading group members:', membersErr.message);
    return { groups: [], groupsSchemaError: null };
  }

  const allMemberIdSet = new Set<string>([userId]);
  const memberIdsByGroup: Record<string, string[]> = {};

  groupIds.forEach((gid: string) => {
    memberIdsByGroup[gid] = [];
  });

  (memberRows || []).forEach((row: any) => {
    if (!memberIdsByGroup[row.group_id]) memberIdsByGroup[row.group_id] = [];
    if (!memberIdsByGroup[row.group_id].includes(row.user_id)) {
      memberIdsByGroup[row.group_id].push(row.user_id);
    }
    allMemberIdSet.add(row.user_id);
  });

  const allMemberIds = Array.from(allMemberIdSet);

  // Fetch member profiles (permitted by RLS can_view_user_profile because they share a group)
  const { data: memberProfiles } = await supabase
    .from('users')
    .select('id, name, email, friend_code')
    .in('id', allMemberIds);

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

  // Fetch all transactions strictly between members of the user's groups
  // (permitted by RLS transactions_select_own_or_group)
  const { data: groupTxRows } = await supabase
    .from('transactions')
    .select('id, payer_id, payee_id, amount, description, status')
    .in('payer_id', allMemberIds)
    .in('payee_id', allMemberIds);

  const allGroupTxs = groupTxRows || [];

  const summaries: GroupSummary[] = groupRows.map((g: any) => {
    const mIds = memberIdsByGroup[g.id] || [];
    const mIdSet = new Set(mIds);

    const members = mIds.map((uid) => {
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

    // Strictly filter transactions where BOTH participants are in THIS specific group
    const scopedTxs = allGroupTxs.filter(
      (tx: any) => mIdSet.has(tx.payer_id) && mIdSet.has(tx.payee_id)
    );

    const optimization = optimizeGroupDebts(members, scopedTxs);

    return {
      id: g.id,
      name: g.name,
      createdBy: g.created_by,
      createdAt: g.created_at,
      members: optimization.membersWithBalances,
      optimizedTransfers: optimization.optimizedTransfers,
      originalTransferCount: optimization.originalTransferCount,
      transfersSaved: optimization.transfersSaved,
      isAllSettled: optimization.isAllSettled,
    };
  });

  return { groups: summaries, groupsSchemaError: null };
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

  const uniqueMemberIds = Array.from(
    new Set([params.creatorId, ...params.memberFriendIds.filter(Boolean)])
  );

  if (uniqueMemberIds.length < 2) {
    return { error: { message: 'Please select at least 1 accepted friend for the group.' } };
  }

  // 1. Insert the group (RLS checks auth.uid() = created_by)
  const { data: createdGroup, error: groupErr } = await supabase
    .from('groups')
    .insert([{ name: trimmedName, created_by: params.creatorId }])
    .select('id, name, created_by, created_at')
    .single();

  if (groupErr || !createdGroup) {
    return { error: groupErr || { message: 'Could not create group.' } };
  }

  // 2. Insert all members (RLS checks creator & accepted friendship for each member)
  const rowsToInsert = uniqueMemberIds.map((uid) => ({
    group_id: createdGroup.id,
    user_id: uid,
  }));

  const { error: membersErr } = await supabase.from('group_members').insert(rowsToInsert);

  if (membersErr) {
    // Rollback group if member insertion failed
    await supabase.from('groups').delete().eq('id', createdGroup.id);
    return { error: membersErr };
  }

  return { error: null, group: createdGroup };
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
  return await supabase.from('transactions').update({ status: 'confirmed' }).eq('id', txId);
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
  // Enforce that an ACCEPTED friendship exists between both accounts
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
    },
  ]);

  if (error) {
    return { error };
  }

  return { error: null };
};

export const createSettlementTransaction = async (params: {
  payerId: string;
  payeeId: string;
  amount: number;
  description?: string;
}) => {
  return await supabase.from('transactions').insert([
    {
      payer_id: params.payerId,
      payee_id: params.payeeId,
      amount: params.amount,
      description: params.description || 'Settled Up 🎉',
      status: 'completed',
    },
  ]);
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

export const sendFriendRequestByCode = async (params: {
  myUserId?: string | null;
  user?: UserProfile;
  myFriendCode?: string;
  formattedCode: string;
}) => {
  // 1. Resolve current user ID from props or live Supabase session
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

  // 2. Ensure own profile row exists in public.users (strict RLS: auth.uid() = id)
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

  // 3. Look up user via secure RLS-safe RPC function (prevents scraping all users)
  const searchParam = rawSearchInput.includes('@') ? rawSearchInput.toLowerCase() : targetCore;
  const { data: rpcRows, error: rpcError } = await supabase.rpc('lookup_user_by_friend_code', {
    search_code: searchParam,
  });

  if (rpcError) {
    if (isMissingSchemaError(rpcError.message)) {
      return {
        status: 'missing_table' as const,
        message:
          'The secure lookup_user_by_friend_code function was not found in Supabase. Please run the RLS Setup SQL in your Supabase SQL Editor.',
      };
    }
    return { status: 'error' as const, message: rpcError.message };
  }

  const matchedFriend =
    Array.isArray(rpcRows) && rpcRows.length > 0
      ? (rpcRows[0] as { id: string; name: string; email: string; friend_code: string })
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

  // 4. Check existing friendship or pending request in either direction
  const { data: existingRows, error: checkErr } = await supabase
    .from('friendships')
    .select('id, user_id, friend_id, status')
    .or(
      `and(user_id.eq.${currentUserId},friend_id.eq.${matchedFriend.id}),and(user_id.eq.${matchedFriend.id},friend_id.eq.${currentUserId})`
    );

  if (checkErr) {
    if (isMissingSchemaError(checkErr.message)) {
      return {
        status: 'missing_table' as const,
        message:
          'The public.friendships table was not found in Supabase. Please run the RLS Setup SQL in your Supabase SQL Editor.',
      };
    }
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

    // If the other person already sent YOU a pending request, accept it automatically
    if (existing.user_id === matchedFriend.id && existing.friend_id === currentUserId) {
      const { error: acceptErr } = await supabase
        .from('friendships')
        .update({ status: 'accepted' })
        .eq('id', existing.id);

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

  // 5. Insert a new PENDING friend request (strict RLS checks auth.uid() = user_id & status = 'pending')
  const { error: insertError } = await supabase.from('friendships').insert([
    {
      user_id: currentUserId,
      friend_id: matchedFriend.id,
      status: 'pending',
    },
  ]);

  if (insertError) {
    if (isMissingSchemaError(insertError.message)) {
      return {
        status: 'missing_table' as const,
        message:
          'The public.friendships table was not found in Supabase. Please run the RLS Setup SQL in your Supabase SQL Editor.',
      };
    }
    return { status: 'error' as const, message: insertError.message };
  }

  return {
    status: 'request_sent' as const,
    friendName: matchedFriend.name,
    message: `Friend request sent to ${matchedFriend.name}! They can now accept or decline it in their Friends tab.`,
  };
};

export const acceptFriendRequest = async (friendshipId: string) => {
  return await supabase
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId);
};

export const declineOrCancelFriendRequest = async (friendshipId: string) => {
  return await supabase.from('friendships').delete().eq('id', friendshipId);
};
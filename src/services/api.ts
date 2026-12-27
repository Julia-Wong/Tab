import { FriendRequestItem, UserProfile } from '../types/models';
import {
  buildTransactionsAndSummaries,
  formatFriendCodeDisplay,
  getAvatarColor,
  getInitials,
  normalizeFriendCodeCore,
} from '../utils/formatters';
import { supabase } from './supabase';

export const FRIENDSHIPS_SETUP_SQL = `create table if not exists public.friendships (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  friend_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz default now(),
  unique(user_id, friend_id)
);

alter table public.friendships
  add column if not exists status text not null default 'pending';

alter table public.users disable row level security;
alter table public.friendships disable row level security;
alter table public.transactions disable row level security;

grant usage on schema public to anon, authenticated;
grant all on table public.users to anon, authenticated;
grant all on table public.friendships to anon, authenticated;
grant all on table public.transactions to anon, authenticated;

notify pgrst, 'reload schema';`;

const isMissingFriendshipsTableError = (errorMessage?: string): boolean => {
  if (!errorMessage) return false;
  const lower = errorMessage.toLowerCase();
  return (
    (lower.includes('friendships') &&
      (lower.includes('schema cache') ||
        lower.includes('does not exist') ||
        lower.includes('could not find'))) ||
    (lower.includes('column') && lower.includes('status'))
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
    if (isMissingFriendshipsTableError(friendsErr.message)) {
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
  // Enforce that an ACCEPTED friendship exists between both accounts before logging any transaction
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
}) => {
  return await supabase.from('transactions').insert([
    {
      payer_id: params.payerId,
      payee_id: params.payeeId,
      amount: params.amount,
      description: 'Settled Up 🎉',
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

  // 2. Ensure current user exists in public.users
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

  // Prevent adding yourself
  const myOwnCore = normalizeFriendCodeCore(
    myRow?.friend_code || params.myFriendCode || params.user?.friend_code || ''
  );
  if (myOwnCore && targetCore === myOwnCore) {
    return {
      status: 'self' as const,
      message: "You can't send a friend request to yourself.",
    };
  }

  let matchedFriend: { id: string; name: string; email: string; friend_code: string } | null =
    null;

  // Strategy A: Try RPC function if created
  const { data: rpcRows, error: rpcError } = await supabase.rpc('lookup_user_by_friend_code', {
    search_code: targetCore,
  });

  if (!rpcError && Array.isArray(rpcRows) && rpcRows.length > 0) {
    matchedFriend = rpcRows[0];
  }

  // Strategy B: Query visible users in public.users and match by Friend Code, Email, or Name
  if (!matchedFriend) {
    const { data: allVisibleUsers, error: scanError } = await supabase
      .from('users')
      .select('id, name, email, friend_code');

    if (scanError) {
      return {
        status: 'error' as const,
        message: `Database query failed: ${scanError.message}`,
      };
    }

    if (allVisibleUsers && allVisibleUsers.length > 0) {
      for (const u of allVisibleUsers) {
        if (!u.friend_code) {
          const generated = deriveCodeFromId(u.id);
          u.friend_code = generated;
          await supabase.from('users').update({ friend_code: generated }).eq('id', u.id);
        }
      }

      const lowerRaw = rawSearchInput.replace(/^#/, '').trim().toLowerCase();

      const found = allVisibleUsers.find((u: any) => {
        const userCodeCore = normalizeFriendCodeCore(u.friend_code);
        const derivedCore = normalizeFriendCodeCore(deriveCodeFromId(u.id));
        const userEmail = (u.email || '').trim().toLowerCase();
        const userName = (u.name || '').trim().toLowerCase();

        return (
          (targetCore && userCodeCore === targetCore) ||
          (targetCore && derivedCore === targetCore) ||
          (lowerRaw && userEmail === lowerRaw) ||
          (lowerRaw && userName === lowerRaw)
        );
      });

      if (found) {
        matchedFriend = found;
      } else {
        const otherUsers = allVisibleUsers.filter((u: any) => u.id !== currentUserId);
        if (otherUsers.length === 0) {
          return {
            status: 'missing_table' as const,
            message:
              'Supabase Row Level Security (RLS) is hiding other accounts in public.users. Tap "Copy Setup SQL" and run it in your Supabase SQL Editor.',
          };
        }
      }
    } else {
      return {
        status: 'missing_table' as const,
        message:
          'Supabase returned 0 rows from public.users. Tap "Copy Setup SQL" and run it in your Supabase SQL Editor.',
      };
    }
  }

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

  // 3. Check existing friendship or pending request in either direction
  const { data: existingRows, error: checkErr } = await supabase
    .from('friendships')
    .select('id, user_id, friend_id, status')
    .or(
      `and(user_id.eq.${currentUserId},friend_id.eq.${matchedFriend.id}),and(user_id.eq.${matchedFriend.id},friend_id.eq.${currentUserId})`
    );

  if (checkErr) {
    if (isMissingFriendshipsTableError(checkErr.message)) {
      return {
        status: 'missing_table' as const,
        message:
          'The public.friendships table (or its status column) was not found in your Supabase schema cache.\n\nTap "Copy Setup SQL", paste it into Supabase -> SQL Editor, and click Run.',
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

  // 4. Insert a new PENDING friend request
  const { error: insertError } = await supabase
    .from('friendships')
    .insert([
      {
        user_id: currentUserId,
        friend_id: matchedFriend.id,
        status: 'pending',
      },
    ]);

  if (insertError) {
    if (isMissingFriendshipsTableError(insertError.message)) {
      return {
        status: 'missing_table' as const,
        message:
          'The public.friendships table (or its status column) was not found in your Supabase schema cache.\n\nTap "Copy Setup SQL", paste it into Supabase -> SQL Editor, and click Run.',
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
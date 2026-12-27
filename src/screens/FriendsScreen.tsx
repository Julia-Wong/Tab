import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import CreateGroupModal from '../components/CreateGroupModal';
import GroupDetailModal from '../components/GroupDetailModal';
import { fetchUserFriendCode, sendFriendRequestByCode } from '../services/api';
import { supabase } from '../services/supabase';
import {
  FriendRequestItem,
  FriendSummary,
  GroupInviteItem,
  GroupSummary,
  OptimizedTransfer,
} from '../types/models';
import { showAlert } from '../utils/alert';
import { formatFriendCodeDisplay, normalizeFriendCodeCore } from '../utils/formatters';

export default function FriendsScreen({
  onNavigate,
  user,
  friends = [],
  groups = [],
  groupInvites = [],
  incomingFriendRequests = [],
  outgoingFriendRequests = [],
  schemaError = null,
  isRefreshing = false,
  onRefresh,
  onFriendsUpdated,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onAcceptGroupInvite,
  onDeclineGroupInvite,
  onCreateGroup,
  onDeleteGroup,
  onLeaveGroup,
  onSettleGroupTransfer,
}: any) {
  const [segment, setSegment] = useState<'friends' | 'groups'>('friends');
  const [myUserId, setMyUserId] = useState<string | null>(user?.id || null);
  const [myFriendCode, setMyFriendCode] = useState<string>(
    formatFriendCodeDisplay(user?.friend_code || '')
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [addCode, setAddCode] = useState('');
  const [isSendingRequest, setIsSendingRequest] = useState(false);

  const [createGroupVisible, setCreateGroupVisible] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const selectedGroup: GroupSummary | null =
    groups.find((g: GroupSummary) => g.id === selectedGroupId) || null;

  const loadOwnCode = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const uid = user?.id || session?.user?.id;
    if (!uid) return;

    setMyUserId(uid);

    const dbCode = await fetchUserFriendCode(uid);
    if (dbCode) {
      setMyFriendCode(dbCode);
    }
  }, [user]);

  useEffect(() => {
    if (user?.id) {
      setMyUserId(user.id);
    }
    if (user?.friend_code) {
      setMyFriendCode(formatFriendCodeDisplay(user.friend_code));
    }
    loadOwnCode();
  }, [user, loadOwnCode]);

  const handleCopyCode = async () => {
    if (!myFriendCode) return;
    try {
      await Clipboard.setStringAsync(myFriendCode);
      showAlert('Copied!', `Copied ${myFriendCode} to clipboard.`);
    } catch {
      showAlert('Error', 'Could not copy your friend code.');
    }
  };

  const cleanInputCore = normalizeFriendCodeCore(addCode);
  const canSubmitRequest = cleanInputCore.length >= 2 && !isSendingRequest;

  const handleSendFriendRequest = async () => {
    if (!canSubmitRequest) return;

    setIsSendingRequest(true);
    try {
      const result = await sendFriendRequestByCode({
        myUserId,
        user,
        myFriendCode,
        formattedCode: addCode.trim(),
      });

      if (result.status === 'missing_table') {
        showAlert('Supabase SQL Setup Needed', result.message);
      } else if (result.status === 'error') {
        showAlert('Could Not Send Request', result.message);
      } else if (result.status === 'not_found') {
        showAlert('Account Not Found', result.message);
      } else if (result.status === 'self') {
        showAlert('Oops!', result.message);
      } else if (result.status === 'already_friends') {
        showAlert('Already Friends', result.message);
        setAddCode('');
        if (onFriendsUpdated) await onFriendsUpdated();
      } else if (result.status === 'already_sent') {
        showAlert('Request Pending', result.message);
        setAddCode('');
        if (onFriendsUpdated) await onFriendsUpdated();
      } else if (result.status === 'auto_accepted') {
        showAlert('Friend Added!', result.message);
        setAddCode('');
        if (onFriendsUpdated) await onFriendsUpdated();
      } else if (result.status === 'request_sent') {
        showAlert('Friend Request Sent!', result.message);
        setAddCode('');
        if (onFriendsUpdated) await onFriendsUpdated();
      }
    } finally {
      setIsSendingRequest(false);
    }
  };

  const filteredFriends = friends.filter((friend: FriendSummary) => {
    const search = searchQuery.trim().toLowerCase();
    if (!search) return true;
    return (
      (friend.name || '').toLowerCase().includes(search) ||
      (friend.handle || '').toLowerCase().includes(search) ||
      (friend.code || '').toLowerCase().includes(search)
    );
  });

  const filteredGroups = groups.filter((g: GroupSummary) => {
    const search = searchQuery.trim().toLowerCase();
    if (!search) return true;
    return g.name.toLowerCase().includes(search);
  });

  return (
    <>
      <ScrollView
        style={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => onRefresh && onRefresh()}
            tintColor="#6b4eff"
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>Friends & Groups</Text>
              <Text style={styles.subtitle}>Connect with friends & optimize group settle-ups</Text>
            </View>
            <TouchableOpacity
              style={styles.refreshBtn}
              onPress={() => onRefresh && onRefresh()}
              disabled={isRefreshing}
            >
              <Ionicons name="refresh" size={20} color="#6b4eff" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.segmentContainer}>
          <TouchableOpacity
            style={[styles.segmentBtn, segment === 'friends' && styles.segmentBtnActive]}
            onPress={() => setSegment('friends')}
          >
            <Text style={[styles.segmentText, segment === 'friends' && styles.segmentTextActive]}>
              Friends ({friends.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentBtn, segment === 'groups' && styles.segmentBtnActive]}
            onPress={() => setSegment('groups')}
          >
            <Text style={[styles.segmentText, segment === 'groups' && styles.segmentTextActive]}>
              Groups ({groups.length}
              {groupInvites.length > 0 ? ` · ${groupInvites.length} new` : ''})
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color="#b0b0b0" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder={
              segment === 'friends' ? 'Search your friends...' : 'Search your groups...'
            }
            placeholderTextColor="#b0b0b0"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        <View style={styles.content}>
          {schemaError && (
            <View style={styles.schemaWarningCard}>
              <Text style={styles.schemaWarningTitle}>Supabase SQL Update Needed</Text>
              <Text style={styles.schemaWarningText}>
                Database function or column missing ({schemaError}). Run the Security Migration SQL
                in your Supabase SQL Editor, then tap Refresh.
              </Text>
            </View>
          )}

          {segment === 'friends' ? (
            <>
              <View style={styles.codeCard}>
                <View style={styles.codeHeaderRow}>
                  <View>
                    <Text style={styles.codeLabel}>YOUR FRIEND CODE</Text>
                    <Text style={styles.codeValue}>{myFriendCode || 'Loading...'}</Text>
                  </View>
                  <TouchableOpacity style={styles.copyBtn} onPress={handleCopyCode}>
                    <Ionicons name="copy-outline" size={20} color="white" />
                  </TouchableOpacity>
                </View>
                <Text style={styles.codeFooter}>
                  Share this code so friends can send you a request
                </Text>
              </View>

              <View style={styles.addSection}>
                <Text style={styles.sectionLabel}>SEND A FRIEND REQUEST</Text>
                <View style={styles.addRow}>
                  <TextInput
                    style={styles.addInput}
                    placeholder="Enter friend code (e.g. #A1B2C3) or email"
                    placeholderTextColor="#b0b0b0"
                    value={addCode}
                    onChangeText={setAddCode}
                    autoCapitalize="none"
                    autoCorrect={false}
                    onSubmitEditing={handleSendFriendRequest}
                  />
                  <TouchableOpacity
                    style={[
                      styles.addBtn,
                      { backgroundColor: canSubmitRequest ? '#6b4eff' : '#cbbaf5' },
                    ]}
                    onPress={handleSendFriendRequest}
                    disabled={!canSubmitRequest}
                  >
                    <Text style={styles.addBtnText}>{isSendingRequest ? '...' : 'Send'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {incomingFriendRequests.length > 0 && (
                <View style={styles.requestsSection}>
                  <Text style={styles.sectionLabel}>
                    RECEIVED REQUESTS ({incomingFriendRequests.length})
                  </Text>
                  <View style={styles.friendsList}>
                    {incomingFriendRequests.map((req: FriendRequestItem) => (
                      <View key={req.friendshipId} style={styles.friendItem}>
                        <View style={[styles.avatar, { backgroundColor: req.color || '#6b4eff' }]}>
                          <Text style={styles.avatarText}>{req.initials}</Text>
                        </View>
                        <View style={styles.friendInfo}>
                          <Text style={styles.friendName}>{req.name}</Text>
                          <Text style={styles.friendHandle}>{req.code}</Text>
                        </View>
                        <View style={styles.requestActionRow}>
                          <TouchableOpacity
                            style={styles.declineReqBtn}
                            onPress={() =>
                              onDeclineFriendRequest && onDeclineFriendRequest(req.friendshipId)
                            }
                          >
                            <Ionicons name="close" size={18} color="#dc3545" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.acceptReqBtn}
                            onPress={() =>
                              onAcceptFriendRequest &&
                              onAcceptFriendRequest(req.friendshipId, req.name)
                            }
                          >
                            <Text style={styles.acceptReqBtnText}>Accept</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {outgoingFriendRequests.length > 0 && (
                <View style={styles.requestsSection}>
                  <Text style={styles.sectionLabel}>
                    SENT REQUESTS ({outgoingFriendRequests.length})
                  </Text>
                  <View style={styles.friendsList}>
                    {outgoingFriendRequests.map((req: FriendRequestItem) => (
                      <View key={req.friendshipId} style={styles.friendItem}>
                        <View style={[styles.avatar, { backgroundColor: req.color || '#6b4eff' }]}>
                          <Text style={styles.avatarText}>{req.initials}</Text>
                        </View>
                        <View style={styles.friendInfo}>
                          <Text style={styles.friendName}>{req.name}</Text>
                          <Text style={styles.pendingStatusText}>Pending acceptance</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.cancelReqBtn}
                          onPress={() =>
                            onDeclineFriendRequest && onDeclineFriendRequest(req.friendshipId)
                          }
                        >
                          <Text style={styles.cancelReqBtnText}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.listSection}>
                <Text style={styles.sectionLabel}>YOUR FRIENDS ({filteredFriends.length})</Text>
                <View style={styles.friendsList}>
                  {filteredFriends.length === 0 ? (
                    <Text style={styles.emptyText}>
                      No friends yet. Send a friend request above and wait for them to accept!
                    </Text>
                  ) : (
                    filteredFriends.map((friend: FriendSummary) => (
                      <View key={friend.id} style={styles.friendItem}>
                        <View
                          style={[styles.avatar, { backgroundColor: friend.color || '#6b4eff' }]}
                        >
                          <Text style={styles.avatarText}>{friend.initials}</Text>
                        </View>
                        <View style={styles.friendInfo}>
                          <Text style={styles.friendName}>{friend.name}</Text>
                          <Text style={styles.friendHandle}>
                            {friend.code || friend.handle} ·{' '}
                            {friend.isSettled
                              ? 'Settled up'
                              : friend.isPositive
                              ? `Owes you $${friend.rawAmount.toFixed(2)}`
                              : `You owe $${friend.rawAmount.toFixed(2)}`}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.viewBtn}
                          onPress={() => onNavigate('History', { friend })}
                        >
                          <Text style={styles.viewBtnText}>View</Text>
                        </TouchableOpacity>
                      </View>
                    ))
                  )}
                </View>
              </View>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={styles.createGroupCard}
                onPress={() => setCreateGroupVisible(true)}
                activeOpacity={0.85}
              >
                <View style={styles.createGroupIcon}>
                  <Ionicons name="add" size={26} color="white" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.createGroupTitle}>Create a Friend Group</Text>
                  <Text style={styles.createGroupSub}>
                    Invite accepted friends to simplify e-transfers with our greedy algorithm
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#6b4eff" />
              </TouchableOpacity>

              {groupInvites.length > 0 && (
                <View style={styles.requestsSection}>
                  <Text style={styles.sectionLabel}>
                    GROUP INVITATIONS ({groupInvites.length})
                  </Text>
                  <View style={styles.friendsList}>
                    {groupInvites.map((inv: GroupInviteItem) => (
                      <View key={inv.groupId} style={styles.friendItem}>
                        <View style={[styles.avatar, { backgroundColor: inv.creatorColor }]}>
                          <Text style={styles.avatarText}>{inv.creatorInitials}</Text>
                        </View>
                        <View style={styles.friendInfo}>
                          <Text style={styles.friendName}>{inv.groupName}</Text>
                          <Text style={styles.friendHandle}>Invited by {inv.creatorName}</Text>
                        </View>
                        <View style={styles.requestActionRow}>
                          <TouchableOpacity
                            style={styles.declineReqBtn}
                            onPress={() =>
                              onDeclineGroupInvite && onDeclineGroupInvite(inv.groupId)
                            }
                          >
                            <Ionicons name="close" size={18} color="#dc3545" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.acceptReqBtn}
                            onPress={() =>
                              onAcceptGroupInvite &&
                              onAcceptGroupInvite(inv.groupId, inv.groupName)
                            }
                          >
                            <Text style={styles.acceptReqBtnText}>Join</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.listSection}>
                <Text style={styles.sectionLabel}>YOUR GROUPS ({filteredGroups.length})</Text>
                {filteredGroups.length === 0 ? (
                  <View style={styles.friendsList}>
                    <Text style={styles.emptyText}>
                      No friend groups yet. Tap "Create a Friend Group" above to invite accepted
                      friends and simplify debts!
                    </Text>
                  </View>
                ) : (
                  filteredGroups.map((group: GroupSummary) => (
                    <TouchableOpacity
                      key={group.id}
                      style={styles.groupCard}
                      onPress={() => setSelectedGroupId(group.id)}
                      activeOpacity={0.8}
                    >
                      <View style={styles.groupTopRow}>
                        <View style={styles.groupIconBox}>
                          <Ionicons name="people" size={22} color="#6b4eff" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.groupName}>{group.name}</Text>
                          <Text style={styles.groupMembersText}>
                            {group.members.map((m) => m.name.split(' ')[0]).join(', ')}
                            {group.pendingMembers.length > 0
                              ? ` (+${group.pendingMembers.length} invited)`
                              : ''}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color="#bbb" />
                      </View>

                      <View style={styles.groupFooterRow}>
                        {group.isAllSettled ? (
                          <View style={styles.groupSettledPill}>
                            <Ionicons name="checkmark-circle" size={14} color="#00C875" />
                            <Text style={styles.groupSettledText}>All settled up</Text>
                          </View>
                        ) : (
                          <View style={styles.groupOptimizePill}>
                            <Ionicons name="flash" size={14} color="#6b4eff" />
                            <Text style={styles.groupOptimizeText}>
                              {group.optimizedTransfers.length} optimized{' '}
                              {group.optimizedTransfers.length === 1 ? 'transfer' : 'transfers'}
                              {group.transfersSaved > 0
                                ? ` (saved ${group.transfersSaved}!)`
                                : ''}
                            </Text>
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            </>
          )}
        </View>
        <View style={styles.bottomSpacer} />
      </ScrollView>

      <CreateGroupModal
        visible={createGroupVisible}
        friends={friends}
        onClose={() => setCreateGroupVisible(false)}
        onCreateGroup={async (name, memberIds) => {
          if (!onCreateGroup) return false;
          return await onCreateGroup(name, memberIds);
        }}
      />

      <GroupDetailModal
        group={selectedGroup}
        currentUserId={myUserId || user?.id || ''}
        onClose={() => setSelectedGroupId(null)}
        onSettleTransfer={async (
          groupId: string,
          groupName: string,
          transfer: OptimizedTransfer
        ) => {
          if (!onSettleGroupTransfer) return { ok: false, error: 'Settle handler not connected.' };
          return await onSettleGroupTransfer(groupId, groupName, transfer);
        }}
        onDeleteGroup={async (groupId: string) => {
          if (!onDeleteGroup) return false;
          return await onDeleteGroup(groupId);
        }}
        onLeaveGroup={async (groupId: string) => {
          if (!onLeaveGroup) return false;
          return await onLeaveGroup(groupId);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 14 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f0efff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1a1a1a', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#999' },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: '#f1f2f6',
    marginHorizontal: 20,
    padding: 4,
    borderRadius: 14,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: 'white',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentText: { fontSize: 14, fontWeight: '600', color: '#777' },
  segmentTextActive: { color: '#6b4eff' },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f6f8',
    marginHorizontal: 20,
    paddingHorizontal: 15,
    borderRadius: 12,
    marginBottom: 20,
  },
  searchIcon: { marginRight: 10 },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: '#333' },
  content: {
    backgroundColor: '#f8f9fc',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 20,
    paddingTop: 24,
    minHeight: 600,
  },
  schemaWarningCard: {
    backgroundColor: '#FFF4E5',
    borderColor: '#FFD8A8',
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
  },
  schemaWarningTitle: { fontSize: 14, fontWeight: 'bold', color: '#B85C00', marginBottom: 6 },
  schemaWarningText: { fontSize: 13, color: '#8A4B08', lineHeight: 18 },
  codeCard: {
    backgroundColor: '#6b4eff',
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
    shadowColor: '#6b4eff',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  codeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  codeLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  codeValue: { color: 'white', fontSize: 32, fontWeight: 'bold' },
  copyBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  codeFooter: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  addSection: { marginBottom: 24 },
  requestsSection: { marginBottom: 24 },
  sectionLabel: {
    fontSize: 12,
    color: '#999',
    fontWeight: 'bold',
    marginBottom: 12,
    letterSpacing: 0.5,
  },
  addRow: { flexDirection: 'row', gap: 10 },
  addInput: {
    flex: 1,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#eee',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    color: '#333',
  },
  addBtn: {
    borderRadius: 16,
    paddingHorizontal: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: { color: 'white', fontWeight: 'bold', fontSize: 15 },
  listSection: { flex: 1 },
  friendsList: {
    backgroundColor: 'white',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 8,
    elevation: 1,
  },
  emptyText: {
    textAlign: 'center',
    color: '#999',
    paddingVertical: 20,
    fontSize: 14,
    lineHeight: 20,
  },
  friendItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
  },
  avatarText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
  friendInfo: { flex: 1 },
  friendName: { fontSize: 15, fontWeight: '600', color: '#333', marginBottom: 2 },
  friendHandle: { fontSize: 12, color: '#999' },
  pendingStatusText: { fontSize: 12, color: '#F5A623', fontWeight: '500' },
  requestActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  declineReqBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFEBEB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  acceptReqBtn: {
    backgroundColor: '#00C875',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  acceptReqBtnText: { color: 'white', fontWeight: 'bold', fontSize: 13 },
  cancelReqBtn: {
    backgroundColor: '#f5f6f8',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  cancelReqBtnText: { color: '#666', fontWeight: '600', fontSize: 13 },
  viewBtn: {
    backgroundColor: '#f0efff',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
  },
  viewBtnText: { color: '#6b4eff', fontWeight: '600', fontSize: 14 },
  createGroupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 18,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#E8E3FF',
    shadowColor: '#6b4eff',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  createGroupIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: '#6b4eff',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  createGroupTitle: { fontSize: 16, fontWeight: 'bold', color: '#1a1a1a', marginBottom: 3 },
  createGroupSub: { fontSize: 12, color: '#777', lineHeight: 17 },
  groupCard: {
    backgroundColor: 'white',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#f0f0f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 8,
    elevation: 1,
  },
  groupTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  groupIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F0EFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  groupName: { fontSize: 16, fontWeight: 'bold', color: '#1a1a1a', marginBottom: 2 },
  groupMembersText: { fontSize: 13, color: '#888' },
  groupFooterRow: { flexDirection: 'row', alignItems: 'center' },
  groupSettledPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFFFF4',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 5,
  },
  groupSettledText: { fontSize: 12, fontWeight: '600', color: '#00A86B' },
  groupOptimizePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F0FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 5,
  },
  groupOptimizeText: { fontSize: 12, fontWeight: '600', color: '#6b4eff' },
  bottomSpacer: { height: 100, backgroundColor: '#f8f9fc' },
});
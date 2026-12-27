import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  FRIENDSHIPS_SETUP_SQL,
  fetchUserFriendCode,
  sendFriendRequestByCode,
} from '../services/api';
import { supabase } from '../services/supabase';
import { FriendRequestItem, FriendSummary } from '../types/models';
import { formatFriendCodeDisplay, normalizeFriendCodeCore } from '../utils/formatters';

export default function FriendsScreen({
  onNavigate,
  user,
  friends = [],
  incomingFriendRequests = [],
  outgoingFriendRequests = [],
  schemaError = null,
  isRefreshing = false,
  onRefresh,
  onFriendsUpdated,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
}: any) {
  const [myUserId, setMyUserId] = useState<string | null>(user?.id || null);
  const [myFriendCode, setMyFriendCode] = useState<string>(
    formatFriendCodeDisplay(user?.friend_code || '')
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [addCode, setAddCode] = useState('');
  const [isSendingRequest, setIsSendingRequest] = useState(false);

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
      Alert.alert('Copied!', `Copied ${myFriendCode} to clipboard.`);
    } catch {
      Alert.alert('Error', 'Could not copy your friend code.');
    }
  };

  const handleCopySetupSql = async () => {
    try {
      await Clipboard.setStringAsync(FRIENDSHIPS_SETUP_SQL);
      Alert.alert(
        'Setup SQL Copied!',
        'Open supabase.com -> SQL Editor -> New Query, paste the SQL, and click Run.'
      );
    } catch {
      Alert.alert('Error', 'Could not copy SQL.');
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
        Alert.alert('Supabase Table Setup Required', result.message, [
          { text: 'Copy Setup SQL', onPress: handleCopySetupSql },
          { text: 'OK', style: 'cancel' },
        ]);
      } else if (result.status === 'error') {
        Alert.alert('Could Not Send Request', result.message);
      } else if (result.status === 'not_found') {
        Alert.alert('Account Not Found', result.message);
      } else if (result.status === 'self') {
        Alert.alert('Oops!', result.message);
      } else if (result.status === 'already_friends') {
        Alert.alert('Already Friends', result.message);
        setAddCode('');
        if (onFriendsUpdated) await onFriendsUpdated();
      } else if (result.status === 'already_sent') {
        Alert.alert('Request Pending', result.message);
        setAddCode('');
        if (onFriendsUpdated) await onFriendsUpdated();
      } else if (result.status === 'auto_accepted') {
        Alert.alert('Friend Added!', result.message);
        setAddCode('');
        if (onFriendsUpdated) await onFriendsUpdated();
      } else if (result.status === 'request_sent') {
        Alert.alert('Friend Request Sent!', result.message);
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

  return (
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
        <Text style={styles.title}>Friends</Text>
        <Text style={styles.subtitle}>Send requests & manage your friends</Text>
      </View>

      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#b0b0b0" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search your friends..."
          placeholderTextColor="#b0b0b0"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
      </View>

      <View style={styles.content}>
        {schemaError && (
          <View style={styles.schemaWarningCard}>
            <Text style={styles.schemaWarningTitle}>Supabase Setup Needed</Text>
            <Text style={styles.schemaWarningText}>
              public.friendships table was not found in Supabase's schema cache. Run the setup SQL
              in your Supabase SQL Editor, then pull down to refresh.
            </Text>
            <TouchableOpacity style={styles.copySqlBtn} onPress={handleCopySetupSql}>
              <Text style={styles.copySqlBtnText}>Copy Setup SQL</Text>
            </TouchableOpacity>
          </View>
        )}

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
          <Text style={styles.codeFooter}>Share this code so friends can send you a request</Text>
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
                    <Text style={styles.friendHandle}>{req.code || req.email}</Text>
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
                  <View style={[styles.avatar, { backgroundColor: friend.color || '#6b4eff' }]}>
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
      </View>
      <View style={styles.bottomSpacer} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 15 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1a1a1a', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#999' },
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
  schemaWarningText: { fontSize: 13, color: '#8A4B08', lineHeight: 18, marginBottom: 12 },
  copySqlBtn: {
    backgroundColor: '#B85C00',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  copySqlBtnText: { color: 'white', fontWeight: 'bold', fontSize: 13 },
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
  bottomSpacer: { height: 100, backgroundColor: '#f8f9fc' },
});
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { FriendSummary } from '../types/models';

interface CreateGroupModalProps {
  visible: boolean;
  friends: FriendSummary[];
  onClose: () => void;
  onCreateGroup: (name: string, memberFriendIds: string[]) => Promise<boolean>;
}

export default function CreateGroupModal({
  visible,
  friends,
  onClose,
  onCreateGroup,
}: CreateGroupModalProps) {
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);

  const toggleFriend = (friendId: string) => {
    setSelectedIds((prev) =>
      prev.includes(friendId) ? prev.filter((id) => id !== friendId) : [...prev, friendId]
    );
  };

  const canCreate = groupName.trim().length > 0 && selectedIds.length >= 1 && !isCreating;

  const handleSubmit = async () => {
    if (!canCreate) return;
    setIsCreating(true);
    try {
      const success = await onCreateGroup(groupName.trim(), selectedIds);
      if (success) {
        setGroupName('');
        setSelectedIds([]);
        onClose();
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleCancel = () => {
    setGroupName('');
    setSelectedIds([]);
    onClose();
  };

  return (
    <Modal animationType="slide" transparent={true} visible={visible} onRequestClose={handleCancel}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Create Friend Group</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={handleCancel}>
              <Ionicons name="close" size={20} color="#666" />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Group settle-up runs our greedy algorithm strictly among members of this group to
            minimize e-transfers.
          </Text>

          <Text style={styles.label}>GROUP NAME</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Ski Trip, Roommates, Friday Dinner"
            placeholderTextColor="#b0b0b0"
            value={groupName}
            onChangeText={setGroupName}
          />

          <Text style={styles.label}>
            SELECT FRIENDS ({selectedIds.length} selected · you are included automatically)
          </Text>

          {friends.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                You need accepted friends before creating a group. Add friends first!
              </Text>
            </View>
          ) : (
            <ScrollView style={styles.friendsScroll} showsVerticalScrollIndicator={false}>
              {friends.map((friend) => {
                const isChecked = selectedIds.includes(friend.friendId);
                return (
                  <TouchableOpacity
                    key={friend.friendId}
                    style={[styles.friendRow, isChecked && styles.friendRowSelected]}
                    onPress={() => toggleFriend(friend.friendId)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.avatar, { backgroundColor: friend.color || '#6b4eff' }]}>
                      <Text style={styles.avatarText}>{friend.initials}</Text>
                    </View>
                    <View style={styles.friendInfo}>
                      <Text style={styles.friendName}>{friend.name}</Text>
                      <Text style={styles.friendSub}>{friend.code || friend.handle}</Text>
                    </View>
                    <Ionicons
                      name={isChecked ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={isChecked ? '#6b4eff' : '#ccc'}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {selectedIds.length === 1 && (
            <Text style={styles.tipText}>
              Tip: Select 2 or more friends (3+ people total) to get multi-person transfer
              simplification!
            </Text>
          )}

          <TouchableOpacity
            style={[styles.createBtn, !canCreate && styles.createBtnDisabled]}
            onPress={handleSubmit}
            disabled={!canCreate}
          >
            <Text style={styles.createBtnText}>
              {isCreating ? 'Creating Group...' : 'Create Group'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: 'white',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: '85%',
    width: '100%',
    maxWidth: 480,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#1a1a1a' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  subtitle: { fontSize: 13, color: '#666', lineHeight: 19, marginBottom: 18 },
  label: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#999',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#f8f9fc',
    borderWidth: 1,
    borderColor: '#e6e8ef',
    borderRadius: 14,
    padding: 14,
    fontSize: 15,
    color: '#333',
    marginBottom: 18,
  },
  friendsScroll: { maxHeight: 240, marginBottom: 14 },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#f0f0f0',
    marginBottom: 10,
    backgroundColor: 'white',
  },
  friendRowSelected: {
    backgroundColor: '#F5F3FF',
    borderColor: '#D6CCFF',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: { color: 'white', fontWeight: 'bold', fontSize: 14 },
  friendInfo: { flex: 1 },
  friendName: { fontSize: 15, fontWeight: '600', color: '#333' },
  friendSub: { fontSize: 12, color: '#999' },
  emptyBox: {
    backgroundColor: '#f8f9fc',
    padding: 20,
    borderRadius: 16,
    marginBottom: 18,
  },
  emptyText: { color: '#999', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  tipText: { fontSize: 12, color: '#6b4eff', marginBottom: 14, textAlign: 'center' },
  createBtn: {
    backgroundColor: '#6b4eff',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 10,
  },
  createBtnDisabled: { backgroundColor: '#cbbaf5' },
  createBtnText: { color: 'white', fontSize: 16, fontWeight: 'bold' },
});
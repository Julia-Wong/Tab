import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GroupSummary, OptimizedTransfer } from '../types/models';

interface GroupDetailModalProps {
  group: GroupSummary | null;
  currentUserId: string;
  onClose: () => void;
  onSettleTransfer: (groupName: string, transfer: OptimizedTransfer) => Promise<boolean>;
  onDeleteGroup: (groupId: string) => Promise<boolean>;
  onLeaveGroup: (groupId: string) => Promise<boolean>;
}

export default function GroupDetailModal({
  group,
  currentUserId,
  onClose,
  onSettleTransfer,
  onDeleteGroup,
  onLeaveGroup,
}: GroupDetailModalProps) {
  const [settlingId, setSettlingId] = useState<string | null>(null);

  if (!group) return null;

  const isCreator = group.createdBy === currentUserId;

  const handleCopyEmail = async (email: string) => {
    if (!email) {
      Alert.alert('Unavailable', 'No email on file for this member.');
      return;
    }
    try {
      await Clipboard.setStringAsync(email);
      Alert.alert('Copied!', `E-Transfer email ${email} copied.`);
    } catch {
      Alert.alert('Error', 'Could not copy email.');
    }
  };

  const confirmSettle = (transfer: OptimizedTransfer) => {
    Alert.alert(
      'Confirm Optimized E-Transfer',
      `Mark $${transfer.amount.toFixed(2)} from ${transfer.fromUser.name} to ${transfer.toUser.name} as paid?\n\nThis records a completed settlement transaction in Supabase and updates the group balances.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Paid',
          onPress: async () => {
            setSettlingId(transfer.id);
            try {
              await onSettleTransfer(group.name, transfer);
            } finally {
              setSettlingId(null);
            }
          },
        },
      ]
    );
  };

  const confirmDeleteOrLeave = () => {
    Alert.alert(
      isCreator ? 'Delete Group' : 'Leave Group',
      isCreator
        ? `Delete "${group.name}"? Your transaction history will remain intact.`
        : `Leave "${group.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isCreator ? 'Delete' : 'Leave',
          style: 'destructive',
          onPress: async () => {
            const ok = isCreator
              ? await onDeleteGroup(group.id)
              : await onLeaveGroup(group.id);
            if (ok) onClose();
          },
        },
      ]
    );
  };

  return (
    <Modal animationType="slide" transparent={true} visible={!!group} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>{group.name}</Text>
              <Text style={styles.memberCount}>{group.members.length} members in this group</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color="#666" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Savings Banner */}
            {group.isAllSettled ? (
              <View style={styles.settledBanner}>
                <Ionicons name="checkmark-circle" size={22} color="#00C875" />
                <Text style={styles.settledBannerText}>
                  Everyone in {group.name} is completely settled up!
                </Text>
              </View>
            ) : (
              <View style={styles.optimizationBanner}>
                <Ionicons name="flash" size={20} color="#6b4eff" />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.optimizationTitle}>
                    Greedy Settle-Up Plan ({group.optimizedTransfers.length}{' '}
                    {group.optimizedTransfers.length === 1 ? 'transfer' : 'transfers'})
                  </Text>
                  <Text style={styles.optimizationSub}>
                    {group.transfersSaved > 0
                      ? `Reduced from ${group.originalTransferCount} debts to ${group.optimizedTransfers.length} e-transfer${group.optimizedTransfers.length === 1 ? '' : 's'} — saved ${group.transfersSaved}!`
                      : 'Already at the fewest possible e-transfers for this group.'}
                  </Text>
                </View>
              </View>
            )}

            {/* Optimized Transfers List */}
            {!group.isAllSettled && (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>OPTIMIZED E-TRANSFERS</Text>
                {group.optimizedTransfers.map((transfer) => {
                  const isParticipant =
                    transfer.fromUser.id === currentUserId ||
                    transfer.toUser.id === currentUserId;
                  const isBusy = settlingId === transfer.id;

                  return (
                    <View key={transfer.id} style={styles.transferCard}>
                      <View style={styles.transferTopRow}>
                        <View style={styles.transferPeople}>
                          <Text style={styles.transferText}>
                            <Text style={styles.boldName}>
                              {transfer.fromUser.id === currentUserId
                                ? 'You'
                                : transfer.fromUser.name}
                            </Text>
                            {'  →  '}
                            <Text style={styles.boldName}>
                              {transfer.toUser.id === currentUserId
                                ? 'You'
                                : transfer.toUser.name}
                            </Text>
                          </Text>
                          <TouchableOpacity
                            style={styles.emailCopyRow}
                            onPress={() => handleCopyEmail(transfer.toUser.email)}
                          >
                            <Text style={styles.transferEmail}>
                              E-Transfer to: {transfer.toUser.email || 'No email'}
                            </Text>
                            <Ionicons
                              name="copy-outline"
                              size={12}
                              color="#6b4eff"
                              style={{ marginLeft: 4 }}
                            />
                          </TouchableOpacity>
                        </View>
                        <Text style={styles.transferAmount}>${transfer.amount.toFixed(2)}</Text>
                      </View>

                      {isParticipant ? (
                        <TouchableOpacity
                          style={[styles.settleBtn, isBusy && { opacity: 0.6 }]}
                          onPress={() => confirmSettle(transfer)}
                          disabled={isBusy}
                        >
                          <Ionicons
                            name="checkmark-circle-outline"
                            size={16}
                            color="white"
                            style={{ marginRight: 6 }}
                          />
                          <Text style={styles.settleBtnText}>
                            {isBusy ? 'Recording...' : 'Mark Paid'}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.otherMembersTag}>
                          <Text style={styles.otherMembersTagText}>
                            Transfer between other group members
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {/* Group Member Net Balances */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>GROUP NET BALANCES</Text>
              <View style={styles.membersCard}>
                {group.members.map((member) => {
                  const isZero = Math.abs(member.netBalance) < 0.01;
                  const isPos = member.netBalance > 0;
                  return (
                    <View key={member.id} style={styles.memberRow}>
                      <View style={[styles.avatar, { backgroundColor: member.color }]}>
                        <Text style={styles.avatarText}>{member.initials}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberName}>
                          {member.name} {member.id === currentUserId ? '(You)' : ''}
                        </Text>
                        <Text style={styles.memberCode}>{member.code}</Text>
                      </View>
                      <Text
                        style={[
                          styles.memberBalance,
                          isZero
                            ? { color: '#999' }
                            : isPos
                            ? { color: '#28a745' }
                            : { color: '#dc3545' },
                        ]}
                      >
                        {isZero
                          ? '$0.00'
                          : `${isPos ? '+' : '-'}$${Math.abs(member.netBalance).toFixed(2)}`}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            <TouchableOpacity style={styles.dangerBtn} onPress={confirmDeleteOrLeave}>
              <Ionicons
                name={isCreator ? 'trash-outline' : 'exit-outline'}
                size={18}
                color="#dc3545"
                style={{ marginRight: 6 }}
              />
              <Text style={styles.dangerBtnText}>
                {isCreator ? 'Delete Group' : 'Leave Group'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: '#f8f9fc',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalTitle: { fontSize: 22, fontWeight: 'bold', color: '#1a1a1a' },
  memberCount: { fontSize: 13, color: '#888', marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#eceef5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  settledBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFFFF4',
    borderWidth: 1,
    borderColor: '#D4F5E1',
    padding: 16,
    borderRadius: 16,
    marginBottom: 20,
    gap: 10,
  },
  settledBannerText: { flex: 1, fontSize: 14, color: '#177245', fontWeight: '600' },
  optimizationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F2EFFF',
    borderWidth: 1,
    borderColor: '#DFD6FF',
    padding: 16,
    borderRadius: 16,
    marginBottom: 20,
  },
  optimizationTitle: { fontSize: 15, fontWeight: 'bold', color: '#4B2EDB', marginBottom: 3 },
  optimizationSub: { fontSize: 12, color: '#6b4eff', lineHeight: 17 },
  section: { marginBottom: 22 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#999',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  transferCard: {
    backgroundColor: 'white',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#eee',
  },
  transferTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  transferPeople: { flex: 1, paddingRight: 10 },
  transferText: { fontSize: 15, color: '#333', marginBottom: 4 },
  boldName: { fontWeight: 'bold', color: '#1a1a1a' },
  emailCopyRow: { flexDirection: 'row', alignItems: 'center' },
  transferEmail: { fontSize: 12, color: '#6b4eff' },
  transferAmount: { fontSize: 18, fontWeight: 'bold', color: '#6b4eff' },
  settleBtn: {
    flexDirection: 'row',
    backgroundColor: '#00C875',
    paddingVertical: 10,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settleBtnText: { color: 'white', fontWeight: 'bold', fontSize: 14 },
  otherMembersTag: {
    backgroundColor: '#f5f6f8',
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  otherMembersTagText: { color: '#888', fontSize: 12 },
  membersCard: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#eee',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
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
  memberName: { fontSize: 15, fontWeight: '600', color: '#333' },
  memberCode: { fontSize: 12, color: '#999' },
  memberBalance: { fontSize: 15, fontWeight: 'bold' },
  dangerBtn: {
    flexDirection: 'row',
    backgroundColor: '#FFEBEB',
    paddingVertical: 14,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  dangerBtnText: { color: '#dc3545', fontWeight: 'bold', fontSize: 14 },
});
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GroupSummary, OptimizedTransfer } from '../types/models';

interface GroupDetailModalProps {
  group: GroupSummary | null;
  currentUserId: string;
  onClose: () => void;
  onSettleTransfer: (
    groupId: string,
    groupName: string,
    transfer: OptimizedTransfer
  ) => Promise<boolean | { ok: boolean; status?: 'completed' | 'pending'; error?: string }>;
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
  const [confirmingTransferId, setConfirmingTransferId] = useState<string | null>(null);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [confirmingDanger, setConfirmingDanger] = useState(false);
  const [isProcessingDanger, setIsProcessingDanger] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setConfirmingTransferId(null);
    setSettlingId(null);
    setConfirmingDanger(false);
    setIsProcessingDanger(false);
    setStatusBanner(null);
  }, [group?.id]);

  if (!group) return null;

  const isCreator = group.createdBy === currentUserId;

  const handleCopyEmail = async (email: string) => {
    if (!email) {
      setStatusBanner({ type: 'error', text: 'No email address on file for this member.' });
      return;
    }
    try {
      await Clipboard.setStringAsync(email);
      setStatusBanner({ type: 'success', text: `Copied E-Transfer email: ${email}` });
    } catch {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(email);
          setStatusBanner({ type: 'success', text: `Copied E-Transfer email: ${email}` });
          return;
        } catch {
          // Fall through
        }
      }
      setStatusBanner({ type: 'error', text: 'Could not copy email to clipboard.' });
    }
  };

  const handleExecuteSettle = async (transfer: OptimizedTransfer) => {
    if (settlingId) return;
    setSettlingId(transfer.id);
    setStatusBanner(null);

    try {
      const rawResult = await onSettleTransfer(group.id, group.name, transfer);
      const ok = typeof rawResult === 'boolean' ? rawResult : Boolean(rawResult?.ok);
      const resultStatus =
        typeof rawResult === 'object' && rawResult !== null ? rawResult.status : 'completed';
      const errorMsg =
        typeof rawResult === 'object' && rawResult !== null ? rawResult.error : undefined;

      if (ok) {
        setConfirmingTransferId(null);
        setStatusBanner({
          type: 'success',
          text:
            resultStatus === 'pending'
              ? `Payment marked sent! Waiting for ${transfer.toUser.name} to confirm receipt.`
              : `Recorded $${transfer.amount.toFixed(2)} received from ${transfer.fromUser.name}!`,
        });
      } else {
        setStatusBanner({
          type: 'error',
          text: errorMsg || 'Could not record payment. Check your Supabase SQL setup.',
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unexpected error while recording payment.',
      });
    } finally {
      setSettlingId(null);
    }
  };

  const handleExecuteDanger = async () => {
    if (isProcessingDanger) return;
    setIsProcessingDanger(true);
    setStatusBanner(null);

    try {
      const ok = isCreator ? await onDeleteGroup(group.id) : await onLeaveGroup(group.id);
      if (ok) {
        setConfirmingDanger(false);
        onClose();
      } else {
        setStatusBanner({
          type: 'error',
          text: isCreator ? 'Could not delete group.' : 'Could not leave group.',
        });
      }
    } finally {
      setIsProcessingDanger(false);
    }
  };

  return (
    <Modal animationType="slide" transparent={true} visible={!!group} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>{group.name}</Text>
              <Text style={styles.memberCount}>
                {group.members.length} accepted {group.members.length === 1 ? 'member' : 'members'}
                {group.pendingMembers.length > 0
                  ? ` · ${group.pendingMembers.length} pending`
                  : ''}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color="#666" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {statusBanner && (
              <View
                style={[
                  styles.statusBanner,
                  statusBanner.type === 'error'
                    ? styles.statusBannerError
                    : styles.statusBannerSuccess,
                ]}
              >
                <Ionicons
                  name={
                    statusBanner.type === 'error'
                      ? 'alert-circle-outline'
                      : 'checkmark-circle-outline'
                  }
                  size={18}
                  color={statusBanner.type === 'error' ? '#dc3545' : '#00A86B'}
                  style={{ marginRight: 8 }}
                />
                <Text
                  style={[
                    styles.statusBannerText,
                    { color: statusBanner.type === 'error' ? '#b02a37' : '#177245' },
                  ]}
                >
                  {statusBanner.text}
                </Text>
              </View>
            )}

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

            {!group.isAllSettled && (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>OPTIMIZED E-TRANSFERS</Text>
                {group.optimizedTransfers.map((transfer) => {
                  const isReceiver = transfer.toUser.id === currentUserId;
                  const isPayer = transfer.fromUser.id === currentUserId;
                  const isParticipant = isReceiver || isPayer;
                  const isConfirming = confirmingTransferId === transfer.id;
                  const isBusy = settlingId === transfer.id;

                  return (
                    <View key={transfer.id} style={styles.transferCard}>
                      <View style={styles.transferTopRow}>
                        <View style={styles.transferPeople}>
                          <Text style={styles.transferText}>
                            <Text style={styles.boldName}>
                              {isPayer ? 'You' : transfer.fromUser.name}
                            </Text>
                            {'  →  '}
                            <Text style={styles.boldName}>
                              {isReceiver ? 'You' : transfer.toUser.name}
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
                        isConfirming ? (
                          <View style={styles.inlineConfirmBox}>
                            <Text style={styles.inlineConfirmText}>
                              {isReceiver
                                ? `Confirm you received $${transfer.amount.toFixed(2)} from ${transfer.fromUser.name.split(' ')[0]}?`
                                : `Mark $${transfer.amount.toFixed(2)} sent to ${transfer.toUser.name.split(' ')[0]}? They will confirm receipt.`}
                            </Text>
                            <View style={styles.inlineConfirmRow}>
                              <TouchableOpacity
                                style={styles.inlineCancelBtn}
                                onPress={() => setConfirmingTransferId(null)}
                                disabled={isBusy}
                              >
                                <Text style={styles.inlineCancelText}>Cancel</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.inlineConfirmBtn, isBusy && { opacity: 0.6 }]}
                                onPress={() => handleExecuteSettle(transfer)}
                                disabled={isBusy}
                              >
                                <Ionicons
                                  name="checkmark-circle-outline"
                                  size={16}
                                  color="white"
                                  style={{ marginRight: 5 }}
                                />
                                <Text style={styles.inlineConfirmBtnText}>
                                  {isBusy
                                    ? 'Recording...'
                                    : isReceiver
                                    ? 'Confirm Received'
                                    : 'Confirm Sent'}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ) : (
                          <TouchableOpacity
                            style={styles.settleBtn}
                            onPress={() => {
                              setStatusBanner(null);
                              setConfirmingTransferId(transfer.id);
                            }}
                          >
                            <Ionicons
                              name="checkmark-circle-outline"
                              size={16}
                              color="white"
                              style={{ marginRight: 6 }}
                            />
                            <Text style={styles.settleBtnText}>
                              {isReceiver
                                ? `Confirm Received · $${transfer.amount.toFixed(2)}`
                                : `I Sent Payment · $${transfer.amount.toFixed(2)}`}
                            </Text>
                          </TouchableOpacity>
                        )
                      ) : (
                        <View style={styles.otherMembersTag}>
                          <Text style={styles.otherMembersTagText}>
                            Only {transfer.fromUser.name.split(' ')[0]} or{' '}
                            {transfer.toUser.name.split(' ')[0]} can mark this transfer paid
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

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

            {group.pendingMembers.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>AWAITING INVITE ACCEPTANCE</Text>
                <View style={styles.membersCard}>
                  {group.pendingMembers.map((member) => (
                    <View key={member.id} style={styles.memberRow}>
                      <View style={[styles.avatar, { backgroundColor: member.color, opacity: 0.7 }]}>
                        <Text style={styles.avatarText}>{member.initials}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberName}>{member.name}</Text>
                        <Text style={styles.pendingInviteNote}>Invited · not included yet</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {confirmingDanger ? (
              <View style={styles.dangerConfirmBox}>
                <Text style={styles.dangerConfirmText}>
                  {isCreator
                    ? `Delete "${group.name}"? Transaction history stays intact.`
                    : `Leave "${group.name}"?`}
                </Text>
                <View style={styles.inlineConfirmRow}>
                  <TouchableOpacity
                    style={styles.inlineCancelBtn}
                    onPress={() => setConfirmingDanger(false)}
                    disabled={isProcessingDanger}
                  >
                    <Text style={styles.inlineCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.dangerConfirmBtn, isProcessingDanger && { opacity: 0.6 }]}
                    onPress={handleExecuteDanger}
                    disabled={isProcessingDanger}
                  >
                    <Text style={styles.dangerConfirmBtnText}>
                      {isProcessingDanger
                        ? 'Working...'
                        : isCreator
                        ? 'Yes, Delete'
                        : 'Yes, Leave'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.dangerBtn}
                onPress={() => setConfirmingDanger(true)}
              >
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
            )}
          </ScrollView>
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
    backgroundColor: '#f8f9fc',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: '88%',
    width: '100%',
    maxWidth: 480,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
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
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
    borderWidth: 1,
  },
  statusBannerSuccess: { backgroundColor: '#EFFFF4', borderColor: '#B8ECC8' },
  statusBannerError: { backgroundColor: '#FFEBEB', borderColor: '#FFC9C9' },
  statusBannerText: { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },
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
    paddingVertical: 11,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settleBtnText: { color: 'white', fontWeight: 'bold', fontSize: 14 },
  inlineConfirmBox: {
    backgroundColor: '#F5F8FF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#DCE7FF',
  },
  inlineConfirmText: {
    fontSize: 13,
    color: '#234075',
    fontWeight: '600',
    marginBottom: 10,
    textAlign: 'center',
  },
  inlineConfirmRow: {
    flexDirection: 'row',
    gap: 10,
  },
  inlineCancelBtn: {
    flex: 1,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#ddd',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  inlineCancelText: { color: '#555', fontWeight: '600', fontSize: 13 },
  inlineConfirmBtn: {
    flex: 2,
    flexDirection: 'row',
    backgroundColor: '#00C875',
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inlineConfirmBtnText: { color: 'white', fontWeight: 'bold', fontSize: 13 },
  otherMembersTag: {
    backgroundColor: '#f5f6f8',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  otherMembersTagText: { color: '#888', fontSize: 12, textAlign: 'center' },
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
  pendingInviteNote: { fontSize: 12, color: '#F5A623' },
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
  dangerConfirmBox: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FFD6D6',
    borderRadius: 14,
    padding: 14,
    marginBottom: 24,
  },
  dangerConfirmText: {
    color: '#b02a37',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
    textAlign: 'center',
  },
  dangerConfirmBtn: {
    flex: 2,
    backgroundColor: '#dc3545',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  dangerConfirmBtnText: { color: 'white', fontWeight: 'bold', fontSize: 13 },
});
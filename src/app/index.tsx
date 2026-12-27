import { useState } from 'react';
import { ActivityIndicator, Platform, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import BottomTabBar from '../components/BottomTabBar';
import { useAppData } from '../hooks/useAppData';
import AuthScreen from '../screens/AuthScreen';
import FriendsScreen from '../screens/FriendsScreen';
import HistoryScreen from '../screens/HistoryScreen';
import HomeScreen from '../screens/HomeScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SendScreen from '../screens/SendScreen';
import { FriendSummary } from '../types/models';

export default function App() {
  const {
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
    unreadCount,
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
  } = useAppData();

  const [activeTab, setActiveTab] = useState('Home');
  const [sendParams, setSendParams] = useState<'they' | 'i'>('they');
  const [historyFriend, setHistoryFriend] = useState<FriendSummary | null>(null);

  const navigateToTab = (tab: string, params?: any) => {
    if (params?.whoOwes) setSendParams(params.whoOwes);
    if (params?.friend) {
      const matchingSummary = friendSummaries.find(
        (f) => f.friendId === params.friend.id || f.friendId === params.friend.friendId
      );
      setHistoryFriend(matchingSummary || params.friend);
    } else if (tab === 'History') {
      setHistoryFriend(null);
    }
    setActiveTab(tab);
    handleRefreshData();
  };

  const wrapWebShell = (children: React.ReactNode) => {
    if (Platform.OS !== 'web') {
      return children;
    }
    return (
      <View style={styles.webBackdrop}>
        <View style={styles.webPhoneShell}>{children}</View>
      </View>
    );
  };

  if (initialLoading) {
    return wrapWebShell(
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#6b4eff" />
        <Text style={styles.loadingText}>Loading your account...</Text>
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return wrapWebShell(
      <AuthScreen
        startOnCompleteProfile={needsProfile}
        onSignupFlowChange={setSignupFlowActive}
        onLogin={handleLoginSuccess}
      />
    );
  }

  const renderScreen = () => {
    switch (activeTab) {
      case 'Home':
        return (
          <HomeScreen
            onNavigate={navigateToTab}
            user={user}
            pendingRequests={pendingRequests}
            incomingFriendRequests={incomingFriendRequests}
            groupInvites={groupInvites}
            onAcceptPending={handleAcceptPending}
            onDeclinePending={handleDeclinePending}
            onAcceptFriendRequest={handleAcceptFriendRequest}
            onDeclineFriendRequest={handleDeclineFriendRequest}
            onAcceptGroupInvite={handleAcceptGroupInvite}
            onDeclineGroupInvite={handleDeclineGroupInvite}
            transactions={transactions}
            friendSummaries={friendSummaries}
            unreadCount={unreadCount}
            isRefreshing={isRefreshing}
            onRefresh={handleRefreshData}
          />
        );
      case 'Notifications':
        return (
          <NotificationsScreen
            onBack={() => setActiveTab('Home')}
            notifications={notifications}
            setNotifications={handleMarkNotificationsRead}
          />
        );
      case 'History':
        return (
          <HistoryScreen
            initialFriend={historyFriend}
            user={user}
            onBack={() => setHistoryFriend(null)}
            friendSummaries={friendSummaries}
            transactions={transactions}
            isRefreshing={isRefreshing}
            onRefresh={handleRefreshData}
            onAcceptPending={handleAcceptPending}
            onDeclinePending={handleDeclinePending}
          />
        );
      case 'Send':
        return (
          <SendScreen
            initialWhoOwes={sendParams}
            user={user}
            friends={friends}
            isRefreshing={isRefreshing}
            onRefresh={handleRefreshData}
            onTransactionAdded={handleRefreshData}
            onNavigate={navigateToTab}
          />
        );
      case 'Friends':
        return (
          <FriendsScreen
            onNavigate={navigateToTab}
            user={user}
            friends={friendSummaries}
            groups={groups}
            groupInvites={groupInvites}
            incomingFriendRequests={incomingFriendRequests}
            outgoingFriendRequests={outgoingFriendRequests}
            schemaError={schemaError}
            isRefreshing={isRefreshing}
            onRefresh={handleRefreshData}
            onFriendsUpdated={handleRefreshData}
            onAcceptFriendRequest={handleAcceptFriendRequest}
            onDeclineFriendRequest={handleDeclineFriendRequest}
            onAcceptGroupInvite={handleAcceptGroupInvite}
            onDeclineGroupInvite={handleDeclineGroupInvite}
            onCreateGroup={handleCreateGroup}
            onDeleteGroup={handleDeleteGroup}
            onLeaveGroup={handleLeaveGroup}
            onSettleGroupTransfer={handleSettleGroupTransfer}
          />
        );
      case 'Profile':
        return (
          <ProfileScreen
            user={user}
            friendsCount={friendSummaries.length}
            transactionsCount={transactions.length}
            onLogout={handleLogout}
          />
        );
      default:
        return (
          <HomeScreen
            onNavigate={navigateToTab}
            user={user}
            pendingRequests={pendingRequests}
            incomingFriendRequests={incomingFriendRequests}
            groupInvites={groupInvites}
            onAcceptPending={handleAcceptPending}
            onDeclinePending={handleDeclinePending}
            onAcceptFriendRequest={handleAcceptFriendRequest}
            onDeclineFriendRequest={handleDeclineFriendRequest}
            onAcceptGroupInvite={handleAcceptGroupInvite}
            onDeclineGroupInvite={handleDeclineGroupInvite}
            transactions={transactions}
            friendSummaries={friendSummaries}
            unreadCount={unreadCount}
            isRefreshing={isRefreshing}
            onRefresh={handleRefreshData}
          />
        );
    }
  };

  return wrapWebShell(
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>{renderScreen()}</View>
      {activeTab !== 'Notifications' && (
        <BottomTabBar
          activeTab={activeTab}
          onSelectTab={(tab) => navigateToTab(tab)}
          friendsBadgeCount={incomingFriendRequests.length + groupInvites.length}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    backgroundColor: '#eceef6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webPhoneShell: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#f8f9fc',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
  },
  container: { flex: 1, backgroundColor: '#f8f9fc' },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#f8f9fc',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: { textAlign: 'center', marginTop: 12, color: '#666', fontSize: 15 },
  content: { flex: 1 },
});
import { Ionicons } from '@expo/vector-icons';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface BottomTabBarProps {
  activeTab: string;
  onSelectTab: (tabName: string) => void;
  friendsBadgeCount?: number;
}

const TABS = [
  { name: 'Home', icon: 'home-outline' },
  { name: 'History', icon: 'time-outline' },
  { name: 'Send', icon: 'swap-vertical', isCenter: true },
  { name: 'Friends', icon: 'people-outline' },
  { name: 'Profile', icon: 'person-outline' },
];

export default function BottomTabBar({
  activeTab,
  onSelectTab,
  friendsBadgeCount = 0,
}: BottomTabBarProps) {
  return (
    <View style={styles.tabBar}>
      {TABS.map((tab) => (
        <TouchableOpacity
          key={tab.name}
          style={styles.tabItem}
          onPress={() => onSelectTab(tab.name)}
          activeOpacity={0.7}
        >
          {tab.isCenter ? (
            <View style={styles.centerButton}>
              <Ionicons name={tab.icon as any} size={28} color="white" />
            </View>
          ) : (
            <View style={styles.regularTab}>
              <View>
                <Ionicons
                  name={tab.icon as any}
                  size={24}
                  color={activeTab === tab.name ? '#6b4eff' : '#999'}
                />
                {tab.name === 'Friends' && friendsBadgeCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{friendsBadgeCount}</Text>
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.tabText,
                  { color: activeTab === tab.name ? '#6b4eff' : '#999' },
                ]}
              >
                {tab.name}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    backgroundColor: 'white',
    paddingBottom: Platform.OS === 'ios' ? 20 : 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  regularTab: { alignItems: 'center' },
  tabText: { fontSize: 10, marginTop: 4, fontWeight: '500' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#ff4d4d',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: 'white', fontSize: 9, fontWeight: 'bold' },
  centerButton: {
    width: 56,
    height: 56,
    backgroundColor: '#6b4eff',
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -30,
    shadowColor: '#6b4eff',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
  },
});
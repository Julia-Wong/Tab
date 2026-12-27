# Tab

A cross-platform expense-splitting and debt-tracking application for friends and groups.

**Live App:** [https://tab-peach.vercel.app](https://tab-peach.vercel.app)

---

## Overview

### The Problem
- Keeping track of who owes what for shared expenses can quickly get confusing and messy.
- Sending separate e-transfers after every hangout means paying e-transfer fees over and over, which adds up fast.

### The Solution
- Tracks shared expenses with a clear running balance and transaction history for each friend.
- Replaces constant back-and-forth payments with a single running tab you can add to over time and settle whenever you want.
- Simplifies group hangouts with a greedy debt-simplification algorithm that reduces a group's balances down to the fewest e-transfers needed to settle everyone up.

---

## Key Features

- **Friend Codes & Request System:** Every account receives a unique `#XXXXXX` friend code. Users can add each other by code or email, and both accounts must confirm the friend request before logging transactions.
- **Confirmation-Based Ledger:** Transactions start as pending until accepted, preventing unauthorized or accidental balance changes.
- **Live Net Balance Dashboard:** Automatically computes your overall net balance, total owed to you, and total you owe across all friends.
- **Friend Groups & Greedy Debt Optimization:** Group accepted friends together to minimize the total number of e-transfers needed to settle everyone's balances using integer-cent precision.
- **Automatic Reconciliation:** Marking a group transfer paid executes a secure database RPC that clears all associated group debts once every member nets to $0.00, while keeping the full history visible.
- **Row Level Security (RLS):** All database tables enforce PostgreSQL Row Level Security policies tied to authenticated user sessions.
- **Accessible Anywhere:** Deployed as a responsive web app on Vercel so anyone can open the link on mobile or desktop without installing developer tools, while remaining compatible with iOS and Android via Expo.

---

## How to Use the App

1. **Open the App:** Visit [https://tab-peach.vercel.app](https://tab-peach.vercel.app) in any mobile or desktop browser. On a phone, you can also use your browser's **Add to Home Screen** option for quick access.
2. **Create an Account:** Sign up with your full name, email, and password. Tab automatically generates your unique friend code (for example, `#A1B2C3`).
3. **Add Friends:** Go to the **Friends** tab, share your friend code, or enter a friend's code/email to send a request. Once they accept in their **Friends** or **Home** tab, you are connected.
4. **Log a Transaction:** Tap the center **Send** button, pick an accepted friend, choose **They owe me** or **I owe them**, enter the amount and a short note, and submit. The transaction appears as pending until confirmed.
5. **Track History & Settle 1-on-1:** Open the **History** tab and select a friend to review past expenses, copy their E-Transfer email, and record a 1-on-1 settlement.
6. **Optimize Group Settle-Ups:**
   - Open the **Friends** tab and switch to the **Groups** section.
   - Tap **Create a Friend Group**, name the group, and select the accepted friends involved.
   - Tap any group to view each member's net balance and the **Greedy Settle-Up Plan** showing the minimum transfers needed.
   - After sending the bank e-transfer, either participant in that transfer taps **Mark Paid** and **Confirm Paid** to record the payment and update balances automatically.

---

## Tech Stack

- **Frontend:** React Native, Expo, Expo Router, React Native Web
- **Language:** TypeScript
- **Backend & Database:** Supabase (PostgreSQL, Authentication, Row Level Security, RPC Functions)
- **Deployment:** Vercel (Static Web Export)

---

## Project Structure

```text
src/
├── app/
│   └── index.tsx                  # App shell, web layout container, and screen router
├── components/
│   ├── BottomTabBar.tsx           # Bottom navigation bar with incoming request badges
│   ├── CreateGroupModal.tsx       # Modal for creating groups from accepted friends
│   ├── GroupDetailModal.tsx       # Group net balances and greedy settle-up execution
│   ├── Numpad.tsx                 # Custom numeric keypad for amount entry
│   ├── PendingRequestModal.tsx    # Pending transaction review modal
│   └── SettleUpModal.tsx          # 1-on-1 E-Transfer settle-up modal
├── hooks/
│   └── useAppData.ts              # Auth session listener and centralized app state
├── screens/
│   ├── AuthScreen.tsx             # Landing, login, sign-up, and friend-code onboarding
│   ├── FriendsScreen.tsx          # Friend code sharing, friend requests, and Groups tab
│   ├── HistoryScreen.tsx          # Per-friend balance view and transaction history
│   ├── HomeScreen.tsx             # Net balance dashboard, pending items, and activity feed
│   ├── NotificationsScreen.tsx    # Notification center for requests and transactions
│   ├── ProfileScreen.tsx          # Account details, stats, and logout
│   └── SendScreen.tsx             # Multi-step transaction creation flow
├── services/
│   ├── api.ts                     # Centralized Supabase queries and RPC calls
│   └── supabase.ts                # Cross-platform Supabase client configuration
├── types/
│   └── models.ts                  # Shared TypeScript interfaces
└── utils/
    ├── alert.ts                   # Cross-platform alert helper for web and native
    ├── debtOptimizer.ts           # Greedy algorithm for group debt simplification
    └── formatters.ts              # Currency formatting, code normalization, and balance math
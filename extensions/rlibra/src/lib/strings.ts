export const UI = {
  locale: "en-US",
  common: {
    anonymous: "Anonymous",
    anonymousUsernames: ["Anonymous", "anonymous", "匿名", "deleted_user"],
    unknown: "Unknown",
    none: "None",
    untitled: "Untitled",
    badge: "Badge",
    unknownNode: "Unknown node",
    pinned: "Pinned",
    comments: "Comments",
    views: "Views",
    image: "[Image]",
    emptyComment: "(Empty comment)",
    deletedComment: "This comment was deleted",
    coins: (amount: number) => `${amount} coins`,
    retry: "Retry",
    refresh: "Refresh",
    about: "About",
    openOn2Libra: "Open on 2Libra",
    copyLink: "Copy Link",
  },
  format: {
    postTypeNormal: "Normal",
    postTypeAnonymous: "Anonymous",
    postTypeMoment: "Moment",
    accessLogin: "Sign in to view",
    accessLevel: (level: number) => `Requires Level ${level}`,
    accessLevelInsufficient: "Insufficient level",
    accessAttribute: "Your account does not meet the access requirements",
    accessGuardian: "Guardians only",
    accessUnavailable: "Content unavailable",
    parentDeleted: (author: string) => `${author}: This comment was deleted`,
    parentText: (author: string, text: string) => `${author}: ${text}`,
  },
  time: {
    justNow: "Just now",
    secondsAgo: "A few seconds ago",
    yesterday: (time: string) => `Yesterday ${time}`,
    minutesAgo: (minutes: number) =>
      `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`,
    hoursAgo: (hours: number) =>
      `${hours} ${hours === 1 ? "hour" : "hours"} ago`,
    daysAgo: (days: number) => `${days} ${days === 1 ? "day" : "days"} ago`,
    monthsAgo: (months: number) =>
      `${months} ${months === 1 ? "month" : "months"} ago`,
  },
  browse: {
    feedLatest: "Latest",
    feedHot24h: "24-Hour Popular",
    feedHot7d: "7-Day Popular",
    loadMoreFailed: "Failed to Load More",
    navigationFeed: "2Libra Posts",
    navigationSearch: "2Libra Search",
    searchPlaceholder: "Search all posts (at least 2 characters)...",
    sortTooltip: "Sort Posts",
    queryTooShortTitle: "Enter at Least 2 Characters",
    queryTooShortDescription: "2Libra search requires at least 2 characters.",
    loadingFeed: "Loading Posts...",
    loadingSearch: "Searching Posts...",
    loadFailed: "Failed to Load",
    noPosts: "No Posts",
    noSearchResults: "No Matching Posts",
    noPostsDescription: "There are no public posts to display for this feed.",
    noSearchResultsDescription: (query: string) =>
      `No public posts found for "${query}".`,
    loadingMore: "Loading More...",
    viewDetails: "View Details",
    loadMore: "Load More",
    accountSection: "Account",
    viewProfile: "View Profile",
    signOut: "Sign Out",
    waitingForAuthorization: "Waiting for 2Libra Authorization...",
    checkingSignIn: "Checking Sign-In Status...",
    signIn: "Sign In to 2Libra",
  },
  post: {
    attribution: (url: string) =>
      `\n\n---\n\nContent is created by 2Libra users and remains the property of the original authors. Original post: [View on 2Libra](${url})`,
    guardianOnlyHeading: "Guardians Only",
    accessDenied:
      "Your account does not meet this access restriction. The content cannot be displayed.",
    emptyContent: "_This post has no content._",
    emojiLoadFailedTitle: "Failed to Load Emojis",
    emojiLoadFailedMessage:
      "Emoji shortcodes in the post will be shown as plain text.",
    detailsTitle: "Post Details",
    targetLabel: (title: string) => `Post "${title}"`,
    loadFailed: (error: string) => `**Failed to Load**\n\n${error}`,
    loading: "Loading post details...",
    metadataAuthor: "Author",
    metadataIdentity: "Identity",
    metadataNode: "Node",
    metadataTags: "Tags",
    metadataPublished: "Published",
    metadataViewsComments: "Views / Comments",
    metadataType: "Type",
    metadataAccessRestriction: "Access Restriction",
    metadataMyReward: "My Reward",
    tagSeparator: ", ",
    rewarded: "Rewarded",
    commentsCount: (count: number) =>
      `${count} ${count === 1 ? "comment" : "comments"}`,
    viewsCount: (count: number) => `${count} ${count === 1 ? "view" : "views"}`,
    copyTitle: "Copy Title",
    navigationSection: "Switch Post",
    previousPost: "Previous Post",
    nextPost: "Next Post",
    reward: "Reward Post",
    signInToReward: "Sign In to Reward",
    rewardOwnPostUnavailable: "Cannot Reward Own Post",
  },
  comments: {
    deletedBold: "**This comment was deleted**",
    emptyMarkdown: "_This comment has no content_",
    noneMarkdown: "_No comments_",
    pinnedPrefix: "[Pinned] ",
    loadFailed: (error: string) => `**Failed to Load Comments**\n\n${error}`,
    loadFailedTitle: "Failed to Load Comments",
    refreshFailed: "Failed to Refresh Comments",
    loading: "Loading comments...",
    copyAll: "Copy All Comments",
    write: "Write Comment",
    writeTitle: "Write Comment",
    reply: "Reply",
    replyTitle: "Reply to Comment",
    signInToComment: "Sign In to Comment",
    signInToReply: "Sign In to Reply",
    closed: "Comments Are Closed",
    targetLabel: "Target",
    postTargetLabel: (title: string) => `Post "${title}"`,
    replyTargetLabel: (floor: string, author?: string) =>
      author ? `Comment ${floor} · @${author}` : `Comment ${floor}`,
    replyContextLabel: "Replying To",
    contentLabel: "Comment",
    contentPlaceholder: "Write a comment in Markdown...",
    markdownHint:
      "Markdown shortcuts are enabled. Use the emoji dropdown to insert an emoji, or open the Action Panel to preview.",
    contentRequired: "Enter a comment.",
    contentTooLong: (max: number) =>
      `Comment must be ${max} characters or fewer.`,
    submitComment: "Post Comment",
    submitReply: "Post Reply",
    preview: "Preview Markdown",
    previewTitle: "Comment Preview",
    previewEmpty: "_Nothing to preview._",
    backToEdit: "Back to Edit",
    insertEmoji: "Insert Emoji",
    chooseEmoji: "Choose an emoji...",
    searchEmojiPlaceholder: "Search emojis...",
    emojiLoadFailedTitle: "Failed to Load Emojis",
    emojiLoadFailedMessage:
      "Emoji selection is unavailable. You can still type emoji shortcodes manually.",
    submitting: "Posting Comment",
    commentSuccess: "Comment Posted",
    replySuccess: "Reply Posted",
    submitFailedTitle: "Failed to Post Comment",
  },
  interactions: {
    open: "Interact...",
    navigationTitle: "Interact",
    searchPlaceholder: "Search posts or comments...",
    postKind: "Post",
    targetLabel: (label: string) => `Comment (${label})`,
    reward: "Reward",
    copyContent: "Copy Content",
    rewarded: "Rewarded",
    rewardedAmount: (amount: number) => `Rewarded ${amount} coins`,
  },
  reactions: {
    submenu: "Reactions…",
    activeTitle: (emoji: string) => `${emoji} (Reacted - Select to Remove)`,
    inactiveTitle: (emoji: string, coins: number, authorReward: number) =>
      `${emoji} (-${coins} Coins${authorReward > 0 ? `, Author +${authorReward}` : ""})`,
    activeFallback: (emoji: string) => `${emoji} (Reacted)`,
    adding: "Adding Reaction",
    added: (emoji: string) => `Reacted ${emoji}`,
    removed: (emoji: string) => `Reaction Removed ${emoji}`,
    failed: "Reaction Failed",
    removeTitle: "Remove Reaction",
    removeMessage: (targetLabel: string, emoji: string) =>
      `Remove your ${emoji} reaction?\n\nTarget: ${targetLabel}`,
    removeConfirm: "Remove Reaction",
    removeDismiss: "Keep Reaction",
    addTitle: "Add Reaction",
    addMessage: (
      targetLabel: string,
      emoji: string,
      coins: number,
      note: string,
    ) =>
      `Add a ${emoji} reaction?\n\nTarget: ${targetLabel}\n\nThis will cost ${coins} coins. ${note}\n\nCoin spending is irreversible.`,
    noteAuthorReward: (amount: number) =>
      `The content author will receive ${amount} coins.`,
    noteSelf: "Reacting to your own content does not earn an author reward.",
    noteStandard: "Standard reactions do not give the author coins.",
    addConfirm: (coins: number) => `Spend ${coins} Coins`,
    addDismiss: "Do Not React",
  },
  rewards: {
    navigationTitle: "Reward",
    targetLabel: "Reward Target",
    commentContentLabel: "Comment Content",
    balanceLabel: "Current Balance",
    amountLabel: "Reward Amount",
    randomAmountLabel: "Random Amount",
    randomAmountInfo: (min: number, max: number) =>
      `A random whole number from ${min} to ${max} coins will be picked and rewarded immediately when submitted. The success toast shows the exact amount.`,
    limitsLabel: "Limits",
    amountPlaceholder: (min: number, max: number) => `${min}–${max}`,
    amountInfo:
      "Enter the amount. You will confirm the final amount before submission. Coin spending is irreversible.",
    limitsDescription: (
      min: number,
      max: number,
      userLimit: number,
      appLimit: number,
    ) =>
      `${min}–${max} coins per reward; ${userLimit} coins per user per day and ${appLimit} coins per app per day. Spending is unavailable after a limit is reached.`,
    confirmButton: "Confirm Reward",
    refreshBalance: "Refresh Balance",
    cannotRewardSelf: "You cannot reward your own content.",
    alreadyRewarded: "You have already rewarded this content.",
    integerError: (min: number, max: number) =>
      `Enter a whole number from ${min} to ${max}.`,
    rangeError: (min: number, max: number) =>
      `Amount must be between ${min} and ${max} coins.`,
    balanceUnavailableTitle: "Cannot Confirm Balance",
    balanceUnavailableMessage: "Refresh the balance and try again.",
    insufficientBalanceTitle: "Insufficient Coins",
    insufficientBalanceMessage: (balance: number) =>
      `Current balance: ${balance} coins.`,
    confirmTitle: "Confirm Reward",
    confirmMessage: (targetLabel: string, amount: number) =>
      `Confirm a ${amount}-coin reward?\n\nTarget: ${targetLabel}\n\nCoin spending is irreversible.`,
    confirmAction: (amount: number) => `Reward ${amount} Coins`,
    cancel: "Cancel",
    submitting: "Sending Reward",
    success: (amount: number) => `Rewarded ${amount} Coins`,
    failed: "Reward Failed",
    loadingBalance: "Loading balance...",
  },
  profile: {
    navigationTitle: "Profile",
    title: "Profile",
    loading: "Loading profile...",
    loadFailed: (error: string) => `**Failed to Load**\n\n${error}`,
    refreshFailed: "Failed to refresh profile",
    signInRequired: "Sign in to 2Libra first.",
    openProfile: "Open 2Libra Profile",
    displayName: "Display Name",
    userNumber: (value: string) => `User ${value}`,
    joinedAt: (date: string) => `Joined ${date}`,
    followingCount: (count: number) => `${count} following`,
    followersCount: (count: number) =>
      `${count} ${count === 1 ? "follower" : "followers"}`,
    coinBalance: "Coin Balance",
    homeViews: "Profile Views",
    attributesTitle: "Six Attributes",
    attributeWealth: "Wealth",
    attributeExperience: "Experience",
    attributeCharm: "Charm",
    attributeLuck: "Luck",
    attributeDiligence: "Diligence",
    attributeCraft: "Craft",
    introduction: "Introduction",
    aboutPublic: "Public",
    aboutPrivate: "Visible to community members only",
    aboutUpdated: (date: string) => `Updated ${date}`,
    communityData: "Community",
    posts: "Posts",
    comments: "Comments",
    following: "Following",
    followers: "Followers",
  },
  notifications: {
    view: "Notifications",
    navigationTitle: "Notifications",
    navigationTitleUnread: (count: number) => `Notifications (${count} unread)`,
    subtitleUnread: (count: number) => `${count} unread`,
    loading: "Loading notifications...",
    checkingSignIn: "Checking sign-in status...",
    signInRequired: "Sign in to 2Libra to view notifications.",
    signIn: "Sign In to 2Libra",
    loadFailedTitle: "Failed to Load Notifications",
    loadFailed: (error: string) =>
      `**Failed to Load Notifications**\n\n${error}`,
    searchPlaceholder: "Search notifications (up to 50 characters)...",
    searchTooLongTitle: "Search Is Too Long",
    searchTooLongDescription:
      "Notification search supports up to 50 characters.",
    filterTooltip: "Filter Notifications",
    quickFilters: "Quick Filters",
    typeFilters: "Notification Types",
    filterAll: "All Notifications",
    filterUnread: "Unread",
    noNotifications: "No Notifications",
    noNotificationsDescription: "There are no notifications to display.",
    noUnread: "No Unread Notifications",
    noUnreadDescription: "You're all caught up.",
    noSearchResults: "No Matching Notifications",
    noSearchResultsDescription: (query: string) =>
      `No notifications match "${query}".`,
    unreadSummary: (count: number) =>
      count > 0 ? `${count} unread` : "All caught up",
    unread: "Unread",
    markRead: "Mark as Read",
    markAllRead: "Mark All as Read",
    markingAllRead: "Marking All as Read",
    allMarkedRead: "All Notifications Marked as Read",
    noUnreadToast: "No Unread Notifications",
    markReadFailedTitle: "Failed to Mark as Read",
    openPost: "Open Post",
    openProfile: "Open Profile",
    openLink: "Open Link",
    copyLink: "Copy Link",
    loadMore: "Load More",
    loadMoreFailed: "Failed to Load More",
    loadingMore: "Loading More...",
    typeReply: "Reply",
    typeReplyMention: "Reply + Mention",
    typeMention: "Mention",
    typeReaction: "Reaction",
    typeFavorite: "Favorite",
    typeCommentPin: "Pinned Comment",
    typeFollow: "New Follower",
    typeBadgeUnlocked: "Badge Unlocked",
    typeLevelUp: "Level Up",
    typeAttributeUp: "Attribute Up",
    typeReward: "Reward",
    typePandora: "Pandora",
    typeContentCheck: "Content Review",
    typeSystem: "System",
    typeOther: "Notification",
    coinsSigned: (amount: number) => `${amount > 0 ? "+" : ""}${amount} coins`,
    followedYou: "Followed you",
  },
  widgets: {
    openNotifications: "Open Notifications",
    signedOutTitle: "Signed Out",
    signedOutSubtitle: "Sign in to see unread notifications.",
    loadFailedTitle: "Unable to Load Notifications",
    openFailedTitle: "Unable to Open Notification",
    checking: "Loading unread notifications...",
  },
  about: {
    navigationTitle: (extensionTitle: string) => `About ${extensionTitle}`,
    markdown: (extensionTitle: string, developerName: string) =>
      `# ${extensionTitle}

Browse public 2Libra posts and comments anonymously, or sign in for account identity, personalized fields, higher read quotas, notifications, comments, reactions, and rewards.

${extensionTitle} is independently developed and operated by ${developerName}. It is not affiliated with or endorsed by 2Libra.

2Libra only provides the API and is not responsible for this extension's availability, content, or data handling.

Content is created by 2Libra users and remains the property of the original authors. This extension is for user-initiated browsing only and does not perform bulk scraping, site mirroring, or AI training.

Sign-in uses the serverless public-client PKCE flow without \`client_secret\`. Tokens are stored securely by Raycast. Requested scopes:

- \`profile\`: Read the signed-in user's public profile for account identity.
- \`read\`: Read public posts, comments, and user content with a token for higher quotas and personalized fields.
- \`read:me\`: Read your notifications and other private account lists.
- \`read:economy\`: Read your coin balance and related account data.
- \`write:topic\`: Reserved for upcoming post creation and editing.
- \`write:comment\`: Publish comments and replies when you submit them.
- \`interact\`: React to, favorite, bookmark, and follow content.
- \`write:economy\`: Submit rewards and other interactions that may change coin balance.
- \`upload\`: Reserved for upcoming image uploads.

Reactions follow 2Libra's site rules: standard reactions cost 20 coins; thumbs-up and heart reactions cost 45 coins on posts (24 to the author) and 35 coins on comments (16 to the author). Each reaction shows the cost and requires confirmation before submission. Rewards show the current balance; fixed amounts require confirmation before submission, while random rewards are submitted immediately and the success toast shows the exact amount.

Rewards range from 100 to 500 coins, with daily limits of 3,000 coins per user and 20,000 coins per app. You cannot reward your own content or reward the same post or comment more than once.

All scopes are requested upfront so future features do not require repeated authorization. Users with an existing sign-in token must sign out and sign in again to receive newly added scopes; the application also needs all listed scopes approved on 2Libra. You can revoke access at any time from 2Libra's authorized applications page. This version does not create posts, upload images, or perform any automatic coin operations. Comments, reactions, rewards, and notifications are user-initiated.`,
  },
  auth: {
    expiredMessage: "Your sign-in has expired. Sign in to 2Libra again.",
    oauthDescription: "Connect your 2Libra account",
    missingAccessToken: "The 2Libra token response is missing access_token.",
    refreshFailed: "Failed to refresh sign-in status. Try again later.",
    unexpectedUser: "Unexpected current user response format.",
    missingProfileScope:
      "2Libra authorization is missing the profile scope. Sign in again.",
    loginFailed: "Sign-in failed. Try again later.",
    expiredTitle: "Sign-In Expired",
    expiredToastMessage: "Sign in to 2Libra again.",
    checkFailedTitle: "Failed to Check Sign-In Status",
    tryLater: "Try again later.",
    waitingTitle: "Waiting for 2Libra Authorization",
    waitingMessage: "Complete sign-in in your browser.",
    loginFailedTitle: "Sign-In Failed",
    signedOutTitle: "Signed Out",
    logoutFailedTitle: "Failed to Sign Out",
  },
  oauth: {
    htmlLang: "en",
    serverStartFailed:
      "Unable to start the local sign-in callback server. Check port permissions and try again.",
    serverAddressUnavailable:
      "Unable to determine the local sign-in callback port.",
    stateMismatchTitle: "Authorization Verification Failed",
    stateMismatchMessage:
      "The state parameter does not match. Return to Raycast and sign in again.",
    stateMismatchError: "Authorization verification failed (state mismatch)",
    authorizationIncompleteTitle: "Authorization Incomplete",
    providerReturned: (message: string) => `2Libra returned: ${message}`,
    authorizationFailedTitle: "Authorization Failed",
    missingCodeMessage:
      "The callback is missing an authorization code. Return to Raycast and try again.",
    missingCodeError: "Missing authorization code in callback",
    authorizationSuccessTitle: "Authorization Successful",
    authorizationSuccessMessage:
      "You can close this page and return to Raycast.",
    callbackFailedMessage:
      "An error occurred while processing the authorization callback. Return to Raycast and try again.",
    callbackFailedError: "Failed to process the authorization callback",
    cancelledError: "Sign-in canceled",
    timeoutError: "Authorization timed out. Try again.",
  },
  api: {
    signInRequired: "Sign in to 2Libra first.",
    invalidPostList: "Unexpected post list response format.",
    invalidSearch: "Unexpected search response format.",
    postNotFound: "Post not found or not visible.",
    commentNotFound: "Comment not found or not currently visible.",
    invalidComments: "Unexpected comments response format.",
    invalidEmojiMap: "Unexpected emoji mapping response format.",
    invalidBalance: "Unexpected coin balance response format.",
    invalidNotifications: "Unexpected notifications response format.",
    invalidNotificationCount:
      "Unexpected notification unread count response format.",
    unknown: "An unknown error occurred.",
    insufficientScope: (message: string, scopes: string[]) => {
      const base = message.trim().replace(/[.!?。！？]$/, "");
      const suffix =
        scopes.length > 0
          ? ` to grant ${scopes.join(", ")}`
          : " to refresh permissions";
      return `${base}. Sign out and sign in again${suffix}.`;
    },
    withDetails: (message: string, details: string[]) =>
      details.length > 0 ? `${message} (${details.join(", ")})` : message,
  },
  envelope: {
    htmlPage: (status: number) =>
      `2Libra returned an HTML page (HTTP ${status}). Disable the proxy or try again later.`,
    emptyResponse: (status: number) =>
      `The server returned an empty response (HTTP ${status}).`,
    unreadableResponse: (status: number) =>
      `The server returned an invalid response (HTTP ${status}).`,
    invalidEnvelope: "The response does not match the 2Libra API format.",
    requestFailed: (status: number) => `Request failed (HTTP ${status}).`,
  },
  http: {
    requestCancelled: "Request canceled.",
    requestTimedOut: "Request timed out.",
    responseInterrupted: "Response interrupted.",
    bothTimedOut:
      "Both direct and proxy requests timed out. Check your network and try again.",
    timeout: "Request timed out. Try again later.",
    bothFailed:
      "Both direct and proxy requests failed. Check your network or proxy settings.",
    networkFailed:
      "Network request failed. Check your connection and try again.",
  },
};

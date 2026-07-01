# Bugfix Requirements Document

## Introduction

The TempIgnore plugin is supposed to fully hide temporarily-ignored users across all Discord UI surfaces. Two surfaces are currently broken:

1. **Voice channel / server sidebar** — when the local user is inside the same voice channel as an ignored user, that user still appears in the in-call member list. Separately, the server sidebar still shows a voice-activity dot for ignored users even when they are in a different VC.

2. **Mutual Friends tab** — opening any user's profile and switching to the "Mutual Friends" tab still shows temp-ignored users as mutual friends, because that list is driven by server-fetched data that the existing `RelationshipStore` overrides cannot intercept.

The fix adds the missing `VoiceStateStore` method overrides and introduces a React component patch that filters ignored users out of the rendered mutual-friends list.

---

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a temp-ignored user is in the same voice channel as the local user THEN the system still renders that user in the in-call VC member list.

1.2 WHEN a temp-ignored user is in any voice channel THEN the system still displays the voice-activity indicator dot next to their guild avatar in the server sidebar.

1.3 WHEN the local user opens another user's profile and views the "Mutual Friends" tab THEN the system still shows temp-ignored users in that list.

### Expected Behavior (Correct)

2.1 WHEN a temp-ignored user is in the same voice channel as the local user AND the `hideVoice` setting is enabled THEN the system SHALL hide that user from the in-call VC member list as if they were not present.

2.2 WHEN a temp-ignored user is in any voice channel AND the `hideVoice` setting is enabled THEN the system SHALL hide the voice-activity indicator dot for that user in the server sidebar.

2.3 WHEN the local user opens another user's profile and views the "Mutual Friends" tab AND the `hideFriendList` setting is enabled THEN the system SHALL omit temp-ignored users from the rendered mutual-friends list.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a non-ignored user is in a voice channel THEN the system SHALL CONTINUE TO display that user in the VC member list and server sidebar normally.

3.2 WHEN a non-ignored user appears as a mutual friend THEN the system SHALL CONTINUE TO display that user in the "Mutual Friends" tab normally.

3.3 WHEN the local user clicks a button or interacts with a non-ignored user in a VC THEN the system SHALL CONTINUE TO handle that interaction exactly as before.

3.4 WHEN the `hideVoice` setting is disabled THEN the system SHALL CONTINUE TO show all users in voice channels regardless of their ignore status.

3.5 WHEN the `hideFriendList` setting is disabled THEN the system SHALL CONTINUE TO show all mutual friends regardless of their ignore status.

3.6 WHEN a temp-ignore expires THEN the system SHALL CONTINUE TO restore full visibility for that user across all previously-hidden surfaces.

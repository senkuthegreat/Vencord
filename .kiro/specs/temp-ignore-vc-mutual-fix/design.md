# TempIgnore VC / Mutual Friends Bugfix Design

## Overview

The TempIgnore plugin hides ignored users from several Discord surfaces by monkey-patching store methods and intercepting Flux events. Two groups of surfaces are currently broken:

**Group A — Voice channel / server sidebar:** The plugin already overrides `getVoiceStates`, `getVoiceStatesForChannel`, and `getVoiceStateForUser`, but Discord's in-call member list and server-sidebar voice-activity dot use _additional_ `VoiceStateStore` methods that were never patched: `getVoiceStateForChannel`, `getVoiceState`, `getUserVoiceChannelId`, `getAllVoiceStates`, `isInChannel`, and `getVideoVoiceStatesForChannel`.

**Group B — Mutual Friends tab:** The mutual-friends list in a user profile is populated from Discord's REST API response, not from the local `RelationshipStore`. Overriding store methods therefore has no effect. The fix requires a Vencord `patches` entry that intercepts the React component rendering the list and filters out ignored users before they are displayed.

Both fixes are narrow and targeted: they touch only the specific code paths responsible for the broken surfaces and leave everything else intact.

---

## Glossary

- **Bug_Condition (C)**: The condition that identifies an input that exposes the bug — either (a) a `VoiceStateStore` method call whose result includes data for an ignored user, or (b) a mutual-friends React render that includes an ignored user in its list.
- **Property (P)**: The desired output when the bug condition holds — the ignored user's data must be absent from the result.
- **Preservation**: All behaviors for non-ignored users, all non-voice/mutual-friends surfaces, and all behaviors when the relevant settings are disabled must remain identical to the current (unfixed) code.
- **`applyStoreOverrides`**: The function in `index.tsx` that monkey-patches Discord store methods at plugin start.
- **`overrideStoreMethod`**: Helper that saves the original method and replaces it with a safe wrapper.
- **`isIgnored(userId)`**: The store utility that returns `true` if the given user ID is currently temp-ignored.
- **`settings.store.hideVoice`**: Plugin setting that gates all voice-hiding behavior.
- **`settings.store.hideFriendList`**: Plugin setting that gates all friend-list-hiding behavior.
- **`VoiceStateStore`**: Discord's Flux store that answers queries about which users are in which voice channels.
- **`patches` array**: Vencord's webpack-patch mechanism; entries use regex replacements on Discord's bundled source to alter React component behavior at runtime.

---

## Bug Details

### Bug Condition

The bug manifests when Discord renders VC-related UI or the mutual-friends profile tab for a temp-ignored user. Despite `hideVoice` or `hideFriendList` being enabled, the user's data is not removed because the relevant code paths call store methods or render components that the plugin does not yet intercept.

**Formal Specification:**

```
FUNCTION isBugCondition(input)
  INPUT: input of type { kind: "voiceStore" | "mutualFriends", userId: string, methodName?: string }
  OUTPUT: boolean

  IF input.kind = "voiceStore" THEN
    RETURN isIgnored(input.userId)
           AND settings.store.hideVoice = true
           AND input.methodName IN [
               "getVoiceStateForChannel",
               "getVoiceState",
               "getUserVoiceChannelId",
               "getAllVoiceStates",
               "isInChannel",
               "getVideoVoiceStatesForChannel"
           ]
  END IF

  IF input.kind = "mutualFriends" THEN
    RETURN isIgnored(input.userId)
           AND settings.store.hideFriendList = true
  END IF

  RETURN false
END FUNCTION
```

### Examples

- `VoiceStateStore.getVoiceState(guildId, ignoredUserId)` — currently returns the ignored user's voice state; should return `undefined`.
- `VoiceStateStore.getUserVoiceChannelId(guildId, ignoredUserId)` — currently returns the channel ID, causing the server sidebar to show a voice-activity dot; should return `undefined`.
- `VoiceStateStore.getAllVoiceStates()` — currently returns a map that includes the ignored user's entry; should return a filtered map with that entry removed.
- `VoiceStateStore.isInChannel(channelId, ignoredUserId)` — currently returns `true`; should return `false`.
- Mutual Friends tab rendering — currently maps over all mutual friends including ignored ones; should filter ignored ones before rendering.

---

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**

- All six newly-patched `VoiceStateStore` methods must return their original results when `hideVoice` is `false` or when the queried user is not ignored.
- `VoiceStateStore` methods already patched (`getVoiceStates`, `getVoiceStatesForChannel`, `getVoiceStateForUser`) must continue to work exactly as before.
- Mouse clicks, button interactions, and all other in-call UI actions for non-ignored users must be unaffected.
- The mutual-friends list must continue to display non-ignored mutual friends correctly when `hideFriendList` is `true`.
- The mutual-friends list must display all mutual friends (including ignored ones) when `hideFriendList` is `false`.
- When a temp-ignore expires, the restored visibility must extend to all newly-patched surfaces.

**Scope:**
All inputs where `isBugCondition` returns `false` — i.e., non-ignored users, disabled settings, or unrelated store methods — must produce output identical to the current unfixed code.

---

## Hypothesized Root Cause

### Group A — Missing VoiceStateStore overrides

1. **Incomplete method inventory**: When the plugin was written, only three `VoiceStateStore` methods were identified as needing overrides. However, Discord's in-call member list uses `getVoiceStateForChannel(channelId, userId)` for per-user lookups, and the server sidebar's voice-activity dot is driven by `getUserVoiceChannelId` and `getAllVoiceStates`. These were simply never added to `applyStoreOverrides`.

2. **`isInChannel` omission**: The boolean membership check `isInChannel(channelId, userId)` is used in VC rendering to determine if a user should be shown. Without overriding it, the render path still considers the ignored user as "in channel" even if their voice state was filtered elsewhere.

3. **`getVoiceState(guildId, userId)` omission**: The guild member list voice decorator uses this direct two-argument lookup rather than the broader `getVoiceStates` collection.

### Group B — Server-side mutual-friends data

4. **RelationshipStore bypass**: The "Mutual Friends" tab fetches data from Discord's REST API (`/users/@me/relationships?with_mutual=...`) and passes it directly to a React component. The local `RelationshipStore` is never consulted for this render path, so overriding `isFriend` / `getFriendIDs` has no effect on what appears in the tab. A webpack patch on the rendering component is the correct interception point.

---

## Correctness Properties

Property 1: Bug Condition — Missing VoiceStateStore Methods and Mutual Friends Filtering

_For any_ input where the bug condition holds (isBugCondition returns true) — meaning the queried userId is temp-ignored, the relevant setting is enabled, and the call targets one of the six newly-patched VoiceStateStore methods or the mutual-friends render — the fixed code SHALL return a result that contains no data attributable to the ignored user (`undefined` / `false` / filtered object / filtered list as appropriate for each method).

**Validates: Requirements 2.1, 2.2, 2.3**

Property 2: Preservation — Non-Ignored Inputs and Disabled Settings

_For any_ input where the bug condition does NOT hold (isBugCondition returns false) — meaning the user is not ignored, the relevant setting is disabled, or the call targets a method not in the patched set — the fixed code SHALL produce a result identical to the original (unfixed) code, preserving all existing behavior for non-ignored users, disabled settings, and unrelated surfaces.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

---

## Fix Implementation

### Changes Required

**File:** `src/plugins/tempIgnore/index.tsx`

#### 1. Add six new VoiceStateStore overrides inside `applyStoreOverrides`

Append the following calls after the existing three `VoiceStateStore` overrides:

```typescript
// getVoiceStateForChannel(channelId, userId?) — per-user in-channel lookup used by in-call member list
overrideStoreMethod(
    "VoiceStateStore",
    VoiceStateStore,
    "getVoiceStateForChannel",
    function (this: any, channelId: string, userId?: string) {
        if (settings.store.hideVoice && userId && isIgnored(userId))
            return undefined;
        return originalStoreMethods.VoiceStateStore.getVoiceStateForChannel.apply(
            this,
            arguments,
        );
    },
);

// getVoiceState(guildId, userId) — direct guild+user lookup used by guild member list voice decorators
overrideStoreMethod(
    "VoiceStateStore",
    VoiceStateStore,
    "getVoiceState",
    function (this: any, guildId: string | null, userId: string) {
        if (settings.store.hideVoice && isIgnored(userId)) return undefined;
        return originalStoreMethods.VoiceStateStore.getVoiceState.apply(
            this,
            arguments,
        );
    },
);

// getUserVoiceChannelId(guildId, userId) — drives the voice-activity dot in the server sidebar
overrideStoreMethod(
    "VoiceStateStore",
    VoiceStateStore,
    "getUserVoiceChannelId",
    function (this: any, guildId: string | null, userId: string) {
        if (settings.store.hideVoice && isIgnored(userId)) return undefined;
        return originalStoreMethods.VoiceStateStore.getUserVoiceChannelId.apply(
            this,
            arguments,
        );
    },
);

// getAllVoiceStates() — full guild→user→state map; used by server-list indicators
overrideStoreMethod(
    "VoiceStateStore",
    VoiceStateStore,
    "getAllVoiceStates",
    function (this: any) {
        const allStates =
            originalStoreMethods.VoiceStateStore.getAllVoiceStates.apply(
                this,
                arguments,
            );
        if (!settings.store.hideVoice) return allStates;
        if (!allStates || typeof allStates !== "object") return allStates;
        const filtered: any = {};
        for (const guildId in allStates) {
            const guildStates = allStates[guildId];
            const filteredGuild: any = {};
            for (const key in guildStates) {
                const voiceState = guildStates[key];
                const uid = voiceState?.userId ?? key;
                if (!isIgnored(uid)) filteredGuild[key] = voiceState;
            }
            filtered[guildId] = filteredGuild;
        }
        return filtered;
    },
);

// isInChannel(channelId, userId?) — boolean membership check used in VC rendering
overrideStoreMethod(
    "VoiceStateStore",
    VoiceStateStore,
    "isInChannel",
    function (this: any, channelId: string, userId?: string) {
        if (settings.store.hideVoice && userId && isIgnored(userId))
            return false;
        return originalStoreMethods.VoiceStateStore.isInChannel.apply(
            this,
            arguments,
        );
    },
);

// getVideoVoiceStatesForChannel(channelId) — video grid in VC
overrideStoreMethod(
    "VoiceStateStore",
    VoiceStateStore,
    "getVideoVoiceStatesForChannel",
    function (this: any) {
        const states =
            originalStoreMethods.VoiceStateStore.getVideoVoiceStatesForChannel.apply(
                this,
                arguments,
            );
        if (!settings.store.hideVoice) return states;
        if (!states || typeof states !== "object") return states;
        const filtered: any = {};
        for (const key in states) {
            const voiceState = states[key];
            const uid = voiceState?.userId ?? key;
            if (!isIgnored(uid)) filtered[key] = voiceState;
        }
        return filtered;
    },
);
```

#### 2. Add a `patches` array to the plugin definition

Add the `patches` property before `contextMenus` in the `definePlugin` call:

```typescript
patches: [
    {
        find: 'section:"MUTUAL_FRIENDS"',
        replacement: {
            match: /(?<=section:"MUTUAL_FRIENDS".{0,500}?)\.map\((\i)=>/,
            replace: ".filter(u=>!$self.isIgnoredUser(u?.id)).map($1=>"
        },
        predicate: () => settings.store.hideFriendList,
    }
],
```

#### 3. Add `isIgnoredUser` helper to the plugin export

Add the following method to the `definePlugin` object so `$self.isIgnoredUser` resolves correctly at runtime:

```typescript
isIgnoredUser(userId: string): boolean {
    return isIgnored(userId ?? "");
},
```

---

## Testing Strategy

### Validation Approach

Follow the four-phase exploratory bugfix workflow: write tests that fail on unfixed code first (to confirm the bug), then write preservation tests that pass on unfixed code (to capture baseline), then apply the fix, then verify both sets pass.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples on the UNFIXED code to confirm the bug exists and understand exactly which code paths are affected.

**Test Plan**: Write unit tests that mock `VoiceStateStore` and an ignored-user registry, then call the six missing methods and assert the expected filtered results. Also write a test that mocks the mutual-friends React component and asserts that ignored users are absent from the rendered output. Run all these on the UNFIXED code — they should fail.

**Test Cases**:

1. **`getVoiceState` leaks ignored user** — call `getVoiceState(guildId, ignoredUserId)` on unfixed code; expect non-`undefined` result (confirms bug).
2. **`getUserVoiceChannelId` leaks channel** — call `getUserVoiceChannelId(guildId, ignoredUserId)` on unfixed code; expect a channel ID to be returned (confirms sidebar dot bug).
3. **`getAllVoiceStates` includes ignored user** — call `getAllVoiceStates()` on unfixed code with an ignored user present; expect their entry to appear in the map (confirms bug).
4. **`isInChannel` returns true for ignored user** — call `isInChannel(channelId, ignoredUserId)` on unfixed code; expect `true` (confirms bug).
5. **Mutual friends render includes ignored user** — render the mutual-friends component with an ignored user in the list on unfixed code; expect that user to appear (confirms bug).

**Expected Counterexamples**:

- Methods return real voice-state data / `true` / channel IDs for ignored users instead of `undefined` / `false`.
- Mutual-friends component renders the ignored user's entry instead of omitting it.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed code produces the expected filtered output.

**Pseudocode:**

```
FOR ALL input WHERE isBugCondition(input) DO
  result := fixedMethod(input)
  ASSERT result does not contain data for input.userId
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed code produces output identical to the original.

**Pseudocode:**

```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT originalMethod(input) = fixedMethod(input)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:

- It generates many random (guildId, userId, channelId) combinations automatically.
- It catches subtle edge cases (null guildId, missing methods on the store, empty state maps).
- It provides stronger guarantees than a fixed set of example-based tests.

**Test Plan**: Observe on UNFIXED code that all six methods return unchanged results for non-ignored users, then write PBTs that assert this invariant, then verify they still pass after the fix.

**Test Cases**:

1. **Non-ignored user voice state unchanged** — for any non-ignored userId, all six methods return identical results before and after the fix.
2. **`hideVoice = false` bypass** — with the setting disabled, all methods return identical results for any userId (including ignored ones).
3. **Mutual-friends list unchanged for non-ignored users** — the React patch does not remove non-ignored users from the list.
4. **`hideFriendList = false` bypass** — with the setting disabled, the mutual-friends list is unmodified.

### Unit Tests

- Test each of the six new `VoiceStateStore` overrides in isolation with mocked store data.
- Test the `isIgnoredUser` helper with valid, empty, and undefined inputs.
- Test the `getAllVoiceStates` and `getVideoVoiceStatesForChannel` filtering logic with multi-guild / multi-user maps.

### Property-Based Tests

- Generate random `(guildId, userId)` pairs; assert that only ignored users are filtered and only when `hideVoice` is enabled.
- Generate random guild→user→state maps; assert that `getAllVoiceStates` returns maps with exactly the non-ignored entries preserved.
- Generate random mutual-friends arrays; assert that after the patch, exactly the non-ignored users remain in the list.

### Integration Tests

- Enable TempIgnore plugin with `hideVoice = true`, temp-ignore a user, and verify they do not appear in the in-call member list or server sidebar.
- Enable TempIgnore plugin with `hideFriendList = true`, temp-ignore a mutual friend, open that friend's profile, and verify the "Mutual Friends" tab does not show the ignored user.
- Let the temp-ignore expire and verify full visibility is restored on all surfaces.

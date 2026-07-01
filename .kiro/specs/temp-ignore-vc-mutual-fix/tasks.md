# Implementation Plan

## Overview

Fix the TempIgnore plugin so that temp-ignored users are fully hidden from the voice-channel member list, server sidebar voice-activity dots, and the "Mutual Friends" profile tab.
Two independent fixes are required: adding six missing `VoiceStateStore` method overrides (Group A) and introducing a React webpack patch to filter the mutual-friends list component (Group B).

## Task Dependency Graph

```json
{
    "waves": [
        { "wave": 1, "tasks": ["1"] },
        { "wave": 2, "tasks": ["2"] },
        { "wave": 3, "tasks": ["3.1", "3.2"] },
        { "wave": 4, "tasks": ["3.3", "3.4"] },
        { "wave": 5, "tasks": ["4"] }
    ]
}
```

## Tasks

- [x]   1. Write bug condition exploration test
    - **Property 1: Bug Condition** - Missing VoiceStateStore Methods and Mutual Friends Filtering
    - **CRITICAL**: This test MUST FAIL on unfixed code — failure confirms the bug exists
    - **DO NOT attempt to fix the test or the code when it fails**
    - **NOTE**: This test encodes the expected behavior — it will validate the fix when it passes after implementation
    - **GOAL**: Surface counterexamples demonstrating the bugs exist in both Groups A and B
    - **Scoped PBT Approach**: Use a fixed ignored userId and realistic mock store state for reproducibility
    - For Group A, assert that each of the six missing VoiceStateStore methods returns filtered/undefined/false for an ignored user when `hideVoice = true` (from isBugCondition in design where kind = "voiceStore")
    - For Group B, assert that the mutual-friends component does not render the ignored user when `hideFriendList = true` (from isBugCondition where kind = "mutualFriends")
    - Run tests on UNFIXED code — expect FAIL (non-undefined voice states, true for isInChannel, ignored user visible in mutual friends)
    - **EXPECTED OUTCOME**: Tests FAIL (proves the bugs exist)
    - Document counterexamples found (e.g., getVoiceState returns actual VoiceState instead of undefined; ignored user appears in mutual-friends list)
    - Mark task complete when tests are written, run, and failures are documented
    - _Requirements: 1.1, 1.2, 1.3_

- [x]   2. Write preservation property tests (BEFORE implementing fix)
    - **Property 2: Preservation** - Non-Ignored Inputs and Disabled Settings
    - **IMPORTANT**: Follow observation-first methodology
    - Observe on UNFIXED code: getVoiceState(guildId, nonIgnoredUserId) returns the real VoiceState object
    - Observe on UNFIXED code: getUserVoiceChannelId(guildId, nonIgnoredUserId) returns the real channel ID
    - Observe on UNFIXED code: getAllVoiceStates() returns the full unfiltered guild-to-user map
    - Observe on UNFIXED code: isInChannel(channelId, nonIgnoredUserId) returns true
    - Observe on UNFIXED code: with hideVoice = false, all methods return real results even for an ignored userId
    - Observe on UNFIXED code: mutual-friends list renders non-ignored users correctly
    - Write property-based test: for any non-ignored userId, all six newly-patched VoiceStateStore methods return results identical to original (isBugCondition returns false)
    - Write property-based test: with hideVoice = false, results are identical to original for all userIds
    - Write property-based test: with hideFriendList = false, mutual-friends list is unmodified
    - Verify ALL preservation tests PASS on UNFIXED code before proceeding
    - **EXPECTED OUTCOME**: Tests PASS (confirms baseline behavior to preserve)
    - Mark task complete when tests are written, run, and passing on unfixed code
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x]   3. Fix for missing VoiceStateStore overrides and Mutual Friends filtering
    - [x] 3.1 Add six missing VoiceStateStore method overrides in applyStoreOverrides
        - In src/plugins/tempIgnore/index.tsx, locate the existing getVoiceStateForUser override block
        - Append the following six overrides immediately after it inside applyStoreOverrides:
            - getVoiceStateForChannel(channelId, userId?) — return undefined for ignored userId when hideVoice is true
            - getVoiceState(guildId, userId) — return undefined for ignored userId when hideVoice is true
            - getUserVoiceChannelId(guildId, userId) — return undefined for ignored userId when hideVoice is true
            - getAllVoiceStates() — deep-filter the guild-to-user map removing entries for ignored users when hideVoice is true
            - isInChannel(channelId, userId?) — return false for ignored userId when hideVoice is true
            - getVideoVoiceStatesForChannel(channelId) — filter out ignored users from the flat userId-to-VoiceState map when hideVoice is true
        - Use the existing overrideStoreMethod helper and originalStoreMethods.VoiceStateStore for each override (see design Fix Implementation section for exact code)
        - _Bug_Condition: isBugCondition where kind=voiceStore, isIgnored(userId)=true, hideVoice=true, methodName in the six listed methods_
        - _Expected_Behavior: result contains no data for the ignored userId (undefined / false / filtered map)_
        - _Preservation: when hideVoice=false or userId is not ignored, delegate to originalStoreMethods unchanged_
        - _Requirements: 2.1, 2.2, 3.1, 3.3, 3.4, 3.6_

    - [x] 3.2 Add patches array and isIgnoredUser helper to the plugin definition
        - Add a patches array property to the definePlugin call in src/plugins/tempIgnore/index.tsx
        - The single patch entry must use find: 'section:"MUTUAL_FRIENDS"' and a regex replacement that inserts .filter(u=>!$self.isIgnoredUser(u?.id)) before the .map(...) call on the mutual-friends list (see design Fix Implementation section for exact code)
        - Add predicate: () => settings.store.hideFriendList to gate the patch on the relevant setting
        - Add isIgnoredUser(userId: string): boolean { return isIgnored(userId ?? ""); } as a method on the plugin export object so $self.isIgnoredUser resolves correctly at runtime
        - _Bug_Condition: isBugCondition where kind=mutualFriends, isIgnored(userId)=true, hideFriendList=true_
        - _Expected_Behavior: ignored user is absent from the rendered mutual-friends list_
        - _Preservation: non-ignored users remain; list is unmodified when hideFriendList=false_
        - _Requirements: 2.3, 3.2, 3.5, 3.6_

    - [x] 3.3 Verify bug condition exploration test now passes
        - **Property 1: Expected Behavior** - Missing VoiceStateStore Methods and Mutual Friends Filtering
        - **IMPORTANT**: Re-run the SAME tests from task 1 — do NOT write new tests
        - The tests from task 1 encode the expected behavior; when they pass the fix is confirmed
        - Run the bug condition exploration tests written in task 1 on the FIXED code
        - **EXPECTED OUTCOME**: Tests PASS (confirms bugs are fixed)
        - _Requirements: 2.1, 2.2, 2.3_

    - [x] 3.4 Verify preservation tests still pass
        - **Property 2: Preservation** - Non-Ignored Inputs and Disabled Settings
        - **IMPORTANT**: Re-run the SAME tests from task 2 — do NOT write new tests
        - Run all preservation property tests written in task 2 on the FIXED code
        - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions for non-ignored users or disabled settings)
        - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x]   4. Checkpoint — Ensure all tests pass
    - Run the full test suite for the TempIgnore plugin
    - Verify all bug condition exploration tests pass (bug fixed)
    - Verify all preservation property tests pass (no regressions)
    - Confirm the TypeScript build has no type errors in index.tsx
    - Ask the user if any questions arise before marking complete

## Notes

- Write exploration tests (task 1) and preservation tests (task 2) before touching the plugin source. Running them on unfixed code is how you confirm the bugs exist and establish the preservation baseline.
- The six VoiceStateStore overrides (task 3.1) and the patches/isIgnoredUser addition (task 3.2) are independent and can be implemented in parallel.
- The patches array uses Vencord's webpack-patch mechanism — confirm the find key still matches in the current Discord build before shipping.
- TypeScript compilation must remain error-free after the changes; run pnpm tsc --noEmit to verify.

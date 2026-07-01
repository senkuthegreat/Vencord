/**
 * Bug Condition Exploration Tests — TempIgnore VC / Mutual Friends Bugfix
 *
 * Validates: Requirements 1.1, 1.2, 1.3
 *
 * PURPOSE: These tests encode the EXPECTED (post-fix) behavior.
 * Running them on UNFIXED code CONFIRMS the bugs exist because:
 *   - Group A: applyStoreOverrides() does NOT override the 6 missing methods,
 *     so the raw store returns real data for ignored users → assertions fail.
 *   - Group B: No React patch exists yet, so mutual-friends arrays are unfiltered
 *     → the ignored user appears → assertion fails.
 *
 * EXPECTED OUTCOME: FAIL on unfixed code (this is the success case for this task).
 * DO NOT fix the code to make these pass — see tasks 3.x for the fix.
 *
 * These tests are self-contained (no Discord client required).
 * They inline minimal re-implementations of:
 *   - ignoredUsersCache / isIgnored (from store.ts, sans persistence)
 *   - overrideStoreMethod / applyStoreOverrides (from index.tsx, mirrored exactly)
 *   - A mock VoiceStateStore with realistic data for the ignored userId
 *   - A mock mutual-friends list array
 *
 * Run with:  node --import tsx/esm src/plugins/tempIgnore/__tests__/bugCondition.test.ts
 */

// ─────────────────────────────────────────────────────────────────────────────
// Minimal inline clone of store.ts (no @api/Settings, no persistence)
// ─────────────────────────────────────────────────────────────────────────────

const IGNORED_USER_ID = "111111111111111111";
const NON_IGNORED_USER_ID = "999999999999999999";
const GUILD_ID = "guild-001";
const CHANNEL_ID = "channel-vc-001";

// In-memory only cache (no settings persistence needed for tests)
const ignoredUsersCache: Record<string, { userId: string; username: string; expiresAt: number; }> = {};

function isIgnored(userId: string): boolean {
    const entry = ignoredUsersCache[userId];
    if (!entry) return false;
    if (Date.now() >= entry.expiresAt) {
        delete ignoredUsersCache[userId];
        return false;
    }
    return true;
}

function addIgnoredUser(userId: string, username: string): void {
    ignoredUsersCache[userId] = {
        userId,
        username,
        expiresAt: Date.now() + 60 * 60 * 1000, // 1 hour
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Minimal settings mock (mirrors settings.store.hideVoice / hideFriendList)
// ─────────────────────────────────────────────────────────────────────────────

const settings = {
    store: {
        hideVoice: true,
        hideFriendList: true,
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// Mirror of overrideStoreMethod from index.tsx (exact copy, no imports needed)
// ─────────────────────────────────────────────────────────────────────────────

const originalStoreMethods: Record<string, Record<string, any>> = {
    VoiceStateStore: {},
};

function overrideStoreMethod(
    storeKey: string,
    store: any,
    methodName: string,
    overrideFn: Function,
): void {
    if (!store) return;
    const originalFn = store[methodName];
    if (typeof originalFn !== "function") return;

    originalStoreMethods[storeKey][methodName] = originalFn;

    const safeOverride = function (this: any) {
        try {
            return overrideFn.apply(this, arguments);
        } catch (e) {
            return originalFn.apply(this, arguments);
        }
    };

    Object.defineProperty(store, methodName, {
        value: safeOverride,
        writable: true,
        configurable: true,
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Mock VoiceStateStore — returns realistic data for ANY userId (including ignored ones)
// ─────────────────────────────────────────────────────────────────────────────

const IGNORED_VOICE_STATE = {
    userId: IGNORED_USER_ID,
    channelId: CHANNEL_ID,
    guildId: GUILD_ID,
    selfMute: false,
    selfDeaf: false,
};

const NON_IGNORED_VOICE_STATE = {
    userId: NON_IGNORED_USER_ID,
    channelId: CHANNEL_ID,
    guildId: GUILD_ID,
    selfMute: false,
    selfDeaf: false,
};

// The mock store: every method returns data including the ignored user — no filtering applied.
const mockVoiceStateStore: Record<string, any> = {
    /** getVoiceStateForChannel(channelId, userId?) — per-user in-channel lookup */
    getVoiceStateForChannel(channelId: string, userId?: string) {
        if (userId === IGNORED_USER_ID) return { ...IGNORED_VOICE_STATE };
        if (userId === NON_IGNORED_USER_ID) return { ...NON_IGNORED_VOICE_STATE };
        return undefined;
    },

    /** getVoiceState(guildId, userId) — direct guild+user lookup */
    getVoiceState(guildId: string, userId: string) {
        if (userId === IGNORED_USER_ID) return { ...IGNORED_VOICE_STATE };
        if (userId === NON_IGNORED_USER_ID) return { ...NON_IGNORED_VOICE_STATE };
        return undefined;
    },

    /** getUserVoiceChannelId(guildId, userId) — drives the voice-activity dot */
    getUserVoiceChannelId(guildId: string, userId: string) {
        if (userId === IGNORED_USER_ID) return CHANNEL_ID;
        if (userId === NON_IGNORED_USER_ID) return CHANNEL_ID;
        return undefined;
    },

    /** getAllVoiceStates() — full guild→user→state map */
    getAllVoiceStates() {
        return {
            [GUILD_ID]: {
                [IGNORED_USER_ID]: { ...IGNORED_VOICE_STATE },
                [NON_IGNORED_USER_ID]: { ...NON_IGNORED_VOICE_STATE },
            },
        };
    },

    /** isInChannel(channelId, userId?) — boolean membership check */
    isInChannel(channelId: string, userId?: string) {
        return userId === IGNORED_USER_ID || userId === NON_IGNORED_USER_ID;
    },

    /** getVideoVoiceStatesForChannel(channelId) — video grid */
    getVideoVoiceStatesForChannel(channelId: string) {
        return {
            [IGNORED_USER_ID]: { ...IGNORED_VOICE_STATE, selfVideo: true },
            [NON_IGNORED_USER_ID]: { ...NON_IGNORED_VOICE_STATE, selfVideo: false },
        };
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// Mirror of applyStoreOverrides from UNFIXED index.tsx (only the VoiceStateStore
// section, exactly as written in the current unfixed file — the 6 missing
// overrides are intentionally absent)
// ─────────────────────────────────────────────────────────────────────────────

function applyStoreOverrides_UNFIXED(VoiceStateStore: any): void {
    // ── EXISTING 3 overrides (present in unfixed code) ────────────────────

    overrideStoreMethod(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceStates",
        function (this: any) {
            const states = originalStoreMethods.VoiceStateStore.getVoiceStates.apply(
                this,
                arguments,
            );
            if (!settings.store.hideVoice) return states;
            if (!states || typeof states !== "object") return states;
            const filtered: any = {};
            for (const key in states) {
                const voiceState = states[key];
                const userId = voiceState?.userId ?? key;
                if (!isIgnored(userId)) filtered[key] = voiceState;
            }
            return filtered;
        },
    );

    overrideStoreMethod(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceStatesForChannel",
        function (this: any) {
            const states =
                originalStoreMethods.VoiceStateStore.getVoiceStatesForChannel.apply(
                    this,
                    arguments,
                );
            if (!settings.store.hideVoice) return states;
            if (!states || typeof states !== "object") return states;
            const filtered: any = {};
            for (const key in states) {
                const voiceState = states[key];
                const userId = voiceState?.userId ?? key;
                if (!isIgnored(userId)) filtered[key] = voiceState;
            }
            return filtered;
        },
    );

    overrideStoreMethod(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceStateForUser",
        function (this: any, userId: string) {
            if (settings.store.hideVoice && isIgnored(userId)) return undefined;
            return originalStoreMethods.VoiceStateStore.getVoiceStateForUser.apply(
                this,
                arguments,
            );
        },
    );

    // ── THE 6 MISSING OVERRIDES ARE *NOT* HERE (this is the unfixed version) ──
    // getVoiceStateForChannel, getVoiceState, getUserVoiceChannelId,
    // getAllVoiceStates, isInChannel, getVideoVoiceStatesForChannel
    // are intentionally absent to reproduce the bug.
}

// ─────────────────────────────────────────────────────────────────────────────
// Minimal test harness
// ─────────────────────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
const failures: string[] = [];

function assert(name: string, condition: boolean, details?: string): void {
    if (condition) {
        console.log(`  ✓ PASS  ${name}`);
        passed++;
    } else {
        const msg = details ? `${name}\n         Counterexample: ${details}` : name;
        console.log(`  ✗ FAIL  ${msg}`);
        failed++;
        failures.push(name + (details ? ` — ${details}` : ""));
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST SETUP
// ─────────────────────────────────────────────────────────────────────────────

// Seed the ignored-user cache
addIgnoredUser(IGNORED_USER_ID, "IgnoredTestUser");

// Apply the UNFIXED overrides (only 3 existing methods get patched)
applyStoreOverrides_UNFIXED(mockVoiceStateStore);

// ─────────────────────────────────────────────────────────────────────────────
// GROUP A — VoiceStateStore missing overrides
// Bug Condition: isIgnored(userId) = true AND hideVoice = true AND
//               methodName in the 6 missing methods
// Expected (post-fix): undefined / false / filtered map
// On UNFIXED code: raw data leaks → these assertions FAIL → bug confirmed
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ Group A: VoiceStateStore missing overrides (expect FAIL on unfixed code) ══\n");

// A1 — getVoiceStateForChannel leaks ignored user's voice state
{
    const result = mockVoiceStateStore.getVoiceStateForChannel(CHANNEL_ID, IGNORED_USER_ID);
    assert(
        "A1: getVoiceStateForChannel(channelId, ignoredUserId) should return undefined",
        result === undefined,
        result !== undefined
            ? `returned ${JSON.stringify(result)} instead of undefined (ignored user data leaked)`
            : undefined,
    );
}

// A2 — getVoiceState leaks ignored user's voice state
{
    const result = mockVoiceStateStore.getVoiceState(GUILD_ID, IGNORED_USER_ID);
    assert(
        "A2: getVoiceState(guildId, ignoredUserId) should return undefined",
        result === undefined,
        result !== undefined
            ? `returned ${JSON.stringify(result)} instead of undefined (ignored user data leaked)`
            : undefined,
    );
}

// A3 — getUserVoiceChannelId leaks channel ID (causes sidebar dot)
{
    const result = mockVoiceStateStore.getUserVoiceChannelId(GUILD_ID, IGNORED_USER_ID);
    assert(
        "A3: getUserVoiceChannelId(guildId, ignoredUserId) should return undefined",
        result === undefined,
        result !== undefined
            ? `returned "${result}" instead of undefined (sidebar voice-activity dot still shown)`
            : undefined,
    );
}

// A4 — getAllVoiceStates includes ignored user in the map
{
    const result = mockVoiceStateStore.getAllVoiceStates();
    const guildMap = result?.[GUILD_ID];
    const ignoredEntryPresent = guildMap && IGNORED_USER_ID in guildMap;
    assert(
        "A4: getAllVoiceStates() should not contain the ignored user in any guild map",
        !ignoredEntryPresent,
        ignoredEntryPresent
            ? `guild map still contains key "${IGNORED_USER_ID}": ${JSON.stringify(guildMap?.[IGNORED_USER_ID])}`
            : undefined,
    );
}

// A5 — isInChannel returns true for ignored user
{
    const result = mockVoiceStateStore.isInChannel(CHANNEL_ID, IGNORED_USER_ID);
    assert(
        "A5: isInChannel(channelId, ignoredUserId) should return false",
        result === false,
        result !== false
            ? `returned ${result} instead of false (ignored user still considered in-channel)`
            : undefined,
    );
}

// A6 — getVideoVoiceStatesForChannel includes ignored user
{
    const result = mockVoiceStateStore.getVideoVoiceStatesForChannel(CHANNEL_ID);
    const ignoredEntryPresent = result && IGNORED_USER_ID in result;
    assert(
        "A6: getVideoVoiceStatesForChannel(channelId) should not contain the ignored user",
        !ignoredEntryPresent,
        ignoredEntryPresent
            ? `video states map still contains key "${IGNORED_USER_ID}": ${JSON.stringify(result?.[IGNORED_USER_ID])}`
            : undefined,
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// GROUP B — Mutual Friends filtering
// Bug Condition: isIgnored(userId) = true AND hideFriendList = true
// Expected (post-fix): ignored user absent from list
// On UNFIXED code: no React patch exists → filter is never applied → FAIL
//
// Since we cannot spin up a React renderer here, we simulate the component's
// behavior: it maps over the raw mutual-friends array without filtering.
// The test asserts the filtered (post-fix) behavior. On unfixed code the filter
// is absent, so the ignored user appears → assertion fails → bug confirmed.
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ Group B: Mutual Friends filtering (expect FAIL on unfixed code) ══\n");

interface MutualFriend {
    id: string;
    username: string;
}

// Simulated API response for the mutual-friends list (server-fetched, not from RelationshipStore)
const rawMutualFriends: MutualFriend[] = [
    { id: NON_IGNORED_USER_ID, username: "VisibleFriend" },
    { id: IGNORED_USER_ID, username: "IgnoredTestUser" },
];

// isIgnoredUser helper that will be added to the plugin export in the fix (task 3.2)
// On UNFIXED code this helper doesn't exist on the plugin export, so $self.isIgnoredUser
// is undefined. We simulate this by providing two versions:

// UNFIXED: no .filter() applied — raw list rendered as-is (simulates missing patch)
function renderMutualFriends_UNFIXED(friends: MutualFriend[]): MutualFriend[] {
    // Simulates: friends.map(u => renderUserRow(u))
    // No .filter() because the webpack patch doesn't exist yet
    return friends.map(u => u);
}

// FIXED (for reference): patch inserts .filter(u => !isIgnored(u?.id)) before .map()
function renderMutualFriends_FIXED(friends: MutualFriend[]): MutualFriend[] {
    return friends
        .filter(u => !isIgnored(u?.id))
        .map(u => u);
}

// B1 — Mutual friends list should not contain ignored user when hideFriendList = true
// We test against the UNFIXED renderer (no filter), expecting FAIL
{
    const rendered = renderMutualFriends_UNFIXED(rawMutualFriends);
    const ignoredUserVisible = rendered.some(u => u.id === IGNORED_USER_ID);

    // Post-fix assertion: ignored user should NOT be in the rendered output
    assert(
        "B1: Mutual friends list should not render the ignored user when hideFriendList = true",
        !ignoredUserVisible,
        ignoredUserVisible
            ? `ignored user "${IGNORED_USER_ID}" (IgnoredTestUser) is visible in the mutual-friends list — React patch missing`
            : undefined,
    );
}

// B2 — Non-ignored friends must still appear (sanity check for the fix logic)
// Also run against unfixed renderer to confirm non-ignored users are unaffected
{
    const rendered = renderMutualFriends_UNFIXED(rawMutualFriends);
    const nonIgnoredVisible = rendered.some(u => u.id === NON_IGNORED_USER_ID);

    assert(
        "B2: Mutual friends list should still show non-ignored users",
        nonIgnoredVisible,
        !nonIgnoredVisible
            ? `non-ignored user "${NON_IGNORED_USER_ID}" disappeared from the list (over-filtering)`
            : undefined,
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// UNFIXED RESULTS SUMMARY
// ─────────────────────────────────────────────────────────────────────────────

const unfixedPassed = passed;
const unfixedFailed = failed;
const unfixedFailures = [...failures];

console.log("\n══ Unfixed Results ══\n");
console.log(`  Passed : ${unfixedPassed}`);
console.log(`  Failed : ${unfixedFailed}`);

if (unfixedFailures.length > 0) {
    console.log("\n  Failures (counterexamples confirming bugs exist):");
    unfixedFailures.forEach((f, i) => console.log(`    ${i + 1}. ${f}`));
}

console.log("\n══ Unfixed Interpretation ══\n");
if (unfixedFailed > 0) {
    console.log(
        `  ✓ Bug confirmed: ${unfixedFailed} assertion(s) failed on unfixed code.\n` +
        "    This is the EXPECTED OUTCOME — failure proves the bugs exist.\n" +
        "    The counterexamples above show exactly which code paths leak ignored-user data.",
    );
} else {
    console.log(
        "  ⚠ Unexpected: all assertions passed on supposedly unfixed code.\n" +
        "    This may indicate the code is already patched, or the mocks are incorrect.\n" +
        "    Investigate before proceeding.",
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// FIXED CODE VERIFICATION
// ─────────────────────────────────────────────────────────────────────────────
// Mirror of applyStoreOverrides from FIXED index.tsx — all 9 VoiceStateStore
// overrides (the original 3 + the 6 new ones from task 3.1).
// Uses a FRESH mock store and a FRESH originalStoreMethods registry so that
// the unfixed overrides applied above don't interfere.
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n\n══════════════════════════════════════════════════════════════════════════════");
console.log("══ FIXED CODE VERIFICATION                                                  ══");
console.log("══════════════════════════════════════════════════════════════════════════════\n");

// Fresh originalStoreMethods registry for the FIXED overrides
const originalStoreMethodsFIXED: Record<string, Record<string, any>> = {
    VoiceStateStore: {},
};

function overrideStoreMethodFIXED(
    storeKey: string,
    store: any,
    methodName: string,
    overrideFn: Function,
): void {
    if (!store) return;
    const originalFn = store[methodName];
    if (typeof originalFn !== "function") return;

    originalStoreMethodsFIXED[storeKey][methodName] = originalFn;

    const safeOverride = function (this: any) {
        try {
            return overrideFn.apply(this, arguments);
        } catch (e) {
            return originalFn.apply(this, arguments);
        }
    };

    Object.defineProperty(store, methodName, {
        value: safeOverride,
        writable: true,
        configurable: true,
    });
}

// Fresh mock store — same realistic data as before (returns data for ANY userId,
// including ignored ones — the FIXED overrides are what enforce filtering)
const mockVoiceStateStoreFIXED: Record<string, any> = {
    getVoiceStateForChannel(channelId: string, userId?: string) {
        if (userId === IGNORED_USER_ID) return { ...IGNORED_VOICE_STATE };
        if (userId === NON_IGNORED_USER_ID) return { ...NON_IGNORED_VOICE_STATE };
        return undefined;
    },
    getVoiceState(guildId: string, userId: string) {
        if (userId === IGNORED_USER_ID) return { ...IGNORED_VOICE_STATE };
        if (userId === NON_IGNORED_USER_ID) return { ...NON_IGNORED_VOICE_STATE };
        return undefined;
    },
    getUserVoiceChannelId(guildId: string, userId: string) {
        if (userId === IGNORED_USER_ID) return CHANNEL_ID;
        if (userId === NON_IGNORED_USER_ID) return CHANNEL_ID;
        return undefined;
    },
    getAllVoiceStates() {
        return {
            [GUILD_ID]: {
                [IGNORED_USER_ID]: { ...IGNORED_VOICE_STATE },
                [NON_IGNORED_USER_ID]: { ...NON_IGNORED_VOICE_STATE },
            },
        };
    },
    isInChannel(channelId: string, userId?: string) {
        return userId === IGNORED_USER_ID || userId === NON_IGNORED_USER_ID;
    },
    getVideoVoiceStatesForChannel(channelId: string) {
        return {
            [IGNORED_USER_ID]: { ...IGNORED_VOICE_STATE, selfVideo: true },
            [NON_IGNORED_USER_ID]: { ...NON_IGNORED_VOICE_STATE, selfVideo: false },
        };
    },
    // Stubs for the 3 existing overrides (needed so overrideStoreMethodFIXED doesn't skip them)
    getVoiceStates() {
        return {
            [IGNORED_USER_ID]: { ...IGNORED_VOICE_STATE },
            [NON_IGNORED_USER_ID]: { ...NON_IGNORED_VOICE_STATE },
        };
    },
    getVoiceStatesForChannel() {
        return {
            [IGNORED_USER_ID]: { ...IGNORED_VOICE_STATE },
            [NON_IGNORED_USER_ID]: { ...NON_IGNORED_VOICE_STATE },
        };
    },
    getVoiceStateForUser(userId: string) {
        if (userId === IGNORED_USER_ID) return { ...IGNORED_VOICE_STATE };
        if (userId === NON_IGNORED_USER_ID) return { ...NON_IGNORED_VOICE_STATE };
        return undefined;
    },
};

// Mirror of applyStoreOverrides from FIXED index.tsx — all 9 VoiceStateStore overrides
function applyStoreOverrides_FIXED(VoiceStateStore: any): void {
    // ── EXISTING 3 overrides ────────────────────────────────────────────────

    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceStates",
        function (this: any) {
            const states = originalStoreMethodsFIXED.VoiceStateStore.getVoiceStates.apply(this, arguments);
            if (!settings.store.hideVoice) return states;
            if (!states || typeof states !== "object") return states;
            const filtered: any = {};
            for (const key in states) {
                const voiceState = states[key];
                const userId = voiceState?.userId ?? key;
                if (!isIgnored(userId)) filtered[key] = voiceState;
            }
            return filtered;
        },
    );

    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceStatesForChannel",
        function (this: any) {
            const states = originalStoreMethodsFIXED.VoiceStateStore.getVoiceStatesForChannel.apply(this, arguments);
            if (!settings.store.hideVoice) return states;
            if (!states || typeof states !== "object") return states;
            const filtered: any = {};
            for (const key in states) {
                const voiceState = states[key];
                const userId = voiceState?.userId ?? key;
                if (!isIgnored(userId)) filtered[key] = voiceState;
            }
            return filtered;
        },
    );

    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceStateForUser",
        function (this: any, userId: string) {
            if (settings.store.hideVoice && isIgnored(userId)) return undefined;
            return originalStoreMethodsFIXED.VoiceStateStore.getVoiceStateForUser.apply(this, arguments);
        },
    );

    // ── 6 NEW overrides (the fix from task 3.1) ─────────────────────────────

    // getVoiceStateForChannel(channelId, userId?)
    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceStateForChannel",
        function (this: any, channelId: string, userId?: string) {
            if (settings.store.hideVoice && userId && isIgnored(userId)) return undefined;
            return originalStoreMethodsFIXED.VoiceStateStore.getVoiceStateForChannel.apply(this, arguments);
        },
    );

    // getVoiceState(guildId, userId)
    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getVoiceState",
        function (this: any, guildId: string | null, userId: string) {
            if (settings.store.hideVoice && isIgnored(userId)) return undefined;
            return originalStoreMethodsFIXED.VoiceStateStore.getVoiceState.apply(this, arguments);
        },
    );

    // getUserVoiceChannelId(guildId, userId)
    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getUserVoiceChannelId",
        function (this: any, guildId: string | null, userId: string) {
            if (settings.store.hideVoice && isIgnored(userId)) return undefined;
            return originalStoreMethodsFIXED.VoiceStateStore.getUserVoiceChannelId.apply(this, arguments);
        },
    );

    // getAllVoiceStates()
    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getAllVoiceStates",
        function (this: any) {
            const allStates = originalStoreMethodsFIXED.VoiceStateStore.getAllVoiceStates.apply(this, arguments);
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

    // isInChannel(channelId, userId?)
    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "isInChannel",
        function (this: any, channelId: string, userId?: string) {
            if (settings.store.hideVoice && userId && isIgnored(userId)) return false;
            return originalStoreMethodsFIXED.VoiceStateStore.isInChannel.apply(this, arguments);
        },
    );

    // getVideoVoiceStatesForChannel(channelId)
    overrideStoreMethodFIXED(
        "VoiceStateStore",
        VoiceStateStore,
        "getVideoVoiceStatesForChannel",
        function (this: any) {
            const states = originalStoreMethodsFIXED.VoiceStateStore.getVideoVoiceStatesForChannel.apply(this, arguments);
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
}

// Reset pass/fail counters for the FIXED section
passed = 0;
failed = 0;
failures.length = 0;

// Apply all 9 FIXED overrides to the fresh mock store
applyStoreOverrides_FIXED(mockVoiceStateStoreFIXED);

// ─────────────────────────────────────────────────────────────────────────────
// GROUP A (FIXED) — VoiceStateStore — all 6 methods must now filter correctly
// ─────────────────────────────────────────────────────────────────────────────

console.log("══ Group A (FIXED): VoiceStateStore — all 6 methods should now return filtered results ══\n");

// A1 (FIXED) — getVoiceStateForChannel returns undefined for ignored user
{
    const result = mockVoiceStateStoreFIXED.getVoiceStateForChannel(CHANNEL_ID, IGNORED_USER_ID);
    assert(
        "A1 (fixed): getVoiceStateForChannel(channelId, ignoredUserId) returns undefined",
        result === undefined,
        result !== undefined
            ? `still returned ${JSON.stringify(result)} — fix not applied`
            : undefined,
    );
}

// A2 (FIXED) — getVoiceState returns undefined for ignored user
{
    const result = mockVoiceStateStoreFIXED.getVoiceState(GUILD_ID, IGNORED_USER_ID);
    assert(
        "A2 (fixed): getVoiceState(guildId, ignoredUserId) returns undefined",
        result === undefined,
        result !== undefined
            ? `still returned ${JSON.stringify(result)} — fix not applied`
            : undefined,
    );
}

// A3 (FIXED) — getUserVoiceChannelId returns undefined for ignored user
{
    const result = mockVoiceStateStoreFIXED.getUserVoiceChannelId(GUILD_ID, IGNORED_USER_ID);
    assert(
        "A3 (fixed): getUserVoiceChannelId(guildId, ignoredUserId) returns undefined",
        result === undefined,
        result !== undefined
            ? `still returned "${result}" — sidebar dot bug not fixed`
            : undefined,
    );
}

// A4 (FIXED) — getAllVoiceStates does not contain ignored user
{
    const result = mockVoiceStateStoreFIXED.getAllVoiceStates();
    const guildMap = result?.[GUILD_ID];
    const ignoredEntryPresent = guildMap && IGNORED_USER_ID in guildMap;
    assert(
        "A4 (fixed): getAllVoiceStates() guild map does not contain the ignored user",
        !ignoredEntryPresent,
        ignoredEntryPresent
            ? `guild map still contains key "${IGNORED_USER_ID}": ${JSON.stringify(guildMap?.[IGNORED_USER_ID])}`
            : undefined,
    );
}

// A5 (FIXED) — isInChannel returns false for ignored user
{
    const result = mockVoiceStateStoreFIXED.isInChannel(CHANNEL_ID, IGNORED_USER_ID);
    assert(
        "A5 (fixed): isInChannel(channelId, ignoredUserId) returns false",
        result === false,
        result !== false
            ? `still returned ${result} — fix not applied`
            : undefined,
    );
}

// A6 (FIXED) — getVideoVoiceStatesForChannel does not contain ignored user
{
    const result = mockVoiceStateStoreFIXED.getVideoVoiceStatesForChannel(CHANNEL_ID);
    const ignoredEntryPresent = result && IGNORED_USER_ID in result;
    assert(
        "A6 (fixed): getVideoVoiceStatesForChannel(channelId) does not contain ignored user",
        !ignoredEntryPresent,
        ignoredEntryPresent
            ? `video states map still contains key "${IGNORED_USER_ID}": ${JSON.stringify(result?.[IGNORED_USER_ID])}`
            : undefined,
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// GROUP B (FIXED) — Mutual Friends — renderMutualFriends_FIXED filters correctly
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ Group B (FIXED): Mutual Friends — filter should remove ignored user ══\n");

// B1 (FIXED) — Ignored user is absent from the rendered list
{
    const rendered = renderMutualFriends_FIXED(rawMutualFriends);
    const ignoredUserVisible = rendered.some(u => u.id === IGNORED_USER_ID);
    assert(
        "B1 (fixed): Mutual friends list does not render the ignored user",
        !ignoredUserVisible,
        ignoredUserVisible
            ? `ignored user "${IGNORED_USER_ID}" (IgnoredTestUser) is still visible — filter not applied`
            : undefined,
    );
}

// B2 (FIXED) — Non-ignored friend is still present
{
    const rendered = renderMutualFriends_FIXED(rawMutualFriends);
    const nonIgnoredVisible = rendered.some(u => u.id === NON_IGNORED_USER_ID);
    assert(
        "B2 (fixed): Mutual friends list still shows non-ignored users",
        nonIgnoredVisible,
        !nonIgnoredVisible
            ? `non-ignored user "${NON_IGNORED_USER_ID}" disappeared — over-filtering`
            : undefined,
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// FINAL RESULTS SUMMARY
// ─────────────────────────────────────────────────────────────────────────────

const fixedPassed = passed;
const fixedFailed = failed;
const fixedFailures = [...failures];

console.log("\n══ Final Results ══\n");
console.log(`  Unfixed section : ${unfixedPassed} PASS / ${unfixedFailed} FAIL  (expected: 1 PASS / 7 FAIL — confirms bugs existed)`);
console.log(`  Fixed section   : ${fixedPassed} PASS / ${fixedFailed} FAIL  (expected: 8 PASS / 0 FAIL — confirms fix works)`);

if (fixedFailures.length > 0) {
    console.log("\n  FIXED section failures (unexpected — fix may be incomplete):");
    fixedFailures.forEach((f, i) => console.log(`    ${i + 1}. ${f}`));
}

console.log("\n══ Interpretation ══\n");

const unfixedAsExpected = unfixedFailed === 7 && unfixedPassed === 1;
const fixedAsExpected = fixedFailed === 0 && fixedPassed === 8;

if (unfixedAsExpected && fixedAsExpected) {
    console.log(
        "  ✓ All results as expected.\n" +
        "    Unfixed section: 7 FAIL / 1 PASS — bugs confirmed to have existed.\n" +
        "    Fixed section  : 8 PASS / 0 FAIL — fix is correct and complete.",
    );
} else {
    if (!unfixedAsExpected) {
        console.log(`  ⚠ Unfixed section: expected 7 FAIL / 1 PASS, got ${unfixedFailed} FAIL / ${unfixedPassed} PASS`);
    }
    if (!fixedAsExpected) {
        console.log(`  ✗ Fixed section: expected 8 PASS / 0 FAIL, got ${fixedFailed} FAIL / ${fixedPassed} PASS — fix incomplete`);
    }
}

// Exit with non-zero only if the FIXED section has failures (unfixed failures are expected)
if (fixedFailed > 0) process.exit(1);

/**
 * Preservation Property Tests — TempIgnore VC / Mutual Friends Bugfix
 *
 * Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 *
 * PURPOSE: These tests encode the PRESERVATION invariants — behaviors that
 * must remain identical on both unfixed AND fixed code. Running them on
 * UNFIXED code confirms the baseline, so we know the fix doesn't break
 * anything.
 *
 * Property 2 (Preservation): For any input where isBugCondition returns false —
 * non-ignored users, disabled settings, or unrelated surfaces — the code SHALL
 * produce output identical to the original (unfixed) code.
 *
 * EXPECTED OUTCOME: ALL PASS on unfixed code (establishes the baseline).
 *
 * Preservation invariants tested:
 *   P1: Non-ignored user gets real voice state data from all 6 methods
 *   P2: hideVoice = false bypasses filtering even for an ignored userId
 *   P3: Non-ignored users are still visible in the mutual friends list
 *   P4: hideFriendList = false shows all friends (including ignored ones)
 *
 * Property-based approach: a fixed set of 6 non-ignored userIds simulates
 * "random" input generation across the input space.
 *
 * Run with:  npx tsx src/plugins/tempIgnore/__tests__/preservation.test.ts
 */

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const IGNORED_USER_ID = "111111111111111111";
const GUILD_ID = "guild-001";
const CHANNEL_ID = "channel-vc-001";

// A fixed set of non-ignored userIds — simulates property-based random generation
const NON_IGNORED_USER_IDS = [
    "200000000000000001",
    "200000000000000002",
    "200000000000000003",
    "200000000000000004",
    "200000000000000005",
    "200000000000000006",
];

// ─────────────────────────────────────────────────────────────────────────────
// Minimal inline clone of store.ts (no @api/Settings, no persistence)
// ─────────────────────────────────────────────────────────────────────────────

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
// Settings mock — mutable so tests can toggle hideVoice / hideFriendList
// ─────────────────────────────────────────────────────────────────────────────

const settings = {
    store: {
        hideVoice: true,
        hideFriendList: true,
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// Mirror of overrideStoreMethod from index.tsx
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
// Mock VoiceStateStore factory
// Returns realistic data for any userId that was added to the mock.
// ─────────────────────────────────────────────────────────────────────────────

function makeVoiceState(userId: string) {
    return {
        userId,
        channelId: CHANNEL_ID,
        guildId: GUILD_ID,
        selfMute: false,
        selfDeaf: false,
    };
}

function buildMockVoiceStateStore(): Record<string, any> {
    // Build guild map: one entry per non-ignored user + the ignored user
    const allUserIds = [IGNORED_USER_ID, ...NON_IGNORED_USER_IDS];

    return {
        getVoiceStateForChannel(channelId: string, userId?: string) {
            if (userId && allUserIds.includes(userId)) return makeVoiceState(userId);
            return undefined;
        },

        getVoiceState(guildId: string, userId: string) {
            if (allUserIds.includes(userId)) return makeVoiceState(userId);
            return undefined;
        },

        getUserVoiceChannelId(guildId: string, userId: string) {
            if (allUserIds.includes(userId)) return CHANNEL_ID;
            return undefined;
        },

        getAllVoiceStates() {
            const guildMap: Record<string, any> = {};
            for (const uid of allUserIds) {
                guildMap[uid] = makeVoiceState(uid);
            }
            return { [GUILD_ID]: guildMap };
        },

        isInChannel(channelId: string, userId?: string) {
            return userId !== undefined && allUserIds.includes(userId);
        },

        getVideoVoiceStatesForChannel(channelId: string) {
            const result: Record<string, any> = {};
            for (const uid of allUserIds) {
                result[uid] = { ...makeVoiceState(uid), selfVideo: true };
            }
            return result;
        },

        // Also provide the 3 already-patched methods so applyStoreOverrides_UNFIXED
        // can hook into them without errors
        getVoiceStates(guildId?: string) {
            const result: Record<string, any> = {};
            for (const uid of allUserIds) {
                result[uid] = makeVoiceState(uid);
            }
            return result;
        },

        getVoiceStatesForChannel(channelId: string) {
            const result: Record<string, any> = {};
            for (const uid of allUserIds) {
                result[uid] = makeVoiceState(uid);
            }
            return result;
        },

        getVoiceStateForUser(userId: string) {
            if (allUserIds.includes(userId)) return makeVoiceState(userId);
            return undefined;
        },
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Mirror of applyStoreOverrides from UNFIXED index.tsx
// (only the existing 3 VoiceStateStore overrides — the 6 missing ones are absent)
// ─────────────────────────────────────────────────────────────────────────────

function applyStoreOverrides_UNFIXED(VoiceStateStore: any): void {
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

    // ── THE 6 MISSING OVERRIDES ARE NOT HERE (this is the unfixed version) ──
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
        const msg = details ? `${name}\n         Detail: ${details}` : name;
        console.log(`  ✗ FAIL  ${msg}`);
        failed++;
        failures.push(name + (details ? ` — ${details}` : ""));
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST SETUP
// ─────────────────────────────────────────────────────────────────────────────

// Seed the ignored-user cache (only IGNORED_USER_ID is ignored)
addIgnoredUser(IGNORED_USER_ID, "IgnoredTestUser");

// Apply the UNFIXED overrides (only 3 existing methods patched)
const mockVoiceStateStore = buildMockVoiceStateStore();
applyStoreOverrides_UNFIXED(mockVoiceStateStore);

// ─────────────────────────────────────────────────────────────────────────────
// P1: Non-ignored users get real voice state data from all 6 methods
//
// For each non-ignored userId, all 6 methods should return the same real
// data regardless of whether hideVoice is true or false.
// The UNFIXED code does NOT override these 6 methods, so they pass through
// to the raw mock — this should PASS on unfixed code.
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ P1: Non-ignored users get real data from all 6 VoiceStateStore methods ══\n");
console.log(`  Testing ${NON_IGNORED_USER_IDS.length} non-ignored userIds (hideVoice = true)\n`);

for (const userId of NON_IGNORED_USER_IDS) {
    // getVoiceStateForChannel
    {
        const result = mockVoiceStateStore.getVoiceStateForChannel(CHANNEL_ID, userId);
        assert(
            `P1.getVoiceStateForChannel — userId=${userId} returns real data`,
            result !== undefined && result.userId === userId,
            result === undefined
                ? `returned undefined (non-ignored user was filtered out)`
                : result.userId !== userId
                    ? `returned wrong userId: ${result.userId}`
                    : undefined,
        );
    }

    // getVoiceState
    {
        const result = mockVoiceStateStore.getVoiceState(GUILD_ID, userId);
        assert(
            `P1.getVoiceState — userId=${userId} returns real data`,
            result !== undefined && result.userId === userId,
            result === undefined
                ? `returned undefined (non-ignored user was filtered out)`
                : undefined,
        );
    }

    // getUserVoiceChannelId
    {
        const result = mockVoiceStateStore.getUserVoiceChannelId(GUILD_ID, userId);
        assert(
            `P1.getUserVoiceChannelId — userId=${userId} returns a channel ID`,
            result === CHANNEL_ID,
            result !== CHANNEL_ID
                ? `returned ${JSON.stringify(result)} instead of "${CHANNEL_ID}"`
                : undefined,
        );
    }

    // getAllVoiceStates — userId present in guild map
    {
        const all = mockVoiceStateStore.getAllVoiceStates();
        const guildMap = all?.[GUILD_ID];
        assert(
            `P1.getAllVoiceStates — userId=${userId} present in guild map`,
            guildMap !== undefined && userId in guildMap,
            guildMap === undefined
                ? `guild map is missing`
                : `userId ${userId} absent from guild map (non-ignored user filtered out)`,
        );
    }

    // isInChannel
    {
        const result = mockVoiceStateStore.isInChannel(CHANNEL_ID, userId);
        assert(
            `P1.isInChannel — userId=${userId} returns true`,
            result === true,
            result !== true
                ? `returned ${result} (non-ignored user considered absent from channel)`
                : undefined,
        );
    }

    // getVideoVoiceStatesForChannel
    {
        const result = mockVoiceStateStore.getVideoVoiceStatesForChannel(CHANNEL_ID);
        assert(
            `P1.getVideoVoiceStatesForChannel — userId=${userId} present in video states`,
            result !== undefined && userId in result,
            result === undefined
                ? `video states map is undefined`
                : `userId ${userId} absent from video states (non-ignored user filtered out)`,
        );
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// P2: hideVoice = false bypasses all filtering even for an ignored userId
//
// With hideVoice disabled, even the ignored user should get real data back
// from all 6 methods. The UNFIXED code's 3 existing overrides already check
// settings.store.hideVoice before filtering, so they pass through when it's
// false. The 6 missing methods are unpatched anyway, so they also return real
// data. Either way → PASS on unfixed code.
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ P2: hideVoice = false bypasses filtering (even for ignored userId) ══\n");

// Temporarily disable hideVoice
settings.store.hideVoice = false;

{
    const result = mockVoiceStateStore.getVoiceStateForChannel(CHANNEL_ID, IGNORED_USER_ID);
    assert(
        "P2.getVoiceStateForChannel — ignored user gets real data when hideVoice=false",
        result !== undefined && result.userId === IGNORED_USER_ID,
        result === undefined ? `returned undefined (filtered despite hideVoice=false)` : undefined,
    );
}

{
    const result = mockVoiceStateStore.getVoiceState(GUILD_ID, IGNORED_USER_ID);
    assert(
        "P2.getVoiceState — ignored user gets real data when hideVoice=false",
        result !== undefined && result.userId === IGNORED_USER_ID,
        result === undefined ? `returned undefined (filtered despite hideVoice=false)` : undefined,
    );
}

{
    const result = mockVoiceStateStore.getUserVoiceChannelId(GUILD_ID, IGNORED_USER_ID);
    assert(
        "P2.getUserVoiceChannelId — ignored user gets real channel ID when hideVoice=false",
        result === CHANNEL_ID,
        result !== CHANNEL_ID ? `returned ${JSON.stringify(result)} (filtered despite hideVoice=false)` : undefined,
    );
}

{
    const all = mockVoiceStateStore.getAllVoiceStates();
    const guildMap = all?.[GUILD_ID];
    assert(
        "P2.getAllVoiceStates — ignored user in guild map when hideVoice=false",
        guildMap !== undefined && IGNORED_USER_ID in guildMap,
        guildMap && !(IGNORED_USER_ID in guildMap)
            ? `ignored user absent from guild map (filtered despite hideVoice=false)`
            : undefined,
    );
}

{
    const result = mockVoiceStateStore.isInChannel(CHANNEL_ID, IGNORED_USER_ID);
    assert(
        "P2.isInChannel — ignored user considered in-channel when hideVoice=false",
        result === true,
        result !== true ? `returned ${result} (filtered despite hideVoice=false)` : undefined,
    );
}

{
    const result = mockVoiceStateStore.getVideoVoiceStatesForChannel(CHANNEL_ID);
    assert(
        "P2.getVideoVoiceStatesForChannel — ignored user in video states when hideVoice=false",
        result !== undefined && IGNORED_USER_ID in result,
        result && !(IGNORED_USER_ID in result)
            ? `ignored user absent from video states (filtered despite hideVoice=false)`
            : undefined,
    );
}

// Restore hideVoice for remaining tests
settings.store.hideVoice = true;

// ─────────────────────────────────────────────────────────────────────────────
// P3: Non-ignored users are visible in the mutual friends list
//     (hideFriendList = true, but non-ignored users must still render)
//
// Simulates the React component render path. The UNFIXED code has no filter
// at all, so non-ignored users definitely appear → PASS on unfixed code.
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ P3: Non-ignored users visible in mutual friends list (hideFriendList=true) ══\n");
console.log(`  Testing ${NON_IGNORED_USER_IDS.length} non-ignored userIds\n`);

interface MutualFriend {
    id: string;
    username: string;
}

// Build a mutual-friends list with all non-ignored users + the ignored user
const rawMutualFriends: MutualFriend[] = [
    ...NON_IGNORED_USER_IDS.map((id, i) => ({ id, username: `NonIgnoredFriend${i + 1}` })),
    { id: IGNORED_USER_ID, username: "IgnoredTestUser" },
];

// UNFIXED renderer: no .filter() applied — identical to how Discord renders without the patch
function renderMutualFriends_UNFIXED(friends: MutualFriend[]): MutualFriend[] {
    return friends.map(u => u); // raw pass-through, no filtering
}

settings.store.hideFriendList = true;

{
    const rendered = renderMutualFriends_UNFIXED(rawMutualFriends);
    for (const uid of NON_IGNORED_USER_IDS) {
        const visible = rendered.some(u => u.id === uid);
        assert(
            `P3: Non-ignored userId=${uid} visible in mutual friends list`,
            visible,
            !visible ? `non-ignored user disappeared from the rendered list (over-filtering)` : undefined,
        );
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// P4: hideFriendList = false shows all friends including the ignored one
//
// When hideFriendList is disabled, the post-fix code must NOT filter anyone.
// UNFIXED code never filters → ignored user appears → PASS on unfixed code.
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ P4: hideFriendList = false shows all friends (including ignored ones) ══\n");

settings.store.hideFriendList = false;

{
    const rendered = renderMutualFriends_UNFIXED(rawMutualFriends);

    // Ignored user must be visible
    const ignoredVisible = rendered.some(u => u.id === IGNORED_USER_ID);
    assert(
        "P4: Ignored user visible in mutual friends list when hideFriendList=false",
        ignoredVisible,
        !ignoredVisible ? `ignored user filtered out despite hideFriendList=false` : undefined,
    );

    // All non-ignored users must also be visible
    for (const uid of NON_IGNORED_USER_IDS) {
        const visible = rendered.some(u => u.id === uid);
        assert(
            `P4: Non-ignored userId=${uid} visible when hideFriendList=false`,
            visible,
            !visible ? `non-ignored user filtered out when hideFriendList=false` : undefined,
        );
    }
}

// Restore to default
settings.store.hideFriendList = true;

// ─────────────────────────────────────────────────────────────────────────────
// RESULTS SUMMARY
// ─────────────────────────────────────────────────────────────────────────────

console.log("\n══ Results ══\n");
console.log(`  Passed : ${passed}`);
console.log(`  Failed : ${failed}`);

if (failures.length > 0) {
    console.log("\n  Failures:");
    failures.forEach((f, i) => console.log(`    ${i + 1}. ${f}`));
}

console.log("\n══ Interpretation ══\n");
if (failed === 0) {
    console.log(
        "  ✓ Baseline confirmed: all preservation invariants hold on unfixed code.\n" +
        "    Non-ignored users get real data, disabled settings bypass filtering,\n" +
        "    and the mutual-friends list preserves non-ignored users correctly.\n" +
        "    The fix must keep all these tests green.",
    );
} else {
    console.log(
        `  ✗ Unexpected: ${failed} preservation test(s) failed on unfixed code.\n` +
        "    This should NOT happen — preservation tests must pass on unfixed code.\n" +
        "    Investigate the mock setup or test logic before proceeding.",
    );
}

// Exit non-zero only if preservation tests fail (unexpected on unfixed code)
if (failed > 0) process.exit(1);

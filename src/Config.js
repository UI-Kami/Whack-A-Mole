// src/Config.js - Central Configuration, Continuous Piano Tiles Pacing Curve & Text Pools
export const WIN_HITS = 50;

export function computePacingCurve(elapsedSec = 0, hits = 0) {
    const elapsed = Math.min(90.0, Math.max(0.0, elapsedSec));
    const safeHits = Math.max(0, hits || 0);
    const lerp = (a, b, t) => a + (b - a) * t;
    const lerpCurve = (start, mid, end, t) => (
        t <= 0.5 ? lerp(start, mid, t * 2.0) : lerp(mid, end, (t - 0.5) * 2.0)
    );

    // Continuous "Piano Tiles" intensity factor combining elapsed time (78%) + hit momentum (22%)
    const timeP = Math.min(1.0, Math.max(0.0, elapsed / 90.0));
    const hitP = Math.min(1.0, Math.max(0.0, safeHits / WIN_HITS));
    const intensity = Math.min(1.0, 0.78 * timeP + 0.22 * hitP);

    // Extreme Piano Tiles high-speed curve from 1:30 start (2.5x) -> mid (4.85x) -> 0:00 climax (7.5x)
    const scrollMultiplier   = lerpCurve(2.50, 4.85, 7.50, intensity);
    const popDuration        = lerpCurve(0.15, 0.10, 0.06, intensity);
    const holdDuration       = lerpCurve(0.46, 0.29, 0.15, intensity);
    const duckDuration       = lerpCurve(0.14, 0.10, 0.06, intensity);
    const spawnInterval      = lerpCurve(0.48, 0.31, 0.18, intensity);
    const redRetreatDuration = Math.max(0.20, duckDuration);
    const maxSimultaneous    = (intensity < 0.25) ? 3 : ((intensity < 0.58) ? 4 : 5);

    // Mid-game surprise throw interval tightens within [2.2s, 3.5s] as speed climbs
    const midGameThrowMin    = lerp(2.6, 2.2, intensity);
    const midGameThrowMax    = lerp(3.5, 2.8, intensity);

    // Aggressive bomb density: 28% -> 45% (cap 2) in first 45s; 58% -> 70% (cap 3-4) in last 45s
    const isFirstHalf = elapsed <= 45.0;
    const p1 = isFirstHalf ? (elapsed / 45.0) : 1.0;
    const p2 = isFirstHalf ? 0.0 : ((elapsed - 45.0) / 45.0);
    const bombProb = isFirstHalf ? lerp(0.28, 0.45, p1) : lerp(0.58, 0.70, p2);
    const maxActiveBombs = isFirstHalf ? 2 : ((intensity >= 0.70 || elapsed >= 68.0) ? 4 : 3);

    return {
        phase: isFirstHalf ? 1 : 2,
        phaseProgress: isFirstHalf ? p1 : p2,
        timeP,
        hitP,
        intensity,
        scrollMultiplier,
        popDuration,
        holdDuration,
        duckDuration,
        redRetreatDuration,
        spawnInterval,
        midGameThrowMin,
        midGameThrowMax,
        bombProb,
        maxActiveBombs,
        maxSimultaneous
    };
}

export const CONFIG = {
    // Exact Portrait Kiosk Target Resolution (1080 x 1920, 9:16 Aspect Ratio)
    VIEWPORT_WIDTH: 1080,
    VIEWPORT_HEIGHT: 1920,
    ASPECT_RATIO: 9 / 16,
    IS_PORTRAIT: true,

    // Hole Grid Configuration (3 Columns x 3 Rows, Centered for 9:16 Kiosk)
    GRID_MODE: 9,
    HOLE_ROWS: 3,
    HOLE_COLUMNS: 3,
    PADDING_TOP: 280,         // Safe zone below top HUD
    PADDING_BOTTOM: 200,      // Safe zone above bottom progress bar
    PADDING_HORIZONTAL: 80,   // Safe margin from screen sides

    // Hole Proportions
    HOLE_BASE_RADIUS_X: 130,
    HOLE_BASE_RADIUS_Y: 65,

    // 90-Second Timeline & Scroll Base Speed Settings
    TOTAL_DURATION: 90.0,         // 1:30 in seconds
    TARGET_NORMAL_HITS: WIN_HITS, // 50 normal hits required to open Mystery Box
    SCROLL_SPEED: 110,            // Base downward px/s (2.5x -> 4.85x -> 7.5x continuous curve)

    // Timeline Phases (Seconds elapsed from start 0:00 to 1:30)
    PHASE_WARMUP_END: 20.0,
    PHASE_MIDDLE_END: 50.0,
    PHASE_PRESSURE_END: 80.0,
    PHASE_FINAL_END: 90.0,

    // Spawning Rates along Extreme Continuous Curve
    SPAWN_INTERVAL_WARMUP: 0.48,
    SPAWN_INTERVAL_MIDDLE: 0.31,
    SPAWN_INTERVAL_PRESSURE: 0.22,
    SPAWN_INTERVAL_FINAL: 0.18,

    // Disguised Bomb Probabilities (No early restriction: 28% -> 45% first 45s cap 2; 58% -> 70% last 45s cap 3-4)
    SAFE_PHASE_DURATION: 0.0,
    BOMB_PROB_SAFE: 0.28,
    BOMB_PROB_START: 0.28,
    BOMB_PROB_MAX: 0.70,
    BOMB_PROB_WARMUP: 0.28,
    BOMB_PROB_MIDDLE: 0.45,
    BOMB_PROB_PRESSURE: 0.58,
    BOMB_PROB_FINAL: 0.70,

    // Mole 3-Phase Smooth Eased Animation Timings (Clamped dt <= 0.05s)
    MOLE_PEEK_TIME: 0.15,         // Snappy high-speed pop-out
    MOLE_POP_DURATION: 0.15,      // Unified initial pop-out duration
    MOLE_IDLE_WARMUP: 0.46,       // Brisk starting hold window
    MOLE_IDLE_MIDDLE: 0.29,
    MOLE_IDLE_PRESSURE: 0.20,
    MOLE_IDLE_FINAL: 0.15,
    MOLE_DUCK_DURATION: 0.14,     // Snappy initial pop-in retreat
    MOLE_HIT_RETREAT_TIME: 0.14,
    MOLE_RED_EXPLODE_TIME: 0.42,
    MOLE_RED_RETREAT_TIME: 0.20,
    MOLE_MISS_WINDUP_TIME: 0.40,  // Clickable wind-up window across Frames 1-3 (0.13 + 0.14 + 0.13; 0.36s-0.40s scaled)
    MOLE_MISS_THROW_TIME: 0.50,   // Full 4-frame throw sequence (0.40s wind-up + 0.10s Frame 4 release)
    MISS_THROW_PROBABILITY: 0.33, // ~1-in-3 chance per eligible missed character to launch a ball attack
    MIDGAME_THROW_INTERVAL_MIN: 2.2, // Frequent mid-game surprise throw window min (seconds)
    MIDGAME_THROW_INTERVAL_MAX: 3.5, // Frequent mid-game surprise throw window max (seconds)
    THROW_VOICE_RATE: 1.68,       // High-pitched mocking cartoon "Mazaaq tha!" playback rate (~+9 semitones, preservesPitch = false)
    MISS_HOLD_TIME_PENALTY: 2.0,  // -2s timer deduction when a normal green character sinks back unhit
    MISS_SPLASH_TIME_PENALTY: 1.0,// -1s timer deduction each time a thrown ball splashes the screen
    MISS_BALL_FLIGHT_TIME: 0.14,  // Clean 2D pop-up arc flight to center screen (~0.14s)
    MISS_SPLASH_BURST_MS: 130,    // Frame 7 Screen Impact Burst duration (~0.13s)
    MISS_SPLASH_SPLAT_MS: 600,    // Frame 8 Splatted Ball smooth opacity fade (~0.60s)

    // Bomb Penalties & Randomized Cool-Down Schedule (12s safe phase, max 2 cooldowns: CD1 74s-50s, CD2 28s-14s)
    BOMB_TIME_PENALTY: 0.0,           // No immediate -1s deduction on bomb hit
    COOLDOWN_CADENCE: 2,              // Open Cool-Down modal on 2nd active-phase bomb hit (Full -> Half -> Empty)
    MAX_COOLDOWNS_PER_GAME: 2,        // Strict cap: max 2 #cooldown-modal appearances per round; subsequent bombs deduct -3s directly
    CD1_UNLOCK_MIN: 50.0,             // Randomized Cooldown #1 window: 74s down to 50s remaining
    CD1_UNLOCK_MAX: 74.0,
    CD2_UNLOCK_MIN: 14.0,             // Randomized Cooldown #2 window: 28s down to 14s remaining
    CD2_UNLOCK_MAX: 28.0,
    CD_MIN_GAP_SEC: 25.0,             // Guaranteed >= 25s spacing between CD1 and CD2 unlock thresholds
    COOLDOWN_OPEN_DELAY: 0.32,        // ~300ms delay so red character + explosion render BEFORE cooldown opens
    COOLDOWN_AUTO_DURATION: 3.0,      // Auto-dismiss after exactly 3.0 seconds (3000ms)
    COOLDOWN_PENALTY_FULL: 3.0,       // Sole -3 seconds penalty deducted when cooldown completes or outside cooldown windows
    COOLDOWN_PENALTY_SKIP: 3.0,

    // Hand Attack Settings
    HAND_MODE: 'combo',
    HAND_HIT_RADIUS: 145,

    // Camera Shake Disabled (Keep background/container stationary) & Audio
    SHAKE_BASE_INTENSITY: 0,
    SHAKE_DECAY: 1.0,
    SHAKE_MAX_OFFSET: 0,
    MASTER_VOLUME: 0.85,
    SFX_VOLUME: 0.9,
    MUSIC_VOLUME: 0.40,

    // Floating playfield insult bubbles disabled per client feedback
    INSULTS: [],
    EMOJI_REACTION_BUBBLES: [],

    // Cool-Down English-Only Rotating Reflection Lines (5 self-contained reflections, 1 shown per cooldown)
    REFLECTIONS: [
        "The laughter was loud. The person it was about was quiet.",
        "Silence after a joke isn't agreement. It's an answer.",
        "If it hurt, it hurt. Someone else laughing doesn't change that.",
        "3 out of 4 people have been hurt by a joke. Nearly half said nothing.",
        "A joke that makes someone smaller isn't a joke. It's a wound with a punchline."
    ],

    // Self-contained cooldown reflections hide secondary fact text
    FACTS: [],

    FINAL_END_MESSAGE: "Nobody means to hurt anyone. Somebody always gets hurt. That's how a joke works.",
    LOSE_CLIP_KEYS: ['doraAudio', 'loseAudio1', 'loseAudio2'],
    LOSE_BOX_AUTO_OPEN_MS: 3000,
    LOSE_SLIDE_FALLBACK_MS: 4000,

    // End-of-Game Lose & Win Standalone Final Reflection Sentence (rendered with no header/title)
    LOSE_MESSAGES: [
        "Nobody means to hurt anyone. Somebody always gets hurt. That's how a joke works."
    ],

    WIN_MESSAGES: [
        "Nobody means to hurt anyone. Somebody always gets hurt. That's how a joke works."
    ]
};

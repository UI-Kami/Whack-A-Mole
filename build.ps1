$ErrorActionPreference = "Stop"

$utf8 = [System.Text.UTF8Encoding]::new($true)

$styleCss = [System.IO.File]::ReadAllText((Resolve-Path "style.css"), $utf8)
$assetsJson = [System.IO.File]::ReadAllText((Resolve-Path "assets\normalized\assets_base64.json"), $utf8)

$modules = @(
    "Config.js",
    "MissThrowSprites.js",
    "AudioManager.js",
    "CameraShake.js",
    "ObjectPool.js",
    "VFXManager.js",
    "ParallaxManager.js",
    "MoleController.js",
    "MoleSpawner.js",
    "HammerController.js",
    "InputManager.js",
    "GameManager.js"
)

$combinedModules = ""
foreach ($m in $modules) {
    $content = [System.IO.File]::ReadAllText((Resolve-Path "src\$m"), $utf8)
    $content = [System.Text.RegularExpressions.Regex]::Replace($content, "(?m)^\s*import\s+[^;]+;\s*\r?\n?", "")
    $content = [System.Text.RegularExpressions.Regex]::Replace($content, "(?m)^\s*export\s+(class|const|let|var|function|default)\s+", '$1 ')
    $combinedModules += "`n    // ========================================== `n    // Module: $m `n    // ========================================== `n" + $content + "`n"
}

$headerHtml = @'
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
    <title>Mazaaq Tha | Interactive Kiosk Experience</title>
    <meta name="description" content="Mazaaq Tha - Interactive Whack-A-Mole reflection on jokes, bullying, and spoken words.">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
    <style>
'@

$middleHtml = @'
    </style>
</head>
<body>
<div id="game-wrapper">
    <div id="game-container">
        <!-- Transparent Top HUD (Speed Limit Removed, Assets Transparent) -->
        <header class="kiosk-hud" role="toolbar" aria-label="Game Controls">
            <div class="hud-top-bar">
                <div class="hud-group-left">
                    <div class="hud-hits-pill" id="hud-hits-pill" title="Normal Hits">
                        <span id="hud-hits-val">Hits: 0</span>
                    </div>
                </div>

                <!-- Always Visible Main Timer (1:30 Countdown) -->
                <div class="hud-timer-wrap" id="hud-timer-wrap" title="Main Timeline">
                    <span class="hud-timer-label">TIMER</span>
                    <span class="hud-timer-val" id="hud-timer-val">1:30</span>
                    <span class="timer-penalty-badge" id="timer-penalty-badge">-3s</span>
                </div>

                <div class="hud-group-right">
                    <button id="btn-sound-toggle" class="hud-pixel-btn sound-toggle active" title="Toggle Sound">
                        <img id="btn-sound-img" class="hud-pixel-btn-img circle" src="" alt="Sound" />
                    </button>
                    <button id="btn-pause" class="hud-pixel-btn" title="Pause Game">
                        <img id="btn-pause-img" class="hud-pixel-btn-img" src="" alt="Pause" />
                    </button>
                </div>
            </div>

            <!-- Mystery Box Progress Bar (Box Icon Transparent Over Playfield) -->
            <div class="hud-sub-bar">
                <div class="hud-progress-gauge" title="Progress toward Mystery Box (50 Hits)">
                    <img id="mystery-icon" class="mystery-box-icon" src="" alt="Box" />
                    <div class="progress-track">
                        <div id="progress-fill" class="progress-fill"></div>
                    </div>
                    <span id="progress-text" class="progress-text">0 / 50</span>
                </div>
            </div>

            <!-- Header Row-3 Lives / Health Indicator (Right-Aligned below Progress Bar) -->
            <div class="hud-side-lives" id="hud-heart-wrap" title="Lives">
                <img id="hud-heart-img" class="hud-heart-img" src="" alt="Health Bar" />
            </div>
        </header>

        <!-- Red Hurt Flash Overlay -->
        <div id="hurt-overlay" class="hurt-overlay" aria-hidden="true"></div>

        <!-- Main Game Canvas (9:16 Portrait) -->
        <canvas id="game-canvas"></canvas>

        <!-- Gameplay Miss Screen-Splash Impact Layer (Above Canvas, Below Top HUD) -->
        <div id="screen-splash-layer" class="screen-splash-layer" aria-hidden="true"></div>

        <!-- Main Screen (Pixel-Glitch Background + Logo + PLAY Button + Tagline -> Starts Game on Click) -->
        <div id="loading-screen" class="startup-screen" role="dialog" aria-modal="true" aria-label="Mazaaq Tha Main Screen" style="display:flex; opacity:1;">
            <img id="loading-glitch-a" class="loading-glitch-layer" src="" alt="" aria-hidden="true" />
            <img id="loading-glitch-b" class="loading-glitch-layer" src="" alt="" aria-hidden="true" />
            <div class="loading-content">
                <img id="loading-logo-img" class="loading-logo-img" src="" alt="Mazaaq Tha" />
                <div class="loading-progress-zone">
                    <button id="btn-main-play" class="btn-pixel-nav btn-pixel-labeled main-play-btn" title="PLAY" aria-label="PLAY">
                        <img id="btn-main-play-img" class="btn-pixel-nav-img main-play-img" src="" alt="PLAY" />
                        <span class="btn-pixel-label main-play-label font-en">PLAY</span>
                    </button>
                    <div class="loading-tagline font-en">
                        <div class="loading-tagline-head font-en">SIDE EFFECTS MAY INCLUDE:</div>
                        <div class="loading-tagline-sub font-en">laughing along when you shouldn't.</div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Cool-Down Overlay: Larger Error Window + Single Self-Contained Reflection + 3.0s Auto-Dismiss -->
        <div id="cooldown-modal" class="modal-overlay" role="dialog" aria-modal="true">
            <div class="cooldown-error-wrap">
                <img id="cooldown-window-bg" class="cooldown-error-bg" src="" alt="System Error" />
                <div class="cooldown-error-inner">
                    <div class="cooldown-top-zone">
                        <div class="cooldown-tag">&#9888;&#65039; COOL-DOWN</div>
                        <p id="cooldown-reflection" class="cooldown-reflection-text"></p>
                    </div>
                    <div class="cooldown-bottom-zone">
                        <p id="cooldown-fact" class="cooldown-fact-text" style="display:none;"></p>
                        <div class="cooldown-actions-row">
                            <span class="cooldown-penalty-notice">-3s Penalty</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Retro XP 3-Stage Crash Sequence Overlay (Stage 1: Loading... -> Stage 2: EROR! Cascade) -->
        <div id="lose-crash-overlay" class="modal-overlay" aria-hidden="true">
            <div id="lose-loading-box" class="lose-loading-box">
                <img id="lose-loading-img" class="lose-loading-img" src="" alt="Loading..." />
                <div id="lose-loading-track" class="lose-loading-track" aria-hidden="true"></div>
            </div>
            <div id="lose-cascade-layer" class="lose-cascade-layer"></div>
        </div>

        <!-- Lose Two-Step Mystery Box Finale (#lose-modal: Closed Box Tap -> Opened YOU LOSE + Clip -> Standalone Quote + Restart) -->
        <div id="lose-modal" class="modal-overlay" role="dialog" aria-modal="true">
            <div class="sequence-transparent-wrap">
                <div id="lose-step1-wrap" class="lose-step1-wrap lose-slide-card">
                    <button id="lose-mystery-box" type="button" class="lose-mystery-btn" aria-label="Open Mystery Box" title="Tap to Open">
                        <img id="lose-hero-img" class="lose-hero-transparent" src="" alt="Mystery Box" />
                        <span id="lose-tap-prompt" class="lose-tap-prompt font-en">TAP TO OPEN</span>
                    </button>
                    <div id="lose-slide-1" class="win-glass-box lose-slide1-card lose-slide-card" style="display:none;">
                        <h2 id="lose-slide1-title" class="sequence-title red">YOU LOSE</h2>
                    </div>
                </div>
                <div id="lose-slide-stage" class="lose-slide-stage">
                    <div id="lose-slide-2" class="lose-error-frame lose-slide-card" style="display:none;">
                        <img id="lose-window-img" class="cooldown-error-bg" src="" alt="Error Window" />
                        <div class="lose-error-inner">
                            <h2 id="lose-title" class="sequence-title red" style="display:none;"></h2>
                            <div class="sequence-line-box">
                                <p id="lose-text" class="sequence-text-single dark"></p>
                            </div>
                        </div>
                    </div>
                </div>
                <button id="btn-lose-restart" class="btn-pixel-nav btn-pixel-labeled" style="display:none;" title="REPLAY" aria-label="REPLAY">
                    <img id="btn-lose-restart-img" class="btn-pixel-nav-img" src="" alt="REPLAY" />
                    <span class="btn-pixel-label font-en">REPLAY</span>
                </button>
            </div>
        </div>

        <!-- Win Sequence Overlay (Mystery Box + Standalone Sentence + High Score on New Record Only + Restart) -->
        <div id="win-modal" class="modal-overlay" role="dialog" aria-modal="true">
            <div class="sequence-transparent-wrap">
                <img id="win-hero-img" class="win-hero-transparent" src="" alt="Mystery Box" />
                <div class="win-glass-box">
                    <h2 id="win-title" class="sequence-title" style="display:none;"></h2>
                    <div class="sequence-line-box">
                        <p id="win-text" class="sequence-text-single"></p>
                    </div>
                </div>
                <div id="win-pb-box" class="pb-window-wrap" style="display:none;">
                    <img id="win-window-img" class="pb-window-img" src="" alt="High Score" />
                    <div class="pb-window-stats">
                        <div>
                            <div id="pb-time-val" class="pb-stat-val">0:00</div>
                            <div class="pb-stat-lbl">Your Time</div>
                        </div>
                        <div>
                            <div id="pb-bombs-val" class="pb-stat-val">0</div>
                            <div class="pb-stat-lbl">Red Hits</div>
                        </div>
                    </div>
                </div>
                <button id="btn-win-restart" class="btn-pixel-nav btn-pixel-labeled" style="display:inline-block;" title="REPLAY" aria-label="REPLAY">
                    <img id="btn-win-restart-img" class="btn-pixel-nav-img" src="" alt="REPLAY" />
                    <span class="btn-pixel-label font-en">REPLAY</span>
                </button>
            </div>
        </div>

        <!-- Pause Modal -->
        <div id="pause-modal" class="modal-overlay" role="dialog" aria-modal="true">
            <div class="pause-card">
                <h2 class="pause-title">GAME PAUSED</h2>
                <button id="btn-resume" class="btn-pixel-nav btn-pixel-labeled" title="CONTINUE" aria-label="CONTINUE">
                    <img id="btn-resume-img" class="btn-pixel-nav-img" src="" alt="CONTINUE" />
                    <span class="btn-pixel-label font-en">CONTINUE</span>
                </button>
            </div>
        </div>
    </div>
</div>

<script>
(function() {
    'use strict';

    // --- Embedded Base64 Assets ---
    const ASSETS_DATA = 
'@

$uiWiring = @'
    // --- Instantiate Game Engine ---
    const game = new GameManager('game-canvas');
    window.game = game;

    // --- DOM Elements ---
    const hudHitsVal = document.getElementById('hud-hits-val');
    const hudHeartWrap = document.getElementById('hud-heart-wrap');
    const hudTimerWrap = document.getElementById('hud-timer-wrap');
    const hudTimerVal = document.getElementById('hud-timer-val');
    const timerPenaltyBadge = document.getElementById('timer-penalty-badge');
    const btnSoundToggle = document.getElementById('btn-sound-toggle');
    const btnPause = document.getElementById('btn-pause');
    const progressFill = document.getElementById('progress-fill');
    const progressText = document.getElementById('progress-text');
    const mysteryIcon = document.getElementById('mystery-icon');
    const hurtOverlay = document.getElementById('hurt-overlay');

    const loadingScreen = document.getElementById('loading-screen');
    const loadingGlitchA = document.getElementById('loading-glitch-a');
    const loadingGlitchB = document.getElementById('loading-glitch-b');
    const loadingLogoImg = document.getElementById('loading-logo-img');
    const btnMainPlay = document.getElementById('btn-main-play');
    const btnMainPlayImg = document.getElementById('btn-main-play-img');
    const screenSplashLayer = document.getElementById('screen-splash-layer');

    const cooldownModal = document.getElementById('cooldown-modal');
    const cooldownWindowBg = document.getElementById('cooldown-window-bg');
    const cooldownRefEl = document.getElementById('cooldown-reflection');
    const cooldownFactEl = document.getElementById('cooldown-fact');

    const pauseModal = document.getElementById('pause-modal');
    const btnResume = document.getElementById('btn-resume');

    const loseCrashOverlay = document.getElementById('lose-crash-overlay');
    const loseLoadingBox = document.getElementById('lose-loading-box');
    const loseLoadingImg = document.getElementById('lose-loading-img');
    const loseLoadingTrack = document.getElementById('lose-loading-track');
    const loseCascadeLayer = document.getElementById('lose-cascade-layer');

    const loseModal = document.getElementById('lose-modal');
    const loseStep1Wrap = document.getElementById('lose-step1-wrap');
    const loseMysteryBox = document.getElementById('lose-mystery-box');
    const loseTapPrompt = document.getElementById('lose-tap-prompt');
    const loseHeroImg = document.getElementById('lose-hero-img');
    const loseSlide1 = document.getElementById('lose-slide-1');
    const loseSlide2 = document.getElementById('lose-slide-2');
    const loseWindowImg = document.getElementById('lose-window-img');
    const loseTitle = document.getElementById('lose-title');
    const loseTextEl = document.getElementById('lose-text');
    const btnLoseRestart = document.getElementById('btn-lose-restart');

    const winModal = document.getElementById('win-modal');
    const winHeroImg = document.getElementById('win-hero-img');
    const winTitle = document.getElementById('win-title');
    const winTextEl = document.getElementById('win-text');
    const winPbBox = document.getElementById('win-pb-box');
    const pbTimeVal = document.getElementById('pb-time-val');
    const pbBombsVal = document.getElementById('pb-bombs-val');
    const btnWinRestart = document.getElementById('btn-win-restart');

    const hudHeartImg = document.getElementById('hud-heart-img');
    const btnPauseImg = document.getElementById('btn-pause-img');
    const btnSoundImg = document.getElementById('btn-sound-img');
    const btnStartImg = document.getElementById('btn-start-img');
    const btnLoseRestartImg = document.getElementById('btn-lose-restart-img');
    const winWindowImg = document.getElementById('win-window-img');
    const btnWinRestartImg = document.getElementById('btn-win-restart-img');
    const btnResumeImg = document.getElementById('btn-resume-img');

    // Populate authentic UI button & window assets from ASSETS_DATA
    if (typeof ASSETS_DATA !== 'undefined') {
        if (loadingGlitchA && ASSETS_DATA.splashGlitchA) loadingGlitchA.src = ASSETS_DATA.splashGlitchA;
        if (loadingGlitchB && ASSETS_DATA.splashGlitchB) loadingGlitchB.src = ASSETS_DATA.splashGlitchB;
        if (loadingLogoImg && (ASSETS_DATA.splashLogo || ASSETS_DATA.splash01)) loadingLogoImg.src = ASSETS_DATA.splashLogo || ASSETS_DATA.splash01;
        if (hudHeartImg) hudHeartImg.src = ASSETS_DATA.healthBarFull || ASSETS_DATA.heartClean;
        if (btnPauseImg) btnPauseImg.src = ASSETS_DATA.btnGreenPause;
        if (btnSoundImg) btnSoundImg.src = ASSETS_DATA.btnCirclePlay;
        if (cooldownWindowBg) cooldownWindowBg.src = ASSETS_DATA.windowErrorCooldownNoControls || ASSETS_DATA.windowErrorCooldown || ASSETS_DATA.windowErrorPink;
        if (loseWindowImg) loseWindowImg.src = ASSETS_DATA.windowErrorCooldown || ASSETS_DATA.windowErrorPink;
        if (loseHeroImg) loseHeroImg.src = ASSETS_DATA.mysteryClosed || ASSETS_DATA.mysteryOpen;
        if (loseLoadingImg && ASSETS_DATA.barLoading) loseLoadingImg.src = ASSETS_DATA.barLoading;
        if (mysteryIcon && ASSETS_DATA.mysteryClosed) mysteryIcon.src = ASSETS_DATA.mysteryClosed;
        const blankPillSrc = ASSETS_DATA.btnGreenBlank || ASSETS_DATA.btnGreenStart;
        if (btnMainPlayImg) btnMainPlayImg.src = blankPillSrc;
        if (btnLoseRestartImg) btnLoseRestartImg.src = blankPillSrc;
        if (winWindowImg) winWindowImg.src = ASSETS_DATA.windowHighScore;
        if (btnWinRestartImg) btnWinRestartImg.src = blankPillSrc;
        if (btnResumeImg) btnResumeImg.src = blankPillSrc;
    }
    if (game && game.audioManager) {
        if (!game.audioManager.initialized) game.audioManager.init();
        if (game.audioManager.preloadThrowVoice) game.audioManager.preloadThrowVoice();
    }

    // Helper: format MM:SS
    function formatTime(seconds) {
        const s = Math.max(0, Math.ceil(seconds));
        const mins = Math.floor(s / 60);
        const secs = s % 60;
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }

    // Clean English-only text helper using --font-en
    function setEnglishText(elem, entry) {
        if (!elem) return;
        const text = (typeof entry === 'string') ? entry : (entry && entry.text ? entry.text : '');
        elem.textContent = text;
        elem.classList.add('font-en');
        elem.setAttribute('dir', 'ltr');
    }

    // Modal Open / Close Helpers: separate display:flex -> reflow -> rAF(.show) so opacity/blur fade smoothly
    const modalCloseTimers = new WeakMap();
    const modalOpenRafs = new WeakMap();

    function openModal(modal, beforeShow) {
        if (!modal) return;
        const prevTimer = modalCloseTimers.get(modal);
        if (prevTimer) {
            clearTimeout(prevTimer);
            modalCloseTimers.delete(modal);
        }
        const prevRaf = modalOpenRafs.get(modal);
        if (prevRaf) {
            cancelAnimationFrame(prevRaf);
            modalOpenRafs.delete(modal);
        }

        modal.classList.remove('show');
        modal.style.display = 'flex';
        modal.classList.add('is-open');
        if (typeof beforeShow === 'function') {
            beforeShow();
        }

        // Force layout reflow before adding .show on next frame so transitions never snap
        void modal.offsetWidth;

        const rafId = requestAnimationFrame(() => {
            modalOpenRafs.delete(modal);
            modal.classList.add('show');
        });
        modalOpenRafs.set(modal, rafId);
    }

    function closeModal(modal, immediate = false) {
        if (!modal) return;
        const prevRaf = modalOpenRafs.get(modal);
        if (prevRaf) {
            cancelAnimationFrame(prevRaf);
            modalOpenRafs.delete(modal);
        }
        const prevTimer = modalCloseTimers.get(modal);
        if (prevTimer) {
            clearTimeout(prevTimer);
            modalCloseTimers.delete(modal);
        }

        modal.classList.remove('show');
        if (immediate) {
            modal.classList.remove('is-open');
            modal.style.display = 'none';
            return;
        }
        const timerId = setTimeout(() => {
            modalCloseTimers.delete(modal);
            if (!modal.classList.contains('show')) {
                modal.classList.remove('is-open');
                modal.style.display = 'none';
            }
        }, 420);
        modalCloseTimers.set(modal, timerId);
    }

    // Main Pixel-Glitch Screen (#loading-screen) -> Continuous Background Blinking/Glitching until PLAY is Clicked
    const STARTUP_GLITCH_STEP_MS = 145; // 130ms-160ms alternating pixel-grid flips
    let startupActive = false;
    let startupGlitchTimer = null;
    const startupTimers = [];
    let docAudioUnlockAttached = false;
    let mainVoicePlayed = false;
    let mainPlayHandled = false;

    window.playMazaaqThaVoice = (rate, onAutoplayBlocked = null, onPlaybackStarted = null) => (
        (game && game.audioManager && (game.audioManager.playMazaaqThaVoice || game.audioManager.playMazaaqThrowVoice))
            ? (game.audioManager.playMazaaqThaVoice || game.audioManager.playMazaaqThrowVoice).call(game.audioManager, rate, onAutoplayBlocked, onPlaybackStarted)
            : null
    );

    function resumeStartupAudioContext() {
        if (game && game.audioManager) {
            if (!game.audioManager.initialized) game.audioManager.init();
            if (game.audioManager.preloadThrowVoice) game.audioManager.preloadThrowVoice();
            const res = game.audioManager.resume();
            return (res && typeof res.then === 'function') ? res : Promise.resolve();
        }
        return Promise.resolve();
    }

    function markMainVoiceStarted() {
        mainVoicePlayed = true;
        if (window.__startupState) {
            window.__startupState.mainVoicePlayed = true;
        }
    }

    function playMainMazaaqThaVoice() {
        if (mainVoicePlayed) return;
        const rate = (CONFIG && CONFIG.THROW_VOICE_RATE) || 1.68;
        const resumeP = resumeStartupAudioContext();
        if (game && game.audioManager && game.audioManager.ctx && game.audioManager.ctx.state === 'running') {
            window.playMazaaqThaVoice(rate, null, markMainVoiceStarted);
            markMainVoiceStarted();
            return;
        }
        let fired = false;
        const fireNow = () => {
            if (fired || mainVoicePlayed) return;
            fired = true;
            window.playMazaaqThaVoice(rate, null, markMainVoiceStarted);
            markMainVoiceStarted();
        };
        const safetyTimer = setTimeout(fireNow, 45);
        resumeP.then(() => {
            clearTimeout(safetyTimer);
            fireNow();
        }).catch(() => {
            clearTimeout(safetyTimer);
            fireNow();
        });
    }

    function attachGlobalAudioUnlockListener() {
        if (docAudioUnlockAttached) return;
        docAudioUnlockAttached = true;
        const unlockEvents = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'];
        const onFirstGesture = () => {
            unlockEvents.forEach(t => window.removeEventListener(t, onFirstGesture, true));
            docAudioUnlockAttached = false;
            const resumeP = resumeStartupAudioContext();
            if (resumeP && typeof resumeP.catch === 'function') resumeP.catch(() => {});
        };
        unlockEvents.forEach((ev) => {
            const opts = (ev === 'keydown' || ev === 'click')
                ? { once: true, capture: true }
                : { once: true, capture: true, passive: true };
            window.addEventListener(ev, onFirstGesture, opts);
        });
    }

    window.__startupState = {
        screenVisible: true,
        glitchRunning: false,
        playClicked: false,
        mainVoicePlayed: false,
        gameStarted: false,
        bgmWasOffOnMain: true
    };

    function clearStartupTimers() {
        if (startupGlitchTimer) {
            clearInterval(startupGlitchTimer);
            startupGlitchTimer = null;
        }
        while (startupTimers.length > 0) {
            clearTimeout(startupTimers.pop());
        }
        window.__startupState.glitchRunning = false;
    }

    function finishStartupSequence(suppressAutoStart = false) {
        startupActive = false;
        clearStartupTimers();

        if (loadingScreen) {
            loadingScreen.classList.remove('fade-out');
            loadingScreen.style.display = 'none';
            loadingScreen.style.opacity = '';
        }
        window.__startupState.screenVisible = false;
        if (!suppressAutoStart && game && typeof game.startGame === 'function') {
            window.__startupState.gameStarted = true;
            game.startGame();
        }
    }

    function startMainScreenSequence() {
        startupActive = true;
        mainVoicePlayed = false;
        mainPlayHandled = false;
        clearStartupTimers();

        if (loadingScreen) {
            loadingScreen.classList.remove('fade-out');
            loadingScreen.style.display = 'flex';
            loadingScreen.style.opacity = '1';
        }
        window.__startupState.screenVisible = true;
        window.__startupState.playClicked = false;
        window.__startupState.mainVoicePlayed = false;
        window.__startupState.gameStarted = false;

        if (game && game.audioManager) {
            game.audioManager.bgmAllowed = false;
            if (game.audioManager.stopBackgroundMusic) game.audioManager.stopBackgroundMusic();
            window.__startupState.bgmWasOffOnMain = !game.audioManager.bgmPlaying;
        }

        if (loadingGlitchA && loadingGlitchB) {
            let glitchTick = 0;
            const applyGlitchStep = (tick) => {
                const mode = tick % 4;
                if (mode === 0) {
                    loadingGlitchA.style.opacity = '1';
                    loadingGlitchA.style.transform = 'scale(1, 1)';
                    loadingGlitchB.style.opacity = '0';
                } else if (mode === 1) {
                    loadingGlitchA.style.opacity = '0';
                    loadingGlitchB.style.opacity = '1';
                    loadingGlitchB.style.transform = 'scale(-1, 1)';
                } else if (mode === 2) {
                    loadingGlitchA.style.opacity = '1';
                    loadingGlitchA.style.transform = 'scale(1, -1)';
                    loadingGlitchB.style.opacity = '0';
                } else {
                    loadingGlitchA.style.opacity = '0';
                    loadingGlitchB.style.opacity = '1';
                    loadingGlitchB.style.transform = 'scale(-1, -1)';
                }
            };
            applyGlitchStep(0);
            startupGlitchTimer = setInterval(() => {
                if (!startupActive) return;
                glitchTick++;
                applyGlitchStep(glitchTick);
            }, STARTUP_GLITCH_STEP_MS);
            window.__startupState.glitchRunning = true;
        }
    }

    function triggerButtonFeedback(btn) {
        if (!btn) return;
        const now = performance.now();
        if (btn._lastBtnPopTs && (now - btn._lastBtnPopTs) < 80) return;
        btn._lastBtnPopTs = now;

        if (game && game.audioManager && game.audioManager.playUIClick) {
            game.audioManager.playUIClick();
        }
        if (btn._popTimers) {
            btn._popTimers.forEach(t => clearTimeout(t));
        }
        btn.classList.remove('btn-click-pop');
        btn.classList.add('btn-pressed');
        const t1 = setTimeout(() => {
            btn.classList.remove('btn-pressed');
            btn.classList.add('btn-click-pop');
        }, 45);
        const t2 = setTimeout(() => {
            btn.classList.remove('btn-click-pop');
        }, 165);
        btn._popTimers = [t1, t2];
    }

    document.addEventListener('pointerdown', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('button') : null;
        if (!btn || btn.disabled) return;
        btn.classList.remove('btn-click-pop');
        btn.classList.add('btn-pressed');
    }, true);
    ['pointerup', 'pointercancel'].forEach((evName) => {
        document.addEventListener(evName, () => {
            document.querySelectorAll('button.btn-pressed').forEach(b => b.classList.remove('btn-pressed'));
        }, true);
    });
    document.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('button') : null;
        if (!btn) return;
        triggerButtonFeedback(btn);
    });

    function triggerMainPlayAction() {
        if (mainPlayHandled) return;
        mainPlayHandled = true;
        window.__startupState.playClicked = true;
        triggerButtonFeedback(btnMainPlay);

        // Stop continuous background glitching, unlock AudioContext, and play exact "Mazaaq tha!" clip (tts-aai-rogelio-24000.wav)
        startupActive = false;
        clearStartupTimers();
        playMainMazaaqThaVoice();

        // Smoothly fade out #loading-screen, then start gameplay without cutting off the voiceover
        if (loadingScreen) {
            loadingScreen.classList.add('fade-out');
        }
        startupTimers.push(setTimeout(() => {
            finishStartupSequence(false);
        }, 340));
    }

    if (btnMainPlay) {
        btnMainPlay.addEventListener('pointerdown', () => resumeStartupAudioContext(), { passive: true });
        btnMainPlay.addEventListener('touchstart', () => resumeStartupAudioContext(), { passive: true });
        btnMainPlay.addEventListener('touchend', () => triggerMainPlayAction(), { passive: true });
        btnMainPlay.addEventListener('click', () => triggerMainPlayAction());
    }

    function bootMainScreenAndAudio() {
        if (window.__startupBooted) return;
        window.__startupBooted = true;
        attachGlobalAudioUnlockListener();
        resumeStartupAudioContext();
        startMainScreenSequence();
    }
    bootMainScreenAndAudio();
    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => {
            resumeStartupAudioContext();
            bootMainScreenAndAudio();
        }, { once: true });
    }

    // Gameplay Miss Screen-Splash Impact Pool (Frames 7 -> 8 over #game-canvas, supporting concurrent overlaps)
    const activeSplashTimers = new Set();

    function clearScreenSplashes() {
        activeSplashTimers.forEach(t => clearTimeout(t));
        activeSplashTimers.clear();
        if (screenSplashLayer) screenSplashLayer.innerHTML = '';
    }

    function spawnScreenSplash(detail = {}) {
        if (!screenSplashLayer || typeof ASSETS_DATA === 'undefined') return;
        const f7 = ASSETS_DATA.splashBurst || ASSETS_DATA.splashFrame7;
        const f8 = ASSETS_DATA.splashSplat || ASSETS_DATA.splashFrame8;
        if (!f7 || !f8) return;

        // Place splash at viewport center impact coordinates (with subtle scatter only on rapid multi-misses)
        const activeCount = screenSplashLayer.children.length;
        const baseX = (typeof detail.x === 'number') ? (detail.x / (CONFIG.VIEWPORT_WIDTH || 1080)) * 100 : 50;
        const baseY = (typeof detail.y === 'number') ? (detail.y / (CONFIG.VIEWPORT_HEIGHT || 1920)) * 100 : 48;
        const jitterX = (activeCount === 0) ? 0 : (Math.random() * 18 - 9);
        const jitterY = (activeCount === 0) ? 0 : (Math.random() * 14 - 7);
        const posX = Math.max(32, Math.min(68, baseX + jitterX));
        const posY = Math.max(36, Math.min(62, baseY + jitterY));

        const wrap = document.createElement('div');
        wrap.className = 'screen-splash-instance';
        wrap.style.left = `${posX.toFixed(1)}%`;
        wrap.style.top = `${posY.toFixed(1)}%`;

        const img = document.createElement('img');
        img.className = 'screen-splash-img burst';
        img.src = f7;
        img.alt = '';
        wrap.appendChild(img);
        screenSplashLayer.appendChild(wrap);

        const burstMs = (CONFIG && CONFIG.MISS_SPLASH_BURST_MS) || 130;
        const splatMs = (CONFIG && CONFIG.MISS_SPLASH_SPLAT_MS) || 600;

        const tSwap = setTimeout(() => {
            activeSplashTimers.delete(tSwap);
            if (!wrap.isConnected) return;
            img.src = f8;
            img.className = 'screen-splash-img splat';
        }, burstMs);
        activeSplashTimers.add(tSwap);

        const tRemove = setTimeout(() => {
            activeSplashTimers.delete(tRemove);
            if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        }, burstMs + splatMs + 40);
        activeSplashTimers.add(tRemove);
    }

    window.addEventListener('misssplash', (e) => {
        spawnScreenSplash(e && e.detail ? e.detail : {});
    });
    window.addEventListener('gamestart', () => {
        finishStartupSequence(true);
        clearScreenSplashes();
    });

    // Timer updates (Speed UI removed per spec)
    window.addEventListener('timertick', (e) => {
        const { timeRemaining } = e.detail;
        if (hudTimerVal) hudTimerVal.textContent = formatTime(timeRemaining);
    });

    window.addEventListener('normalhit', (e) => {
        const { normalHits, targetHits, progress } = e.detail;
        if (hudHitsVal) hudHitsVal.textContent = `Hits: ${normalHits}`;
        if (progressFill) progressFill.style.width = `${Math.round(progress * 100)}%`;
        if (progressText) progressText.textContent = `${normalHits} / ${targetHits}`;
    });

    window.addEventListener('bombhit', (e) => {
        const { heartCrackLevel, suppressFlash } = e.detail;
        if (hudHeartWrap) {
            hudHeartWrap.className = (heartCrackLevel > 0)
                ? `hud-side-lives crack-${heartCrackLevel}`
                : 'hud-side-lives';
        }
        if (hudHeartImg && typeof ASSETS_DATA !== 'undefined') {
            if (heartCrackLevel === 1) hudHeartImg.src = ASSETS_DATA.healthBarHalf || ASSETS_DATA.heartCrack1;
            else if (heartCrackLevel >= 2) hudHeartImg.src = ASSETS_DATA.healthBarEmpty || ASSETS_DATA.heartCrack2;
            else hudHeartImg.src = ASSETS_DATA.healthBarFull || ASSETS_DATA.heartClean;
        }
        if (hurtOverlay && !suppressFlash) {
            hurtOverlay.classList.remove('flash');
            void hurtOverlay.offsetWidth;
            hurtOverlay.classList.add('flash');
            setTimeout(() => hurtOverlay.classList.remove('flash'), 220);
        }
    });

    let timerPenaltyClearId = null;
    let timerFlashClearId = null;
    window.addEventListener('timerpenalty', (e) => {
        const { text } = e.detail;
        if (timerPenaltyBadge) {
            if (timerPenaltyClearId) clearTimeout(timerPenaltyClearId);
            timerPenaltyBadge.textContent = text;
            timerPenaltyBadge.classList.remove('pulse');
            void timerPenaltyBadge.offsetWidth;
            timerPenaltyBadge.classList.add('pulse');
            timerPenaltyClearId = setTimeout(() => {
                timerPenaltyBadge.classList.remove('pulse');
                timerPenaltyClearId = null;
            }, 900);
        }
        if (hudTimerWrap) {
            if (timerFlashClearId) clearTimeout(timerFlashClearId);
            hudTimerWrap.classList.remove('timer-flash');
            void hudTimerWrap.offsetWidth;
            hudTimerWrap.classList.add('timer-flash');
            timerFlashClearId = setTimeout(() => {
                hudTimerWrap.classList.remove('timer-flash');
                timerFlashClearId = null;
            }, 340);
        }
    });

    // Auto-fit Cool-Down English text comfortably inside enlarged Error window bounds
    function autoFitCooldownText() {
        const inner = cooldownModal ? cooldownModal.querySelector('.cooldown-error-inner') : null;
        if (!inner || !cooldownRefEl) return;

        cooldownRefEl.style.fontSize = '';
        if (cooldownFactEl) cooldownFactEl.style.fontSize = '';
        if (inner.clientHeight <= 0) return;

        const hasVisibleFact = !!(cooldownFactEl && getComputedStyle(cooldownFactEl).display !== 'none' && cooldownFactEl.textContent.trim());
        const penaltyEl = cooldownModal.querySelector('.cooldown-penalty-notice');
        const bottomEl = hasVisibleFact ? cooldownFactEl : penaltyEl;

        let refSize = parseFloat(window.getComputedStyle(cooldownRefEl).fontSize);
        let factSize = hasVisibleFact ? parseFloat(window.getComputedStyle(cooldownFactEl).fontSize) : 12;

        while (refSize > 12 || (hasVisibleFact && factSize > 12)) {
            const refRect = cooldownRefEl.getBoundingClientRect();
            const bottomRect = bottomEl ? bottomEl.getBoundingClientRect() : null;
            const verticalGap = bottomRect ? (bottomRect.top - refRect.bottom) : 999;
            if (inner.scrollHeight <= inner.clientHeight && verticalGap >= 10) {
                break;
            }
            if (refSize > 12) {
                refSize = Math.max(12, refSize - 1);
                cooldownRefEl.style.fontSize = `${refSize}px`;
            }
            if (hasVisibleFact && factSize > 12) {
                factSize = Math.max(12, factSize - 1);
                cooldownFactEl.style.fontSize = `${factSize}px`;
            }
        }
    }

    // Cool-Down Pop-Up (1 Self-Contained Rotating English Reflection per cooldown; 3.0s auto-dismiss)
    window.addEventListener('cooldownshow', (e) => {
        const { reflection, fact } = e.detail;
        openModal(cooldownModal, () => {
            if (cooldownRefEl) cooldownRefEl.style.fontSize = '';
            if (cooldownFactEl) cooldownFactEl.style.fontSize = '';
            setEnglishText(cooldownRefEl, reflection);
            if (cooldownFactEl) {
                if (fact && String(fact).trim()) {
                    cooldownFactEl.style.display = 'block';
                    setEnglishText(cooldownFactEl, fact);
                } else {
                    cooldownFactEl.textContent = '';
                    cooldownFactEl.style.display = 'none';
                }
            }
            autoFitCooldownText();
        });
    });

    window.addEventListener('cooldownhide', () => {
        closeModal(cooldownModal, false);
    });

    // Pause Controls
    btnPause.addEventListener('click', () => {
        game.togglePause();
    });

    btnResume.addEventListener('click', () => {
        game.togglePause();
    });

    window.addEventListener('pausechange', (e) => {
        const { isPaused } = e.detail;
        if (pauseModal) {
            if (isPaused) openModal(pauseModal);
            else closeModal(pauseModal, true);
        }
    });

    // Sound Toggle
    if (btnSoundToggle) {
        btnSoundToggle.addEventListener('click', () => {
            const active = game.toggleAudio();
            btnSoundToggle.classList.toggle('active', active);
            if (btnSoundImg && typeof ASSETS_DATA !== 'undefined') {
                btnSoundImg.src = active ? ASSETS_DATA.btnCirclePlay : ASSETS_DATA.btnCircleClose;
            }
        });
    }

    // 3-Stage Retro Lose Crash Sequence Controller (Loading... -> EROR! Cascade -> 2-Slide #lose-modal)
    const LOSE_LOADING_SEGMENTS = 16;
    let loseCrashTimers = [];
    let loseSequenceToken = 0;

    function initLoadingTrackSegments() {
        if (!loseLoadingTrack || loseLoadingTrack.children.length > 0) return;
        for (let i = 0; i < LOSE_LOADING_SEGMENTS; i++) {
            const seg = document.createElement('div');
            seg.className = 'loading-seg';
            loseLoadingTrack.appendChild(seg);
        }
    }
    initLoadingTrackSegments();

    function setLoadingProgressSegments(filledCount) {
        if (!loseLoadingTrack) return;
        const segs = loseLoadingTrack.children;
        for (let i = 0; i < segs.length; i++) {
            segs[i].classList.toggle('filled', i < filledCount);
        }
    }

    let activeLoseBoxOpener = null;
    if (loseMysteryBox) {
        loseMysteryBox.addEventListener('click', () => {
            if (activeLoseBoxOpener) activeLoseBoxOpener();
        });
    }

    function resetLoseSlidesState() {
        if (loseStep1Wrap) {
            loseStep1Wrap.classList.remove('slide-out', 'slide-enter');
            loseStep1Wrap.style.display = 'flex';
        }
        if (loseMysteryBox) {
            loseMysteryBox.classList.remove('opened');
            loseMysteryBox.disabled = false;
        }
        if (loseHeroImg && typeof ASSETS_DATA !== 'undefined') {
            loseHeroImg.src = ASSETS_DATA.mysteryClosed || ASSETS_DATA.mysteryOpen;
        }
        if (loseTapPrompt) {
            loseTapPrompt.style.display = 'inline-block';
        }
        if (loseSlide1) {
            loseSlide1.classList.remove('slide-out', 'slide-enter');
            loseSlide1.style.display = 'none';
        }
        if (loseSlide2) {
            loseSlide2.classList.remove('slide-out', 'slide-enter');
            loseSlide2.style.display = 'none';
        }
        if (btnLoseRestart) {
            btnLoseRestart.classList.remove('slide-enter');
            btnLoseRestart.style.display = 'none';
        }
    }

    function clearLoseCrashSequence(preserveActiveAudio = false) {
        loseSequenceToken++;
        activeLoseBoxOpener = null;
        for (let i = 0; i < loseCrashTimers.length; i++) {
            clearTimeout(loseCrashTimers[i]);
        }
        loseCrashTimers = [];
        if (!preserveActiveAudio && game && game.audioManager && game.audioManager.stopClip) {
            game.audioManager.stopClip();
        }
        if (loseLoadingBox) loseLoadingBox.style.display = 'none';
        setLoadingProgressSegments(0);
        if (loseCascadeLayer) loseCascadeLayer.innerHTML = '';
        resetLoseSlidesState();
        closeModal(loseCrashOverlay, true);
    }

    function buildErorCascadePoints(count) {
        const pts = [];
        let x = 6;
        let y = 7;
        let vx = 4.9;
        let vy = 5.4;
        for (let i = 0; i < count; i++) {
            pts.push({ x, y });
            x += vx;
            y += vy;
            if (x > 58) { x = 58; vx = -(4.4 + ((i * 7) % 15) * 0.12); }
            else if (x < 2) { x = 2; vx = 4.5 + ((i * 5) % 14) * 0.12; }
            if (y > 76) { y = 76; vy = -(5.1 + ((i * 11) % 13) * 0.15); }
            else if (y < 4) { y = 4; vy = 5.0 + ((i * 9) % 13) * 0.15; }
            // Periodic small diagonal jitter jump mid-drag so stamps blanket the full 9:16 canvas
            if (i === 11 || i === 22) {
                vx = -vx;
                y = Math.max(4, Math.min(76, (y + 16) % 72));
            }
        }
        return pts;
    }

    // Lose End Sequence: Immediate #lose-modal with Closed Mystery Box ("TAP TO OPEN") -> Open ("YOU LOSE" + random voice clip) -> Slide 2 (Standalone Quote + Restart)
    window.addEventListener('gamelose', (e) => {
        const detail = (e && e.detail) ? e.detail : {};
        const msg = detail.message || CONFIG.FINAL_END_MESSAGE || "Nobody means to hurt anyone. Somebody always gets hurt. That's how a joke works.";
        const loseClipKey = detail.loseClipKey || 'loseAudio1';

        clearScreenSplashes();
        clearLoseCrashSequence();
        closeModal(cooldownModal, true);
        closeModal(pauseModal, true);

        const myToken = loseSequenceToken;
        let boxOpened = false;
        let slide2ScheduledOrStarted = false;

        const transitionToLoseSlide2 = (delayMs = 0) => {
            if (slide2ScheduledOrStarted || myToken !== loseSequenceToken) return;
            slide2ScheduledOrStarted = true;
            const runDissolve = () => {
                if (myToken !== loseSequenceToken) return;
                if (loseStep1Wrap) loseStep1Wrap.classList.add('slide-out');
                loseCrashTimers.push(setTimeout(() => {
                    if (myToken !== loseSequenceToken) return;
                    if (loseStep1Wrap) {
                        loseStep1Wrap.style.display = 'none';
                        loseStep1Wrap.classList.remove('slide-out');
                    }
                    if (loseSlide1) {
                        loseSlide1.style.display = 'none';
                        loseSlide1.classList.remove('slide-enter');
                    }
                    if (loseTitle) {
                        loseTitle.textContent = '';
                        loseTitle.style.display = 'none';
                    }
                    setEnglishText(loseTextEl, msg);
                    if (loseSlide2) {
                        loseSlide2.style.display = 'block';
                        loseSlide2.classList.remove('slide-enter');
                        void loseSlide2.offsetWidth;
                        loseSlide2.classList.add('slide-enter');
                    }
                    if (btnLoseRestart) {
                        btnLoseRestart.style.display = 'inline-block';
                        btnLoseRestart.classList.remove('slide-enter');
                        void btnLoseRestart.offsetWidth;
                        btnLoseRestart.classList.add('slide-enter');
                    }
                }, 280));
            };
            if (delayMs > 0) {
                loseCrashTimers.push(setTimeout(runDissolve, delayMs));
            } else {
                runDissolve();
            }
        };

        const openLoseMysteryBox = () => {
            if (boxOpened || myToken !== loseSequenceToken) return;
            boxOpened = true;
            activeLoseBoxOpener = null;

            if (loseHeroImg && typeof ASSETS_DATA !== 'undefined') {
                loseHeroImg.src = ASSETS_DATA.mysteryOpen || ASSETS_DATA.mysteryClosed;
            }
            if (loseMysteryBox) {
                loseMysteryBox.classList.add('opened');
                loseMysteryBox.disabled = true;
            }
            if (loseTapPrompt) {
                loseTapPrompt.style.display = 'none';
            }
            if (loseSlide1) {
                loseSlide1.style.display = 'flex';
                loseSlide1.classList.remove('slide-enter');
                void loseSlide1.offsetWidth;
                loseSlide1.classList.add('slide-enter');
            }
            if (btnLoseRestart) {
                btnLoseRestart.style.display = 'none';
            }

            const fallbackMs = CONFIG.LOSE_SLIDE_FALLBACK_MS || 4000;
            if (game && game.audioManager && game.audioManager.playClip) {
                game.audioManager.playClip(loseClipKey, {
                    onEnded: () => transitionToLoseSlide2(0),
                    onFallback: () => transitionToLoseSlide2(fallbackMs)
                });
            } else {
                transitionToLoseSlide2(fallbackMs);
            }
        };

        activeLoseBoxOpener = openLoseMysteryBox;

        openModal(loseModal, () => {
            if (myToken !== loseSequenceToken) return;
            resetLoseSlidesState();
            const autoOpenMs = CONFIG.LOSE_BOX_AUTO_OPEN_MS || 3000;
            loseCrashTimers.push(setTimeout(() => {
                openLoseMysteryBox();
            }, autoOpenMs));
        });
    });

    if (btnLoseRestart) {
        btnLoseRestart.addEventListener('click', () => {
            if (game && game.audioManager && game.audioManager.stopClip) {
                game.audioManager.stopClip();
            }
            clearScreenSplashes();
            clearLoseCrashSequence();
            closeModal(loseModal, true);
            game.restartGame();
        });
    }

    // Win End Screen (Mystery Box + Standalone Sentence + High Score ONLY on New Record; NO voice/meme clip)
    window.addEventListener('gamewin', (e) => {
        const { timeTaken, bombHits, bestRun, isNewRecord, message } = e.detail || {};
        clearScreenSplashes();
        clearLoseCrashSequence();
        closeModal(cooldownModal, true);
        closeModal(pauseModal, true);
        openModal(winModal, () => {
            if (winHeroImg && typeof ASSETS_DATA !== 'undefined') {
                winHeroImg.src = ASSETS_DATA.mysteryOpen || ASSETS_DATA.mysteryClosed;
            }
            if (winTitle) {
                winTitle.textContent = '';
                winTitle.style.display = 'none';
            }
            setEnglishText(winTextEl, message || CONFIG.FINAL_END_MESSAGE || "Nobody means to hurt anyone. Somebody always gets hurt. That's how a joke works.");

            if (winPbBox) {
                const showNewRecord = (isNewRecord !== undefined) ? !!isNewRecord : !!(bestRun && bestRun.isNewRecord);
                if (showNewRecord) {
                    const displayTime = (typeof timeTaken === 'number') ? timeTaken : (bestRun ? bestRun.timeTaken : 0);
                    const displayBombs = (typeof bombHits === 'number') ? bombHits : (bestRun ? bestRun.bombHits : 0);
                    pbTimeVal.textContent = formatTime(displayTime);
                    pbBombsVal.textContent = displayBombs;
                    winPbBox.style.display = 'block';
                } else {
                    winPbBox.style.display = 'none';
                }
            }

            if (btnWinRestart) btnWinRestart.style.display = 'inline-block';
        });
    });

    if (btnWinRestart) {
        btnWinRestart.addEventListener('click', () => {
            if (game && game.audioManager && game.audioManager.stopClip) {
                game.audioManager.stopClip();
            }
            clearScreenSplashes();
            clearLoseCrashSequence();
            closeModal(winModal, true);
            game.restartGame();
        });
    }

    window.addEventListener('gamerestart', (e) => {
        const { targetHits } = e.detail;
        if (hudHitsVal) hudHitsVal.textContent = 'Hits: 0';
        if (progressFill) progressFill.style.width = '0%';
        if (progressText) progressText.textContent = `0 / ${targetHits}`;
        if (hudHeartWrap) hudHeartWrap.className = 'hud-side-lives';
        if (hudHeartImg && typeof ASSETS_DATA !== 'undefined') hudHeartImg.src = ASSETS_DATA.healthBarFull || ASSETS_DATA.heartClean;
        if (hudTimerVal) hudTimerVal.textContent = '1:30';
        if (hudTimerWrap) hudTimerWrap.classList.remove('timer-flash');
        if (timerPenaltyBadge) timerPenaltyBadge.classList.remove('pulse');

        clearScreenSplashes();
        clearLoseCrashSequence();
        closeModal(cooldownModal, true);
        closeModal(loseModal, true);
        closeModal(winModal, true);
        closeModal(pauseModal, true);
    });
'@

$footerHtml = @'
})();
</script>
</body>
</html>
'@

$fullHtml = $headerHtml + $styleCss + $middleHtml + $assetsJson + ";" + $combinedModules + $uiWiring + $footerHtml

[System.IO.File]::WriteAllText((Join-Path (Get-Location) "index.html"), $fullHtml, $utf8)
[System.IO.File]::WriteAllText((Join-Path (Get-Location) "whack-a-mole-standalone.html"), $fullHtml, $utf8)

Write-Output "Successfully built index.html and whack-a-mole-standalone.html. File size: $((Get-Item index.html).Length) bytes"

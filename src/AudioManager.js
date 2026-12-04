// src/AudioManager.js - Procedural Web Audio API sound & music engine
export class AudioManager {
    constructor(config) {
        this.config = config;
        this.ctx = null;
        this.masterGain = null;
        this.sfxGain = null;
        this.musicGain = null;
        this.isMuted = false;
        this.isMusicMuted = false;
        this.initialized = false;
        this.bgmPlaying = false;
        this.bgmTimer = null;
        this.bgmStep = 0;

        // End-screen embedded audio clip state (Dora win clip & 2 lose clips)
        this.activeClip = null;
        this.activeClipKey = null;
        this.activeClipEndedHandler = null;
        this.activeClipErrorHandler = null;
        this.activeClipFallbackHandler = null;
        this.clipElements = {};

        // Mid-game ball-throw voiceover ("Mazaaq tha! Hehehehe!") with cartoon pitch lift
        this.throwVoiceBuffer = null;
        this.throwVoiceLoading = false;
        this.throwVoiceEl = null;
        this.lastThrowVoiceInfo = null;

        // Suppress BGM during intro/loading until actual gameplay begins
        this.bgmAllowed = false;
        this.audioElementsPrimed = false;
    }

    init() {
        if (this.initialized) return;
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioContext();
            
            // Master gain
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.setValueAtTime(this.config.MASTER_VOLUME, this.ctx.currentTime);
            this.masterGain.connect(this.ctx.destination);

            // SFX bus
            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.setValueAtTime(this.config.SFX_VOLUME, this.ctx.currentTime);
            this.sfxGain.connect(this.masterGain);

            // Music bus
            this.musicGain = this.ctx.createGain();
            this.musicGain.gain.setValueAtTime(this.config.MUSIC_VOLUME, this.ctx.currentTime);
            this.musicGain.connect(this.masterGain);

            this.initialized = true;
            this.createNoiseBuffers();
            this.preloadThrowVoice();
            if (this.bgmAllowed) {
                this.startBackgroundMusic();
            }
        } catch (e) {
            console.warn("Web Audio API not supported or blocked", e);
        }
    }

    enableBackgroundMusic() {
        this.bgmAllowed = true;
        if (!this.initialized) {
            this.init();
        } else if (!this.bgmPlaying && this.ctx) {
            this.startBackgroundMusic();
        }
    }

    createNoiseBuffers() {
        if (!this.ctx) return;
        try {
            const sr = this.ctx.sampleRate || 44100;
            // 1. Long loopable white noise buffer
            const whiteSize = Math.floor(sr * 1.0);
            this.whiteNoiseBuffer = this.ctx.createBuffer(1, whiteSize, sr);
            const wd = this.whiteNoiseBuffer.getChannelData(0);
            for (let i = 0; i < whiteSize; i++) wd[i] = (Math.random() * 2 - 1);

            // 2. Pre-decayed crackle/crunch buffer
            const crackSize = Math.floor(sr * 0.4);
            this.crackleNoiseBuffer = this.ctx.createBuffer(1, crackSize, sr);
            const cd = this.crackleNoiseBuffer.getChannelData(0);
            for (let i = 0; i < crackSize; i++) cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.05));
        } catch (e) {
            console.warn("Error creating noise buffers", e);
        }
    }

    resume() {
        if (!this.initialized) {
            this.init();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            return this.ctx.resume().catch(() => {});
        }
        return Promise.resolve();
    }

    primeIntroAudioElements() {
        if (this.audioElementsPrimed) return;
        this.audioElementsPrimed = true;
        const el = this.throwVoiceEl;
        if (!el) return;
        try {
            const prevMuted = el.muted;
            el.muted = true;
            const p = el.play();
            if (p && typeof p.then === 'function') {
                p.then(() => {
                    try { el.pause(); } catch (e) {}
                    try { el.currentTime = 0; } catch (e) {}
                    el.muted = prevMuted;
                }).catch(() => {
                    el.muted = prevMuted;
                });
            } else {
                try { el.pause(); } catch (e) {}
                try { el.currentTime = 0; } catch (e) {}
                el.muted = prevMuted;
            }
        } catch (e) {}
    }

    setMuted(muted) {
        this.isMuted = muted;
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(muted ? 0 : this.config.MASTER_VOLUME, this.ctx.currentTime, 0.05);
        }
        if (this.activeClip) {
            this.activeClip.muted = !!muted;
            if (muted) {
                const fb = this.activeClipFallbackHandler;
                this.stopClip();
                if (fb) fb('muted');
            }
        }
        if (this.throwVoiceEl) {
            this.throwVoiceEl.muted = !!muted;
            if (muted) {
                try { this.throwVoiceEl.pause(); this.throwVoiceEl.currentTime = 0; } catch (e) {}
            }
        }
    }

    resolveClipSrc(clipKey) {
        if (typeof ASSETS_DATA !== 'undefined' && ASSETS_DATA && ASSETS_DATA[clipKey]) {
            return ASSETS_DATA[clipKey];
        }
        const fallbacks = {
            doraAudio: 'assets/new/1000560290.mp3.mpeg',
            loseAudio1: 'assets/new/1000560279.mp3.mpeg',
            loseAudio2: 'assets/new/1000560283.mp3.mpeg',
            mazaaqThrowAudio: 'assets/MajakTha/tts-aai-rogelio-24000.wav'
        };
        return fallbacks[clipKey] || '';
    }

    decodeDataUriToArrayBuffer(src) {
        if (!src || !src.startsWith('data:')) return null;
        const commaIdx = src.indexOf(',');
        if (commaIdx < 0) return null;
        const bin = atob(src.slice(commaIdx + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
        }
        return bytes.buffer;
    }

    preloadThrowVoice() {
        const src = this.resolveClipSrc('mazaaqThrowAudio');
        if (!src) return;
        const rate = (this.config && this.config.THROW_VOICE_RATE) || 1.68;
        // Pre-load embedded "Mazaaq tha! Hehehe!" HTMLAudioElement with preload = 'auto' & 1.68 pitch
        if (typeof Audio !== 'undefined') {
            try {
                if (!this.throwVoiceEl) {
                    const el = new Audio(src);
                    el.preload = 'auto';
                    el.defaultPlaybackRate = rate;
                    el.playbackRate = rate;
                    el.preservesPitch = false;
                    el.mozPreservesPitch = false;
                    el.webkitPreservesPitch = false;
                    if (typeof el.load === 'function') el.load();
                    this.throwVoiceEl = el;
                } else if (this.throwVoiceEl.src !== src) {
                    this.throwVoiceEl.src = src;
                    this.throwVoiceEl.preload = 'auto';
                    this.throwVoiceEl.defaultPlaybackRate = rate;
                    this.throwVoiceEl.playbackRate = rate;
                    this.throwVoiceEl.preservesPitch = false;
                    this.throwVoiceEl.mozPreservesPitch = false;
                    this.throwVoiceEl.webkitPreservesPitch = false;
                    if (typeof this.throwVoiceEl.load === 'function') this.throwVoiceEl.load();
                }
            } catch (e) {}
        }

        if (!this.ctx || this.throwVoiceBuffer || this.throwVoiceLoading) return;
        this.throwVoiceLoading = true;

        const decodeBuf = (arrBuf) => {
            if (!arrBuf || !this.ctx) {
                this.throwVoiceLoading = false;
                return;
            }
            this.ctx.decodeAudioData(arrBuf).then((decoded) => {
                this.throwVoiceBuffer = decoded;
                this.throwVoiceLoading = false;
            }).catch(() => {
                this.throwVoiceLoading = false;
            });
        };

        try {
            const rawBuf = this.decodeDataUriToArrayBuffer(src);
            if (rawBuf) {
                decodeBuf(rawBuf);
            } else {
                fetch(src).then(r => r.arrayBuffer()).then(decodeBuf).catch(() => {
                    this.throwVoiceLoading = false;
                });
            }
        } catch (e) {
            this.throwVoiceLoading = false;
        }
    }

    playMazaaqThrowSynthFallback(rate = 1.68) {
        if (!this.initialized || this.isMuted || !this.ctx) return false;
        this.resume();
        const t = this.ctx.currentTime;
        const s = Math.max(1.0, Math.min(2.2, rate || 1.68));
        // High-pitched squeaky mocking sing-song vocal contour + mischievous "he-he-he!" laugh
        const syllables = [
            { dt: 0.00, f1: 360 * s, f2: 490 * s, dur: 0.09 },
            { dt: 0.10, f1: 490 * s, f2: 790 * s, dur: 0.13 },
            { dt: 0.25, f1: 710 * s, f2: 530 * s, dur: 0.11 },
            { dt: 0.39, f1: 660 * s, f2: 860 * s, dur: 0.07 },
            { dt: 0.48, f1: 710 * s, f2: 910 * s, dur: 0.07 },
            { dt: 0.57, f1: 760 * s, f2: 980 * s, dur: 0.08 }
        ];
        syllables.forEach((syl) => {
            const osc = this.ctx.createOscillator();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(syl.f1, t + syl.dt);
            osc.frequency.exponentialRampToValueAtTime(syl.f2, t + syl.dt + syl.dur);
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(1450 * s, t + syl.dt);
            filter.Q.setValueAtTime(2.8, t + syl.dt);
            gain.gain.setValueAtTime(0.001, t + syl.dt);
            gain.gain.linearRampToValueAtTime(0.24, t + syl.dt + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, t + syl.dt + syl.dur);
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t + syl.dt);
            osc.stop(t + syl.dt + syl.dur);
        });
        return true;
    }

    playThrowBufferCartoon(targetRate = 1.68) {
        if (!this.initialized || !this.ctx || !this.throwVoiceBuffer) return null;
        const t = this.ctx.currentTime;
        const dur = Math.max(0.2, this.throwVoiceBuffer.duration / targetRate);

        const source = this.ctx.createBufferSource();
        source.buffer = this.throwVoiceBuffer;
        // High-pitched mocking cartoon baseline gliding higher on the teasing "hehehe!" laugh tail
        source.playbackRate.value = targetRate;
        source.playbackRate.setValueAtTime(targetRate, t);
        source.playbackRate.linearRampToValueAtTime(Math.min(1.92, targetRate * 1.06), t + dur);

        // Teasing cartoon vibrato wobble (~8.0 Hz, +/-55 cents) on detune
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = 8.0;
        lfo.frequency.setValueAtTime(8.0, t);
        lfoGain.gain.value = 55;
        lfoGain.gain.setValueAtTime(55, t);
        lfo.connect(lfoGain);
        lfoGain.connect(source.detune);

        // Strip chesty adult bass and boost cheeky nasal cartoon midrange
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 320;
        hp.frequency.setValueAtTime(320, t);

        const nasal = this.ctx.createBiquadFilter();
        nasal.type = 'peaking';
        nasal.frequency.value = 1850;
        nasal.frequency.setValueAtTime(1850, t);
        nasal.Q.value = 1.45;
        nasal.Q.setValueAtTime(1.45, t);
        nasal.gain.value = 7.5;
        nasal.gain.setValueAtTime(7.5, t);

        const voiceGain = this.ctx.createGain();
        voiceGain.gain.value = 1.22;
        voiceGain.gain.setValueAtTime(1.22, t);

        source.connect(hp);
        hp.connect(nasal);
        nasal.connect(voiceGain);
        voiceGain.connect(this.sfxGain);

        lfo.start(t);
        source.start(t);
        lfo.stop(t + dur + 0.05);

        source.onended = () => {
            try { lfo.disconnect(); } catch (e) {}
            try { lfoGain.disconnect(); } catch (e) {}
            try { source.disconnect(); } catch (e) {}
            try { hp.disconnect(); } catch (e) {}
            try { nasal.disconnect(); } catch (e) {}
            try { voiceGain.disconnect(); } catch (e) {}
        };
        return source;
    }

    playMazaaqThaVoice(rate = null, onAutoplayBlocked = null, onPlaybackStarted = null) {
        const targetRate = Math.max(0.8, Math.min(2.2, Number(rate) || (this.config && this.config.THROW_VOICE_RATE) || 1.68));
        this.lastThrowVoiceBlocked = false;
        if (this.isMuted) {
            this.lastThrowVoiceInfo = { played: false, reason: 'muted', playbackRate: targetRate };
            return null;
        }
        if (this.ctx && !this.throwVoiceBuffer) {
            this.preloadThrowVoice();
        }

        // Preferred: Web Audio cartoon DSP pitch-shift + vibrato + nasal formant EQ (high-pitched mocking voice)
        if (this.initialized && this.ctx && this.ctx.state === 'running' && this.throwVoiceBuffer) {
            try {
                const source = this.playThrowBufferCartoon(targetRate);
                if (source) {
                    this.lastThrowVoiceInfo = {
                        played: true,
                        method: 'webaudio',
                        playbackRate: targetRate,
                        preservesPitch: false,
                        cartoonDsp: true,
                        timestamp: performance.now()
                    };
                    if (typeof onPlaybackStarted === 'function') onPlaybackStarted(this.lastThrowVoiceInfo);
                    return source;
                }
            } catch (e) {}
        }

        // Dual-engine fallback when ctx.state !== 'running': simultaneously attempt ctx.resume() + HTMLAudioElement.play()
        if (this.initialized && this.ctx && this.ctx.state !== 'running') {
            this.resume();
        }

        const src = this.resolveClipSrc('mazaaqThrowAudio');
        if (src) {
            let audio = this.throwVoiceEl;
            if (!audio) {
                audio = new Audio(src);
                audio.preload = 'auto';
                this.throwVoiceEl = audio;
            } else if (audio.src !== src) {
                audio.src = src;
            }
            try { audio.pause(); } catch (e) {}
            try { audio.currentTime = 0; } catch (e) {}
            audio.defaultPlaybackRate = targetRate;
            audio.playbackRate = targetRate;
            audio.preservesPitch = false;
            audio.mozPreservesPitch = false;
            audio.webkitPreservesPitch = false;
            audio.muted = false;
            audio.volume = Math.min(1.0, Math.max(0.0, (this.config && this.config.SFX_VOLUME) ?? 0.9));

            const voiceInfo = {
                played: true,
                method: 'audio',
                playbackRate: audio.playbackRate,
                preservesPitch: audio.preservesPitch,
                cartoonDsp: false,
                timestamp: performance.now()
            };
            this.lastThrowVoiceInfo = voiceInfo;

            try {
                const p = audio.play();
                if (p && typeof p.then === 'function') {
                    p.then(() => {
                        this.lastThrowVoiceBlocked = false;
                        voiceInfo.played = true;
                        if (typeof onPlaybackStarted === 'function') onPlaybackStarted(voiceInfo);
                    }).catch((err) => {
                        this.lastThrowVoiceBlocked = true;
                        voiceInfo.played = false;
                        voiceInfo.reason = (err && err.name) ? err.name : 'blocked';
                        if (this.ctx && this.ctx.state === 'running' && this.throwVoiceBuffer) {
                            const srcNode = this.playThrowBufferCartoon(targetRate);
                            if (srcNode) {
                                this.lastThrowVoiceBlocked = false;
                                voiceInfo.played = true;
                                voiceInfo.method = 'webaudio';
                                voiceInfo.cartoonDsp = true;
                                delete voiceInfo.reason;
                                if (typeof onPlaybackStarted === 'function') onPlaybackStarted(voiceInfo);
                                return;
                            }
                        }
                        if (this.ctx && this.ctx.state === 'running') {
                            this.playMazaaqThrowSynthFallback(targetRate);
                            this.lastThrowVoiceBlocked = false;
                            voiceInfo.played = true;
                            voiceInfo.method = 'synth';
                            delete voiceInfo.reason;
                            if (typeof onPlaybackStarted === 'function') onPlaybackStarted(voiceInfo);
                        } else if (typeof onAutoplayBlocked === 'function') {
                            onAutoplayBlocked(err);
                        }
                    });
                } else {
                    if (typeof onPlaybackStarted === 'function') onPlaybackStarted(voiceInfo);
                }
            } catch (e) {
                this.lastThrowVoiceBlocked = true;
                voiceInfo.played = false;
                voiceInfo.reason = (e && e.name) ? e.name : 'blocked';
                if (this.ctx && this.ctx.state === 'running') {
                    this.playMazaaqThrowSynthFallback(targetRate);
                    this.lastThrowVoiceBlocked = false;
                    voiceInfo.played = true;
                    voiceInfo.method = 'synth';
                    delete voiceInfo.reason;
                    if (typeof onPlaybackStarted === 'function') onPlaybackStarted(voiceInfo);
                } else if (typeof onAutoplayBlocked === 'function') {
                    onAutoplayBlocked(e);
                }
            }
            return audio;
        }

        this.playMazaaqThrowSynthFallback(targetRate);
        this.lastThrowVoiceInfo = {
            played: true,
            method: 'synth',
            playbackRate: targetRate,
            preservesPitch: false,
            cartoonDsp: true,
            timestamp: performance.now()
        };
        if (typeof onPlaybackStarted === 'function') onPlaybackStarted(this.lastThrowVoiceInfo);
        return null;
    }

    playMazaaqThrowVoice(rate = null) {
        return this.playMazaaqThaVoice(rate);
    }

    stopClip() {
        const clip = this.activeClip;
        if (clip) {
            if (this.activeClipEndedHandler) {
                clip.removeEventListener('ended', this.activeClipEndedHandler);
            }
            if (this.activeClipErrorHandler) {
                clip.removeEventListener('error', this.activeClipErrorHandler);
            }
            try { clip.pause(); } catch (e) {}
            try { clip.currentTime = 0; } catch (e) {}
        }
        this.activeClip = null;
        this.activeClipKey = null;
        this.activeClipEndedHandler = null;
        this.activeClipErrorHandler = null;
        this.activeClipFallbackHandler = null;
    }

    playClip(clipKey, { onEnded = null, onFallback = null } = {}) {
        this.stopClip();
        const src = this.resolveClipSrc(clipKey);
        if (!src) {
            if (onFallback) onFallback('missing');
            return null;
        }
        if (this.isMuted) {
            if (onFallback) onFallback('muted');
            return null;
        }

        let audio = this.clipElements[clipKey];
        if (!audio) {
            audio = new Audio(src);
            audio.preload = 'auto';
            this.clipElements[clipKey] = audio;
        } else if (audio.src !== src) {
            audio.src = src;
        }

        try { audio.currentTime = 0; } catch (e) {}
        audio.muted = false;
        audio.volume = Math.min(1.0, Math.max(0.0, this.config.MASTER_VOLUME ?? 0.85));

        let settled = false;
        const cleanup = () => {
            if (this.activeClipEndedHandler) audio.removeEventListener('ended', this.activeClipEndedHandler);
            if (this.activeClipErrorHandler) audio.removeEventListener('error', this.activeClipErrorHandler);
            if (this.activeClip === audio) {
                this.activeClip = null;
                this.activeClipKey = null;
                this.activeClipEndedHandler = null;
                this.activeClipErrorHandler = null;
                this.activeClipFallbackHandler = null;
            }
        };

        const handleEnded = () => {
            if (settled) return;
            settled = true;
            cleanup();
            if (onEnded) onEnded();
        };
        const handleError = () => {
            if (settled) return;
            settled = true;
            cleanup();
            if (onFallback) onFallback('error');
        };

        this.activeClip = audio;
        this.activeClipKey = clipKey;
        this.activeClipEndedHandler = handleEnded;
        this.activeClipErrorHandler = handleError;
        this.activeClipFallbackHandler = onFallback;
        audio.addEventListener('ended', handleEnded);
        audio.addEventListener('error', handleError);

        try {
            const p = audio.play();
            if (p && typeof p.catch === 'function') {
                p.catch(() => {
                    if (settled || this.activeClip !== audio) return;
                    settled = true;
                    cleanup();
                    if (onFallback) onFallback('blocked');
                });
            }
        } catch (e) {
            if (!settled) {
                settled = true;
                cleanup();
                if (onFallback) onFallback('exception');
            }
            return null;
        }
        return audio;
    }

    setMusicMuted(muted) {
        this.isMusicMuted = muted;
        if (this.musicGain && this.ctx) {
            this.musicGain.gain.setTargetAtTime(muted ? 0 : this.config.MUSIC_VOLUME, this.ctx.currentTime, 0.05);
        }
    }

    // Helper: random pitch variation
    randomPitch(base, variance = 0.12) {
        return base * (1 + (Math.random() * 2 - 1) * variance);
    }

    // --- SFX: Punch Swing Whoosh ---
    playPunchSwing() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        if (!this.whiteNoiseBuffer) return;

        const noise = this.ctx.createBufferSource();
        noise.buffer = this.whiteNoiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, t);
        filter.frequency.exponentialRampToValueAtTime(120, t + 0.1);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.01, t);
        gain.gain.linearRampToValueAtTime(0.35, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        noise.start(t);
        noise.stop(t + 0.1);
    }

    // --- SFX: Heavy Punch Crunch / Thud with Combo Pitch Escalation ---
    playPunchHit(comboStreak = 1) {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        const comboPitch = Math.min(1.8, 1.0 + Math.max(0, comboStreak - 1) * 0.07);
        const pitchMod = comboPitch * (1 + (Math.random() * 0.16 - 0.08));

        // 1. Deep low-end bass gut punch (sub-bass drop)
        const subOsc = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(220 * pitchMod, t);
        subOsc.frequency.exponentialRampToValueAtTime(35 * pitchMod, t + 0.15);
        subGain.gain.setValueAtTime(1.0, t);
        subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        subOsc.connect(subGain);
        subGain.connect(this.sfxGain);
        subOsc.start(t);
        subOsc.stop(t + 0.18);

        // 2. Punch crunch burst (reused noise buffer for zero GC lag)
        if (this.crackleNoiseBuffer) {
            const crackSource = this.ctx.createBufferSource();
            crackSource.buffer = this.crackleNoiseBuffer;
            const crackGain = this.ctx.createGain();
            crackGain.gain.setValueAtTime(0.65, t);
            crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
            crackSource.connect(crackGain);
            crackGain.connect(this.sfxGain);
            crackSource.start(t);
            crackSource.stop(t + 0.06);
        }

        this.playMoleBonkSqueak(pitchMod * 0.95);

        // Celebratory combo chime on milestones
        if (comboStreak === 3 || comboStreak === 5 || comboStreak === 10 || (comboStreak > 10 && comboStreak % 5 === 0)) {
            this.playComboChime(comboStreak);
        }
    }

    // --- SFX: Slap Fast High Whoosh ---
    playSlapSwing() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        if (!this.whiteNoiseBuffer) return;

        const noise = this.ctx.createBufferSource();
        noise.buffer = this.whiteNoiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(800, t);
        filter.frequency.exponentialRampToValueAtTime(1800, t + 0.05);
        filter.frequency.exponentialRampToValueAtTime(400, t + 0.09);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.01, t);
        gain.gain.linearRampToValueAtTime(0.28, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        noise.start(t);
        noise.stop(t + 0.09);
    }

    // --- SFX: Crisp Comic Slap / Smack with Combo Pitch Escalation ---
    playSlapHit(comboStreak = 1) {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        const comboPitch = Math.min(1.85, 1.0 + Math.max(0, comboStreak - 1) * 0.07);
        const pitchMod = comboPitch * (1 + (Math.random() * 0.16 - 0.08));

        // 1. Sharp high-frequency stinging slap crack (reused buffer)
        if (this.crackleNoiseBuffer) {
            const slapSource = this.ctx.createBufferSource();
            slapSource.buffer = this.crackleNoiseBuffer;
            const slapGain = this.ctx.createGain();
            slapGain.gain.setValueAtTime(0.85, t);
            slapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
            slapSource.connect(slapGain);
            slapGain.connect(this.sfxGain);
            slapSource.start(t);
            slapSource.stop(t + 0.05);
        }

        // 2. Resonant skin slap pop tone
        const popOsc = this.ctx.createOscillator();
        const popGain = this.ctx.createGain();
        popOsc.type = 'triangle';
        popOsc.frequency.setValueAtTime(750 * pitchMod, t);
        popOsc.frequency.exponentialRampToValueAtTime(180 * pitchMod, t + 0.08);
        popGain.gain.setValueAtTime(0.55, t);
        popGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        popOsc.connect(popGain);
        popGain.connect(this.sfxGain);
        popOsc.start(t);
        popOsc.stop(t + 0.1);

        this.playMoleBonkSqueak(pitchMod * 1.25);

        if (comboStreak === 3 || comboStreak === 5 || comboStreak === 10 || (comboStreak > 10 && comboStreak % 5 === 0)) {
            this.playComboChime(comboStreak);
        }
    }

    // --- SFX: Harmonic Sparkling Combo Chime Arpeggio ---
    playComboChime(streak = 3) {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        const notes = streak >= 5 ? [523.25, 659.25, 783.99, 1046.50] : [587.33, 880.00];
        notes.forEach((freq, idx) => {
            const noteTime = t + idx * 0.06;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, noteTime);
            gain.gain.setValueAtTime(0.001, noteTime);
            gain.gain.linearRampToValueAtTime(0.28, noteTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.28);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(noteTime);
            osc.stop(noteTime + 0.28);
        });
    }

    // --- SFX: Swing Miss Thud / Floor Impact ---
    playMissThud() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(115, t);
        osc.frequency.exponentialRampToValueAtTime(45, t + 0.08);
        gain.gain.setValueAtTime(0.35, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.09);
    }

    // --- SFX: Red Mole Enraged Screech / Warning ---
    playRedEnrage() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.linearRampToValueAtTime(580, t + 0.12);
        osc.frequency.linearRampToValueAtTime(380, t + 0.28);
        gain.gain.setValueAtTime(0.01, t);
        gain.gain.linearRampToValueAtTime(0.4, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1200, t);
        filter.frequency.exponentialRampToValueAtTime(400, t + 0.3);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.3);
    }

    // --- SFX: Hammer Swing Whoosh ---
    playHammerSwing() {
        this.playPunchSwing();
    }

    // --- SFX: Heavy Satisfying Hammer Impact / Bonk ---
    playHammerHit(isSpecial = false) {
        this.playPunchHit();
    }

    // --- SFX: Mole Squeak on Bonk ---
    playMoleBonkSqueak(pitchMod = 1.0) {
        if (!this.initialized || this.isMuted) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800 * pitchMod, t + 0.02);
        osc.frequency.linearRampToValueAtTime(1100 * pitchMod, t + 0.08);
        osc.frequency.exponentialRampToValueAtTime(450 * pitchMod, t + 0.22);
        
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.35, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t + 0.02);
        osc.stop(t + 0.22);
    }

    playMoleEmerge() {
        this.playMolePop();
    }

    playCoolDownStart() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        // Calm warm reflective chime (D4, F#4, A4, D5)
        const notes = [293.66, 369.99, 440.00, 587.33];
        notes.forEach((freq, idx) => {
            const start = t + idx * 0.08;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(0.22, start + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(start);
            osc.stop(start + 0.65);
        });
    }

    playVictoryFanfare() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99]; // Ascending C Major
        notes.forEach((freq, idx) => {
            const start = t + idx * 0.09;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.01, start);
            gain.gain.linearRampToValueAtTime(0.35, start + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(start);
            osc.stop(start + 0.35);
        });
    }

    playDefeatFanfare() {
        this.playGameOver();
    }

    toggleMaster() {
        const next = !this.isMuted;
        this.setMuted(next);
        return !next;
    }

    // --- SFX: Mole Emerging / Dirt Rustle ---
    playMolePop() {
        if (!this.initialized || this.isMuted) return;
        this.resume();

        const t = this.ctx.currentTime;
        const pitchMod = 1 + (Math.random() * 0.25 - 0.12);

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(320 * pitchMod, t);
        osc.frequency.exponentialRampToValueAtTime(640 * pitchMod, t + 0.08);

        gain.gain.setValueAtTime(0.01, t);
        gain.gain.linearRampToValueAtTime(0.25, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.1);
    }

    // --- SFX: UI Button Click Pop ---
    playUIClick() {
        if (!this.initialized) this.init();
        if (!this.ctx || this.isMuted) {
            this.lastUIClickInfo = { played: false, reason: this.isMuted ? 'muted' : 'no-ctx', timestamp: performance.now() };
            return this.lastUIClickInfo;
        }
        const resumeP = this.resume();
        const firePop = () => {
            if (!this.ctx || this.isMuted) return;
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(360, t);
            osc.frequency.exponentialRampToValueAtTime(920, t + 0.042);
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.linearRampToValueAtTime(0.32, t + 0.005);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.062);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.068);
        };
        if (this.ctx.state === 'running') {
            firePop();
        } else if (resumeP && typeof resumeP.then === 'function') {
            resumeP.then(() => {
                if (this.ctx && this.ctx.state === 'running') firePop();
            }).catch(() => {});
        } else {
            firePop();
        }
        this.lastUIClickInfo = {
            played: true,
            sound: 'pop',
            timestamp: performance.now()
        };
        return this.lastUIClickInfo;
    }

    // --- SFX: Massive Red Mole Explosion Blast (Point 5) ---
    playRedExplosion() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;

        // 1. Deep Sub-Bass Impact Boom
        const subOsc = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(140, t);
        subOsc.frequency.exponentialRampToValueAtTime(25, t + 0.45);
        subGain.gain.setValueAtTime(0.9, t);
        subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
        subOsc.connect(subGain);
        subGain.connect(this.sfxGain);
        subOsc.start(t);
        subOsc.stop(t + 0.5);

        // 2. Heavy White Noise Explosion Wave (reused buffer)
        if (this.whiteNoiseBuffer) {
            const noise = this.ctx.createBufferSource();
            noise.buffer = this.whiteNoiseBuffer;

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(1200, t);
            filter.frequency.exponentialRampToValueAtTime(150, t + 0.4);

            const noiseGain = this.ctx.createGain();
            noiseGain.gain.setValueAtTime(0.85, t);
            noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);

            noise.connect(filter);
            filter.connect(noiseGain);
            noiseGain.connect(this.sfxGain);
            noise.start(t);
            noise.stop(t + 0.4);
        }

        // 3. Crunchy Debris Crackle
        if (this.crackleNoiseBuffer) {
            const crack = this.ctx.createBufferSource();
            crack.buffer = this.crackleNoiseBuffer;
            const crackGain = this.ctx.createGain();
            crackGain.gain.setValueAtTime(0.6, t);
            crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
            crack.connect(crackGain);
            crackGain.connect(this.sfxGain);
            crack.start(t);
            crack.stop(t + 0.15);
        }
    }

    // --- SFX: Red Mole Warning Alert (Anger Transformation) ---
    playRedWarning() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.exponentialRampToValueAtTime(750, t + 0.18);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, t);

        gain.gain.setValueAtTime(0.4, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.20);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.20);
    }

    // --- SFX: Wrong Hit Alias (fixes freeze bug) ---
    playWrongHit() {
        this.playRedExplosion();
    }

    // --- SFX: Hole Stone Crack Sound (Point 4) ---
    playHoleCrack() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;

        // Sharp stone snap / fracturing transient
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(680, t);
        osc.frequency.exponentialRampToValueAtTime(180, t + 0.06);
        gain.gain.setValueAtTime(0.35, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.07);
    }

    playHumanHit() {
        this.playRedExplosion();
    }

    // --- SFX: Lost Heart Warning Buzz ---
    playHeartLost() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;

        // Double urgent buzz
        [0, 0.11].forEach((delay, i) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(140 - i * 25, t + delay);

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(600, t + delay);

            gain.gain.setValueAtTime(0.35, t + delay);
            gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.09);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t + delay);
            osc.stop(t + delay + 0.09);
        });
    }

    // --- SFX: Game Over Fanfare (Sad Descending Chimes) ---
    playGameOver() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        const notes = [349.23, 329.63, 311.13, 293.66]; // F4, E4, Eb4, D4

        notes.forEach((freq, idx) => {
            const start = t + idx * 0.2;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, start);

            gain.gain.setValueAtTime(0.01, start);
            gain.gain.linearRampToValueAtTime(0.4, start + 0.04);
            gain.gain.exponentialRampToValueAtTime(0.001, start + (idx === 3 ? 0.7 : 0.22));

            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(start);
            osc.stop(start + (idx === 3 ? 0.7 : 0.22));
        });
    }

    // --- SFX: Game Start / Restart / Revive Chime ---
    playGameStart() {
        return this.playGameRestart();
    }

    playGameRestart() {
        if (!this.initialized || this.isMuted) return;
        this.resume();
        const t = this.ctx.currentTime;
        const notes = [261.63, 329.63, 392.00, 523.25]; // C4, E4, G4, C5

        notes.forEach((freq, idx) => {
            const start = t + idx * 0.07;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, start);

            gain.gain.setValueAtTime(0.01, start);
            gain.gain.linearRampToValueAtTime(0.35, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);

            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(start);
            osc.stop(start + 0.18);
        });
    }

    // --- Ambient / Arcade Background Music Synthesizer ---
    startBackgroundMusic() {
        if (this.bgmPlaying || !this.ctx) return;
        this.bgmPlaying = true;
        this.bgmStep = 0;

        // Friendly arcade chord progression in C major pentatonic (C - G - Am - F)
        // Bass notes + arpeggiated bells
        const chords = [
            { bass: 130.81, notes: [261.63, 329.63, 392.00, 523.25] }, // C
            { bass: 98.00,  notes: [196.00, 246.94, 293.66, 392.00] }, // G
            { bass: 110.00, notes: [220.00, 261.63, 329.63, 440.00] }, // Am
            { bass: 87.31,  notes: [174.61, 220.00, 261.63, 349.23] }  // F
        ];

        const stepTime = 0.22; // Seconds per 16th note

        const scheduleNote = () => {
            if (!this.bgmPlaying || !this.ctx) return;
            const t = this.ctx.currentTime;
            const chordIdx = Math.floor(this.bgmStep / 8) % chords.length;
            const subStep = this.bgmStep % 8;
            const chord = chords[chordIdx];

            // Bass note on steps 0 and 4
            if (subStep === 0 || subStep === 4) {
                const bassOsc = this.ctx.createOscillator();
                const bassGain = this.ctx.createGain();
                bassOsc.type = 'sine';
                bassOsc.frequency.setValueAtTime(chord.bass, t);
                bassGain.gain.setValueAtTime(0.18, t);
                bassGain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
                bassOsc.connect(bassGain);
                bassGain.connect(this.musicGain);
                bassOsc.start(t);
                bassOsc.stop(t + 0.35);
            }

            // Melodic pluck
            const noteIdx = [0, 1, 2, 3, 2, 1, 3, 0][subStep];
            const freq = chord.notes[noteIdx];
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.06, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
            osc.connect(gain);
            gain.connect(this.musicGain);
            osc.start(t);
            osc.stop(t + 0.24);

            this.bgmStep++;
            this.bgmTimer = setTimeout(scheduleNote, stepTime * 1000);
        };

        scheduleNote();
    }

    stopBackgroundMusic() {
        this.bgmPlaying = false;
        if (this.bgmTimer) {
            clearTimeout(this.bgmTimer);
            this.bgmTimer = null;
        }
    }
}

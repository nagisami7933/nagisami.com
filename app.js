document.addEventListener('DOMContentLoaded', () => {
    // --- Background Video Resilience ---
    const bgVideo = document.getElementById('bg-video');
    const attemptPlayVideo = () => {
        if (bgVideo && bgVideo.paused) {
            const playPromise = bgVideo.play();
            if (playPromise !== undefined) {
                playPromise.catch(error => {
                    console.log("Video autoplay prevented or loading:", error);
                });
            }
        }
    };

    if (bgVideo) {
        // Try playing immediately
        attemptPlayVideo();

        // Try playing on various user interactions to bypass restrictions like iOS Low Power Mode
        const interactionEvents = ['touchstart', 'click'];
        const onInteract = () => {
            if (bgVideo.paused) {
                attemptPlayVideo();
            }
        };
        interactionEvents.forEach(evt => {
            window.addEventListener(evt, onInteract, { passive: true });
        });

        // Resume if paused when tab becomes visible again
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                attemptPlayVideo();
            }
        });
    }

    // --- Rain Audio Synthesizer ---
    let rainAudioCtx;
    let rainNoiseNode;
    let rainFilterNode;
    let rainGainNode;
    let rainMasterGain;
    let isRainSoundEnabled = false;
    let isRainSoundPlaying = false;
    
    function initRainAudio() {
        if (rainAudioCtx) return;
        rainAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const bufferSize = rainAudioCtx.sampleRate * 2;
        const noiseBuffer = rainAudioCtx.createBuffer(1, bufferSize, rainAudioCtx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            output[i] = Math.random() * 2 - 1;
        }
        rainNoiseNode = rainAudioCtx.createBufferSource();
        rainNoiseNode.buffer = noiseBuffer;
        rainNoiseNode.loop = true;
        rainFilterNode = rainAudioCtx.createBiquadFilter();
        rainFilterNode.type = 'lowpass';
        rainFilterNode.frequency.value = 800;
        rainGainNode = rainAudioCtx.createGain();
        rainGainNode.gain.value = 0.5;
        rainMasterGain = rainAudioCtx.createGain();
        rainMasterGain.gain.value = 0;
        rainNoiseNode.connect(rainFilterNode);
        rainFilterNode.connect(rainGainNode);
        rainGainNode.connect(rainMasterGain);
        rainMasterGain.connect(rainAudioCtx.destination);
        rainNoiseNode.start();
    }

    function setRainAudioState() {
        if (!rainAudioCtx) return;
        const isHome = document.getElementById('home').classList.contains('active');
        const audioEl = document.getElementById('global-audio');
        const isDemoPlaying = audioEl && !audioEl.paused;
        const finalState = isRainSoundEnabled && isHome && !isDemoPlaying;
        
        if (isRainSoundPlaying === finalState) return;
        isRainSoundPlaying = finalState;
        
        const now = rainAudioCtx.currentTime;
        rainMasterGain.gain.cancelScheduledValues(now);
        rainMasterGain.gain.setValueAtTime(rainMasterGain.gain.value, now);
        if (finalState) {
            rainMasterGain.gain.linearRampToValueAtTime(1.0, now + 1.5);
        } else {
            rainMasterGain.gain.linearRampToValueAtTime(0.0, now + 1.5);
        }
    }

    function evaluateRainAudioState() {
        setRainAudioState();
    }

    const rainSoundToggle = document.getElementById('rain-sound-toggle');
    const iconSoundOff = document.getElementById('icon-sound-off');
    const iconSoundOn = document.getElementById('icon-sound-on');

    if (rainSoundToggle) {
        rainSoundToggle.addEventListener('click', () => {
            isRainSoundEnabled = !isRainSoundEnabled;
            if (isRainSoundEnabled) {
                rainSoundToggle.classList.add('active');
                if (iconSoundOff) iconSoundOff.style.display = 'none';
                if (iconSoundOn) iconSoundOn.style.display = 'block';
                initRainAudio();
                if (rainAudioCtx.state === 'suspended') rainAudioCtx.resume();
            } else {
                rainSoundToggle.classList.remove('active');
                if (iconSoundOff) iconSoundOff.style.display = 'block';
                if (iconSoundOn) iconSoundOn.style.display = 'none';
            }
            evaluateRainAudioState();
        });
    }

    // --- Navigation & SPA Logic ---
    const navLinks = document.querySelectorAll('.nav-link');
    const sections = document.querySelectorAll('.page-section');
    const videoContainer = document.getElementById('video-container');

    function navigateTo(targetId) {
        // Update Nav Links
        navLinks.forEach(link => {
            if (link.dataset.target === targetId) {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });

        // Update Sections
        sections.forEach(section => {
            if (section.id === targetId) {
                section.classList.add('active');
                // Re-trigger fade-in animation
                const content = section.querySelector('.content-wrapper') || section.querySelector('.home-text');
                if (content) {
                    content.style.animation = 'none';
                    content.offsetHeight; /* trigger reflow */
                    content.style.animation = null; 
                }
            } else {
                section.classList.remove('active');
            }
        });

        // Adjust video opacity based on section (example: brighter on home, subtle on others)
        if (targetId === 'home') {
            videoContainer.style.opacity = '0.8';
            attemptPlayVideo(); // Ensure it plays when navigating back to home
        } else {
            videoContainer.style.opacity = '0.15';
        }
        
        evaluateRainAudioState();
    }

    // Initialize state
    navigateTo('home');

    // Add click listeners
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = link.dataset.target;
            navigateTo(targetId);
            // Optionally update history URL
            window.history.pushState(null, '', `#${targetId}`);
        });
    });

    // Handle back button
    window.addEventListener('popstate', () => {
        let hash = window.location.hash.substring(1);
        if (!hash) hash = 'home';
        navigateTo(hash);
    });

    // --- Audio Player Logic ---
    const audio = document.getElementById('global-audio');
    const playerUI = document.getElementById('audio-player');
    const trackNameEl = document.getElementById('player-track-name');
    const playPauseBtn = document.getElementById('play-pause-btn');
    const closeBtn = document.getElementById('close-player-btn');
    const progressBar = document.getElementById('progress-bar');
    const progressContainer = document.getElementById('progress-container');
    const demoItems = document.querySelectorAll('.demo-item');
    const canvas = document.getElementById('audio-visualizer');
    const ctx = canvas.getContext('2d');

    let currentTrackSrc = null;
    let audioCtx;
    let analyser;
    let dataArray;
    let isVisualizerInitialized = false;

    function initVisualizer() {
        if (isVisualizerInitialized) return;
        
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioContext();
        analyser = audioCtx.createAnalyser();
        
        const source = audioCtx.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(audioCtx.destination);
        
        analyser.fftSize = 1024;
        const bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);
        
        isVisualizerInitialized = true;
        drawVisualizer();
    }

    function drawVisualizer() {
        requestAnimationFrame(drawVisualizer);

        canvas.width = canvas.offsetWidth;
        canvas.height = canvas.offsetHeight;

        if (audio.paused) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }

        analyser.getByteFrequencyData(dataArray);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const dotSize = 2;
        const gap = 2;
        const columnWidth = dotSize + gap;
        const numColumns = Math.floor(canvas.width / columnWidth);
        const maxDotsPerColumn = Math.floor(canvas.height / (dotSize + gap));

        for (let i = 0; i < numColumns; i++) {
            const percent = i / numColumns;
            const index = Math.floor(percent * dataArray.length * 0.7);
            const value = dataArray[index];
            
            let numDots = Math.floor((value / 255) * maxDotsPerColumn);
            
            for (let j = 0; j < numDots; j++) {
                ctx.fillStyle = 'rgba(17, 17, 17, 0.7)';
                let x = i * columnWidth;
                let y = canvas.height - (j * (dotSize + gap)) - dotSize;
                ctx.fillRect(x, y, dotSize, dotSize);
            }
        }
    }

    demoItems.forEach(item => {
        item.addEventListener('click', () => {
            const src = item.dataset.src;
            const title = item.dataset.title;

            // In a real scenario, handle 'dummy.mp3' gracefully or replace with real file.
            // For now, we simulate play if it's dummy.

            if (currentTrackSrc !== src) {
                audio.src = src;
                currentTrackSrc = src;
                trackNameEl.textContent = title;
            }

            // Reveal player
            playerUI.classList.add('player-visible');

            // Play audio
            initVisualizer();
            if (audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
            audio.play().catch(e => {
                console.log("Audio file not found, simulating playback for demo.");
                playPauseBtn.textContent = 'PAUSE';
            });
            playPauseBtn.textContent = 'PAUSE';
        });
    });

    playPauseBtn.addEventListener('click', () => {
        if (audio.paused) {
            initVisualizer();
            if (audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
            audio.play().catch(e => console.log("Simulating playback"));
            playPauseBtn.textContent = 'PAUSE';
        } else {
            audio.pause();
            playPauseBtn.textContent = 'PLAY';
        }
    });

    closeBtn.addEventListener('click', () => {
        audio.pause();
        playerUI.classList.remove('player-visible');
        playPauseBtn.textContent = 'PLAY';
    });

    // Update progress bar
    audio.addEventListener('timeupdate', () => {
        if (audio.duration) {
            const progressPercent = (audio.currentTime / audio.duration) * 100;
            progressBar.style.width = `${progressPercent}%`;
        }
    });

    // Seek
    progressContainer.addEventListener('click', (e) => {
        const width = progressContainer.clientWidth;
        const clickX = e.offsetX;
        const duration = audio.duration;
        
        if (duration) {
            audio.currentTime = (clickX / width) * duration;
        }
    });

    audio.addEventListener('ended', () => {
        playPauseBtn.textContent = 'PLAY';
        progressBar.style.width = '0%';
        evaluateRainAudioState();
    });

    audio.addEventListener('play', evaluateRainAudioState);
    audio.addEventListener('pause', evaluateRainAudioState);

    // --- Lightbox Logic ---
    const lightbox = document.getElementById('lightbox');
    const lightboxImg = document.getElementById('lightbox-img');
    const lightboxClose = document.querySelector('.lightbox-close');
    const portfolioImages = document.querySelectorAll('.portfolio-item img');

    portfolioImages.forEach(img => {
        img.addEventListener('click', () => {
            lightboxImg.src = img.src;
            lightbox.classList.add('active');
        });
    });

    function closeLightbox() {
        lightbox.classList.remove('active');
        setTimeout(() => {
            if (!lightbox.classList.contains('active')) {
                lightboxImg.src = '';
            }
        }, 300);
    }

    if (lightboxClose) {
        lightboxClose.addEventListener('click', closeLightbox);
    }

    if (lightbox) {
        lightbox.addEventListener('click', (e) => {
            if (e.target === lightbox) {
                closeLightbox();
            }
        });
    }

    // --- Rain Animation Logic ---
    const rainCanvas = document.getElementById('rain-canvas');
    if (rainCanvas) {
        const ctx = rainCanvas.getContext('2d');
        let width, height;
        let particles = [];

        function resizeRain() {
            width = rainCanvas.width = window.innerWidth;
            height = rainCanvas.height = window.innerHeight;
        }

        window.addEventListener('resize', resizeRain);
        resizeRain();

        let mouseX = -1000;
        let mouseY = -1000;

        let mouseTimeout;
        
        window.addEventListener('mousemove', (e) => {
            mouseX = e.clientX;
            mouseY = e.clientY;
            clearTimeout(mouseTimeout);
            mouseTimeout = setTimeout(() => { mouseX = -1000; mouseY = -1000; }, 100);
        });

        window.addEventListener('touchmove', (e) => {
            if (e.touches.length > 0) {
                mouseX = e.touches[0].clientX;
                mouseY = e.touches[0].clientY;
                clearTimeout(mouseTimeout);
                mouseTimeout = setTimeout(() => { mouseX = -1000; mouseY = -1000; }, 100);
            }
        }, {passive: true});

        window.addEventListener('touchend', () => {
            mouseX = -1000;
            mouseY = -1000;
        });

        window.addEventListener('mouseleave', () => {
            mouseX = -1000;
            mouseY = -1000;
        });

        class RainDrop {
            constructor() {
                this.active = Math.random() < 0.5;
                this.reset(true);
            }

            reset(initial = false) {
                this.x = Math.random() * width;
                this.y = initial ? Math.random() * height : -10;
                this.baseVy = Math.random() * 5 + 10; // base downward speed (faster)
                this.vy = this.baseVy;
                this.vx = 0; // horizontal speed
                this.radius = Math.random() * 1.5 + 0.5; // size
                this.opacity = Math.random() * 0.5 + 0.3; // opacity
            }

            update(intensity) {
                if (!this.active) {
                    if (Math.random() < intensity * 0.01) {
                        this.active = true;
                        this.reset();
                    }
                    return;
                }

                // Interactive physics (Mouse / Touch repulsion)
                if (mouseX > -500) {
                    const dx = this.x - mouseX;
                    const dy = this.y - mouseY;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    
                    if (dist < 120) {
                        const force = (120 - dist) / 120;
                        this.vx += (dx / dist) * force * 3.0;
                        this.vy += (dy / dist) * force * 1.0; // slight vertical push
                    }
                }

                this.x += this.vx;
                this.y += this.vy;
                
                // Smoothly return horizontal speed to 0
                this.vx *= 0.92;
                // Smoothly return vertical speed to base speed
                this.vy += (this.baseVy - this.vy) * 0.05;

                // Wrap horizontally
                if (this.x > width + 10) this.x = -10;
                if (this.x < -10) this.x = width + 10;

                if (this.y > height + 10) {
                    if (Math.random() > intensity) {
                        this.active = false;
                    } else {
                        this.reset();
                    }
                }
            }

            draw() {
                if (!this.active) return;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(0, 0, 0, ${this.opacity})`;
                ctx.fill();
            }
        }

        const maxParticles = 300;
        for (let i = 0; i < maxParticles; i++) {
            particles.push(new RainDrop());
        }

        let currentIntensity = 0.5;
        let targetIntensity = 0.5;

        function updateIntensity() {
            targetIntensity = Math.random() * 0.9 + 0.1;
            setTimeout(updateIntensity, Math.random() * 5000 + 3000);
        }
        updateIntensity();

        function animateRain() {
            ctx.clearRect(0, 0, width, height);
            
            currentIntensity += (targetIntensity - currentIntensity) * 0.02;
            
            if (rainAudioCtx && isRainSoundPlaying) {
                const targetGain = currentIntensity * 0.4 + 0.1; 
                const targetFreq = 400 + (currentIntensity * 600);
                const now = rainAudioCtx.currentTime;
                rainGainNode.gain.setTargetAtTime(targetGain, now, 0.5);
                rainFilterNode.frequency.setTargetAtTime(targetFreq, now, 0.5);
            }
            
            const isHome = document.getElementById('home').classList.contains('active');
            if (isHome) {
                particles.forEach(p => {
                    p.update(currentIntensity);
                    p.draw();
                });
            }
            
            requestAnimationFrame(animateRain);
        }

        animateRain();
    }
});

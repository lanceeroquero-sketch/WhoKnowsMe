// ============================================
// app.js - Fixed & improved Friends Quiz Game
// ============================================

// Game State Variables
let gameMode = null;
let players = [];
let currentQuestionIndex = 0;
let scores = {};
let usedQuestions = [];
let totalQuestions = 10;

// Game Phase Tracking
let currentPhase = 'answer';
let targetPlayerAnswer = null;
let playersWhoGuessed = {};
let guessOrder = [];

// Multiplayer Variables
let socket = null;
let isHost = false;
let roomCode = null;
let myPlayerName = null;
let myPlayerId = null;

// Avatars
const avatars = ['👤', '🧑', '👨', '👩', '🧔', '👱', '👨‍🦰', '👩‍🦰', '👨‍🦱', '👩‍🦱'];

// ---------------------------
// Helper utilities
// ---------------------------
function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

function safeInitScoresForPlayers() {
    players.forEach(p => {
        if (!Object.prototype.hasOwnProperty.call(scores, p.name) || typeof scores[p.name] !== 'number') {
            scores[p.name] = 0;
        }
    });
}

function safeIncrementScore(playerName, delta = 1) {
    if (!scores[playerName] || typeof scores[playerName] !== 'number') scores[playerName] = 0;
    scores[playerName] += delta;
}

// ---------------------------
// INITIALIZATION
// ---------------------------
document.addEventListener('DOMContentLoaded', () => {
    console.log('🎮 Friends Quiz Game Loading...');

    // Initialize socket if available
    if (typeof io === 'undefined') {
        console.warn('Socket.IO not present — multiplayer will not work (falling back to single-device).');
    } else {
        initSocket();
    }

    // Show intro then main menu
    setTimeout(() => {
        const intro = document.getElementById('introScreen');
        if (intro) intro.classList.remove('active');
        const mm = document.getElementById('mainMenu');
        if (mm) mm.classList.add('active');
    }, 800);

    // Enter key support for player add
    const playerInput = document.getElementById('playerNameInput');
    if (playerInput) {
        playerInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') addPlayer();
        });
    }
});

// ---------------------------
// SOCKET (init + listeners)
// ---------------------------
function initSocket() {
    try {
        socket = io({
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionAttempts: 10
        });

        socket.on('connect', () => {
            console.log('✅ Connected to server:', socket.id);
            // re-assert identity if needed
            if (myPlayerName && myPlayerId) {
                socket.emit('reconnect-player', { playerName: myPlayerName, playerId: myPlayerId, roomCode });
            }
        });

        socket.on('connect_error', (err) => {
            console.error('❌ Socket connect_error:', err.message);
        });

        setupSocketListeners();
    } catch (err) {
        console.error('❌ Socket initialization failed:', err);
    }
}

function setupSocketListeners() {
    if (!socket) return;

    // --- Host: room created ---
    socket.on('room-created', (data) => {
        roomCode = data.roomCode;
        isHost = true;
        players = data.players || [];
        scores = data.scores || {};
        safeInitScoresForPlayers();
        showHostWaitingRoom();
    });

    // --- When any player joins (host receives up-to-date players list) ---
    socket.on('player-joined', (data) => {
        // data.players is authoritative list
        players = data.players || players;
        scores = data.scores || scores;
        safeInitScoresForPlayers();
        if (isHost) updateConnectedPlayers();
        const startBtn = document.getElementById('startMultiBtn');
        if (startBtn) startBtn.disabled = players.length < 2;
    });

    // --- A controller successfully joined a room (controller view) ---
    socket.on('joined-room', (data) => {
        // Server confirms join — store my assigned id (if provided)
        myPlayerName = data.playerName || myPlayerName;
        myPlayerId = data.playerId || myPlayerId;
        showControllerWaitingScreen();
    });

    // --- Game started (host broadcasts questions & players) ---
    socket.on('game-started', (data) => {
        // Controllers receive payload when host starts
        usedQuestions = data.questions || usedQuestions;
        players = data.players || players;
        scores = data.scores || scores;
        safeInitScoresForPlayers();
        showControllerGameStarted();
    });

    // --- Target player on controller: it's your turn to ANSWER ---
    socket.on('your-turn-to-answer', (data) => {
        // data.question and data.questionIndex
        showControllerAnswerScreen(data.question, data.questionIndex);
    });

    // --- Controllers: Guessing phase ---
    socket.on('guessing-phase', (data) => {
        // data.question, data.questionIndex, data.targetPlayerId, data.targetPlayerName
        showControllerGuessScreen(data);
    });

    // --- Controller: round results pushed to controllers ---
    socket.on('round-results', (data) => {
        // data contains playersWhoGuessed, correctAnswer, correctAnswerText, scores, targetPlayerId, targetPlayerName
        showControllerRoundResults(data);
    });

    // --- Controller: game ended ---
    socket.on('game-ended', (data) => {
        showControllerFinalScore(data);
    });

    // --- Generic server error message ---
    socket.on('error', (data) => {
        if (data && data.message) alert(data.message);
    });

    // --- Fallback: players-updated (authoritative snapshot) ---
    socket.on('players-updated', (data) => {
        players = data.players || players;
        scores = data.scores || scores;
        safeInitScoresForPlayers();
        if (isHost) updateConnectedPlayers();
    });

    // --- Host receives target-player answer (from controller) ---
    socket.on('target-player-answered', (data) => {
        // This should only matter to host
        if (!isHost) return;
        targetPlayerAnswer = data.answerIndex;
        currentPhase = 'guessing';
        // Show host waiting UI and notify controllers to enter guessing phase
        const question = usedQuestions[currentQuestionIndex];
        if (!question) return;
        socket.emit('start-guessing-phase', {
            questionIndex: currentQuestionIndex,
            targetPlayerId: question.targetPlayerId,
            targetPlayerName: players.find(p => p.id === question.targetPlayerId)?.name || ''
        });
        document.getElementById('answersGrid').innerHTML = `
            <p style="grid-column: 1 / -1; text-align: center; color: #51cf66; font-size: 1.2em;">
                ✅ ${players.find(p => p.id === question.targetPlayerId)?.name || 'Player'} answered. Waiting for guesses...
            </p>
        `;
    });

    // --- Host receives a player's guess (from controller) ---
    socket.on('player-guessed', (data) => {
        if (!isHost) return;
        // data: { playerId, guessIndex }
        playersWhoGuessed[data.playerId] = data.guessIndex;
        // If all other players guessed, show results
        const question = usedQuestions[currentQuestionIndex];
        if (!question) return;
        const targetPlayer = players.find(p => p.id === question.targetPlayerId);
        const otherPlayers = players.filter(p => p.id !== targetPlayer.id);
        if (Object.keys(playersWhoGuessed).length === otherPlayers.length) {
            // compute results and broadcast
            showMultiplayerRoundResults();
        } else {
            // update host UI with count
            const remaining = otherPlayers.length - Object.keys(playersWhoGuessed).length;
            const el = document.getElementById('answersGrid');
            if (el) el.innerHTML = `<p style="grid-column: 1 / -1; text-align: center;">Waiting for ${remaining} more guess${remaining > 1 ? 'es' : ''}...</p>`;
        }
    });
}

// ---------------------------
// GAME MODE SELECTION
// ---------------------------
function selectGameMode(mode) {
    gameMode = mode;
    const mainMenu = document.getElementById('mainMenu');
    if (mainMenu) mainMenu.classList.remove('active');

    if (mode === 'single') {
        const playerSetup = document.getElementById('playerSetup');
        if (playerSetup) playerSetup.classList.add('active');
        const indicator = document.getElementById('modeIndicator');
        if (indicator) indicator.textContent = '📱 One Device Mode';
    } else {
        showMultiplayerOptions();
    }
}

// ---------------------------
// SINGLE DEVICE MODE
// ---------------------------
function addPlayer() {
    const input = document.getElementById('playerNameInput');
    const name = input ? input.value.trim() : '';
    if (!name) {
        alert('Please enter a name!');
        return;
    }
    if (players.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        alert('This name is already taken!');
        return;
    }
    const player = {
        name,
        avatar: avatars[players.length % avatars.length],
        id: Date.now() + '_' + Math.random()
    };
    players.push(player);
    scores[player.name] = 0;
    if (input) input.value = '';
    renderPlayers();
    const startBtn = document.getElementById('startQuizBtn');
    if (startBtn) startBtn.disabled = players.length < 2;
}

function removePlayer(id) {
    const p = players.find(x => x.id === id);
    if (p) {
        delete scores[p.name];
        players = players.filter(x => x.id !== id);
        renderPlayers();
        const startBtn = document.getElementById('startQuizBtn');
        if (startBtn) startBtn.disabled = players.length < 2;
    }
}

function renderPlayers() {
    const grid = document.getElementById('playersGrid');
    if (!grid) return;
    grid.innerHTML = players.map(player => `
        <div class="player-card">
            <div class="player-card-info">
                <div class="player-avatar-small">${player.avatar}</div>
                <span>${player.name}</span>
            </div>
            <button class="remove-player-btn" onclick="removePlayer('${player.id}')">×</button>
        </div>
    `).join('');
}

function startQuiz() {
    if (players.length < 2) {
        alert('Please add at least 2 players!');
        return;
    }
    if (typeof generatePersonalizedQuestions !== 'function') {
        alert('Error: questions.js not loaded properly!');
        return;
    }
    usedQuestions = getRandomQuestions(totalQuestions);
    currentQuestionIndex = 0;
    currentPhase = 'answer';
    targetPlayerAnswer = null;
    playersWhoGuessed = {};
    document.getElementById('playerSetup')?.classList.remove('active');
    document.getElementById('gameScreen')?.classList.add('active');
    safeInitScoresForPlayers();
    showQuestion();
}

function getRandomQuestions(count) {
    if (typeof generatePersonalizedQuestions === 'function') {
        const personalizedQuestions = generatePersonalizedQuestions(players);
        return shuffle([...personalizedQuestions]).slice(0, Math.min(count, personalizedQuestions.length));
    } else {
        console.warn('generatePersonalizedQuestions not found, returning empty array.');
        return [];
    }
}

// ---------------------------
// GAME FLOW - SINGLE DEVICE
// ---------------------------
function showQuestion() {
    if (currentQuestionIndex >= usedQuestions.length) {
        showResults();
        return;
    }

    const question = usedQuestions[currentQuestionIndex];
    if (!question) {
        console.error('No question found at index', currentQuestionIndex);
        showResults();
        return;
    }

    const targetPlayer = players.find(p => p.id === question.targetPlayerId);
    if (!targetPlayer) {
        console.error('Target player not found! Skipping question:', question);
        currentQuestionIndex++;
        showQuestion();
        return;
    }

    // Reset
    currentPhase = 'answer';
    targetPlayerAnswer = null;
    playersWhoGuessed = {};

    // Progress
    const progress = ((currentQuestionIndex + 1) / usedQuestions.length) * 100;
    const progressFill = document.getElementById('progressFill');
    if (progressFill) progressFill.style.width = progress + '%';
    const currentQ = document.getElementById('currentQ');
    if (currentQ) currentQ.textContent = currentQuestionIndex + 1;
    const totalQ = document.getElementById('totalQ');
    if (totalQ) totalQ.textContent = usedQuestions.length;

    // Player banner
    document.getElementById('playerAvatar').textContent = targetPlayer.avatar;
    document.getElementById('currentPlayerDisplay').textContent = targetPlayer.name;
    document.getElementById('currentPlayerScore').textContent = (scores[targetPlayer.name] || 0) + ' pts';

    const round = Math.floor(currentQuestionIndex / players.length) + 1;
    document.getElementById('roundIndicator').textContent = `Round ${round}`;

    // Show question + answers
    document.getElementById('questionText').textContent = question.question;
    const answersGrid = document.getElementById('answersGrid');
    if (!answersGrid) return;

    answersGrid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; margin-bottom: 20px;">
            <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; border-radius: 15px; margin-bottom: 15px;">
                <div style="font-size: 1.5em; font-weight: bold; margin-bottom: 10px;">
                    ${targetPlayer.avatar} ${targetPlayer.name}'s Turn
                </div>
                <div style="font-size: 1.1em; opacity: 0.9;">
                    Choose your answer - everyone else will guess!
                </div>
            </div>
        </div>
    ` + question.answers.map((answer, index) => `
        <button class="answer-btn" onclick="targetPlayerAnswers(${index})">${answer}</button>
    `).join('');
}

function targetPlayerAnswers(answerIndex) {
    const question = usedQuestions[currentQuestionIndex];
    if (!question) return;
    const targetPlayer = players.find(p => p.id === question.targetPlayerId);
    if (!targetPlayer) return;

    targetPlayerAnswer = answerIndex;
    currentPhase = 'guessing';

    const buttons = document.querySelectorAll('.answer-btn');
    buttons.forEach(btn => btn.disabled = true);
    if (buttons[answerIndex]) buttons[answerIndex].classList.add('correct');

    setTimeout(() => {
        showGuessingPhase();
    }, 600);
}

function showGuessingPhase() {
    const question = usedQuestions[currentQuestionIndex];
    if (!question) return;

    const targetPlayer = players.find(p => p.id === question.targetPlayerId);
    if (!targetPlayer) return;

    // Prepare guess order (randomize if you want)
    const others = players.filter(p => p.id !== targetPlayer.id);
    if (!guessOrder || guessOrder.length === 0 || guessOrder.length !== others.length) {
        guessOrder = shuffle(others.map(p => p.id));
    }

    // Find next guesser
    const nextGuesserId = guessOrder.find(id => !Object.prototype.hasOwnProperty.call(playersWhoGuessed, id));
    if (!nextGuesserId) {
        showRoundResults();
        return;
    }

    const nextGuesser = players.find(p => p.id === nextGuesserId);
    if (!nextGuesser) {
        // fallback: move to next
        playersWhoGuessed[nextGuesserId] = null;
        showGuessingPhase();
        return;
    }

    // Display guess UI
    document.getElementById('playerAvatar').textContent = nextGuesser.avatar;
    document.getElementById('currentPlayerDisplay').textContent = nextGuesser.name;
    document.getElementById('currentPlayerScore').textContent = (scores[nextGuesser.name] || 0) + ' pts';
    document.getElementById('roundIndicator').textContent = `Guessing Time!`;

    const answersGrid = document.getElementById('answersGrid');
    answersGrid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; margin-bottom: 20px;">
            <div style="background: linear-gradient(135deg, #764ba2 0%, #667eea 100%); color: white; padding: 20px; border-radius: 15px; margin-bottom: 15px;">
                <div style="font-size: 1.5em; font-weight: bold; margin-bottom: 10px;">
                    ${nextGuesser.avatar} ${nextGuesser.name}'s Guess
                </div>
                <div style="font-size: 1.1em; opacity: 0.9;">
                    What did ${targetPlayer.name} choose?
                </div>
            </div>
        </div>
    ` + question.answers.map((answer, index) => `
        <button class="answer-btn" onclick="makeGuess(${index}, '${nextGuesser.id}')">${answer}</button>
    `).join('');
}

function makeGuess(guessIndex, guesserId) {
    const guesser = players.find(p => p.id === guesserId);
    if (!guesser) return;

    playersWhoGuessed[guesserId] = guessIndex;

    const buttons = document.querySelectorAll('.answer-btn');
    buttons.forEach(btn => btn.disabled = true);

    const isCorrect = guessIndex === targetPlayerAnswer;

    if (isCorrect) {
        safeIncrementScore(guesser.name);
        if (buttons[guessIndex]) buttons[guessIndex].classList.add('correct');
    } else {
        if (buttons[guessIndex]) buttons[guessIndex].classList.add('incorrect');
        if (buttons[targetPlayerAnswer]) buttons[targetPlayerAnswer].classList.add('correct');
    }

    document.getElementById('currentPlayerScore').textContent = (scores[guesser.name] || 0) + ' pts';

    setTimeout(() => {
        // remove highlight classes, and continue
        buttons.forEach(btn => {
            btn.disabled = false;
            btn.classList.remove('correct', 'incorrect');
        });
        showGuessingPhase();
    }, 1100);
}

function showRoundResults() {
    const question = usedQuestions[currentQuestionIndex];
    const targetPlayer = players.find(p => p.id === question.targetPlayerId);
    if (!question || !targetPlayer) {
        currentQuestionIndex++;
        showQuestion();
        return;
    }

    let correctCount = 0;
    const results = players
        .filter(p => p.id !== targetPlayer.id)
        .map(p => {
            const guess = playersWhoGuessed[p.id];
            const isCorrect = guess === targetPlayerAnswer;
            if (isCorrect) correctCount++;
            return `<div style="padding: 10px; background: ${isCorrect ? 'rgba(81, 207, 102, 0.2)' : 'rgba(255, 107, 107, 0.2)'}; border-radius: 10px; margin: 5px 0;">
                ${p.avatar} ${p.name}: ${isCorrect ? '✅ Correct!' : '❌ Wrong'}
            </div>`;
        }).join('');

    document.getElementById('answersGrid').innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 30px;">
            <div style="font-size: 3em; margin-bottom: 20px;">🎉</div>
            <h2 style="color: #667eea; margin-bottom: 20px;">Round Complete!</h2>
            <div style="background: #f8f9fa; padding: 25px; border-radius: 15px; color: #333; margin: 20px 0;">
                <p style="font-size: 1.2em; margin-bottom: 15px;">
                    <strong>${targetPlayer.name}</strong> chose:
                </p>
                <p style="color: #51cf66; font-size: 2em; font-weight: bold; margin: 15px 0;">
                    ${question.answers[targetPlayerAnswer]}
                </p>
                <div style="margin-top: 20px; text-align: left;">
                    ${results}
                </div>
                <p style="margin-top: 20px; font-weight: bold; color: #667eea;">
                    ${correctCount} out of ${players.length - 1} guessed correctly!
                </p>
            </div>
            <p style="color: #666; margin-top: 20px;">Next question in 2 seconds...</p>
        </div>
    `;

    setTimeout(() => {
        currentQuestionIndex++;
        // reset guess order for next question
        guessOrder = [];
        showQuestion();
    }, 2000);
}

// ---------------------------
// MULTIPLAYER MODE (Host & Controller helpers)
// ---------------------------
function showMultiplayerOptions() {
    const existing = document.getElementById('multiplayerOptions');
    if (existing) existing.remove();

    const screen = document.createElement('div');
    screen.id = 'multiplayerOptions';
    screen.className = 'screen active';
    screen.innerHTML = `
        <div class="container">
            <h1 class="main-title">Cross-Platform Mode</h1>
            <p class="tagline">Use phones as controllers!</p>
            <div class="menu-options">
                <div class="menu-card" onclick="createRoom()">
                    <div class="card-icon">🖥️</div>
                    <h2>Host Game</h2>
                    <p>Display questions on this screen</p>
                    <button class="select-btn">Create Room</button>
                </div>
                <div class="menu-card" onclick="showJoinRoom()">
                    <div class="card-icon">📱</div>
                    <h2>Join as Controller</h2>
                    <p>Use this device to answer</p>
                    <button class="select-btn">Join Room</button>
                </div>
            </div>
            <button onclick="backToMenu()" class="back-btn" style="margin-top: 20px;">Back</button>
        </div>
    `;
    document.body.appendChild(screen);
}

function createRoom() {
    if (!socket || !socket.connected) {
        alert('Connection error. Please refresh and try again.');
        return;
    }
    isHost = true;
    socket.emit('create-room');
}

function showHostWaitingRoom() {
    const existing = document.getElementById('multiplayerOptions');
    if (existing) existing.remove();

    const screen = document.createElement('div');
    screen.id = 'hostWaiting';
    screen.className = 'screen active';
    screen.innerHTML = `
        <div class="container">
            <h1 class="main-title">Room Created!</h1>
            <div class="room-code-display">
                <div class="label">Room Code</div>
                <div class="room-code">${roomCode || '—'}</div>
                <div class="instruction">Players, join at: ${window.location.origin}</div>
            </div>
            <div class="connection-info">
                <p style="font-size: 1.2em; margin-bottom: 15px;">📱 How to join:</p>
                <ol style="text-align: left; max-width: 400px; margin: 0 auto; font-size: 1.1em; line-height: 2;">
                    <li>Connect to same WiFi</li>
                    <li>Open game on phone</li>
                    <li>Select "Join as Controller"</li>
                    <li>Enter code: <strong>${roomCode || ''}</strong></li>
                </ol>
            </div>
            <div class="players-waiting">
                <h3 style="margin: 30px 0 20px 0; font-size: 1.5em;">Connected Players</h3>
                <div id="connectedPlayers"></div>
            </div>
            <button onclick="startMultiplayerGame()" id="startMultiBtn" class="start-btn" disabled>Start Game (Need 2+ players)</button>
            <button onclick="cancelRoom()" class="back-btn">Cancel</button>
        </div>
    `;
    document.body.appendChild(screen);
    updateConnectedPlayers();
}

function updateConnectedPlayers() {
    const container = document.getElementById('connectedPlayers');
    if (container) {
        container.innerHTML = players.map(player => `
            <div class="player-card" style="margin: 10px 0;">
                <div class="player-card-info">
                    <div class="player-avatar-small">${player.avatar}</div>
                    <span>${player.name}</span>
                </div>
                <span style="color: #51cf66; font-weight: bold;">✓ Ready</span>
            </div>
        `).join('');
    }
}

function cancelRoom() {
    if (socket && isHost) {
        socket.emit('cancel-room', { roomCode });
    }
    location.reload();
}

function showJoinRoom() {
    const existing = document.getElementById('multiplayerOptions');
    if (existing) existing.remove();

    const screen = document.createElement('div');
    screen.id = 'joinScreen';
    screen.className = 'screen active';
    screen.innerHTML = `
        <div class="container">
            <h1 class="main-title">Join Game</h1>
            <div class="join-form">
                <input type="text" id="joinRoomCode" placeholder="Enter Room Code" maxlength="6" style="text-transform: uppercase;">
                <input type="text" id="joinPlayerName" placeholder="Your Name" maxlength="20">
                <button onclick="joinRoom()" class="add-btn">Join Game</button>
            </div>
            <button onclick="backToMultiOptions()" class="back-btn" style="margin-top: 20px;">Back</button>
        </div>
    `;
    document.body.appendChild(screen);
}

function joinRoom() {
    const roomCodeInputEl = document.getElementById('joinRoomCode');
    const playerNameEl = document.getElementById('joinPlayerName');
    const roomCodeInput = roomCodeInputEl ? roomCodeInputEl.value.toUpperCase().trim() : '';
    const playerName = playerNameEl ? playerNameEl.value.trim() : '';

    if (!roomCodeInput || !playerName) {
        alert('Please enter both room code and your name!');
        return;
    }
    if (!socket || !socket.connected) {
        alert('Connection error. Please refresh and try again.');
        return;
    }

    myPlayerName = playerName;
    // Client lets server generate/assign ID
    socket.emit('join-room', { roomCode: roomCodeInput, playerName });
}

function startMultiplayerGame() {
    if (!isHost) return;
    if (players.length < 2) {
        alert('Need at least 2 players to start!');
        return;
    }
    if (typeof generatePersonalizedQuestions !== 'function') {
        alert('Error: questions.js not loaded properly!');
        return;
    }

    usedQuestions = getRandomQuestions(totalQuestions);
    currentQuestionIndex = 0;
    currentPhase = 'answer';
    targetPlayerAnswer = null;
    playersWhoGuessed = {};
    safeInitScoresForPlayers();

    // Remove waiting UI
    document.getElementById('hostWaiting')?.remove();
    document.getElementById('gameScreen')?.classList.add('active');

    // Notify controllers
    socket.emit('game-start', {
        questions: usedQuestions,
        players,
        scores
    });

    // Host shows first question
    showMultiplayerQuestion();
}

function showMultiplayerQuestion() {
    if (currentQuestionIndex >= usedQuestions.length) {
        // finish game
        socket.emit('game-end', { scores, players });
        showResults();
        return;
    }
    const question = usedQuestions[currentQuestionIndex];
    if (!question) {
        currentQuestionIndex++;
        showMultiplayerQuestion();
        return;
    }

    const targetPlayer = players.find(p => p.id === question.targetPlayerId);
    if (!targetPlayer) {
        console.error('Target player not found for multiplayer question', question);
        currentQuestionIndex++;
        showMultiplayerQuestion();
        return;
    }

    currentPhase = 'answer';
    targetPlayerAnswer = null;
    playersWhoGuessed = {};
    guessOrder = [];

    // Update host display
    const progress = ((currentQuestionIndex + 1) / usedQuestions.length) * 100;
    document.getElementById('progressFill').style.width = progress + '%';
    document.getElementById('currentQ').textContent = currentQuestionIndex + 1;
    document.getElementById('totalQ').textContent = usedQuestions.length;

    document.getElementById('playerAvatar').textContent = targetPlayer.avatar;
    document.getElementById('currentPlayerDisplay').textContent = targetPlayer.name + ' (Answering)';
    document.getElementById('currentPlayerScore').textContent = (scores[targetPlayer.name] || 0) + ' pts';
    document.getElementById('roundIndicator').textContent = `Round ${Math.floor(currentQuestionIndex / players.length) + 1}`;

    document.getElementById('questionText').textContent = question.question;
    document.getElementById('answersGrid').innerHTML = `
        <p style="grid-column: 1 / -1; text-align: center; color: #667eea; font-size: 1.2em;">
            Waiting for ${targetPlayer.name} to answer on their phone...
        </p>
    `;

    // Send to target player
    socket.emit('send-question-to-target', {
        roomCode,
        targetPlayerId: targetPlayer.id,
        question,
        questionIndex: currentQuestionIndex
    });
}

// Host receives all guesses -> compute and broadcast results
function showMultiplayerRoundResults() {
    const question = usedQuestions[currentQuestionIndex];
    const targetPlayer = players.find(p => p.id === question.targetPlayerId);
    if (!question || !targetPlayer) return;

    let correctCount = 0;
    players.forEach(p => {
        if (p.id === targetPlayer.id) return;
        const guess = playersWhoGuessed[p.id];
        if (guess === targetPlayerAnswer) {
            safeIncrementScore(p.name);
            correctCount++;
        }
    });

    // Build results HTML for host
    const results = players
        .filter(p => p.id !== targetPlayer.id)
        .map(p => {
            const guess = playersWhoGuessed[p.id];
            const isCorrect = guess === targetPlayerAnswer;
            return `<div style="padding: 10px; background: ${isCorrect ? 'rgba(81, 207, 102, 0.2)' : 'rgba(255, 107, 107, 0.2)'}; border-radius: 10px; margin: 5px 0;">
                ${p.avatar} ${p.name}: ${isCorrect ? '✅ Correct!' : '❌ Wrong'}
            </div>`;
        }).join('');

    document.getElementById('answersGrid').innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 30px;">
            <div style="font-size: 3em; margin-bottom: 20px;">🎉</div>
            <h2 style="color: #667eea; margin-bottom: 20px;">Round Complete!</h2>
            <div style="background: #f8f9fa; padding: 25px; border-radius: 15px; color: #333; margin: 20px 0;">
                <p style="font-size: 1.2em; margin-bottom: 15px;">
                    <strong>${targetPlayer.name}</strong> chose:
                </p>
                <p style="color: #51cf66; font-size: 2em; font-weight: bold; margin: 15px 0;">
                    ${question.answers[targetPlayerAnswer]}
                </p>
                <div style="margin-top: 20px; text-align: left;">
                    ${results}
                </div>
                <p style="margin-top: 20px; font-weight: bold; color: #667eea;">
                    ${correctCount} out of ${players.length - 1} guessed correctly!
                </p>
            </div>
        </div>
    `;

    // Broadcast round results to controllers
    socket.emit('show-round-results', {
        roomCode,
        targetPlayerId: targetPlayer.id,
        targetPlayerName: targetPlayer.name,
        correctAnswer: targetPlayerAnswer,
        correctAnswerText: question.answers[targetPlayerAnswer],
        playersWhoGuessed,
        scores
    });

    setTimeout(() => {
        currentQuestionIndex++;
        showMultiplayerQuestion();
    }, 3000);
}

// ---------------------------
// RESULTS & NAV
// ---------------------------
function showResults() {
    document.getElementById('gameScreen')?.classList.remove('active');
    const resultsScreen = document.getElementById('resultsScreen');
    if (resultsScreen) resultsScreen.classList.add('active');

    const sortedPlayers = [...players].sort((a, b) => (scores[b.name] || 0) - (scores[a.name] || 0));
    const podium = document.getElementById('podium');
    if (podium) {
        podium.innerHTML = sortedPlayers.slice(0, 3).map((player, index) => {
            const rank = index + 1;
            const medal = ['🥇', '🥈', '🥉'][index] || `#${rank}`;
            return `
                <div class="podium-place podium-place-${rank}">
                    <div class="podium-bar">
                        <div class="podium-rank">${medal}</div>
                        <div class="podium-name">${player.name}</div>
                        <div class="podium-score">${scores[player.name] || 0}/${usedQuestions.length}</div>
                    </div>
                </div>
            `;
        }).join('');
    }

    const allScores = document.getElementById('allScores');
    if (allScores) {
        allScores.innerHTML = sortedPlayers.map((player, index) => `
            <div class="score-item">
                <span class="score-rank">#${index + 1}</span>
                <span class="score-name">${player.avatar} ${player.name}</span>
                <span class="score-points">${scores[player.name] || 0}/${usedQuestions.length}</span>
            </div>
        `).join('');
    }
}

function resetGame() {
    players = [];
    currentQuestionIndex = 0;
    scores = {};
    usedQuestions = [];
    playersWhoGuessed = {};
    targetPlayerAnswer = null;
    currentPhase = 'answer';
    guessOrder = [];

    if (socket && isHost) {
        socket.emit('game-reset', { roomCode });
    }

    location.reload();
}

function backToMenu() {
    location.reload();
}

// ---------------------------
// CONTROLLER ACTIONS & UI helpers
// ---------------------------
function showControllerWaitingScreen() {
    const joinScreen = document.getElementById('joinScreen');
    if (joinScreen) joinScreen.remove();

    const screen = document.createElement('div');
    screen.id = 'controllerScreen';
    screen.className = 'screen active';
    screen.innerHTML = `
        <div class="controller-container">
            <h1 class="controller-title">🎮 Controller</h1>
            <div class="controller-player-name">${myPlayerName || 'Player'}</div>
            <div class="controller-status">✓ Connected</div>
            <div class="waiting-message active">
                <div class="pulse-icon">⏳</div>
                <p>Waiting for game to start...</p>
            </div>
        </div>
    `;
    document.body.appendChild(screen);
}

function showControllerGameStarted() {
    const controller = document.getElementById('controllerScreen');
    if (!controller) return;
    controller.innerHTML = `
        <div class="controller-container">
            <h1 class="controller-title">🎮 Game Started!</h1>
            <div class="controller-player-name">${myPlayerName || 'Player'}</div>
            <div class="waiting-message active">
                <div class="pulse-icon">🎯</div>
                <p>Get ready! Waiting for your turn...</p>
            </div>
        </div>
    `;
}

function showControllerAnswerScreen(question, questionIndex) {
    const controller = document.getElementById('controllerScreen');
    if (!controller) return;
    myPlayerId = myPlayerId || (`ctrl_${Date.now()}_${Math.random()}`);
    controller.innerHTML = `
        <div class="controller-container">
            <h1 class="controller-title">🎯 Your Turn!</h1>
            <div class="controller-player-name">${myPlayerName || 'Player'}</div>
            <div class="controller-question">
                <div class="question-label">Your Question:</div>
                <p class="question-text">${question.question}</p>
            </div>
            <div class="controller-answers" id="controllerAnswers">
                ${question.answers.map((answer, i) => `
                    <button class="controller-answer-btn" onclick="submitAnswer(${i})">${answer}</button>
                `).join('')}
            </div>
        </div>
    `;
}

function showControllerGuessScreen(data) {
    const controller = document.getElementById('controllerScreen');
    if (!controller) return;

    // if this controller is the target, show waiting
    if (data.targetPlayerId === myPlayerId) {
        controller.innerHTML = `
            <div class="controller-container">
                <h1 class="controller-title">⏳ Waiting...</h1>
                <div class="controller-player-name">${myPlayerName}</div>
                <div class="waiting-message active">
                    <div class="pulse-icon">👀</div>
                    <p>Others are guessing your answer...</p>
                </div>
            </div>
        `;
        return;
    }

    controller.innerHTML = `
        <div class="controller-container">
            <h1 class="controller-title">🤔 Guess Time!</h1>
            <div class="controller-player-name">${myPlayerName}</div>
            <div class="controller-question">
                <div class="question-label">What did ${data.targetPlayerName} choose?</div>
                <p class="question-text">${data.question.question}</p>
            </div>
            <div class="controller-answers" id="controllerAnswers">
                ${data.question.answers.map((answer, i) => `
                    <button class="controller-answer-btn" onclick="submitGuess(${i})">${answer}</button>
                `).join('')}
            </div>
        </div>
    `;
}

function showControllerRoundResults(data) {
    const controller = document.getElementById('controllerScreen');
    if (!controller) return;
    const myPlayer = players.find(p => p.name === myPlayerName || p.id === myPlayerId);
    const wasTarget = data.targetPlayerId === myPlayer?.id;

    let resultHTML = '';
    if (wasTarget) {
        const correctGuesses = Object.values(data.playersWhoGuessed || {}).filter(g => g === data.correctAnswer).length;
        resultHTML = `
            <div class="pulse-icon">🎯</div>
            <h3>Your Question Complete!</h3>
            <p style="font-size: 1.8em; color: #51cf66; margin: 15px 0;">
                ${data.correctAnswerText}
            </p>
            <p style="font-size: 1.2em; color: #667eea;">
                ${correctGuesses} guessed correctly!
            </p>
        `;
    } else {
        const myGuess = (data.playersWhoGuessed || {})[myPlayer?.id];
        const wasCorrect = myGuess === data.correctAnswer;
        resultHTML = `
            <div class="pulse-icon">${wasCorrect ? '🎉' : '😅'}</div>
            <h3>${wasCorrect ? 'Correct! +1' : 'Wrong Guess'}</h3>
            <p style="font-size: 1.8em; color: #51cf66; margin: 15px 0;">
                ${data.correctAnswerText}
            </p>
            <p>Your Score: ${data.scores?.[myPlayerName] || 0}</p>
        `;
    }

    controller.innerHTML = `
        <div class="controller-container">
            ${resultHTML}
            <div class="waiting-message active">
                <p style="margin-top: 20px;">Next round starting...</p>
            </div>
        </div>
    `;
}

function showControllerFinalScore(data) {
    const controller = document.getElementById('controllerScreen');
    if (!controller) return;

    const sortedScores = Object.entries(data.scores || {}).sort((a, b) => b[1] - a[1]);
    const myRank = sortedScores.findIndex(s => s[0] === myPlayerName) + 1;
    const medals = ['🥇', '🥈', '🥉'];
    const rankEmoji = myRank <= 3 ? medals[myRank - 1] : `#${myRank}`;

    controller.innerHTML = `
        <div class="controller-container">
            <div class="pulse-icon">${rankEmoji}</div>
            <h1 class="controller-title">Game Over!</h1>
            <div style="margin: 20px 0;">
                <div style="font-size: 1.5em; color: #667eea;">
                    Rank: ${rankEmoji} ${myRank}
                </div>
                <div style="font-size: 1.3em; margin-top: 10px;">
                    Score: ${data.scores?.[myPlayerName] || 0}
                </div>
            </div>
            <button onclick="location.reload()" style="padding: 15px 30px; font-size: 1.1em; background: white; color: #667eea; border: none; border-radius: 10px; cursor: pointer; margin-top: 20px;">
                Play Again
            </button>
        </div>
    `;
}

// Controller actions: submit answer
function submitAnswer(answerIndex) {
    if (!socket || !socket.connected) return;
    const buttons = document.querySelectorAll('.controller-answer-btn');
    buttons.forEach(btn => btn.disabled = true);
    if (buttons[answerIndex]) buttons[answerIndex].classList.add('selected');

    socket.emit('target-answer', {
        answerIndex,
        questionIndex: currentQuestionIndex,
        roomCode
    });

    // Minimal feedback
    setTimeout(() => {
        const controller = document.getElementById('controllerScreen');
        if (!controller) return;
        controller.innerHTML = `
            <div class="controller-container">
                <h1 class="controller-title">✅ Answer Submitted!</h1>
                <div class="controller-player-name">${myPlayerName}</div>
                <div class="waiting-message active">
                    <div class="pulse-icon">⏳</div>
                    <p>Waiting for others to guess...</p>
                </div>
            </div>
        `;
    }, 300);
}

// Controller actions: submit guess
function submitGuess(guessIndex) {
    if (!socket || !socket.connected) return;
    // identify my playerId (controller should have an id)
    const player = players.find(p => p.name === myPlayerName) || { id: myPlayerId };
    const playerId = player.id || myPlayerId;
    if (!playerId) {
        console.warn('Controller has no playerId assigned yet.');
        return;
    }

    const buttons = document.querySelectorAll('.controller-answer-btn');
    buttons.forEach(btn => btn.disabled = true);
    if (buttons[guessIndex]) buttons[guessIndex].classList.add('selected');

    socket.emit('player-guess', {
        playerId,
        guessIndex,
        questionIndex: currentQuestionIndex,
        roomCode
    });

    setTimeout(() => {
        const controller = document.getElementById('controllerScreen');
        if (!controller) return;
        controller.innerHTML = `
            <div class="controller-container">
                <h1 class="controller-title">✅ Guess Submitted!</h1>
                <div class="controller-player-name">${myPlayerName}</div>
                <div class="waiting-message active">
                    <div class="pulse-icon">⏳</div>
                    <p>Waiting for results...</p>
                </div>
            </div>
        `;
    }, 300);
}

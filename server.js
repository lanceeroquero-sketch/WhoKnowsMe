// ============================================
// server.js - Enhanced & Stabilized Friends Quiz Server
// ============================================

const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});
const os = require('os');

const PORT = process.env.PORT || 3000;

// Get Local IP
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) return iface.address;
        }
    }
    return 'localhost';
}
const localIP = getLocalIP();

// Active Rooms
const rooms = new Map();

// Generate 6-digit room code
function generateRoomCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
}

app.use(express.static('public'));

io.on('connection', (socket) => {
    console.log(`👤 Connected: ${socket.id}`);

    // CREATE ROOM
    socket.on('create-room', () => {
        const roomCode = generateRoomCode();
        rooms.set(roomCode, {
            hostId: socket.id,
            players: [],
            scores: {},
            questions: [],
            currentQuestionIndex: 0,
            targetPlayerAnswer: null,
            playersWhoGuessed: {},
            gameStarted: false
        });
        socket.join(roomCode);
        socket.roomCode = roomCode;
        socket.isHost = true;

        socket.emit('room-created', { roomCode });
        console.log(`🏠 Room created ${roomCode}`);
    });

    // JOIN ROOM
    socket.on('join-room', ({ roomCode, playerName }) => {
        const room = rooms.get(roomCode);
        if (!room) return socket.emit('error', { message: "Room doesn't exist" });
        if (room.gameStarted) return socket.emit('error', { message: "Game already started" });
        if (room.players.some(p => p.name.toLowerCase() === playerName.toLowerCase())) {
            return socket.emit('error', { message: "Name already taken" });
        }

        const avatarSet = ['👤','🧑','👨','👩','🧔','👱','👨‍🦰','👩‍🦰','👨‍🦱','👩‍🦱'];
        const player = { id: socket.id, name: playerName, avatar: avatarSet[room.players.length % avatarSet.length] };

        room.players.push(player);
        room.scores[player.name] = 0;

        socket.join(roomCode);
        socket.roomCode = roomCode;
        socket.playerName = playerName;

        socket.emit('joined-room', { player });
        io.to(room.hostId).emit('player-joined', { players: room.players, scores: room.scores });

        console.log(`👥 ${playerName} joined room ${roomCode}`);
    });

    // GAME START
    // =======================================================
// GAME START
// =======================================================
socket.on('game-start', ({ questions, players }) => {
    const room = rooms.get(socket.roomCode);
    if (!room || !socket.isHost) return;

    room.questions = questions;
    room.players = players;
    room.gameStarted = true;
    room.currentQuestionIndex = 0;
    room.playersWhoGuessed = {};
    room.targetPlayerAnswer = null;

    // Notify all players that game started
    io.to(socket.roomCode).emit('game-started', {
        totalQuestions: questions.length
    });

    console.log(`🎮 Game started in ${socket.roomCode}`);

    // Immediately send the first question to the first target player
    if (room.players.length > 0 && questions.length > 0) {
        const firstPlayer = room.players[0];
        const firstQuestion = questions[0];

        room.targetPlayerAnswer = null;
        room.playersWhoGuessed = {};

        io.to(firstPlayer.id).emit('your-turn-to-answer', {
            question: firstQuestion,
            questionIndex: 0
        });

        console.log(`📤 Sent first question to ${firstPlayer.name} (${firstPlayer.id})`);
    }
});

    // SEND QUESTION TO TARGET PLAYER
    socket.on('send-question-to-target', ({ targetPlayerId, question, questionIndex }) => {
        const room = rooms.get(socket.roomCode);
        if (!room || !socket.isHost) return;

        room.currentQuestionIndex = questionIndex;
        room.targetPlayerAnswer = null;
        room.playersWhoGuessed = {};

        io.to(targetPlayerId).emit('your-turn-to-answer', { question, questionIndex });
        console.log(`📤 Sent question ${questionIndex} to ${targetPlayerId}`);
    });

    // TARGET PLAYER ANSWERED
    socket.on('target-answer', ({ answerIndex, questionIndex }) => {
        const room = rooms.get(socket.roomCode);
        if (!room) return;

        room.targetPlayerAnswer = answerIndex;
        io.to(room.hostId).emit('target-player-answered', { playerId: socket.id, answerIndex, questionIndex });
        console.log(`🎯 Target answered: ${answerIndex}`);
    });

    // START GUESSING PHASE
    socket.on('start-guessing-phase', ({ question, targetPlayerName, targetPlayerId }) => {
        const room = rooms.get(socket.roomCode);
        if (!room || !socket.isHost) return;
        room.playersWhoGuessed = {};

        room.players.forEach(player => {
            if (player.id !== targetPlayerId) {
                io.to(player.id).emit('guessing-phase', { question, targetPlayerName, targetPlayerId });
            }
        });

        console.log(`🧠 Guessing phase started`);
    });

    // PLAYER GUESS
    socket.on('player-guess', ({ playerId, guessIndex }) => {
        const room = rooms.get(socket.roomCode);
        if (!room) return;

        room.playersWhoGuessed[playerId] = guessIndex;
        io.to(room.hostId).emit('player-guessed', {
            playerId,
            guessIndex,
            totalGuesses: Object.keys(room.playersWhoGuessed).length
        });

        console.log(`🔎 Guess from ${playerId}: ${guessIndex}`);
    });

    // SHOW ROUND RESULTS
    socket.on('show-round-results', ({ targetPlayerName, correctAnswer, correctAnswerText, playersWhoGuessed, scores }) => {
        const room = rooms.get(socket.roomCode);
        if (!room || !socket.isHost) return;

        room.scores = scores;
        room.players.forEach(player => {
            io.to(player.id).emit('round-results', {
                targetPlayerName,
                correctAnswer,
                correctAnswerText,
                playersWhoGuessed,
                scores
            });
        });

        console.log(`📊 Round results sent`);
    });

    // END GAME
    socket.on('game-end', ({ scores, players }) => {
        const room = rooms.get(socket.roomCode);
        if (!room || !socket.isHost) return;

        io.to(socket.roomCode).emit('game-ended', {
            scores,
            players,
            totalQuestions: room.questions.length
        });

        console.log(`🏁 Game ended in ${socket.roomCode}`);
    });

    // RESET GAME
    socket.on('game-reset', () => {
        if (socket.roomCode) io.to(socket.roomCode).emit('game-reset');
    });

    // DISCONNECT
    socket.on('disconnect', () => {
        console.log(`👋 Disconnected: ${socket.id}`);
        const { roomCode } = socket;
        if (!roomCode) return;

        const room = rooms.get(roomCode);
        if (!room) return;

        if (socket.isHost) {
            io.to(roomCode).emit('host-disconnected');
            rooms.delete(roomCode);
            console.log(`❌ Room ${roomCode} closed (host left)`);
        } else {
            room.players = room.players.filter(p => p.id !== socket.id);
            delete room.scores[socket.playerName];
            io.to(room.hostId).emit('player-left', { players: room.players, scores: room.scores, playerId: socket.id });
            console.log(`👋 Player left ${roomCode}`);
        }
    });
});

// START SERVER
http.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🎮 Friends Quiz Server Running!`);
    console.log(`🔗 http://localhost:${PORT}`);
    console.log(`📱 Mobile: http://${localIP}:${PORT}\n`);
});

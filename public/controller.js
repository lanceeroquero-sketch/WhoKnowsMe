// ============================================
// controller.js - Mobile Controller (Fixed for LAN)
// ============================================

const PC_IP = "192.168.254.109"; // <-- replace with your PC IP
const PORT = 3000;

const socket = io(`http://${PC_IP}:${PORT}`);

let myPlayerName = "";
let myPlayerId = "";
let hasAnswered = false;

console.log("🎮 Controller initializing...");

// ============================================
// JOIN GAME
// ============================================
document.getElementById("joinBtn").addEventListener("click", () => {
    const roomCode = document.getElementById("roomCodeInput").value.trim().toUpperCase();
    const name = document.getElementById("nameInput").value.trim();

    if (!roomCode) return alert("Please enter room code");
    if (!name) return alert("Please enter name");

    myPlayerName = name;

    console.log("📤 Joining room:", roomCode, "as", name);

    socket.emit("join-room", { roomCode, playerName: name });

    document.getElementById("joinScreen").style.display = "none";
    showLoading("Joining...", `Connecting to room ${roomCode}...`);
});

// ============================================
// UI HELPERS
// ============================================
function showLoading(title, text) {
    document.getElementById("loadingScreen").style.display = "block";
    document.getElementById("loadingScreen").innerHTML = `
        <div class="pulse-icon">⏳</div>
        <h2>${title}</h2>
        <p>${text}</p>
    `;
}

function showWaiting(title, text, icon = "⏳") {
    document.getElementById("questionContainer").style.display = "none";
    document.getElementById("waitingMessage").style.display = "block";
    document.getElementById("waitingMessage").innerHTML = `
        <div class="pulse-icon">${icon}</div>
        <h3>${title}</h3>
        <p>${text}</p>
    `;
}

// ============================================
// SOCKET LISTENERS
// ============================================

// Joined room
socket.on("joined-room", (data) => {
    console.log("✅ Joined room", data);
    myPlayerId = socket.id;
    showLoading("Connected!", `Welcome, ${myPlayerName}<br>Waiting for host...`);
});

// Host starts game
socket.on("game-started", (data) => {
    console.log("🎮 Game started", data);
    document.getElementById("loadingScreen").style.display = "none";
    showWaiting("Game Started!", "Waiting for your turn...");
});

// Your turn to answer
socket.on("your-turn-to-answer", (data) => {
    console.log("🎯 My turn to answer:", data);

    hasAnswered = false;
    document.getElementById("waitingMessage").style.display = "none";
    document.getElementById("questionContainer").style.display = "block";

    document.getElementById("turnStatus").innerText = "YOUR QUESTION!";
    document.getElementById("instruction").innerText =
        "Choose your REAL answer – other players will guess!";

    // Check question structure
    const questionText = typeof data.question === "string" ? data.question : data.question.question;
    const answers = Array.isArray(data.question.answers) ? data.question.answers : data.question.options;

    document.getElementById("questionText").innerText = questionText;

    const container = document.getElementById("answerOptions");
    container.innerHTML = "";

    answers.forEach((opt, i) => {
        const btn = document.createElement("button");
        btn.className = "answerBtn";
        btn.innerText = opt;

        btn.onclick = () => {
            if (hasAnswered) return;
            hasAnswered = true;

            socket.emit("target-answer", {
                questionIndex: data.questionIndex,
                answerIndex: i
            });

            btn.classList.add("selected-answer");
            document.querySelectorAll(".answerBtn").forEach(b => b.disabled = true);

            showWaiting("Answer Submitted!", "Others are guessing your choice...", "👀");
        };

        container.appendChild(btn);
    });
});

// Guessing phase
socket.on("guessing-phase", (data) => {
    console.log("🤔 Guess phase started:", data);

    if (data.targetPlayerId === myPlayerId) {
        showWaiting("Waiting...", "Others are guessing your answer...", "👀");
        return;
    }

    hasAnswered = false;
    document.getElementById("waitingMessage").style.display = "none";
    document.getElementById("questionContainer").style.display = "block";

    document.getElementById("turnStatus").innerText = "GUESS TIME!";
    document.getElementById("instruction").innerText =
        `What did ${data.targetPlayerName} choose?`;

    const questionText = typeof data.question === "string" ? data.question : data.question.question;
    const answers = Array.isArray(data.question.answers) ? data.question.answers : data.question.options;
    document.getElementById("questionText").innerText = questionText;

    const container = document.getElementById("answerOptions");
    container.innerHTML = "";

    answers.forEach((opt, i) => {
        const btn = document.createElement("button");
        btn.className = "answerBtn";
        btn.innerText = opt;

        btn.onclick = () => {
            if (hasAnswered) return;
            hasAnswered = true;

            socket.emit("player-guess", {
                playerId: myPlayerId,
                guessIndex: i,
                questionIndex: data.questionIndex
            });

            btn.classList.add("guess-selected");
            document.querySelectorAll(".answerBtn").forEach(b => b.disabled = true);

            showWaiting("Guess Submitted!", "Waiting for results...");
        };

        container.appendChild(btn);
    });
});

// Round results
socket.on("round-results", (data) => {
    console.log("📊 Round results:", data);
    showWaiting("Round Complete", "See the results on the host screen!");
});

// Game ended
socket.on("game-ended", (data) => {
    console.log("🏁 Game ended:", data);
    showWaiting("Game Over", "Thank you for playing!");
});

// Disconnection handling
socket.on("disconnect", () => {
    showWaiting("📡 Disconnected", "Connection lost. Reload the page.");
});

socket.on("host-disconnected", () => {
    showWaiting("👋 Host Left", "The game has ended.");
});

socket.on("connect", () => {
    myPlayerId = socket.id;
    console.log("✅ Connected to server with ID:", myPlayerId);
});

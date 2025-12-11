// ============================================
// questions.js - Simultaneous Guessing Game
// Each question is about ONE player
// That player answers, then ALL others guess at the same time
// ============================================

const questionTemplates = [
    {
        question: "{player}, what's your most common reaction when something awkward happens?",
        answers: ["Pretend it didn't happen", "Nervous laugh", "Run away", "Blame gravity"]
    },
    {
        question: "If {player} were a cartoon character, what would they be doing most of the time?",
        answers: ["Eating", "Sleeping", "Screaming", "Overthinking"]
    },
    {
        question: "{player}, what food describes your personality the best?",
        answers: ["Spicy", "Sweet", "Bitter", "A total mystery dish"]
    },
    {
        question: "{player}, what's one thing you always forget to bring?",
        answers: ["Wallet", "Keys", "Charger", "My entire brain"]
    },
    {
        question: "{player}, how long would you survive in a zombie apocalypse?",
        answers: ["10 minutes", "One day", "One week", "I'd become the zombie"]
    },
    {
        question: "{player}, what do you do when you're bored?",
        answers: ["Eat", "Sleep", "Scroll endlessly", "Talk to myself like a podcast host"]
    },
    {
        question: "{player}, which animal matches your chaos level?",
        answers: ["Cat", "Monkey", "Goose", "Tasmanian Devil"]
    },
    {
        question: "{player}, what's your favorite way to procrastinate?",
        answers: ["Watching videos", "Cleaning suddenly", "Daydreaming", "Overplanning instead of doing"]
    },
    {
        question: "{player}, how do you usually reply to messages?",
        answers: ["Right away", "After 1 hour", "After 3 days", "I open it and forget to reply forever"]
    },
    {
        question: "{player}, what superpower would you want the most?",
        answers: ["Invisibility", "Teleportation", "Reading minds", "Unlimited snacks"]
    },
    {
        question: "{player}, what's your weakest trait?",
        answers: ["Overthinking", "Clumsiness", "Forgetfulness", "Laughing at serious moments"]
    },
    {
        question: "{player}, what would you bring on a deserted island?",
        answers: ["Food", "Phone", "A pet", "A pillow"]
    },
    {
        question: "{player}, what's your go-to excuse when you're late?",
        answers: ["Traffic", "Alarm didn't ring", "I was eating", "My soul left my body"]
    },
    {
        question: "{player}, how do you deal with stress?",
        answers: ["Sleep", "Eat", "Panic", "Pretend everything's fine"]
    },
    {
        question: "{player}, what do you spend most of your money on?",
        answers: ["Food", "Clothes", "Games", "Random things I don't need"]
    },
    {
        question: "{player}, what's the funniest thing you've done accidentally?",
        answers: ["Waved at the wrong person", "Said 'you too' at the wrong time", "Walked into something", "Sent a message to the wrong chat"]
    },
    {
        question: "{player}, what's your biggest fear (but make it funny)?",
        answers: ["Heights", "Cockroaches", "Running out of snacks", "Calling someone on the phone"]
    },
    {
        question: "{player}, how long are you on your phone per day?",
        answers: ["1–2 hours", "3–5 hours", "6–8 hours", "Don't ask me"]
    },
    {
        question: "{player}, what type of friend are you?",
        answers: ["The comedian", "The mom friend", "The chaos bringer", "The one who's always late"]
    },
    {
        question: "{player}, what's your hidden talent?",
        answers: ["Dancing", "Singing", "Making people laugh", "Professional napping"]
    },
    {
        question: "{player}, what's your guilty pleasure?",
        answers: ["Reality TV shows", "Fast food at 2 AM", "Stalking people on social media", "Talking to my pets"]
    },
    {
        question: "{player}, how do you eat pizza?",
        answers: ["Fold it", "Use fork and knife", "Crust first (psycho)", "Normal way"]
    },
    {
        question: "{player}, what's your morning routine like?",
        answers: ["Wake up energized", "Hit snooze 10 times", "Scroll phone in bed", "What's a morning routine?"]
    },
    {
        question: "{player}, what would you do if you won the lottery?",
        answers: ["Travel the world", "Buy a house", "Give it to family", "Disappear and live quietly"]
    },
    {
        question: "{player}, what's your karaoke song?",
        answers: ["Classic rock anthem", "Pop hit", "Disney song", "I don't do karaoke"]
    }
];

// Function to generate questions - one question per player
function generatePersonalizedQuestions(players) {
    const personalizedQuestions = [];
    
    // Create one set of questions, rotating through players
    questionTemplates.forEach((template, index) => {
        // Rotate which player the question is about
        const playerIndex = index % players.length;
        const player = players[playerIndex];
        
        const question = {
            question: template.question.replace(/{player}/g, player.name),
            answers: [...template.answers],
            targetPlayer: player.name,
            targetPlayerId: player.id
        };
        
        personalizedQuestions.push(question);
    });
    
    return personalizedQuestions;
}

// Fallback questions (kept for compatibility)
const questions = [
    {
        question: "What is the name of Ross's pet monkey?",
        answers: ["Marcel", "Curious George", "Abu", "Chico"],
        correct: 0
    }
];

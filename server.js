// server.js
const express = require('express');
const dotenv = require('dotenv');
const connectDB = require('./config/db');
const { errorHandler } = require('./middleware/errorHandler');
const { apiLimiter } = require('./middleware/rateLimiter');
const helmet = require('helmet');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

// Load Environment Variables
dotenv.config();

// Connect to Database
connectDB();

const app = express();

// Create HTTP Server
const server = http.createServer(app);

// Setup Socket.io
const io = new Server(server, {
    cors: {
        origin: process.env.NODE_ENV === 'production' ? process.env.CORS_ORIGINS.split(',') : '*',
        methods: ['GET', 'POST']
    }
});

// Middleware
app.use(express.json());
app.use(helmet());
app.use(cors({
    origin: process.env.NODE_ENV === 'production' ? process.env.CORS_ORIGINS.split(',') : '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
}));
app.use(apiLimiter);

// Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/grades', require('./routes/gradeRoutes'));
app.use('/api/books', require('./routes/bookRoutes'));
app.use('/api/lessons', require('./routes/lessonRoutes'));
app.use('/api/chapters', require('./routes/chapterRoutes'));
app.use('/api/subtopics', require('./routes/subtopicRoutes'));
app.use('/api/chats', require('./routes/chatRoutes'));
app.use('/api/schedules', require('./routes/scheduleRoutes')); 
app.use('/api/tests', require('./routes/testRoutes'));
app.use('/api/consultants', require('./routes/consultantRoutes'));
app.use('/api/daily-study', require('./routes/dailyStudyRoutes'));
app.use('/api/progress', require('./routes/progressRoutes'));
app.use('/api/password', require('./routes/passwordRoutes'));

// Error Handler
app.use(errorHandler);

// Socket.io Configuration
io.on('connection', (socket) => {
    console.log('A user connected');

    // Join Chat Room
    socket.on('joinChat', ({ chatId }) => {
        socket.join(chatId);
        console.log(`Joined chat room: ${chatId}`);
    });

    // Handle New Message
    socket.on('newMessage', ({ chatId, message }) => {
        io.to(chatId).emit('messageReceived', message);
    });

    socket.on('disconnect', () => {
        console.log('A user disconnected');
    });
});

// Start Server
const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

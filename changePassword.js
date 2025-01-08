// changePassword.js
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');

dotenv.config();

// Connect to Database
mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log('MongoDB Connected'))
    .catch(err => {
        console.error(`Error: ${err.message}`);
        process.exit(1);
    });

// Change Admin Password
const changeAdminPassword = async () => {
    try {
        const admin = await User.findOne({ username: 'admin' });
        if (!admin) {
            console.log('Admin not found');
            process.exit(1);
        }

        const newPassword = 'NewSecurePassword123!'; // New Password
        admin.password = newPassword; // Pre-save hook will hash the password
        await admin.save();

        console.log('Admin password successfully updated');
        process.exit();
    } catch (error) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
    }
};

changeAdminPassword();

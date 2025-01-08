// testConnection.js
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

mongoose.connect(process.env.MONGO_URI)
.then(() => {
    console.log('اتصال موفقیت‌آمیز به پایگاه داده');
    mongoose.disconnect();
})
.catch(err => {
    console.error(`خطای اتصال: ${err.message}`);
});

const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
    name: { 
        type: String, 
        required: true 
    },
    email: { 
        type: String, 
        required: true, 
        unique: true 
    },
    phone: { 
        type: String, 
        required: true 
    },
    password: { 
        type: String, 
        required: true 
    },
    role: { 
        type: String, 
        enum: ['employee', 'admin'], 
        default: 'employee' 
    },
    // 🆔 FUTURE SCALE: Unique Company Registration/Employee ID
    registrationId: {
        type: String,
        default: function() {
            // Generates a temporary fallback ID like DIV-83921 until updated
            return 'DIV-' + Math.floor(10000 + Math.random() * 90000);
        }
    },
    // 🖼️ FUTURE SCALE: Path link pointing to the employee's public folder photo
    profilePictureUrl: {
        type: String,
        default: '' // Stays empty string for now; UI will auto-fallback to text initials
    }
});

module.exports = mongoose.model('User', UserSchema);
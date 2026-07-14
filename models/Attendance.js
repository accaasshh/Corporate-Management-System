const mongoose = require('mongoose');

// This blueprint defines exactly what we will save for every clock-in
const AttendanceSchema = new mongoose.Schema({
    employeeName: { type: String, required: true },
    date: { type: String, required: true },         // Format: YYYY-MM-DD
    clockInTime: { type: String, required: true },  // Format: HH:MM:SS
    clockOutTime: { type: String, default: '--:--:--' },
    status: { type: String, default: 'Present' }    // Present, Late, or On Leave
});

// Export this blueprint so our server can use it to create records
module.exports = mongoose.model('Attendance', AttendanceSchema);
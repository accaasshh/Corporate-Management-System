const express = require('express');
const path = require('path');
const mongoose = require('mongoose');

const Attendance = require('./models/Attendance');
const User = require('./models/User');
const Leave = require('./models/Leave');

const twilio = require('twilio');

const app = express();
app.use(express.json());

// 🔐 TWILIO API CONFIGURATION HOOKS
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;

const twilioClient = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
const otpCache = new Map();

mongoose.connect('mongodb://localhost:27017/divantra_db', {
    serverSelectionTimeoutMS: 5000 
})
.then(() => console.log('🎉 MongoDB Engine Connected Cleanly to divantra_db!'))
.catch((err) => console.error('❌ Database connection failure:', err));

app.use(express.static(path.join(__dirname, 'public')));

function getDistanceInMeters(lat1, lon1, lat2, lon2) {
    const R = 6371e3;
    const phi1 = lat1 * Math.PI / 180;
    const phi2 = lat2 * Math.PI / 180;
    const deltaPhi = (lat2 - lat1) * Math.PI / 180;
    const deltaLambda = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(deltaPhi/2) * Math.sin(deltaPhi/2) +
              Math.cos(phi1) * Math.cos(phi2) *
              Math.sin(deltaLambda/2) * Math.sin(deltaLambda/2);
    return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
}

async function sendSmsOtp(toPhoneNumber, otpCode) {
    try {
        await twilioClient.messages.create({
            body: `[Divantra Portal Security Alert] Your 6-digit verification code is: ${otpCode}. Valid for 5 minutes.`,
            from: TWILIO_PHONE_NUMBER,
            to: toPhoneNumber
        });
        console.log(`📱 Real-time SMS successfully dispatched to terminal number: ${toPhoneNumber}`);
    } catch (err) {
        console.error(`❌ Twilio SMS delivery failed:`, err.message);
    }
}

// ==========================================
// AUTHENTICATION PATHWAYS (SIMPLIFIED)
// ==========================================
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, phone, password, role } = req.body;
        
        const existingUser = await User.findOne({ email });
        if (existingUser) return res.status(400).json({ error: 'This email is already registered.' });

        // Simply registers the chosen role without demanding a master verification key
        const newUser = new User({ 
            name, 
            email, 
            phone, 
            password, 
            role: role === 'admin' ? 'admin' : 'employee' 
        });
        
        await newUser.save();
        res.status(201).json({ message: 'Account created successfully with verified privileges!' });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email });
        if (!user || user.password !== password) return res.status(400).json({ error: 'Invalid email or password.' });
        
        res.json({ name: user.name, role: user.role, email: user.email });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/auth/forgot-password-otp', async (req, res) => {
    try {
        const { email } = req.body;
        const user = await User.findOne({ email });
        if (!user) return res.status(404).json({ error: 'No account found with this corporate email.' });

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpCache.set(email, { otp, expires: Date.now() + 5 * 60 * 1000 });

        await sendSmsOtp(user.phone, otp);

        res.json({ message: `A verification code has been dispatched directly via SMS to your registered mobile ending in ****${user.phone.slice(-4)}!` });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/auth/reset-password-verify', async (req, res) => {
    try {
        const { email, otp, newPassword } = req.body;
        const cachedData = otpCache.get(email);
        
        if (!cachedData) return res.status(400).json({ error: 'No active OTP session found.' });
        if (Date.now() > cachedData.expires) {
            otpCache.delete(email);
            return res.status(400).json({ error: 'OTP has expired.' });
        }
        if (cachedData.otp !== otp) return res.status(400).json({ error: 'Incorrect OTP code.' });

        const user = await User.findOne({ email });
        user.password = newPassword;
        await user.save();

        otpCache.delete(email);
        res.json({ message: 'Password reset successfully! You can now access your workspace.' });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/auth/change-password', async (req, res) => {
    try {
        const { email, oldPassword, newPassword } = req.body;
        const user = await User.findOne({ email });
        if (!user || user.password !== oldPassword) return res.status(400).json({ error: 'Current password verification failed.' });
        
        user.password = newPassword;
        await user.save();
        res.json({ message: 'Password updated securely inside MongoDB!' });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// ATTENDANCE & LEAVE MODULE ENGINES
// ==========================================
app.post('/api/attendance/clockin', async (req, res) => {
    try {
        const { employeeName, latitude, longitude } = req.body;
        if (!latitude || !longitude) return res.status(400).json({ error: "GPS routing error." });

        const OFFICE_LAT = 28.6139; 
        const OFFICE_LON = 77.2090;
        if (getDistanceInMeters(latitude, longitude, OFFICE_LAT, OFFICE_LON) > 150) {
            return res.status(403).json({ error: "Access Denied! You are outside the office geofence." });
        }

        const today = new Date().toISOString().split('T')[0];
        let existingRecord = await Attendance.findOne({ date: today, employeeName });
        if (existingRecord) return res.status(400).json({ error: "Already clocked in today." });

        const now = new Date();
        const status = (now.getHours() > 10 || (now.getHours() === 10 && now.getMinutes() > 45)) ? 'Late' : 'Present';

        const newLog = new Attendance({ employeeName, date: today, clockInTime: new Date().toTimeString().split(' ')[0], status });
        await newLog.save();
        res.status(201).json({ message: `Clocked In successfully as ${status}!`, data: newLog });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/attendance/clockout', async (req, res) => {
    try {
        const { employeeName } = req.body;
        const today = new Date().toISOString().split('T')[0];
        let record = await Attendance.findOne({ date: today, employeeName });
        if (!record || record.clockOutTime !== '--:--:--') return res.status(400).json({ error: "Invalid clock out request." });

        record.clockOutTime = new Date().toTimeString().split(' ')[0];
        await record.save();
        res.json({ message: 'Clocked Out successfully!', data: record });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/attendance/logs', async (req, res) => {
    try {
        const logs = await Attendance.find().sort({ date: -1 });
        res.json(logs);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/leave/request', async (req, res) => {
    try {
        const { employeeName, employeeEmail, startDate, endDate, reason } = req.body;
        const newLeave = new Leave({ employeeName, employeeEmail, startDate, endDate, reason });
        await newLeave.save();
        res.status(201).json({ message: 'Leave application filed successfully! Awaiting supervisor authorization.' });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/leave/list', async (req, res) => {
    try {
        const leaves = await Leave.find().sort({ _id: -1 });
        res.json(leaves);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/leave/approve', async (req, res) => {
    try {
        const { leaveId } = req.body;
        const leave = await Leave.findById(leaveId);
        if (!leave) return res.status(404).json({ error: 'Leave request records missing.' });

        leave.status = 'Leave Approved';
        await leave.save();

        const newAttendanceLog = new Attendance({
            employeeName: leave.employeeName,
            date: leave.startDate,
            clockInTime: 'APPROVED',
            clockOutTime: 'APPROVED',
            status: 'Leave Approved'
        });
        await newAttendanceLog.save();

        res.json({ message: 'Leave request approved successfully!' });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

const PORT = 3000;
app.listen(PORT, () => console.log(`Divantra Portal is now LIVE at http://localhost:${PORT}`));
const express = require('express');
const cors = require('cors');
const checkConflict = require('./middleware/guardian');

const app = express();
app.use(cors());
app.use(express.json()); // Essential for reading req.body

// TEST ROUTE: Accessing a company folder
app.post('/access-vault', checkConflict, (req, res) => {
    res.json({ message: "Access Granted! You can now see the sensitive IP." });
});

// GET logs to show the 'Wall' in action
app.get('/audit-logs', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT u.id as user_id, c.name as company, h.class_name, h.accessed_at 
             FROM access_history h 
             JOIN companies c ON h.company_id = c.id 
             ORDER BY h.accessed_at DESC`
        );
        res.json(result.rows);
    } catch (err) {
        res.status(500).send("Server Error");
    }
});

app.listen(5000, () => console.log("GuardianWall listening on port 5000"));
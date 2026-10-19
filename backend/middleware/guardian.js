const pool = require('../db');

const checkConflict = async (req, res, next) => {
    try {
        const { userId, companyId } = req.body;
        console.log(`Checking access for User: ${userId} to Company: ${companyId}`);

        // 1. Get the sector/class of the company the user is trying to access
        const classRes = await pool.query(
            'SELECT class_name FROM conflict_classes WHERE company_id = $1',
            [companyId]
        );

        // If company isn't in a conflict class, let them through
        if (classRes.rows.length === 0) return next();
        
        const currentSector = classRes.rows[0].class_name;

        // 2. The Wall Logic: Check if user has accessed a rival in this sector
        const historyRes = await pool.query(
            `SELECT company_id FROM access_history 
             WHERE user_id = $1 AND class_name = $2 AND company_id != $3`,
            [userId, currentSector, companyId]
        );

        if (historyRes.rows.length > 0) {
            return res.status(403).json({ 
                error: "Conflict detected", 
                message: `Access Denied. You have already accessed a competitor in the ${currentSector} sector.` 
            });
        }

        // 3. Log this access so the system "remembers" the wall for next time
        await pool.query(
            `INSERT INTO access_history (user_id, company_id, class_name) 
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
            [userId, companyId, currentSector]
        );

        next();
    } catch (err) {
        console.error("DETAILED DATABASE ERROR:", err.message);
        res.status(500).json({ error: err.message });
    }
};

module.exports = checkConflict;